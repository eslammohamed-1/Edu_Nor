#!/usr/bin/env python3
"""Generate EduNor PWA icons, apple-touch-icon, and favicon.ico from photo/logo.jpeg."""

from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw

REPO_ROOT = Path(__file__).resolve().parent.parent
SOURCE_LOGO = REPO_ROOT / "photo" / "logo.jpeg"
OUT_DIR = REPO_ROOT / "app" / "public"

BLUE = (36, 87, 197, 255)  # #2457C5
YELLOW = (245, 170, 0, 255)  # #F5AA00
# الحبر الأصلي في photo/logo.jpeg قبل تحويله لألوان الهوية الحالية
SOURCE_NAVY_RED = 24
SOURCE_GOLD_BLUE = 30
WHITE_RGB = (255, 255, 255)
WHITE_RGBA = (255, 255, 255, 255)
TRANSPARENT = (0, 0, 0, 0)


def extract_emblem(logo: Image.Image) -> Image.Image:
    """Crop the top EN emblem (star, rays, monogram, open book), excluding text below."""
    w, h = logo.size
    top_region = logo.crop((0, 0, w, int(h * 0.615)))
    gray = top_region.convert("L")
    mask = gray.point(lambda p: 255 if p < 245 else 0)
    bbox = mask.getbbox()
    if bbox is None:
        raise ValueError(f"Could not detect emblem bounds in {SOURCE_LOGO}")

    margin = 4
    left = max(0, bbox[0] - margin)
    top = max(0, bbox[1] - margin)
    right = min(top_region.width, bbox[2] + margin)
    bottom = min(top_region.height, bbox[3] + margin)
    return top_region.crop((left, top, right, bottom)).convert("RGBA")


def recolor(emblem: Image.Image) -> Image.Image:
    """Repaint the navy/gold emblem in the current brand blue and yellow, keeping soft edges."""
    out = Image.new("RGBA", emblem.size, WHITE_RGBA)
    src, dst = emblem.load(), out.load()
    for y in range(emblem.height):
        for x in range(emblem.width):
            r, _, b, _ = src[x, y]
            if r > b:
                ink, coverage = YELLOW, (255 - b) / (255 - SOURCE_GOLD_BLUE)
            else:
                ink, coverage = BLUE, (255 - r) / (255 - SOURCE_NAVY_RED)
            # أقل من 6% تشويش ضغط JPEG على خلفية بيضاء
            coverage = 0.0 if coverage < 0.06 else min(1.0, coverage)
            dst[x, y] = tuple(round(255 + (ink[i] - 255) * coverage) for i in range(3)) + (255,)
    return out


def compose_square(
    emblem: Image.Image,
    size: int,
    scale: float = 0.74,
    rounded_alpha: bool = False,
) -> Image.Image:
    """Place the emblem centered inside a square canvas and downsample with Lanczos."""
    high = max(size * 4, 1024)
    if rounded_alpha:
        canvas = Image.new("RGBA", (high, high), TRANSPARENT)
        draw = ImageDraw.Draw(canvas)
        radius = int(high * 0.20)
        border_w = max(4, high // 48)
        inset = border_w // 2
        draw.rounded_rectangle(
            (inset, inset, high - 1 - inset, high - 1 - inset),
            radius=radius,
            fill=WHITE_RGBA,
            outline=BLUE,
            width=border_w,
        )
    else:
        canvas = Image.new("RGB", (high, high), WHITE_RGB)

    target_box = int(high * scale)
    ew, eh = emblem.size
    ratio = min(target_box / ew, target_box / eh)
    nw = max(1, round(ew * ratio))
    nh = max(1, round(eh * ratio))
    resized = emblem.resize((nw, nh), Image.Resampling.LANCZOS)

    offset_x = (high - nw) // 2
    offset_y = (high - nh) // 2
    if rounded_alpha:
        canvas.paste(resized, (offset_x, offset_y), resized)
    else:
        canvas.paste(resized.convert("RGB"), (offset_x, offset_y))

    return canvas.resize((size, size), Image.Resampling.LANCZOS)


def main() -> None:
    if not SOURCE_LOGO.exists():
        raise FileNotFoundError(f"Source logo not found: {SOURCE_LOGO}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    with Image.open(SOURCE_LOGO) as raw:
        emblem = recolor(extract_emblem(raw.convert("RGB")))

    icon_512 = compose_square(emblem, 512, scale=0.72, rounded_alpha=False)
    icon_512.save(OUT_DIR / "icon-512.png", format="PNG", optimize=True)

    icon_192 = compose_square(emblem, 192, scale=0.72, rounded_alpha=False)
    icon_192.save(OUT_DIR / "icon-192.png", format="PNG", optimize=True)

    apple_touch = compose_square(emblem, 180, scale=0.74, rounded_alpha=False)
    apple_touch.save(OUT_DIR / "apple-touch-icon.png", format="PNG", optimize=True)

    favicon_src = compose_square(emblem, 256, scale=0.80, rounded_alpha=True)
    favicon_src.save(
        OUT_DIR / "favicon.ico",
        format="ICO",
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64)],
    )

    print("Generated PWA icons in", OUT_DIR)


if __name__ == "__main__":
    main()
