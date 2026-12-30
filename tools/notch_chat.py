"""Loopback-only chat and macOS notification bridge for the preview."""
import hashlib
import json
import subprocess
import re
import os
import sqlite3
from pathlib import Path
from threading import Lock
from uuid import uuid4
from urllib.parse import parse_qs, urlsplit

from notch_chat_store import ChatError, ChatStore, DEFAULT_DB, MAX_REQUEST
from notch_stages import plan
from notch_activity import project_messages

_root = Path(__file__).resolve().parents[1]
_helpers = (_root.parents[1] / "Helpers" if _root.parent.name == "Resources"
            and _root.parents[1].name == "Contents" else _root / ".build")
HELPER = _helpers / "Notch Chat.app/Contents/MacOS/NotchChat"
lock = Lock()
captain_ids = {p.name for p in (Path(__file__).resolve().parents[1] /
               "assets/notch/captain-motion-01").glob("[0-9][0-9]-*") if p.is_dir()}


def active_assignments(rows):
    return {(t["id"], t["captainId"]): t for t in rows or []
            if t.get("active") is not False and
            t["status"].lower() not in ("done", "completed", "ended", "cancelled")}


def task_updates(old, new, initial):
    """Diff full snapshots once at the source. A file-count change is not a message."""
    for key in old.keys() - new.keys():
        yield dict(author="Captain-" + str(int(key[1][:2])), taskId=key[0], kind="status", text="Ended")
    for key, task in new.items():
        before = old.get(key, {})
        ask = task.get("requiresConfirmation", False)
        prompt = task.get("confirmationText", "").strip()
        if ask:
            if before.get("requiresConfirmation") and before.get("confirmationText", "").strip() == prompt:
                continue
        elif initial or (before.get("status", "").lower() == task["status"].lower()
                         and not before.get("requiresConfirmation")):
            continue
        yield dict(author="Captain-" + str(int(key[1][:2])), taskId=key[0], requiresConfirmation=ask,
                   kind="message" if ask else "status",
                   text=(prompt or "Waiting for confirmation") if ask else task["status"].strip()[:80])


