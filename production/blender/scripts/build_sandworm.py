"""The sandworm in its arena.

    python build_sandworm.py --shot tower --out picture.png [--res 1280x720 --samples 48 --gape 1 --detail 1]

It is built where it stands (lib/worm_plan: measures and poses, lib/worm_body: volumes, lib/worm_shader: matter).
"""
from __future__ import annotations

import argparse
import math
import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402

import arrakis_layout as L  # noqa: E402
import render_previews as RP  # noqa: E402
import sand_shader  # noqa: E402
import thopter_desert as D  # noqa: E402
import wanderer as N  # noqa: E402
import wind_fx  # noqa: E402
import worm_body as B  # noqa: E402
import worm_plan as W  # noqa: E402
import worm_shader as M  # noqa: E402
from world_noise import fbm, smoothstep  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
HOLE = np.array(L.ARENA["center"])                          # where it comes out of the plain: the middle of it
HEADING = W.HEADING

# eye and target: units (ten metres) from the hole, ahead of the worm, to its left, above the plain
SHOTS = {
    "tower": dict(eye=(215, 160, 0.2), at=(72, 0, 66), lens=22, light="warm", vis=16000.0),
    "under": dict(eye=(178, 52, 0.2), at=(96, 0, 84), lens=15, light="warm", vis=16000.0),
    "face": dict(eye=(262, -22, 72), at=(137, 0, 106), lens=38, light="warm", vis=16000.0),
    "shut": dict(eye=(250, 74, 84), at=(134, 0, 108), lens=40, light="warm", gape=0.0, vis=16000.0),
    "teeth": dict(eye=(176, -20, 84), at=(143, 5, 96), lens=30, light="warm", vis=16000.0),
    "back": dict(on=(74, 0.62, 7.0), to=(26, 0.10, 1.0), lens=24, light="warm", vis=16000.0, people=((66.2, 0.42), (65.8, 0.40))),
    "hide": dict(eye=(47, 52, 78), at=(22, 0, 62), lens=35, light="warm", vis=16000.0),
    "rings": dict(eye=(85, 95, 30), at=(22, 0, 62), lens=36, light="warm", vis=16000.0),
}


def world(v, ground):
    """From the worm's own axes (ahead, left, up from the plain, in units) to the desert, in metres."""
    c, s = math.cos(math.radians(HEADING)), math.sin(math.radians(HEADING))
    v = np.asarray(v, float) * W.SCALE
    return np.stack([HOLE[0] + v[..., 0] * c - v[..., 1] * s, HOLE[1] + v[..., 0] * s + v[..., 1] * c, ground + v[..., 2]], -1)


