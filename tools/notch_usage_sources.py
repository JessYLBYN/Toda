"""Read per-call usage locally. Never retain message bodies or tool arguments."""
import json
import shutil
import sqlite3
import subprocess
from contextlib import closing, contextmanager
from datetime import datetime
from typing import NamedTuple

from notch_usage_paths import PIPE_SOURCES
from notch_providers import PROVIDERS

SOURCES = {
    "codex": "Codex (GPT)", "claude": "Claude Code", "workbuddy": "WorkBuddy",
    "opencode": "OpenCode", "cline": "Cline", "antigravity": "Antigravity CLI",
    "cursor": "Cursor CLI", "doubao": "豆包",
    **{key: p.name + " API" for key, p in PROVIDERS.items()},
}
BAD_DATA = (KeyError, ValueError, TypeError, AttributeError, OverflowError, RecursionError)
INVALID = object()


class Call(NamedTuple):
    timestamp: float
    key: str
    model: str
    input: int
    output: int

    @property
    def total(self):
        return self.input + self.output


def timestamp(value):
    if type(value) in (float, int):
        seconds = value / 1000 if value >= 10**11 else value
    elif isinstance(value, str):
        seconds = datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()
    else:
        raise ValueError("missing timestamp")
    if not 0 < seconds < 10**11:
        raise ValueError("invalid timestamp")
    return seconds


def number(value):
    if type(value) is not int or not 0 <= value < 2**53:
        raise ValueError("invalid count")
    return value


def call(when, key, model, incoming, outgoing):
    label = model.strip()[:96] if isinstance(model, str) else ""
    return Call(timestamp(when), str(key), label or "—", number(incoming), number(outgoing))


@contextmanager
def stream(path):
    if path.suffix != ".zst":
        with path.open("rb") as lines:
            yield lines
        return
    try:
        from compression import zstd
    except ImportError:
        pass
    else:
        with zstd.open(path, "rb") as lines:
            try:
                yield lines
            except zstd.ZstdError as exc:
                raise OSError("compressed log unreadable") from exc
        return
    binary = shutil.which("zstd")
    if not binary:
        raise OSError("zstd unavailable")
    with subprocess.Popen([binary, "-dcq", "--", str(path)], stdout=subprocess.PIPE,
                          stderr=subprocess.DEVNULL) as process:
        yield process.stdout
        if process.wait():
            raise OSError("compressed log unreadable")


def codex(lines):
    # Recent versions log BOTH per-response records and cumulative snapshots.
    # Never add a snapshot on top of the corresponding request records.
    model, previous = None, None
    legacy, modern = [], []
    invalid = False
    for index, raw in enumerate(lines):
        if not any(tag in raw[:256] for tag in (b'"token_usage_record"', b'"token_count"', b'"turn_context"')):
            continue
        try:
            row = json.loads(raw)
            kind, p = row.get("type"), row.get("payload") or {}
            if kind == "turn_context":
                model = p.get("model")
            elif kind == "token_usage_record":
                u = p.get("usage")
                if u:
                    key = p.get("response_id") or (p.get("thread_id"), row["timestamp"], index)
                    modern.append(call(row["timestamp"], key, p.get("model") or model,
                                       u["input_tokens"], u["output_tokens"]))
            elif not modern and kind == "event_msg" and p.get("type") == "token_count" and p.get("info"):
                info = p["info"]
                current, last = info.get("total_token_usage"), info.get("last_token_usage")
                if not current or not last or current == previous:
                    continue
                total = number(current["total_tokens"])
                delta, out = number(last["total_tokens"]), number(last["output_tokens"])
                if previous and total >= previous["total_tokens"]:
                    delta = total - previous["total_tokens"]
                    out = number(current["output_tokens"]) - number(previous["output_tokens"])
                previous = current
                # Migrated context-window snapshots may have a "total" but no usage.
                if last.get("input_tokens") == last.get("output_tokens") == 0 or delta == 0:
                    continue
                key = (row["timestamp"], total, last["total_tokens"], last["output_tokens"])
                legacy.append(call(row["timestamp"], key, model, delta - out, out))
        except BAD_DATA:
            invalid = True
    return (modern or legacy) + ([INVALID] if invalid else [])


def anthropic(row, index):
    if row.get("type") != "assistant":
        return
    m = row.get("message") or {}
    u = m.get("usage")
    if not u or m.get("model") == "<synthetic>":
        return
    key = (m.get("id") or row.get("uuid") or index, row.get("requestId"))
    incoming = (number(u["input_tokens"]) + number(u.get("cache_creation_input_tokens") or 0)
                + number(u.get("cache_read_input_tokens") or 0))
    return call(row["timestamp"], key, m.get("model"), incoming, u["output_tokens"])


