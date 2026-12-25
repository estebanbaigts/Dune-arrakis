"""The film of the sietch: the cliff, the cleft, the court, the door that opens, the hall and its water.

    python film_sietch.py frames --shot hall [--res 1152x648 --samples 14]      what stands still, a few pictures a second (cache/films/sietch/<shot>/s_*.exr)
    python film_sietch.py ways   --shot door                                    where the leaves of the door go from one frame to the next
    python film_sietch.py walker --shot front                                   the one who walks: every frame, only that part of the picture
    python film_sietch.py film   --out FILE [--shot a,b] [--see 0,40]           the frames in between, the sand and the dust in the air, tone, sound

The camera goes slowly and the rock does not move: every other picture is found again from those around it (lib/film_between)."""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402

ROOT, FPS = HERE.parent, 24
# path: (moment 0..1, eye, what it looks at), in the axes of the sietch; every: one picture made out of so many; walker: x, y, turn, moment of his walk at the start
SHOTS = dict(
    mouth=dict(seconds=4.0, every=12, lens=24, path=[(0, (-62, -395, 2.2), (-50, -150, 62)), (1, (-60, -366, 4.6), (-49, -150, 58))], sand=1.5),
    cleft=dict(seconds=4.0, every=12, lens=20, path=[(0, (-50.5, -181.5, 1.55), (-46.5, -160, 3.4)), (1, (-49.9, -180.0, 1.7), (-45.6, -160, 5.0))], walker=(-49.0, -174.6, 190, 0.6)),
    front=dict(seconds=5.0, every=10, lens=15, path=[(0, (7, -41, 1.5), (0.5, 30, 13)), (0.4, (6.4, -39.6, 2.4), (0, 34, 21)), (1, (5, -36, 6.5), (-1, 40, 46))], walker=(3.7, -31.5, 174, 0.5)),
    door=dict(seconds=4.5, every=6, lens=18, path=[(0, (3.6, 40.5, 1.75), (-1.3, 58, 8.6)), (1, (1.4, 45.0, 1.9), (-1.2, 60, 8.0))]),
    hall=dict(seconds=7.0, every=8, lens=18, path=[(0, (9.5, 111, 1.7), (-24, 131, 7.5)), (0.45, (10.5, 104, 4.2), (-14, 136, 13)), (1, (10, 97, 11.5), (-4.5, 140, 21))]),
)
SHUT = (0.35, 3.9)                                                      # seconds: the leaves of the door start, and stop


def count(name):
    return round(SHOTS[name]["seconds"] * FPS)


def made(name):
    n, e = count(name), SHOTS[name]["every"]
    return sorted(set(range(0, n, e)) | {n - 1})


def way(name, f):
    """Eye and aim at frame f: gone into gently, no corner on the way."""
    from scipy.interpolate import PchipInterpolator
    p = SHOTS[name]["path"]
    s = np.clip(f / (count(name) - 1), -0.02, 1.02)
    s = s - 0.07 * math.sin(2 * math.pi * s)
    q = PchipInterpolator([k[0] for k in p], np.array([[*k[1], *k[2]] for k in p], float), extrapolate=True)(s) if len(p) > 2 else np.array([*p[0][1], *p[0][2]]) + s * (np.array([*p[1][1], *p[1][2]], float) - [*p[0][1], *p[0][2]])
    t = f / FPS
    live = 0.012 * np.array([math.sin(1.7 * t), math.sin(2.3 * t + 1), math.sin(1.3 * t + 2)])                      # held, not bolted
    return q[:3] + live, q[3:] + live


def opened(t):
    s = np.clip((t - SHUT[0]) / (SHUT[1] - SHUT[0]), 0, 1) ** 1.3
    return float(s * s * (3 - 2 * s))


