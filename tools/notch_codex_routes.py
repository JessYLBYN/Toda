"""Consent-gated links from discovered captain assignments to exact Codex threads."""
from collections import Counter
from hashlib import sha256
import json
import os
import sqlite3
import threading
import time
from uuid import UUID, uuid4

from notch_chat_store import ChatError, parse_message
from notch_codex import CodexChat, public_plan, question_list
from notch_activity import Activity
from notch_questions import Followup
from notch_codex_transport import Stdio, cli, control_socket


def allowed(state):
    return bool(state.get("codexTasks") and state.get("codexChat"))


def valid_session(key):
    try:
        return isinstance(key, str) and str(UUID(key)) == key
    except ValueError:
        return False


class ReplyTail:
    """Tail new public events only. Never forward tool arguments or output."""
    def __init__(self, path):
        self.path = path
        stat = path.stat()
        self.file = stat.st_dev, stat.st_ino
        self.offset = stat.st_size
        self.partial = False
        if self.offset:
            with path.open("rb") as stream:
                stream.seek(self.offset-1)
                self.partial = stream.read(1) != b"\n"

    def poll(self, link):
        with self.path.open("rb") as stream:
            stat = os.fstat(stream.fileno())
            if self.path.is_symlink() or self.file != (stat.st_dev, stat.st_ino) or stat.st_size < self.offset:
                raise OSError("Changed Codex log")
            stream.seek(self.offset)
            limit = min(stat.st_size, self.offset + 4*1024*1024)
            while stream.tell() < limit:
                line = stream.readline(1024*1024)
                if not line:
                    return
                start = self.offset
                if not line.endswith(b"\n"):
                    if len(line) < 1024*1024:
                        return
                    self.partial = True
                    self.offset = stream.tell()
                    continue
                self.offset = stream.tell()
                if self.partial:
                    self.partial = False
                    continue
                if b'"response_item"' not in line[:256] and b'"event_msg"' not in line[:256]:
                    continue
                try:
                    row = json.loads(line)
                    item = row.get("payload")
                    if not isinstance(item, dict):
                        continue
                    if row.get("type") == "event_msg":
                        if item.get("type") in ("task_started", "task_complete", "turn_completed",
                                                 "turn_aborted", "turn_failed", "task_failed"):
                            link.progress = None
                        if item.get("type") == "task_started":
                            link.followup.expire()
                        elif item.get("type") in ("task_complete", "turn_completed"):
                            link.activity.note("finish")
                        elif item.get("type") in ("turn_aborted", "turn_failed", "task_failed"):
                            link.activity.note("issue")
                        continue
                    if row.get("type") != "response_item":
                        continue
                    if item.get("type") in ("function_call", "custom_tool_call"):
                        link.activity.tool(item.get("name"))
                    elif item.get("type") == "web_search_call":
                        link.activity.tool("web_search_call")
                    if item.get("type") == "function_call" and item.get("name") == "update_plan":
                        link.progress = None
                        params = json.loads(item.get("arguments") or "{}")
                        link.progress = public_plan(params.get("plan"))
                        continue
                    if item.get("type") == "function_call" and item.get("name") == "request_user_input":
                        # A private desktop RPC cannot be answered through the ordinary queue.
                        args = json.loads(item.get("arguments") or "{}")
                        questions = question_list(args.get("questions"))
                        if questions:
                            link.followup.expire()
                            link.store.append(dict(author=link.tag,text=questions[0]["question"]),
                                              choice=dict(key=uuid4().hex, questions=questions, external=True))
                        continue
                    if item.get("type") == "message" and item.get("role") == "user":
                        link.followup.expire()
                    if (item.get("type") != "message" or item.get("role") != "assistant"
                            or item.get("phase") not in (None, "commentary", "final_answer")):
                        continue
                    text = "\n".join(p["text"] for p in item.get("content", []) if isinstance(p, dict)
                                     and p.get("type") == "output_text" and isinstance(p.get("text"), str))
                except (ValueError, TypeError, AttributeError, RecursionError):
                    continue
                if item.get("phase") != "commentary" and link.writable and link.followup.offer(text, queued=True):
                    continue
                ident = sha256(f"{link.thread}:{start}".encode()).hexdigest()
                link.activity.reply(text, client_id="output-"+ident, final=item.get("phase") != "commentary")


