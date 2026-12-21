"""Per-captain routing for discovered CLI turns. Never start a new conversation."""
from collections import Counter
import hashlib
import threading
import time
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
        self.queued = None
        self.opening = False
        self.error = False
        self.followup = Followup(store, self.tag)
        self.activity = Activity(store, self.tag, task["id"])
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
        self.queued = None
        self.detach()

    def events(self, task):
        record = self.record
        if self.activity.scope != task["id"]:
            self.activity = Activity(self.store, self.tag, task["id"])
            if self.peer:
                with self.peer.lock:
                    self.peer.activity = self.activity
        while record.events:
            kind, text = record.events.popleft()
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
                if kind == "tool":
                    self.activity.note("tool")
                elif kind == "step":
                    self.activity.reply(text, final=False)
                elif not self.followup.offer(text):
                    self.activity.reply(text)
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
        """Only a deliberate Send may resume an agent. Never hold the poll lock for CLI I/O."""
        r = link.record
        kind = ClaudeSession if r.source == "claude" else AcpSession
        peer = kind(r.source, r.sid, link.captain, link.store, NAMES[SOURCES[r.source]])
        peer.env = child_env(self.cfg, cmd)
        try:
            with self.lock:
                if not self.valid(link) or not link.queued or link.blocked():
                    return
            peer.connect(cmd, link.cwd)
            with self.lock:
                if not self.valid(link) or not link.queued or link.blocked():
                    return
                peer.activity = link.activity
                peer.followup = link.followup
                self.dispatch(link, peer)
                link.peer = peer
                peer = None
        except (OSError, ValueError, ChatError, TypeError, KeyError, AttributeError):
            pass
        finally:
            with self.lock:
                link.opening = False
                if peer and self.links.get(link.tag) is link:
                    self.fail(link)
            if peer:
                peer.close()

    def fail(self, link):
        link.error = True
        link.queued = None
        link.record.held = False
        link.activity.note("issue")

    def dispatch(self, link, peer):
        with peer.lock:
            peer.dispatch(link.queued[0])
            link.echo = hashlib.sha256(link.queued[0].strip().encode()).digest()
            link.queued = None
            link.error = False
            link.record.held = True

    def pump(self, link):
        if not link.queued or link.opening:
            return
        if time.monotonic() > link.queued[1] or (link.queued[2] and link.record.status == "Failure"):
            self.fail(link)
            return
        if link.blocked():
            return
        if not self.valid(link):
            self.fail(link)
            return
        if link.peer and link.peer.online:
            try:
                self.dispatch(link, link.peer)
            except ChatError:
                self.fail(link)
            return
        cmd = command(self.cfg, link.record.source)
        if not cmd:
            self.fail(link)
            return
        link.opening = True
        threading.Thread(target=self.connect, args=(link,cmd), daemon=True).start()

    def sync(self, store, tasks, recent, records, state):
        with self.lock:
            if self.cfg.allowed()["revision"] != state["revision"]:
                return {}, {}
            allowed = enabled(state)
            counts = Counter(t["captainId"] for t in tasks)
            chosen = {}
            for task in [*tasks, *recent]:
                source = task["agentId"]
                r = records.get((source, task.get("sessionId")))
                captain = task.get("captainId")
                if not captain or source not in allowed or not r or r.invalid:
                    continue
                tag = tag_for(task)
                old = self.links.get(tag)
                if task.get("active") is False:
                    if (counts[captain] or task["status"] == "Inactive" or
                            (not r.events and not (old and old.record is r))):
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
                self.pump(link)
                peer = link.peer
                writable = bool(link.cwd and r.cwd == link.cwd and command(self.cfg, r.source))
                pending.update(link.followup.pending())
                if peer:
                    with peer.lock:
                        pending.update({k:v.get("selected") for k,v in peer.pending.items()})
                waiting = bool(link.followup.pending() or peer and peer.pending)
                r.held = bool(link.queued or peer and peer.busy or waiting)
                if waiting:
                    task["status"] = "Waiting"
                elif link.error and task.get("active") is not False:
                    task["status"] = "Failure"
                mode = ("offline" if not writable else "pending" if link.queued else
                        "defer" if link.blocked() else "resume")
                routes[tag] = dict(binding=link.token, mode=mode, name=NAMES[SOURCES[r.source]],
                                   scope=link.activity.scope, failed=link.error)
            return routes, pending

    def send(self, data):
        msg, _, digest = parse_message(data)
        if msg["author"] != "You" or not msg.get("clientId"):
            raise ChatError(400,"invalid_message")
        if msg["files"] or msg.get("replyTo"):
            raise ChatError(400,"text_only")
        with self.lock:
            link = self.links.get(msg["threadId"])
            if (not link or data.get("binding") != link.token or data.get("route") not in ("resume","defer")
                    or not self.valid(link)):
                raise ChatError(409,"wrong_thread")
            prior = link.store.preflight(msg, digest)
            if prior is not None:
                return prior, "queued" if link.queued else "submitted"
            if link.queued or link.opening:
                raise ChatError(409,"agent_busy")
            if link.peer and link.peer.pending:
                raise ChatError(409,"choice_pending")
            if not command(self.cfg, link.record.source):
                raise ChatError(503,"agent_offline")
            receipt = link.store.append(data)
            link.followup.sent(msg["clientId"])
            link.queued = msg["text"], time.monotonic()+1800, link.blocked()
            link.record.held = True
            link.error = False
            self.pump(link)
            return receipt, "queued" if link.queued else "submitted"

    def answer(self, data):
        with self.lock:
            tag = data.get("threadId")
            link = self.links.get(tag) if isinstance(tag,str) else None
            if not link or not self.valid(link):
                raise ChatError(409,"choice_closed")
            if link.peer and isinstance(data.get("key"), str) and data["key"] in link.peer.pending:
                return link.peer.answer(data)
            def submit(message):
                self.send(dict(message, binding=link.token, route="resume"))
            link.followup.answer(data,submit)
            return "queued" if link.queued else "submitted"
