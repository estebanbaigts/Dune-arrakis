"""The film of the Fremen: the walk without rhythm, the soles that drag, three of them in the wind, a look.

    python film_fremen.py cloth  --shot walk                      what the cloaks do (once; minutes)
    python film_fremen.py frames --shot walk --frames 0-143       pictures, in cache/films/fremen/<shot>/
    python film_fremen.py film   --out FILE                       the shots end to end
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from scipy.ndimage import gaussian_filter  # noqa: E402

import build_fremen as B  # noqa: E402
import fremen as F  # noqa: E402
import fremen_gear as E  # noqa: E402
import fremen_shader as S  # noqa: E402
import fremen_walk as W  # noqa: E402
import volume as V  # noqa: E402

ROOT, FPS = HERE.parent, W.FPS
MORNING, PLACE, CELL = B.MORNING, B.PLACE, B.CELL
GUST = [(0, 0.75), (1.2, 1.0), (2.2, 0.55), (3.4, 1.15), (4.6, 0.7), (6.0, 1.1), (7.5, 0.6), (9.0, 1.0)]
# act: what is played (place across and beyond in the axes of the camera's way, turn from facing the camera). Shots of one act share its cloth.
ACTS = dict(walk=dict(way=255, seconds=8.5, who=dict(sentinel=(-1.35, 1.55, 38))),
            trio=dict(way=255, seconds=5.0, who=dict(sentinel=(-0.15, -0.5, 14), bearer=(1.40, 0.35, 12), elder=(-1.75, 0.75, 24)), look=dict(sentinel=[(0, 0), (1.4, 0), (2.6, -22), (5, -24)], bearer=[(0, 6), (2.2, 4), (3.4, -12), (5, -12)], elder=[(0, -4), (3, 4), (5, 6)])))
SHOTS = dict(walk=dict(act="walk", start=0.9, seconds=4.25, eye=(1.65, -3.6, 0.55), at=(-0.15, 0.4, 1.12), lens=26, stop=8, push=0.06),
             soles=dict(act="walk", start=5.45, seconds=2.0, eye=(1.85, -2.2, 0.20), at=(0.45, -0.25, 0.24), lens=42, stop=5.6, sand=2.0),
             trio=dict(act="trio", start=0.0, seconds=4.0, eye=(0.35, -6.2, 0.62), at=(0.10, 0.0, 1.28), lens=38, stop=8, push=0.10, detail=1.7),
             eyes=dict(act="trio", start=1.9, seconds=2.5, eye="bearer", only=("bearer",), detail=1.7, lens=85, stop=4.0, sand=0.8))
ORDER = ("soles", "walk", "trio", "eyes")


class Ground:
    """The sand of the place, and the axes of an act on it."""

    def __init__(self, act):
        import sand_rest as R
        import thopter_desert as D
        self.R, self.D, self.act = R, D, act
        self.G, (self.x0, self.y0) = B.ground(), B.CORNER
        self.soft = gaussian_filter(self.G, 0.06 / CELL)
        w = math.radians(act["way"])
        self.ahead, self.right, self.w = np.array([math.sin(w), math.cos(w)]), np.array([math.cos(w), -math.sin(w)]), w

    def world(self, q):
        return np.array(PLACE) + self.right * q[0] + self.ahead * q[1]

    def height(self, x, y, soft=True):
        x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float))
        return self.R.sample(self.soft if soft else self.G, self.x0, self.y0, CELL, x.ravel(), y.ravel()).reshape(x.shape)

    def place(self, who):
        """Where the figure stands: x, y, height, turn; and the ground in its own axes."""
        q = self.act["who"][who]
        x, y = self.world(q)
        turn = -self.w + math.radians(q[2])
        z = float(self.height(x, y)) - 0.022
        c, s = math.cos(turn), math.sin(turn)
        return (x, y, z, turn), lambda a, b: self.height(x + c * a - s * b, y + s * a + c * b) - z


def motion(who, act, name, ground):
    body = W.Body(who)
    if name == "walk":
        return body, W.Walk(body.suit.human, F.POSE[who], seconds=act["seconds"] + 1, ground=ground.place(who)[1])
    m = W.Watch(body.suit.human, F.POSE[who], act["look"][who])
    mv, _ = m.at(0)
    m.low = min(body.bend(p, w, mv)[:, 2].min() for n, _, p, _, w, _ in body.pieces if "Sole" in n)
    return body, m


def cloth(a):
    name = SHOTS[a.shot]["act"]
    act, g = ACTS[name], Ground(ACTS[name])
    for who in [a.who] if a.who else act["who"]:
        body, m = motion(who, act, name, g)
        W.cloth(body, m, round(act["seconds"] * FPS) + 1, GUST, name, again=a.again)
        print("cloth", name, who, flush=True)


class Figure:
    """A Fremen in Blender whose points are set again for each frame."""

    def __init__(self, who, act, name, ground, collection):
        self.who, self.name = who, name
        self.body, self.motion = motion(who, act, name, ground)
        self.cloths, self.flat = W.cloth(self.body, self.motion, round(act["seconds"] * FPS) + 1, GUST, name)
        (x, y, z, turn), _ = ground.place(who)
        self.root, d, self.obs = B.figure(who, collection, (x, y, z), turn)
        self.pieces = [(o, p) for o, p in zip([self.obs_of(f"{who}_{n}_{m}", i) for i, (n, m, *_) in enumerate(self.body.pieces)], self.body.pieces)]
        for o in [o for o in self.root.children if "_Gear_" in o.name]:
            bpy.data.objects.remove(o)
        M = S.materials(who)
        self.gear = []
        k = self.body.k
        clasp = [int(np.argmin(np.hypot(self.flat[0][:, 0] - e * 0.385 * k, self.flat[0][:, 1]))) for e in (-1, 1)]
        stick = dict(sentinel=E.hook_staff(2.30), elder=E.staff(), bearer=E.jar())[who]
        for part, tie in [(stick, "hand")] + [(E.brooch(), c) for c in clasp]:
            for m, t, q in part.faces:
                f = np.concatenate([t] + ([V.triangles(q)] if len(q) else []))
                o = B.mesh(f"{who}_Held_{m}", part.v, f, M[m], corner=40, rest=part.v, edge=part.marks["edge"], tone=part.marks["tone"])
                o.parent = self.root
                collection.objects.link(o)
                self.gear.append((o, part, tie))

    def obs_of(self, name, i):
        return self.every[i] if hasattr(self, "every") else self._all()[i]

    def _all(self):
        self.every = [o for o in self.root.children if o.name.startswith(self.who + "_") and not any(k in o.name for k in ("_Face", "_Eye_", "_Cloak", "_Panel_", "_Brows", "_Beard", "_Gear_"))]
        self.every.sort(key=lambda o: o["order"])
        return self.every

    def grip(self, mv, e):
        b = self.body.suit.human.bones
        return np.mean([mv[f"finger{q}{k}.{e}"][0] @ b[f"finger{q}{k}.{e}"][z] + mv[f"finger{q}{k}.{e}"][1] for q in (2, 3, 4) for k in (1, 2, 3) for z in (1, 2)], 0)

    def show(self, t):
        body = self.body
        mv, held = self.motion.at(t)

        def put(o, p):
            o.data.vertices.foreach_set("co", np.asarray(p, np.float32).ravel())
            o.data.update()
        for o, (n, m, p, f, w, _) in self.pieces:
            put(o, body.bend(p, w, mv))
        put(self.obs[self.who + "_Face"], body.bend(body.face[0], body.face[2], mv))
        for i, (p, _, _) in enumerate(body.eyes):
            put(self.obs[f"{self.who}_Eye_{'LR'[i]}"], body.hard(p, mv))
        brow = 1340 if self.who == "elder" else 1140
        for k, h in (("Brows", body.hairs[:brow]), ("Beard", body.hairs[brow:])):
            if len(h):
                c = self.obs[f"{self.who}_{k}"].data
                c.attributes["position"].data.foreach_set("vector", body.hard(h.reshape(-1, 3), mv).astype(np.float32).ravel())
                c.update_tag()
        i = min(int(round(t * FPS)), len(self.cloths[0]) - 1)
        for k, p, u, s in zip(("Cloak", "Panel_Front", "Panel_Back"), self.cloths, self.flat, (F.SHEET, F.PANEL, F.PANEL)):
            put(self.obs[f"{self.who}_{k}"], F.fine(p[i].astype(float), u, s)[0])
        for o, part, tie in self.gear:
            if tie == "hand":
                if held:
                    q = part.move(held[0], z=held[1], x=(0.75, -0.6, 0))
                elif self.who == "bearer":
                    g = self.grip(mv, "L")
                    q = part.move((g[0], g[1], g[2] - 0.225), z=(0, 0, 1), x=(0, 1, 0))
                else:
                    g = self.grip(mv, "R")
                    q = part.move((g[0], g[1], 0), z=(0, 0, 1), x=(0.75, -0.6, 0) if self.who == "sentinel" else (1, 0, 0))
            else:
                q = part.move(self.cloths[0][i][tie] + (0, -0.006, 0), z=(0, -1, 0.35), y=(0, 0, 1))
            put(o, q.v)
        self.moves = mv
        return mv


class Prints:
    """The part of the sand that the walker treads: a sheet of its own, set again for each frame."""

    def __init__(self, g, fig):
        self.g, w = g, fig.motion
        (x, y, z, turn), _ = g.place(fig.who)
        c, s = math.cos(turn), math.sin(turn)
        p = np.concatenate([w.feet[e]["p"] for e in "LR"])
        X, Y = x + c * p[:, 0] - s * p[:, 1], y + s * p[:, 0] + c * p[:, 1]
        self.j0, self.i0 = int((X.min() - 0.5 - g.x0) / CELL), int((Y.min() - 0.5 - g.y0) / CELL)
        self.j1, self.i1 = int((X.max() + 0.5 - g.x0) / CELL), int((Y.max() + 0.5 - g.y0) / CELL)
        self.x, self.y, self.c, self.s, self.w = x, y, c, s, w
        self.start = g.G[self.i0:self.i1, self.j0:self.j1].astype(np.float32)
        self.H, self.done = self.start.copy(), 0
        yy, xx = np.mgrid[self.i0:self.i1, self.j0:self.j1]
        self.X, self.Y = g.x0 + xx * CELL, g.y0 + yy * CELL
        self.soft = g.soft[self.i0:self.i1, self.j0:self.j1]

    def at(self, t):
        """Every print left before this moment, and what a sole that drags has pushed aside."""
        g, c, s, w, r = self.g, self.c, self.s, self.w, int(0.30 / CELL)
        end = int(t * W.FINE)
        if end < self.done:
            self.H, self.done = self.start.copy(), 0
        for i in range(self.done, end + 1, 2):
            for e in "LR":
                f = w.feet[e]
                still = i > 2 and np.abs(f["p"][i] - f["p"][i - 2]).max() < 1e-6
                if f["lift"][i] > 0.026 or (still and f["pitch"][i] < 1):
                    if i:
                        continue
                a, b = f["p"][i]
                q = np.radians((1 if e == "L" else -1) * f["turn"][i])
                way = np.array([math.sin(q), -math.cos(q)])
                pit = np.clip(f["pitch"][i] / 25, 0, 1)
                m = np.array([a, b]) - way * 0.062 * (1 - pit)                                               # the heel up, only the front presses
                X, Y = self.x + c * m[0] - s * m[1], self.y + s * m[0] + c * m[1]
                u = np.array([c * way[0] - s * way[1], s * way[0] + c * way[1]])
                i0, j0 = int((Y - g.y0) / CELL) - self.i0, int((X - g.x0) / CELL) - self.j0
                k = (slice(max(i0 - r, 0), i0 + r + 1), slice(max(j0 - r, 0), j0 + r + 1))
                dx, dy = self.X[k] - X, self.Y[k] - Y
                l, t_ = dx * u[0] + dy * u[1], dx * u[1] - dy * u[0]
                rr = np.sqrt(np.maximum(np.abs(l) - 0.092 * (1 - 0.6 * pit), 0) ** 2 + t_ ** 2) / 0.050
                floor = float(g.height(X, Y)) - 0.026 + f["lift"][i]
                hole = np.where(rr < 1.0, floor, floor + (rr - 1) * 0.050 * 0.75)
                cur = self.H[k]
                pushed = np.maximum(cur - hole, 0)
                rim = np.exp(-((rr - 1.6) / 0.38) ** 2) * (rr > 1.12) * (1 + 0.5 * np.clip(l / 0.1, -1, 1.6))
                gain = pushed.sum() / max(rim.sum(), 1e-6)
                cur = np.minimum(cur, hole) + np.minimum(rim * gain, np.maximum(self.soft[k] + 0.021 - cur, 0))
                self.H[k] = cur
        self.done = max(self.done, end + 1 - (end + 1 - self.done) % 2)
        return self.H


def stage(shot, name, a):
    import render_previews as RP
    import sand_shader
    act = ACTS[shot["act"]]
    g = Ground(act)
    for who in shot.get("only", act["who"]):
        F.dressed(who)
    sc, col = g.D.open_desert("FREMEN")
    figs = [Figure(who, act, shot["act"], g, col) for who in shot.get("only", act["who"])]
    D, R = g.D, g.R
    H = g.G.astype(np.float32)
    if shot["act"] != "walk":
        n, Vs, Ts = 0, [], []
        for fig in figs:
            mv = fig.show(0)
            (x, y, z, turn), _ = g.place(fig.who)
            c, s = math.cos(turn), math.sin(turn)
            for q in fig.body.pieces:
                if "Sole" in q[0]:
                    p = fig.body.bend(q[2], q[4], mv) @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1]]) + (x, y, z)
                    Vs.append(p), Ts.append(q[3] + n)
                    n += len(p)
        H = R.drifted(H, R.from_above(np.concatenate(Vs) - (*PLACE, 0.0), np.concatenate(Ts), g.x0 - PLACE[0], g.y0 - PLACE[1], H.shape[1], H.shape[0], CELL, float(np.median(H)) + 0.65), CELL)
        H = g.G + 0.45 * (H - g.G)                                                                     # they have not stood there long
    level = float(np.median(g.G))
    keep, patch = np.ones(H.shape, bool), None
    if shot["act"] == "walk":
        patch = Prints(g, figs[0])
        keep[patch.i0 + 1:patch.i1 - 1, patch.j0 + 1:patch.j1 - 1] = False
    sheets = [R.sheet("Sand_Ground", H, keep, g.x0, g.y0, CELL, (*PLACE, level), sand_calm=1.0)]
    if patch:
        sheets.append(R.sheet("Sand_Trodden", patch.start, np.ones(patch.start.shape, bool), g.x0 + patch.j0 * CELL, g.y0 + patch.i0 * CELL, CELL, (*PLACE, level), sand_calm=1.0))
        patch.object = sheets[-1]
        patch.zero = np.empty(len(patch.object.data.vertices) * 3, np.float32)
        patch.object.data.vertices.foreach_get("co", patch.zero)
        if len(patch.zero) != 3 * patch.start.size:
            raise SystemExit("the sheet of sand has lost points")
    for o in sheets:
        o["sand_displaced"] = 1.0
        o.data.materials.append(sand_shader.build_erg_sand())
        D._uv(o)
        col.objects.link(o)
    here = float(g.height(*g.world((0, 0))))
    put = lambda q: np.array([*g.world(q), here + q[2]])

    if shot["eye"] == "bearer":
        fig = next(f for f in figs if f.who == "bearer")
        (x, y, z, turn), _ = g.place("bearer")
        c, s = math.cos(turn), math.sin(turn)
        T = lambda p: np.array([x + c * p[0] - s * p[1], y + s * p[0] + c * p[1], z + p[2]])
        mv = fig.motion.at(shot["start"] + shot["seconds"])[0]
        eyes = np.mean([fig.body.hard(p, mv).mean(0) for p, _, _ in fig.body.eyes], 0)
        f = mv["head"][0] @ np.array([0, -1.0, 0])
        a_ = math.atan2(f[0], -f[1]) + math.radians(20)
        eye, at = T(eyes + (1.12 * math.sin(a_), -1.12 * math.cos(a_), 0.01)), T(eyes + (0.0, 0, -0.05))
    else:
        eye, at = put(shot["eye"]), put(shot["at"])
    cam = D.camera("CAM_" + name, tuple(eye), tuple(at), shot["lens"], shot["stop"])
    D.light(cam, detail=shot.get("detail", 1.3), **MORNING)
    r, c = sc.render, sc.cycles
    r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.use_persistent_data = "CYCLES", *a.size, 100, True
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = a.samples, True, True, 0.04
    c.max_bounces, c.transparent_max_bounces, c.glossy_bounces, c.volume_bounces, c.sample_clamp_direct = 6, 24, 3, 2, 45.0
    if a.threads:
        r.threads_mode, r.threads = "FIXED", a.threads
    sc.view_settings.exposure = RP.BASE_EXPOSURE + MORNING["exposure"]
    import gc
    gc.collect()
    sc.compositing_node_group = None
    r.image_settings.media_type = "MULTI_LAYER_IMAGE"
    r.image_settings.file_format, r.image_settings.color_depth, r.image_settings.exr_codec = "OPEN_EXR_MULTILAYER", "16", "ZIP"
    sc.view_layers[0].use_pass_z = True
    v = sc.view_settings
    bpy.context.view_layer.update()
    (Path(a.folder) / name / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma, eye=list(cam.matrix_world.translation), axes=[list(q) for q in cam.matrix_world.to_3x3()],
                                                                    lens=cam.data.lens, sun=list(RP.sun_direction()))))
    return sc, g, figs, patch, cam


def framed(sc, cam, points, margin=0.02):
    """Only the part of the picture where something moves: the points and their shadows on the ground."""
    import render_previews as RP
    sun = np.array(RP.sun_direction())
    low = points[:, 2].min() - 0.05
    shade = points - sun * ((points[:, 2] - low) / sun[2])[:, None]
    q = np.concatenate([points, shade, shade - (0, 0, 0.5), shade + (0, 0, 0.3)])
    M = np.array(cam.matrix_world.inverted())
    v = q @ M[:3, :3].T + M[:3, 3]
    v = v[v[:, 2] < -0.1]
    k = cam.data.lens / 36.0
    x, y = 0.5 - v[:, 0] / v[:, 2] * k, 0.5 - v[:, 1] / v[:, 2] * k * sc.render.resolution_x / sc.render.resolution_y
    r = sc.render
    r.use_border = r.use_crop_to_border = True
    r.border_min_x, r.border_max_x = max(x.min() - margin, 0), min(x.max() + margin, 1)
    r.border_min_y, r.border_max_y = max(y.min() - margin, 0), min(y.max() + margin, 1)


def frames(a):
    shot = SHOTS[a.shot]
    folder = Path(a.folder) / a.shot
    folder.mkdir(parents=True, exist_ok=True)
    n = round(shot["seconds"] * FPS)
    first, last = [int(v) for v in a.frames.split("-")] if "-" in a.frames else ([0, n - 1] if a.frames == "all" else [int(a.frames)] * 2)
    todo = [f for f in range(first, min(last, n - 1) + 1, a.step) if not (folder / f"{f:04d}.exr").exists()]
    if not todo:
        return
    sc, g, figs, patch, cam = stage(shot, a.shot, a)
    if not (folder / "plate.exr").exists():                                                     # the desert alone, once
        for fig in figs:
            for o in fig.root.children:
                o.hide_render = True
        sc.render.filepath, was = str(folder / "plate.exr"), sc.cycles.samples
        sc.cycles.samples = 2 * was
        bpy.ops.render.render(write_still=True)
        sc.cycles.samples = was
        for fig in figs:
            for o in fig.root.children:
                o.hide_render = False
        print("plate", a.shot, flush=True)
    for f in todo:
        t0, t, seen = time.time(), shot["start"] + f / FPS, []
        for fig in figs:
            fig.show(t)
            M = np.array(fig.root.matrix_world)
            for o in fig.root.children:
                if o.type == "MESH":
                    co = np.empty(len(o.data.vertices) * 3, np.float32)
                    o.data.vertices.foreach_get("co", co)
                    seen.append(co.reshape(-1, 3)[::17] @ M[:3, :3].T + M[:3, 3])
        if patch:
            co = patch.zero.reshape(-1, 3).copy()
            co[:, 2] += (patch.at(t) - patch.start).ravel()
            patch.object.data.vertices.foreach_set("co", co.ravel())
            patch.object.data.update()
            moved = np.abs(patch.H - patch.start) > 0.002
            seen.append(np.stack([patch.X[moved], patch.Y[moved], patch.H[moved]], 1))
        framed(sc, cam, np.concatenate(seen))
        sc.cycles.seed = f
        sc.render.filepath, t1 = str(folder / "_now.exr"), time.time()
        bpy.ops.render.render(write_still=True)
        r = sc.render
        (folder / f"{f:04d}.json").write_text(json.dumps([r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y]))
        (folder / "_now.exr").rename(folder / f"{f:04d}.exr")
        print("frame", a.shot, f, "%.0f s, %.0f of them to set the figures" % (time.time() - t0, t1 - t0), flush=True)


def _read(file):
    import OpenEXR
    p = {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}
    rgb = next(v for k, v in p.items() if "Combined" in k)
    far = next(v for k, v in p.items() if "Depth" in k or k.endswith(".Z"))
    return rgb[..., :3].astype(np.float32), (far if far.ndim == 2 else far[..., 0]).astype(np.float32)


def film(a):
    """Desert, figures, sand in the wind, tone, sound."""
    from PIL import Image

    import film_tone
    import fremen_air as A
    import fremen_sound as FS
    import wind_fx as X
    folder = Path(a.folder)
    names = a.shot.split(",") if a.shot != "all" else [k for k in ORDER if (folder / k / "plate.exr").exists()]
    T, C, reel, n = None, A.clouds(), None, 0
    ter = X.Terrain(ROOT / "cache" / "erg_hero_height.npy")
    cell = 0.5
    gx, gy = PLACE[0] - 260, PLACE[1] - 260
    xs, ys = np.meshgrid(gx + np.arange(1040) * cell, gy + np.arange(1040) * cell)
    ground = (ter.height(xs, ys), gx, gy, cell)
    pieces = []
    for name in names:
        shot, look = SHOTS[name], json.loads((folder / name / "look.json").read_text())
        T = film_tone.table(look, folder / "tone.npy") if T is None else T
        plate, away = _read(folder / name / "plate.exr")
        h, w, _ = plate.shape
        out_size = tuple(int(v) for v in a.res.split("x"))
        k = look["lens"] / 36.0 * w
        way = math.radians(ACTS[shot["act"]]["way"])
        right = np.array([math.cos(way), -math.sin(way)])
        light = np.percentile(plate[h // 2:].reshape(-1, 3), 65, axis=0) * 0.90
        total = round(shot["seconds"] * FPS)
        done = [f for f in range(total) if (folder / name / f"{f:04d}.exr").exists()]
        only = [int(v) for v in a.frames.split(",")] if a.frames not in ("all", "0-0") else done
        pieces.append((name, shot["act"], shot["start"], len(done) / FPS))
        for f in only:
            px, far = plate.copy(), away.copy()
            x0, x1, y0, y1 = json.loads((folder / name / f"{f:04d}.json").read_text())
            q, z = _read(folder / name / f"{f:04d}.exr")
            j, i = int(round(x0 * w)), int(round((1 - y1) * h))
            i, j = min(max(i, 0), h - q.shape[0]), min(max(j, 0), w - q.shape[1])
            e = np.minimum.outer(np.minimum(np.arange(q.shape[0]) + (99 if i == 0 else 0), np.arange(q.shape[0])[::-1] + (99 if i + q.shape[0] >= h else 0)), np.full(q.shape[1], 1e9))
            e = np.minimum(e, np.minimum(np.arange(q.shape[1]) + (99 if j == 0 else 0), np.arange(q.shape[1])[::-1] + (99 if j + q.shape[1] >= w else 0))[None])
            m = np.clip(e / 14.0, 0, 1)[..., None]
            k_ = (slice(i, i + q.shape[0]), slice(j, j + q.shape[1]))
            px[k_] = px[k_] * (1 - m) + q * m
            far[k_] = z
            t = shot["start"] + f / FPS
            much = float(np.interp(t, *zip(*GUST))) ** 2 * shot.get("sand", 1.6)
            travelled = np.interp(t, np.arange(0, 12, 0.02), np.cumsum(np.interp(np.arange(0, 12, 0.02), *zip(*GUST))) * 0.02)      # faster in a gust, never backwards
            px = A.blown(0.86 * px, far, (look["eye"], look["axes"], k), ground, travelled, much, right * 5.5 + np.array([math.sin(way), math.cos(way)]) * 1.2, look["sun"], light, C)
            s = 1.0 + shot.get("push", 0.05) * W.ease(f / max(total - 1, 1))
            u = Image.fromarray(film_tone.print_(px, T, n))
            cx, cy = shot.get("to", (0.5, 0.45))
            u = u.resize(out_size, Image.LANCZOS, box=((w - w / s) * cx, (h - h / s) * cy, (w - w / s) * cx + w / s, (h - h / s) * cy + h / s))
            if a.frames not in ("all", "0-0"):
                u.save(folder / f"see_{name}_{f:04d}.png")
                continue
            u = np.asarray(u)
            if n < 14:
                u = np.uint8(u * ((n + 1) / 14) ** 1.4)
            reel = reel or film_tone.Reel(a.out, out_size, FPS)
            reel.add(u)
            n += 1
    if reel:
        FS.write(folder / "sound.wav", FS.track(pieces, W.SANDWALK, W.STAFF, GUST))
        print("film", a.out, n, "frames, code", reel.close(folder / "sound.wav"), flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["cloth", "frames", "film"])
    p.add_argument("--shot", default="walk")
    p.add_argument("--who")
    p.add_argument("--again", action="store_true")
    p.add_argument("--frames", default="0-0")
    p.add_argument("--step", type=int, default=1)
    p.add_argument("--res", default="1600x900")
    p.add_argument("--samples", type=int, default=16)
    p.add_argument("--threads", type=int, default=0)
    p.add_argument("--out", default=str(ROOT / "cache" / "films" / "fremen" / "fremen.mp4"))
    p.add_argument("--folder", default=str(ROOT / "cache" / "films" / "fremen"))
    a = p.parse_args()
    a.size = tuple(int(v) for v in a.res.split("x"))
    globals()[a.mode](a)


if __name__ == "__main__":
    main()
