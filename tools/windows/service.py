"""Only the bundled interpreter starts this entry point. Stop on parent pipe EOF."""
import os
from pathlib import Path
import runpy
import sys
import threading


def monitor_parent():
    if not sys.stdin.buffer.read(1):
        os._exit(0)


threading.Thread(target=monitor_parent, daemon=True).start()
os.environ["TODA_WINDOWS_APP"] = "1"
os.environ.pop("TODA_MAC_APP", None)
root = Path(__file__).resolve().parent / "app"
sys.path.insert(0, str(root / "tools"))
runpy.run_path(str(root / "tools/notch_usage.py"), run_name="__main__")
