"""Per-captain routing for discovered CLI turns. Never start a new conversation."""
from collections import Counter
import hashlib
import threading
from uuid import uuid4

from notch_activity import Activity
from notch_agent_session import AcpSession, ClaudeSession, NAMES
from notch_agent_tasks import SOURCES, child_env, command, enabled
from notch_chat_store import ChatError, parse_message
from notch_questions import Followup


def tag_for(task):
    return "Captain-" + str(int(task["captainId"][:2]))


class Binding:
    def __init__(self, store, task, record):
        self.store = store
        self.captain = task["captainId"]
        self.tag = tag_for(task)
        self.record = record
        self.token = uuid4().hex
        self.cwd = record.cwd
        self.peer = None
        self.opening = False
        self.error = False
        self.followup = Followup(store, self.tag)
        self.activity = Activity(store, self.tag, task["id"],source=record.source,session=record.sid)
        self.echo = None
        self.mirrored = False

    def detach(self):
        peer, self.peer = self.peer, None
        if peer:
            with peer.lock:
                peer.closed = True
                peer.online = False
                peer.finish()
            threading.Thread(target=peer.close, daemon=True).start()

    def close(self):
        self.record.held = False
        self.followup.expire()
        self.detach()

    def events(self, task):
        record = self.record
        if self.activity.scope != task["id"]:
            self.activity = Activity(self.store, self.tag, task["id"],source=record.source,session=record.sid)
            if self.peer:
                with self.peer.lock:
                    self.peer.activity = self.activity
        while record.events:
            kind, text, *stamp = record.events.popleft()
            captured = stamp[0] if stamp else 0
            if kind == "start":
                if self.peer and (self.peer.busy or (self.echo and text == self.echo)):
                    # The attached process also writes a transcript. Keep only its RPC response.
                    self.echo = None
                    self.mirrored = True
                    continue
                self.echo = None
                self.mirrored = False
                self.followup.expire()
                self.detach()
                self.error = False
            elif not self.mirrored and not (self.peer and self.peer.busy):
                if kind == "prompt":
                    self.activity.observe("user",text,observed_at=captured)
                elif kind == "tool":
                    self.activity.note("tool")
                elif kind == "step":
                    self.activity.reply(text, final=False, observed_at=captured)
                elif not self.followup.offer(text):
                    self.activity.reply(text, observed_at=captured)
                else:
                    self.activity.observe("assistant",text,"question",observed_at=captured)
        if record.ended:
            self.mirrored = False
        if self.peer:
            with self.peer.lock:
                if self.peer.task["status"] == "Failure":
                    self.error = True
                if "progress" in self.peer.task:
                    task["progress"] = self.peer.task["progress"]
                if not self.peer.online:
                    self.detach()

    def blocked(self):
        r = self.record
        return (not r.ended and not r.input_only and not self.mirrored) or bool(self.peer and self.peer.busy)


