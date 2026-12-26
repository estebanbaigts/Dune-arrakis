"""The mounted nomads, moving: to see what holds and what breaks.

    python draw_nomad_mount.py --who spires --act walk --frames 16 --out folder [--view 35]
"""
from __future__ import annotations

import argparse
import math
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import nomad_gather as G  # noqa: E402
import nomad_mount as NM  # noqa: E402

import build_fremen as B  # noqa: E402
import nomad_shader as S  # noqa: E402

HARD = {"steel", "metal", "bronze", "horn", "sole", "wood"}
WOVEN = {"ivory", "saffron", "tar", "ember", "thread"}


OCTA = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], float)
FACES = np.array([(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)])


def embers(sc):
    """The object of the ember, and its matter: red sand that glows a little."""
    mat = bpy.data.materials.new("braise")
    mat.use_nodes = True
    n = mat.node_tree.nodes["Principled BSDF"]
    n.inputs["Base Color"].default_value = (0.24, 0.030, 0.006, 1)
    n.inputs["Roughness"].default_value = 0.35
    n.inputs["Emission Color"].default_value = (1.0, 0.20, 0.02, 1)
    n.inputs["Emission Strength"].default_value = 0.25
    ob = bpy.data.objects.new("Braise", bpy.data.meshes.new("Braise"))
    ob.data.materials.append(mat)
    sc.collection.objects.link(ob)
    return ob


def strew(ob, p, r):
    old = ob.data
    me = bpy.data.meshes.new("Braise")
    v = (p[:, None] + OCTA[None] * r[:, None, None]).reshape(-1, 3)
    f = (FACES[None] + 6 * np.arange(len(p))[:, None, None]).reshape(-1, 3)
    me.from_pydata(v.tolist(), [], f.tolist())
    me.materials.append(old.materials[0])
    ob.data = me
    bpy.data.meshes.remove(old)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--who", default="spires")
    p.add_argument("--act", default="walk")
    p.add_argument("--frames", type=int, default=16)
    p.add_argument("--from_", type=float, default=0.0)
    p.add_argument("--every", type=int, default=1)
    p.add_argument("--view", type=float, default=35)
    p.add_argument("--near", type=float, default=0.0, help="height to look at, from close")
    p.add_argument("--res", default="560x720")
    p.add_argument("--samples", type=int, default=10)
    p.add_argument("--at", default="", help="x,y,z to look at, from close")
    p.add_argument("--follow", action="store_true", help="gather: keep close to the hand that takes")
    p.add_argument("--high", type=float, default=0.35, help="how far above, for one metre away")
    p.add_argument("--far", type=float, default=2.4)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    n = NM.mounted(a.who)                                                       # before the studio: the cloth is made in a scene of its own
    moves = NM.Moves(n, a.act)
    sc = B.studio("side", 0.0)
    mats = S.materials()
    by = {}
    for i, q in enumerate(n.pieces):                                            # what is alike becomes one object
        by.setdefault((q[0], q[1], tuple(sorted(q[5])), q[3].shape[1]), []).append(i)
    objects = []
    for (name, mat, keys, _), group in by.items():
        k = np.cumsum([0] + [len(n.pieces[i][2]) for i in group])
        v = np.concatenate([n.pieces[i][2] for i in group])
        f = np.concatenate([n.pieces[i][3] + o for i, o in zip(group, k)])
        rest = np.concatenate([n.pieces[i][4] for i in group])
        marks = {m: np.concatenate([n.pieces[i][5][m] for i in group]) for m in keys}
        marks.pop("sheet", None)
        if mat in WOVEN:
            marks["way"] = np.abs(B.normals(v, f))
        ob = B.mesh(f"{name}_{mat}", v, f, mats[mat], corner=45 if mat in HARD else None, rest=rest, **marks)
        sc.collection.objects.link(ob)
        objects.append((ob, group))
    w = math.radians(a.view)
    at = np.array([0.0, -0.10, 1.10])
    far, lens = 5.2, 68
    if a.near:
        at, far, lens = np.array([0.0, 0.0, a.near]), 2.4, 75
    B.view(sc, tuple(at + (math.sin(w) * far, -math.cos(w) * far, 0.35)), tuple(at), lens if a.near else 60)
    if a.at:
        look = np.array([float(x) for x in a.at.split(",")])
        B.view(sc, tuple(look + (math.sin(w) * a.far, -math.cos(w) * a.far, a.high * a.far)), tuple(look), 75)
    ember = embers(sc) if a.act == "gather" else None
    for j in range(0, a.frames, a.every):
        t = a.from_ + moves.long * j / a.frames
        mv = moves.at(t)
        if a.follow:                                                        # the eye goes with the hand, a moment behind
            near = np.mean([G.palm_point(moves, moves.at(max(t - back, 0.0)))[0] for back in (0.0, 0.1, 0.2, 0.3, 0.4)], 0)
            near[2] = max(near[2], 0.12)
            B.view(sc, tuple(near + (math.sin(w) * a.far, -math.cos(w) * a.far, a.high * a.far)), tuple(near), 70)
        lean = moves.holds(t) if moves.carry and a.act != "gather" else None
        for ob, group in objects:
            v = np.concatenate([n.posed(i, mv, lean, planted=a.act == "gather", seated=a.act == "pilot") for i in group]).astype(np.float32)
            ob.data.vertices.foreach_set("co", v.ravel())
            ob.data.update()
            ob.hide_render = moves.stowed and n.pieces[group[0]][0].split("_")[0] in NM.HELD.get(n.who, ())
        if ember:
            strew(ember, *G.grains(moves, t))
        B.settings(sc, tuple(int(x) for x in a.res.split("x")), a.samples, f"{a.out}/{j:03d}.png", 0.35)
        bpy.ops.render.render(write_still=True)
        print("frame", j, flush=True)


if __name__ == "__main__":
    main()
