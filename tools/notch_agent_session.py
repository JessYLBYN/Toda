"""Transports for existing CLI sessions, shared by automatic and explicit bindings."""
import hashlib
import json
import re
import shutil
import subprocess
import threading
import time
from concurrent.futures import Future
from pathlib import Path
from uuid import uuid4

from notch_activity import Activity
from notch_questions import Followup
from notch_chat_store import ChatError, ChatStore, parse_message

# Executable and switches never come from the browser or the task description.
ACP = {"cline": ("cline", "--acp"), "opencode": ("opencode", "acp"), "kimi": ("kimi", "acp"),
       "qwen": ("qwen", "--acp"), "grok": ("grok", "agent", "stdio"),
       "cursor": ("cursor-agent", "acp"), "antigravity": ("agy", "acp")}
NAMES = {"cline": "Cline", "opencode": "OpenCode", "kimi": "Kimi CLI", "qwen": "Qwen Code", "grok": "Grok CLI",
         "cursor": "Cursor CLI", "antigravity": "Antigravity CLI", "claude": "Claude Code"}


class Session:
    def __init__(self, source, session, captain, store, title):
        self.session, self.store = session, store
        self.tag = "Captain-" + str(int(captain[:2]))
        self.lock = threading.RLock()
        self.online = False
        self.env = None
        self.closed = False
        self.pending = {}
        self.followup = Followup(store, self.tag)
        self.busy = False
        self.task = dict(id=uuid4().hex, agentId=source, captainId=captain, title=title,
                         startedAt=int(time.time() * 1000), status="Running", model="")

        self.activity = Activity(store, self.tag, self.task["id"],source=source,session=session)

    def send(self, data):
        msg, _, digest = parse_message(data)
        if msg["threadId"] != self.tag or msg["author"] != "You" or not msg.get("clientId"):
            raise ChatError(409, "wrong_thread")
        if msg["files"] or msg.get("replyTo"):
            raise ChatError(400, "text_only")
        with self.lock:
            receipt = self.store.preflight(msg, digest)
            if receipt is not None:
                return receipt
            if not self.online:
                raise ChatError(503, "agent_offline")
            if self.pending:
                raise ChatError(409, "choice_pending")
            if self.busy:
                raise ChatError(409, "agent_busy")
            self.dispatch(msg["text"])
            receipt = self.store.append(data, delivery="submitted")
            self.activity.observe("user",msg["text"],uid=msg["clientId"])
            self.followup.sent(msg["clientId"])
            return receipt

    def dispatch(self, text):
        """Submit directly to the exact connected session under its lock."""
        if self.closed or not self.online:
            raise ChatError(503, "agent_offline")
        if self.busy or self.pending:
            raise ChatError(409, "agent_busy")
        try:
            self.start(text)
        except OSError:
            self.online = False
            raise ChatError(503, "agent_offline") from None
        self.busy = True
        self.task["status"] = "Running"

    def reply(self, text):
        if not self.pending and text.strip() and self.followup.offer(text):
            self.activity.observe("assistant",text,"question")
            return
        self.activity.reply(text)

    def answer(self, data):
        self.followup.answer(data, self.send)

    def finish(self, failed=False):
        for item in self.pending.values():
            self.store.resolve_choice(item["entry"], [])
        self.pending.clear()
        self.busy = False
        self.task.pop("progress", None)
        if failed:
            self.task["status"] = "Failure"

    def close(self):
        with self.lock:
            self.closed = True
            self.online = False


