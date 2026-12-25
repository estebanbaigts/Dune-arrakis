"""The sietch in Blender.

    python build_sietch.py --shot far [--res 1600x900] [--samples 48] [--out file.png] [--parts south mouth ...] [--bare]

The rock comes from simulate_sietch.py.
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import sietch_scene as C  # noqa: E402

ROOT = HERE.parent
EVENING = dict(name="arrakis", az=246, el=13, exposure=-0.6, vis=7000)
NOON = dict(name="hard", az=194, el=70, exposure=0.35, vis=60000)
WELL = dict(name="hard", az=212, el=79.3, exposure=1.15, vis=400000)                 # the sun straight down the wells of the hall
# eye, at: in the axes of the sietch, eye[2] above the sand there when `stand`
SHOTS = dict(
    far=dict(eye=(-330, -620, 14), at=(-6, -60, 70), lens=34, light=EVENING, parts=("south", "mouth", "shelf", "rest"), stand=True),
    mouth=dict(eye=(-62, -395, 2.2), at=(-50, -150, 66), lens=24, light=EVENING, parts=("south", "mouth", "shelf", "court"), stand=True),
    gate=dict(eye=(-43, -238, 1.7), at=(-52, -160, 26), lens=24, light=EVENING, parts=("south", "mouth", "court"), stand=True),
    shelf=dict(eye=(158, -236, 52), at=(106, -146, 50), lens=30, light=EVENING, parts=("south", "mouth", "shelf")),
    front=dict(eye=(7, -40, 1.7), at=(-1, 40, 47), lens=15, light=NOON, parts=("court", "mouth", "hall", "south"), stand=True, bounce=1.5),
    cleft=dict(eye=(-51, -196, 1.75), at=(-37, -140, 13), lens=20, light=dict(EVENING, exposure=0.7), parts=("mouth", "court", "south"), stand=True, bounce=1.4),
    portal=dict(eye=(9, 4, 1.7), at=(-1.5, 46, 13), lens=24, light=NOON, parts=("court", "hall"), stand=True),
    door=dict(eye=(4.2, 42.5, 1.75), at=(-1.6, 58, 9.6), lens=19, light=NOON, parts=("court", "hall"), lit=11.0),
    pool=dict(eye=(8, 113, 1.75), at=(-26, 131, 9.5), lens=22, light=WELL, parts=("hall", "court", "rest"), shafts=True, lit=12.5),
    hall=dict(eye=(9, 95, 6.5), at=(-5, 140, 20), lens=16, light=WELL, parts=("hall", "court", "rest"), shafts=True, lit=12.5),
)


def stage(shot, parts=None, bare=False, folk=True):
    scene, col, root, H = C.desert()
    import sietch_shade
    sietch_shade.BOUNCE = shot.get("bounce", 1.0)
    mat = C.stone_material()
    for n in parts or shot["parts"]:
        if (C.CACHE / f"{n}.npz").exists():
            C.rock_object(n, col, root, mat)
    if not bare:
        import sietch_life as V
        V.furnish(col, root, H, mat, folk, shot.get("lit", 12.0))
        if "shelf" in shot["parts"]:
            V.craft(col, root)
        if shot.get("shafts"):
            V.shafts(col, root)
            sietch_shade.motes(col, root)
    return scene, col, root, H


def aim(shot, root, H, moved=(0, 0, 0)):
    import thopter_desert as D
    e = np.array(shot["eye"], float)
    if shot.get("stand"):
        e[2] += float(C.height(H, e[0], e[1])[0])
    o = np.array(root.location)
    return D.camera("CAM_Sietch", tuple(o + e), tuple(o + shot["at"]), shot["lens"], shot.get("stop"))


def main():
    import render_previews as RP
    import thopter_desert as D
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="far", choices=list(SHOTS))
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--parts", nargs="*")
    ap.add_argument("--bare", action="store_true", help="the stone alone")
    ap.add_argument("--empty", action="store_true", help="nobody")
    ap.add_argument("--detail", type=float, default=2.5)
    ap.add_argument("--out", type=Path, default=Path("sietch.png"))
    a = ap.parse_args()
    t = time.time()
    shot = SHOTS[a.shot]
    sc, col, root, H = stage(shot, a.parts, a.bare, not a.empty)
    cam = aim(shot, root, H)
    look = dict(shot["light"])
    D.light(cam, detail=a.detail, **look)
    haze(sc, look["vis"])
    c = sc.cycles
    sc.render.engine, sc.render.resolution_percentage = "CYCLES", 100
    sc.render.resolution_x, sc.render.resolution_y = map(int, a.res.split("x"))
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = a.samples, True, True, 0.03
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.sample_clamp_direct, c.sample_clamp_indirect = 6, 5, 3, 24, 45.0, 12.0
    sc.view_settings.exposure = RP.BASE_EXPOSURE + look["exposure"]
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth, sc.render.filepath = "PNG", "8", str(a.out.resolve())
    print(f"ready in {time.time() - t:.0f} s, {sum(len(o.data.polygons) for o in col.objects if o.type == 'MESH')} faces", flush=True)
    bpy.ops.render.render(write_still=True)
    print(f"done in {time.time() - t:.0f} s", flush=True)


def haze(sc, vis):
    """The dust of the air on the stone and on what is made of metal, as on the sand."""
    import thopter_desert as D
    colour = sc.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in bpy.data.materials:
        if m.node_tree and "Output" in m.node_tree.nodes and (m.name.startswith("MAT_Sandstone") or m.get("sietch")):
            D.hazy(m)
            m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = colour, vis


if __name__ == "__main__":
    main()
