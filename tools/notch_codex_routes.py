"""Consent-gated links from discovered captain assignments to exact Codex threads."""
from collections import Counter
from hashlib import sha256
import json
import os
import sqlite3
import threading
import time
from uuid import UUID, uuid4

from notch_chat_store import ChatError, HISTORY, parse_message
from notch_codex import CodexChat, public_plan, question_list
from notch_activity import Activity
from notch_usage_sources import timestamp
from notch_questions import Followup
from notch_codex_transport import LocalSocket, Stdio, cli, control_socket
from notch_privacy import redact


def allowed(state):
    return bool(state.get("codexTasks") and state.get("codexChat"))


def valid_session(key):
    try:
        return isinstance(key, str) and str(UUID(key)) == key
    except ValueError:
        return False


def desktop_questions(name, args):
    """Normalize the two Codex desktop formats. These cards are display-only."""
    rows = args.get("questions") if isinstance(args, dict) else None
    if not isinstance(rows, list) or not rows:
        return
    if name == "request_user_input_async":
        normalized = []
        for i, row in enumerate(rows):
            if not isinstance(row, dict) or row.get("isSecret") or row.get("is_secret"):
                return
            labels = row.get("options")
            if labels is not None and not isinstance(labels, list):
                return
            normalized.append(dict(id=str(i), question=row.get("title"),
                                   options=[dict(label=s) for s in labels or []]))
        rows = normalized
    questions = question_list(rows)
    if not questions:
        return
    # Only the public display fields belong in chat or a notification banner.
    for q in questions:
        q["question"] = redact(q["question"]) or "Waiting for confirmation"
        for option in q["options"]:
            option["label"] = redact(option["label"]) or "…"
            option["description"] = redact(option["description"]) or ""
    return questions


def answered_items(item):
    """Return only the originating call and question index, never the user's answer."""
    prefix, suffix = "<send_user_message_question_reply>", "</send_user_message_question_reply>"
    for part in item.get("content") or []:
        if not isinstance(part, dict) or part.get("type") != "input_text":
            continue
        text = part.get("text")
        if not isinstance(text, str) or not text.strip().startswith(prefix) or not text.strip().endswith(suffix):
            continue
        try:
            replies = json.loads(text.strip()[len(prefix):-len(suffix)])
            if not isinstance(replies, list):
                continue
            for reply in replies:
                if not isinstance(reply, dict):
                    continue
                key = json.loads(reply.get("questionItemId") or "null")
                if (isinstance(key, list) and len(key) == 3 and key[0] == "request_user_input_async"
                        and isinstance(key[1], str) and type(key[2]) is int):
                    yield key[1], key[2]
        except (ValueError, TypeError, RecursionError):
            continue


