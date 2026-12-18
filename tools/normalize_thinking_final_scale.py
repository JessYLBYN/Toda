from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage


ROOT = Path(__file__).resolve().parents[1] / "assets"
SOURCE = ROOT / "current_originals" / "02_thinking.png"
REFERENCE = ROOT / "states_split" / "thinking_animation" / "02_hand_supporting_chin.png"
OUTPUT = ROOT / "states_split" / "thinking_animation" / "03_thinking_size_matched.png"


def foreground_components(image):
    array = np.asarray(image.convert("RGB"))
    spread = array.max(axis=2) - array.min(axis=2)
    mask = (array.min(axis=2) < 210) & ((spread > 12) | (array.mean(axis=2) < 150))
    labels, count = ndimage.label(mask)
    components = []
    for label in range(1, count + 1):
        ys, xs = np.where(labels == label)
        if len(xs) > 100:
            components.append((len(xs), label, (xs.min(), ys.min(), xs.max() + 1, ys.max() + 1)))
    return labels, sorted(components, reverse=True)


def extract(image, labels, selected_labels, bbox, padding=7):
    x0, y0, x1, y1 = bbox
    x0 = max(0, x0 - padding)
    y0 = max(0, y0 - padding)
    x1 = min(image.width, x1 + padding)
    y1 = min(image.height, y1 + padding)
    mask = np.isin(labels, selected_labels)
    mask = ndimage.binary_fill_holes(mask)
    mask = ndimage.binary_dilation(mask, iterations=3)
    alpha = Image.fromarray((mask * 255).astype(np.uint8)).crop((x0, y0, x1, y1))
    alpha = alpha.filter(ImageFilter.GaussianBlur(1.2))
    crop = image.crop((x0, y0, x1, y1)).convert("RGBA")
    crop.putalpha(alpha)
    return crop


source = Image.open(SOURCE).convert("RGB")
reference = Image.open(REFERENCE).convert("RGB")
source_labels, source_components = foreground_components(source)
ref_labels, ref_components = foreground_components(reference)

_, character_label, character_bbox = source_components[0]
_, _, reference_bbox = ref_components[0]
target_height = reference_bbox[3] - reference_bbox[1]
source_height = character_bbox[3] - character_bbox[1]
scale = target_height / source_height

character = extract(source, source_labels, [character_label], character_bbox)
character = character.resize(
    (round(character.width * scale), round(character.height * scale)),
    Image.Resampling.LANCZOS,
)

canvas = Image.new("RGB", reference.size, "white")
char_x = (canvas.width - character.width) // 2
char_y = reference_bbox[1] - 7
canvas.paste(character, (char_x, char_y), character)
canvas.save(OUTPUT)

print(f"scale={scale:.4f}")
print(OUTPUT)
