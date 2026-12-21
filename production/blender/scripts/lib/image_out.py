"""Banding-free 8-bit PNG output.

Skies and aerial haze are very gentle gradients: quantised straight to 8 bits
they break into one-level steps whose wavy contours read as painted streaks.
Blender's own dither setting is not applied on the compositor output path in
this version, so renders are written as 16-bit PNG and converted here with
triangular (TPDF) dither of +-1 level: steps vanish, no visible grain.
"""
from __future__ import annotations

from pathlib import Path

import numpy as np


def use_16bit_png(scene) -> None:
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_depth = "16"
    scene.render.image_settings.color_mode = "RGB"


def dither_to_8bit(path: str | Path, seed: int = 7) -> None:
    # Pillow silently reduces 16-bit RGB PNG to 8 bits, so read it with
    # Blender itself; "Non-Color" keeps the encoded (display) values as is.
    import bpy
    from PIL import Image

    path = Path(path)
    img = bpy.data.images.load(str(path), check_existing=False)
    img.colorspace_settings.name = "Non-Color"
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    x = px.reshape(h, w, 4)[::-1, :, :3].astype(np.float64) * 255.0   # bottom-up -> top-down
    rng = np.random.default_rng(seed)
    tpdf = rng.random(x.shape) - rng.random(x.shape)        # triangular, -1..1
    out = np.clip(np.round(x + tpdf), 0, 255).astype(np.uint8)
    Image.fromarray(out, "RGB").save(path, optimize=True)