class ReplyTail:
    """Tail new public events only. Never forward tool arguments or output."""
    def __init__(self, path):
        self.path = path
        self.requests = {}
        self.scanned_ms = time.time_ns()//1000000
        stat = path.stat()
        self.file = stat.st_dev, stat.st_ino
        self.offset = stat.st_size
        self.partial = False
        if self.offset:
            with path.open("rb") as stream:
                stream.seek(self.offset-1)
                self.partial = stream.read(1) != b"\n"

    def poll(self, link):
        started = time.time_ns()//1000000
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
                    captured = self.scanned_ms
                    if row.get("timestamp") is not None:
                        try:
                            captured = int(timestamp(row["timestamp"])*1000)
                        except (ValueError, TypeError, OverflowError, OSError):
                            captured = 0
                    item = row.get("payload")
                    if not isinstance(item, dict):
                        continue
                    if row.get("type") == "event_msg":
                        if item.get("type") in ("task_started", "task_complete", "turn_completed",
                                                 "turn_aborted", "turn_failed", "task_failed"):
                            link.progress = None
                        if item.get("type")=="user_message" and isinstance(item.get("message"),str):
                            cid = (item.get("clientUserMessageId") or item.get("client_user_message_id")
                                   or item.get("clientId") or item.get("client_id"))
                            if isinstance(cid, str) and cid in link.queued:
                                link.store.set_delivery(link.queued.pop(cid), "submitted")
                            link.activity.observe("user",item["message"],uid=str(start),observed_at=captured)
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
                    if item.get("type") == "function_call" and item.get("name") in (
                            "request_user_input", "request_user_input_async"):
                        # A private desktop RPC cannot be answered through the ordinary queue.
                        call = item.get("call_id")
                        if isinstance(call, str) and call in self.requests:
                            continue
                        args = json.loads(item.get("arguments") or "{}")
                        questions = desktop_questions(item["name"], args)
                        if questions:
                            link.followup.expire()
                            entry = link.store.append(
                                dict(author=link.tag, text=questions[0]["question"], requiresConfirmation=True),
                                choice=dict(key=uuid4().hex, questions=questions, external=True))
                            if isinstance(call, str) and call:
                                remaining = (set(range(len(questions))) if item["name"] == "request_user_input_async"
                                             else None)
                                self.requests[call] = (entry, remaining)
                            link.activity.question(questions,captured)
                        continue
                    if item.get("type") == "function_call_output":
                        # The async tool returns immediately, before the human answers.
                        call = item.get("call_id")
                        if call in self.requests and self.requests[call][1] is None:
                            link.store.resolve_choice(self.requests.pop(call)[0], [])
                        continue
                    if item.get("type") == "message" and item.get("role") == "user":
                        link.followup.expire()
                        if self.requests:
                            for call, index in answered_items(item):
                                entry, remaining = self.requests.get(call, (None, None))
                                if remaining is not None:
                                    remaining.discard(index)
                                    if not remaining:
                                        link.store.resolve_choice(entry, [])
                                        del self.requests[call]
                    if (item.get("type") != "message" or item.get("role") != "assistant"
                            or item.get("phase") not in (None, "commentary", "final_answer")):
                        continue
                    text = "\n".join(p["text"] for p in item.get("content", []) if isinstance(p, dict)
                                     and p.get("type") == "output_text" and isinstance(p.get("text"), str))
                except (ValueError, TypeError, AttributeError, RecursionError):
                    continue
                if item.get("phase") != "commentary" and link.writable and link.followup.offer(text, queued=True):
                    link.activity.observe("assistant",text,"question",observed_at=captured)
                    continue
                ident = sha256(f"{link.thread}:{start}".encode()).hexdigest()
                link.activity.reply(text, client_id="output-"+ident, final=item.get("phase") != "commentary",
                                    observed_at=captured)
            if self.offset==stat.st_size and not self.partial:
                self.scanned_ms = started


