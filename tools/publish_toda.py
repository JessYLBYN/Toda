"""GitHub Actions entry point. No stored Supabase credentials or automatic source uploads."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import time
from urllib import error, parse, request
import zipfile

BASE = "https://vkisnrblwxfbebnzqzwy.supabase.co/functions/v1/toda-updates"
REPO = "JessYLBYN/Toda"
PART_SIZE = 5 * 1024 * 1024
MAX_SIZE = 512 * 1024 * 1024
VERSION = re.compile(r"(0|[1-9][0-9]{0,8})(\.(0|[1-9][0-9]{0,8})){2}")


RUNTIME = re.compile(
    r"release\.json|notch-preview\.html|"
    r"tools/(?:notch_[a-z_]+\.py|build_notch_notify\.py|codex_socket\.cjs|notch_notify/main\.swift)|"
    r"assets/notch/(?:[a-z-]+\.(?:css|js)|desktop-preview\.jpg|placement-wall\.jpg|idle_portrait_v2_256\.png)|"
    r"assets/notch/gummy-captains/drafts/surface-v3/(?:sour|frost|clear)(?:@2x)?\.png|"
    r"assets/notch/gummy-captains/furfur-motion-01/(?:cast\.js|ensemble\.js|nova/nova\.js)|"
    r"assets/notch/(?:captain-motion-01|captain-motion-christmas|gummy-captains/furfur-motion-01)/"
    r"[a-z0-9-]+/(?:portrait\.png|(?:failure|running|sleeping|thinking|waiting|waking)\.webp)"
)


def runtime(name):
    return name != "assets/notch/usage-snapshot.js" and bool(RUNTIME.fullmatch(name))


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def call(url, auth, payload=None):
    req = request.Request(url, data=payload, headers={
        "Authorization": "Bearer " + auth, "Content-Type": "application/octet-stream",
    })
    with request.build_opener(NoRedirect).open(req, timeout=60) as response:
        return json.loads(response.read(32768))


class Publisher:
    def __init__(self):
        self.until = 0

    def post(self, path, data=b"{}"):
        for attempt in range(3):
            try:
                if time.monotonic() >= self.until:
                    url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
                    url += ("&" if "?" in url else "?") + parse.urlencode({"audience": BASE})
                    self.identity = call(url, os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"])["value"]
                    self.until = time.monotonic() + 180
                return call(BASE + path, self.identity, data)
            except error.HTTPError as exc:
                if exc.code < 500 and exc.code != 429:
                    raise SystemExit(f"Publication rejected (HTTP {exc.code}). Check tag, identity and asset.")
            except OSError:
                pass
            time.sleep(2 ** attempt)
        raise SystemExit("Update service or GitHub unavailable. Retry this workflow.")


def release_info(event, manifest):
    release = event["release"]
    v = manifest["version"]
    if (event.get("action") != "published" or event["repository"]["full_name"] != REPO
            or manifest["repository"] != REPO or not VERSION.fullmatch(v)
            or release["draft"] is not False or release["prerelease"] is not False
            or release["tag_name"] != "v" + v):
        raise SystemExit("Expected a published stable tag matching release.json.")
    name = f"Toda-v{v}.zip"
    assets = [a for a in release["assets"] if a["name"] == name and a["state"] == "uploaded"]
    if len(assets) != 1 or not 0 < assets[0]["size"] <= MAX_SIZE:
        raise SystemExit("Attach exactly one matching distribution ZIP (at most 512 MiB) before publication.")
    notes = (release.get("body") or "").strip() or "Toda v" + v
    if len(notes.encode("utf-16-le")) > 8000:
        raise SystemExit("Use at most 4000 characters of public release notes.")
    return v, notes, assets[0]


def validate_zip(path, manifest, asset):
    if path.stat().st_size != asset["size"]:
        raise SystemExit("Incomplete download.")
    with zipfile.ZipFile(path) as archive:
        meta = archive.getinfo("Toda/release.json")
        if meta.file_size > 4096 or json.loads(archive.read(meta)) != manifest:
            raise SystemExit("The ZIP version does not match the tag.")
        for file in archive.infolist():
            segments = file.filename.split("/")
            if (segments[0] != "Toda" or ".." in segments or "\\" in file.filename
                    or (file.filename != "Toda/README.txt" and not runtime("/".join(segments[1:])))):
                raise SystemExit("Unexpected or private path in package.")
        if len(set(archive.namelist())) != len(archive.namelist()):
            raise SystemExit("Duplicate package entries.")
        if archive.testzip() is not None:
            raise SystemExit("Damaged package.")
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(PART_SIZE):
            digest.update(chunk)
    value = digest.hexdigest()
    if asset.get("digest") and asset["digest"] != "sha256:" + value:
        raise SystemExit("GitHub asset digest mismatch.")
    return value


def sync(path, event, manifest, client):
    v, notes, asset = release_info(event, manifest)
    digest = validate_zip(path, manifest, asset)
    parts = []
    with path.open("rb") as stream:
        while chunk := stream.read(PART_SIZE):
            part = hashlib.sha256(chunk).hexdigest()
            saved = client.post(f"/stage/{v}/{part}", chunk)
            if saved.get("sha256") != part:
                raise SystemExit("Part verification failed.")
            parts.append(part)
    record = dict(notes=notes, parts=parts, sha256=digest, bytes=asset["size"])
    result = client.post("/publish/" + v, json.dumps(record, ensure_ascii=False).encode())
    if result.get("version") != v:
        raise SystemExit("Publication not confirmed.")
    print(f"Toda v{v} synced and verified. SHA-256 {digest}")


def main():
    client = Publisher()
    if os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch":
        if os.environ["GITHUB_REF"] != "refs/heads/main" or not client.post("/verify").get("verified"):
            raise SystemExit("Verification failed.")
        print("GitHub identity and database read verified. No changes.")
        return
    if os.environ["GITHUB_EVENT_NAME"] != "release":
        raise SystemExit("Unexpected event.")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())
    manifest = json.loads(Path("release.json").read_bytes())
    v, _, asset = release_info(event, manifest)
    if os.environ["GITHUB_REF"] != "refs/tags/v" + v:
        raise SystemExit("Tag mismatch.")
    with tempfile.TemporaryDirectory() as tmp:
        subprocess.run(["gh", "release", "download", "v" + v, "--repo", REPO,
                        "--pattern", asset["name"], "--dir", tmp], check=True)
        sync(Path(tmp) / asset["name"], event, manifest, client)


if __name__ == "__main__":
    main()
