"""Read-only validation of public GitHub Release assets. No upload or deployment."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile
import zipfile

REPO = "JessYLBYN/Toda"
PART_SIZE = 5 * 1024 * 1024
MAX_SIZE = 512 * 1024 * 1024
VERSION = re.compile(r"(0|[1-9][0-9]{0,8})(\.(0|[1-9][0-9]{0,8})){2}")


RUNTIME = re.compile(
    r"release\.json|notch-preview\.html|"
    r"tools/(?:notch_[a-z_]+\.py|build_notch_notify\.py|notch_notify/main\.swift)|"
    r"assets/notch/icons/Toda\.icns|"
    r"assets/notch/(?:[a-z-]+\.(?:css|js)|desktop-preview\.jpg|placement-wall\.jpg|idle_portrait_v2_256\.png)|"
    r"assets/notch/gummy-captains/drafts/surface-v3/(?:sour|frost|clear)(?:@2x)?\.png|"
    r"assets/notch/gummy-captains/furfur-motion-01/(?:cast\.js|ensemble\.js|nova/nova\.js)|"
    r"assets/notch/(?:captain-motion-01|captain-motion-christmas|gummy-captains/furfur-motion-01)/"
    r"[a-z0-9-]+/(?:portrait\.png|(?:failure|running|sleeping|thinking|waiting|waking)\.webp)"
)


def runtime(name):
    return name != "assets/notch/usage-snapshot.js" and bool(RUNTIME.fullmatch(name))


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


def mac_asset(event, version):
    name = f"Toda-v{version}-macOS.pkg"
    packages = [a for a in event["release"]["assets"] if a["name"].lower().endswith(".pkg")]
    if not packages:
        return None
    if (len(packages) != 1 or packages[0]["name"] != name or packages[0]["state"] != "uploaded"
            or not 0 < packages[0]["size"] <= MAX_SIZE):
        raise SystemExit("Expected one signed, versioned macOS installer. Local test packages cannot ship.")
    return packages[0]


def check_zip_contents(path, manifest):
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


def file_digest(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(PART_SIZE):
            digest.update(chunk)
    return digest.hexdigest()


def asset_hash(path, asset):
    if path.stat().st_size != asset["size"]:
        raise SystemExit("Incomplete download.")
    value = file_digest(path)
    if asset.get("digest") != "sha256:" + value:
        raise SystemExit("GitHub asset digest mismatch.")
    return value


def validate_zip(path, manifest, asset):
    value = asset_hash(path, asset)
    check_zip_contents(path, manifest)
    return value


def verify_assets(path, event, manifest):
    v, _, asset = release_info(event, manifest)
    digest = validate_zip(path, manifest, asset)
    print(f"Toda v{v} ZIP verified. SHA-256 {digest}")
    mac = mac_asset(event, v)
    if mac:
        package = path.with_name(mac["name"])
        mac_digest = asset_hash(package, mac)
        subprocess.run(["python3", str(Path(__file__).parent / "macos/verify_pkg.py"),
                        str(package), v], check=True)
        print(f"Toda macOS v{v} verified. SHA-256 {mac_digest}")


def main():
    if os.environ["GITHUB_EVENT_NAME"] != "release":
        raise SystemExit("Unexpected event.")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())
    manifest = json.loads(Path("release.json").read_bytes())
    v, _, asset = release_info(event, manifest)
    if os.environ["GITHUB_REF"] != "refs/tags/v" + v:
        raise SystemExit("Tag mismatch.")
    with tempfile.TemporaryDirectory() as tmp:
        for attachment in (asset, mac_asset(event, v)):
            if attachment:
                subprocess.run(["gh", "release", "download", "v" + v, "--repo", REPO,
                                "--pattern", attachment["name"], "--dir", tmp], check=True)
        verify_assets(Path(tmp) / asset["name"], event, manifest)


if __name__ == "__main__":
    main()