class AcpSession(Session):
    """Process lifetime is the lifetime of the binding. Never creates or forks a session."""
    def __init__(self, *args):
        super().__init__(*args)
        self.calls = {}
        self.output = ""
        self.proc = None
        self.prompt_id = None
        self.sequence = 0

    def write(self, packet):
        try:
            self.proc.stdin.write(json.dumps(dict(jsonrpc="2.0", **packet))+"\n")
            self.proc.stdin.flush()
        except (ValueError, OSError):
            self.online = False
            raise ChatError(503, "agent_offline") from None

    def request(self, method, params, wait=True):
        with self.lock:
            self.sequence += 1
            ident = self.sequence
            if wait:
                self.calls[ident] = future = Future()
            self.write(dict(id=ident, method=method, params=params))
        if not wait:
            return ident
        return future.result(timeout=20)

    def initialize(self, command, cwd):
        self.proc = subprocess.Popen(command, cwd=cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=subprocess.DEVNULL, text=True, encoding="utf-8", env=self.env)
        self.reader = threading.Thread(target=self.listen, daemon=True)
        self.reader.start()
        result = self.request("initialize",dict(protocolVersion=1, clientCapabilities={},
                              clientInfo=dict(name="toda",version="1.0")))
        caps = result.get("agentCapabilities") or {}
        if result.get("protocolVersion") != 1:
            raise ValueError()
        return caps

    def connect(self, command, cwd):
        caps = self.initialize(command, cwd)
        sessions = caps.get("sessionCapabilities") or {}
        params = dict(sessionId=self.session, cwd=str(cwd), mcpServers=[])
        if isinstance(sessions.get("resume"),dict):
            method = "session/resume"
        elif caps.get("loadSession") is True:
            method = "session/load"
        else:
            raise ValueError()
        # Ignore every replayed notification before the load response. Reject changed IDs.
        result = self.request(method,params)
        if result.get("sessionId",self.session) != self.session:
            raise ValueError()
        with self.lock:
            if self.closed or self.proc.poll() is not None or not self.reader.is_alive():
                raise ValueError()
            self.online = True

    def start(self, text):
        self.output = ""
        self.prompt_id = self.request("session/prompt", dict(sessionId=self.session,
                                     prompt=[dict(type="text",text=text)]), wait=False)

    def flush(self):
        self.reply(self.output)
        self.output = ""

    def update(self, update):
        kind = update.get("sessionUpdate")
        if kind == "agent_message_chunk":
            content = update.get("content") or {}
            if content.get("type") == "text" and isinstance(content.get("text"),str):
                self.output += content["text"]
                if len(self.output) >= 8000:
                    self.flush()
        elif kind in ("tool_call", "tool_call_update"):
            if update.get("status") == "failed":
                self.activity.note("issue")
            else:
                self.activity.tool(update.get("kind"))
        elif kind in ("plan", "plan_update"):
            self.task.pop("progress", None)
            entries = update.get("entries")
            order = ("completed","in_progress","pending")
            if not isinstance(entries,list) or not 1 <= len(entries) <= 128 or not all(
                    isinstance(e,dict) and e.get("status") in order and isinstance(e.get("content"),str)
                    and e["content"].strip() for e in entries):
                return
            if sum(e["status"]=="in_progress" for e in entries)==1:
                steps = sorted(entries,key=lambda e:order.index(e["status"]))
                self.task["progress"] = dict(step=1+sum(e["status"]=="completed" for e in entries),
                                             steps=[e["content"].strip()[:1000] for e in steps])

    def question(self, request, params):
        call = params.get("toolCall") or {}
        title = call.get("title")
        options = params.get("options")
        # No persistent grants or blind approval of a hidden operation.
        if (not isinstance(title,str) or not title.strip() or len(title)>2000 or
                not isinstance(options,list) or not 1 <= len(options) <= 20 or
                any(not isinstance(o,dict) for o in options)):
            return False
        picks = [o for o in options if o.get("kind") in ("allow_once","reject_once")]
        if not picks or not all(isinstance(o.get("optionId"),str) and o["optionId"] and
                                 isinstance(o.get("name"),str) and o["name"].strip() for o in picks):
            return False
        if any(p["request"]==request for p in self.pending.values()):
            return True
        self.flush()
        self.followup.expire()
        key = uuid4().hex
        choices = [dict(label=o["name"], description="") for o in picks]
        q = dict(question=title, options=choices, other=False)
        entry = self.store.append(dict(author=self.tag, text=title, requiresConfirmation=True),
                                  choice=dict(key=key, questions=[q]))
        self.pending[key] = dict(request=request,entry=entry,ids=[o["optionId"] for o in picks])
        return True

    def answer(self, data):
        if isinstance(data.get("key"),str) and data["key"] in self.followup.pending():
            return super().answer(data)
        with self.lock:
            key = data.get("key")
            item = self.pending.get(key) if isinstance(key,str) else None
            if not self.online or not item or self.tag!=data.get("threadId"):
                raise ChatError(409,"choice_closed")
            selection = data.get("selected")
            if (not isinstance(selection,list) or len(selection)!=1 or type(selection[0]) is not int or
                    not 0<=selection[0]<len(item["ids"])):
                raise ChatError(400,"invalid_choice")
            self.write(dict(id=item["request"],result=dict(outcome=dict(outcome="selected",
                            optionId=item["ids"][selection[0]]))))
            del self.pending[key]
            self.store.resolve_choice(item["entry"],selection)

    def receive(self, packet):
        if self.closed:
            return
        ident, method = packet.get("id"), packet.get("method")
        if not method:
            future = self.calls.pop(ident,None)
            if future:
                if "error" in packet or not isinstance(packet.get("result"),dict):
                    future.set_exception(ValueError())
                else:
                    future.set_result(packet["result"])
            elif self.prompt_id is not None and ident == self.prompt_id:
                self.flush()
                self.prompt_id = None
                self.finish("error" in packet or (packet.get("result") or {}).get("stopReason")!="end_turn")
            return
        params = packet.get("params") or {}
        live = self.online and self.busy and params.get("sessionId")==self.session
        if method=="session/request_permission" and ident is not None:
            if not live or not self.question(ident,params):
                self.write(dict(id=ident,result=dict(outcome=dict(outcome="cancelled"))))
        elif ident is not None:
            self.write(dict(id=ident,error=dict(code=-32601,message="Unsupported client method")))
        elif live and method=="session/update" and isinstance(params.get("update"),dict):
            self.update(params["update"])

    def listen(self):
        try:
            while True:
                line = self.proc.stdout.readline(4*1024*1024)
                if not line or not line.endswith("\n"):
                    break
                packet = json.loads(line)
                with self.lock:
                    self.receive(packet)
        except (ValueError, TypeError, OSError, KeyError, AttributeError, ChatError, RecursionError):
            pass
        finally:
            with self.lock:
                self.online = False
                if not self.closed:
                    self.finish(self.busy)
                for future in self.calls.values():
                    future.set_exception(ValueError())
                self.calls.clear()

    def close(self):
        super().close()
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()

            try:
                self.proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()
        if self.proc:
            self.reader.join(timeout=1)
            self.proc.stdin.close()
            if not self.reader.is_alive():
                self.proc.stdout.close()


