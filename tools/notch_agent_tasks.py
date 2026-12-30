"""Local CLI discovery. Only a validated session in its own workspace can become writable."""
from collections import deque
from dataclasses import dataclass, field
import hashlib
import json
import os
from pathlib import Path
import tempfile
import threading
import time
from typing import Optional
from uuid import UUID

from notch_agent_session import ACP, NAMES, AcpSession
from notch_chat_store import ChatError
from notch_connections import command_path
from notch_progress import visible_text
from notch_usage_paths import location
from notch_usage_sources import timestamp

SOURCES = {"claude": "claude", "antigravity": "antigravity", "cursor": "cursor", "grok-cli": "grok"}
DAY = 86400
STALE = 1800
LIMIT = 1024 * 1024
BAD = (ValueError, TypeError, AttributeError, KeyError, RecursionError, OverflowError, OSError)


def enabled(state):
    # A legacy usage-only or progress-only checkbox is not a full connection.
    return set(SOURCES).intersection(state.get("progress", ())).intersection(
        set(state.get("usage", ())) | {"grok-cli"})


def valid_id(sid):
    try:
        return isinstance(sid, str) and str(UUID(sid)) == sid
    except ValueError:
        return False


def directory(raw):
    if not isinstance(raw, str) or not raw or "\x00" in raw:
        return None
    path = Path(raw)
    if path.is_absolute() and path.is_dir():
        return path.resolve()


def command(cfg, source):
    binary = command_path(source, cfg.home, cfg.env, cfg.platform)
    if not binary or binary.suffix.lower() in (".cmd", ".bat"):
        return None
    return [str(binary), *ACP.get(SOURCES[source], ("claude",))[1:]]


def child_env(cfg, cmd):
    env = {k:v for k,v in cfg.env.items() if not k.startswith(("TODA_", "PYTHON"))}
    env["PATH"] = str(Path(cmd[0]).parent) + os.pathsep + env.get("PATH", os.defpath)
    env["NO_OPEN_BROWSER"] = "1"
    return env


class WorkspaceIndex:
    """Use advertised ACP session/list metadata. Never derive a path by decoding a slug."""
    def __init__(self, cfg):
        self.cfg = cfg
        self.lock = threading.Lock()
        self.paths = {}
        self.deadline = {}
        self.running = set()
        self.waiting = set()
        self.closed = False

    def lookup(self, source, sid):
        with self.lock:
            key = source, sid
            path = self.paths.get(key)
            new = key not in self.waiting
            self.waiting.add(key)
            if (not self.closed and source not in self.running and
                    (new or time.monotonic() >= self.deadline.get(source, 0))):
                self.running.add(source)
                threading.Thread(target=self.fetch, args=(source,), daemon=True).start()
            return path

    def fetch(self, source):
        found = {}
        peer = AcpSession(source, "", "01", None, "")
        try:
            cmd = command(self.cfg, source)
            if not cmd or source not in enabled(self.cfg.allowed()):
                return
            peer.env = child_env(self.cfg, cmd)
            with tempfile.TemporaryDirectory(prefix="toda-list-") as cwd:
                try:
                    caps = peer.initialize(cmd, cwd)
                    sessions = caps.get("sessionCapabilities") or {}
                    if not isinstance(sessions.get("list"), dict) or not (
                            caps.get("loadSession") or isinstance(sessions.get("resume"), dict)):
                        return
                    params = {}
                    for _ in range(5):
                        if self.closed or source not in enabled(self.cfg.allowed()):
                            return
                        page = peer.request("session/list", params)
                        for item in page["sessions"][:200]:
                            sid = item.get("sessionId")
                            path = directory(item.get("cwd"))
                            if valid_id(sid) and path:
                                key = source, sid
                                found[key] = path if found.get(key, path) == path else None
                        cursor = page.get("nextCursor")
                        if not isinstance(cursor, str) or not cursor:
                            break
                        params = dict(cursor=cursor)
                finally:
                    peer.close()
        except BAD + (ChatError,):
            found.clear()
        finally:
            with self.lock:
                self.running.discard(source)
                if not self.closed and source in enabled(self.cfg.allowed()):
                    self.paths = {k:v for k,v in self.paths.items() if k[0] != source}
                    self.paths.update({k:v for k,v in found.items() if k in self.waiting})
                    missing = any(k[0] == source and not self.paths.get(k) for k in self.waiting)
                    self.deadline[source] = time.monotonic() + (5 if missing and found else 30)

    def retain(self, keys):
        with self.lock:
            self.waiting.intersection_update(keys)
            self.paths = {k:v for k,v in self.paths.items() if k in keys}
            self.deadline = {s:v for s,v in self.deadline.items() if any(k[0]==s for k in keys)}

    def close(self):
        with self.lock:
            self.closed = True
            self.paths.clear()
            self.waiting.clear()


