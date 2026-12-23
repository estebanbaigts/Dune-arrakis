"""Export the light of Arrakis for the browser, measured in Blender.

    python production/blender/scripts/export_light.py [--out DIR]

The site must show the colours of the Cycles renders, so it reads the light
instead of imitating it. Written to public/assets/light/:

  arrakis_light.json   one entry per sun elevation (a "day" of key moments):
                       sun irradiance and colour, sky irradiance, haze colour,
                       visibility, exposure - the same numbers as apply_light()
  sky_<n>.bin          the clear sky of each moment, seen from the ground:
                       half floats RGBA, 192 x 96, centred on the sun (see
                       resample_sky). No sun disc, no dust: the shader adds both.
  agx_lut.bin          Blender's view transform (AgX, Medium High Contrast) as a
                       cube: half floats RGBA, 40^3, log2 input. Same curve in
                       the browser and in Blender, by construction.
  sky_view.png         share of the sky each point of the erg sees (0..1):
                       hollows and slip faces receive less ambient light.
  erg_height.bin/.json the relief at 8 m per texel, for the sun's shadows, the
                       camera and the flying sand
  ground_*.bin, ground.json  the relief one can walk on: the erg at 2 or 4 m, the country around it at 16 or 32 m

and to public/assets/textures/erg/: erg_masks.webp, erg_relief.webp (the masks
of generate_dunes.py, light enough for a phone).
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import render_previews as rp  # noqa: E402

ROOT = HERE.parent
SKY_W, SKY_H = 192, 96
LUT_N, LUT_MIN, LUT_MAX = 40, -12.5, 5.0        # log2 of scene-linear, exposure included

# A day on Arrakis: elevation (deg) -> aerosol, tint, haze chroma, visibility, exposure.
# 3.5 deg is the "backlight" preset and 14 deg the "arrakis" preset of the renders.
MOMENTS = [
    dict(el=1.2, aerosol=5.0, tint=(1.0, 0.80, 0.60), haze=(0.95, 0.66, 0.40), vis=24000.0, exposure=0.95),
    dict(el=3.5, aerosol=5.0, tint=(1.0, 0.82, 0.62), haze=(0.95, 0.70, 0.45), vis=26000.0, exposure=0.60),
    dict(el=7.0, aerosol=5.4, tint=(1.0, 0.81, 0.60), haze=(0.90, 0.65, 0.41), vis=21000.0, exposure=0.22),
    dict(el=14.0, aerosol=6.0, tint=(1.0, 0.80, 0.58), haze=(0.84, 0.58, 0.36), vis=14000.0, exposure=-0.20),
]


# the relief was measured on two real deserts (fetch_real_dunes.py): these lines go wherever it goes
CREDITS = [
    "Near dunes: U.S. Geological Survey, 3D Elevation Program (public domain).",
    "Far dunes: produced using Copernicus WorldDEM-30 \u00a9 DLR e.V. 2010-2014 and \u00a9 Airbus Defence and Space GmbH 2014-2018 "
    "provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus "
    "programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.",
]


def half_bytes(a):
    return np.asarray(a, np.float16).astype("<f2").tobytes()


def read_exr(path):
    img = bpy.data.images.load(str(path), check_existing=False)
    img.colorspace_settings.name = "Linear Rec.709"
    w, h = img.size
    px = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    return px.reshape(h, w, 4)                    # bottom-up


def bake_sky(scene, tmp):
    """Clear sky above the horizon, as a function of angle from the sun and elevation."""
    r = scene.render
    cam = bpy.data.objects.get("_pano") or bpy.data.objects.new("_pano", bpy.data.cameras.new("_pano"))
    if cam.name not in scene.collection.objects:
        scene.collection.objects.link(cam)
    cam.data.type = "PANO"
    cam.data.panorama_type = "EQUIRECTANGULAR"
    cam.rotation_euler = (math.pi / 2, 0, 0)       # centre of the picture looks north (+Y)
    cam.location = (0, 0, 60000.0)
    hidden = [o for o in scene.objects if o.type == "MESH" and not o.hide_render]
    for o in hidden:
        o.hide_render = True
    saved = (scene.camera, r.resolution_x, r.resolution_y, r.resolution_percentage, scene.cycles.samples, r.film_transparent,
             r.use_compositing, scene.cycles.use_denoising)
    scene.camera = cam
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1440, 720, 100
    scene.cycles.samples, scene.cycles.use_denoising = 16, False
    r.film_transparent, r.use_compositing = False, False
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.color_depth = "32"
    r.filepath = str(tmp)
    disc = scene.world.node_tree.nodes["Sky"].sun_disc
    scene.world.node_tree.nodes["Sky"].sun_disc = False
    bpy.ops.render.render(write_still=True)
    scene.world.node_tree.nodes["Sky"].sun_disc = disc
    (scene.camera, r.resolution_x, r.resolution_y, r.resolution_percentage, scene.cycles.samples, r.film_transparent,
     r.use_compositing, scene.cycles.use_denoising) = saved
    r.image_settings.file_format = "PNG"
    for o in hidden:
        o.hide_render = False
    return read_exr(tmp)


def resample_sky(pano, sun_az, sun_el):
    """Table of the sky centred on the sun, so that two moments can be blended
    without showing two suns: columns, azimuth from the sun = 180 u^2; rows,
    below the sun (v < 1/2) el = sun (1 - (1 - 2v)^2), above it
    el = sun + (90 - sun) (2v - 1)^2. Texels crowd around the sun."""
    from scipy.ndimage import map_coordinates

    h, w, _ = pano.shape
    out = np.zeros((SKY_H, SKY_W, 4), np.float32)
    v = np.linspace(0, 1, SKY_H)
    el = np.where(v < 0.5, sun_el * (1 - (1 - 2 * v) ** 2), sun_el + (90 - sun_el) * (2 * v - 1) ** 2)
    el = np.maximum(el, 0.13)                      # stay clear of the picture's horizon row
    da = 180.0 * np.linspace(0, 1, SKY_W) ** 2
    for side in (1, -1):
        az = sun_az + side * da
        x = ((az / 360.0 + 0.5) % 1.0) * w - 0.5
        y = (el / 180.0 + 0.5) * h - 0.5
        yy, xx = np.meshgrid(y, x, indexing="ij")
        for c in range(3):
            out[..., c] += 0.5 * map_coordinates(pano[..., c], [yy, xx], order=1, mode="grid-wrap")
    out[..., 3] = 1.0
    return out


def bake_lut(scene, tmp):
    """Run a cube of scene-linear colours through the scene's view transform."""
    n = LUT_N
    g = 2.0 ** np.linspace(LUT_MIN, LUT_MAX, n)
    b, gr, rd = np.meshgrid(g, g, g, indexing="ij")
    px = np.stack([rd, gr, b, np.ones_like(rd)], -1).reshape(n, n * n, 4).astype(np.float32)
    img = bpy.data.images.new("_lut", n * n, n, float_buffer=True, alpha=False)
    img.colorspace_settings.name = "Linear Rec.709"
    img.pixels.foreach_set(px.ravel())
    img.update()
    fmt = scene.render.image_settings
    saved = (scene.view_settings.exposure, scene.view_settings.gamma, fmt.file_format, fmt.color_depth, fmt.color_mode)
    scene.view_settings.exposure, scene.view_settings.gamma = 0.0, 1.0
    fmt.file_format, fmt.color_depth, fmt.color_mode = "PNG", "16", "RGB"
    img.save_render(str(tmp), scene=scene)
    (scene.view_settings.exposure, scene.view_settings.gamma, fmt.file_format, fmt.color_depth, fmt.color_mode) = saved
    bpy.data.images.remove(img)
    out = bpy.data.images.load(str(tmp), check_existing=False)
    out.colorspace_settings.name = "Non-Color"
    q = np.empty(n * n * n * 4, np.float32)
    out.pixels.foreach_get(q)
    bpy.data.images.remove(out)
    return q.reshape(n, n, n, 4)                    # [b][g][r]


