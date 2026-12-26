"""The nomads of Ocrane in Blender: three ways to be dressed, to choose from.

    python design_nomads.py look   --who voiles --view front --out picture.png        one of them, in a studio of sand
    python design_nomads.py desert --who voiles --out picture.png                     two of them in the desert, seen from the front and from behind

Their shapes: lib/nomad_shapes. What they are made of: lib/nomad_shader.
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

import build_fremen as B  # noqa: E402
import nomad_shader as M  # noqa: E402
import nomad_shapes as N  # noqa: E402

WOVEN = {"ivory", "saffron", "tar", "ember", "thread"}
HARD = {"steel", "metal", "bronze", "horn", "sole", "wood"}


def figure(who, collection, place=(0, 0, 0), yaw=0.0, mats=None):
    mats = M.materials() if mats is None else mats
    root = bpy.data.objects.new("NOMAD_" + who, None)
    root.location, root.rotation_euler = place, (0, 0, yaw)
    collection.objects.link(root)
    by = {}
    for piece in N.dressed(who):                                                   # what is alike becomes one object
        by.setdefault((piece[0], piece[1], tuple(sorted(piece[5])), piece[3].shape[1]), []).append(piece)
    for (name, mat, keys, _), group in by.items():
        k = np.cumsum([0] + [len(g[2]) for g in group])
        p, f = np.concatenate([g[2] for g in group]), np.concatenate([g[3] + o for g, o in zip(group, k)])
        rest = np.concatenate([g[4] for g in group])
        marks = {q: np.concatenate([g[5][q] for g in group]) for q in keys}
        if mat in WOVEN:
            marks["way"] = np.abs(B.normals(p, f))
        sheet = marks.pop("sheet", None)
        m = mats[mat]
        ob = B.mesh(f"{who}_{name}_{mat}", p, f, m, corner=45 if mat in HARD else None, rest=rest, **marks)
        ob.parent = root
        collection.objects.link(ob)
        if name == "Face":
            sub = ob.modifiers.new("Finer", "SUBSURF")
            sub.levels = sub.render_levels = 1
    return root


VIEWS = dict(bust=(34, 1.58, 1.52), front=(38, 1.15, 1.12), left=(95, 1.15, 1.12), back=(150, 1.25, 1.12), right=(-60, 1.15, 1.12), face=(24, 1.66, 1.74), chest=(30, 1.45, 1.42), low=(35, 0.45, 0.45))


def look(a):
    N.dressed(a.who)
    sc = B.studio(a.light, math.radians(0))
    figure(a.who, sc.collection)
    for v in a.view.split(","):
        w, z, to = VIEWS[v]
        far = dict(face=1.75, bust=2.35, chest=2.6, low=2.4).get(v, 7.4 if a.who == "voiles" else 5.4)
        w = math.radians(w)
        at = np.array([0.0 if v in ("face", "bust", "chest", "low") else (-0.18 if a.who == "voiles" else 0.0), -0.09, to + (0.16 if a.who == "voiles" and far > 5 else 0)])
        B.view(sc, at + (math.sin(w) * far, -math.cos(w) * far, z - to), at, 62 if far > 5 else 60)
        B.settings(sc, a.size, a.samples, a.out.replace("%", v), 0.35)
        bpy.ops.render.render(write_still=True)


# way: where the camera looks (degrees from north, clockwise); who: place across and beyond (metres), turn from facing the camera (degrees)
LIGHT = dict(name="arrakis", az=138, el=15, exposure=-0.72, vis=9000)
SHOTS = dict(voiles=dict(way=255, eye=(0.42, -7.3, 0.62), at=(0.42, 0.0, 1.42), lens=42, stop=11, light=LIGHT, put=[(-1.25, -0.2, -32), (1.75, 1.2, 160)]),
             spires=dict(way=255, eye=(0.05, -6.1, 0.62), at=(0.02, 0.0, 1.17), lens=46, stop=11, light=LIGHT, put=[(-1.00, -0.2, -30), (1.10, 0.7, 150)]),
             muets=dict(way=255, eye=(0.10, -6.0, 0.62), at=(0.05, 0.0, 1.06), lens=48, stop=11, light=LIGHT, put=[(-0.95, -0.2, -34), (1.05, 0.7, 148)]))


def desert(a):
    import render_previews as RP
    import sand_rest as R
    import sand_shader
    import thopter_desert as D
    shot = SHOTS[a.who]
    pieces = N.dressed(a.who)
    G, (x0, y0) = B.ground(), B.CORNER
    sc, col = D.open_desert("NOMADS")
    w = math.radians(shot["way"])
    ahead, right = np.array([math.sin(w), math.cos(w)]), np.array([math.cos(w), -math.sin(w)])
    at = lambda q: np.array(B.PLACE) + right * q[0] + ahead * q[1]
    feet = [(p, f) for n, m, p, f, *_ in pieces if n in ("Sole", "Web", "Boot", "Staff_Foot")]
    mats, V_, T_, n = M.materials(), [], [], 0
    stood = []
    for q in shot["put"]:
        (x, y), turn = at(q), -w + math.radians(q[2])
        c, s = math.cos(turn), math.sin(turn)
        z = None
        for p, f in feet:
            p = p @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
            if z is None:
                v = np.concatenate([k for k, _ in feet]) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]])
                tread = v[(v[:, 2] < 0.03) & (v[:, 2] > -0.01)]
                z = float(np.percentile(R.sample(G, x0, y0, B.CELL, tread[:, 0] + x, tread[:, 1] + y), 60)) + 0.006
            t = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]) if f.shape[1] == 4 else f
            V_.append(p + (x, y, z)), T_.append(t + n)
            n += len(p)
        stood.append((figure(a.who, col, (x, y, z), turn, mats), turn, x, y, z))
    low = float(np.median(G)) + 0.65
    held = R.from_above(np.concatenate(V_) - (*B.PLACE, 0.0), np.concatenate(T_), x0 - B.PLACE[0], y0 - B.PLACE[1], G.shape[1], G.shape[0], B.CELL, low)
    H = R.drifted(G.astype(np.float32), held, B.CELL)
    H = G + (H - G) * 0.35                                                                # a little sand against their feet: these have just stopped
    if a.who == "voiles":                                                                 # wide soles carry them: they lie on the sand, they do not sink
        webs = np.concatenate([p for n_, m_, p, *_ in pieces if n_ == "Web"])
        for root, turn, x, y, z in stood:
            c_, s_ = math.cos(turn), math.sin(turn)
            v = webs @ np.array([[c_, s_, 0], [-s_, c_, 0], [0, 0, 1]])
            over = R.sample(H, x0, y0, B.CELL, v[:, 0] + x, v[:, 1] + y) - (v[:, 2] + z)
            root.location.z = z + max(float(np.percentile(over, 85)) + 0.012, 0.0)
            print("soles lifted %.3f m" % (root.location.z - z), flush=True)
    field = R.sheet("Sand_Ground", H, np.ones(H.shape, bool), x0, y0, B.CELL, (*B.PLACE, float(np.median(G))), sand_calm=1.0)
    field["sand_displaced"] = 1.0
    field.data.materials.append(sand_shader.build_erg_sand())
    D._uv(field)
    col.objects.link(field)
    level = float(R.sample(G, x0, y0, B.CELL, *[np.array([k]) for k in at((0, 0))])[0])
    put = lambda q: (*at(q), level + q[2])
    cam = D.camera("CAM_" + a.who, put(shot["eye"]), put(shot["at"]), shot["lens"], shot["stop"])
    D.light(cam, detail=1.2, **shot["light"])
    c = sc.cycles
    sc.render.engine, sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = "CYCLES", *a.size, 100
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = a.samples, True, True, 0.03
    c.max_bounces, c.transparent_max_bounces, c.glossy_bounces, c.volume_bounces, c.sample_clamp_direct = 6, 24, 3, 2, 45.0
    sc.view_settings.exposure = RP.BASE_EXPOSURE + shot["light"]["exposure"]
    sc.render.image_settings.file_format, sc.render.image_settings.color_depth, sc.render.filepath = "PNG", "8", str(a.out)
    bpy.ops.render.render(write_still=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["look", "desert"])
    p.add_argument("--who", default="voiles", choices=N.WHO)
    p.add_argument("--view", default="front")
    p.add_argument("--light", default="side")
    p.add_argument("--res", default="560x760")
    p.add_argument("--samples", type=int, default=16)
    p.add_argument("--out", required=True)
    a = p.parse_args()
    a.size, t = tuple(int(v) for v in a.res.split("x")), time.time()
    globals()[a.mode](a)
    print("done", a.out, "%.0f s" % (time.time() - t), flush=True)


if __name__ == "__main__":
    main()
