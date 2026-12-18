"""Build the local Notification Center helper using only macOS system tools."""
import plistlib
import subprocess
import struct
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / ".build/Notch Chat.app/Contents"

def write_icon(path):
    png = (ROOT / "assets/notch/idle_portrait_v2_256.png").read_bytes()
    chunk = struct.pack(">4sI", b"ic08", 8 + len(png)) + png
    path.write_bytes(struct.pack(">4sI", b"icns", 8 + len(chunk)) + chunk)


def build():
    run = lambda *args: subprocess.run(args, check=True, stdout=subprocess.DEVNULL)
    binary = APP / "MacOS/NotchChat"
    resources = APP / "Resources"
    binary.parent.mkdir(parents=True, exist_ok=True)
    resources.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        write_icon(resources / "Chat.icns")
        run("swiftc", "-module-cache-path", Path(temp) / "modules", ROOT / "tools/notch_notify/main.swift", "-o", binary)
    (APP / "Info.plist").write_bytes(plistlib.dumps(dict(
        CFBundleIdentifier="local.notch-preview.chat", CFBundleName="Notch Chat",
        CFBundleDisplayName="Notch Chat", CFBundleExecutable="NotchChat",
        CFBundleIconFile="Chat.icns", CFBundlePackageType="APPL", CFBundleVersion="1",
        LSUIElement=True, NSHighResolutionCapable=True,
    )))
    run("codesign", "--force", "--sign", "-", APP.parent)
    return binary

if __name__ == "__main__":
    print(build())