class ClaudeSession(Session):
    """Continue a saved, idle Claude Code session in the selected project."""
    def connect(self, command, cwd):
        from uuid import UUID
        if str(UUID(self.session))!=self.session:
            raise ValueError()
        self.command = [*command, "--resume",self.session,"--print","--output-format","json"]
        self.cwd, self.proc, self.online = cwd, None, True

    def start(self,text):
        self.proc = subprocess.Popen(self.command, cwd=self.cwd, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                     stderr=subprocess.DEVNULL, text=True, encoding="utf-8", env=self.env)
        threading.Thread(target=self.wait,args=(self.proc,text),daemon=True).start()

    def wait(self,proc,text):
        failed = True
        try:
            result = json.loads(proc.communicate(text)[0])
            if (proc.returncode==0 and result.get("session_id")==self.session and
                    not result.get("is_error") and isinstance(result.get("result"),str)):
                with self.lock:
                    if not self.closed:
                        self.reply(result["result"])
                    failed = False
        except (ValueError,OSError,AttributeError,TypeError,ChatError):
            pass
        finally:
            with self.lock:
                if not self.closed:
                    self.finish(failed)

    def close(self):
        super().close()
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait()


def bind(server, source, session, cwd, captain):
    from notch_chat import captain_ids
    if (captain not in captain_ids or source not in NAMES or not cwd.is_dir() or
            not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.:-]{0,199}",session)):
        raise ValueError("Select an existing agent session, workspace and captain.")
    command = ACP.get(source, ("claude",))
    executable = shutil.which(command[0])
    if not executable:
        raise ValueError("Install or select an available CLI for the chosen agent.")
    identity = hashlib.sha256(json.dumps([source, str(cwd), session, captain]).encode()).hexdigest()
    store = ChatStore(server.connections.path.parent/"sessions"/(identity+".sqlite3"))
    store.progress_feed = server.stages.dialogue
    cls = ClaudeSession if source=="claude" else AcpSession
    agent = {"qwen":"qwen-code","kimi":"kimi-cli","grok":"grok-cli"}.get(source,source)
    bridge = cls(agent,session,captain,store,NAMES[source])
    try:
        bridge.connect([executable,*command[1:]],cwd)
    except (OSError, TimeoutError, ValueError, AttributeError, ChatError, TypeError):
        bridge.close()
        raise ValueError("Unable to resume the selected session. Check CLI login, session ID and project.") from None
    server.chat_store, server.agent_chat = store, bridge


HANDOFF = {"qwen":"Qwen","kimi":"Kimi","deepseek":"DeepSeek","grok":"Grok"}


class Handoff(Session):
    """No vendor access. Only store text explicitly confirmed in the local form."""
    manual = True

    def send(self, data):
        raise ChatError(409,"manual_only")

    def record(self, data):
        if data.get("binding")!=self.task["id"] or data.get("threadId")!=self.tag:
            raise ChatError(409,"wrong_thread")
        author = data.get("author")
        if author not in ("You",self.tag) or not data.get("clientId"):
            raise ChatError(400,"invalid_message")
        return self.store.append(dict(author=author, text=data.get("text"),
                                      threadId=self.tag, clientId=data["clientId"]))


def handoff(server, source, captain):
    from notch_chat import captain_ids
    if captain not in captain_ids or source not in HANDOFF:
        raise ValueError("Invalid source or captain")
    ident = uuid4().hex
    store = ChatStore(server.connections.path.parent/"handoff"/(ident+".sqlite3"))
    bridge = Handoff(source,ident,captain,store,HANDOFF[source])
    bridge.online = True
    server.chat_store, server.agent_chat = store, bridge
