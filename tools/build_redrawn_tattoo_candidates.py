from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"

# Restore the exact approved green sign artwork from the original 04 state.
raw = Image.open(ROOT / "04_success_hang_sign_redrawn_tattoo_candidate_raw.png").convert("RGBA")
original = Image.open(ROOT / "04_success_hang_sign_clean_arm_base.png").convert("RGBA")
sign = original.crop((219, 113, 313, 207)).resize((270, 270), Image.Resampling.LANCZOS)
mask = Image.new("L", sign.size, 0)
ImageDraw.Draw(mask).ellipse((2, 2, 267, 267), fill=255)
raw.paste(sign, (724, 320), mask)
raw.convert("RGB").save(ROOT / "04_success_hang_sign_redrawn_tattoo_candidate.png", quality=96)

# Sleeping state has no visible character-right forearm, so it intentionally remains tattoo-free.
sleep_src = ROOT / "08_sleeping_clean_arm_base.png"
sleep_dst = ROOT / "08_sleeping_redrawn_tattoo_candidate.png"
Image.open(sleep_src).convert("RGB").save(sleep_dst, quality=96)

items = [
    ("01_idle_redrawn_tattoo_candidate_v2.png", "01 idle"),
    ("02_thinking_redrawn_tattoo_candidate.png", "02 thinking"),
    ("03_busy_laptop_redrawn_tattoo_candidate.png", "03 busy"),
    ("04_success_hang_sign_redrawn_tattoo_candidate.png", "04 success"),
    ("05_error_la_sign_redrawn_tattoo_candidate.png", "05 error"),
    ("06_latte_redrawn_tattoo_candidate.png", "06 latte"),
    ("07_swimming_redrawn_tattoo_candidate.png", "07 swimming"),
    ("08_sleeping_redrawn_tattoo_candidate.png", "08 sleeping"),
]

canvas = Image.new("RGB", (1600, 900), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 20)
except OSError:
    font = ImageFont.load_default()

for i, (name, label) in enumerate(items):
    im = Image.open(ROOT / name).convert("RGB")
    im.thumbnail((350, 350), Image.Resampling.LANCZOS)
    col, row = i % 4, i // 4
    x = col * 400 + (400 - im.width) // 2
    y = row * 450 + 24 + (350 - im.height) // 2
    canvas.paste(im, (x, y))
    draw.text((col * 400 + 20, row * 450 + 400), label, fill=(20, 20, 20), font=font)

canvas.save(ROOT / "redrawn_tattoo_8_states_candidates.png")
