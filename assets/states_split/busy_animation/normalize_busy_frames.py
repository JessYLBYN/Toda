from pathlib import Path

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parents[3]
DIR = ROOT / "assets/states_split/busy_animation"
TARGET_SIZE = (1132, 1390)
TARGET_CENTER_X = 566
TARGET_BOTTOM = 1179
TARGET_HEIGHT = 1114
FILES = [
    DIR / "01_laptop_tucked_under_right_arm.png",
    DIR / "02_laptop_horizontal_at_chest.png",
    DIR / "03_laptop_partially_open_three_quarter.png",
]


def content_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    reference = Image.new("RGB", image.size, (250, 250, 250))
    mask = ImageChops.difference(image, reference).convert("L")
    mask = mask.point(lambda value: 255 if value > 20 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        raise ValueError("Image has no detectable foreground")
    return bbox


for path in FILES:
    source = Image.open(path).convert("RGB")
    left, top, right, bottom = content_bbox(source)
    scale = TARGET_HEIGHT / (bottom - top)
    resized = source.resize(
        (round(source.width * scale), round(source.height * scale)),
        Image.Resampling.LANCZOS,
    )
    rleft, rtop, rright, rbottom = content_bbox(resized)
    content_center = (rleft + rright) // 2
    canvas = Image.new("RGB", TARGET_SIZE, "white")
    x = TARGET_CENTER_X - content_center
    y = TARGET_BOTTOM - rbottom
    canvas.paste(resized, (x, y))
    canvas.save(path, quality=95)
