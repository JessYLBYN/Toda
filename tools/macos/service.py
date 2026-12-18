"""Entry point for Toda's private interpreter. Do not change child CLI environments."""
import os
import runpy
import sys
from pathlib import Path

os.environ.pop("PYTHONHOME", None)
os.environ.pop("PYTHONPATH", None)
os.environ["TODA_MAC_APP"] = "1"
tools = Path(__file__).resolve().parent / "Toda/tools"
sys.path.insert(0, str(tools))
runpy.run_path(str(tools / "notch_usage.py"), run_name="__main__")
