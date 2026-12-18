from pathlib import Path
import shutil
import sys
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"
OUT = ROOT / "direct_new_tattoo_preview"
OUT.mkdir(exist_ok=True)

STICKER = Image.open(ROOT / "mechanical_tattoo_chibi_v1_sticker.png").convert("RGBA")

# Exact placements on the character's own right forearm. Angles follow each forearm axis.
# (filename, target height, rotation degrees, paste x/y, clipping polygon)
PLACEMENTS = [
    ("01_idle_base.png", 50, 2, (102, 236), [(101, 233), (122, 234), (121, 287), (100, 287)]),
    ("02_thinking.png", 58, 88, (99, 271), [(96, 268), (174, 268), (176, 302), (96, 303)]),
    ("03_busy_laptop.png", 62, 83, (77, 219), [(74, 216), (154, 216), (158, 252), (72, 252)]),
    ("04_success_hang_sign.png", 30, -22, (82, 250), [(80, 247), (97, 248), (102, 283), (84, 287)]),
    ("05_error_la_sign.png", 40, 2, (82, 255), [(80, 252), (101, 252), (101, 302), (79, 303)]),
    ("06_latte.png", 34, -5, (81, 205), [(79, 201), (101, 201), (101, 244), (79, 246)]),
    ("07_swimming.png", 39, -43, (62, 238), [(57, 230), (109, 230), (112, 260), (52, 278)]),
]


def transformed_sticker(height: int, angle: float, swim_edge: bool = False) -> Image.Image:
    source = STICKER
    if swim_edge:
        # This camera angle exposes only the outer edge of the lengthwise tattoo.
        source = source.crop((108, 0, 153, source.height))
    width_factor = 1.0 if swim_edge else 1.8
    width = max(8, round(source.width * height / source.height * width_factor))
    resized = source.resize((width, height), Image.Resampling.LANCZOS)
    return resized.rotate(angle, resample=Image.Resampling.BICUBIC, expand=True)


for filename, height, angle, pos, polygon in PLACEMENTS:
    base_path = ROOT / filename
    base = Image.open(base_path).convert("RGBA")
    tattoo = transformed_sticker(height, angle, filename.startswith("07_"))
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    layer.alpha_composite(tattoo, pos)
    clip = Image.new("L", base.size, 0)
    ImageDraw.Draw(clip).polygon(polygon, fill=255)
    alpha = Image.composite(layer.getchannel("A"), Image.new("L", base.size, 0), clip)
    layer.putalpha(alpha)
    Image.alpha_composite(base, layer).convert("RGB").save(OUT / filename, quality=96)

# Sleeping has no visible character-right forearm, so it remains unchanged.
Image.open(ROOT / "08_sleeping.png").convert("RGB").save(OUT / "08_sleeping.png", quality=96)

canvas = Image.new("RGB", (1760, 960), "white")
draw = ImageDraw.Draw(canvas)
try:
    font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial.ttf", 16)
except OSError:
    font = ImageFont.load_default()

names = [f"{i:02d}_{suffix}" for i, suffix in enumerate([
    "idle_base.png", "thinking.png", "busy_laptop.png", "success_hang_sign.png",
    "error_la_sign.png", "latte.png", "swimming.png", "sleeping.png",
], start=1)]

for i, name in enumerate(names):
    im = Image.open(OUT / name).convert("RGB")
    scale = min((390 if i >= 6 else 315) / im.width, (320 if i >= 6 else 390) / im.height, 1)
    im = im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)
    col, row = i % 4, i // 4
    cx, cy = col * 440, row * 480
    canvas.paste(im, (cx + (440 - im.width) // 2, cy + 20 + (390 - im.height) // 2))
    draw.text((cx + 20, cy + 440), name, fill=(20, 20, 20), font=font)

canvas.save(OUT / "direct_new_tattoo_8_states_preview.png")

if "--apply" in sys.argv:
    split_root = ROOT.parent / "states_split"
    split_root.mkdir(exist_ok=True)
    boxes = [
        (45, 20, 355, 455), (455, 0, 750, 455),
        (830, 20, 1185, 455), (1245, 20, 1635, 455),
        (45, 460, 395, 925), (445, 455, 745, 925),
        (735, 520, 1210, 885), (1220, 500, 1672, 900),
    ]
    full = Image.new("RGB", (1672, 941), "white")
    for name, box in zip(names, boxes):
        current = ROOT / name
        backup = ROOT / f"{Path(name).stem}_before_direct_new_tattoo.png"
        if current.exists() and not backup.exists():
            shutil.copy2(current, backup)
        final = Image.open(OUT / name).convert("RGB")
        final.save(current, quality=96)
        final.save(split_root / name, quality=96)
        full.paste(final, (box[0], box[1]))
    full.save(ROOT / "00_full_8_state_sheet.png", quality=96)
    full.save(ROOT / "00_full_8_state_sheet_direct_new_tattoo.png", quality=96)
    shutil.copy2(OUT / "direct_new_tattoo_8_states_preview.png", ROOT / "current_8_states_size_matched_full_visible.png")
    shutil.copy2(OUT / "direct_new_tattoo_8_states_preview.png", ROOT / "current_8_states_preview.png")
