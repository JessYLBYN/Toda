from collections import Counter
from pathlib import Path

from PIL import Image


ROOT = Path(__file__).resolve().parents[3]
DIR = ROOT / "assets/states_split/busy_animation"
REFERENCE = ROOT / "assets/current_originals/01_idle_base.png"
FILES = [
    DIR / "01_laptop_tucked_under_right_arm.png",
    DIR / "02_laptop_horizontal_at_chest.png",
    DIR / "03_laptop_partially_open_three_quarter.png",
    DIR / "04_laptop_base_skin_matched.png",
    DIR / "04_typing_hand_right_sound_high.png",
]


def dominant_skin(image: Image.Image) -> tuple[int, int, int]:
    width, height = image.size
    face = image.crop(
        (int(width * 0.28), int(height * 0.08), int(width * 0.72), int(height * 0.47))
    )
    colors = Counter(
        (red, green, blue)
        for red, green, blue in face.getdata()
        if red > 145
        and 65 < green < 150
        and blue < 55
        and red > green * 1.45
    )
    common = colors.most_common(8)
    total = sum(count for _, count in common)
    return tuple(
        round(sum(color[channel] * count for color, count in common) / total)
        for channel in range(3)
    )


target = dominant_skin(Image.open(REFERENCE).convert("RGB"))

for path in FILES:
    image = Image.open(path).convert("RGB")
    source = dominant_skin(image)
    delta = tuple(target[i] - source[i] for i in range(3))
    corrected = []
    for red, green, blue in image.getdata():
        is_skin = (
            red > 145
            and 58 < green < 155
            and blue < 62
            and red > green * 1.38
            and (red - blue) > 105
        )
        if is_skin:
            red = max(0, min(255, red + delta[0]))
            green = max(0, min(255, green + delta[1]))
            blue = max(0, min(255, blue + delta[2]))
        corrected.append((red, green, blue))
    image.putdata(corrected)
    image.save(path, quality=95)
