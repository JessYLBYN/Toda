"""Durable, bounded inbox shared by the local Toda preview and its senders."""
import base64
import hashlib
import json
import re
import os
import sys
import sqlite3
from contextlib import closing
from pathlib import Path

DEFAULT_DB = (Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData/Local") / "Toda/chat.sqlite3"
              if sys.platform == "win32" else Path.home() / "Library/Application Support/Toda/chat.sqlite3")
HISTORY = 256
MAX_FILES = 8
MAX_BYTES = 10 * 1024 * 1024
MAX_REQUEST = 4 * ((MAX_BYTES + 2) // 3) + 256 * 1024
REACTIONS = ("👍", "❤️", "🎉")


class ChatError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


def valid_id(value):
    return type(value) is int and 0 < value < 2**53


def valid_thread(value):
    return isinstance(value, str) and bool(re.fullmatch(r"Captain-(?:[1-9]|[12][0-9]|30)", value))


def thread_of(message):
    """Only unambiguous legacy recipients can enter a private conversation."""
    author = message.get("author")
    mentions = message.get("mentions", [])
    if author == "You":
        recipient = message.get("threadId") or (mentions[0] if len(mentions) == 1 else None)
        if valid_thread(recipient) and mentions in ([], [recipient]):
            return recipient
    elif valid_thread(author) and mentions in ([], ["self"]) and message.get("threadId", author) == author:
        return author


def confirmation(message):
    return (message["author"] != "You" and message.get("kind") != "status" and
            message.get("requiresConfirmation", "self" in message["mentions"]))


def parse_message(data):
    author, text = data.get("author"), data.get("text")
    mentions = data.get("mentions", [])
    files = data.get("files", [])
    client_id = data.get("clientId")
    reply_to = data.get("replyTo")
    if (not isinstance(author, str) or not author.strip() or len(author) > 80 or
            not isinstance(text, str) or len(text) > 8000 or
            not isinstance(mentions, list) or len(mentions) > 1 or
            ("threadId" in data and not valid_thread(data["threadId"])) or
            data.get("kind", "message") not in ("message", "status") or
            type(data.get("requiresConfirmation", False)) is not bool or
            not all(isinstance(m, str) and 0 < len(m) <= 128 for m in mentions) or
            not isinstance(files, list) or not (text.strip() or files) or
            (client_id is not None and (not isinstance(client_id, str) or
             not re.fullmatch(r"[A-Za-z0-9_-]{1,100}", client_id))) or
            (reply_to is not None and not valid_id(reply_to))):
        raise ChatError(400, "invalid_message")
    if len(files) > MAX_FILES:
        raise ChatError(413, "file_limit")

    thread = thread_of(data)
    kind = data.get("kind", "message")
    if (not thread or (author == "You" and (kind == "status" or data.get("requiresConfirmation"))) or
            (kind == "status" and (files or reply_to or data.get("requiresConfirmation")))):
        raise ChatError(400, "invalid_message")
    message = dict(author=author, text=text, mentions=[thread] if author == "You" else mentions,
                   threadId=thread, kind=kind, requiresConfirmation=confirmation(dict(data, mentions=mentions)),
                   files=[])
    if client_id is not None:
        message["clientId"] = client_id
    if reply_to is not None:
        message["replyTo"] = reply_to
    blobs = []
    size = 0
    digest = hashlib.sha256()
    for file in files:
        if not isinstance(file, dict):
            raise ChatError(400, "invalid_file")
        name, mime, encoded = (file.get(k) for k in ("name", "type", "data"))
        if (not isinstance(name, str) or not name.strip() or name in (".", "..") or
                len(name) > 255 or re.search(r"[\x00-\x1f/\\]", name) or
                not isinstance(mime, str) or len(mime) > 128 or not isinstance(encoded, str)):
            raise ChatError(400, "invalid_file")
        try:
            content = base64.b64decode(encoded, validate=True)
        except ValueError:
            raise ChatError(400, "invalid_file") from None
        size += len(content)
        if size > MAX_BYTES:
            raise ChatError(413, "file_limit")
        message["files"].append(dict(name=name, type=mime, size=len(content)))
        blobs.append(content)
        digest.update(hashlib.sha256(content).digest())
    digest.update(json.dumps(message, ensure_ascii=False).encode())
    return message, blobs, digest.digest()


def summary(message):
    return message["text"].strip() or ", ".join(f["name"] for f in message["files"])


class ChatStore:
    def __init__(self, path=DEFAULT_DB):
        self.path = Path(path)
        self.path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.path.touch(mode=0o600, exist_ok=True)
        with closing(self.connect()) as db:
            db.executescript("""
                CREATE TABLE IF NOT EXISTS messages (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    client_id TEXT UNIQUE,
                    fingerprint BLOB NOT NULL,
                    payload TEXT NOT NULL,
                    notified INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS attachments (
                    message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
                    position INTEGER NOT NULL,
                    content BLOB NOT NULL,
                    PRIMARY KEY (message_id, position)
                );
                CREATE TABLE IF NOT EXISTS reactions (
                    message_id INTEGER REFERENCES messages(id) ON DELETE CASCADE,
                    emoji TEXT NOT NULL,
                    PRIMARY KEY (message_id, emoji)
                );
                CREATE TABLE IF NOT EXISTS conversation_reads (
                    thread TEXT PRIMARY KEY,
                    through_id INTEGER NOT NULL
                );
            """)

    def connect(self):
        db = sqlite3.connect(self.path)
        db.execute("PRAGMA foreign_keys = ON")
        return db

    @staticmethod
    def _prior_or_quote(db, message, digest):
        client_id = message.get("clientId")
        if client_id:
            prior = db.execute("SELECT id, fingerprint FROM messages WHERE client_id=?",
                               (client_id,)).fetchone()
            if prior:
                if prior[1] != digest:
                    raise ChatError(409, "client_id_conflict")
                return prior[0]
        if "replyTo" in message:
            row = db.execute("SELECT payload FROM messages WHERE id=?",
                             (message["replyTo"],)).fetchone()
            if not row:
                raise ChatError(409, "reply_expired")
            original = json.loads(row[0])
            if thread_of(original) != message["threadId"]:
                raise ChatError(409, "reply_thread_mismatch")
            message["reply"] = dict(id=message["replyTo"], author=original["author"],
                                    text=summary(original)[:300])

    def preflight(self, message, digest):
        """Reject bad quotes or a conflicting retry before sending anything to the agent."""
        with closing(self.connect()) as db:
            return self._prior_or_quote(db, message, digest)

    def append(self, data, *, choice=None, activity=None, task_id=None, delivery=None):
        message, blobs, digest = parse_message(data)
        # Only the attached agent can create an actionable request. Never accept
        # a request ID or options supplied by a generic inbox POST.
        if choice is not None:
            message["choice"] = choice
        if activity is not None:
            message["activity"] = activity
        if task_id is not None:
            message["taskId"] = task_id
        # Delivery is set only by the transport, never by the incoming payload.
        if delivery:
            message["delivery"] = delivery
        client_id = message.get("clientId")
        with closing(self.connect()) as db, db:
            # Resolve retries and quotes in the same transaction as the attachment bytes.
            db.execute("BEGIN IMMEDIATE")
            prior = self._prior_or_quote(db, message, digest)
            if prior is not None:
                return prior
            entry_id = db.execute(
                "INSERT INTO messages(client_id, fingerprint, payload) VALUES(?,?,?)",
                (client_id, digest, json.dumps(message, ensure_ascii=False))).lastrowid
            db.executemany("INSERT INTO attachments VALUES(?,?,?)",
                           ((entry_id, i, blob) for i, blob in enumerate(blobs)))
            db.execute("DELETE FROM messages WHERE id <= ?", (entry_id - HISTORY,))
            return entry_id

    def delivery(self, entry_id):
        with closing(self.connect()) as db:
            row = db.execute("SELECT payload FROM messages WHERE id=?", (entry_id,)).fetchone()
        return json.loads(row[0]).get("delivery") if row else None

    def set_delivery(self, entry_id, state):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT payload FROM messages WHERE id=?", (entry_id,)).fetchone()
            if not row:
                return
            message = json.loads(row[0])
            if message.get("delivery") != "queued":
                return
            message["delivery"] = state
            db.execute("UPDATE messages SET payload=? WHERE id=?", (json.dumps(message), entry_id))

    def resolve_choice(self, entry_id, selected):
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT payload FROM messages WHERE id=?", (entry_id,)).fetchone()
            if not row:
                return
            message = json.loads(row[0])
            message["choice"]["selected"] = selected
            message["requiresConfirmation"] = False
            db.execute("UPDATE messages SET payload=? WHERE id=?", (json.dumps(message), entry_id))

    def mark_read(self, data):
        thread, entry_id = data.get("threadId"), data.get("id")
        if not valid_thread(thread) or not valid_id(entry_id):
            raise ChatError(400, "invalid_receipt")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT payload FROM messages WHERE id=?", (entry_id,)).fetchone()
            if not row or thread_of(json.loads(row[0])) != thread:
                raise ChatError(409, "invalid_receipt")
            db.execute("""INSERT INTO conversation_reads(thread, through_id) VALUES(?,?)
                ON CONFLICT(thread) DO UPDATE SET through_id=max(through_id, excluded.through_id)""",
                       (thread, entry_id))

    def read(self, after, thread=None, *, include_choices=False):
        if thread is not None and not valid_thread(thread):
            raise ChatError(400, "invalid_thread")
        with closing(self.connect()) as db, db:
            # Read the cursor and rows from one snapshot so a concurrent send can't be skipped.
            db.execute("BEGIN")
            oldest, cursor = db.execute("SELECT min(id), max(id) FROM messages").fetchone()
            reads = {tag: value for tag, value in db.execute("SELECT thread, through_id FROM conversation_reads")
                     if thread is None or thread == tag}
            messages = []
            choices = {}
            allowed = set()
            for entry_id, payload in db.execute(
                    "SELECT id, payload FROM messages WHERE id > ? ORDER BY id",
                    (0 if thread or include_choices else after,)):
                message = json.loads(payload)
                tag = thread_of(message)
                if not tag or (thread and thread != tag):
                    continue
                allowed.add(entry_id)
                message.pop("deliveryRun", None)
                message.pop("delivery", None)
                if "choice" in message:
                    choices[message["choice"]["key"]] = message["choice"].get("selected")
                if entry_id <= after:
                    continue
                if "threadId" not in message:
                    # A legacy group quote might reference another captain.
                    message.pop("reply", None)
                    message.pop("replyTo", None)
                    message["threadId"] = tag
                message["requiresConfirmation"] = confirmation(message)
                message.pop("session", None)
                message["id"] = entry_id
                for i, file in enumerate(message["files"]):
                    file["url"] = f"/chat/files/{entry_id}/{i}"
                messages.append(message)
            reactions = {}
            for entry_id, emoji in db.execute("SELECT message_id, emoji FROM reactions"):
                if thread and entry_id not in allowed:
                    continue
                reactions.setdefault(entry_id, []).append(emoji)
            result = dict(cursor=cursor or 0, oldest=oldest, messages=messages,
                          reactions=reactions, readThrough=reads)
            if choices:
                result["choices"] = choices
            return result

    def activity(self, thread, scope, cursor):
        """Read only server-inserted markers for a single captain and turn."""
        if not valid_thread(thread) or not scope or not valid_id(cursor):
            return []
        markers = []
        with closing(self.connect()) as db:
            for payload, in db.execute("SELECT payload FROM messages WHERE id <= ? ORDER BY id", (cursor,)):
                message = json.loads(payload)
                if message["author"] != thread or message.get("requiresConfirmation"):
                    continue
                marker = message.get("activity")
                if marker and marker.get("scope") == scope:
                    markers.append(marker)
        return markers

    def attachment(self, entry_id, position):
        with closing(self.connect()) as db:
            row = db.execute("SELECT content FROM attachments WHERE message_id=? AND position=?",
                             (entry_id, position)).fetchone()
            if not row:
                raise ChatError(404, "file_not_found")
            return row[0]

    def react(self, data):
        entry_id, emoji, active = (data.get(k) for k in ("id", "emoji", "active"))
        if not valid_id(entry_id) or emoji not in REACTIONS or type(active) is not bool:
            raise ChatError(400, "invalid_reaction")
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            if not db.execute("SELECT 1 FROM messages WHERE id=?", (entry_id,)).fetchone():
                raise ChatError(404, "message_not_found")
            if active:
                db.execute("INSERT OR IGNORE INTO reactions VALUES(?,?)", (entry_id, emoji))
            else:
                db.execute("DELETE FROM reactions WHERE message_id=? AND emoji=?", (entry_id, emoji))

    def claim_notification(self, entry_id):
        if not valid_id(entry_id):
            return None
        with closing(self.connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT payload FROM messages WHERE id=? AND notified=0",
                             (entry_id,)).fetchone()
            if not row:
                return None
            message = json.loads(row[0])
            tag = thread_of(message)
            if not tag or not confirmation(message) or db.execute(
                    "SELECT 1 FROM conversation_reads WHERE thread=? AND through_id>=?",
                    (tag, entry_id)).fetchone():
                return None
            db.execute("UPDATE messages SET notified=1 WHERE id=?", (entry_id,))
            return summary(message)
