"""Explicitly attach one local captain to one Codex App Server thread."""
import json
import subprocess
import threading
import time
from collections import deque
from hashlib import sha256
from concurrent.futures import Future, TimeoutError
from pathlib import Path
from uuid import UUID, uuid4

from notch_chat_store import ChatError, ChatStore, DEFAULT_DB, parse_message


def attach(server, thread, captain, directory=None):
    from notch_chat import captain_ids
    if captain not in captain_ids or str(UUID(thread)) != thread:
        raise ValueError("Invalid captain or Codex thread ID")
    folder = directory or DEFAULT_DB.parent / "codex"
    name = sha256((thread + "/" + captain).encode()).hexdigest()
    server.chat_store = ChatStore(folder / (name + ".sqlite3"))
    bridge = server.codex_chat = CodexChat(thread, captain, server.chat_store)
    try:
        bridge.connect()
    except (ChatError, OSError, KeyError):
        raise RuntimeError("Unable to attach to Codex. Check the running server and thread ID.") from None


def question_list(questions):
    """Only ordinary structured selections. Never mirror secrets or permission RPCs."""
    if not isinstance(questions, list) or not questions:
        return
    result = []
    for q in questions:
        if not isinstance(q, dict) or q.get("isSecret") or not q.get("id") or not q.get("question"):
            return
        if not isinstance(q.get("options"), list) or not q["options"]:
            return
        options = []
        for opt in q["options"]:
            if not isinstance(opt, dict) or not isinstance(opt.get("label"), str) or not opt["label"].strip():
                return
            options.append(dict(label=opt["label"], description=opt.get("description") or ""))
        result.append(dict(question=q["question"], options=options, other=q.get("isOther") is True))
    if len({q["id"] for q in questions}) == len(questions):
        return result


