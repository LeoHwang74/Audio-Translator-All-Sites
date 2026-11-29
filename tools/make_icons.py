"""Generate the extension icon set (blue background, yellow AUTR) from a master image.

Usage:
    python tools/make_icons.py <master.png> [out_dir]

The master image must contain yellow letters on a blue background. The letters are
extracted with a colour-difference mask, re-centred on a clean blue gradient and
downscaled to the four sizes declared in manifest.json.
"""

import sys
from pathlib import Path

from PIL import Image

BLUE_TOP = (30, 79, 216)      # #1E4FD8
BLUE_BOTTOM = (42, 107, 242)  # #2A6BF2
YELLOW = (255, 212, 0)        # #FFD400

SIZES = {
    128: (0.80, 0.48),
    48: (0.82, 0.50),
    32: (0.86, 0.54),
    16: (0.94, 0.62),
}


def yellow_alpha(img: Image.Image) -> Image.Image:
    """Per-pixel alpha for 'yellowish' pixels (yellow ~255, blue ~0)."""
    r, g, b = img.split()
    rp, gp, bp = r.load(), g.load(), b.load()
    w, h = img.size
    mask = Image.new("L", (w, h), 0)
    mp = mask.load()
    for y in range(h):
        for x in range(w):
            v = min(rp[x, y], gp[x, y]) - bp[x, y]
            mp[x, y] = 255 if v >= 200 else (max(0, v) * 255 // 200)
    return mask


def gradient(size: int) -> Image.Image:
    img = Image.new("RGB", (size, size))
    px = img.load()
    for y in range(size):
        t = y / max(1, size - 1)
        color = tuple(round(BLUE_TOP[i] * (1 - t) + BLUE_BOTTOM[i] * t) for i in range(3))
        for x in range(size):
            px[x, y] = color
    return img


def main() -> None:
    master_path = Path(sys.argv[1])
    out_dir = Path(sys.argv[2]) if len(sys.argv) > 2 else Path("icons")
    out_dir.mkdir(parents=True, exist_ok=True)

    master = Image.open(master_path).convert("RGB")
    mask = yellow_alpha(master)
    box = mask.getbbox()
    if not box:
        raise SystemExit("no yellow letters found in master image")
    letters = master.crop(box)
    letters_mask = mask.crop(box)
    bw, bh = letters.size

    # Letter-only artwork, pasted once per size so every icon is downscaled from
    # high-resolution source (no cumulative blur).
    for size, (width_f, height_f) in SIZES.items():
        scale = min(size * width_f / bw, size * height_f / bh)
        tw, th = max(1, round(bw * scale)), max(1, round(bh * scale))
        letter_img = letters.resize((tw, th), Image.LANCZOS)
        letter_alpha = letters_mask.resize((tw, th), Image.LANCZOS)

        canvas = gradient(size).convert("RGBA")
        solid = Image.new("RGBA", (tw, th), YELLOW + (255,))
        solid.putalpha(letter_alpha)
        # Keep a hint of the original letter shading? No: flat yellow is crisper at 16px.
        canvas.alpha_composite(solid, ((size - tw) // 2, (size - th) // 2))

        out = out_dir / f"icon{size}.png"
        canvas.convert("RGB").save(out, "PNG", optimize=True)
        print(f"{out}  {size}x{size}  letters {tw}x{th}")


if __name__ == "__main__":
    main()
