"""Read-only checks for Toda's stable releases. Never download or execute assets."""
import http.client
import json
import os
from pathlib import Path
import re
import threading
import time


MANIFEST = Path(__file__).resolve().parents[1] / "release.json"
REPOSITORY = re.compile(r"[A-Za-z0-9][A-Za-z0-9-]{0,38}/[A-Za-z0-9_][A-Za-z0-9_.-]{0,99}")
VERSION = re.compile(r"v?(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2}")
MAX_BYTES = 512 * 1024
CHECK_INTERVAL = 6 * 3600
RETRY_INTERVAL = 15 * 60
MANUAL_INTERVAL = 60


def version(value):
    if isinstance(value, str) and VERSION.fullmatch(value):
        return tuple(map(int, value.removeprefix("v").split(".")))


def latest(repository):
    # The browser cannot supply a host, path, header or credential.
    conn = http.client.HTTPSConnection("api.github.com", timeout=6)
    try:
        conn.request("GET", f"/repos/{repository}/releases/latest",
                     headers={"Accept": "application/vnd.github+json", "User-Agent": "Toda-Update"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError()
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError()
        release = json.loads(raw)
        if (not isinstance(release, dict) or release.get("draft") is not False
                or release.get("prerelease") is not False or not version(release.get("tag_name"))):
            raise ValueError()
        return release["tag_name"]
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
        self.repository = env.get("TODA_RELEASE_REPOSITORY", metadata.get("repository"))
        self.current = metadata.get("version")
        self.lock = threading.Lock()
        self.checked = None
        self.result = None

    def check(self, manual=False):
        installed = version(self.current)
        if not installed:
            return dict(status="unavailable")
        info = dict(current=self.current.removeprefix("v"))
        if not isinstance(self.repository, str) or not REPOSITORY.fullmatch(self.repository):
            return dict(info, status="unconfigured")
        with self.lock:
            if self.checked is not None:
                interval = RETRY_INTERVAL if self.result["status"] == "unavailable" else CHECK_INTERVAL
                if time.monotonic() - self.checked < (MANUAL_INTERVAL if manual else interval):
                    return self.result
            try:
                tag = latest(self.repository)
                if version(tag) > installed:
                    self.result = dict(info, status="available", latest=tag.removeprefix("v"),
                                       url=f"https://github.com/{self.repository}/releases/tag/{tag}")
                else:
                    self.result = dict(info, status="current")
            except (OSError, http.client.HTTPException, ValueError, RecursionError):
                # A temporary outage does not invalidate an already confirmed release.
                previous = self.result if self.result and self.result.get("url") else info
                self.result = dict(previous, status="unavailable")
            self.checked = time.monotonic()
            return self.result
