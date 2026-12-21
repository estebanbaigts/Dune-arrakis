"""Write the environment layout the web reads: cameras, light presets, sky colours.

    python production/blender/scripts/export_layout.py

public/assets/environments/erg_layout.json holds, in three.js (glTF Y-up) axes:
  - every lookdev camera (position, target, vertical fov) from the .blend
  - every light preset (sun direction, colour, haze, exposure)
  - sky zenith / horizon colours sampled from the Cycles lookdev renders, so
    the browser backdrop matches the reference renders (look matching)
  - terrain texture metadata (height range, masks, relief)
"""
from __future__ import annotations

import json
import math
import shutil
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import arrakis_layout as L  # noqa: E402
import render_previews as rp  # noqa: E402

ROOT = HERE.parent
REPO = ROOT.parent.parent
OUT = REPO / "public" / "assets" / "environments"
TEX_OUT = REPO / "public" / "assets" / "textures" / "erg"
LOOKDEV = ROOT / "renders" / "lookdev"


def to_three(v):
    return [round(v[0], 3), round(v[2], 3), round(-v[1], 3)]


def sun_dir(az, el):
    az, el = math.radians(az), math.radians(el)
    return (math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el))


def sample_sky(png, cam, scene):
    """Zenith-ish and horizon colours (display sRGB, 0..1) from a lookdev render."""
    if not png.exists():
        return None
    from PIL import Image
    from bpy_extras.object_utils import world_to_camera_view

    img = np.asarray(Image.open(png).convert("RGB"), dtype=np.float32) / 255.0
    h = img.shape[0]
    fwd = cam.matrix_world.to_3x3() @ Vector((0, 0, -1))
    flat = Vector((fwd.x, fwd.y, 0)).normalized()
    far = cam.location + flat * 30000.0
    far.z = cam.location.z
    v = world_to_camera_view(scene, cam, far)
    horizon_row = int((1 - v.y) * h)
    top = img[: max(int(h * 0.04), 2)].reshape(-1, 3).mean(0)
    hz = img[max(horizon_row - int(h * 0.05), 0): max(horizon_row - int(h * 0.02), 1)].reshape(-1, 3).mean(0)
    # elevation of the rays the two samples were taken along, so the web sky
    # can place the colours at the right height instead of stretching them
    frame = cam.data.view_frame(scene=scene)       # tr, br, bl, tl (camera space)
    rot = cam.matrix_world.to_3x3()
    top_dir = rot @ ((frame[0] + frame[3]) * 0.5)
    hz_row = (max(horizon_row - int(h * 0.035), 0)) / h
    hz_dir = rot @ (frame[3].lerp(frame[2], hz_row).lerp(frame[0].lerp(frame[1], hz_row), 0.5))
    elev = lambda d: round(math.degrees(math.asin(d.normalized().z)), 2)
    return dict(zenith=[round(float(c), 4) for c in top], horizon=[round(float(c), 4) for c in hz],
                horizon_row_fraction=round(horizon_row / h, 4),
                zenith_sample_elevation_deg=elev(top_dir), horizon_sample_elevation_deg=elev(hz_dir))


def main():
    bpy.ops.wm.open_mainfile(filepath=str(rp.BLEND))
    scene = bpy.context.scene
    cams = {}
    for obj in bpy.data.collections["ARRAKIS_Cameras"].objects:
        if obj.data.type != "PERSP":
            continue
        fwd = obj.matrix_world.to_3x3() @ Vector((0, 0, -1))
        target = obj.location + fwd * 500.0
        hfov = 2 * math.atan(obj.data.sensor_width / 2 / obj.data.lens)
        aspect = 16 / 9
        vfov = 2 * math.atan(math.tan(hfov / 2) / aspect)
        cams[obj.name.replace("CAM_", "").lower()] = dict(
            position=to_three(obj.location), target=to_three(target), fov_deg=round(math.degrees(vfov), 3),
            lens_mm=obj.data.lens,
        )
    aerial = bpy.data.objects["CAM_Aerial"]
    scene.render.resolution_x, scene.render.resolution_y = 1600, 900
    lights = {}
    for name, p in rp.PRESETS.items():
        az = p["az"]
        if az is None:
            arrival = bpy.data.objects["CAM_Arrival"]
            f = arrival.matrix_world.to_3x3() @ Vector((0, 0, -1))
            az = math.degrees(math.atan2(f.x, f.y)) + 6.0
        warm = max(0.0, min(1.0, (30.0 - p["el"]) / 28.0))
        lights[name] = dict(
            sun_azimuth_deg=round(az, 2), sun_elevation_deg=p["el"],
            sun_direction=to_three(sun_dir(az, p["el"])),
            sun_color=[1.0, round(0.93 - 0.13 * warm, 3), round(0.84 - 0.26 * warm, 3)],
            overcast=p["flat"], haze_color=list(p["haze"]), visibility_m=p["vis"],
            exposure_stops=p["exposure"], sky=sample_sky(LOOKDEV / f"erg_aerial_{name}.png", aerial, scene),
        )
    hero = json.loads((ROOT / "textures/terrain/erg_hero_height.json").read_text())
    TEX_OUT.mkdir(parents=True, exist_ok=True)
    for name in ("erg_hero_masks", "erg_hero_relief"):
        shutil.copy(ROOT / "textures/terrain" / f"{name}.png", TEX_OUT / f"{name}.png")
    # coarse heightfield for the browser: particles, wind, later the sandworm
    h = np.load(ROOT / "cache" / "erg_hero_height.npy")
    n = 2048
    k = h.shape[0] // n
    hc = h.reshape(n, k, n, k).mean(axis=(1, 3))
    lo, hi = float(hc.min()), float(hc.max())
    q = np.round((hc - lo) / (hi - lo) * 65535).astype("<u2")
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / f"erg_height_{n}.bin").write_bytes(q.tobytes())
    layout = dict(
        generator="production/blender/scripts/export_layout.py",
        units="metres, three.js axes (x east, y up, z south)",
        hero_extent_m=L.HERO_EXTENT, height=hero, wind_direction=to_three((*L.WIND_DIR, 0.0)),
        star_dune=dict(center=to_three((*L.STAR_DUNE["center"], 0.0)), height_m=L.STAR_DUNE["height"]),
        cameras=cams, lights=lights,
        textures=dict(masks="assets/textures/erg/erg_hero_masks.png", relief="assets/textures/erg/erg_hero_relief.png",
                      masks_channels="R sand depth/60m, G bare reg, B spice, A star dune",
                      relief_channels="R crest convexity, G trough concavity, B slip face"),
        terrain_manifest="assets/models/erg/manifest.json",
        heightfield=dict(file=f"assets/environments/erg_height_{n}.bin", resolution=n, min_m=lo, max_m=hi,
                         planet_radius_m=6.0e6,
                         encoding="uint16 little endian, row 0 = south edge, column 0 = west edge, "
                                  "value = min + v/65535*(max-min), metres_per_pixel=" + str(L.HERO_EXTENT // n)),
    )
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "erg_layout.json").write_text(json.dumps(layout, indent=1))
    print("wrote", OUT / "erg_layout.json")


if __name__ == "__main__":
    main()