def workbuddy(row, index):
    p, m = row.get("providerData") or {}, row.get("message") or {}
    u = m.get("usage") or p.get("usage") or p.get("rawUsage")
    if not u or row.get("role") == "user":
        return
    key = p.get("messageId") or p.get("traceId") or m.get("id") or row.get("id") or index
    incoming = u.get("input_tokens", u.get("inputTokens", u.get("prompt_tokens")))
    outgoing = u.get("output_tokens", u.get("outputTokens", u.get("completion_tokens")))
    total = u.get("total_tokens", u.get("totalTokens"))
    if total is not None and number(total) >= number(outgoing):
        incoming = total - outgoing
    return call(row.get("timestamp"), key, p.get("model") or m.get("model"), incoming, outgoing)


def antigravity(row, index):
    if row.get("status") not in (None, "DONE") or row.get("source") == "USER":
        return
    u = row.get("usage") or row
    if "input_tokens" not in u or "output_tokens" not in u:
        return
    incoming = number(u["input_tokens"]) + number(u.get("cache_read_tokens", 0))
    return call(row.get("created_at") or row.get("timestamp"), row.get("step_index", index),
                row.get("model"), incoming, u["output_tokens"])


def opencode(row, key, when):
    if row.get("role") != "assistant" or not row.get("tokens"):
        return
    u = row["tokens"]
    cache = u.get("cache") or {}
    incoming = number(u["input"]) + number(cache.get("read", 0)) + number(cache.get("write", 0))
    outgoing = number(u["output"]) + number(u.get("reasoning", 0))
    # Some providers include reasoning in their reported output already.
    total = u.get("total")
    if total and number(total) >= incoming:
        outgoing = total - incoming
    return call(when, key, row.get("modelID"), incoming, outgoing)


def opencode_db(path, start):
    with closing(sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True, timeout=.4)) as db:
        db.execute("PRAGMA query_only = ON")
        rows = db.execute("""SELECT id, time_created, data FROM message
                             WHERE time_created >= ? ORDER BY time_created""", (int(start * 1000),))
        for key, when, raw in rows:
            try:
                yield opencode(json.loads(raw), key, when)
            except BAD_DATA:
                yield INVALID


def cline(path):
    obj = json.loads(path.read_bytes())
    if isinstance(obj, dict):
        if obj.get("version", 1) != 1:
            raise ValueError("unknown Cline message version")
        for m in obj["messages"]:
            try:
                u = m.get("metrics")
                if m.get("role") == "assistant" and u:
                    yield call(m["ts"], m["id"], (m.get("modelInfo") or {}).get("id"),
                               u["inputTokens"], u["outputTokens"])
            except BAD_DATA:
                yield INVALID
    else:
        for i, row in enumerate(obj):
            try:
                if row.get("say") != "api_req_started":
                    continue
                u = json.loads(row["text"])
                if "tokensIn" in u and "tokensOut" in u:
                    incoming = number(u["tokensIn"])
                    if "totalTokens" in u:
                        incoming = number(u["totalTokens"]) - number(u["tokensOut"])
                    elif str(u.get("apiProtocol", "")).lower() == "anthropic":
                        incoming += number(u.get("cacheReads") or 0) + number(u.get("cacheWrites") or 0)
                    yield call(row["ts"], (path.parent.name, row["ts"], i),
                               u.get("modelId") or u.get("model"), incoming, u["tokensOut"])
            except BAD_DATA:
                yield INVALID


def parse(path, source):
    if path.name.endswith(".toda.jsonl") or (source in PIPE_SOURCES and path.name == source + ".jsonl"):
        with path.open("rb") as lines:
            for line in lines:
                try:
                    row = json.loads(line)
                    if (path.name.endswith(".toda.jsonl") and
                            (row["version"] != 1 or row["source"] != source or
                             len(row["key"]) != 64 or len(bytes.fromhex(row["key"])) != 32)):
                        raise ValueError("invalid import")
                    yield call(row["timestamp"], row["key"], row.get("model"), row["input"], row["output"])
                except BAD_DATA:
                    yield INVALID
    elif source == "cline":
        yield from cline(path)
    elif source == "opencode":
        row = json.loads(path.read_bytes())
        yield opencode(row, row.get("id") or path.stem, row["time"]["created"])
    else:
        with stream(path) as lines:
            if source == "codex":
                yield from codex(lines)
                return
            for i, raw in enumerate(lines):
                if not raw.strip():
                    continue
                if source == "claude" and b'"usage"' not in raw:
                    continue
                try:
                    row = json.loads(raw)
                    key = (path.stem, i)
                    if source == "claude":
                        yield anthropic(row, key)
                    elif source == "workbuddy":
                        yield workbuddy(row, key)
                    elif source == "antigravity":
                        entry = antigravity(row, i)
                        if entry:
                            yield entry._replace(key=path.parents[2].name + ":" + entry.key)
                except BAD_DATA:
                    yield INVALID

