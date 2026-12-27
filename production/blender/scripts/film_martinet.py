"""The film of the martinet, in the real dunes of the game (lib/swift_film.py says what happens).

    python film_martinet.py frames --shot wake --out folder [--every 1] [--times 0.5,1.2] [--res 1280x536] [--samples 12]
    python film_martinet.py sound --out folder        # what is heard: the film (film.wav) and each sound by itself

It takes up where it had stopped: a picture that exists is not made again."""
from __future__ import annotations

import argparse
import math
import resource
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import bpy  # noqa: E402
import bmesh  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402
from scipy.ndimage import gaussian_filter1d  # noqa: E402

import swift_film as F  # noqa: E402
import swift_matter  # noqa: E402
import swift_motion as M  # noqa: E402
import swift_shape as W  # noqa: E402

HALF = 0.20 / F.FPS                                                                    # half the time the shutter stays open


class Puffs:
    """Lumps of lifted sand, enough of them for the whole shot; the ones not in use hide."""

    def __init__(self, sc, many, mat):
        me = bpy.data.meshes.new("puff")
        me.from_pydata([(-1, -1, 0), (1, -1, 0), (1, 1, 0), (-1, 1, 0)], [], [(0, 1, 2, 3)])
        me.materials.append(mat)
        self.obs = []
        for i in range(many):
            ob = bpy.data.objects.new("puff", me)
            ob.hide_render, ob.visible_shadow, ob.visible_diffuse = True, False, False
            ob["seed"], ob["age"], ob["thick"], ob["floor"], ob["size"] = float(i), 0.0, 0.0, 0.0, 1.0
            sc.collection.objects.link(ob)
            self.obs.append(ob)

    def show(self, puffs, eye, up):
        """puffs: (who, place, radius, how thick, age, height of the sand there)."""
        puffs = sorted((p for p in puffs if p[3] > 0.012), key=lambda p: -p[3])[:len(self.obs)]
        for i, ob in enumerate(self.obs):
            ob.hide_render = i >= len(puffs)
            if i < len(puffs):
                who, p, r, k, age, floor = puffs[i]
                z = (eye - Vector(p)).normalized()
                x = up.cross(z).normalized()
                ob.matrix_world = Matrix.Translation(p) @ Matrix((x, z.cross(x), z)).transposed().to_4x4() @ Matrix.Diagonal((r * 1.5, r * 1.3, 1, 1))
                ob["seed"], ob["age"], ob["thick"], ob["floor"], ob["size"] = who, age, k, floor, r
                ob.update_tag()


