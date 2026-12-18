"""Read-only checks for Toda's stable releases. Never download or execute assets."""
import http.client
import json
import os
from pathlib import Path
import re
import threading
import time


MANIFEST = Path(__file__).resolve().parents[1] / "release.json"
REPOSITORY = "JessYLBYN/Toda"
HOST = "api.github.com"
ENDPOINT = f"/repos/{REPOSITORY}/releases?per_page=30"
VERSION = re.compile(r"v?(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2}")
MAX_BYTES = 2 * 1024 * 1024
CHECK_INTERVAL = 6 * 3600
RETRY_INTERVAL = 15 * 60
MANUAL_INTERVAL = 60


def version(value):
    if isinstance(value, str) and VERSION.fullmatch(value):
        return tuple(map(int, value.removeprefix("v").split(".")))


def download_url(number, macos=False, windows=False):
    suffix = "-macOS.pkg" if macos else "-Windows-x64.msi" if windows else ".zip"
    return f"https://github.com/{REPOSITORY}/releases/download/v{number}/Toda-v{number}{suffix}"


def select_release(releases, macos=False, windows=False):
    """Find the highest stable tag with a complete asset for this platform."""
    if not isinstance(releases, list):
        raise ValueError()
    best = None
    for release in releases:
        if not isinstance(release, dict):
            raise ValueError()
        tag = release.get("tag_name")
        if (release.get("draft") is not False or release.get("prerelease") is not False
                or not release.get("published_at") or not version(tag) or not tag.startswith("v")):
            continue
        number = tag[1:]
        url = download_url(number, macos, windows)
        assets = release.get("assets")
        if not isinstance(assets, list):
            raise ValueError()
        matching = [a for a in assets if isinstance(a, dict) and a.get("name") == url.rsplit("/", 1)[1]
                    and a.get("state") == "uploaded"]
        if not matching:
            continue
        asset = matching[0]
        digest = asset.get("digest")
        if (len(matching) != 1 or asset.get("browser_download_url") != url
                or type(asset.get("size")) is not int or asset["size"] < 1
                or not isinstance(digest, str) or not re.fullmatch("sha256:[0-9a-f]{64}", digest)):
            raise ValueError()
        notes = release.get("body") or ""
        if not isinstance(notes, str):
            raise ValueError()
        if best is None or version(number) > version(best["latest"]):
            best = dict(latest=number, url=url, notes=notes.strip()[:4000] or "Toda " + tag,
                        sha256=digest[7:])
    return best


def latest(macos=False, windows=False):
    # No user credentials or repository names from the UI. Never follow redirects.
    conn = http.client.HTTPSConnection(HOST, timeout=6)
    try:
        conn.request("GET", ENDPOINT,
                     headers={"Accept": "application/vnd.github+json", "User-Agent": "Toda-Update"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError()
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError()
        return select_release(json.loads(raw), macos, windows)
    finally:
        conn.close()


class Updates:
    def __init__(self, manifest=MANIFEST, env=None):
        try:
            metadata = json.loads(manifest.read_bytes())
            if not isinstance(metadata, dict):
                raise ValueError()
        except (OSError, ValueError, RecursionError):
            metadata = {}
        env = os.environ if env is None else env
        # Preserve the old explicit offline switch without accepting arbitrary hosts.
        self.enabled = env.get("TODA_RELEASE_REPOSITORY") != ""
        self.macos = env.get("TODA_MAC_APP") == "1"
        self.windows = env.get("TODA_WINDOWS_APP") == "1"
        self.preview = metadata.get("preview", 0)
        self.current = metadata.get("version")
        self.lock = threading.Lock()
        self.checked = None
        self.result = None

    def next_check(self):
        # A reloaded page shares this server's cache, including its remaining TTL.
        with self.lock:
            if self.checked is None:
                return CHECK_INTERVAL
            interval = RETRY_INTERVAL if self.result["status"] == "unavailable" else CHECK_INTERVAL
            return max(1, int(self.checked + interval - time.monotonic()) + 1)

    def check(self, manual=False):
        installed = version(self.current)
        if not installed:
            return dict(status="unavailable")
        info = dict(current=self.current.removeprefix("v"))
        if self.preview:
            info["current"] += f"-preview.{self.preview}"
        if not self.enabled:
            return dict(info, status="unconfigured")
        with self.lock:
            if self.checked is not None:
                interval = RETRY_INTERVAL if self.result["status"] == "unavailable" else CHECK_INTERVAL
                if time.monotonic() - self.checked < (MANUAL_INTERVAL if manual else interval):
                    return self.result
            try:
                release = latest(self.macos, self.windows)
                if release and (version(release["latest"]) > installed or
                                (self.preview and version(release["latest"]) == installed)):
                    self.result = dict(info, status="available", **release)
                else:
                    self.result = dict(info, status="current")
            except (OSError, http.client.HTTPException, ValueError, RecursionError):
                # A temporary outage does not invalidate an already confirmed release.
                previous = self.result if self.result and self.result.get("url") else info
                self.result = dict(previous, status="unavailable")
            self.checked = time.monotonic()
            return self.result
