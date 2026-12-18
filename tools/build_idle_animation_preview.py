from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "assets"
OUT = ROOT / "states_split" / "idle_animation"
items = [
    (ROOT / "current_originals" / "01_idle_base.png", "00 base"),
    (OUT / "01_idle_arm_slightly_raised_downright.png", "01 slight lift"),
    (OUT / "02_idle_hand_overhead_palm_forward.png", "02 greeting"),
    (OUT / "03_idle_arm_bent_45deg_overhead.png", "03 diagonal wave"),
]

canvas = Image.new("RGB", (1600, 500), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 20)
except OSError:
    font = ImageFont.load_default()

for i, (path, label) in enumerate(items):
    im = Image.open(path).convert("RGB")
    im.thumbnail((340, 390), Image.Resampling.LANCZOS)
    x = i * 400 + (400 - im.width) // 2
    y = 20 + (390 - im.height) // 2
    canvas.paste(im, (x, y))
    draw.text((i * 400 + 20, 440), label, fill=(20, 20, 20), font=font)

canvas.save(OUT / "idle_4_frame_sequence_preview.png")