class AgentRoutes:
    def __init__(self, cfg):
        self.cfg = cfg
        self.lock = threading.RLock()
        self.links = {}

    def prune(self, permitted=()):
        with self.lock:
            for tag, link in list(self.links.items()):
                if link.record.source not in permitted:
                    self.links.pop(tag).close()

    def valid(self, link):
        r = link.record
        if (self.links.get(link.tag) is not link or r.source not in enabled(self.cfg.allowed())
                or r.invalid or not r.cwd or r.cwd != link.cwd or not r.cwd.is_dir()):
            return False
        try:
            stat = r.path.stat()
            return ((stat.st_dev, stat.st_ino) == r.identity and not r.path.is_symlink()
                    and stat.st_size == r.offset and stat.st_mtime_ns == r.modified)
        except OSError:
            return False

    def connect(self, link, cmd):
        """Resume a verified idle thread. A second CLI must not race the original turn."""
        r = link.record
        kind = ClaudeSession if r.source == "claude" else AcpSession
        peer = kind(r.source, r.sid, link.captain, link.store, NAMES[SOURCES[r.source]])
        peer.env = child_env(self.cfg, cmd)
        try:
            peer.connect(cmd, link.cwd)
            with self.lock:
                if not self.valid(link) or link.blocked():
                    raise ChatError(409, "wrong_thread")
                peer.activity = link.activity
                peer.followup = link.followup
                link.peer = peer
                peer = None
        except (OSError, ValueError, TypeError, KeyError, AttributeError, TimeoutError):
            raise ChatError(503, "agent_offline") from None
        finally:
            if peer:
                peer.close()

    def sync(self, store, tasks, returning, records, state):
        with self.lock:
            if self.cfg.allowed()["revision"] != state["revision"]:
                return {}, {}
            allowed = enabled(state)
            counts = Counter(t["captainId"] for t in tasks)
            chosen = {}
            for task in [*tasks, *returning]:
                source = task["agentId"]
                r = records.get((source, task.get("sessionId")))
                captain = task.get("captainId")
                if not captain or source not in allowed or not r or r.invalid:
                    continue
                tag = tag_for(task)
                if task.get("active") is False:
                    if counts[captain] or task["status"] == "Inactive":
                        continue
                elif counts[captain] != 1:
                    continue
                if tag not in chosen:
                    chosen[tag] = task, r
            for tag, link in list(self.links.items()):
                if tag not in chosen or chosen[tag][1] is not link.record or (
                        link.cwd and link.record.cwd and link.record.cwd != link.cwd):
                    self.links.pop(tag).close()
            routes, pending = {}, {}
            for tag, (task, r) in chosen.items():
                link = self.links.get(tag)
                if not link:
                    link = self.links[tag] = Binding(store, task, r)
                if not link.cwd:
                    link.cwd = r.cwd
                link.events(task)
                peer = link.peer
                writable = bool(link.cwd and r.cwd == link.cwd and command(self.cfg, r.source))
                pending.update(link.followup.pending())
                if peer:
                    with peer.lock:
                        pending.update({k:v.get("selected") for k,v in peer.pending.items()})
                waiting = bool(link.followup.pending() or peer and peer.pending)
                r.held = bool(link.opening or peer and peer.busy or waiting)
                if waiting:
                    task["status"] = "Waiting"
                elif link.error and task.get("active") is not False:
                    task["status"] = "Failure"
                mode = "offline" if not writable else "busy" if link.blocked() or link.opening else "resume"
                routes[tag] = dict(binding=link.token, mode=mode, name=NAMES[SOURCES[r.source]],
                                   scope=link.activity.scope, failed=link.error)
                if task.get("active") is False:
                    routes[tag]["returnTitle"] = task["title"]
            return routes, pending

    def send(self, data):
        msg, _, digest = parse_message(data)
        if msg["author"] != "You" or not msg.get("clientId"):
            raise ChatError(400, "invalid_message")
        if msg["files"] or msg.get("replyTo"):
            raise ChatError(400, "text_only")
        with self.lock:
            link = self.links.get(msg["threadId"])
            if (not link or data.get("binding") != link.token or data.get("route") not in ("resume", "busy")
                    or not self.valid(link)):
                raise ChatError(409, "wrong_thread")
            prior = link.store.preflight(msg, digest)
            if prior is not None:
                return prior, link.store.delivery(prior)
            if link.peer and link.peer.pending:
                raise ChatError(409, "choice_pending")
            if link.blocked() or link.opening:
                # No native queue was negotiated. Do not record an unsent message.
                raise ChatError(409, "agent_busy")
            cmd = command(self.cfg, link.record.source)
            if not cmd:
                raise ChatError(503, "agent_offline")
            connect = not link.peer or not link.peer.online
            link.opening = True
        try:
            if connect:
                self.connect(link, cmd)
            with self.lock:
                if not self.valid(link) or not link.peer or link.blocked():
                    raise ChatError(409, "wrong_thread")
                entry = link.peer.send(data)
                link.echo = hashlib.sha256(msg["text"].strip().encode()).digest()
                link.record.held = True
                link.error = False
                return entry, "submitted"
        except ChatError as exc:
            if exc.code == "agent_offline":
                link.error = True
            raise
        finally:
            with self.lock:
                link.opening = False

    def answer(self, data):
        with self.lock:
            tag = data.get("threadId")
            link = self.links.get(tag) if isinstance(tag,str) else None
            if not link or not self.valid(link):
                raise ChatError(409, "choice_closed")
            if link.peer and isinstance(data.get("key"), str) and data["key"] in link.peer.pending:
                return link.peer.answer(data)
        def submit(message):
            self.send(dict(message, binding=link.token, route="resume"))
        link.followup.answer(data,submit)
        return "submitted"
