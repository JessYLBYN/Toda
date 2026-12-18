"""Read only screen geometry. Cocoa coordinates start at the lower left."""
import json
import subprocess
import sys


_SCREENS = """
ObjC.import('AppKit');
const displays = $.NSScreen.screens;
const top = displays.objectAtIndex(0).frame.size.height;
JSON.stringify(Array.from({length:displays.count}, (_,i) => {
    const s = displays.objectAtIndex(i), f = s.frame, work = s.visibleFrame;
    const left = s.auxiliaryTopLeftArea, right = s.auxiliaryTopRightArea;
    const gap = left.size.width && right.size.width
        ? Math.max(0, right.origin.x - left.origin.x - left.size.width) : 0;
    return {x:f.origin.x, y:top-f.origin.y-f.size.height,
            width:f.size.width, height:f.size.height, gap,
            bottomInset:Math.max(0, work.origin.y - f.origin.y)};
}));
"""


def screens():
    if sys.platform != "darwin":
        return []
    try:
        data = subprocess.check_output(
            ["/usr/bin/osascript", "-l", "JavaScript", "-e", _SCREENS],
            stdin=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=2)
        return json.loads(data)
    except (OSError, subprocess.SubprocessError, ValueError):
        return []
