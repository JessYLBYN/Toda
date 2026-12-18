from pathlib import Path

from PIL import Image


DIR = Path(__file__).resolve().parents[3] / "assets/states_split/busy_animation"
ANCHOR_X = 566
ANCHOR_Y = 1179
ADJUSTMENTS = {
    "02_laptop_horizontal_at_chest.png": 0.94,
    "03_laptop_partially_open_three_quarter.png": 1.08,
}

for filename, scale in ADJUSTMENTS.items():
    path = DIR / filename
    image = Image.open(path).convert("RGB")
    inverse = 1.0 / scale
    transform = (
        inverse,
        0,
        ANCHOR_X * (1 - inverse),
        0,
        inverse,
        ANCHOR_Y * (1 - inverse),
    )
    adjusted = image.transform(
        image.size,
        Image.Transform.AFFINE,
        transform,
        resample=Image.Resampling.BICUBIC,
        fillcolor="white",
    )
    adjusted.save(path, quality=95)
