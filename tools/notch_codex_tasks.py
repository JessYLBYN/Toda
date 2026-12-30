"""Local Codex task discovery. No resume, prompts, replies, tool inputs or title fields."""
from collections import Counter
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import tempfile
import threading
import time

from notch_usage_paths import location
from notch_usage_sources import timestamp
from notch_agent_tasks import AgentDiscovery, enabled


# Match the envelope itself, not strings that appear inside responses. Recent
# desktop builds put an ordinal between the timestamp and the event type.
EVENT = re.compile(rb'(?m)^\{[ \t]*"timestamp"\s*:\s*("[^"\n]{1,48}"|[0-9.]+)'
                   rb'[^\n]{0,90}?"type"\s*:\s*"event_msg"\s*,\s*"payload"\s*:\s*\{\s*'
                   rb'"type"\s*:\s*"(task_started|task_complete|turn_aborted|turn_cancelled|task_aborted|turn_completed|turn_failed|task_failed)"')
STALE = 30 * 60
BLOCK = 512 * 1024
ROTATION = 24 * 60 * 60
HISTORY_SECONDS = 24 * 60 * 60


def lifecycle(path, size, after=0, previous=None):
    """Pair the latest start with its terminal event, decoding only event headers."""
    terminal = None
    with path.open("rb") as f:
        end = size
        newline = False
        while end > after:
            start = max(after, end - BLOCK)
            f.seek(max(0, start - 1))
            data = f.read(end - f.tell() + 384)
            if start and not data.startswith(b"\n"):
                data = b" " + data
            last = len(data) if newline else data.rfind(b"\n")
            for hit in reversed(list(EVENT.finditer(data))):
                if hit.end() > last:
                    # A partially written final record will be retried next poll.
                    continue
                when = int(timestamp(json.loads(hit[1])) * 1000)
                if hit[2] == b"task_started":
                    return (when, *(terminal or (None, "Running")))
                if not terminal:
                    status = ("Completed" if hit[2] in (b"task_complete", b"turn_completed")
                              else "Failure" if hit[2].endswith(b"_failed") else "Cancelled")
                    terminal = when, status
            newline = last >= 0
            end = start
    return (previous[0], *terminal) if previous and terminal else previous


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
                    result[Path(path)] = (Path(cwd) if cwd else None, (model or "")[:80], archived)
    except (sqlite3.Error, OSError, TypeError):
        pass  # CLI-only installations may have no usable thread index.
    return result


