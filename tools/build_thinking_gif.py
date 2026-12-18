from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1] / "assets"
THINKING = ROOT / "states_split" / "thinking_animation"
PATHS = [
    ROOT / "current_originals" / "01_idle_base.png",
    THINKING / "01_arms_crossed.png",
    THINKING / "02_hand_supporting_chin.png",
]
SEQUENCE = [0, 1, 2, 1, 2, 0]
OUTPUT = THINKING / "thinking_00_01_02_03.gif"

images = [Image.open(path).convert("RGB") for path in PATHS]
canvas_width = max(image.width for image in images)
canvas_height = max(image.height for image in images)

frames = []
for index in SEQUENCE:
    image = images[index]
    canvas = Image.new("RGB", (canvas_width, canvas_height), "white")
    x = (canvas_width - image.width) // 2
    y = canvas_height - image.height
    canvas.paste(image, (x, y))
    frames.append(canvas)

frames[0].save(
    OUTPUT,
    save_all=True,
    append_images=frames[1:],
    duration=[400] * len(SEQUENCE),
    loop=0,
    disposal=2,
    optimize=False,
)

print(OUTPUT)
