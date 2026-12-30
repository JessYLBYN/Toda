"""Bind one captain to an exact Codex App Server thread."""
import os
import threading
import time
from collections import deque
from hashlib import sha256
from concurrent.futures import Future, TimeoutError
from pathlib import Path
from notch_activity import Activity
from notch_questions import Followup, pick_values
from notch_codex_transport import LocalSocket, control_socket
from uuid import UUID, uuid4

from notch_chat_store import ChatError, ChatStore, DEFAULT_DB, HISTORY, parse_message


def attach(server, thread, captain, directory=None):
    from notch_chat import captain_ids
    if captain not in captain_ids or str(UUID(thread)) != thread:
        raise ValueError("Invalid captain or Codex thread ID")
    folder = directory or DEFAULT_DB.parent / "codex"
    name = sha256((thread + "/" + captain).encode()).hexdigest()
    server.chat_store = ChatStore(folder / (name + ".sqlite3"))
    server.chat_store.progress_feed = server.stages.dialogue
    bridge = server.codex_chat = CodexChat(thread, captain, server.chat_store)
    try:
        bridge.connect()
    except (ChatError, OSError, KeyError):
        raise RuntimeError("Unable to attach to Codex. Check the running server and thread ID.") from None


def question_list(questions):
    """Only ordinary questions. A question without options takes free text."""
    if not isinstance(questions, list) or not questions:
        return
    result = []
    for q in questions:
        if (not isinstance(q, dict) or q.get("isSecret") or q.get("is_secret")
                or not isinstance(q.get("id"), str) or not q["id"]
                or not isinstance(q.get("question"), str) or not q["question"].strip()
                or len(q["question"]) > 8000):
            return
        if q.get("options") is not None and not isinstance(q["options"], list):
            return
        options = []
        for opt in q.get("options") or []:
            if not isinstance(opt, dict) or not isinstance(opt.get("label"), str) or not opt["label"].strip():
                return
            options.append(dict(label=opt["label"], description=opt.get("description") or ""))
        result.append(dict(question=q["question"], options=options, other=not options or q.get("isOther") is True))
    if len({q["id"] for q in questions}) == len(questions):
        return result


def public_plan(rows):
    """Normalize public steps from app-server notifications or the update_plan tool."""
    order = ("completed", "inProgress", "pending")
    if not isinstance(rows, list) or not 1 <= len(rows) <= 128:
        return
    steps = []
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("step"), str) or not row["step"].strip():
            return
        status = "inProgress" if row.get("status") == "in_progress" else row.get("status")
        if status not in order:
            return
        # Never clip a plan inside an email, credential or code block before redaction.
        if len(row["step"]) > 1000:
            return
        steps.append((order.index(status), row["step"].strip()))
    if sum(i == 1 for i, _ in steps) == 1:
        steps.sort(key=lambda pair: pair[0])
        return dict(step=1 + sum(i == 0 for i, _ in steps), steps=[s for _, s in steps])