class Set:
    def __init__(self, a):
        import render_previews as RP
        import thopter_desert as D
        import wind_fx
        self.a, self.D = a, D
        self.play, self.long, way, light = F.SHOTS[a.shot]
        self.name = a.shot
        self.terrain = wind_fx.Terrain(D.ROOT / "cache" / "erg_hero_height.npy")
        self.sc, self.col = sc, col = D.open_desert("MARTINET")
        w = self.way = math.radians(way)
        self.ahead, self.right = np.array([math.sin(w), math.cos(w)]), np.array([math.cos(w), -math.sin(w)])
        self.level = self.ground(*F.PLACE)
        self.ship = M.Craft(col, fire=7.0)
        self.prepare()
        self.arms()
        c = self.play(self.long * 0.5)
        eye, look = self.see(c, self.long * 0.5)
        self.cam = D.camera("CAM_Martinet", eye, look, c["lens"], c["stop"])
        light = F.EVENING | light
        flying = c.get("with_us")
        _, power = D.light(self.cam, detail=0 if flying else a.detail, **light)
        if not flying:                                                                    # the sand is cut once for the shot, not for each picture
            fixed = self.cam.copy()
            fixed.data = self.cam.data.copy()
            fixed.name = "CAM_Cut"
            sc.collection.objects.link(fixed)
            sc.cycles.dicing_camera = fixed
        # the light on the dust: where the sun is, seen from here, and what sunlit sand sends back
        az, el = math.radians(light["az"]), math.radians(light["el"])
        sun = self.cam.matrix_world.to_3x3().inverted() @ Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
        k = light.get("dust", 1.0) * power / 75
        self.puffs = Puffs(sc, 90, swift_matter.puff(sun, (10.5 * k, 6.7 * k, 3.7 * k), (4.6 * k, 2.95 * k, 1.75 * k)))
        y = sc.cycles
        r = sc.render
        r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage = "CYCLES", *a.size, 100
        y.samples, y.use_denoising, y.use_adaptive_sampling, y.adaptive_threshold = a.samples, True, True, 0.04
        y.max_bounces, y.transparent_max_bounces, y.glossy_bounces, y.sample_clamp_direct = 5, 48, 3, 45.0
        r.use_persistent_data = True
        sc.view_settings.exposure = RP.BASE_EXPOSURE + light["exposure"]
        r.image_settings.file_format, r.image_settings.color_depth = "PNG", "8"
        r.use_motion_blur, r.motion_blur_shutter = True, 0.4
        sc.frame_set(1)

    # ------------------------------------------------------------ places ---
    def ground(self, x, y):
        return float(self.terrain.height(np.array([x]), np.array([y]))[0])

    def flat(self, q):
        return np.array(F.PLACE) + self.right * q[0] + self.ahead * q[1]

    def base(self, c):
        """The height from which heights are counted: the sand at the start, or, when we fly along, the sand below, its bumps smoothed out."""
        if not c.get("with_us"):
            return self.level
        d = np.linspace(-22, 22, 23)
        go = np.array([math.sin(math.radians(c["turn"])), -math.cos(math.radians(c["turn"]))])
        q = [self.flat(np.array(c["at"][:2]) + go * k) for k in d]
        g = self.terrain.height(np.array([p[0] for p in q]), np.array([p[1] for p in q]))
        return float(np.average(g, weights=np.exp(-(d / 11) ** 2)))

    def root(self, c, t):
        x, y = self.flat(c["at"])
        z = self.base(c) + c["at"][2] + float(np.interp(t, self.times, self.lift))
        R = Matrix.Rotation(-self.way + math.radians(c["turn"]), 4, "Z") @ Matrix.Rotation(math.radians(-c["pitch"]), 4, "X") @ Matrix.Rotation(math.radians(c["bank"]), 4, "Y")
        return Matrix.Translation((x, y, z)) @ R

    def see(self, c, t):
        out = []
        for q in (c["eye"], c["look"]):
            q = np.array(q, float)
            z = self.level + q[2]
            if c.get("with_us"):
                q[:2] += c["at"][:2]
                z = self.base(c) + q[2] + float(np.interp(t, self.times, self.lift)) * 0.7
            x, y = self.flat(q)
            out.append((x, y, z))
        x, y, z = out[0]
        out[0] = (x, y, max(z, self.ground(x, y) + 0.9))
        return out

    def prepare(self):
        """How much higher or lower it must be: feet on the sand, or a wing tip that brushes it."""
        self.times, self.lift = np.array([0.0, 1.0]), np.zeros(2)
        n = int(round(self.long * F.FPS)) + 1
        T = np.arange(n) / F.FPS
        if self.name in ("wake", "leave"):                                                # the soles are 3.2 m below; the body leans
            c = F.SHOTS["leave"][0](0.0)
            m = self.root(c, 0.0)
            sole = []
            for side in (1, -1):
                f = m @ Vector((W.LEGS["stand"][0] * side, W.LEGS["stand"][1] - W.CG, W.LEGS["stand"][2]))
                sole.append(self.ground(f.x, f.y) + 0.07 - f.z)
            self.lift = np.full(2, np.mean(sole))
            print("feet: raised by %.2f m (left %.2f, right %.2f)" % (self.lift[0], *sole), flush=True)
        self.trail = []
        if self.name == "skim":
            over, tips = [], []
            for t in T:
                c = self.play(t)
                P = np.concatenate([V for (part, stuff), heap in W.wing(c["L"]).heaps.items() if part == "hand" and stuff == "blade" for V, *_ in heap])[::7]
                m = np.array(self.root(c, t))
                P = P @ m[:3, :3].T + m[:3, 3]
                h = P[:, 2] - self.terrain.height(P[:, 0], P[:, 1])
                k = int(np.argmin(h))
                over.append(h[k])
                tips.append(P[k])
            k = np.array([self.play(t)["tip"] for t in T])
            self.times = T
            self.lift = gaussian_filter1d((0.10 - np.array(over)) * k + np.maximum(0.6 - np.array(over), 0) * (1 - k), 2.0)
            h = np.array(over) + self.lift
            print("wing tip over the sand: " + " ".join("%.1f" % x for x in h[::6]), flush=True)
            self.trail = [(t, p[:2].copy(), float(max(0.0, 1 - max(x, 0) / 0.9))) for t, p, x in zip(T, tips, h)]

    # -------------------------------------------------------------- sand ---
    def dust(self, c, t):
        rng = np.random.default_rng(11)
        out = []

        def lay(who, q, up, s, k, age):
            z = self.ground(*q)
            out.append((float(who), (*q, z + up), s, k, age, z))

        if c.get("blown") is not None:                                                    # the breath of the turbines, behind it
            back = -np.array([math.sin(math.radians(c["turn"])), -math.cos(math.radians(c["turn"]))])
            for i in range(34):
                born = 0.75 + i * 0.085
                j, r = rng.normal(0, 1, 3), rng.uniform(0.7, 1.3)
                age = t - born
                if 0 < age < 1.6:
                    q = self.flat(back * (4.5 + 6.5 * age ** 0.7 + j[0]) + np.array([-back[1], back[0]]) * j[1] * 1.6)
                    s = (0.5 + 1.5 * age) * r
                    lay(i, q, 0.55 * s, s, 0.55 * min(age / 0.2, 1) * (1 - age / 1.6) ** 1.2, age)
        if c.get("burst") is not None:                                                    # what a stroke of the wings throws outwards
            for k, (born, much, many) in enumerate(((0.0, 1.0, 46), (1.24, 0.45, 24))):
                age = c["burst"] - born
                for i in range(many):
                    a, r, j = math.tau * (i + rng.uniform(0, 0.7)) / many, rng.uniform(0.7, 1.35), rng.uniform(0.7, 1.3)
                    if 0 < age < 2.2:
                        d = 2.0 + (8.5 * j) * (1 - math.exp(-age / 0.45))
                        q = self.flat(np.array([math.cos(a) * d, math.sin(a) * d * 0.9]))
                        s = (0.6 + 2.5 * (1 - math.exp(-age / 0.6))) * r
                        lay(100 * k + i, q, (0.45 + 0.35 * age) * s, s, 1.2 * much * min(age / 0.08, 1) * math.exp(-age / 0.8), age)
        for born, q, much in self.trail:                                                  # the line drawn by the wing tip
            j, r = rng.normal(0, 1, 2), rng.uniform(0.75, 1.3)
            age = t - born
            if age > 0 and much > 0:
                s = (0.45 + 2.6 * age) * r
                lay(born * 24, q + j * 0.10 * s, 0.50 * s, s, 1.2 * much * math.exp(-age / 0.8), age)
        for i, s0 in enumerate(c.get("shots", ())):                                      # where the bolts strike
            for side in (-1, 1):
                j, age = rng.uniform(-1, 1, 3), t - s0 - 0.03
                for m in range(3):
                    if age > 0:
                        q = self.flat(np.array([side * (1.3 + 0.35 * i) + 0.4 * j[0], 0.6 - 0.75 * i + 0.4 * j[1]]))
                        s = (0.16 + 0.10 * m + 0.9 * (1 - math.exp(-age / 0.25))) * 0.62
                        lay(300 + i * 10 + m + 5 * side, q, (0.45 + 0.95 * m * (1 - math.exp(-age / 0.12))) * s * 1.2, s, 1.5 * math.exp(-age / 0.40) * min(age / 0.03, 1), age)
        return out

    # -------------------------------------------------------------- guns ---
    def arms(self):
        me = bpy.data.meshes.new("flash")
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, segments=10, radius1=0.05, radius2=0.004, depth=1.0, matrix=Matrix.Translation((0, 0, 0.5)))
        bm.to_mesh(me)
        bm.free()
        me.materials.append(swift_matter._glow("flash", (1.0, 0.36, 0.07), 130.0, spots=False))
        self.flash = []
        for side in (1, -1):
            for k in range(6):                                                            # a star of five short flames and a long one
                ob = bpy.data.objects.new("flash", me)
                ob.parent = self.ship.root
                ob.location = Vector(W.MUZZLE) * 1.0 if side == 1 else Vector((-W.MUZZLE[0], W.MUZZLE[1], W.MUZZLE[2]))
                a = math.tau * k / 5
                d = Vector((0, -1, 0)) if k == 5 else Vector((math.cos(a), -0.55, math.sin(a)))
                ob.rotation_euler = d.to_track_quat("Z", "Y").to_euler()
                ob["long"] = 1.7 if k == 5 else 0.24
                self.col.objects.link(ob)
                L = None
                if k == 5:
                    L = bpy.data.objects.new("flash_light", bpy.data.lights.new("flash", "POINT"))
                    L.data.color, L.data.shadow_soft_size = (1.0, 0.5, 0.2), 0.15
                    L.parent, L.location = self.ship.root, ob.location + Vector((0, -0.5, 0))
                    self.col.objects.link(L)
                bolt = None
                if k == 5:
                    bolt = bpy.data.objects.new("bolt", me)
                    bolt.scale = (0.42, 0.42, 3.4)
                    self.col.objects.link(bolt)
                self.flash.append((side, ob, L, bolt))

    def fire(self, c, t, root):
        near = [t - s for s in c.get("shots", ()) if 0 <= t - s < 0.09]
        age = min(near) if near else None
        for i, (side, ob, L, bolt) in enumerate(self.flash):
            on = age is not None and age < 0.045
            ob.hide_render = not on
            if on:
                k = (1 - age / 0.06) * (0.8 + 0.4 * abs(math.sin(i * 7.7 + t * 90)))
                ob.scale = ((2.6 if L is not None else 1.7) * k, (2.6 if L is not None else 1.7) * k, ob["long"] * k)
            if L is not None:
                L.data.energy = 9000 * (1 - age / 0.06) if on else 0.0
                far = None if age is None else 260 * age
                bolt.hide_render = far is None or far > 14
                if far is not None:
                    m = root @ ob.location
                    d = (Vector((*self.flat((side * 1.6, -1.0)), self.level - 0.2)) - m).normalized()
                    bolt.location, bolt.rotation_euler = m + d * far, d.to_track_quat("Z", "Y").to_euler()

    # ----------------------------------------------------------- pictures ---
    def frame(self, t):
        a, c, b = (self.play(x) for x in (t - HALF, t, t + HALF))
        A, C, B = (self.root(k, x) for k, x in ((a, t - HALF), (c, t), (b, t + HALF)))
        self.ship.play(dict(L=a["L"], R=a["R"], root=A, fan=a["fan"]), dict(L=b["L"], R=b["R"], root=B, fan=b["fan"]))
        self.ship.glow(**c["glow"])
        views = []
        for k, x in ((a, t - HALF), (b, t + HALF)):
            eye, look = (Vector(p) for p in self.see(k, x))
            turn = (look - eye).to_track_quat("-Z", "Y").to_matrix() @ Matrix.Rotation(math.radians(k.get("tilt", 0)), 3, "Z")
            views.append(Matrix.Translation(eye) @ turn.to_4x4())
        M.moved(self.cam, *views)
        self.cam.data.lens = c["lens"]
        self.cam.data.dof.aperture_fstop = c["stop"]
        nose = C @ Vector((0, -2.4, 0.2))
        self.cam.data.dof.focus_distance = max((nose - views[0].translation).length, 1.0)
        self.puffs.show(self.dust(c, t), views[0].translation, views[0].to_3x3() @ Vector((0, 1, 0)))
        self.fire(c, t, C)
        self.sc.frame_set(1)
        self.sc.view_layers[0].update()


