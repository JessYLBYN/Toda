from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1] / "assets"
OUT = ROOT / "states_split" / "thinking_animation"
ITEMS = [
    (ROOT / "current_originals" / "01_idle_base.png", "00 idle"),
    (OUT / "01_arms_crossed.png", "01 arms crossed"),
    (OUT / "02_hand_supporting_chin.png", "02 hand on chin"),
    (OUT / "03_thinking_size_matched.png", "03 thinking"),
]

canvas = Image.new("RGB", (1600, 500), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 20)
except OSError:
    font = ImageFont.load_default()

for index, (path, label) in enumerate(ITEMS):
    image = Image.open(path).convert("RGB")
    image.thumbnail((340, 390), Image.Resampling.LANCZOS)
    x = index * 400 + (400 - image.width) // 2
    y = 20 + (390 - image.height) // 2
    canvas.paste(image, (x, y))
    draw.text((index * 400 + 20, 440), label, fill=(20, 20, 20), font=font)

canvas.save(OUT / "thinking_4_frame_sequence_preview.png")
