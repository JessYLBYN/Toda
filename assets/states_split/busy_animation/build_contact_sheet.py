from pathlib import Path

from PIL import Image, ImageDraw, ImageFont


ROOT = Path(__file__).resolve().parents[3]
OUT_DIR = ROOT / "assets/states_split/busy_animation"
FRAMES = [
    ("00 idle", ROOT / "assets/current_originals/01_idle_base.png"),
    ("01 tucked", OUT_DIR / "01_laptop_tucked_under_right_arm.png"),
    ("02 carried", OUT_DIR / "02_laptop_horizontal_at_chest.png"),
    ("03 opening", OUT_DIR / "03_laptop_partially_open_three_quarter.png"),
    ("04 laptop base", OUT_DIR / "04_laptop_base_skin_matched.png"),
    ("05 typing right", OUT_DIR / "04_typing_hand_right_sound_high.png"),
]

CELL_W, CELL_H = 600, 760
LABEL_H = 54
PAD = 24
sheet = Image.new("RGB", (CELL_W * 3, CELL_H * 2), "white")
draw = ImageDraw.Draw(sheet)
font = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 27)

for index, (label, path) in enumerate(FRAMES):
    image = Image.open(path).convert("RGB")
    available = (CELL_W - PAD * 2, CELL_H - LABEL_H - PAD * 2)
    image.thumbnail(available, Image.Resampling.LANCZOS)
    col, row = index % 3, index // 3
    x = col * CELL_W + (CELL_W - image.width) // 2
    y = row * CELL_H + LABEL_H + (CELL_H - LABEL_H - image.height) // 2
    sheet.paste(image, (x, y))
    box = draw.textbbox((0, 0), label, font=font)
    tx = col * CELL_W + (CELL_W - (box[2] - box[0])) // 2
    draw.text((tx, row * CELL_H + 14), label, fill="#111111", font=font)
    draw.rectangle(
        (col * CELL_W, row * CELL_H, (col + 1) * CELL_W - 1, (row + 1) * CELL_H - 1),
        outline="#d7d7d7",
        width=2,
    )

sheet.save(OUT_DIR / "busy_frames_contact_sheet.png", quality=95)
