from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"
FILES = [
    "01_idle_base.png",
    "02_thinking.png",
    "03_busy_laptop.png",
    "04_success_hang_sign.png",
    "05_error_la_sign.png",
    "06_latte.png",
    "07_swimming.png",
    "08_sleeping.png",
]

canvas = Image.new("RGB", (1600, 900), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 18)
except OSError:
    font = ImageFont.load_default()

for index, filename in enumerate(FILES):
    image = Image.open(ROOT / filename).convert("RGB")
    image.thumbnail((350, 350), Image.Resampling.LANCZOS)
    column, row = index % 4, index // 4
    x = column * 400 + (400 - image.width) // 2
    y = row * 450 + 20 + (350 - image.height) // 2
    canvas.paste(image, (x, y))
    draw.text((column * 400 + 18, row * 450 + 405), filename, fill=(20, 20, 20), font=font)

canvas.save(ROOT / "current_8_states_size_matched_full_visible.png")
canvas.save(ROOT / "current_8_states_preview.png")