class Link:
    def __init__(self, task, path, store):
        self.thread = task["sessionId"]
        self.captain = task["captainId"]
        self.tag = "Captain-" + str(int(self.captain[:2]))
        self.store = store
        self.binding = uuid4().hex
        self.tail = ReplyTail(path)
        self.queued = {}
        self.followup = Followup(store, self.tag)
        self.writable = False
        self.activity = Activity(store, self.tag, task.get("id"),source="codex",session=self.thread)
        self.progress = None
        self.live = None
        self.checking = False
        self.retired = False
        self.idle = False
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

    def connection(self, executable, cfg):
        # Prefer the owning service so its other clients receive thread/queue/changed.
        # For a busy desktop thread the CLI may only access its persistent queue.
        path = control_socket(cfg.home, cfg.env)
        if path:
            rpc = CodexChat(self.thread, self.captain, self.store)
            try:
                rpc.initialize(LocalSocket(path))
                if rpc.is_loaded():
                    return rpc
            except (ChatError, OSError, ValueError, TypeError, KeyError):
                pass
            rpc.close()
        if not executable:
            raise ChatError(503, "codex_offline")
        rpc = CodexChat(self.thread, self.captain, self.store)
        try:
            rpc.initialize(Stdio(executable, cfg.home, cfg.env))
            return rpc
        except Exception:
            rpc.close()
            raise

    def preflight(self, data):
        message, _, digest = parse_message(data)
        if message["author"] != "You" or message["threadId"] != self.tag or not message.get("clientId"):
            raise ChatError(400, "invalid_message")
        if message["files"]:
            raise ChatError(400, "text_only")
        return message, self.store.preflight(message, digest)

    def enqueue(self, data, executable, cfg):
        message, prior = self.preflight(data)
        if prior is not None:
            return prior
        rpc = None
        try:
            rpc = self.connection(executable, cfg)
            if self.retired or self.live or not allowed(cfg.allowed()):
                raise ChatError(409, "wrong_thread")
            rpc.queue_message(message)
            receipt = self.store.append(data, delivery="queued")
            self.queued[message["clientId"]] = receipt
            if len(self.queued) > HISTORY:
                self.queued.pop(next(iter(self.queued)))
            self.followup.sent(message["clientId"])
            return receipt
        except (OSError, ValueError):
            raise ChatError(503, "codex_offline") from None
        finally:
            if rpc:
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
            with link.lock, self.lock:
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

    def sync(self, store, tasks, returning, logs, state):
        with self.lock:
            if not allowed(state):
                self.close()
                return {}, {}
            if self.cfg.allowed()["revision"] != state["revision"]:
                return {}, {}
            self.binary = cli(self.cfg.home, self.cfg.env, self.cfg.platform)
            path = control_socket(self.cfg.home, self.cfg.env)
            counts = Counter(t["captainId"] for t in tasks)
            valid, idle = {}, {}
            for task in [*tasks, *returning]:
                session = task.get("sessionId")
                if task["agentId"] != "codex" or not valid_session(session) or session not in logs:
                    continue
                tag = "Captain-" + str(int(task["captainId"][:2]))
                if task.get("active") is False:
                    if counts[task["captainId"]] or task["status"]=="Inactive":
                        continue
                    idle[tag] = task
                elif counts[task["captainId"]] != 1:
                    continue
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
                    link.activity = Activity(store, tag, task["id"],source="codex",session=session)
                    if link.live:
                        with link.live.lock:
                            link.live.activity = link.activity
            running = {t.get("sessionId") for t in tasks if t["agentId"] == "codex"}
            routes, pending = {}, {}
            for tag, link in list(self.links.items()):
                # Drain a final reply before detaching. A return address comes
                # only from a verified assignment, never from Home's project groups.
                keep = valid.get(tag) == link.thread or (
                    link.captain not in counts and logs.get(link.thread) == link.tail.path
                    and link.thread not in running)
                # Release a CLI started by Toda when its follow-up has finished.
                # The user's shared service and active turns are never terminated.
                release = (link.live and tag in idle and not link.lock.locked()
                           and getattr(link.live.transport, "private_pipe", False)
                           and not link.live.turn and not link.live.pending and not link.live.calls)
                if link.live and (release or not link.live.online):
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
                link.idle = tag in idle
                if (path and not link.live and not link.checking and tag in valid and not link.idle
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
                if link.idle and not link.live and (self.binary or path):
                    mode = "resume"
                routes[tag] = dict(binding=link.binding, mode=mode, scope=link.activity.scope)
                if link.idle:
                    routes[tag]["returnTitle"] = idle[tag]["title"]
            return routes, pending

    def resume_idle(self, link, binary):
        # Called only on an explicit send, under link.lock. No background
        # thread/resume for completed tasks and no retry after a write.
        chat = link.connection(binary, self.cfg)
        try:
            chat.accept_events = False
            with self.lock:
                if not link.idle or link.retired or not allowed(self.cfg.allowed()):
                    raise ChatError(409, "wrong_thread")
                stat = link.tail.path.stat()
                if (link.tail.path.is_symlink() or (stat.st_dev, stat.st_ino) != link.tail.file
                        or stat.st_size != link.tail.offset or link.tail.partial):
                    raise ChatError(409, "wrong_thread")
            chat.resume()
            with self.lock:
                if (self.links.get(link.tag) is not link or not link.idle or not chat.online
                        or not allowed(self.cfg.allowed())):
                    raise ChatError(409, "wrong_thread")
                chat.activity = link.activity
                chat.followup = link.followup
                chat.accept_events = True
                link.live = chat
                chat = None
                return link.live
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            raise ChatError(503, "codex_offline") from None
        finally:
            if chat:
                chat.close()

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
                resume = link.idle and not chat
            if data.get("route") not in ("live", "queue", "resume"):
                raise ChatError(409, "wrong_thread")
            if resume:
                _, prior = link.preflight(data)
                if prior is not None:
                    return prior, link.store.delivery(prior)
                chat = self.resume_idle(link, binary)
            if chat:
                entry = chat.send(data)
                return entry, link.store.delivery(entry)
            if binary and data.get("route") in ("queue", "resume"):
                entry = link.enqueue(data, binary, self.cfg)
                return entry, link.store.delivery(entry)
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
        delivery = None
        def submit(message):
            nonlocal delivery
            _, delivery = self.send(dict(message, route="queue", binding=link.binding))
        link.followup.answer(data, submit)
        return delivery