@dataclass
class Record:
    source: str
    sid: str
    path: Path
    identity: tuple
    cwd: Optional[Path] = None
    offset: int = 0
    modified: int = 0
    scanned_ms: int = 0
    started: int = 0
    ended: int = 0
    status: str = "Running"
    model: str = "—"
    turn: int = 0
    held: bool = False
    invalid: bool = False
    input_only: bool = False
    # Only events appended after the first scan. Drained by the owning link.
    events: deque = field(default_factory=lambda: deque(maxlen=64))

    @property
    def key(self):
        return self.source, self.sid

    def start(self, when, pos, fresh, digest=None):
        self.started, self.turn, self.ended = when, pos, 0
        self.status = "Running"
        if fresh:
            self.events.clear()
            self.events.append(("start", digest))

    def end(self, when, failed=False):
        self.ended = max(when, self.started)
        self.status = "Failure" if failed else "Completed"

    def read(self, row, pos, stamp, fresh, share_since=None):
        when = row.get("timestamp") or row.get("created_at")
        # File mtime also changes when a new line is appended. It cannot date old messages.
        captured = int(timestamp(when) * 1000) if when else self.scanned_ms
        when = captured if when else stamp
        msg = row.get("message") or {}
        if not isinstance(msg, dict):
            return
        role = row.get("role") or row.get("type")
        content = msg.get("content")
        terminal = False
        if self.source == "claude":
            if row.get("isSidechain") or row.get("isMeta"):
                return
            if row.get("sessionId") and row["sessionId"] != self.sid:
                self.invalid = True
                return
            if role not in ("user", "assistant") or row.get("sessionId") != self.sid:
                return
            if not self.cwd:
                self.cwd = directory(row.get("cwd"))
            if role == "user" and isinstance(content, list) and any(
                    isinstance(p, dict) and p.get("type") == "tool_result" for p in content):
                return
            terminal = msg.get("stop_reason") in ("end_turn", "stop_sequence", "max_tokens")
            if row.get("isApiErrorMessage"):
                self.end(when, True)
                return
        elif self.source == "antigravity":
            if row.get("type") == "ERROR_MESSAGE":
                self.end(when, True)
                return
            if row.get("source") in ("USER_EXPLICIT", "USER") and row.get("type") == "USER_INPUT":
                role = "user"
                content = row.get("content",content)
            elif row.get("source") == "MODEL" and row.get("type") == "PLANNER_RESPONSE":
                role = "assistant"
                content = row.get("content")
                terminal = row.get("status") == "DONE" and not row.get("tool_calls")
            else:
                return
        elif role == "turn_ended":
            self.end(when, row.get("status") in ("failed", "error", "failure"))
            return
        elif role == "user" and isinstance(content, list) and any(
                isinstance(p,dict) and p.get("type") == "tool_result" for p in content):
            return
        if role == "user":
            # Only the digest is needed for matching CLI echoes.
            prompt = visible_text(content) if fresh else ""
            self.start(when, pos, fresh, hashlib.sha256(prompt.strip().encode()).digest() if prompt else None)
            if prompt and share_since and captured>=share_since:
                self.events.append(("prompt",prompt,captured))
        elif role == "assistant":
            model = msg.get("model") or row.get("model")
            if isinstance(model, str) and model:
                self.model = model[:80]
            if fresh and self.started:
                text = visible_text(content)
                if text:
                    kind = "text" if terminal or self.source in ("cursor","grok-cli") else "step"
                    self.events.append((kind, text[:8000], captured if share_since else 0))
                elif isinstance(content, list) and any(isinstance(p, dict) and
                        p.get("type") == "tool_use" for p in content):
                    self.events.append(("tool", ""))
            if terminal:
                self.end(when)

    def scan(self, stat, fresh, share_since=None):
        started = time.time_ns()//1000000
        if (self.offset, self.modified) == (stat.st_size, stat.st_mtime_ns):
            self.scanned_ms = started
            return
        with self.path.open("rb") as stream:
            opened = os.fstat(stream.fileno())
            if (opened.st_dev, opened.st_ino) != self.identity:
                raise OSError()
            # Large pre-existing histories only need the latest turn.
            if not self.offset and stat.st_size > 8*LIMIT:
                stream.seek(stat.st_size - 8*LIMIT)
                stream.readline(LIMIT)
                self.offset = stream.tell()
            stream.seek(self.offset)
            while stream.tell() < stat.st_size:
                pos = stream.tell()
                raw = stream.readline(LIMIT)
                too_long = len(raw) == LIMIT
                while raw and not raw.endswith(b"\n") and len(raw) == LIMIT:
                    raw = stream.readline(LIMIT)
                if not raw.endswith(b"\n"):
                    break
                self.offset = stream.tell()
                if too_long:
                    continue
                try:
                    self.read(json.loads(raw), pos, int(stat.st_mtime*1000), fresh, share_since)
                except BAD:
                    continue
        self.modified = stat.st_mtime_ns
        if self.offset == stat.st_size:
            self.scanned_ms = started

    def task(self, now, retained=False):
        if not self.started or self.invalid or self.started > (now+60)*1000:
            return None
        status, ended = self.status, self.ended
        if self.held:
            status, ended = "Running", 0
        elif not ended and max(self.started, self.modified // 1000000) < (now - STALE)*1000:
            status, ended = "Inactive", max(self.started, self.modified // 1000000)
        digest = hashlib.sha256(f"{self.source}:{self.sid}:{self.turn}".encode()).hexdigest()[:24]
        title = self.cwd.name if self.cwd else ""
        task = dict(id="agent-"+digest, agentId=self.source, sessionId=self.sid,
                    title=title[:100] if title and self.sid not in title else NAMES[SOURCES[self.source]],
                    description=NAMES[SOURCES[self.source]],
                    model=self.model, status=status, startedAt=self.started)
        if ended:
            if ended < (now-DAY)*1000 and not retained:
                return None
            task.update(active=False, endedAt=max(self.started, ended))
        return task


class AgentDiscovery:
    def __init__(self, cfg):
        self.cfg = cfg
        self.index = WorkspaceIndex(cfg)
        self.records = {}
        self.since = time.time()
        self.prompts = {}

    def revoke(self, permitted):
        self.records = {k:r for k,r in self.records.items() if k[0] in permitted}
        if "grok-cli" not in permitted:
            self.prompts.clear()
        self.index.retain(self.records)

    def grok_inputs(self, now):
        """Some Grok builds create empty transcripts. Only consume the input envelope."""
        cache, latest = {}, {}
        for path in (self.cfg.home/".grok/sessions").glob("*/prompt_history.jsonl"):
            try:
                stat = path.stat()
                if path.is_symlink() or not now-DAY <= stat.st_mtime <= now+60:
                    continue
                version = (stat.st_mtime_ns, stat.st_size)
                old = self.prompts.get(path)
                if old and old[0] == version:
                    entries = old[1]
                else:
                    entries = {}
                    with path.open("rb") as f:
                        f.seek(max(0, stat.st_size-LIMIT))
                        if f.tell():
                            f.readline(LIMIT)
                        for line in f:
                            try:
                                row = json.loads(line)
                                sid = row.get("session_id")
                                stamp = timestamp(row["timestamp"])
                                if valid_id(sid) and not row.get("is_bash") and now-DAY <= stamp <= now+60:
                                    entries[sid] = int(stamp*1000)
                            except BAD:
                                continue
                cache[path] = version, entries
                for sid, stamp in entries.items():
                    latest[sid] = max(latest.get(sid, 0), stamp)
            except OSError:
                continue
        self.prompts = cache
        return latest

    def paths(self, source):
        home, env = self.cfg.home, self.cfg.env
        if source == "claude":
            root = location(env, "CLAUDE_CONFIG_DIR", home/".claude", home)/"projects"
            for path in root.glob("*/*.jsonl"):
                yield path.stem, path, None
        elif source == "antigravity":
            root = location(env, "TODA_AGY_BRAIN", home/".gemini/antigravity-cli/brain", home)
            for path in root.glob("*/.system_generated/logs/transcript.jsonl"):
                yield path.parents[2].name, path, None
        else:
            grok = source == "grok-cli"
            root = home/".grok/agent-host" if grok else home/".cursor"
            for path in root.glob("projects/*/agent-transcripts/*/*.jsonl"):
                if path.stem != path.parent.name:
                    continue
                cwd = None
                if grok:
                    meta = root/"sessions"/path.stem/"meta.json"
                    try:
                        if meta.is_symlink() or meta.stat().st_size > LIMIT:
                            continue
                        info = json.loads(meta.read_bytes())
                        workspaces = info.get("workspacePaths")
                        if info["sessionId"] != path.stem or info.get("isArchived") or len(workspaces) != 1:
                            continue
                        cwd = directory(workspaces[0])
                    except BAD:
                        continue
                yield path.stem, path, cwd

    def scan(self, state, now, retained=()):
        current, ambiguous = {}, set()
        remembered = set()
        prompts = self.grok_inputs(now) if "grok-cli" in enabled(state) else {}
        for source in sorted(enabled(state)):
            since = max(self.since, state["since"][source]/1000)
            try:
                for sid, path, cwd in self.paths(source):
                    if (not valid_id(sid) or path.is_symlink() or path.parent.is_symlink()
                            or not path.is_file()):
                        continue
                    try:
                        stat = path.stat()
                        prompt = prompts.get(sid) if source == "grok-cli" else None
                        key = source, sid
                        if retained and hashlib.sha256(f"{source}:{sid}".encode()).hexdigest() in retained:
                            remembered.add(key)
                        if (stat.st_mtime>now+60 or stat.st_mtime<now-DAY and key not in remembered) and not prompt:
                            continue
                        if key in current:
                            ambiguous.add(key)
                            continue
                        old = self.records.get(key)
                        identity = stat.st_dev, stat.st_ino
                        fresh = bool(old) or stat.st_mtime >= since
                        if old and (old.path != path or old.identity != identity or stat.st_size < old.offset
                                    or (stat.st_size == old.offset and stat.st_mtime_ns != old.modified)):
                            old, fresh = None, False
                        record = old or Record(source, sid, path, identity)
                        share_since = state.get("dialogueSince",{}).get(source)
                        record.scan(stat, fresh, share_since)
                        if not old and record.ended and record.ended < since*1000:
                            record.events.clear()
                        if source == "grok-cli":
                            record.cwd = cwd
                            record.input_only = not stat.st_size
                            if record.input_only and prompt and record.started != prompt:
                                record.start(prompt, prompt, prompt >= since*1000)
                        elif source in ("cursor", "antigravity") and record.started and (
                                not record.ended or record.events or record.cwd or record.held or key in remembered):
                            record.cwd = self.index.lookup(source, sid)
                        current[key] = record
                    except BAD:
                        continue
            except (OSError, RuntimeError):
                continue
        for key in ambiguous:
            current.pop(key, None)
        self.records = current
        self.index.retain(current)
        return [(r, task) for k,r in current.items() if (task := r.task(now, k in remembered))]
