from pathlib import Path
import shutil

import numpy as np
from PIL import Image
from skimage import color, measure, morphology


ROOT = Path(__file__).resolve().parents[1] / "assets"
MASTER = ROOT / "current_originals" / "01_idle_base.png"
FILES = [
    ROOT / "current_originals" / "02_thinking.png",
    ROOT / "current_originals" / "03_busy_laptop.png",
    ROOT / "current_originals" / "04_success_hang_sign.png",
    ROOT / "current_originals" / "05_error_la_sign.png",
    ROOT / "current_originals" / "06_latte.png",
    ROOT / "current_originals" / "07_swimming.png",
    ROOT / "current_originals" / "08_sleeping.png",
    ROOT / "states_split" / "idle_animation" / "01_idle_arm_slightly_raised_downright.png",
    ROOT / "states_split" / "idle_animation" / "02_idle_hand_overhead_palm_forward.png",
    ROOT / "states_split" / "idle_animation" / "03_idle_arm_bent_45deg_overhead.png",
]
BACKUP = ROOT / "before_idle_skin_normalization"


def skin_mask(rgb):
    hsv = color.rgb2hsv(rgb)
    lab = color.rgb2lab(rgb)
    candidate = (
        (hsv[..., 0] >= 0.045)
        & (hsv[..., 0] <= 0.125)
        & (hsv[..., 1] >= 0.38)
        & (hsv[..., 1] <= 0.92)
        & (hsv[..., 2] >= 0.36)
        & (hsv[..., 2] <= 0.96)
        & (lab[..., 1] >= 12)
        & (lab[..., 2] >= 28)
    )
    candidate = morphology.remove_small_objects(candidate, max(80, rgb.shape[0] * rgb.shape[1] // 25000))
    labels = measure.label(candidate, connectivity=2)
    keep = np.zeros(candidate.shape, dtype=bool)
    min_area = max(180, rgb.shape[0] * rgb.shape[1] // 9000)
    for region in measure.regionprops(labels):
        minr, minc, maxr, maxc = region.bbox
        center_r = (minr + maxr) / 2 / rgb.shape[0]
        center_c = (minc + maxc) / 2 / rgb.shape[1]
        # Skin components are sizeable and occur around the character, while
        # small camouflage/tattoo flecks are rejected by area and compactness.
        if region.area >= min_area and 0.05 <= center_r <= 0.92 and 0.04 <= center_c <= 0.96:
            keep[labels == region.label] = True
    return morphology.binary_closing(keep, morphology.disk(1))


def robust_stats(lab, mask):
    pixels = lab[mask]
    lo = np.percentile(pixels, 4, axis=0)
    hi = np.percentile(pixels, 96, axis=0)
    selected = pixels[np.all((pixels >= lo) & (pixels <= hi), axis=1)]
    return np.mean(selected, axis=0), np.std(selected, axis=0)


def main():
    master_rgb = np.asarray(Image.open(MASTER).convert("RGB"), dtype=np.float32) / 255.0
    master_lab = color.rgb2lab(master_rgb)
    master_mask = skin_mask(master_rgb)
    target_mean, target_std = robust_stats(master_lab, master_mask)

    BACKUP.mkdir(exist_ok=True)
    for path in FILES:
        image = Image.open(path).convert("RGB")
        rgb = np.asarray(image, dtype=np.float32) / 255.0
        lab = color.rgb2lab(rgb)
        mask = skin_mask(rgb)
        source_mean, source_std = robust_stats(lab, mask)

        corrected = lab.copy()
        normalized = (lab[mask] - source_mean) / np.maximum(source_std, 2.0)
        corrected[mask] = normalized * target_std + target_mean
        corrected_rgb = np.clip(color.lab2rgb(corrected), 0, 1)

        backup = BACKUP / path.relative_to(ROOT)
        backup.parent.mkdir(parents=True, exist_ok=True)
        if not backup.exists():
            shutil.copy2(path, backup)
        Image.fromarray((corrected_rgb * 255).astype(np.uint8)).save(path)

        mask_path = BACKUP / "masks" / path.relative_to(ROOT)
        mask_path.parent.mkdir(parents=True, exist_ok=True)
        overlay = (rgb * 255).astype(np.uint8).copy()
        overlay[mask] = (0.45 * overlay[mask] + 0.55 * np.array([255, 0, 255])).astype(np.uint8)
        Image.fromarray(overlay).save(mask_path)

    print("normalized", len(FILES), "images")


if __name__ == "__main__":
    main()
