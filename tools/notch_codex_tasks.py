"""Local Codex task discovery. No resume, prompts, replies, tool inputs or title fields."""
from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3
import threading
import time

from notch_usage_paths import location
from notch_usage_sources import timestamp


# Match the envelope itself, not strings that appear inside responses. Recent
# desktop builds put an ordinal between the timestamp and the event type.
EVENT = re.compile(rb'(?m)^\{[ \t]*"timestamp"\s*:\s*("[^"\n]{1,48}"|[0-9.]+)'
                   rb'[^\n]{0,90}?"type"\s*:\s*"event_msg"\s*,\s*"payload"\s*:\s*\{\s*'
                   rb'"type"\s*:\s*"(task_started|task_complete|turn_aborted|turn_cancelled|task_aborted|turn_completed)"')
STALE = 30 * 60
BLOCK = 512 * 1024


def lifecycle(path, size, after=0):
    """Find the last complete lifecycle header. Never decode the rest of a log row."""
    with path.open("rb") as f:
        end = size
        while end > after:
            start = max(after, end - BLOCK)
            f.seek(max(0, start - 1))
            data = f.read(end - f.tell() + 384)
            if start and not data.startswith(b"\n"):
                data = b" " + data
            for hit in reversed(list(EVENT.finditer(data))):
                if data.find(b"\n", hit.end()) < 0 and end == size:
                    # A partially written final record will be retried next poll.
                    continue
                return hit[2] == b"task_started", int(timestamp(json.loads(hit[1])) * 1000)
            end = start
    return None


def metadata(root, paths):
    """Only ask the local index for selected columns of recently modified rollouts."""
    if not paths:
        return {}
    databases = sorted(root.glob("state_*.sqlite"), key=lambda p: p.stat().st_mtime, reverse=True)
    if not databases:
        return {}
    result = {}
    try:
        with closing(sqlite3.connect(databases[0].resolve().as_uri() + "?mode=ro", uri=True, timeout=.1)) as db:
            names = [str(path) for path in paths]
            for i in range(0, len(names), 50):
                group = names[i:i+50]
                sql = ("SELECT rollout_path, cwd, model, archived FROM threads WHERE rollout_path IN (" +
                       ",".join("?" for _ in group) + ")")
                for path, cwd, model, archived in db.execute(sql, group):
                    result[Path(path)] = (Path(cwd).name[:100] if cwd else "", (model or "")[:80], archived)
    except (sqlite3.Error, OSError, TypeError):
        pass  # CLI-only installations may have no usable thread index.
    return result


class CodexTasks:
    def __init__(self, config, captains):
        self.config = config
        self.captains = sorted(captains)
        self.lock = threading.Lock()
        self.cache = {}
        self.assignments = {}
        self.rows = []
        self.deadline = 0
        self.key = None

    def reset(self):
        self.cache.clear()
        self.assignments.clear()
        self.rows = []
        self.deadline = 0
        self.key = None

    def scan(self, now):
        root = location(self.config.env, "CODEX_HOME", self.config.home / ".codex", self.config.home)
        folder = root / "sessions"
        if not folder.is_dir():
            self.cache.clear()
            return []
        cache = {}
        active = []
        for path in folder.rglob("*.jsonl"):
            try:
                if path.is_symlink() or not path.is_file():
                    continue
                stat = path.stat()
                if stat.st_mtime < now - STALE or stat.st_mtime > now + 60:
                    continue
                identity = (stat.st_dev, stat.st_ino)
                fingerprint = (identity, stat.st_size, stat.st_mtime_ns)
                previous = self.cache.get(path)
                state = previous[1] if previous else None
                if not previous or previous[0] != fingerprint:
                    append = previous and previous[0][0] == identity and previous[0][1] < stat.st_size
                    offset = max(0, previous[0][1] - 384) if append else 0
                    state = lifecycle(path, stat.st_size, offset) or (state if append else None)
                cache[path] = (fingerprint, state)
                if state and state[0] and 0 < state[1] <= (now + 60) * 1000:
                    active.append((state[1], path))
            except (OSError, TypeError, ValueError, OverflowError):
                continue
        self.cache = cache
        info = metadata(root, [path for _, path in active])
        rows = []
        for started, path in sorted(active):
            project, model, archived = info.get(path, ("", "", False))
            if archived:
                continue
            session = path.stem[-36:] if path.stem.startswith("rollout-") else path.stem
            key = hashlib.sha256((session + ":" + str(started)).encode()).hexdigest()[:24]
            rows.append(dict(id="codex-" + key, agentId="codex", sessionId=session,
                             title=project or "Codex", model=model or "—",
                             status="Running", startedAt=started))
        return rows

    def snapshot(self, state, manual):
        """Prefer explicit tasks and preserve each live turn's captain across polls."""
        with self.lock:
            if not state.get("codexTasks") or not self.captains:
                self.reset()
                return list(manual)
            key = state["revision"]
            if self.key != key:
                self.reset()
                self.key = key
            if time.monotonic() >= self.deadline:
                try:
                    self.rows = self.scan(time.time())
                except OSError:
                    self.rows = []
                self.deadline = time.monotonic() + 2
            if self.config.allowed()["revision"] != key:
                self.reset()
                return list(manual)
            bound = {t.get("sessionId") for t in manual if t["agentId"].casefold() == "codex"}
            used = {t["captainId"] for t in manual}
            ids = {t["id"] for t in manual}
            rows = [row for row in self.rows if row["sessionId"] not in bound and row["id"] not in ids
                    and None not in bound]
            keep = {row["id"] for row in rows}
            self.assignments = {k:v for k,v in self.assignments.items() if k in keep and v not in used}
            used.update(self.assignments.values())
            result = list(manual)
            for row in rows:
                captain = self.assignments.get(row["id"])
                if not captain:
                    captain = next((c for c in self.captains if c not in used), None)
                    if captain:
                        self.assignments[row["id"]] = captain
                        used.add(captain)
                    else:
                        captain = self.captains[len(result) % len(self.captains)]
                result.append(dict(row, captainId=captain))
            return result
