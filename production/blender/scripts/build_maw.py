"""The Gouffre (in the code: the Maw) in the arena of Ocrane, as it lies at rest or at any moment of its movements.

    python build_maw.py --shot face --out picture.png [--res 1280x720 --samples 48 --pose '{"gape": 1}' --fine 1]

Its volumes: lib/maw_body. How it moves: lib/maw_motion. What it is made of: lib/maw_shader.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

import build_sandworm as Stage  # noqa: E402
import maw_body as M  # noqa: E402
import maw_motion as K  # noqa: E402
import maw_shader  # noqa: E402
import render_previews as RP  # noqa: E402
import sand_shader  # noqa: E402
import thopter_desert as D  # noqa: E402
import wind_fx  # noqa: E402
from worm_body import mesh  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
UNIT = 10.0
TURN = -60.0                                                # where it looks, degrees from the axis of the arena: towards the crest from which it is seen

# eye, at: units, in the axes of the Gouffre at rest; door: in those of its door (left, up, ahead). ground: metres above the sand instead of a height
SHOTS = {
    "face": dict(door=True, eye=(-9, -9, 78), at=(1, -1.5, 0), lens=36, sun=(20, 30)),
    "mouth": dict(door=True, eye=(-10, -11, 36), at=(0, -5.5, 4), lens=30, sun=(20, 34)),
    "eye": dict(door=True, eye=(20, 6, 34), at=(10.5, 9.0, 3), lens=48, sun=(28, 30)),
    "crest": dict(eye=(160, -8, None), ground=1.7, at=(10, -14, 62), lens=18, sun=(118, 20)),
    "arm": dict(eye=(96, -44, None), ground=1.7, at=(34, -18, 30), lens=20, sun=(60, 26)),
    "shell": dict(eye=(60, 95, 60), at=(-8, 0, 78), lens=30, sun=(50, 28)),
    "back": dict(eye=(-150, 40, None), ground=1.7, at=(0, 0, 72), lens=20, sun=(120, 24)),
}


class Animal:
    """Every piece an object of its own: what is hard only moves, the arms are laid again on their line at every moment."""

    def __init__(self, collection, world, fine=1.0, sand=0.45, body=None, arms=None):
        self.world, self.bones, self.arms = world, [], []
        mats = {k: maw_shader.matter(k, sand) for k in ("body", "pearl", "flesh", "tooth", "glass")}
        self.mats = list(mats.values())
        for key, p in (body or M.body(fine)).items():
            V, F, C, g = p.all()
            ob = mesh("Maw_" + "_".join(key), V * UNIT, F, mats[key[1]], collection, tint=C, gloss=g, rest=V * UNIT)
            self.bones.append((key[0], ob))
        for i in range(len(M.ARMS)):
            p, at = (arms or {}).get(i) or M.arm(i, fine)
            V, F, C, g = p.all()
            ob = mesh("Maw_arm_%d" % i, V * UNIT, F, mats["flesh"], collection, tint=C, gloss=g, rest=(V + (400.0 * i, 0, 0)) * UNIT)
            self.arms.append((ob, V, at))

    def pose(self, now):
        """now: maw_motion.Now"""
        size = Matrix.Diagonal((UNIT, UNIT, UNIT, 1))
        small = Matrix.Diagonal((1 / UNIT, 1 / UNIT, 1 / UNIT, 1))
        for bone, ob in self.bones:
            ob.matrix_world = self.world @ size @ Matrix((now.body @ now.bones[bone]).tolist()) @ small
        for i, (ob, V, at) in enumerate(self.arms):
            ob.data.vertices.foreach_set("co", (M.lay_arm(V, at, now.arms[i]) * UNIT).ravel())
            ob.data.update()
            ob.matrix_world = self.world

    def points(self, now):
        """All its points, in units, in the axes of the Gouffre."""
        out = []
        for bone, ob in self.bones:
            v = np.empty(3 * len(ob.data.vertices), np.float32)
            ob.data.vertices.foreach_get("co", v)
            out.append(K.moved(v.reshape(-1, 3) / UNIT, now.body @ now.bones[bone]))
        return np.concatenate(out + [M.lay_arm(V, at, now.arms[i]) for i, (_, V, at) in enumerate(self.arms)])


def place(ground):
    """From the axes of the Gouffre to the desert (metres): a matrix."""
    a = math.radians(Stage.HEADING + TURN)
    return Matrix.Translation((*Stage.HOLE, ground)) @ Matrix.Rotation(a, 4, "Z")


def heap(terrain, points, collection):
    """The sand pushed up round what lies on it."""
    import design_gouffre as G
    a = math.radians(TURN)
    P = np.stack([points[:, 0] * math.cos(a) - points[:, 1] * math.sin(a), points[:, 0] * math.sin(a) + points[:, 1] * math.cos(a), points[:, 2]], -1)
    B = G.bank(P, reach=190.0, cell=0.5)
    n = len(B)
    x = -190.0 + np.arange(n) * 0.5
    q = Stage.world(np.stack([*np.meshgrid(x, x), np.zeros((n, n))], -1), 0.0)
    e = M.step(0, 6, 190.0 - np.maximum(np.abs(x)[:, None], np.abs(x)[None]))
    F = G.G._quads(n, n, False)[:, ::-1]
    ob = mesh("Sand_Pushed_Up", np.stack([q[..., 0], q[..., 1], terrain.height(q[..., 0], q[..., 1]) + B + 0.45 * e - 0.15], -1).reshape(-1, 3), F, sand_shader.build_erg_sand(), collection)
    D._uv(ob)
    return ob


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="face", choices=SHOTS)
    ap.add_argument("--change", default="{}", help="changes to the shot, as JSON")
    ap.add_argument("--pose", default="{}", help="maw_motion.pieces, as JSON")
    ap.add_argument("--out", required=True)
    ap.add_argument("--res", default="960x540")
    ap.add_argument("--samples", type=int, default=16)
    ap.add_argument("--fine", type=float, default=1.0)
    ap.add_argument("--people", type=int, default=0)
    args = ap.parse_args()
    shot, t0 = dict(SHOTS[args.shot], **json.loads(args.change)), time.time()
    scene, col = D.open_desert("GOUFFRE")
    terrain = wind_fx.Terrain(ROOT / "cache" / "erg_hero_height.npy")
    ground = float(terrain.height(*Stage.HOLE))
    world = place(ground)
    it, now = Animal(col, world, args.fine), K.Now.at_rest(**json.loads(args.pose))
    it.pose(now)
    heap(terrain, it.points(now), col)
    eye, at = (np.array([0.0 if v is None else v for v in shot[k]], float) for k in ("eye", "at"))
    if shot.get("door"):
        eye, at = M.out_of(eye), M.out_of(at)
    eye, at = (np.array(world @ Vector(v * UNIT)) for v in (eye, at))
    if "ground" in shot:
        bpy.context.view_layer.update()
        eye[2] = height_at(eye, terrain) + shot["ground"]
    cam = D.camera("CAM_Maw", Vector(eye), Vector(at), shot["lens"])
    look = Vector(at - eye).normalized()
    ahead = math.atan2(look.y, look.x)
    for i in range(args.people):
        away, right = 34 + 3 * i, math.radians((-13, -15, -21)[i % 3])
        px, py = eye[0] + away * math.cos(ahead + right), eye[1] + away * math.sin(ahead + right)
        Stage.person((px, py, height_at((px, py), terrain)), ahead + (0.10, -0.12, 0.2)[i % 3], col, None, i)
    # the sun: its bearing from where the Gouffre looks, to its left
    p, _ = D.light(cam, "arrakis", az=(236 - shot["sun"][0] - TURN) % 360, el=shot["sun"][1], vis=shot.get("vis", 20000.0), **dict(dict(exposure=-0.75), **shot.get("air", {})))
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in it.mats:
        D.hazy(m)
        m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = haze, p["vis"]
    r, c = scene.render, scene.cycles
    r.resolution_x, r.resolution_y = (int(v) for v in args.res.split("x"))
    r.resolution_percentage, c.samples, c.use_denoising = 100, args.samples, True
    c.transmission_bounces, c.max_bounces = 3, 5
    r.filepath = str(Path(args.out).resolve())
    RP.use_16bit_png(scene)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    bpy.ops.render.render(write_still=True)
    RP.dither_to_8bit(r.filepath)
    print("RENDERED %s in %.0f s" % (args.out, time.time() - t0), flush=True)


def height_at(at, terrain):
    """How high the sand is there, the bank round the Gouffre included."""
    ob = bpy.data.objects.get("Sand_Pushed_Up")
    low = float(terrain.height(at[0], at[1]))
    if ob is not None:
        q = ob.matrix_world.inverted() @ Vector((at[0], at[1], 3000.0))
        ok, v, *_ = ob.ray_cast(q, Vector((0, 0, -1)))
        low = max(low, v.z) if ok else low
    return low


if __name__ == "__main__":
    main()
