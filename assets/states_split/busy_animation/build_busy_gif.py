from pathlib import Path

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parents[3]
DIR = ROOT / "assets/states_split/busy_animation"
CANVAS = (1132, 1390)
TARGET_CENTER_X = 566
TARGET_BOTTOM = 1179
TARGET_HEIGHT = 1114
DURATION_MS = 400

SOURCES = {
    "00": ROOT / "assets/current_originals/01_idle_base.png",
    "01": DIR / "01_laptop_tucked_under_right_arm.png",
    "02": DIR / "02_laptop_horizontal_at_chest.png",
    "03": DIR / "03_laptop_partially_open_three_quarter.png",
    "04": DIR / "04_laptop_base_skin_matched.png",
    "05": DIR / "04_typing_hand_right_sound_high.png",
}
ORDER = ["00", "01", "02", "03", "04", "05", "04", "05", "04", "03", "01"]


def foreground_bbox(image: Image.Image) -> tuple[int, int, int, int]:
    reference = Image.new("RGB", image.size, (250, 250, 250))
    mask = ImageChops.difference(image, reference).convert("L")
    mask = mask.point(lambda value: 255 if value > 20 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        raise ValueError("No foreground found")
    return bbox


def normalize_idle(image: Image.Image) -> Image.Image:
    left, top, right, bottom = foreground_bbox(image)
    scale = TARGET_HEIGHT / (bottom - top)
    resized = image.resize(
        (round(image.width * scale), round(image.height * scale)),
        Image.Resampling.LANCZOS,
    )
    rleft, rtop, rright, rbottom = foreground_bbox(resized)
    canvas = Image.new("RGB", CANVAS, "white")
    x = TARGET_CENTER_X - (rleft + rright) // 2
    y = TARGET_BOTTOM - rbottom
    canvas.paste(resized, (x, y))
    return canvas


loaded = {key: Image.open(path).convert("RGB") for key, path in SOURCES.items()}
loaded["00"] = normalize_idle(loaded["00"])
for key in loaded:
    if loaded[key].size != CANVAS:
        raise ValueError(f"Frame {key} has unexpected size {loaded[key].size}")

rgb_frames = [loaded[key] for key in ORDER]

# Build one shared palette so skin and clothing colors do not flicker between frames.
swatches = Image.new("RGB", (256, 256 * len(rgb_frames)), "white")
for index, frame in enumerate(rgb_frames):
    sample = frame.copy()
    sample.thumbnail((256, 256), Image.Resampling.LANCZOS)
    swatches.paste(sample, ((256 - sample.width) // 2, index * 256))
palette = swatches.quantize(colors=256, method=Image.Quantize.MEDIANCUT)
gif_frames = [frame.quantize(palette=palette, dither=Image.Dither.FLOYDSTEINBERG) for frame in rgb_frames]

output = DIR / "busy_00_01_02_03_04_05_04_05_04_03_01.gif"
gif_frames[0].save(
    output,
    save_all=True,
    append_images=gif_frames[1:],
    duration=[DURATION_MS] * len(gif_frames),
    loop=0,
    disposal=2,
    optimize=False,
)
print(output)
