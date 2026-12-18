"""Pipe local CLI events or per-call model API usage into Toda."""
import argparse
import hashlib
import json
import os
import subprocess
import sys
import time
from pathlib import Path

from notch_connections import Connections, command_path
from notch_usage_paths import capture_path
from notch_progress import CAPTAINS, publish, summary
from notch_chat_store import ChatStore
from notch_providers import PROVIDERS, MODEL_NAME, call_key, counts
from notch_usage_sources import BAD_DATA, call, number, timestamp


def compact(source, row, model=None, now=None):
    if source in PROVIDERS:
        # Accept billing metadata without messages. Never synthesize a date or
        # ID for imports, otherwise re-importing would charge the wrong day.
        usage = counts(source, row)
        request, label = row.get("id"), row.get("model")
        if not usage or not isinstance(request, str) or not request.strip():
            return
        if not isinstance(label, str) or not MODEL_NAME.fullmatch(label):
            return
        when = row.get("created_at", row.get("created"))
        return call(when, call_key(source, request), label, usage["input"], usage["output"])
    if source == "antigravity":
        # A final result is cumulative across turns. Only accept completed steps.
        if row.get("event") != "step_update":
            return
        step = row["step_update"]
        if step.get("state") != "DONE" or not step.get("usage"):
            return
        usage = step["usage"]
        key = str(step["conversation_id"]) + ":" + str(step["step_index"])
        incoming = number(usage["input_tokens"]) + number(usage.get("cache_read_tokens", 0))
        return call(step.get("created_at") or row.get("timestamp") or now or time.time(),
                    hashlib.sha256(key.encode()).hexdigest(), step.get("model") or model,
                    incoming, usage["output_tokens"])
    usage = row.get("usage")
    if not usage:
        return
    if source == "cursor":
        if row.get("type") != "result":
            return
        incoming = (number(usage["inputTokens"]) + number(usage.get("cacheReadTokens") or 0)
                    + number(usage.get("cacheWriteTokens") or 0))
        output = usage["outputTokens"]
        when = row.get("timestamp") or now or time.time()
        request = row.get("request_id") or row.get("requestId") or row.get("uuid")
    elif source == "doubao":
        incoming = usage.get("prompt_tokens", usage.get("input_tokens"))
        output = usage.get("completion_tokens", usage.get("output_tokens"))
        when = row.get("created") or row.get("created_at")
        request = row.get("id")
    else:
        raise ValueError("unsupported source")
    # A repeated result should not become a new call. Avoid persisting raw IDs.
    identity = str(request) if request else json.dumps(row, sort_keys=True)
    key = hashlib.sha256(identity.encode()).hexdigest()
    return call(when, key, row.get("model") or model, incoming, output)


def capture(source, lines, home, passthrough=None, *, env=None, platform=None,
            connections=None, store=None, result_stream=None):
    path = capture_path(home, source, env, platform)
    model = None
    count = 0
    for line in lines:
        if passthrough is not None:
            passthrough.write(line)
            passthrough.flush()
        try:
            row = json.loads(line)
            if result_stream is not None and row.get("type") == "result":
                print(row.get("result", ""), file=result_stream, flush=True)
            if connections is not None:
                policy = connections.allowed()
                if source == "cursor" and source in policy["progress"] and row.get("type") == "result":
                    now = time.time()
                    when = timestamp(row.get("timestamp") or now)
                    cutoff = max(now-60, policy["since"][source] / 1000)
                    if cutoff <= when <= now:
                        update = summary(row.get("result"), policy["language"])
                    else:
                        update = None
                    if update and connections.allowed()["revision"] == policy["revision"]:
                        event_id = row.get("request_id") or row.get("requestId") or hashlib.sha256(line).hexdigest()
                        publish(store or ChatStore(),source,CAPTAINS[source],update,event_id)
                        count += 1
                if source not in policy["usage"]:
                    continue
            if source == "antigravity" and row.get("event") == "init":
                model = row.get("init", {}).get("model")
            if source == "cursor" and row.get("type") == "system" and row.get("subtype") == "init":
                model = row.get("model")
            result = compact(source, row, model)
        except BAD_DATA:
            continue
        if result and result.total:
            path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with os.fdopen(os.open(path, os.O_WRONLY | os.O_APPEND | os.O_CREAT, 0o600), "ab") as out:
                out.write((json.dumps(result._asdict()) + "\n").encode())
            count += 1
    return count


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", choices=["cursor","antigravity", *PROVIDERS])
    parser.add_argument("--passthrough", action="store_true", help="also forward unmodified input to stdout")
    parser.add_argument("--run", nargs=argparse.REMAINDER, help="run a Cursor print job with automatic local capture")
    args = parser.parse_args()
    if args.source in PROVIDERS and args.passthrough:
        parser.error("Model imports retain usage metadata only. Do not forward response bodies.")
    config = Connections()
    grants = config.allowed()
    if args.source not in grants["usage"] + grants["progress"]:
        parser.error("Enable this agent in Toda settings first.")
    if args.run is not None:
        if args.source != "cursor" or not args.run:
            parser.error("Use cursor --run followed by a prompt.")
        binary = command_path("cursor",config.home,config.env,config.platform)
        if not binary:
            parser.error("Cursor CLI not detected.")
        with subprocess.Popen([str(binary), "-p", "--output-format", "stream-json", *args.run],
                              stdout=subprocess.PIPE) as child:
            capture("cursor", child.stdout, config.home, connections=config, result_stream=sys.stdout)
            sys.exit(child.wait())
    if not capture(args.source, sys.stdin.buffer, Path.home(), sys.stdout.buffer if args.passthrough else None,
                   connections=config):
        sys.exit("No supported usage record found.")