def stage(a, crowd=True):
    import bpy

    import build_sietch as BS
    import render_previews as RP
    import sietch_life as V
    import thopter_desert as D
    name = a.shot
    shot = dict(BS.SHOTS[name], path=None)
    V.FILM = name
    sc, col, root, H = BS.stage(shot)
    o = np.array(root.location)
    look = dict(shot["light"])
    cam = D.camera("CAM_Sietch", (0, 0, 0), (0, 1, 0), SHOTS[name]["lens"])

    def aim(f):
        eye, at = way(name, f)
        D.camera("CAM_Sietch", tuple(o + eye), tuple(o + at), SHOTS[name]["lens"])
    aim(count(name) // 3)
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = *a.size, 100
    D.light(cam, detail=a.detail, **look)
    BS.haze(sc, look["vis"])
    r, c = sc.render, sc.cycles
    r.engine, r.use_persistent_data, r.fps = "CYCLES", True, FPS
    c.samples, c.use_denoising, c.use_adaptive_sampling, c.adaptive_threshold = a.samples, True, True, 0.05
    c.max_bounces, c.diffuse_bounces, c.glossy_bounces, c.transparent_max_bounces, c.sample_clamp_direct, c.sample_clamp_indirect = 5, 4, 2, 24, 45.0, 10.0
    sc.view_settings.exposure = RP.BASE_EXPOSURE + look["exposure"]
    sc.compositing_node_group = None
    r.image_settings.media_type = "MULTI_LAYER_IMAGE"
    r.image_settings.file_format, r.image_settings.color_depth, r.image_settings.exr_codec = "OPEN_EXR_MULTILAYER", "16", "ZIP"
    sc.view_layers[0].use_pass_z = True
    if name == "door":
        import sietch_metal as M
        for m, k in ((-1, "L"), (1, "R")):
            ob, rams = bpy.data.objects["door_" + k], [bpy.data.objects[f"door_ram_{k}{q}"] for q in (0, 1)]
            full, size, long = ob.rotation_euler.z, rams[0].scale.x, M.ram_at(m, M.OPEN[k])[2]
            for f in range(-1, count(name) + 1):
                ob.rotation_euler.z = full * opened(f / FPS)
                ob.keyframe_insert("rotation_euler", index=2, frame=f)
                _, way_, l = M.ram_at(m, M.OPEN[k] * opened(f / FPS))
                for q in rams:
                    q.rotation_euler.z, q.scale.x = way_ % (2 * math.pi), size * l / long
                    q.keyframe_insert("rotation_euler", index=2, frame=f)
                    q.keyframe_insert("scale", index=0, frame=f)
    folder = Path(a.folder) / name
    folder.mkdir(parents=True, exist_ok=True)
    v, many = sc.view_settings, {}
    for f in range(-1, count(name) + 1):
        aim(f)
        m = cam.matrix_basis
        many[f] = dict(eye=list(m.translation), axes=[list(q) for q in m.to_3x3()])
    (folder / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma, lens=SHOTS[name]["lens"], sun=list(RP.sun_direction()), level=float(o[2]), cams=many)))
    return sc, col, root, cam, aim, folder


def frames(a):
    import bpy
    t0 = time.time()
    folder = Path(a.folder) / a.shot
    todo = [f for f in (made(a.shot) if a.frames == "all" else [int(v) for v in a.frames.split(",")]) if not (folder / f"s_{f:04d}.exr").exists()]
    if not todo:
        return
    sc, _, _, _, aim, folder = stage(a)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    for f in todo:
        t1 = time.time()
        sc.frame_set(f)
        aim(f)
        sc.cycles.seed = f
        sc.render.filepath = str(folder / "_s.exr")
        bpy.ops.render.render(write_still=True)
        (folder / "_s.exr").rename(folder / f"s_{f:04d}.exr")
        print("frame %s %d: %.0f s" % (a.shot, f, time.time() - t1), flush=True)


