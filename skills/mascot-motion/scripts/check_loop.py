"""Check decoded transparent mascot loops; requires Pillow with format support."""
import argparse
from pathlib import Path

from PIL import Image, ImageSequence


def check(path, size, expected_ms):
    with Image.open(path) as im:
        if size and im.size != (size, size):
            raise ValueError(f"unexpected canvas: {im.size}")
        if im.n_frames < 2 or im.info.get("loop") != 0:
            raise ValueError("expected a multi-frame, infinitely looping asset")
        total = 0
        for index, frame in enumerate(ImageSequence.Iterator(im)):
            alpha = frame.convert("RGBA").getchannel("A")
            duration = frame.info.get("duration", 0)
            if duration <= 0 or alpha.getbbox() is None or alpha.getextrema()[0] != 0:
                raise ValueError(f"frame {index}: missing duration, content or transparency")
            total += duration
        if expected_ms is not None and total != expected_ms:
            raise ValueError(f"expected {expected_ms} ms, got {total} ms")
        return f"{im.n_frames} frames, {total} ms"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", nargs="+", type=Path)
    parser.add_argument("--size", type=int)
    parser.add_argument("--duration-ms", type=int)
    args = parser.parse_args()
    for file in args.files:
        try:
            print(f"{file}: {check(file, args.size, args.duration_ms)}")
        except (ValueError, OSError, AttributeError) as error:
            parser.exit(1, f"{file}: {error}\n")