class CaptainRotation:
    """Session ownership survives the separate, rolling 24-hour assignment list."""
    def __init__(self, path, captains):
        self.path = path
        self.captains = sorted(captains)
        self.owners_path = path.with_name("captain-owners.json")
        self.owners = {}
        try:
            saved = json.loads(self.owners_path.read_bytes())
            if isinstance(saved, dict):
                for key, crew in saved.items():
                    if re.fullmatch(r"[a-f0-9]{64}", key) and isinstance(crew, list):
                        valid = list(dict.fromkeys(c for c in crew if c in self.captains))
                        if valid:
                            self.owners[key] = valid
        except (OSError, ValueError, RecursionError):
            pass
        self.records = {}
        try:
            for key, captain, assigned in json.loads(path.read_bytes()):
                if (isinstance(key, str) and re.fullmatch(r"(?:codex|agent)-[a-f0-9]{24}|pinned-\d{2}", key)
                        and captain in self.captains and type(assigned) in (float, int)
                        and 0 < assigned <= time.time() + 60):
                    self.records[key] = (captain, assigned)
        except (OSError, TypeError, ValueError, RecursionError):
            self.records.clear()
        self.running = set(self.records)

    @staticmethod
    def write(path, payload):
        try:
            path.parent.mkdir(parents=True, mode=0o700, exist_ok=True)
            fd, name = tempfile.mkstemp(dir=path.parent, prefix=".rotation-")
            try:
                with os.fdopen(fd, "w") as file:
                    json.dump(payload, file)
                os.replace(name, path)
            finally:
                Path(name).unlink(missing_ok=True)
        except OSError:
            pass  # Continue rotating in memory if the data directory is read-only.

    def save(self, records):
        if records != self.records:
            self.records = records
            self.write(self.path, [[key, *value] for key, value in records.items()])

    @staticmethod
    def session_key(session, source="codex"):
        return hashlib.sha256((source + ":" + session).encode()).hexdigest()

    def remember(self, assignments, *, explicit=False):
        changed = False
        for key, captain in assignments:
            crew = self.owners.setdefault(key, [])
            if explicit and crew and crew[0] != captain:
                crew[:] = [captain] + [c for c in crew if c != captain]
                changed = True
            elif captain not in crew:
                # Temporary cover never displaces the original owner.
                crew.append(captain)
                changed = True
        if changed:
            self.write(self.owners_path, self.owners)

    def note_pinned(self, tasks, now):
        # An external sender can start and finish a job between inbox polls.
        # No external IDs or task content belong in the rotation file.
        self.remember(((self.session_key(t["sessionId"]), t["captainId"]) for t in tasks
                       if t["agentId"].casefold() == "codex" and t.get("sessionId")), explicit=True)
        records = self.records.copy()
        for captain in sorted({t["captainId"] for t in tasks}):
            key = "pinned-" + captain[:2]
            records.pop(key, None)
            records[key] = (captain, now)
        self.save(records)

    def assign(self, rows, pinned, now):
        # Reserve every surviving turn before considering newly discovered rows,
        # including older turns that became visible late in the scan.
        sessions = {row["id"]: self.session_key(row.get("sessionId") or row["id"],
                                                row.get("agentId", "codex")) for row in rows}
        live = {row["id"] for row in rows if "endedAt" not in row and row.get("active") is not False}
        busy = Counter(pinned)
        assigned = {key: captain for key, (captain, _) in self.records.items()
                    if key in live and key in self.running and captain not in busy}
        busy.update(assigned.values())
        self.running = live
        records = {key: value for key, value in self.records.items()
                   if key in assigned or value[1] > now - ROTATION}
        # Insertion order breaks ties between turns found during a single poll.
        last = {captain: (i, key) for i, (key, (captain, _)) in enumerate(records.items())}
        index = len(records)
        # A short turn that ended between polls may still need a recipient.
        # Allocate it only after every live turn has a captain.
        for running in (True, False):
            pending = [key for key in sessions if key not in assigned and (key in live) == running]
            # Reserve free original owners before considering former substitutes.
            for primary in (True, False):
                for key in pending:
                    if key in assigned:
                        continue
                    crew = self.owners.get(sessions[key], ())
                    for captain in (crew[:1] if primary else crew[1:]):
                        if not busy[captain]:
                            assigned[key] = captain
                            busy[captain] += 1
                            break
            for key in pending:
                captain = assigned.get(key)
                if not captain:
                    # Idle captains rotate by recency. Once everyone is busy,
                    # start each additional round in roster order.
                    captain = min(self.captains, key=lambda c: (
                        busy[c], last[c][0] if not busy[c] and c in last else -1))
                    busy[captain] += 1
                    assigned[key] = captain
                records.pop(key, None)
                records[key] = (captain, now)
                last[captain] = (index, key)
                index += 1
        result = [dict(row, captainId=assigned[row["id"]]) for row in rows]
        self.remember((sessions[t["id"]], t["captainId"]) for t in result)
        retain = set(sessions).union(key for _, key in last.values())
        self.save({key: value for key, value in records.items() if key in retain})
        return result