def ways(a):
    """The leaves of the door alone, one ray a pixel."""
    import bpy

    import sietch_metal as M
    import sietch_scene as C
    from build_sietch import np as _  # noqa: F401
    folder = Path(a.folder) / a.shot
    look = json.loads((folder / "look.json").read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    root = bpy.data.objects.new("SIETCH", None)
    root.location = (*C.PLACE, look["level"])
    sc.collection.objects.link(root)
    parts, turn = M.door()
    for n in ("door_L", "door_R"):
        p = parts[n]
        me = bpy.data.meshes.new(n)
        F = [q for _m, t, q4 in p.faces for q in (*t.tolist(), *q4.tolist())]
        me.from_pydata(p.v.tolist(), [], F)
        ob = bpy.data.objects.new(n, me)
        ob.parent, ob.location = root, turn[n][0]
        sc.collection.objects.link(ob)
        for f in range(-1, count(a.shot) + 1):
            ob.rotation_euler.z = math.radians(turn[n][1]) * opened(f / FPS)
            ob.keyframe_insert("rotation_euler", index=2, frame=f)
    cam = bpy.data.objects.new("Cam", bpy.data.cameras.new("Cam"))
    sc.collection.objects.link(cam)
    sc.camera, cam.data.lens, cam.data.clip_end = cam, look["lens"], 90000
    from mathutils import Matrix
    cam.rotation_mode = "QUATERNION"
    for f, q in look["cams"].items():
        m = Matrix(q["axes"])
        cam.location, cam.rotation_quaternion = q["eye"], m.to_quaternion()
        cam.keyframe_insert("location", frame=int(f))
        cam.keyframe_insert("rotation_quaternion", frame=int(f))
    r, c, v = sc.render, sc.cycles, sc.view_layers[0]
    r.engine, r.film_transparent, r.use_compositing = "CYCLES", True, False
    r.resolution_x, r.resolution_y, r.resolution_percentage = *a.size, 100
    c.samples, c.use_denoising, c.max_bounces, c.pixel_filter_type, c.filter_width = 1, False, 0, "BOX", 0.01
    v.use_pass_z = v.use_pass_vector = True
    r.image_settings.media_type = "MULTI_LAYER_IMAGE"
    r.image_settings.file_format, r.image_settings.color_depth, r.image_settings.exr_codec = "OPEN_EXR_MULTILAYER", "32", "ZIP"
    for f in made(a.shot):
        sc.frame_set(f)
        r.filepath = str(folder / f"way_{f:04d}.exr")
        bpy.ops.render.render(write_still=True)


class Ground:
    """What film_fremen.Figure asks of the ground: a flat place in the sand."""

    def __init__(self, x, y, z, turn):
        self.q = (x, y, z, math.radians(turn))

    def place(self, who):
        return self.q, lambda a, b: 0.0 * np.asarray(a, float)


def walker(a):
    import bpy

    import film_fremen as FF
    import fremen as F
    import sietch_scene as C
    name, t0 = a.shot, time.time()
    x, y, turn, start = SHOTS[name]["walker"]
    F.dressed("sentinel")
    folder = Path(a.folder) / name
    todo = [f for f in (range(count(name)) if a.frames == "all" else [int(v) for v in a.frames.split(",")]) if not (folder / f"w_{f:04d}.exr").exists()]
    if not todo:
        return
    sc, col, root, cam, aim, folder = stage(a)
    o = np.array(root.location)
    H = np.load(C.CACHE / "sand.npy")
    bpy.context.view_layer.update()
    hit = sc.ray_cast(bpy.context.evaluated_depsgraph_get(), tuple(o + (x, y, float(C.height(H, x, y)[0]) + 1.0)), (0, 0, -1), distance=3.0)
    print("the ground under the walker", hit[0], round(hit[1].z - o[2], 3), hit[4].name if hit[4] else None, flush=True)
    fig = FF.Figure("sentinel", FF.ACTS["walk"], "walk", Ground(o[0] + x, o[1] + y, hit[1].z - 0.022, turn), col)
    for f in todo:
        t1, seen = time.time(), []
        sc.frame_set(f)
        aim(f)
        fig.show(start + f / FPS)
        bpy.context.view_layer.update()
        M = np.array(fig.root.matrix_world)
        for ob in fig.root.children:
            if ob.type == "MESH":
                co = np.empty(len(ob.data.vertices) * 3, np.float32)
                ob.data.vertices.foreach_get("co", co)
                seen.append(co.reshape(-1, 3)[::17] @ M[:3, :3].T + M[:3, 3])
        FF.framed(sc, cam, np.concatenate(seen), 0.03)
        if sc.render.border_max_y - sc.render.border_min_y < 0.035 or sc.render.border_max_x <= sc.render.border_min_x:          # the camera has left him below
            continue
        sc.cycles.seed = f
        sc.render.filepath = str(folder / "_w.exr")
        bpy.ops.render.render(write_still=True)
        r = sc.render
        (folder / f"w_{f:04d}.json").write_text(json.dumps([r.border_min_x, r.border_max_x, r.border_min_y, r.border_max_y]))
        (folder / "_w.exr").rename(folder / f"w_{f:04d}.exr")
        print("walker %s %d: %.0f s" % (name, f, time.time() - t1), flush=True)


def _exr(file):
    import OpenEXR
    return {k: v.pixels for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}


def _read(file):
    p = _exr(file)
    rgb = next(v for k, v in p.items() if "Combined" in k)
    far = next(v for k, v in p.items() if "Depth" in k or k.endswith(".Z"))
    return rgb[..., :3].astype(np.float32), (far if far.ndim == 2 else far[..., 0]).astype(np.float32)


HOT = 33.0                                                              # no lit stone shines as much, only a lamp does


class Lamps:
    """The globes. A pixel at the rim of one holds some of it and some of the wall behind, and can only go one way: it left a ring where the globe was. So they
    are taken out of the full pictures, and laid as round things where they stand in every frame."""

    def __init__(self, still):
        from scipy import ndimage as ni
        seen = []
        for g in still.made:
            px, far = _read(still.folder / f"s_{g:04d}.exr")
            still.h, still.w = far.shape
            eye, right, up, back, lens = still.camera(g)
            l = px.max(-1)
            which, n = ni.label(l > HOT, np.ones((3, 3)))
            for k, w in enumerate(ni.find_objects(which)):
                m = which[w] == k + 1
                if m.sum() > 900:
                    continue
                y, x = (np.mean(q) + w[e].start + 0.5 for e, q in enumerate(np.nonzero(m)))
                z = np.percentile(far[w][m], 20)
                r = np.sqrt(m.sum() / np.pi) * z / lens
                at = eye + (z + r) * ((x - still.w / 2) / lens * right + (still.h / 2 - y) / lens * up - back)
                seen.append((at, r, np.percentile(px[w][m], 70, axis=0), z, g))
        self.all = []
        while seen:
            at = seen[0][0]
            near = [q for q in seen if np.linalg.norm(q[0] - at) < max(0.6, 0.03 * q[3])]
            seen = [q for q in seen if not any(q is p for p in near)]
            if len({q[4] for q in near}) >= 2:
                near.sort(key=lambda q: q[3])
                sure = near[:max(3, len(near) // 2)]                                                 # the closest it was seen from
                self.all.append((np.median([q[0] for q in sure], 0), np.percentile([q[1] for q in sure], 75), np.median([q[2] for q in near], 0)))

    def on(self, camera, w, h):
        """Where they are in a picture: (column, row, radius in pixels, metres, colour)."""
        eye, right, up, back, lens = camera
        for at, r, c in self.all:
            v = at - eye
            z = -(v @ back)
            if z > 0.5:
                x, y, p = w / 2 + lens * (v @ right) / z, h / 2 - lens * (v @ up) / z, lens * r / z
                if -p - 3 < x < w + p + 3 and -p - 3 < y < h + p + 3:
                    yield x, y, p, z, c

    def without(self, px, far, camera):
        from scipy import ndimage as ni
        h, w = far.shape
        l, zone = px.max(-1), np.zeros(far.shape, bool)
        for x, y, p, _, _ in self.on(camera, w, h):
            e = int(p + 4.5)
            zone[max(int(y) - e, 0):max(int(y) + e + 1, 0), max(int(x) - e, 0):max(int(x) + e + 1, 0)] = True
        zone &= ni.binary_dilation(l > HOT, np.ones((3, 3), bool), 3)
        if not zone.any():
            return px, far
        i, j = ni.distance_transform_edt(zone, return_distances=False, return_indices=True)
        wall, behind = ni.uniform_filter(px, (3, 3, 1))[i, j], far[i, j]
        wall = np.stack([np.where(zone, ni.gaussian_filter(np.where(zone, wall[..., e], px[..., e]), 1.5), px[..., e]) for e in range(3)], -1)
        gone = zone & ((l > 1.12 * wall.max(-1)) | (far < 0.95 * behind))
        return np.where(gone[..., None], wall, px), np.where(gone, behind, far)

    def lay(self, px, far, camera):
        h, w = far.shape
        for x, y, p, z, c in self.on(camera, w, h):
            e = p + 2
            a, b, u, v = max(int(y - e), 0), min(int(y + e) + 1, h), max(int(x - e), 0), min(int(x + e) + 1, w)
            if a >= b or u >= v:
                continue
            k = (slice(a, b), slice(u, v))
            m = np.clip(p + 0.5 - np.hypot(np.arange(u, v)[None] + 0.5 - x, np.arange(a, b)[:, None] + 0.5 - y), 0, 1) * min(1, 2 * p) * (far[k] > z - max(0.5, 0.03 * z))
            px[k] = px[k] * (1 - m[..., None]) + c * m[..., None]


class Still:
    """A shot, every frame of it."""

    def __init__(self, folder, name):
        self.folder, self.name, self.kept = folder / name, name, {}
        self.look = json.loads((self.folder / "look.json").read_text())
        self.cams = {int(k): v for k, v in self.look["cams"].items()}
        self.made = sorted(int(q.stem[2:]) for q in self.folder.glob("s_????.exr"))
        self.lamps = Lamps(self)

    def camera(self, f):
        q = self.cams[min(max(f, min(self.cams)), max(self.cams))]
        M = np.array(q["axes"])
        return np.array(q["eye"]), M[:, 0], M[:, 1], M[:, 2], self.look["lens"] / 36.0 * self.w

    def picture(self, f):
        if f not in self.kept:
            px, far = _read(self.folder / f"s_{f:04d}.exr")
            self.h, self.w = far.shape
            px, far = self.lamps.without(px, far, self.camera(f))
            near, N, P = np.full(far.shape, 1e10, np.float32), np.zeros((*far.shape, 2), np.float32), np.zeros((*far.shape, 2), np.float32)
            file = self.folder / f"way_{f:04d}.exr"
            if file.exists():
                p = _exr(file)
                x, y, z, w, near = (next(np.asarray(v, np.float32).reshape(far.shape) for k, v in p.items() if k.endswith(e)) for e in ("Vector.X", "Vector.Y", "Vector.Z", "Vector.W", "Depth.Z"))
                N, P = np.stack([-z, w], -1), np.stack([x, -y], -1)
            self.kept[f] = px, far, near, N, P
        return self.kept[f]

    def at(self, f):
        import film_between
        reach = 1.75 * SHOTS[self.name]["every"]
        use = [g for g in self.made if abs(g - f) < reach]
        self.kept = {g: q for g, q in self.kept.items() if g in use}
        many = {g: self.picture(g) for g in use}
        px, far, _, _ = film_between.between(many, f, self.camera, np.zeros(3), reach, self.look["level"])
        file = self.folder / f"w_{f:04d}.exr"
        if file.exists():
            self.lay(px, far, file)
        return px, far

    def lay(self, px, far, file):
        """The one who walks, and the ground he shades."""
        from scipy.ndimage import gaussian_filter, maximum_filter
        x0, _, _, y1 = json.loads(file.with_suffix(".json").read_text())
        q, z = _read(file)
        i, j = int(round((1 - y1) * self.h)), int(round(x0 * self.w))
        i, j = min(max(i, 0), self.h - z.shape[0]), min(max(j, 0), self.w - z.shape[1])
        k = (slice(i, i + z.shape[0]), slice(j, j + z.shape[1]))
        who = z < far[k] - np.maximum(0.12, 0.02 * far[k])
        m = np.clip(gaussian_filter(maximum_filter(who, 23).astype(np.float32), 5.0) * 1.15, 0, 1)
        e = np.minimum.outer(np.minimum(np.arange(z.shape[0]), np.arange(z.shape[0])[::-1] + (99 if i + z.shape[0] >= self.h else 0)), np.full(z.shape[1], 1e9))
        e = np.minimum(e, np.minimum(np.arange(z.shape[1]) + (99 if j == 0 else 0), np.arange(z.shape[1])[::-1])[None])
        m = (m * np.clip(e / 10.0, 0, 1))[..., None]
        px[k] = px[k] * (1 - m) + q * m
        far[k] = np.where(who, z, far[k])


def film(a):
    from PIL import Image

    import film_tone
    import fremen_air as A
    import sietch_air as SA
    import sietch_scene as C
    import sietch_sound as SS
    from film_sandworm import larger
    folder, size = Path(a.folder), tuple(int(v) for v in a.out_res.split("x"))
    names = a.shot.split(",") if a.shot != "all" else list(SHOTS)
    clouds, reel, n = A.clouds(), None, 0
    H = np.load(C.CACHE / "sand.npy")
    gx, gy, cell = -330.0, -480.0, 1.0
    xs, ys = np.meshgrid(gx + np.arange(560) * cell, gy + np.arange(560) * cell)
    level = json.loads((C.CACHE / "sand.json").read_text())["level"]
    ground = ((C.height(H, xs.ravel(), ys.ravel()).reshape(xs.shape) + level).astype(np.float32), C.PLACE[0] + gx, C.PLACE[1] + gy, cell)
    for name in names:
        s = Still(folder, name)
        T = film_tone.table(s.look, folder / f"tone_{name}.npy")
        dust = SA.Motes(C.PLACE, s.look["level"]) if name == "hall" else None
        for f in [int(v) for v in a.see.split(",")] if a.see else range(count(name)):
            if f >= count(name):
                continue
            px, far = s.at(f)
            q, t = s.cams[f], f / FPS
            k = s.look["lens"] / 36.0 * s.w
            if SHOTS[name].get("sand"):
                light = np.percentile(px[s.h * 3 // 4:].reshape(-1, 3), 65, axis=0) * 0.9
                px = A.blown(0.94 * px, far, (np.array(q["eye"]), np.array(q["axes"]), k), ground, t + 3.0, SHOTS[name]["sand"], np.array([5.5, 1.4]), np.array(s.look["sun"]), light, clouds)
            px, far = larger(px.astype(np.float32), size), larger(far, size)
            s.lamps.lay(px, far, (*s.camera(f)[:4], s.look["lens"] / 36.0 * size[0]))
            if dust:
                px = dust.over(px, far, q, s.look["lens"] / 36.0 * size[0], t)
            u = film_tone.print_(px, T, n)
            if a.see:
                Image.fromarray(u).save(folder / f"see_{name}_{f:04d}.png")
                continue
            if n < 14:
                u = np.uint8(u * ((n + 1) / 14) ** 1.4)
            reel = reel or film_tone.Reel(a.out, size, FPS)
            reel.add(u)
            n += 1
        print(name, "done", flush=True)
    if reel:
        SS.write(folder / "sound.wav", SS.track([(k, count(k) / FPS) for k in names], {k: SHOTS[k]["walker"][3] for k in names if "walker" in SHOTS[k]}, SHUT))
        print("film", a.out, n, "frames, code", reel.close(folder / "sound.wav"), flush=True)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("mode", choices=["frames", "ways", "walker", "film"])
    p.add_argument("--shot", default="all")
    p.add_argument("--frames", default="all")
    p.add_argument("--see")
    p.add_argument("--res", default="1152x648")
    p.add_argument("--out_res", default="1920x1080")
    p.add_argument("--samples", type=int, default=14)
    p.add_argument("--detail", type=float, default=2.5)
    p.add_argument("--folder", default=str(ROOT / "cache" / "films" / "sietch"))
    p.add_argument("--out", default=str(ROOT / "cache" / "films" / "sietch" / "sietch.mp4"))
    a = p.parse_args()
    a.size = tuple(int(v) for v in a.res.split("x"))
    globals()[a.mode](a)


if __name__ == "__main__":
    main()
