"""Seven local calendar days of usage. Only aggregated numbers go to the page."""
import hashlib
import json
import os
import sqlite3
import sys
import time
from datetime import datetime, timedelta
from pathlib import Path
from threading import Lock

from notch_usage_paths import CAPTURE, PIPE_SOURCES, files
from notch_usage_sources import BAD_DATA, INVALID, SOURCES, opencode_db, parse

READ_ERRORS = BAD_DATA + (OSError, sqlite3.Error)
DAYS = 7


def issue_code(error):
    if isinstance(error, PermissionError):
        return "permission"
    if isinstance(error, FileNotFoundError):
        return "missing_path"
    if isinstance(error, sqlite3.Error):
        return "database"
    if isinstance(error, OSError):
        return "zstd" if str(error) == "zstd unavailable" else "io"
    return "format"


def totals():
    return {"total": 0, "input": 0, "output": 0}


def add(bucket, record):
    bucket["input"] += record.input
    bucket["output"] += record.output
    bucket["total"] += record.total


class UsageCollector:
    def __init__(self, home=None, env=None, platform=None):
        self.home = Path(home or Path.home())
        self.env = os.environ if env is None else env
        self.platform = platform or sys.platform
        self.cache = {}
        self.lock = Lock()

    def records(self, path, source, start, context):
        if source == "opencode" and path.suffix not in (".json", ".jsonl"):
            # Check every poll, since changes may be in the WAL only.
            return opencode_db(path, start)
        stat = path.stat()
        if stat.st_mtime < start:
            return ()
        version = (stat.st_ino, stat.st_mtime_ns, stat.st_size)
        key = (source, path)
        if key not in self.cache or self.cache[key][0] != version:
            rows = [r for r in parse(path, source) if r is not None]
            self.cache[key] = version, rows
        context.add(key)
        return self.cache[key][1]

    def read(self, now=None, *, export_dir=None, enabled=None):
        with self.lock:
            now = time.time() if now is None else now
            today = datetime.fromtimestamp(now).date()
            dates = [today - timedelta(days=i) for i in reversed(range(DAYS))]
            start = datetime.combine(dates[0], datetime.min.time()).timestamp()
            days = {d: dict(date=d.isoformat(), hours=[None] * 24, models={}, agents={}) for d in dates}
            rolling = totals()
            sources = []
            active = set()
            for source, name in SOURCES.items():
                if enabled is not None and source not in enabled:
                    continue
                unique = {}
                found = incomplete = imported = False
                issues = set()
                try:
                    for path in files(self.home, source, self.env, self.platform):
                        portable = path.name.endswith(".toda.jsonl")
                        captured = source in PIPE_SOURCES and path.name == source + ".jsonl"
                        if portable and export_dir is not None:
                            continue
                        found = True
                        try:
                            for r in self.records(path, source, start, active):
                                if r is INVALID:
                                    incomplete = True
                                    issues.add("format")
                                elif r and r.total and start <= r.timestamp <= now:
                                    # Retries, copied sessions and streamed assistant blocks
                                    # can repeat one model response. Keep its final usage.
                                    key = r.key if portable or captured else hashlib.sha256(r.key.encode()).hexdigest()
                                    if portable:
                                        imported = True
                                    prior = unique.get(key)
                                    update = prior and not captured and source not in CAPTURE and (
                                        (source == "antigravity" and not portable) or
                                        r.timestamp > prior.timestamp or
                                        (r.timestamp == prior.timestamp and not portable))
                                    if not prior or update:
                                        unique[key] = r._replace(key=key)
                        except READ_ERRORS as error:
                            issues.add(issue_code(error))
                            incomplete = True
                except READ_ERRORS as error:
                    issues.add(issue_code(error))
                    incomplete = True
                if incomplete:
                    state = "partial" if unique else "error"
                elif unique:
                    state = "ready"
                elif source in CAPTURE:
                    state = "capture" if not found else "idle"
                else:
                    state = "idle" if found else "missing"
                sources.append(dict(id=source, name=name, state=state, issues=sorted(issues), imported=imported))
                if export_dir is not None and unique:
                    out = export_dir / (source + ".toda.jsonl")
                    with os.fdopen(os.open(out, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as stream:
                        for record in unique.values():
                            row = dict(version=1, source=source, **record._asdict())
                            stream.write((json.dumps(row) + "\n").encode())
                for r in unique.values():
                    local = datetime.fromtimestamp(r.timestamp)
                    day = days[local.date()]
                    add(day["agents"].setdefault(source, totals()), r)
                    day["hours"][local.hour] = (day["hours"][local.hour] or 0) + r.total
                    day["models"][r.model] = day["models"].get(r.model, 0) + r.total
                    if r.timestamp >= now - 86400:
                        add(rolling, r)
            self.cache = {key: self.cache[key] for key in active}
            for day in days.values():
                for field in totals():
                    day[field] = sum(row[field] for row in day["agents"].values()) if day["agents"] else None
                day["models"] = sorted((dict(name=k, total=v) for k, v in day["models"].items()),
                                       key=lambda m: (-m["total"], m["name"]))
            return dict(days=list(days.values()), sources=sources, asOf=int(now * 1000),
                        total24h=rolling["total"] or None,
                        output24h=rolling["output"] if rolling["total"] else None)