class ChatBridge:
    def chat_json(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except (BrokenPipeError, ConnectionResetError):
            pass  # A closing panel may cancel an in-flight settings or inbox poll.

    def chat_local(self):
        port = self.server.server_port
        host = self.headers.get("Host")
        return (host in (f"127.0.0.1:{port}", f"localhost:{port}") and
                self.headers.get("Origin", "http://" + host) == "http://" + host and
                self.headers.get("X-Notch-Chat") == "1")

    def store(self):
        with lock:
            if not hasattr(self.server, "chat_store"):
                self.server.chat_store = ChatStore(getattr(self.server, "chat_db", DEFAULT_DB))
            self.server.chat_store.progress_feed = self.server.stages.dialogue
            return self.server.chat_store

    def chat_request(self, handle):
        if not self.chat_local():
            return self.chat_json(403, {})
        try:
            handle()
        except ChatError as error:
            self.chat_json(error.status, {"error": error.code})
        except (BrokenPipeError, ConnectionResetError):
            pass
        except (sqlite3.Error, OSError):
            self.chat_json(503, {"error": "storage_unavailable"})
        except (ValueError, RecursionError):
            self.chat_json(400, {"error": "invalid_request"})

    def chat_read(self):
        url = urlsplit(self.path)
        if url.path.startswith("/chat/files/"):
            match = re.fullmatch(r"/chat/files/([1-9][0-9]{0,15})/([0-9])", url.path)
            if not match:
                raise ChatError(404, "file_not_found")
            body = self.store().attachment(*map(int, match.groups()))
            self.send_response(200)
            self.send_header("Content-Type", "application/octet-stream")
            self.send_header("Content-Disposition", "attachment")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        after = int(parse_qs(url.query).get("after", ["0"])[0])
        if not 0 <= after < 2**53:
            raise ChatError(400, "invalid_cursor")
        params = parse_qs(url.query, keep_blank_values=True)
        thread = params.get("threadId", [None])[0]
        store = self.store()
        bridge = getattr(self.server, "agent_chat", None) or getattr(self.server, "codex_chat", None)
        if bridge:
            # The attachment owns its inbox. Do not also scan agent logs for this thread.
            with bridge.lock:
                result = store.read(after, thread, include_choices=True)
                visible = not thread or thread == bridge.tag
                pending = {key: req.get("selected") for key, req in bridge.pending.items()} if visible else {}
                if visible and bridge.online:
                    pending.update(bridge.followup.pending())
                state = "Failure" if not bridge.online else "Waiting" if pending else bridge.task["status"]
                manual = getattr(bridge, "manual", False)
                result.update(tasks=[dict(bridge.task, status=state)] if visible and not manual else [],
                              taskRevision=bridge.task["id"]+state, pendingChoices=pending,
                              agentSession=dict(captain=bridge.tag, binding=bridge.task["id"],
                                                name=bridge.task["title"], online=bridge.online,
                                                handoff=bridge.task["agentId"] if manual else None) if visible else None)
            session = getattr(bridge,"thread",None) or getattr(bridge,"session",None)
            return self.chat_snapshot(result, {bridge.task["id"]:session})
        permissions, tasks, recent, revision, routes, pending = self.discovered(store)
        result = store.read(after, thread, include_choices=bool(routes))
        if self.headers.get("X-Toda-Routes") == "1":
            result["localSenders"] = sorted(tag for tag in self.server.local_senders if not thread or tag == thread)
            result["agentRoutes"] = {k:v for k,v in routes.items() if not thread or k == thread}
            result["pendingChoices"] = {k:v for k,v in pending.items() if not thread or k in result.get("choices", {})}
        # Keep source session IDs inside the service. Only the opaque turn ID
        # goes to the UI. A stable revision avoids resetting animations on poll.
        visible = [{k:v for k,v in t.items() if k != "sessionId"} for t in tasks
                   if not thread or thread == "Captain-" + str(int(t["captainId"][:2]))]
        signature = hashlib.sha256(json.dumps([revision, visible], sort_keys=True).encode()).hexdigest()
        result.update(tasks=visible, taskRevision=signature)
        # Only the Home panel needs history. Thread inboxes and local senders
        # keep their active-only contract, and unchanged polls omit the rows.
        known = self.headers.get("X-Toda-History")
        if known is not None and not thread:
            history = [{k:v for k,v in t.items() if k != "sessionId"} for t in recent]
            digest = hashlib.sha256(json.dumps(history, sort_keys=True).encode()).hexdigest()
            result["recentRevision"] = digest
            if digest != known:
                result["recentTasks"] = history
        if permissions["progress"]:
            self.server.progress.request(store, tasks, self.server.codex_routes.routed_logs() | self.server.agent_logs)
        # Only trusted, attached routes can look up conversation memory. Never expose
        # native session IDs or allow mailbox task snapshots to choose a memory key.
        sessions = {t["id"]:t.get("sessionId") for t in tasks
                    if routes.get("Captain-"+str(int(t["captainId"][:2])),{}).get("scope")==t["id"]}
        self.chat_snapshot(result, sessions)

    def discovered(self, store, refresh=False):
        with self.server.discovery_lock:
            permissions = self.server.connections.allowed()
            with lock:
                manual = self.server.active_tasks
                revision = self.server.task_revision
            logs, records, returning = {}, {}, []
            tasks, recent = self.server.codex_tasks.snapshot(permissions, manual, refresh=refresh,
                                                           routes=logs, agent_records=records, returning=returning)
            routes, pending = self.server.codex_routes.sync(store, tasks, returning, logs, permissions)
            other, questions = self.server.agent_routes.sync(store, tasks, returning, records, permissions)
            self.server.agent_logs = frozenset(r.path for r in records.values() if r.started and not r.invalid)
            return permissions, tasks, recent, revision, {**routes, **other}, {**pending, **questions}

    def chat_snapshot(self, result, sessions=None):
        if self.headers.get("X-Toda-Routes") == "1":
            bridge = getattr(self.server, "agent_chat", None) or getattr(self.server, "codex_chat", None)
            project_messages(result, bridge, self.headers.get("X-Toda-Locale"))
        self.server.stages.project(result, self.headers.get("X-Toda-Progress"),
                                   self.headers.get("X-Toda-Locale"), self.store(), sessions)
        self.chat_json(200, result)

    def do_POST(self):
        self.chat_request(self.chat_write)

    def chat_write(self):
        if self.path == "/chat/provider" and (
                "Origin" not in self.headers or self.headers.get("Transfer-Encoding")
                or self.headers.get("Sec-Fetch-Site") == "cross-site"
                or self.headers.get_content_type() != "application/json"):
            raise ChatError(403, "forbidden")
        size = int(self.headers.get("Content-Length", "0"))
        limit = MAX_REQUEST if self.path == "/chat/inbox" else 65536
        if not 0 < size <= limit:
            raise ChatError(413, "request_limit")
        data = json.loads(self.rfile.read(size))
        if not isinstance(data, dict):
            raise ChatError(400, "invalid_request")
        bridge = getattr(self.server, "agent_chat", None) or getattr(self.server, "codex_chat", None)
        if self.path == "/chat/provider" or (self.path == "/chat/inbox" and ("provider" in data or "session" in data)):
            raise ChatError(410, "direct_chat_removed")
        if self.path == "/chat/handoff":
            if not bridge or not getattr(bridge,"manual",False):
                raise ChatError(409, "wrong_thread")
            return self.chat_json(201, {"id":bridge.record(data)})
        if not bridge and (self.path == "/chat/choice" or (self.path == "/chat/inbox" and "route" in data)):
            if ("Origin" not in self.headers or self.headers.get("Sec-Fetch-Site") == "cross-site"
                    or self.headers.get("Transfer-Encoding") or self.headers.get_content_type() != "application/json"):
                raise ChatError(403, "forbidden")
            with self.server.discovery_lock:
                _, _, _, _, routes, _ = self.discovered(self.store(), refresh=True)
                tag = data.get("threadId")
                route = routes.get(tag, {}) if isinstance(tag, str) else {}
                bridge = self.server.agent_routes if route.get("name") else self.server.codex_routes
            # A CLI handshake can take seconds. Keep polling and revocation available.
            if self.path == "/chat/inbox":
                ident, delivery = bridge.send(data)
                return self.chat_json(201, {"id": ident, "delivery": delivery})
        if self.path == "/chat/choice":
            delivery = bridge.answer(data)
            return self.chat_json(202, {"status": delivery or "submitted"})
        if bridge and self.path == "/chat/inbox":
            if data.get("binding") != bridge.task["id"]:
                raise ChatError(409, "wrong_thread")
            entry = bridge.send(data)
            return self.chat_json(201, {"id": entry, "delivery": self.store().delivery(entry)})
        if bridge and self.path == "/tasks/active":
            raise ChatError(409, "bound_session")
        if self.path == "/tasks/active":
            tasks = data.get("tasks")
            if not isinstance(tasks, list) or len(tasks) > 512:
                return self.chat_json(400, {})
            seen = set()
            for t in tasks:
                if not (isinstance(t, dict) and all(isinstance(t.get(k), str) and t[k].strip()
                        for k in ("id","agentId","title","model","status","captainId"))
                        and t["captainId"] in captain_ids and t["id"] not in seen
                        and (t.get("sessionId") is None or isinstance(t["sessionId"], str))
                        and type(t.get("requiresConfirmation", False)) is bool
                        and isinstance(t.get("confirmationText", ""), str)
                        and len(t.get("confirmationText", "")) <= 8000
                        and type(t.get("startedAt")) is int and 0 <= t["startedAt"] < 2**53):
                    return self.chat_json(400, {})
                seen.add(t["id"])
                progress = t.get("progress")
                if isinstance(progress, dict) and "steps" in progress and not plan(t):
                    return self.chat_json(400, {})
            store = self.store()
            with lock:
                previous = active_assignments(self.server.active_tasks)
                current = active_assignments(tasks)
                for message in task_updates(previous, current, not self.server.task_revision):
                    store.append(message, task_id=message["taskId"])
                self.server.codex_tasks.update_manual(previous, current, tasks)
                self.server.active_tasks, self.server.task_revision = list(current.values()), uuid4().hex
            return self.chat_json(200, {"status":"ok"})
        if self.path == "/chat/inbox":
            # Never downgrade a draft for a disconnected agent to a local receipt.
            if "binding" in data and (data.get("binding") != "mailbox" or
                                      data.get("threadId") not in self.server.local_senders):
                raise ChatError(409, "wrong_thread")
            entry = self.store().append(data)
            if data["author"] != "You":
                with lock:
                    self.server.local_senders.add(data["author"])
            return self.chat_json(201, {"id": entry})
        if self.path == "/chat/read":
            self.store().mark_read(data)
            return self.chat_json(200, {"status": "ok"})
        if self.path == "/chat/reaction":
            self.store().react(data)
            return self.chat_json(200, {"status": "ok"})
        if self.path not in ("/chat/enable", "/chat/notify"):
            return self.chat_json(404, {})
        enable = self.path == "/chat/enable"
        text = ""
        if not enable:
            text = self.store().claim_notification(data.get("id"))
            if text is None:
                return self.chat_json(200, {"status": "skipped"})
        if os.name == "nt" and os.environ.get("TODA_WINDOWS_APP") == "1":
            # Notify the tray through the private parent pipe. No chat contents on the lock screen.
            if not enable:
                print("TODA_CONFIRMATION", flush=True)
            return self.chat_json(200, {"status": "authorized" if enable else "delivered"})
        try:
            result = subprocess.run([str(HELPER), "enable" if enable else "deliver"],
                                    input=text, capture_output=True, text=True, timeout=90 if enable else 10)
            status = result.stdout.strip() if result.returncode == 0 else "error"
        except (OSError, subprocess.TimeoutExpired):
            status = "error"
        self.chat_json(200 if status != "error" else 503, {"status":status})