class CodexChat:
    def __init__(self, thread, captain, store):
        self.thread = thread
        self.tag = "Captain-" + str(int(captain[:2]))
        self.store = store
        self.lock = threading.RLock()
        self.send_lock = threading.Lock()
        self.pending = {}
        self.calls = {}
        self.echoes = deque(maxlen=32)
        self.started = set()
        self.online = False
        self.turn = None
        self.proc = None
        self.task = dict(id=uuid4().hex, agentId="codex", captainId=captain, title="Codex",
                         status="Running", startedAt=int(time.time() * 1000), model="Codex")

    def connect(self):
        self.proc = subprocess.Popen(
            ["node", str(Path(__file__).with_name("codex_socket.cjs")), self.thread],
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8")
        threading.Thread(target=self.listen, daemon=True).start()
        self.call("initialize", dict(clientInfo=dict(name="toda_chat", version="1.0"),
                                    capabilities=dict(experimentalApi=True)))
        self.write(dict(method="initialized", params={}))
        # Do not fetch old turns, descriptions, previews or chat logs.
        result = self.call("thread/resume", dict(threadId=self.thread, excludeTurns=True))
        if result["thread"]["id"] != self.thread:
            raise ChatError(409, "wrong_thread")
        self.task["model"] = result.get("model") or "Codex"
        if result["thread"]["status"]["type"] == "active":
            # Metadata only, for steering work already in progress.
            page = self.call("thread/turns/list", dict(threadId=self.thread, limit=1,
                                                     sortDirection="desc", itemsView="notLoaded"))
            with self.lock:
                if not self.turn and page["data"] and page["data"][0]["status"] == "inProgress":
                    self.turn = page["data"][0]["id"]

    def write(self, data):
        with self.lock:
            try:
                self.proc.stdin.write(json.dumps(data, allow_nan=False) + "\n")
                self.proc.stdin.flush()
            except (ValueError, OSError):
                raise ChatError(503, "codex_offline") from None

    def call(self, method, params):
        key, future = uuid4().hex, Future()
        with self.lock:
            self.calls[key] = (method, future)
        try:
            self.write(dict(id=key, method=method, params=params))
            return future.result(timeout=14)
        except TimeoutError:
            self.close()
            raise ChatError(503, "codex_offline") from None
        finally:
            with self.lock:
                self.calls.pop(key, None)

    def listen(self):
        try:
            for line in self.proc.stdout:
                msg = json.loads(line)
                with self.lock:
                    if "method" in msg:
                        if self.online and msg.get("params", {}).get("threadId") == self.thread:
                            self.event(msg)
                        continue
                    call = self.calls.get(msg.get("id"))
                    if not call or call[1].done():
                        continue
                    method, future = call
                    if "error" in msg:
                        future.set_exception(ChatError(409, "codex_rejected"))
                        continue
                    result = msg["result"]
                    if method == "thread/resume":
                        self.online = result["thread"]["id"] == self.thread
                    if method == "turn/start":
                        self.turn = result["turn"]["id"]
                    future.set_result(result)
        finally:
            with self.lock:
                self.online = False
                self.task.pop("progress", None)
                self.pending.clear()
                for _, call in self.calls.values():
                    if not call.done():
                        call.set_exception(ChatError(503, "codex_offline"))

    def close(self):
        if self.proc and self.proc.poll() is None:
            self.proc.terminate()
            self.proc.wait(timeout=4)

    def event(self, msg):
        method, p = msg["method"], msg["params"]
        if method == "turn/started":
            if self.turn != p["turn"]["id"]:
                self.task.pop("progress", None)
            self.turn = p["turn"]["id"]
        elif method == "turn/plan/updated" and self.turn and p.get("turnId") == self.turn:
            # Use only public plan steps from this turn. A plan without an
            # explicit current step cannot drive a centred progress rail.
            self.task.pop("progress", None)
            rows = p.get("plan")
            order = ("completed", "inProgress", "pending")
            if not isinstance(rows, list) or not 1 <= len(rows) <= 128 or not all(
                    isinstance(row, dict) and row.get("status") in order and
                    isinstance(row.get("step"), str) and row["step"].strip() for row in rows):
                return
            if sum(row["status"] == "inProgress" for row in rows) != 1:
                return
            steps = sorted(rows, key=lambda row: order.index(row["status"]))
            self.task["progress"] = dict(
                step=1+sum(row["status"] == "completed" for row in rows),
                steps=[row["step"].strip()[:1000] for row in steps])
        elif method == "turn/completed":
            if self.turn == p["turn"]["id"]:
                self.turn = None
                self.task.pop("progress", None)
            self.resolve("turnId", p["turn"]["id"])
            self.started = {k for k in self.started if k[0] != p["turn"]["id"]}
        elif method in ("thread/closed", "thread/archived"):
            self.task.pop("progress", None)
            self.pending.clear()
            self.online = False
        elif method == "serverRequest/resolved":
            self.resolve("request", p["requestId"])
        elif method == "item/tool/requestUserInput" and "id" in msg:
            questions = question_list(p.get("questions"))
            if not questions or any(v["request"] == msg["id"] for v in self.pending.values()):
                return
            key = uuid4().hex
            entry = self.store.append(dict(author=self.tag, text=questions[0]["question"],
                                           requiresConfirmation=True), choice=dict(key=key, questions=questions))
            self.pending[key] = dict(entry=entry, request=msg["id"], turnId=p["turnId"],
                                     ids=[q["id"] for q in p["questions"]], questions=questions)
        elif method == "item/started":
            item = p["item"]
            if item["type"] in ("userMessage", "agentMessage"):
                self.started.add((p["turnId"], item["id"]))
        elif method == "item/completed":
            item = p["item"]
            # A completion for a message started before attachment is not new dialogue.
            pair = (p["turnId"], item["id"])
            if pair not in self.started:
                return
            self.started.remove(pair)
            if item["type"] == "userMessage":
                text = "\n".join(part["text"] for part in item["content"] if part["type"] == "text")
                for cid, original in self.echoes:
                    if item.get("clientId") == cid or (not item.get("clientId") and text == original):
                        self.echoes.remove((cid, original))
                        return
                author = "You"
            elif item["type"] == "agentMessage":
                text, author = item["text"], self.tag
            else:
                return
            for pos in range(0, len(text), 8000):
                chunk = text[pos:pos+8000]
                if chunk.strip():
                    self.store.append(dict(author=author, threadId=self.tag, text=chunk,
                                           clientId="codex-"+item["id"]+"-"+str(pos)))

    def resolve(self, field, value):
        for key, request in list(self.pending.items()):
            if request[field] == value:
                self.store.resolve_choice(request["entry"], request.get("selected", []))
                del self.pending[key]

    def answer(self, data):
        key, picks = data.get("key"), data.get("selected")
        with self.lock:
            req = self.pending.get(key) if isinstance(key, str) else None
            if not self.online or data.get("threadId") != self.tag or not req or "selected" in req:
                raise ChatError(409, "choice_closed")
            if not isinstance(picks, list) or len(picks) != len(req["questions"]):
                raise ChatError(400, "invalid_choice")
            answers = {}
            for qid, question, pick in zip(req["ids"], req["questions"], picks):
                if type(pick) is int and 0 <= pick < len(question["options"]):
                    label = question["options"][pick]["label"]
                elif question["other"] and isinstance(pick, str) and pick.strip() and len(pick) <= 2000:
                    label = pick.strip()
                else:
                    raise ChatError(400, "invalid_choice")
                answers[qid] = dict(answers=[label])
            self.write(dict(id=req["request"], result=dict(answers=answers)))
            req["selected"] = picks

    def send(self, data):
        message, _, digest = parse_message(data)
        cid = message.get("clientId")
        if message["threadId"] != self.tag:
            raise ChatError(409, "wrong_thread")
        if message["files"]:
            raise ChatError(400, "text_only")
        if message["author"] != "You" or not cid:
            raise ChatError(400, "invalid_message")
        with self.send_lock:
            prior = self.store.preflight(message, digest)
            if prior is not None:
                return prior
            with self.lock:
                if not self.online:
                    raise ChatError(503, "codex_offline")
                if self.pending:
                    raise ChatError(409, "choice_pending")
                turn = self.turn
                echo = (cid, message["text"])
                self.echoes.append(echo)
            # Preserve the user's exact wording. Never retry a stale steer as a new turn.
            params = dict(threadId=self.thread, clientUserMessageId=cid,
                          input=[dict(type="text", text=message["text"])])
            try:
                if turn:
                    self.call("turn/steer", dict(params, expectedTurnId=turn))
                else:
                    self.call("turn/start", params)
            except ChatError:
                with self.lock:
                    if echo in self.echoes:
                        self.echoes.remove(echo)
                raise
            return self.store.append(data)
