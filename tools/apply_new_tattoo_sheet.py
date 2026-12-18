import argparse
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"
parser = argparse.ArgumentParser(description="Import a portrait sheet into the local artwork sources.")
parser.add_argument("sheet", type=Path, help="input portrait sheet PNG")
GENERATED = parser.parse_args().sheet

items = [
    ("01_idle_base.png", (45, 20, 355, 455)),
    ("02_thinking.png", (455, 0, 750, 455)),
    ("03_busy_laptop.png", (830, 20, 1185, 455)),
    ("04_success_hang_sign.png", (1245, 20, 1635, 455)),
    ("05_error_la_sign.png", (45, 460, 395, 925)),
    ("06_latte.png", (445, 455, 745, 925)),
    ("07_swimming.png", (735, 520, 1210, 885)),
    ("08_sleeping.png", (1220, 500, 1672, 900)),
]


def content_bbox(im: Image.Image, pad: int = 18):
    rgb = im.convert("RGB")
    px = rgb.load()
    xs, ys = [], []
    for y in range(rgb.height):
        for x in range(rgb.width):
            r, g, b = px[x, y]
            if not (r > 248 and g > 248 and b > 248):
                xs.append(x)
                ys.append(y)
    if not xs:
        return (0, 0, im.width, im.height)
    return (
        max(0, min(xs) - pad),
        max(0, min(ys) - pad),
        min(im.width, max(xs) + pad + 1),
        min(im.height, max(ys) + pad + 1),
    )


sheet = Image.open(GENERATED).convert("RGBA")

# Restore only the previously approved small chest "7" without copying a white patch.
seven = Image.new("RGBA", sheet.size, (0, 0, 0, 0))
seven_draw = ImageDraw.Draw(seven)
ox, oy = 735, 520
ink = (41, 25, 16, 225)
seven_draw.line((ox + 218, oy + 184, ox + 232, oy + 183), fill=ink, width=2)
seven_draw.line((ox + 232, oy + 183, ox + 223, oy + 200), fill=ink, width=2)
sheet = Image.alpha_composite(sheet, seven)

backup = ROOT / "00_full_8_state_sheet_before_new_tattoo.png"
if not backup.exists():
    Image.open(ROOT / "00_full_8_state_sheet.png").save(backup)
sheet.convert("RGB").save(ROOT / "00_full_8_state_sheet.png", quality=96)
sheet.convert("RGB").save(ROOT / "00_full_8_state_sheet_new_tattoo.png", quality=96)

for name, box in items:
    old_path = ROOT / name
    backup_path = ROOT / f"{old_path.stem}_before_new_tattoo.png"
    if old_path.exists() and not backup_path.exists():
        Image.open(old_path).save(backup_path)
    sheet.crop(box).convert("RGB").save(old_path, quality=96)

canvas = Image.new("RGB", (1760, 960), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 16)
except OSError:
    font = ImageFont.load_default()

for index, (name, _) in enumerate(items):
    im = Image.open(ROOT / name).convert("RGB")
    subject = im.crop(content_bbox(im))
    max_w, max_h = ((390, 285) if index >= 6 else (315, 365))
    scale = min(max_w / subject.width, max_h / subject.height, 1.0)
    subject = subject.resize(
        (round(subject.width * scale), round(subject.height * scale)),
        Image.Resampling.LANCZOS,
    )
    col, row = index % 4, index // 4
    cell_x, cell_y = col * 440, row * 480
    x = cell_x + (440 - subject.width) // 2
    y = cell_y + 25 + (365 - subject.height) // 2
    canvas.paste(subject, (x, y))
    draw.text((cell_x + 20, cell_y + 430), name, fill=(20, 20, 20), font=font)

for filename in ("current_8_states_size_matched_full_visible.png", "current_8_states_preview.png"):
    canvas.save(ROOT / filename)

# Keep the mirrored split directory aligned with the current originals.
split_root = ROOT.parent / "states_split"
split_root.mkdir(parents=True, exist_ok=True)
for name, _ in items:
    Image.open(ROOT / name).save(split_root / name)
