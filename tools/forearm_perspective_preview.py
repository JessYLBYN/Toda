from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1] / "assets/current_originals"
OUT = ROOT / "forearm_perspective_preview"
OUT.mkdir(exist_ok=True)
SCALE = 4

sticker = Image.open(ROOT / "mechanical_tattoo_chibi_v1_sticker.png").convert("RGBA")

# Destination quads are ordered elbow-left, elbow-right, wrist-left, wrist-right.
# Every quad follows the actual character-right forearm axis in that pose.
states = {
    # Cover the full visible forearm: sleeve edge to wrist, matching both skin edges.
    "01_idle_base.png": [(109, 247), (129, 248), (100, 301), (121, 304)],
    "02_thinking.png": [(102, 276), (103, 297), (164, 277), (164, 297)],
    "03_busy_laptop.png": [(80, 214), (73, 239), (155, 226), (151, 250)],
}


def perspective_coefficients(dst, src):
    # PIL expects a mapping from output coordinates to input coordinates.
    matrix = []
    values = []
    for (x, y), (u, v) in zip(dst, src):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        values.extend([u, v])
    return np.linalg.solve(np.asarray(matrix), np.asarray(values)).tolist()


for name, quad in states.items():
    clean = ROOT / f"{Path(name).stem}_clean_arm_base.png"
    base = Image.open(clean).convert("RGBA")
    high = base.resize((base.width * SCALE, base.height * SCALE), Image.Resampling.LANCZOS)

    q = [(x * SCALE, y * SCALE) for x, y in quad]
    # Convert elbow-left/elbow-right/wrist-left/wrist-right to polygon order.
    polygon = [q[0], q[1], q[3], q[2]]
    src = [(0, 0), (sticker.width - 1, 0), (0, sticker.height - 1), (sticker.width - 1, sticker.height - 1)]
    coeffs = perspective_coefficients(q, src)
    warped = sticker.transform(high.size, Image.Transform.PERSPECTIVE, coeffs, Image.Resampling.BICUBIC)

    clip = Image.new("L", high.size, 0)
    ImageDraw.Draw(clip).polygon(polygon, fill=255)
    warped.putalpha(Image.composite(warped.getchannel("A"), Image.new("L", high.size, 0), clip))
    result = Image.alpha_composite(high, warped)
    result.save(OUT / name)

    # Also provide original-size previews for easy comparison in the summary.
    result.resize(base.size, Image.Resampling.LANCZOS).convert("RGB").save(OUT / f"small_{name}", quality=96)

preview = Image.new("RGB", (1200, 520), "white")
for i, name in enumerate(states):
    im = Image.open(OUT / f"small_{name}").convert("RGB")
    preview.paste(im, (i * 400 + (400 - im.width) // 2, 20))
preview.save(OUT / "01_03_perspective_preview.png")
