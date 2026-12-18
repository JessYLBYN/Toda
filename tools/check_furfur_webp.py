"""Decode the complete Furfur delivery and check time, play mode and transparency."""
from hashlib import sha256
import json
from pathlib import Path
import sys
from PIL import Image, ImageChops, ImageSequence

project = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(project / "skills/mascot-motion/scripts"))
from check_loop import check

root = project / "assets/notch/gummy-captains/furfur-motion-01"
portraits = root.parent / "drafts/cast-10-furfur"
durations = dict(thinking=2800, failure=2100, waiting=3700, running=6900, sleeping=3800, waking=1800)


def check_portrait(row):
    original = portraits / (row["id"] + ".png")
    fallback = root / row["portrait"]
    # In these two 512 px masters only the optional mouth layer is omitted.
    centers = {"07-watermelon": (232, 304), "10-peach": (261, 305)}
    if row["id"] not in centers:
        assert fallback.read_bytes() == original.read_bytes()
        return
    x, y = centers[row["id"]]
    with Image.open(original) as source, Image.open(fallback) as target:
        assert source.size == target.size == (512, 512)
        assert source.getchannel("A").tobytes() == target.getchannel("A").tobytes()
        diff = ImageChops.difference(source.convert("RGB"), target.convert("RGB"))
        assert diff.getbbox(), f"Still has original mouth: {row['id']}"
        left, top, right, bottom = diff.getbbox()
        assert x-26 <= left < x < right <= x+26 and y-22 <= top < y < bottom <= y+22
        assert max(diff.getpixel((x, y))) > 60


def inspect(row):
    check_portrait(row)
    assert row["states"].keys() == durations.keys()
    for key, spec in row["states"].items():
        file = root / spec["file"]
        assert spec["durationMs"] == durations[key]
        assert spec["play"] == ("once" if key == "waking" else "loop")
        if spec["play"] == "loop":
            check(file, 512, spec["durationMs"])
        with Image.open(file) as im:
            assert im.n_frames == spec["frames"] and im.size == (512, 512)
            if spec["play"] == "once":
                assert im.info["loop"] == 1
                total = 0
                for frame in ImageSequence.Iterator(im):
                    assert frame.convert("RGBA").getchannel("A").getextrema() == (0, 255)
                    assert frame.info["duration"] > 0
                    total += frame.info["duration"]
                assert total == spec["durationMs"]
        with Image.open(root / spec["still"]) as im:
            assert im.size == (512, 512) and im.getchannel("A").getextrema() == (0, 255)
        yield sha256(file.read_bytes()).digest(), spec["frames"]


def main():
    data = json.loads((root / "manifest.json").read_text())
    roster = json.loads((portraits / "manifest.json").read_text())
    assert [r["id"] for r in data["characters"]] == [r["id"] for r in roster]
    assets = [pair for row in data["characters"] for pair in inspect(row)]
    assert len({digest for digest, _ in assets}) == len(assets) == 78
    with Image.open(root / "running.gif") as gif:
        assert gif.info["loop"] == 0 and gif.n_frames == 138
        assert sum(frame.info["duration"] for frame in ImageSequence.Iterator(gif)) == 6900
    print(f"OK {len(assets)} WebP animations, {sum(count for _, count in assets)} frames, 1 gallery GIF")


if __name__ == "__main__":
    main()
