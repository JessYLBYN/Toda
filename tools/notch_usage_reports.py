"""On-demand vendor reports. Keep account days outside local call totals."""
import json
import os
import queue
import re
import shutil
import subprocess
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

from notch_usage_sources import BAD_DATA, number


class ReportError(Exception):
    pass


def cli(name):
    executable = shutil.which(name)
    if not executable:
        raise ReportError("missing_cli")
    return os.path.abspath(executable)


def cli_env():
    # The Codex and Ark CLIs handle their own login. Never forward the admin key.
    return {k: v for k, v in os.environ.items() if not k.startswith("TODA_")}


def codex_usage():
    """Ask the signed-in CLI for daily buckets, without starting a turn."""
    with tempfile.TemporaryDirectory() as folder:
        proc = subprocess.Popen([cli("codex"), "app-server", "--stdio"], cwd=folder,
                                stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                stderr=subprocess.DEVNULL, env=cli_env())
        replies = queue.Queue()

        def reader():
            try:
                for line in proc.stdout:
                    row = json.loads(line)
                    if row.get("id") in (1, 2) and "method" not in row:
                        replies.put(row)
            except (OSError, ValueError, AttributeError):
                pass
            finally:
                replies.put(None)

        def send(message):
            proc.stdin.write((json.dumps(message) + "\n").encode())
            proc.stdin.flush()

        def response(expected):
            row = replies.get(timeout=12)
            if not row or row.get("id") != expected:
                raise ReportError("unavailable")
            if row.get("error"):
                raise ReportError("unsupported" if row["error"].get("code") == -32601 else "login")
            return row["result"]

        worker = threading.Thread(target=reader, daemon=True)
        worker.start()
        try:
            send(dict(method="initialize", id=1, params={
                "clientInfo": {"name": "toda_usage", "version": "1.0.0"},
                "capabilities": {"experimentalApi": True}}))
            response(1)
            send({"method": "initialized"})
            send(dict(method="account/usage/read", id=2))
            return response(2).get("dailyUsageBuckets") or []
        finally:
            try:
                proc.stdin.close()
            except OSError:
                pass
            try:
                proc.wait(timeout=2)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            worker.join(timeout=1)
            if not worker.is_alive():
                proc.stdout.close()


def codex_days(dates):
    return {row["startDate"]: number(row["tokens"]) for row in codex_usage()
            if row["startDate"] in dates}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        raise ReportError("unavailable")


def claude_page(params, key):
    endpoint = "https://api.anthropic.com/v1/organizations/usage_report/claude_code"
    req = Request(endpoint + "?" + urlencode(params),
                  headers={"x-api-key": key, "anthropic-version": "2026-10-21"})
    with build_opener(NoRedirect).open(req, timeout=5) as resp:
        return json.load(resp)


def claude_days(dates):
    key = os.getenv("TODA_CLAUDE_ADMIN_KEY")
    actor = os.getenv("TODA_CLAUDE_ACTOR", "").strip().casefold()
    if not key or not actor:
        raise ReportError("admin_required")
    output = {}
    deadline = time.monotonic() + 20
    for day in reversed(dates):
        params = {"starting_at": day, "limit": 100}
        seen = set()
        while True:
            if time.monotonic() >= deadline:
                raise ReportError("timeout")
            page = claude_page(params, key)
            for row in page["data"]:
                person = row["actor"]
                if (person.get("type") != "user_actor" or
                        person["email_address"].casefold() != actor or row["date"][:10] != day):
                    continue
                for model in row["model_breakdown"]:
                    usage = model["tokens"]
                    amount = sum(number(usage[k]) for k in ("input", "output", "cache_read", "cache_creation"))
                    output[day] = number(output.get(day, 0) + amount)
            if not page["has_more"]:
                break
            cursor = page["next_page"]
            if not cursor or cursor in seen or len(seen) >= 99:
                raise ReportError("incomplete")
            seen.add(cursor)
            params["page"] = cursor
    return output


def ark_days(dates):
    model = os.getenv("TODA_ARK_MODEL", "")
    if not re.fullmatch(r"doubao-[a-zA-Z0-9._-]{1,90}", model):
        raise ReportError("model_required")
    # Deliberately scoped to the current SSO user's endpoints and selected model.
    args = [cli("arkcli"), "usage", "stats", "--start", dates[0], "--end", dates[-1],
            "--mine", "--mine-by=endpoint", "--interval", "Day", "--model", model, "--format", "json"]
    with tempfile.TemporaryDirectory() as folder:
        result = subprocess.run(args, stdin=subprocess.DEVNULL, capture_output=True,
                                cwd=folder, env=cli_env(), timeout=20, check=True)
    payload = json.loads(result.stdout)
    data = payload.get("data", payload)
    output = {}
    for row in data["records"]:
        day = row["Day"]
        if day in dates and row.get("ModelName", model) == model:
            value = row["TotalTokens"]
            if isinstance(value, str) and value.isdecimal():
                value = int(value)
            output[day] = number(output.get(day, 0) + number(value))
    return output


def query(provider, dates):
    try:
        values = provider(dates)
        return dict(state="ok" if values else "empty", days=values)
    except ReportError as error:
        state = str(error)
    except (queue.Empty, subprocess.TimeoutExpired, TimeoutError):
        state = "timeout"
    except HTTPError as error:
        state = "login" if error.code in (401, 403) else "unavailable"
    except (OSError, subprocess.SubprocessError):
        state = "unavailable"
    except BAD_DATA:
        state = "unsupported"
    return dict(state=state, days={})


class Reports:
    def __init__(self):
        self.lock = threading.Lock()
        self.last = None

    def read(self, enabled=()):
        with self.lock:
            today = date.today()
            providers = {"codex": codex_days, "claude": claude_days, "doubao": ark_days}
            providers = {k: fn for k, fn in providers.items() if k in enabled}
            if (self.last and self.last["dates"][-1] == today.isoformat()
                    and self.last["reports"].keys() == providers.keys()
                    and time.monotonic() - self.fetched < 60):
                return self.last
            dates = [(today - timedelta(days=n)).isoformat() for n in reversed(range(7))]
            with ThreadPoolExecutor(max_workers=max(1, len(providers))) as pool:
                futures = {k: pool.submit(query, fn, dates) for k, fn in providers.items()}
                results = {k: f.result() for k, f in futures.items()}
            self.fetched = time.monotonic()
            self.last = dict(dates=dates, reports=results, asOf=int(time.time() * 1000))
            return self.last