class CodexTasks:
    def __init__(self, config, captains):
        self.config = config
        self.rotation = CaptainRotation(config.path.with_name("captain-rotation.json"), captains)
        # The last private recipient has a different lifetime from Home's 24h history.
        # Store opaque identities only, never a transcript, directory or native session ID.
        self.returns_path = config.path.with_name("captain-returns.json")
        self.returns = {}
        self.legacy = {}
        try:
            for captain, entry in json.loads(self.returns_path.read_bytes()).items():
                if (captain in self.rotation.captains and isinstance(entry, list) and len(entry) == 3
                        and all(isinstance(v, str) for v in entry)
                        and all(re.fullmatch(r"[0-9a-f]{64}", v) for v in entry[1:])):
                    self.returns[captain] = entry
        except FileNotFoundError:
            # On upgrade, accept only the last exact turn previously assigned
            # to a captain. A project name or an owner alone cannot restore it.
            self.legacy = {c:key for key,(c,_) in self.rotation.records.items()}
        except (OSError, ValueError, AttributeError, RecursionError):
            pass
        self.lock = threading.Lock()
        self.cache = {}
        self.external_history = {}
        self.agents = AgentDiscovery(config)
        self.reset()

    def reset(self):
        self.cache.clear()
        self.rows = []
        self.recent = []
        self.projects = {}
        self.logs = {}
        self.deadline = 0
        self.key = None

    @staticmethod
    def identity(task):
        return task["agentId"].casefold(), task.get("sessionId") or task["id"]

    def save_returns(self, recipients):
        if self.returns != recipients or self.legacy:
            self.legacy.clear()
            self.returns = recipients
            self.rotation.write(self.returns_path, recipients)

    def revoke(self, state):
        with self.lock:
            permitted = enabled(state)
            self.agents.revoke(permitted)
            if state.get("codexTasks") and state.get("codexChat"):
                permitted.add("codex")
            self.save_returns({c:v for c,v in self.returns.items() if v[0] in permitted})

    def return_key(self, task):
        source, sid = self.identity(task)
        if source == "codex":
            path = self.logs.get(sid)
            if not path or path not in self.cache:
                return None
            identity = self.cache[path][0][0]
        else:
            record = self.agents.records.get((source, sid))
            if not record or record.invalid:
                return None
            path, identity = record.path, record.identity
        file_key = hashlib.sha256(f"{path}:{identity}".encode()).hexdigest()
        return [source, self.rotation.session_key(sid, source), file_key]

    def recipients(self, state, active, assigned, finished):
        permitted = enabled(state)
        if state.get("codexTasks") and state.get("codexChat"):
            permitted.add("codex")
        busy = Counter(t["captainId"] for t in active)
        saved = {c:v for c,v in self.returns.items() if v[0] in permitted and c not in busy}
        # A reassignment cancels the previous recipient, including across agent types.
        # Never infer an address from a matching project title or an external snapshot.
        for task in sorted(assigned, key=lambda t:t.get("endedAt",0)):
            captain = task["captainId"]
            if task["agentId"] not in permitted:
                continue
            key = self.return_key(task)
            if not key:
                continue
            saved = {c:v for c,v in saved.items() if v[1] != key[1]}
            if not busy[captain] or (busy[captain] == 1 and "endedAt" not in task):
                saved[captain] = key
        idle = {v[1]:c for c,v in saved.items() if c not in busy}
        result = []
        for task in finished:
            if task["status"] not in ("Completed", "Failure", "Cancelled") or task["agentId"] not in permitted:
                continue
            # A whole follow-up can finish between two polls. The turn number
            # changes, but the original provider, session and log must still match.
            source, sid = self.identity(task)
            captain = idle.get(self.rotation.session_key(sid, source))
            previous = task.get("captainId")
            if (not captain and self.legacy.get(previous) == task["id"]
                    and previous not in busy and previous not in saved):
                key = self.return_key(task)
                if key and previous in self.rotation.owners.get(key[1], ()):
                    saved[previous] = key
                    captain = previous
            if captain and saved[captain] == self.return_key(task):
                result.append(dict(task, captainId=captain))
        self.save_returns(saved)
        return result

    def update_manual(self, previous, current, tasks):
        # External snapshots are memory-only. Record removals here, including
        # short jobs that start and end between two inbox polls.
        with self.lock:
            now = time.time()
            added = [t for key, t in current.items() if key not in previous]
            if added:
                self.rotation.note_pinned(added, now)
                used = {t["captainId"] for t in added}
                self.save_returns({c:v for c,v in self.returns.items() if c not in used})
            active = {self.identity(t) for t in current.values()}
            for key in active:
                self.external_history.pop(key, None)
            finished = {t["id"]: t for key, t in previous.items() if key not in current}
            finished.update((t["id"], t) for t in tasks if (t["id"], t["captainId"]) not in current)
            for t in finished.values():
                key = self.identity(t)
                if key in active:
                    continue
                ended = t.get("endedAt")
                if type(ended) is not int or not t["startedAt"] <= ended <= (now + 60)*1000:
                    old = self.external_history.get(key)
                    ended = old["endedAt"] if old and old["startedAt"] == t["startedAt"] else int(now*1000)
                status = {"done":"Completed", "completed":"Completed", "cancelled":"Cancelled",
                          "failure":"Failure", "failed":"Failure"}.get(t["status"].lower(), "Ended")
                self.external_history[key] = dict(agentId=t["agentId"], captainId=t["captainId"],
                    title=t["title"], model=t["model"], startedAt=t["startedAt"], endedAt=ended,
                    active=False, status=status)

    def scan(self, now):
        self.logs = {}
        self.projects = {}
        root = location(self.config.env, "CODEX_HOME", self.config.home / ".codex", self.config.home)
        folder = root / "sessions"
        if not folder.is_dir():
            self.cache.clear()
            return [], []
        cache = {}
        candidates = []
        retained = {v[1] for v in self.returns.values() if v[0] == "codex"}
        for path in folder.rglob("*.jsonl"):
            try:
                if path.is_symlink() or not path.is_file():
                    continue
                stat = path.stat()
                session = path.stem[-36:] if path.stem.startswith("rollout-") else path.stem
                remembered = bool(retained) and self.rotation.session_key(session) in retained
                if (stat.st_mtime < now - HISTORY_SECONDS and not remembered) or stat.st_mtime > now + 60:
                    continue
                identity = (stat.st_dev, stat.st_ino)
                fingerprint = (identity, stat.st_size, stat.st_mtime_ns)
                previous = self.cache.get(path)
                state = previous[1] if previous else None
                if not previous or previous[0] != fingerprint:
                    offset = 0
                    if previous and previous[0][0] == identity and 0 < previous[0][1] < stat.st_size:
                        # Only skip fully written rows. A partial event can be
                        # much longer than its header when the writer pauses.
                        with path.open("rb") as f:
                            f.seek(previous[0][1] - 1)
                            if f.read(1) == b"\n":
                                offset = previous[0][1]
                    state = lifecycle(path, stat.st_size, offset, state if offset else None)
                cache[path] = (fingerprint, state)
                if not state or not 0 < state[0] <= (now + 60) * 1000:
                    continue
                started, ended, status = state
                if ended is None and stat.st_mtime < now - STALE:
                    ended, status = int(stat.st_mtime * 1000), "Inactive"
                if ended is not None and (ended < started or ended > (now+60)*1000 or
                                          ended <= (now-HISTORY_SECONDS)*1000 and not remembered):
                    continue
                candidates.append((started, path, ended, status))
            except (OSError, TypeError, ValueError, OverflowError):
                continue
        self.cache = cache
        info = metadata(root, [path for _, path, _, _ in candidates])
        latest = {}
        previous_crew = {t["id"]: t.get("captainId") for t in self.recent}
        for started, path, ended, status in sorted(candidates):
            directory, model, archived = info.get(path, (None, "", False))
            if archived:
                continue
            session = path.stem[-36:] if path.stem.startswith("rollout-") else path.stem
            # A session can have more than one rollout. Keep its newest turn
            # before allocating captains, even if an older file looks live.
            version = (started, ended or 0)
            if session in latest and latest[session][0] >= version:
                continue
            project = directory.name[:100] if directory else ""
            key = hashlib.sha256((session + ":" + str(started)).encode()).hexdigest()[:24]
            task = dict(id="codex-" + key, agentId="codex", sessionId=session,
                        title=project or "Codex", model=model or "—", status=status, startedAt=started)
            if ended is not None:
                # Reading history must never reserve a captain or restart the rotation clock.
                record = self.rotation.records.get(task["id"])
                crew = self.rotation.owners.get(self.rotation.session_key(session), ())
                captain = record[0] if record else previous_crew.get(task["id"]) or next(iter(crew), None)
                task.update(active=False, endedAt=ended, captainId=captain)
            latest[session] = (version, task, directory)
            self.logs[session] = path
        rows, recent = [], []
        for _, task, directory in latest.values():
            if directory and directory.name:
                # Never put a directory path into the inbox or the rotation files.
                self.projects[self.identity(task)] = directory
            (recent if "endedAt" in task else rows).append(task)
        return rows, recent

    def snapshot(self, state, manual, *, refresh=False, routes=None, agent_records=None, returning=None):
        """History never allocates a captain. A verified prior assignment may receive a follow-up."""
        with self.lock:
            now = time.time()
            key = state["revision"]
            if self.key != key:
                self.reset()
                self.key = key
            active = list(manual)
            idle = []
            if not (state.get("codexTasks") or enabled(state)) or not self.rotation.captains:
                self.reset()
                self.agents.revoke(set())
                self.save_returns({})
            else:
                if refresh or time.monotonic() >= self.deadline:
                    self.rows, self.recent = [], []
                    if state.get("codexTasks"):
                        try:
                            self.rows, self.recent = self.scan(now)
                        except OSError:
                            self.logs = {}
                    retained = {v[1] for v in self.returns.values() if v[0] != "codex"}
                    for record, task in self.agents.scan(state, now, retained):
                        if "endedAt" in task:
                            owner = self.rotation.records.get(task["id"])
                            crew = self.rotation.owners.get(self.rotation.session_key(record.sid, record.source))
                            task["captainId"] = owner[0] if owner else crew[0] if crew else None
                            self.recent.append(task)
                        else:
                            self.rows.append(task)
                    self.deadline = time.monotonic() + 2
                if self.config.allowed()["revision"] != key:
                    self.reset()
                else:
                    bound = {self.identity(t) for t in manual}
                    unknown = {t["agentId"].casefold() for t in manual if not t.get("sessionId")}
                    used = [t["captainId"] for t in manual]
                    ids = {t["id"] for t in manual}
                    def eligible(row):
                        return (self.identity(row) not in bound and row["agentId"] not in unknown
                                and row["id"] not in ids)
                    rows = [row for row in self.rows if eligible(row)]
                    # A fast CLI turn may start and finish between two polls. Give its
                    # new question a recipient, without showing a running task.
                    brief = [t for t in self.recent if eligible(t)
                             and (r := self.agents.records.get(self.identity(t))) and r.events
                             and t["id"] not in self.rotation.records]
                    assigned = self.rotation.assign(rows+brief, used, now)
                    active.extend(assigned[:len(rows)])
                    for task, owned in zip(brief, assigned[len(rows):]):
                        task["captainId"] = owned["captainId"]
                    idle = self.recipients(state, active, assigned, filter(eligible,self.recent))
                    if returning is not None:
                        returning.extend(idle)
                    if agent_records is not None:
                        agent_records.update({k:r for k,r in self.agents.records.items()
                                              if k not in bound and k[0] not in unknown})

            cutoff = (now - HISTORY_SECONDS) * 1000
            self.external_history = {k:t for k,t in self.external_history.items() if t["endedAt"] > cutoff}
            history = dict(self.external_history)
            for t in self.recent:
                key = self.identity(t)
                if t["endedAt"] > cutoff and (key not in history or t["endedAt"] > history[key]["endedAt"]):
                    history[key] = dict(t)
            # Codex presents the project as its task title. Hide older states
            # of that exact project, while retaining every concurrent live job.
            # Unknown paths and external jobs fall back to their own identities.
            seen = set()
            for t in active:
                key = self.identity(t)
                seen.add(self.projects.get(key, key))
            recent = []
            for key, task in sorted(history.items(), key=lambda pair: pair[1]["endedAt"], reverse=True):
                group = self.projects.get(key, key)
                if group not in seen:
                    recent.append(task)
                    seen.add(group)
            if routes is not None and state.get('codexChat'):
                # Only locally discovered turns may acquire a write route.
                # /tasks/active snapshots are never evidence of thread ownership.
                trusted = {t["sessionId"] for t in active[len(manual):] + idle if t["agentId"] == "codex"}
                routes.update({k:v for k,v in self.logs.items() if k in trusted and
                               all(t.get("sessionId") != k for t in manual)})
            return active, recent
