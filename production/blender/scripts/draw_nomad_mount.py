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

import nomad_mount as NM  # noqa: E402

import build_fremen as B  # noqa: E402
import nomad_shader as S  # noqa: E402

HARD = {"steel", "metal", "bronze", "horn", "sole", "wood"}
WOVEN = {"ivory", "saffron", "tar", "ember", "thread"}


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
    for j in range(0, a.frames, a.every):
        t = a.from_ + moves.long * j / a.frames
        mv = moves.at(t)
        lean = moves.holds(t) if moves.carry and a.act != "gather" else None
        for ob, group in objects:
            v = np.concatenate([n.posed(i, mv, lean) for i in group]).astype(np.float32)
            ob.data.vertices.foreach_set("co", v.ravel())
            ob.data.update()
        B.settings(sc, tuple(int(x) for x in a.res.split("x")), a.samples, f"{a.out}/{j:03d}.png", 0.35)
        bpy.ops.render.render(write_still=True)
        print("frame", j, flush=True)


if __name__ == "__main__":
    main()
