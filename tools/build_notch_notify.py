"""Build the local Notification Center helper using only macOS system tools."""
import plistlib
import subprocess
import shutil
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / ".build/Notch Chat.app/Contents"
ICONS = ROOT / "assets/notch/icons"

def write_icon(path):
    # Keep the full-resolution fallback for older macOS and portable builds.
    shutil.copyfile(ICONS / "Toda.icns", path)
    source = ICONS / "Toda.icon"
    catalog = path.parent / "Assets.car"
    if not source.is_dir() or subprocess.run(
        ["xcrun", "--find", "ictool"], capture_output=True
    ).returncode:
        catalog.unlink(missing_ok=True)
        return {}
    # The native asset catalog keeps the glass perimeter on modern macOS.
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run(["xcrun", "actool", source, "--compile", temp, "--platform", "macosx",
                        "--minimum-deployment-target", "13.0", "--app-icon", "Toda",
                        "--output-partial-info-plist", Path(temp) / "icons.plist"],
                       check=True, stdout=subprocess.DEVNULL)
        shutil.copyfile(Path(temp) / "Assets.car", catalog)
    return {"CFBundleIconName": "Toda"}


def build():
    run = lambda *args: subprocess.run(args, check=True, stdout=subprocess.DEVNULL)
    binary = APP / "MacOS/NotchChat"
    resources = APP / "Resources"
    binary.parent.mkdir(parents=True, exist_ok=True)
    resources.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temp:
        icon = write_icon(resources / "Chat.icns")
        run("swiftc", "-module-cache-path", Path(temp) / "modules", ROOT / "tools/notch_notify/main.swift", "-o", binary)
    (APP / "Info.plist").write_bytes(plistlib.dumps(dict(
        CFBundleIdentifier="local.notch-preview.chat", CFBundleName="Notch Chat",
        CFBundleDisplayName="Notch Chat", CFBundleExecutable="NotchChat",
        CFBundleIconFile="Chat.icns", CFBundlePackageType="APPL", CFBundleVersion="1",
        LSUIElement=True, NSHighResolutionCapable=True, **icon,
    )))
    run("codesign", "--force", "--sign", "-", APP.parent)
    APP.parent.touch()  # Refresh the cached icon for an existing helper bundle.
    return binary

if __name__ == "__main__":
    print(build())
