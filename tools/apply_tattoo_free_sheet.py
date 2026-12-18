import argparse
from pathlib import Path
import shutil
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"
SPLIT = ROOT.parent / "states_split"
parser = argparse.ArgumentParser(description="Import a portrait sheet into the local artwork sources.")
parser.add_argument("sheet", type=Path, help="input portrait sheet PNG")
SOURCE = parser.parse_args().sheet

ITEMS = [
    ("01_idle_base.png", (45, 20, 355, 455)),
    ("02_thinking.png", (455, 0, 750, 455)),
    ("03_busy_laptop.png", (830, 20, 1185, 455)),
    ("04_success_hang_sign.png", (1245, 20, 1635, 455)),
    ("05_error_la_sign.png", (45, 460, 395, 925)),
    ("06_latte.png", (445, 455, 745, 925)),
    ("07_swimming.png", (735, 520, 1210, 885)),
    ("08_sleeping.png", (1220, 500, 1672, 900)),
]

sheet = Image.open(SOURCE).convert("RGBA")

# Restore only the approved small chest "7"; all arm skin remains clean.
mark = Image.new("RGBA", sheet.size, (0, 0, 0, 0))
d = ImageDraw.Draw(mark)
ox, oy = 735, 520
ink = (42, 26, 17, 220)
d.line((ox + 218, oy + 184, ox + 232, oy + 183), fill=ink, width=2)
d.line((ox + 232, oy + 183, ox + 223, oy + 200), fill=ink, width=2)
sheet = Image.alpha_composite(sheet, mark)

full_backup = ROOT / "00_full_8_state_sheet_before_arm_tattoo_removal.png"
if not full_backup.exists():
    shutil.copy2(ROOT / "00_full_8_state_sheet.png", full_backup)
sheet.convert("RGB").save(ROOT / "00_full_8_state_sheet.png", quality=96)
sheet.convert("RGB").save(ROOT / "00_full_8_state_sheet_no_arm_tattoo.png", quality=96)

SPLIT.mkdir(exist_ok=True)
for name, box in ITEMS:
    current = ROOT / name
    backup = ROOT / f"{Path(name).stem}_before_arm_tattoo_removal.png"
    if current.exists() and not backup.exists():
        shutil.copy2(current, backup)
    crop = sheet.crop(box).convert("RGB")
    crop.save(current, quality=96)
    crop.save(SPLIT / name, quality=96)

canvas = Image.new("RGB", (1760, 960), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 16)
except OSError:
    font = ImageFont.load_default()

for i, (name, _) in enumerate(ITEMS):
    im = Image.open(ROOT / name).convert("RGB")
    scale = min((390 if i >= 6 else 315) / im.width, (320 if i >= 6 else 390) / im.height, 1)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)
    col, row = i % 4, i // 4
    cx, cy = col * 440, row * 480
    canvas.paste(im, (cx + (440 - im.width) // 2, cy + 20 + (390 - im.height) // 2))
    draw.text((cx + 20, cy + 440), name, fill=(20, 20, 20), font=font)

canvas.save(ROOT / "current_8_states_size_matched_full_visible.png")
canvas.save(ROOT / "current_8_states_preview.png")