def frames(a):
    t0 = time.time()
    s = Set(a)
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    n = int(round(s.long * F.FPS))
    todo = [int(round(float(x) * F.FPS)) for x in a.times.split(",")] if a.times else range(a.first, n, a.every)
    print("set in %.0f s" % (time.time() - t0), flush=True)
    for i in todo:
        path = out / f"{a.shot}_{i:04d}.png"
        if path.exists() and not a.times:
            continue
        t0 = time.time()
        s.frame(i / F.FPS)
        t1 = time.time()
        s.sc.render.filepath = str(path)
        bpy.ops.render.render(write_still=True)
        print("%s %d: placed in %.1f s, drawn in %.1f s, at most %.1f GB" % (a.shot, i, t1 - t0, time.time() - t1, resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2 ** 20), flush=True)


def sound(a):
    import recordings as R
    import swift_sound as V
    out = Path(a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    R.write(out / "film.wav", V.film(F.SHOTS)[0])
    for name, x in V.singles().items():
        R.write(out / f"{name}.wav", R.peak(x, 0.9))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["frames", "sound"])
    ap.add_argument("--shot", default="wake", choices=list(F.SHOTS))
    ap.add_argument("--res", dest="size", type=lambda s: tuple(map(int, s.split("x"))), default=(1280, 536))
    ap.add_argument("--samples", type=int, default=12)
    ap.add_argument("--detail", type=float, default=3.0)
    ap.add_argument("--every", type=int, default=1)
    ap.add_argument("--first", type=int, default=0)
    ap.add_argument("--times")
    ap.add_argument("--out", required=True)
    globals()[ap.parse_args().what](ap.parse_args())
