from pathlib import Path
import shutil
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"
SPLIT = ROOT.parent / "states_split"
SPLIT.mkdir(exist_ok=True)

mapping = [
    ("01_idle_base.png", "01_idle_redrawn_tattoo_candidate_v2.png"),
    ("02_thinking.png", "02_thinking_redrawn_tattoo_candidate.png"),
    ("03_busy_laptop.png", "03_busy_laptop_redrawn_tattoo_candidate.png"),
    ("04_success_hang_sign.png", "04_success_hang_sign_redrawn_tattoo_candidate.png"),
    ("05_error_la_sign.png", "05_error_la_sign_redrawn_tattoo_candidate.png"),
    ("06_latte.png", "06_latte_redrawn_tattoo_candidate.png"),
    ("07_swimming.png", "07_swimming_with_clown_bicep_tattoo_candidate_v4.png"),
    ("08_sleeping.png", "08_sleeping_redrawn_tattoo_candidate.png"),
]

for official_name, candidate_name in mapping:
    official = ROOT / official_name
    backup = ROOT / f"{official.stem}_before_candidate_promotion.png"
    if official.exists() and not backup.exists():
        shutil.copy2(official, backup)
    candidate = Image.open(ROOT / candidate_name).convert("RGB")
    candidate.save(official, quality=96)
    candidate.save(SPLIT / official_name, quality=96)

canvas = Image.new("RGB", (1600, 900), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 18)
except OSError:
    font = ImageFont.load_default()

for i, (official_name, _) in enumerate(mapping):
    im = Image.open(ROOT / official_name).convert("RGB")
    im.thumbnail((350, 350), Image.Resampling.LANCZOS)
    col, row = i % 4, i // 4
    x = col * 400 + (400 - im.width) // 2
    y = row * 450 + 20 + (350 - im.height) // 2
    canvas.paste(im, (x, y))
    draw.text((col * 400 + 18, row * 450 + 405), official_name, fill=(20, 20, 20), font=font)

canvas.save(ROOT / "current_8_states_size_matched_full_visible.png")
canvas.save(ROOT / "current_8_states_preview.png")