class Link:
    def __init__(self, task, path, store):
        self.thread = task["sessionId"]
        self.captain = task["captainId"]
        self.tag = "Captain-" + str(int(self.captain[:2]))
        self.store = store
        self.binding = uuid4().hex
        self.tail = ReplyTail(path)
        self.followup = Followup(store, self.tag)
        self.writable = False
        self.activity = Activity(store, self.tag, task.get("id"))
        self.progress = None
        self.live = None
        self.checking = False
        self.retired = False
        self.retry = 0
        self.lock = threading.Lock()

    def close(self):
        self.retired = True
        self.followup.expire()
        self.disconnect()

    def disconnect(self):
        if self.live:
            self.live.close()
            self.live = None

    def enqueue(self, data, executable, cfg):
        message, _, digest = parse_message(data)
        if message["author"] != "You" or message["threadId"] != self.tag or not message.get("clientId"):
            raise ChatError(400, "invalid_message")
        if message["files"]:
            raise ChatError(400, "text_only")
        prior = self.store.preflight(message, digest)
        if prior is not None:
            return prior
        # The queue is shared by local Codex processes, even when the desktop
        # owns the turn over private stdio. Do not resume it from a second server.
        rpc = CodexChat(self.thread, self.captain, self.store)
        try:
            rpc.initialize(Stdio(executable, cfg.home, cfg.env))
            if self.retired or self.live or not allowed(cfg.allowed()):
                raise ChatError(409, "wrong_thread")
            result = rpc.call("thread/queue/add", dict(threadId=self.thread,
                clientUserMessageId=message["clientId"], input=[dict(type="text", text=message["text"])]))
            receipt = result.get("queuedSubmission", {})
            if (not isinstance(receipt, dict) or not receipt.get("id")
                    or receipt.get("clientUserMessageId") != message["clientId"]):
                raise ChatError(409, "codex_rejected")
            receipt = self.store.append(data)
            self.followup.sent(message["clientId"])
            return receipt
        except (OSError, ValueError):
            raise ChatError(503, "codex_offline") from None
        finally:
            rpc.close()