class CodexChat:
    def __init__(self, thread, captain, store):
        self.thread = thread
        self.tag = "Captain-" + str(int(captain[:2]))
        self.store = store
        self.lock = threading.RLock()
        self.send_lock = threading.Lock()
        self.pending = {}
        self.followup = Followup(store, self.tag)
        self.calls = {}
        self.echoes = deque(maxlen=HISTORY)
        self.started = set()
        self.online = False
        self.turn = None
        self.transport = None
        self.closed = threading.Event()
        self.accept_events = True
        self.task = dict(id=uuid4().hex, agentId="codex", captainId=captain, title="Codex",
                         status="Running", startedAt=int(time.time() * 1000), model="Codex")

        self.activity = Activity(store, self.tag, self.task["id"],source="codex",session=thread)

    def initialize(self, transport):
        self.transport = transport
        threading.Thread(target=self.listen, daemon=True).start()
        self.call("initialize", dict(clientInfo=dict(name="toda_chat", version="1.0"),
                                    capabilities=dict(experimentalApi=True)))
        self.write(dict(method="initialized", params={}))

    def connect(self, socket_path=None, *, loaded_only=False):
        path = socket_path or control_socket(Path.home(), os.environ)
        if not path:
            raise ChatError(503, "codex_offline")
        try:
            self.initialize(LocalSocket(path))
            if loaded_only and not self.is_loaded():
                raise ChatError(409, "not_loaded")
            self.resume()
        except Exception:
            self.close()
            raise

    def is_loaded(self):
        # A different client may own the active turn. Never infer ownership
        # from a matching folder or a thread that merely exists on disk.
        cursor = None
        for _ in range(20):
            page = self.call("thread/loaded/list", dict(cursor=cursor, limit=100))
            if self.thread in page["data"]:
                return True
            cursor = page.get("nextCursor")
            if not cursor:
                break
        return False

    def resume(self):
        # Do not fetch old turns, descriptions, previews or chat logs.
        result = self.call("thread/resume", dict(threadId=self.thread, excludeTurns=True))
        if result["thread"]["id"] != self.thread:
            raise ChatError(409, "wrong_thread")
        self.task["model"] = result.get("model") or "Codex"
        if result["thread"]["status"]["type"] == "active":
            # Metadata only, so a busy turn receives queued work instead of an interruption.
            page = self.call("thread/turns/list", dict(threadId=self.thread, limit=1,
                                                     sortDirection="desc", itemsView="notLoaded"))
            with self.lock:
                if not self.turn and page["data"] and page["data"][0]["status"] == "inProgress":
                    self.turn = page["data"][0]["id"]

    def write(self, data):
        with self.lock:
            try:
                if self.closed.is_set():
                    raise ChatError(503, "codex_offline")
                self.transport.send(data)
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
            for msg in self.transport:
                with self.lock:
                    if "method" in msg:
                        if (self.online and self.accept_events and not self.closed.is_set()
                                and msg.get("params", {}).get("threadId") == self.thread):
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
                        self.online = not self.closed.is_set() and result["thread"]["id"] == self.thread
                    if method == "turn/start":
                        self.turn = result["turn"]["id"]
                    future.set_result(result)
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ChatError):
            pass
        finally:
            self.closed.set()
            with self.lock:
                self.online = False
                self.task.pop("progress", None)
                self.pending.clear()
                for _, call in self.calls.values():
                    if not call.done():
                        call.set_exception(ChatError(503, "codex_offline"))

    def close(self):
        self.closed.set()
        self.online = False
        if self.transport:
            self.transport.close()

    def event(self, msg):
        method, p = msg["method"], msg["params"]
        if method == "turn/started":
            self.followup.expire()
            if self.turn != p["turn"]["id"]:
                self.task.pop("progress", None)
            self.turn = p["turn"]["id"]
        elif method == "turn/plan/updated" and self.turn and p.get("turnId") == self.turn:
            # Use only public plan steps from this turn. A plan without an
            # explicit current step cannot drive a centred progress rail.
            self.task.pop("progress", None)
            progress = public_plan(p.get("plan"))
            if progress:
                self.task["progress"] = progress
        elif method == "turn/completed":
            if self.turn == p["turn"]["id"]:
                self.turn = None
                self.task.pop("progress", None)
                state = p["turn"].get("status")
                if state in ("failed", "interrupted", "completed"):
                    self.activity.note("finish" if state == "completed" else "issue")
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
            self.followup.expire()
            key = uuid4().hex
            entry = self.store.append(dict(author=self.tag, text=questions[0]["question"],
                                           requiresConfirmation=True), choice=dict(key=key, questions=questions))
            self.activity.question(questions)
            self.pending[key] = dict(entry=entry, request=msg["id"], turnId=p["turnId"],
                                     ids=[q["id"] for q in p["questions"]], questions=questions)
        elif method == "item/started":
            item = p["item"]
            if self.turn and p["turnId"] == self.turn:
                self.activity.tool(item["type"])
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
                self.followup.expire()
                text = "\n".join(part["text"] for part in item["content"] if part["type"] == "text")
                for cid, original, entry in self.echoes:
                    if item.get("clientId") == cid or (not item.get("clientId") and text == original):
                        self.echoes.remove((cid, original, entry))
                        if entry:
                            self.store.set_delivery(entry, "submitted")
                            self.activity.observe("user", text, uid=cid)
                        return
                self.activity.observe("user",text,uid=item["id"])
                author = "You"
            elif item["type"] == "agentMessage":
                text = item["text"]
                final = item.get("phase") in (None, "final_answer")
                if not (not self.pending and final and self.followup.offer(text)):
                    self.activity.reply(text, client_id="codex-"+item["id"], final=final)
                else:
                    self.activity.observe("assistant", text, "question")
                return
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
        if isinstance(key, str) and key in self.followup.pending():
            return self.followup.answer(data, self.send)
        with self.lock:
            req = self.pending.get(key) if isinstance(key, str) else None
            if not self.online or data.get("threadId") != self.tag or not req or "selected" in req:
                raise ChatError(409, "choice_closed")
            if not isinstance(picks, list) or len(picks) != len(req["questions"]):
                raise ChatError(400, "invalid_choice")
            answers = {}
            for qid, question, pick in zip(req["ids"], req["questions"], picks):
                answers[qid] = dict(answers=pick_values(question, pick))
            self.write(dict(id=req["request"], result=dict(answers=answers)))
            self.activity.observe("user", " · ".join(v for a in answers.values() for v in a["answers"]), "choice")
            req["selected"] = picks

    def queue_message(self, message):
        cid = message["clientId"]
        result = self.call("thread/queue/add", dict(threadId=self.thread,
            clientUserMessageId=cid, input=[dict(type="text", text=message["text"])]))
        receipt = result.get("queuedSubmission") if isinstance(result, dict) else None
        if (not isinstance(receipt, dict) or not receipt.get("id")
                or receipt.get("clientUserMessageId") != cid):
            raise ChatError(409, "codex_rejected")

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
                echo = (cid, message["text"], None)
                self.echoes.append(echo)
            # Never fall back to steering, starting a second turn or another thread.
            try:
                if turn:
                    self.queue_message(message)
                else:
                    self.call("turn/start", dict(threadId=self.thread, clientUserMessageId=cid,
                              input=[dict(type="text", text=message["text"])]))
            except ChatError:
                with self.lock:
                    if echo in self.echoes:
                        self.echoes.remove(echo)
                raise
            with self.lock:
                waiting = turn and echo in self.echoes
                receipt = self.store.append(data, delivery="queued" if waiting else "submitted")
                if waiting:
                    self.echoes.remove(echo)
                    self.echoes.append((cid, message["text"], receipt))
            if not waiting:
                self.activity.observe("user",message["text"],uid=cid)
            self.followup.sent(cid)
            return receipt
