"""Read-only checks for Toda's stable releases. Never download or execute assets."""
import http.client
import json
import os
from pathlib import Path
import re
import threading
import time


MANIFEST = Path(__file__).resolve().parents[1] / "release.json"
HOST = "vkisnrblwxfbebnzqzwy.supabase.co"
ENDPOINT = "/functions/v1/toda-updates"
VERSION = re.compile(r"v?(?:0|[1-9][0-9]{0,8})(?:\.(?:0|[1-9][0-9]{0,8})){2}")
MAX_BYTES = 32 * 1024
CHECK_INTERVAL = 6 * 3600
RETRY_INTERVAL = 15 * 60
MANUAL_INTERVAL = 60


def version(value):
    if isinstance(value, str) and VERSION.fullmatch(value):
        return tuple(map(int, value.removeprefix("v").split(".")))


def download_url(number):
    return f"https://{HOST}{ENDPOINT}/download/Toda-v{number}.zip"


def latest():
    # Fixed public endpoint. No GitHub, user, or project credentials are sent.
    conn = http.client.HTTPSConnection(HOST, timeout=6)
    try:
        conn.request("GET", ENDPOINT, headers={"Accept": "application/json", "User-Agent": "Toda-Update"})
        response = conn.getresponse()
        if response.status != 200:
            raise ValueError()
        raw = response.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise ValueError()
        body = json.loads(raw)
        if not isinstance(body, dict) or "release" not in body:
            raise ValueError()
        release = body["release"]
        if release is None:
            return None  # No finished production release yet.
        if not isinstance(release, dict):
            raise ValueError()
        number = release.get("version")
        notes = release.get("notes")
        digest = release.get("sha256")
        if (not version(number) or number.startswith("v")
                or release.get("download_url") != download_url(number)
                or not isinstance(notes, str) or not 1 <= len(notes.strip()) <= 4000
                or not isinstance(digest, str) or not re.fullmatch("[0-9a-f]{64}", digest)):
            raise ValueError()
        return dict(latest=number, url=download_url(number), notes=notes, sha256=digest)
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
        if not self.enabled:
            return dict(info, status="unconfigured")
        with self.lock:
            if self.checked is not None:
                interval = RETRY_INTERVAL if self.result["status"] == "unavailable" else CHECK_INTERVAL
                if time.monotonic() - self.checked < (MANUAL_INTERVAL if manual else interval):
                    return self.result
            try:
                release = latest()
                if release and version(release["latest"]) > installed:
                    self.result = dict(info, status="available", **release)
                else:
                    self.result = dict(info, status="current")
            except (OSError, http.client.HTTPException, ValueError, RecursionError):
                # A temporary outage does not invalidate an already confirmed release.
                previous = self.result if self.result and self.result.get("url") else info
                self.result = dict(previous, status="unavailable")
            self.checked = time.monotonic()
            return self.result