def sky_view(height, step, directions=20, reach=1400.0):
    """Cosine-weighted share of the sky seen from each point (horizon scan)."""
    from numba import njit, prange

    @njit(parallel=True, fastmath=True, cache=False)
    def scan(h, step, directions, reach):
        n = h.shape[0]
        out = np.zeros((n, n), np.float32)
        for i in prange(n):
            for j in range(n):
                acc = 0.0
                for k in range(directions):
                    a = 2 * math.pi * (k + 0.5) / directions
                    dx, dy = math.cos(a), math.sin(a)
                    best = 0.0
                    d = step
                    while d < reach:
                        x, y = j + dx * d / step, i + dy * d / step
                        x0, y0 = int(x), int(y)
                        if x < 0 or y < 0 or x0 >= n - 1 or y0 >= n - 1:
                            break
                        tx, ty = x - x0, y - y0
                        z = (h[y0, x0] * (1 - tx) + h[y0, x0 + 1] * tx) * (1 - ty) + (h[y0 + 1, x0] * (1 - tx) + h[y0 + 1, x0 + 1] * tx) * ty
                        t = (z - h[i, j]) / d
                        if t > best:
                            best = t
                        d *= 1.22
                    acc += 1.0 - best * best / (1.0 + best * best)      # cos^2 of the horizon angle
                out[i, j] = acc / directions
        return out
    return scan(height.astype(np.float32), step, directions, reach)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(ROOT.parent.parent / "public" / "assets" / "light"))
    ap.add_argument("--only", default="", help="comma list: sky,lut,height,view,maps,ground")
    args = ap.parse_args()
    only = set(filter(None, args.only.split(",")))
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    tmp = ROOT / "cache" / "_light"
    tmp.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.open_mainfile(filepath=str(rp.BLEND))
    scene = bpy.context.scene
    cam = bpy.data.objects["CAM_Arrival"]
    if not only or "sky" in only:
        az = 40.0
        moments = []
        for k, m in enumerate(MOMENTS):
            rp.PRESETS["_moment"] = dict(az=az, el=m["el"], sun=1.0, flat=0.0, tint=m["tint"], aerosol=m["aerosol"],
                                         haze=m["haze"], vis=m["vis"], exposure=m["exposure"])
            _, strength = rp.apply_light("_moment", cam)
            nt = scene.world.node_tree
            nt.nodes["Dust Amount"].outputs[0].default_value = 0.0
            pano = bake_sky(scene, tmp / f"sky_{k}.exr")
            sky = resample_sky(pano, az, m["el"])
            (out / f"sky_{k}.bin").write_bytes(half_bytes(sky))
            el = math.radians(m["el"])
            e_sky = rp.sun_strength_for.sky_irradiance
            lum = 0.2126 * m["haze"][0] + 0.7152 * m["haze"][1] + 0.0722 * m["haze"][2]
            lamp = bpy.data.objects["SUN_Arrakis"].data
            moments.append(dict(
                sun_elevation_deg=m["el"], sky=f"sky_{k}.bin",
                sun_irradiance=round(strength, 4), sun_color=[round(float(c), 4) for c in lamp.color],
                sky_irradiance=round(e_sky, 4), ground_irradiance=round(strength * math.sin(el) + e_sky, 4),
                haze_chroma=[round(0.65 * c / lum + 0.35, 4) for c in m["haze"]],
                visibility_m=m["vis"], exposure_stops=round(rp.BASE_EXPOSURE + m["exposure"], 4)))
            print("MOMENT", moments[-1], "zenith", sky[-1, 90, :3].round(2), "at the sun", sky[SKY_H // 2, 0, :3].round(1), flush=True)
        (out / "arrakis_light.json").write_text(json.dumps(dict(
            generator="production/blender/scripts/export_light.py", sky_size=[SKY_W, SKY_H], dust_height_m=900.0,
            sun_angular_diameter_deg=0.62, haze_glow=dict(albedo=0.56, base=0.8, forward=0.9, power=4),
            lut=dict(file="agx_lut.bin", size=LUT_N, log2_min=LUT_MIN, log2_max=LUT_MAX), moments=moments), indent=1))
    if not only or "lut" in only:
        lut = bake_lut(scene, tmp / "lut.png")
        (out / "agx_lut.bin").write_bytes(half_bytes(lut))
        mid = int(round((math.log2(0.18) - LUT_MIN) / (LUT_MAX - LUT_MIN) * (LUT_N - 1)))
        print("LUT range", lut[..., :3].min(), lut[..., :3].max(), "near middle grey", lut[mid, mid, mid, :3].round(3), flush=True)
    if not only or "height" in only:
        import zlib
        h = np.load(ROOT / "cache" / "erg_hero_height.npy")
        n = 1024
        hc = h.reshape(n, 4, n, 4).mean(axis=(1, 3))
        lo, hi = float(hc.min()), float(hc.max())
        q = np.round((hc - lo) / (hi - lo) * 65535).astype(np.int64)
        # each row is stored as differences (mod 2^16), low bytes then high
        # bytes: neighbouring heights are close, so it deflates to a third
        d = np.diff(q, axis=1, prepend=0) & 0xFFFF
        d[:, 0] = np.diff(q[:, 0], prepend=0) & 0xFFFF
        raw = (d & 0xFF).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes()
        z = zlib.compress(raw, 9)
        (out / "erg_height.bin").write_bytes(z)
        (out / "erg_height.json").write_text(json.dumps(dict(
            file="erg_height.bin", resolution=n, extent_m=8192.0, min_m=lo, max_m=hi, planet_radius_m=6.0e6,
            encoding="zlib; uint16 row deltas, low plane then high plane; row 0 = south, column 0 = west")))
        print("HEIGHT %.2f MB -> %.2f MB" % (len(raw) / 1e6, len(z) / 1e6), flush=True)
    if not only or "ground" in only:
        # what the visitor walks on and flies over, each in one piece: the erg with a point every 2 metres for a computer and every 4 for
        # a phone, and the thirty kilometres around it
        import zlib
        near, around = np.load(ROOT / "cache" / "erg_hero_height.npy"), np.load(ROOT / "cache" / "erg_far_height.npy")
        sheets = {}
        for name, h, k, extent, step in (("fine", near, 1, 8192.0, 0.0), ("light", near, 2, 8192.0, 0.0), ("far", around, 1, 32768.0, 0.03), ("far_light", around, 2, 32768.0, 0.05)):
            n = h.shape[0] // k
            a = h.reshape(n, k, n, k).mean(axis=(1, 3))
            lo, hi = float(a.min()), float(a.max())
            step = max(step, (hi - lo) / 65535)
            q = np.round((a - lo) / step).astype(np.int64)
            # how far each point is from the plane through its neighbours: the dunes are smooth, next to nothing is left
            d = q.copy()
            d[1:, 1:] = q[1:, 1:] - q[1:, :-1] - q[:-1, 1:] + q[:-1, :-1]
            d[0, 1:], d[1:, 0] = np.diff(q[0]), np.diff(q[:, 0])
            d = ((d + 32768) & 0xFFFF) - 32768
            d = ((d << 1) ^ (d >> 63)) & 0xFFFF
            raw = (d & 0xFF).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes()
            z = zlib.compress(raw, 7)
            (out / f"ground_{name}.bin").write_bytes(z)
            sheets[name] = dict(file=f"ground_{name}.bin", resolution=n, extent_m=extent, min_m=lo, step_m=step)
            print("GROUND %s: %d points a side, %.2f MB -> %.2f MB" % (name, n, len(raw) / 1e6, len(z) / 1e6), flush=True)
        (out / "ground.json").write_text(json.dumps(dict(
            planet_radius_m=6.0e6, sheets=sheets, credits=CREDITS,
            encoding="zlib; uint16, distance to the plane through the three neighbours before it, zigzag, low bytes then high bytes; row 0 = south, column 0 = west")))
    if not only or "maps" in only:
        from PIL import Image
        tex = out.parent / "textures" / "erg"
        tex.mkdir(parents=True, exist_ok=True)
        for name in ("masks", "relief"):
            im = Image.open(ROOT / "textures" / "terrain" / f"erg_hero_{name}.png").convert("RGB")
            if im.size[0] > 2048:
                im = im.resize((2048, 2048), Image.LANCZOS)
            im.save(tex / f"erg_{name}.webp", quality=90, method=6)
    if not only or "view" in only:
        from PIL import Image
        h = np.load(ROOT / "cache" / "erg_hero_height.npy")
        n = 1024
        hc = h.reshape(n, 4, n, 4).mean(axis=(1, 3))
        v = sky_view(hc, 8.0)
        print("sky view min %.2f mean %.2f" % (v.min(), v.mean()), flush=True)
        Image.fromarray(np.clip(np.round(v[::-1] * 255), 0, 255).astype(np.uint8), "L").save(out / "sky_view.png", optimize=True)
    print("WROTE", sorted(p.name for p in out.iterdir()))


if __name__ == "__main__":
    main()