class CodexRoutes:
    def __init__(self, config):
        self.cfg = config
        self.lock = threading.RLock()
        self.links = {}
        self.binary = None
        self.probes = threading.BoundedSemaphore(3)

    def close(self):
        with self.lock:
            for link in self.links.values():
                link.close()
            self.links.clear()

    def routed_logs(self):
        with self.lock:
            return frozenset(link.tail.path for link in self.links.values())

    def probe(self, link, path):
        chat = CodexChat(link.thread, link.captain, link.store)
        chat.accept_events = False
        try:
            chat.connect(path, loaded_only=True)
            with self.lock:
                if self.links.get(link.tag) is link and allowed(self.cfg.allowed()) and chat.online and chat.turn:
                    link.tail.poll(link)
                    link.followup.expire()
                    chat.activity = link.activity
                    link.progress = None
                    chat.accept_events = True
                    link.live = chat
                    chat = None
        except (ChatError, OSError, ValueError, TypeError, KeyError, sqlite3.Error):
            pass
        finally:
            if chat:
                chat.close()
            link.checking = False
            self.probes.release()

    def sync(self, store, tasks, recent, logs, state):
        with self.lock:
            if not allowed(state):
                self.close()
                return {}, {}
            if self.cfg.allowed()["revision"] != state["revision"]:
                return {}, {}
            self.binary = cli(self.cfg.home, self.cfg.env, self.cfg.platform)
            path = control_socket(self.cfg.home, self.cfg.env)
            counts = Counter(t["captainId"] for t in tasks)
            valid = {}
            for task in tasks:
                session = task.get("sessionId")
                if (task["agentId"] != "codex" or not valid_session(session) or session not in logs
                        or counts[task["captainId"]] != 1):
                    continue
                tag = "Captain-" + str(int(task["captainId"][:2]))
                valid[tag] = session
                link = self.links.get(tag)
                if not link or link.thread != session or link.tail.path != logs[session]:
                    if link:
                        if not link.live:
                            try:
                                link.tail.poll(link)
                            except (ChatError, OSError, sqlite3.Error):
                                pass
                        link.close()
                        del self.links[tag]
                    try:
                        self.links[tag] = Link(task, logs[session], store)
                    except OSError:
                        continue
                elif task.get("id") and task["id"] != link.activity.scope:
                    # Same conversation, new turn. Preserve the address but start a fresh rail.
                    link.progress = None
                    link.activity = Activity(store, tag, task["id"])
                    if link.live:
                        with link.live.lock:
                            link.live.activity = link.activity
            ended = {t.get("sessionId") for t in recent if t["agentId"] == "codex"}
            routes, pending = {}, {}
            for tag, link in list(self.links.items()):
                # Finish draining the last reply even when the last poll also
                # saw task_complete. Never attach to a historical task on startup.
                keep = valid.get(tag) == link.thread or (
                    link.captain not in counts and link.thread in ended and link.thread in logs)
                if link.live and not link.live.online:
                    link.disconnect()
                    try:
                        link.tail = ReplyTail(link.tail.path)
                    except OSError:
                        keep = False
                if not link.live:
                    link.writable = bool(self.binary and keep)
                    try:
                        link.tail.poll(link)
                    except (ChatError, OSError, sqlite3.Error):
                        keep = False
                if not keep:
                    link.close()
                    del self.links[tag]
                    continue
                if (path and not link.live and not link.checking and tag in valid
                        and time.monotonic() >= link.retry and self.probes.acquire(False)):
                    link.checking = True
                    link.retry = time.monotonic()+15
                    threading.Thread(target=self.probe, args=(link,path), daemon=True).start()
                if not link.live and link.progress:
                    for task in tasks:
                        if task["agentId"] == "codex" and task.get("sessionId") == link.thread:
                            task["progress"] = link.progress
                if link.writable and not link.live:
                    pending.update(link.followup.pending())
                if link.live:
                    with link.live.lock:
                        pending.update(link.live.followup.pending())
                        pending.update({k:v.get("selected") for k,v in link.live.pending.items()})
                        for task in tasks:
                            if task["agentId"] == "codex" and task.get("sessionId") == link.thread and "progress" in link.live.task:
                                task["progress"] = link.live.task["progress"]
                mode = "live" if link.live else "queue" if self.binary else "offline"
                routes[tag] = dict(binding=link.binding, mode=mode, scope=link.activity.scope)
            return routes, pending

    def send(self, data):
        tag = data.get("threadId")
        with self.lock:
            link = self.links.get(tag) if isinstance(tag,str) else None
            if not link or data.get("binding") != link.binding:
                raise ChatError(409, "wrong_thread")
        with link.lock:
            with self.lock:
                if self.links.get(tag) is not link or not allowed(self.cfg.allowed()):
                    raise ChatError(409, "wrong_thread")
                chat, binary = link.live, self.binary
            if chat and data.get("route") == "live":
                return chat.send(data), "live"
            if not chat and binary and data.get("route") == "queue":
                return link.enqueue(data, binary, self.cfg), "queued"
            raise ChatError(409, "wrong_thread")

    def answer(self, data):
        with self.lock:
            tag = data.get("threadId")
            link = self.links.get(tag) if isinstance(tag,str) else None
            if not link or not allowed(self.cfg.allowed()):
                raise ChatError(409, "choice_closed")
            live = link.live
        if live:
            return live.answer(data)
        def submit(message):
            self.send(dict(message, route="queue", binding=link.binding))
        link.followup.answer(data, submit)
        return "queued"
