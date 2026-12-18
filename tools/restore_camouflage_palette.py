from pathlib import Path
import shutil

import numpy as np
from PIL import Image
from skimage import color, morphology


ROOT = Path(__file__).resolve().parents[1] / "assets"
CURRENT = ROOT / "current_originals"
OLD = CURRENT / "before_deep_skin_tone"
BACKUP = ROOT / "before_camouflage_restore"

STATE_FILES = [
    "01_idle_base.png",
    "02_thinking.png",
    "03_busy_laptop.png",
    "04_success_hang_sign.png",
    "05_error_la_sign.png",
    "06_latte.png",
]
IDLE_DIR = ROOT / "states_split" / "idle_animation"
IDLE_OLD = IDLE_DIR / "before_deep_skin_tone"
IDLE_FILES = [
    "01_idle_arm_slightly_raised_downright.png",
    "02_idle_hand_overhead_palm_forward.png",
    "03_idle_arm_bent_45deg_overhead.png",
]


def camo_mask(rgb):
    h, w = rgb.shape[:2]
    hsv = color.rgb2hsv(rgb)
    lab = color.rgb2lab(rgb)
    yy, xx = np.mgrid[:h, :w]
    lower_center = (
        (yy >= int(h * 0.57))
        & (yy <= int(h * 0.75))
        & (xx >= int(w * 0.37))
        & (xx <= int(w * 0.68))
    )
    # Camouflage is muted olive/brown/charcoal. Skin is more saturated and
    # red, while shoes sit below this vertical band.
    muted = (
        (hsv[..., 1] >= 0.10)
        & (hsv[..., 1] <= 0.62)
        & (hsv[..., 2] >= 0.10)
        & (hsv[..., 2] <= 0.62)
        & (lab[..., 2] >= 4)
        & (lab[..., 2] <= 36)
    )
    mask = lower_center & muted
    mask = morphology.remove_small_objects(mask, max_size=80)
    return morphology.closing(mask, morphology.disk(1))


def channel_stats(lab, mask):
    values = lab[mask]
    return np.mean(values, axis=0), np.std(values, axis=0)


def restore(current_path, old_path):
    current = np.asarray(Image.open(current_path).convert("RGB"), dtype=np.float32) / 255.0
    old_image = Image.open(old_path).convert("RGB").resize(
        (current.shape[1], current.shape[0]), Image.Resampling.LANCZOS
    )
    old = np.asarray(old_image, dtype=np.float32) / 255.0
    current_lab = color.rgb2lab(current)
    old_lab = color.rgb2lab(old)
    mask = camo_mask(current)
    old_mask = camo_mask(old)
    source_mean, source_std = channel_stats(current_lab, mask)
    target_mean, target_std = channel_stats(old_lab, old_mask)
    mapped = (current_lab[mask] - source_mean) / np.maximum(source_std, 2.0)
    current_lab[mask] = mapped * target_std + target_mean
    result = np.clip(color.lab2rgb(current_lab), 0, 1)

    backup = BACKUP / current_path.relative_to(ROOT)
    backup.parent.mkdir(parents=True, exist_ok=True)
    if not backup.exists():
        shutil.copy2(current_path, backup)
    Image.fromarray((result * 255).astype(np.uint8)).save(current_path)

    overlay = (current * 255).astype(np.uint8).copy()
    overlay[mask] = (0.4 * overlay[mask] + 0.6 * np.array([0, 255, 255])).astype(np.uint8)
    mask_path = BACKUP / "masks" / current_path.relative_to(ROOT)
    mask_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(overlay).save(mask_path)


def main():
    for name in STATE_FILES:
        restore(CURRENT / name, OLD / name)
    for name in IDLE_FILES:
        restore(IDLE_DIR / name, IDLE_OLD / name)
    print("restored camouflage palette in", len(STATE_FILES) + len(IDLE_FILES), "images")


if __name__ == "__main__":
    main()
