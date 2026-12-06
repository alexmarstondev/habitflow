"""Split the brand PNG into a base layer and a recolourable accent layer.

The mark is a black fox head with a single RED swoosh. To make the red follow
each theme's --accent we render two stacked layers:

  zentra-logo-base.png    original with the red pixels removed (alpha ramp)
  zentra-logo-accent.png  ONLY the red pixels (alpha = redness), painted with
                          background: var(--accent) through a CSS mask

Run:  python frontend/scripts/split_brand.py
"""
from __future__ import annotations

import pathlib
from PIL import Image

SRC = pathlib.Path(__file__).resolve().parents[1] / "src" / "assets" / "brand" / "zentra-logo.png"
DST_DIR = SRC.parent


def redness(r: int, g: int, b: int) -> float:
    """How 'red' a pixel is: 0 for neutral/black/white, 1 for pure red."""
    if r < 60:
        return 0.0
    return max(0.0, (r - max(g, b)) / 195.0)


def main() -> None:
    src = Image.open(SRC).convert("RGBA")
    base = Image.new("RGBA", src.size, (0, 0, 0, 0))
    accent = Image.new("RGBA", src.size, (0, 0, 0, 0))
    s, b, a = src.load(), base.load(), accent.load()

    for y in range(src.size[1]):
        for x in range(src.size[0]):
            r, g, bl, al = s[x, y]
            k = min(1.0, redness(r, g, bl))
            if k <= 0.0:
                b[x, y] = (r, g, bl, al)
            else:
                # AA ramp: the accent fills the pixel, the base fades out so the
                # black outline blends over the themed colour instead of haloing.
                a[x, y] = (r, g, bl, int(al * k))
                b[x, y] = (r, g, bl, int(al * (1.0 - k)))

    base.save(DST_DIR / "zentra-logo-base.png")
    accent.save(DST_DIR / "zentra-logo-accent.png")
    print(f"base + accent written to {DST_DIR}")


if __name__ == "__main__":
    main()
