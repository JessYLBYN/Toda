from pathlib import Path
import shutil

import numpy as np
from PIL import Image
from scipy import ndimage
from skimage import color


ROOT = Path(__file__).resolve().parents[1] / "assets/states_split/thinking_animation"
REFERENCE = ROOT / "02_hand_supporting_chin.png"
TARGET = ROOT / "03_thinking_size_matched.png"
BACKUP = ROOT / "03_thinking_size_matched_before_hair_match.png"


def hair_mask(rgb):
    height, width = rgb.shape[:2]
    hsv = color.rgb2hsv(rgb)
    yy, xx = np.mgrid[:height, :width]
    candidate = (
        (yy < int(height * 0.43))
        & (xx > int(width * 0.18))
        & (xx < int(width * 0.82))
        & (hsv[..., 1] < 0.28)
        & (hsv[..., 2] > 0.06)
        & (hsv[..., 2] < 0.42)
    )
    labels, count = ndimage.label(candidate)
    if count == 0:
        raise RuntimeError("No hair component found")
    sizes = ndimage.sum(candidate, labels, range(1, count + 1))
    label = int(np.argmax(sizes)) + 1
    mask = labels == label
    mask = ndimage.binary_fill_holes(mask)
    return ndimage.binary_dilation(mask, iterations=1)


def stats(lab, mask):
    pixels = lab[mask]
    return pixels.mean(axis=0), pixels.std(axis=0)


reference_rgb = np.asarray(Image.open(REFERENCE).convert("RGB"), dtype=np.float32) / 255.0
target_rgb = np.asarray(Image.open(TARGET).convert("RGB"), dtype=np.float32) / 255.0
reference_lab = color.rgb2lab(reference_rgb)
target_lab = color.rgb2lab(target_rgb)
reference_mask = hair_mask(reference_rgb)
target_mask = hair_mask(target_rgb)
reference_mean, reference_std = stats(reference_lab, reference_mask)
target_mean, target_std = stats(target_lab, target_mask)

matched = target_lab.copy()
normalized = (target_lab[target_mask] - target_mean) / np.maximum(target_std, 1.5)
matched[target_mask] = normalized * reference_std + reference_mean
matched_rgb = np.clip(color.lab2rgb(matched), 0, 1)

if not BACKUP.exists():
    shutil.copy2(TARGET, BACKUP)
Image.fromarray((matched_rgb * 255).astype(np.uint8)).save(TARGET)
print(TARGET)
