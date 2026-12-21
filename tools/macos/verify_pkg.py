"""Inspect an Installer product without installing, replacing or launching the user's copy."""
from http.client import HTTPConnection
import json
import os
from pathlib import Path
import plistlib
import re
import selectors
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
import zipfile

HERE = Path(__file__).resolve().parent


def require(condition, message):
    if not condition:
        raise ValueError(message)


def smoke(contents, home):
    env = dict(HOME=str(home), TMPDIR=str(home), LANG="en_US.UTF-8", PATH="/usr/bin:/bin:/usr/sbin:/sbin",
               PYTHONHOME=str(contents / "Resources/Python"), PYTHONPATH=str(contents / "Frameworks"),
               TODA_RELEASE_REPOSITORY="")
    command = [contents / "Helpers/TodaService", "-P", "-s", "-S", "-B", "-u", contents / "Resources/service.py"]
    with subprocess.Popen(command, cwd=home, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE) as server:
        try:
            with selectors.DefaultSelector() as selector:
                selector.register(server.stdout, selectors.EVENT_READ)
                require(selector.select(timeout=12), "Timeout starting packaged service")
            url = server.stdout.readline(200).decode().strip()
            match = re.fullmatch(r"http://127[.]0[.]0[.]1:([0-9]+)/notch-preview[.]html", url)
            require(match, "Unexpected service output")
            for path in ("/notch-preview.html", "/connections", "/updates.json"):
                conn = HTTPConnection("127.0.0.1", int(match[1]), timeout=6)
                try:
                    conn.request("GET", path, headers={"X-Toda-Usage": "1", "X-Toda-Update": "check"})
                    result = conn.getresponse()
                    body = result.read()
                    require(result.status == 200, "Failed packaged endpoint " + path)
                    if path == "/connections":
                        require(json.loads(body)["mode"] == "install", "First launch should await consent")
                    if path == "/updates.json":
                        require(json.loads(body)["status"] == "unconfigured", "Unexpected network check")
                finally:
                    conn.close()
        finally:
            server.terminate()
            server.wait(timeout=5)


def verify(product, version, *, trusted_local_build=True):
    with tempfile.TemporaryDirectory() as folder:
        temp = Path(folder)
        target = temp / "expanded"
        subprocess.run(["pkgutil", "--expand-full", product, target], check=True)
        component = target / "Toda-component.pkg"
        details = ET.parse(component / "PackageInfo").getroot()
        require(details.get("identifier") == "local.toda.desktop.pkg" and
                details.get("version") == version and details.get("install-location") == "/Applications",
                "Invalid package identity, version or destination")
        script = component / "Scripts/postinstall"
        require(script.read_bytes() == (HERE / "postinstall").read_bytes() and os.access(script, os.X_OK),
                "Unexpected install script")
        require(details.find("scripts/postinstall") is not None, "Missing postinstall")
        payload = component / "Payload"
        require(sorted(p.name for p in payload.iterdir()) == ["Toda.app"], "Unexpected installer payload")
        app = payload / "Toda.app"
        contents = app / "Contents"
        info = plistlib.loads((contents / "Info.plist").read_bytes())
        require(info["CFBundleIdentifier"] == "local.toda.desktop" and info["LSUIElement"] is True and
                info["CFBundleShortVersionString"] == info["CFBundleVersion"] == version, "Invalid app metadata")
        require(json.loads((contents / "Resources/Toda/release.json").read_bytes())["version"] == version,
                "Stale app resources")
        if trusted_local_build:
            reference = HERE.parents[1] / "assets/notch/icons/Toda.icns"
            require((target / "Resources/Toda.png").is_file(), "Missing installer artwork")
            helper = contents / "Helpers/Notch Chat.app/Contents"
            for bundle in (contents, helper):
                metadata = plistlib.loads((bundle / "Info.plist").read_bytes())
                icon = bundle / "Resources" / metadata["CFBundleIconFile"]
                require(icon.read_bytes() == reference.read_bytes(), "Stale icon in " + bundle.parent.name)
                if info.get("CFBundleIconName"):
                    require(metadata.get("CFBundleIconName") == "Toda" and
                            (bundle / "Resources/Assets.car").is_file(), "Missing Toda asset catalog")
            print("PASS installer, app and notification icons")
        with zipfile.ZipFile(contents / "Resources/Python/lib/python313.zip") as stdlib:
            for name in stdlib.namelist():
                data = stdlib.read(name)
                require(b"/private/var/folders/" not in data and str(Path.home()).encode() not in data,
                        "Build machine path found in " + name)
        subprocess.run(["codesign", "--verify", "--deep", "--strict", app], check=True)
        for name in ("MacOS/Toda", "Helpers/TodaService", "Helpers/Notch Chat.app/Contents/MacOS/NotchChat"):
            arches = subprocess.check_output(["lipo", "-archs", contents / name], text=True).split()
            require(set(arches) == {"x86_64", "arm64"}, "Expected universal " + name)
        if trusted_local_build:
            smoke(contents, temp)
        print("PASS installer payload, app signature, version and CPU architectures")
        if trusted_local_build:
            print("PASS embedded service and first-run consent with isolated home")


if __name__ == "__main__":
    # Never execute a downloaded Release asset during distribution checks.
    package = Path(sys.argv[1]).resolve()
    subprocess.run(["pkgutil", "--check-signature", package], check=True, stdout=subprocess.DEVNULL)
    subprocess.run(["xcrun", "stapler", "validate", package], check=True)
    subprocess.run(["spctl", "--assess", "--type", "install", package], check=True)
    verify(package, sys.argv[2], trusted_local_build=False)