def upheaval(terrain, spine, collection, step=0.25):
    """The sand it pushed up as it came out: a bank as high as a dune round the hole, slumped in lobes."""
    x, y = np.meshgrid(np.arange(-78, 78, step), np.arange(-78, 78, step))
    q = world(np.stack([x, y, np.zeros_like(x)], -1), 0.0)
    X, Y = q[..., 0], q[..., 1]
    k = np.argmin(np.abs(spine.p[: len(spine.p) // 2, 2]))                        # where its line crosses the surface
    s, (cx, _, _), t = spine.s[k], spine.p[k], spine.t[k]
    r = float(W.radius(s)) * 1.06
    long = r / max(abs(t[2]), 0.3)                                               # the cut of a leaning cylinder: an ellipse
    d = (np.hypot((x - cx) / long, y / r) * r - r) * W.SCALE                      # metres outside the hide, about
    lobes, rough = fbm(X, Y, 210.0, 4, seed=801), fbm(X, Y, 46.0, 5, seed=804)
    h = 74 * (1 + 0.60 * lobes) - 0.50 * np.maximum(d, 0) * (1 + 0.35 * fbm(X, Y, 120.0, 3, seed=802))
    foot = 9.0
    h = 0.5 * (h + np.sqrt(h * h + foot * foot)) - 0.5 * foot * 0.0             # its foot spreads on the plain
    h = np.where(h > 0.3, h, 0.3) - 0.3 + 1.6 * rough * smoothstep(1.0, 22.0, h)
    e = np.clip((78 - np.maximum(np.abs(x), np.abs(y))) / 26.0, 0, 1)
    e = e * e * (3 - 2 * e)
    Z = terrain.height(X, Y) + h * e + 0.3 * e - 0.15
    V = np.stack([X, Y, Z], -1)
    rows, cols = x.shape
    i = np.arange(rows - 1)[:, None] * cols + np.arange(cols - 1)[None]
    F = np.stack([i, i + 1, i + cols + 1, i + cols], -1).reshape(-1, 4)
    ob = B.mesh("Sand_Pushed_Up", V.reshape(-1, 3), F, sand_shader.build_erg_sand(), collection)
    D._uv(ob)
    return ob


def person(at, facing, collection, blast=None, seed=0):
    """Somebody in a cloak, to know how large all this is. blast: (second, angle) when the blow of the worm reaches them."""
    who = N.Wanderer(at, facing, collection, lambda t: N.breeze(t, blast), seed)
    who.pose(0.0)
    return who


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="tower", choices=SHOTS)
    ap.add_argument("--out", required=True)
    ap.add_argument("--res", default="1280x720")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--gape", type=float, default=None)
    args = ap.parse_args()
    shot = SHOTS[args.shot]
    t0 = time.time()
    scene, col = D.open_desert("SANDWORM")
    terrain = wind_fx.Terrain(ROOT / "cache" / "erg_hero_height.npy")
    ground = float(terrain.height(*HOLE))
    spine = W.breach()
    hide, crystal = M.hide(), M.crystal()
    if "on" in shot:                                       # standing on its back: along it, round it, above the hide
        eye, at = (spine.place(np.float64(s), np.float64(a), np.float64(W.radius(s) + h)) for s, a, h in (shot["on"], shot["to"]))
    else:
        eye, at = (np.array(shot[k], float) for k in ("eye", "at"))
    width = int(args.res.split("x")[0])
    body, _ = B.build(spine, shot.get("gape", 1.0) if args.gape is None else args.gape, eye, 36.0 / shot["lens"] / width, hide, crystal, col, move=lambda v: world(v, ground))
    upheaval(terrain, spine, col)
    eye, at = world(eye, ground), world(at, ground)
    eye[2] = max(eye[2], float(terrain.height(eye[0], eye[1])) + 1.7)
    cam = D.camera("CAM_Worm", Vector(eye), Vector(at), shot["lens"])
    look = Vector(at - eye).normalized()
    if "people" in shot:                                    # standing on the hide: found from above
        bpy.context.view_layer.update()
        for s, a in shot["people"]:
            p = Vector(world(spine.place(np.float64(s), np.float64(a), np.float64(W.radius(s) + 9)), ground))
            hit, q, *_ = body.ray_cast(p, Vector((0, 0, -1)))
            if hit:
                person(q, math.atan2(look.y, look.x), col)
    else:
        for ahead, side in ((17.0, 5.6), (18.6, 6.9)):
            p = eye + np.array(look) * ahead + np.array(look.cross(Vector((0, 0, 1)))) * side
            person((p[0], p[1], float(terrain.height(p[0], p[1]))), math.atan2(look.y, look.x), col)
    p, _ = D.light(cam, shot["light"], vis=shot["vis"])
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in (hide, crystal):
        D.hazy(m)
        m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = haze, p["vis"]
    r = scene.render
    r.resolution_x, r.resolution_y = (int(v) for v in args.res.split("x"))
    r.resolution_percentage, scene.cycles.samples, scene.cycles.use_denoising = 100, args.samples, True
    r.filepath = str(Path(args.out).resolve())
    RP.use_16bit_png(scene)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    bpy.ops.render.render(write_still=True)
    RP.dither_to_8bit(r.filepath)
    print("RENDERED %s in %.0f s" % (args.out, time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
