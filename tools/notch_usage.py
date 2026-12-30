"""Serve the notch preview with daily local agent usage."""
import argparse
import json
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from notch_chat import ChatBridge, captain_ids
from notch_codex_tasks import CodexTasks
from notch_codex_routes import CodexRoutes
from notch_agent_routes import AgentRoutes
from notch_agent_tasks import enabled
import threading
from notch_connections import Connections, Conflict, valid_selection
from notch_display import screens
from notch_progress import Progress
from notch_providers import describe as describe_models
from notch_stages import StageSummaries
from notch_updates import Updates
from notch_usage_daily import UsageCollector
from notch_usage_reports import Reports

ROOT = Path(__file__).resolve().parents[1]


class PreviewServer(ThreadingHTTPServer):
    # Allow simultaneous polls, attachment previews and sends from multiple tabs.
    request_queue_size = max(32, ThreadingHTTPServer.request_queue_size)

    def __init__(self, *args, connections=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.connections = connections or Connections()
        self.codex_tasks = CodexTasks(self.connections, captain_ids)
        self.codex_routes = CodexRoutes(self.connections)
        self.agent_routes = AgentRoutes(self.connections)
        self.discovery_lock = threading.RLock()
        self.active_tasks = []
        self.task_revision = 0
        self.collector = UsageCollector(self.connections.home, self.connections.env, self.connections.platform)
        self.progress = Progress(self.connections)
        self.stages = StageSummaries(self.connections)
        self.updates = Updates(env=self.connections.env)
        self.local_senders = set()
        self.reports = Reports()

    def server_close(self):
        if hasattr(self, 'codex_routes'):
            self.codex_routes.close()
            self.agent_routes.prune()
            self.codex_tasks.agents.index.close()
        super().server_close()


class Preview(ChatBridge, SimpleHTTPRequestHandler):
    def usage_local(self):
        host = self.headers.get("Host")
        port = self.server.server_port
        return (host in (f"127.0.0.1:{port}", f"localhost:{port}") and
                self.headers.get("Origin", "http://" + host) == "http://" + host and
                self.headers.get("Sec-Fetch-Site") != "cross-site")

    def do_POST(self):
        if self.path not in ("/usage/accounts", "/connections"):
            return super().do_POST()
        if (not self.usage_local() or self.headers.get("X-Toda-Usage") != "1" or
                "Origin" not in self.headers or self.headers.get("Transfer-Encoding")):
            return self.send_error(403)
        config = self.server.connections
        if self.path == "/connections":
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= 4096 or self.headers.get_content_type() != "application/json":
                    return self.send_error(400)
                data = json.loads(self.rfile.read(size))
                with config.lock:
                    old = config.allowed()
                    revision = config.save(data)
                    self.server.stages.dialogue.revoke(old,config.allowed())
                    with self.server.collector.lock:
                        self.server.collector.cache.clear()
                    self.server.reports = Reports()
                with self.server.discovery_lock:
                    if not data.get('codexChat'):
                        self.server.codex_routes.close()
                    self.server.agent_routes.prune(enabled(data))
                    self.server.codex_tasks.revoke(data)
                return self.chat_json(200, dict(revision=revision))
            except Conflict:
                return self.chat_json(409, dict(error="settings_changed"))
            except (ValueError, RecursionError):
                return self.chat_json(400, dict(error="invalid_selection"))
            except OSError:
                return self.chat_json(503, dict(error="save_failed"))
        if self.headers.get("Content-Length", "0") != "0":
            return self.send_error(403)
        # Only fixed, read-only requests. No configurable targets in HTTP payloads.
        state = config.allowed()
        if "codex" not in state["usage"]:
            return self.chat_json(403, dict(error="not_connected"))
        report = self.server.reports.read(enabled={"codex"})
        if config.allowed()["revision"] != state["revision"]:
            return self.chat_json(409, dict(error="settings_changed"))
        self.chat_json(200, report)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/chat/inbox" or path.startswith("/chat/files/"):
            self.chat_request(self.chat_read)
        elif path == "/updates.json":
            mode = self.headers.get("X-Toda-Update")
            if not self.usage_local() or mode not in ("check", "refresh"):
                return self.send_error(403)
            result = self.server.updates.check(manual=mode == "refresh")
            self.chat_json(200, dict(result, nextCheck=self.server.updates.next_check()))
        elif path == "/display.json":
            if not self.usage_local() or self.headers.get("X-Toda-Usage") != "1":
                return self.send_error(403)
            self.chat_json(200, {"screens": screens()})
        elif path == "/connections":
            if not self.usage_local() or self.headers.get("X-Toda-Usage") != "1":
                return self.send_error(403)
            self.chat_json(200, self.server.connections.describe())
        elif path == "/usage.json":
            if not self.usage_local():
                return self.send_error(403)
            with self.server.connections.lock:
                state = self.server.connections.allowed()
                result = self.server.collector.read(enabled=state["usage"])
                result.update(revision=state["revision"], confirmed=state["mode"] == "settings")
            self.chat_json(200, result)
        elif path == "/notch-preview.html" or path.startswith("/assets/"):
            if Path(self.translate_path(self.path)).name.casefold() == "usage-snapshot.js":
                return self.send_error(404)
            try:
                super().do_GET()
            except (BrokenPipeError, ConnectionResetError):
                pass  # Reloading a tab can cancel an in-flight asset fetch.
        else:
            self.send_error(404)


def setup_terminal(config):
    """Interactive equivalent for remote machines without a browser."""
    state = config.describe()
    print("Toda · 智能体接入 / Agent connections", state["mode"])
    print("用量统计读取近 7 天本机记录。Usage reads the last 7 days of local activity.")
    print("聊天进度会在本机分析新提问和回复，向对应小队长的私聊同步摘要。")
    print("Chat updates use new prompts and replies locally to share progress summaries in Toda.")
    print("Cursor CLI 仅支持 Toda 启动的任务。Cursor CLI requires the Toda launcher.")
    for agent in state["agents"]:
        print(agent["id"], agent["name"], agent["detection"])
    if state["remotePlans"]:
        print("打开已授权的私聊时，计划步骤会发送到摘要服务，可能产生费用。")
        print("Opening an enabled chat sends plan steps for summarization. Charges may apply.")
    print("API 用量来源 / API usage sources", *(p["id"] for p in state["providers"]))
    choices = {}
    for key, name in [("usage", "用量统计 / Usage"), ("progress", "聊天进度 / Chat updates")]:
        print(name, "·", ", ".join(state[key]) or "—")
        raw = input("输入 ID，空格分隔。回车保留，- 清空 / IDs, Enter to keep, - to clear > ").strip()
        choices[key] = state[key] if not raw else [] if raw == "-" else raw.split()
        if not valid_selection(choices[key], key):
            raise ValueError()
    answer = input("显示 Codex 任务状态（不读取对话） / Show Codex activity, no chat (y/n, Enter to keep) > ").strip().lower()
    if answer not in ("y", "n", ""):
        raise ValueError()
    choices["codexTasks"] = answer == "y" if answer else bool(state.get("codexTasks"))
    choices["codexChat"] = choices["codexTasks"] and bool(state.get("codexChat"))
    print(json.dumps(choices))
    if input("输入 yes 确认 / Type yes to save > ").strip() != "yes":
        return
    config.save(dict(choices, version=state["version"], revision=state["revision"],
                     language=state.get("language", "zh")))
    print("设置已保存 / Settings saved")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--setup", action="store_true", help="confirm agent permissions in a terminal")
    mode.add_argument("--check", action="store_true", help="diagnose local sources without starting a server")
    mode.add_argument("--test-kaon", action="store_true", help="run one billable progress test on synthetic steps and exit")
    mode.add_argument("--export", type=Path, help="export local usage to a new private directory")
    mode.add_argument("--accounts", action="store_true", help="query configured vendor daily reports")
    mode.add_argument("--codex-thread", metavar="ID", help="attach to this Codex thread from now on")
    mode.add_argument("--agent-session", nargs=2, metavar=("AGENT","ID"), help="resume an existing CLI session")
    mode.add_argument("--handoff", choices=["qwen","kimi","deepseek","grok"], help="user-confirmed web or desktop handoff")
    parser.add_argument("--kaon", action="store_true", help="configure an optional summary model in this terminal only")
    parser.add_argument("--workspace", type=Path, help="project directory of the existing CLI session")
    parser.add_argument("--captain", default="01-curious", help="captain for the attached thread")
    args = parser.parse_args()
    # Never inherit the Toda inference key in a coding agent, browser or helper.
    summary_pipe = os.environ.pop("TODA_SUMMARY_PIPE", None) == "1"
    local_env = dict(os.environ)
    os.environ.pop("TODA_KAON_API_KEY", None)
    if summary_pipe and local_env.get("TODA_MAC_APP") == "1":
        from notch_providers import valid_inference_key
        value = sys.stdin.buffer.read(265)
        if value.isascii() and valid_inference_key(value.decode("ascii")):
            local_env["TODA_KAON_API_KEY"] = value.decode("ascii")
        del value
    if args.kaon or args.test_kaon:
        from notch_kaon import configure, run_sample
        try:
            configure(local_env)
            if args.test_kaon:
                run_sample(local_env)
                raise SystemExit()
        except (ValueError, PermissionError) as error:
            parser.error(str(error))
        except KeyboardInterrupt:
            raise SystemExit(130) from None
    connections = Connections(env=local_env)
    allowed = connections.allowed()
    if args.setup:
        try:
            setup_terminal(connections)
        except (ValueError, Conflict, OSError, EOFError):
            parser.error("Could not save. Check the agent IDs and retry setup.")
        raise SystemExit()
    if args.accounts:
        if "codex" not in allowed["usage"]:
            parser.error("Enable Codex usage in Toda settings first.")
        print(json.dumps(Reports().read(enabled={"codex"}), indent=2))
        raise SystemExit()
    if args.check or args.export:
        if args.export:
            if not allowed["usage"]:
                parser.error("Enable usage in Toda settings first.")
            if args.export.exists():
                parser.error("choose a new export directory")
            args.export.mkdir(mode=0o700, parents=True, exist_ok=False)
        result = UsageCollector().read(export_dir=args.export, enabled=allowed["usage"])
        info = connections.describe()
        print(json.dumps(dict(mode=allowed["mode"], agents=info["agents"], providers=describe_models(local_env),
                              sources=result["sources"]), indent=2))
        raise SystemExit()
    workspace = args.workspace.expanduser().resolve() if args.workspace else None
    if bool(args.agent_session) != bool(workspace):
        parser.error("Use --agent-session AGENT ID and --workspace PROJECT together.")
    os.chdir(ROOT)
    server = PreviewServer(("127.0.0.1", 0), Preview, connections=connections)
    try:
        if args.handoff:
            from notch_agent_session import handoff
            try:
                handoff(server,args.handoff,args.captain)
            except ValueError as error:
                parser.error(str(error))
        if args.agent_session:
            from notch_agent_session import bind
            try:
                bind(server,*args.agent_session,workspace,args.captain)
            except (OSError,ValueError):
                parser.error("Cannot resume this agent session. Check the selected CLI, login, workspace and session ID.")
        if args.codex_thread is not None:
            from notch_codex import attach
            try:
                attach(server, args.codex_thread, args.captain)
            except (ValueError, OSError, RuntimeError) as error:
                parser.error(str(error))
        print(f"http://127.0.0.1:{server.server_port}/notch-preview.html", flush=True)
        server.serve_forever()
    finally:
        if hasattr(server, "agent_chat"):
            server.agent_chat.close()
        if hasattr(server, "codex_chat"):
            server.codex_chat.close()
        server.server_close()
