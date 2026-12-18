from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[1] / "assets"
IDLE = ROOT / "states_split" / "idle_animation"
FRAMES = {
    0: ROOT / "current_originals" / "01_idle_base.png",
    1: IDLE / "01_idle_arm_slightly_raised_downright.png",
    2: IDLE / "02_idle_hand_overhead_palm_forward.png",
    3: IDLE / "03_idle_arm_bent_45deg_overhead.png",
}
SEQUENCE = [0, 1, 2, 3, 2, 3, 2, 1, 0]
DURATIONS = [200, 200, 400, 400, 400, 400, 400, 200, 200]
OUTPUT = IDLE / "idle_greeting_00_01_02_03_cycle.gif"

images = {index: Image.open(path).convert("RGB") for index, path in FRAMES.items()}
canvas_width = max(image.width for image in images.values())
canvas_height = max(image.height for image in images.values())

frames = []
for index in SEQUENCE:
    source = images[index]
    canvas = Image.new("RGB", (canvas_width, canvas_height), "white")
    x = (canvas_width - source.width) // 2
    y = canvas_height - source.height
    canvas.paste(source, (x, y))
    frames.append(canvas)

frames[0].save(
    OUTPUT,
    save_all=True,
    append_images=frames[1:],
    duration=DURATIONS,
    loop=0,
    disposal=2,
    optimize=False,
)

print(OUTPUT)
