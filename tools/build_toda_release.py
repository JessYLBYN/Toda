"""Build the portable Toda distribution from tracked runtime files, never a workspace dump."""
from pathlib import Path
import json
import subprocess
import zipfile
from publish_toda import MAX_SIZE, VERSION, check_zip_contents, file_digest, runtime

ROOT = Path(__file__).resolve().parents[1]


def build():
    manifest = json.loads((ROOT / "release.json").read_bytes())
    v = manifest["version"]
    if not VERSION.fullmatch(v):
        raise SystemExit("Invalid release version.")
    files = subprocess.check_output(["git","ls-files","-z"], cwd=ROOT).decode().split("\0")
    files = sorted(name for name in files if runtime(name))
    if not {"notch-preview.html", "tools/notch_usage.py", "assets/notch/updates.js"}.issubset(files):
        raise SystemExit("Missing required runtime files.")
    path = ROOT / "output" / f"Toda-v{v}.zip"
    path.parent.mkdir(exist_ok=True)
    # Stable order and timestamps let unchanged portions of releases share storage.
    with zipfile.ZipFile(path,"x") as archive:
        for name in files:
            item = ROOT / name
            if item.is_symlink() or ROOT not in item.resolve().parents:
                raise SystemExit("Unexpected symbolic link.")
            compression = zipfile.ZIP_STORED if name.endswith((".webp",".png",".jpg")) else zipfile.ZIP_DEFLATED
            archive.writestr(zipfile.ZipInfo("Toda/" + name), item.read_bytes(), compress_type=compression)
        archive.writestr(zipfile.ZipInfo("Toda/README.txt"), (
            f"Toda v{v}\n\n解压到新目录，在 Toda 文件夹中执行下列命令，打开终端显示的本机网址。\n"
            "Extract into a new folder. Run from the Toda directory and open the local URL printed in the terminal.\n"
            "Python 3.9+    macOS / Linux    python3 tools/notch_usage.py\n"
            "               Windows          py -3 tools/notch_usage.py\n"
        ).encode())
    size = path.stat().st_size
    if size > MAX_SIZE:
        raise SystemExit("ZIP exceeds the distribution limit of 512 MiB.")
    print(path, size, "bytes", len(files)+1, "files")
    check_zip_contents(path, manifest)
    print("SHA-256", file_digest(path))


if __name__ == "__main__":
    build()
