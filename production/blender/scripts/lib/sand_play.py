"""The Lame and the Rafale at work, picture after picture: their parts in motion, who rides them, the sand they press, the sand they throw.

lib/sand_ride.py says where everything is; axes and units are the same."""
from __future__ import annotations

import importlib
import math

import bpy
import numpy as np
from mathutils import Matrix, Vector
from scipy.ndimage import gaussian_filter1d

import riding
import sand_parts as S
import swift_matter
import swift_motion as M
from sand_ride import noise

TAU = math.tau
X_, Y_, Z_ = (1, 0, 0), (0, 1, 0), (0, 0, 1)
SUNK = 0.045                                                                               # a machine weighs on the sand
WIND = np.array([0.9, 0.5, 0.0])


def soft(x):
    x = np.clip(x, 0, 1)
    return x * x * (3 - 2 * x)


# ------------------------------------------------------------------ machine ---
class Machine:
    """Built once; its rigid parts turn, what gives way is bent point by point."""

    def __init__(self, sc, kind, nomads=None, fire=1.0):
        self.kind, W = kind, importlib.import_module(kind + "_shape")
        self.W, self.root = W, bpy.data.objects.new(kind.upper(), None)
        sc.collection.objects.link(self.root)
        mats = swift_matter.materials(fire, W.BIG)
        self.power = {k: mats[k].node_tree.nodes["Power"].outputs[0] for k in ("ember", "coal", "gaze")}
        self.full = {k: v.default_value for k, v in self.power.items()}
        self.obs = W.build(W.RIDE).objects(sc.collection, mats, self.root)
        self.rest = {}
        for name in list(W.GIVE) + (["vanes"] if kind == "rafale" else ["bars"]):
            me = self.obs[name].data
            P = np.empty(len(me.vertices) * 3, np.float32)
            me.vertices.foreach_get("co", P)
            self.rest[name] = P.reshape(-1, 3).astype(float)
        self.share = {n: (foot, np.clip(f(*self.rest[n].T), 0, None)) for n, (foot, f) in W.GIVE.items()}
        if kind == "lame":
            self.feet = dict(front=("skate", (0, -1.12), 1.0), rear=("wheel", (0, 1.12), 1.0))
            self.bars = ((0, -0.10, 1.0), W.HEAD)
        else:
            self.feet = {n + s: ("skate_" + n + s, ((1 if s == "L" else -1) * m[0], m[1]), m[2]) for n, m in (("F", W.FRONT), ("B", W.BACK)) for s in "LR"}
            self.bars = ((0, -0.4, 1.0), (0, -0.62, 1.15))
        self.rider = None
        if nomads:
            self.how = dict(W.RIDER)
            self.rider = riding.Rider(nomads, sc, self.how.pop("who"), root=self.root, clip=True)

    def where(self, c):
        k, t = c["shiver"] * 0.0016, c["t"]                                                # a big twin at rest shakes all that it carries
        lift = Matrix.Translation((c["x"] + k * math.sin(t * 83), c["y"], c["z"] - SUNK + k * math.sin(t * 71 + 1) + k * 1.4 * math.sin(t * 29)))
        return lift @ Matrix.Rotation(c["turn"] + c.get("slide", 0.0), 4, "Z") @ Matrix.Rotation(-c["pitch"], 4, "X") @ Matrix.Rotation(c["roll"], 4, "Y")

    def _bent(self, c):
        """The points of all that is not rigid."""
        out = {}
        for n, (foot, k) in self.share.items():
            P = self.rest[n].copy()
            P[:, 2] += k * c["give"][foot]
            out[n] = P
        if self.kind == "lame":
            T = S.spin(self.bars[0], math.degrees(c["bars"]), self.bars[1])
            out["bars"] = out["bars"] @ T[:3, :3].T + T[:3, 3]
        else:                                                                              # the rods follow the pins of the rudders
            a = -1.4 * c["bars"]
            out["vanes"] = self.rest["vanes"] + (-0.14 * math.sin(a), 0.14 * (math.cos(a) - 1), 0)
        return out

    def _rigid(self, c):
        out, steer = {}, math.degrees(c["bars"])
        for f, (name, (x, y), k) in self.feet.items():
            up = Matrix.Translation((0, 0, c["give"][f]))
            if name == "wheel":
                at = Vector(self.W.WHEEL)
                out[name] = up @ Matrix.Translation(at) @ Matrix.Rotation(c["wheel"], 4, "X") @ Matrix.Translation(-at)
                continue
            pin = Vector((x, y, 0.245 * k))
            tilt = Matrix.Translation(pin) @ Matrix.Rotation(-float(np.clip(c["tilt"][f] - c["pitch"], -0.5, 0.5)), 4, "X") @ Matrix.Translation(-pin)
            if self.kind == "lame":
                turn = Matrix(S.spin(self.bars[0], steer, self.bars[1]))
            else:
                turn = Matrix(S.spin(Z_, steer if f[0] == "F" else 0.0, (x, y, 0)))
            out[name] = turn @ up @ tilt
        if self.kind == "rafale":
            out["bars"] = Matrix(S.spin(self.bars[0], steer, self.bars[1]))
            for x, n in ((-0.30, "R"), (0.0, "M"), (0.30, "L")):
                out["vane_" + n] = Matrix(S.spin(Z_, -1.4 * steer, (x, 1.79, 0)))
            hub = Matrix.Translation(Vector(self.W.HUB))
            out["fans"] = hub @ Matrix.Rotation(c["fan"], 4, Vector(self.W.AXIS)) @ hub.inverted()
        return out

    def play(self, a, c, b, glance=0.0):
        """a, c, b: the ride when the shutter opens, in the middle, when it shuts; glance: how far who rides looks to the side, in degrees."""
        for k, out in self.power.items():
            out.default_value = self.full[k] * c["fire"]
        M.moved(self.root, self.where(a), self.where(b))
        A, B = self._rigid(a), self._rigid(b)
        for n in A:
            M.moved(self.obs[n], A[n], B[n])
        P = self._bent(c)
        for n, V in P.items():
            me = self.obs[n].data
            me.vertices.foreach_set("co", V.astype(np.float32).ravel())
            me.update()
        if self.rider:
            how = dict(self.how)
            seat, g = np.array(how.pop("seat")), np.array(how.pop("grip"))
            T = S.spin(self.bars[0], math.degrees(c["bars"]), self.bars[1])
            grips = [T[:3, :3] @ (g * (s, 1, 1)) + T[:3, 3] for s in (1, -1)]
            up, inside = c["hips"], float(np.clip(c["bend"] * c["v"] ** 2 / 9.81, -1, 1))
            seat = seat + (0.10 * inside, -0.25 * up, up)
            how["lean"] = how["lean"] + 34 * up
            how["look"] = how.get("look", 4) - math.degrees(c["pitch"]) * 0.45
            how["twist"] = 22 * inside + glance
            tip = -math.degrees(c["roll"]) * (0.25 if self.kind == "lame" else 0.8) + 6 * inside
            return self.rider.place(seat, g, how.pop("peg"), beat=c["t"] * 24, grips=grips, tip=tip, **how)


# --------------------------------------------------------------------- sand ---
def matter(haze=(0.62, 0.36, 0.215), far=1500.0, sun=(0, 0, 1), glare=(0.75, 0.40, 0.15)):
    """The sand: grains, ripples that the wind draws (not where something has passed), and the air in front of it, brighter towards the sun.
    `worn`: 1 in a trail."""
    t = swift_matter.Matter("sand_run")
    where = (t.n("ShaderNodeNewGeometry"), "Position")
    ray = t.n("ShaderNodeCameraData")
    away = (ray, "View Distance")
    worn = t.n("ShaderNodeAttribute", attribute_name="worn").outputs["Fac"]
    grain = t.noise(where, 420, 3.0, 0.5)
    patch = t.noise(where, 0.35, 4.0, 0.55)
    color = t.mix(t.map_range(grain, 0.30, 0.72), (0.30, 0.165, 0.075), (0.56, 0.35, 0.185))
    color = t.mix(t.math("MULTIPLY", t.map_range(patch, 0.35, 0.70), 0.35), color, (0.36, 0.205, 0.10))
    color = t.mix(t.math("MULTIPLY", worn, 0.30), color, (0.33, 0.185, 0.088))
    # a ripple every 19 cm, across the wind
    turned = t.n("ShaderNodeMapping")
    turned.inputs["Rotation"].default_value = (0, 0, math.radians(110))
    t._feed(turned.inputs["Vector"], where)
    wave = t.n("ShaderNodeTexWave", wave_type="BANDS", bands_direction="X", wave_profile="SAW")
    for k, v in (("Scale", 1.65), ("Distortion", 5.0), ("Detail", 2.0), ("Detail Scale", 0.55), ("Detail Roughness", 0.55)):
        wave.inputs[k].default_value = v
    t.l((turned, 0), wave.inputs["Vector"])
    s = (wave, "Fac")
    crest = t.math("SUBTRACT", t.map_range(s, 0.0, 0.72), t.map_range(s, 0.72, 1.0))
    calm = t.math("MULTIPLY", t.math("SUBTRACT", 1.0, worn), t.map_range(away, 14, 85, 1.0, 0.0))
    calm = t.math("MULTIPLY", calm, t.map_range(t.noise(where, 0.22, 2.0, 0.5), 0.30, 0.62, 0.35, 1.0))
    high = t.math("ADD", t.math("MULTIPLY", t.math("MULTIPLY", crest, calm), 0.013), t.math("MULTIPLY", t.math("MULTIPLY", grain, t.map_range(away, 2, 16, 1.0, 0.0)), 0.0016))
    high = t.math("ADD", high, t.math("MULTIPLY", t.math("MULTIPLY", t.noise(where, 26.0, 3.0, 0.6), worn), 0.010))
    bump = t.n("ShaderNodeBump")
    bump.inputs["Strength"].default_value, bump.inputs["Distance"].default_value = 1.0, 1.0
    t._feed(bump.inputs["Height"], high)
    b = t.n("ShaderNodeBsdfDiffuse")
    b.inputs["Roughness"].default_value = 0.6
    t._feed(b.inputs["Color"], color)
    t.l((bump, 0), b.inputs["Normal"])
    air, m = t.n("ShaderNodeEmission"), t.n("ShaderNodeMixShader")
    into = t.math("MAXIMUM", t.math("MULTIPLY", t.vmath("DOT_PRODUCT", (t.n("ShaderNodeNewGeometry"), "Incoming"), tuple(sun)), -1.0), 0.0)
    t._feed(air.inputs["Color"], t.mix(t.math("POWER", into, 7.0), tuple(haze), tuple(h + g for h, g in zip(haze, glare))))
    t._feed(m.inputs[0], t.math("SUBTRACT", 1.0, t.math("POWER", 2.718, t.math("DIVIDE", away, -far))))
    t.l((b, 0), m.inputs[1]), t.l((air, 0), m.inputs[2])
    t.l((m, 0), (t.n("ShaderNodeOutputMaterial"), "Surface"))
    t.mat.cycles.emission_sampling = "NONE"
    return t.mat


def _steps(inner, outer, fine, growth):
    """0, fine, 2 fine ... then wider and wider."""
    out = list(np.arange(0, inner + fine * 0.5, fine))
    while out[-1] < outer:
        out.append(out[-1] + max(fine, (out[-1] - inner) * growth))
    return np.array(out)


class Sand:
    """The dunes around the way, finely cut where a machine passes, and the trails that its skates and its wheel draw there one after the other."""

    # width, depth, kind of the trail of each foot; how far ahead of its pin a skate starts to press
    TRAILS = dict(lame=dict(front=(0.27, 0.050, "skate", 0.34), rear=(0.31, 0.070, "wheel", 0.10)),
                  rafale={n: (0.27 * k, 0.055, "skate", 0.36 * k) for n, k in (("FL", 1.0), ("FR", 1.0), ("BL", 1.15), ("BR", 1.15))})

    def __init__(self, sc, ground, rides, y0, y1, fine=0.022, along=0.04, half=1.75, sun=(0, 0, 1)):
        """y0, y1: the stretch cut finely (y0 behind, y1 ahead: y0 > y1), half: how far on each side of the way of the first ride."""
        side = _steps(half, 1400.0, fine, 0.055)
        self.u = np.r_[-side[:0:-1], side]
        ends = _steps(0.0, 1400.0, along, 0.07)
        self.y = np.r_[y0 + ends[:0:-1], np.arange(y0, y1, -along), y1 - ends]
        on = np.abs(self.u) <= half + 1e-6
        self.cols = np.flatnonzero(on)
        # the way seen as x for each y; the grid follows it near, forgets it far away
        way = rides[0].way
        px, py = way.at(np.arange(0, way.long, 0.1))
        order = np.argsort(py)
        X0 = np.interp(self.y, py[order], px[order])
        keep = 1 - np.clip((np.abs(self.u) - half - 1.0) / (20 + 5 * np.abs(X0).max()), 0, 1)
        self.X = self.u[None] + X0[:, None] * keep[None]
        self.Y = np.broadcast_to(self.y[:, None], self.X.shape)
        self.Z = ground.height(self.X, self.Y)
        self.mat, self.sc = matter(sun=sun), sc
        self.trails = [self._trail(r, f) for r in rides for f in r.feet]
        # what never moves is one piece; what is pressed is cut in lengths, and only those where something passes are made again
        n, c0, c1 = len(self.y), self.cols[0], self.cols[-1]
        for a, b in ((0, c0 + 1), (c1, len(self.u))):
            self._piece(slice(0, n), slice(a, b))
        fine = np.flatnonzero((self.y <= y0 + 1e-6) & (self.y >= y1 - along))
        cuts = [0, *range(fine[0], fine[-1], 120), fine[-1], n - 1]
        self.lengths = [(slice(a, b + 1), self._piece(slice(a, b + 1), slice(c0, c1 + 1))) for a, b in zip(cuts, cuts[1:]) if b > a]
        self.last = None

    def _piece(self, rows, cols):
        X, Y, Z = (v[rows, cols] for v in (self.X, self.Y, self.Z))
        n, m = X.shape
        i, j = np.meshgrid(np.arange(n - 1), np.arange(m - 1), indexing="ij")
        F = np.stack([i * m + j, (i + 1) * m + j, (i + 1) * m + j + 1, i * m + j + 1], -1).reshape(-1, 4)
        me = bpy.data.meshes.new("sand")
        me.vertices.add(n * m)
        me.vertices.foreach_set("co", np.stack([X, Y, Z], -1).astype(np.float32).ravel())
        me.loops.add(F.size)
        me.loops.foreach_set("vertex_index", F.astype(np.int32).ravel())
        me.polygons.add(len(F))
        me.polygons.foreach_set("loop_start", np.arange(0, F.size, 4, dtype=np.int32))
        me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
        me.update()
        me.attributes.new("worn", "FLOAT", "POINT")
        me.materials.append(self.mat)
        self.sc.collection.objects.link(bpy.data.objects.new("sand", me))
        return me

    def _trail(self, R, f):
        ahead, left, _ = R.feet[f]
        wide, deep, kind, early = self.TRAILS[R.kind][f]
        k = slice(None, None, 8)
        came = np.arange(0, R.s[0] - 0.05, 0.2)                                            # it came from somewhere: its trail begins well before the picture
        lead = lambda v, first: np.r_[np.full(len(came), first), v[k]]
        s, speed = np.r_[came, R.s[k]], lead(R.v, R.v[0])
        x, y = R.way.at(s, ahead, left + R.aside)
        a = np.interp(s, R.way.s, R.way.turn)
        q = np.maximum.accumulate(-y) + np.arange(len(y)) * 1e-7
        row = lambda v: np.interp(-self.y, q, v)
        inside = (-self.y >= q[0]) & (-self.y <= q[-1] + early)
        press = gaussian_filter1d(row(lead(R.press[f], 1.0)), 2.0)
        down = gaussian_filter1d((row(lead(R.over[f], 0.0)) < 0.004).astype(float) * inside, 1.5)
        when = np.interp(-self.y - early, q, lead(R.t, -1.0), left=-1.0, right=1e9)
        slip = row(speed ** 2 * np.interp(s, R.way.s, R.way.bend)) / 9.81                 # + when it is thrown to its right
        X = self.X[:, self.cols]
        Y = self.Y[:, self.cols]
        l = (X - row(x)[:, None]) * np.cos(row(a))[:, None]
        wide = wide * (1 + 0.55 * np.minimum(np.abs(slip), 1.2))[:, None]
        b = (l - 0.010 * noise(Y * 1.3 + 9 * left, 3.0, 11)) / (wide * 0.5)
        weight = np.clip(0.35 + 0.65 * press, 0, 1.9)[:, None] * down[:, None]
        flat = soft((1.22 - np.abs(b)) / 0.30)
        out = np.sign(b) * -np.sign(slip)[:, None]                                         # the outside of the turn
        pile = np.exp(-((np.abs(b) - 1.45) / 0.30) ** 2) * (1 + out * np.minimum(1.5 * np.abs(slip), 0.9)[:, None])
        pile = pile * (0.85 + 0.30 * noise(X * 2.0, Y * 2.2 + 40 * left, 12) + 0.16 * noise(X * 7, Y * 6, 14))
        if kind == "skate":
            floor = -deep * (1 - 0.25 * b ** 2) - 0.020 * np.exp(-(l / 0.022) ** 2)
            crest = deep * 1.10
        else:                                                                              # the steps of the paddles, one every radius times their angle
            w = ((row(s)[:, None] + 0.045 * np.abs(b) ** 1.5) / 0.19) % 1.0
            floor = -deep * (0.55 + 0.75 * np.where(w < 0.7, w / 0.7, (1 - w) / 0.3))
            crest = deep * 0.95
        return dict(when=when, order=float(ahead), flat=(flat * down[:, None]).astype(np.float32), floor=(floor * np.minimum(weight, 1.6)).astype(np.float32),
                    crest=(crest * pile * weight).astype(np.float32), mark=(np.maximum(flat, np.clip(pile, 0, 1)) * down[:, None]).astype(np.float32))

    def play(self, t):
        moving = np.zeros(len(self.y), bool)
        for q in self.trails:
            on = soft((t - q["when"]) / 0.02)
            moving |= (on > 0) if self.last is None else on != soft((self.last - q["when"]) / 0.02)
        self.last = t
        for rows, me in self.lengths:
            if not moving[rows].any():
                continue
            d = np.zeros((rows.stop - rows.start, len(self.cols)), np.float32)
            w = np.zeros_like(d)
            for q in sorted(self.trails, key=lambda q: -q["order"]):                       # the front ones press first
                k = soft((t - q["when"][rows]) / 0.02).astype(np.float32)[:, None]
                d = d * (1 - q["flat"][rows] * k) + (q["floor"][rows] * q["flat"][rows] + q["crest"][rows]) * k
                w = np.maximum(w, q["mark"][rows] * k)
            co = np.stack([self.X[rows][:, self.cols], self.Y[rows][:, self.cols], self.Z[rows][:, self.cols] + d], -1)
            me.vertices.foreach_set("co", co.astype(np.float32).ravel())
            me.attributes["worn"].data.foreach_set("value", w.ravel())
            me.update()


# -------------------------------------------------------------------- spray ---
class Spray:
    """Every grain thrown, known from its birth on: where it leaves, how it flies in the air that slows it, where it falls."""

    def __init__(self, sc, ground, ride, much=1.0, seed=3, size=(0.0015, 0.0042)):
        self.ground, self.ride = ground, ride
        rng = np.random.default_rng(seed)
        heaps = [self._foot(f, rng, much) for f in ride.feet] + ([self._wash(rng, much)] if ride.kind == "rafale" else [])
        self.born, self.P, self.V, self.slow, self.r = (np.concatenate(c) for c in zip(*heaps))
        self.r = size[0] + (size[1] - size[0]) * self.r
        order = np.argsort(self.born)
        self.born, self.P, self.V, self.slow, self.r = (v[order] for v in (self.born, self.P, self.V, self.slow, self.r))
        self.floor = self.ground.height(self.P[:, 0], self.P[:, 1])
        t = swift_matter.Matter("grains")
        a, b, m = t.n("ShaderNodeBsdfDiffuse"), t.n("ShaderNodeBsdfTranslucent"), t.n("ShaderNodeMixShader")
        a.inputs["Color"].default_value, b.inputs["Color"].default_value = (0.50, 0.305, 0.155, 1), (0.66, 0.41, 0.21, 1)
        m.inputs[0].default_value = 0.45
        t.l((a, 0), m.inputs[1]), t.l((b, 0), m.inputs[2])
        t.l((m, 0), (t.n("ShaderNodeOutputMaterial"), "Surface"))
        self.mat, self.ob, self.sc = t.mat, None, sc
        print("%d grains" % len(self.born), flush=True)

    def _foot(self, f, rng, much):
        """What one foot throws: a skate opens two sheets like a prow, the outside one much larger in a turn; the wheel throws a plume behind; a landing bursts."""
        R = self.ride
        ahead, left, _ = R.feet[f]
        t, v = R.t, R.v
        slip = np.interp(R.s, R.way.s, R.way.bend) * v ** 2 / 9.81
        press = np.clip(R.press[f], 0, 9) * (R.over[f] < 0.01)
        hit = np.clip(press - 2.2, 0, 5)
        if R.kind == "lame" and f == "rear":
            extra = np.maximum(np.gradient(R.wheel, t) * R.K["wheel"] - v, 0)
            rate = 100000 * (0.25 + 0.20 * np.clip(extra, 0, 8) + 0.6 * np.abs(slip)) * np.clip(press, 0, 2) * np.clip(v / 9 + extra / 5, 0, 1.4) + 150000 * hit
        else:
            rate = 70000 * (0.35 + 2.4 * np.abs(slip) + 1.3 * np.clip(-R.push / 7, 0, 1.2)) * np.clip(press, 0, 2) * np.clip(v / 11, 0, 1.4) ** 1.5 + 115000 * hit
        high = R.over[f] > 0.01                                                            # once in the air, what it had picked up runs off it
        since = t - np.maximum.accumulate(np.where(high, 0.0, t))
        rate = np.where(high, 30000 * np.exp(-since / 0.28), rate)
        total = np.r_[0, np.cumsum(rate[1:]) * (t[1] - t[0])] * much
        n = int(total[-1])
        k = np.interp(np.sort(rng.uniform(0, total[-1], n)), total, t)
        i = np.clip((k * len(t) / t[-1]).astype(int), 0, len(t) - 1)
        at = lambda q: q[i]
        s, vk, sl, hk = np.interp(k, t, R.s), at(v), at(slip), at(hit)
        a = np.interp(s, R.way.s, R.way.turn)
        go, lf = np.stack([np.sin(a), -np.cos(a), 0 * a], -1), np.stack([np.cos(a), np.sin(a), 0 * a], -1)
        side = np.where(rng.uniform(size=n) < 0.5 - 0.42 * np.clip(sl * 2.2, -1, 1), 1.0, -1.0)        # it goes out of the turn: to the right when it bends to the left
        q, u = rng.uniform(size=n), rng.normal(size=(n, 3))
        strong = rng.uniform(0.25, 1.0, n) ** 1.3
        if R.kind == "lame" and f == "rear":                                               # carried up by the paddles, let go behind
            th = np.radians(np.clip(rng.gamma(2.2, 11, n), 3, 78))
            rim = vk + np.maximum(at(np.gradient(R.wheel, t) * R.K["wheel"]) - vk, 0)
            back, up = 0.55 * np.sin(th), 0.55 * (1 - np.cos(th))
            x, y = R.way.at(s, ahead - back, left + R.aside)
            P = np.stack([x, y, 0 * x], -1) + lf * (rng.uniform(-0.15, 0.15, n))[:, None]
            up0 = up
            V = go * (vk - rim * np.cos(th) * 0.92)[:, None] + Z_ * (rim * np.sin(th) * (0.35 + 0.55 * strong))[:, None] + lf * (0.55 * u[:, 0] - sl * 2.2 * strong)[:, None]
        else:
            fore = rng.uniform(-0.25, 0.40, n)
            wide = 0.135 * (1 + 0.3 * rng.uniform(size=n))
            x, y = R.way.at(s, ahead + fore, left + R.aside)
            P = np.stack([x, y, 0 * x], -1) + lf * (side * wide)[:, None]
            up0 = np.full(n, 0.01)
            open_ = vk * (0.05 + 0.13 * strong * (1 + 2.4 * np.minimum(np.abs(sl), 1.0)))
            V = go * (vk * (0.30 + 0.30 * strong))[:, None] + lf * (side * open_)[:, None] + Z_ * (open_ * (0.45 + 0.75 * q) + 0.25)[:, None]
        burst = rng.uniform(size=n) < hk * 0.35                                            # where it comes down hard, sand leaves all around
        w = rng.uniform(0, TAU, n)
        B = go * (vk * 0.45 + 2.6 * strong * np.cos(w))[:, None] + lf * (3.4 * strong * np.sin(w))[:, None] + Z_ * (1.0 + 3.4 * strong * q)[:, None]
        V = np.where(burst[:, None], B, V) + u * (0.06 * vk + 0.08)[:, None] * (0.35, 0.35, 0.25)
        up = at(high)[:, None]
        V = np.where(up, go * (0.80 * vk)[:, None] + u * (0.5, 0.5, 0.3), V)
        P[:, 2] = self.ground.height(P[:, 0], P[:, 1]) + up0 + at(R.over[f]) + 0.10 * at(high)
        fine = rng.uniform(size=n)
        return k, P, V, 0.16 + 1.0 * fine ** 2, fine                                       # fine sand is slowed at once, coarse sand flies

    def _wash(self, rng, much):
        """What the turbine blows away from the ground behind it."""
        R, t = self.ride, self.ride.t
        rate = 190000 * R.gale ** 3 * np.clip(1.15 - R.v / 13, 0.06, 1) * much
        total = np.r_[0, np.cumsum(rate[1:]) * (t[1] - t[0])]
        n = int(total[-1])
        k = np.interp(np.sort(rng.uniform(0, total[-1], n)), total, t)
        s, v, gale = np.interp(k, t, R.s), np.interp(k, t, R.v), np.interp(k, t, R.gale)
        a = np.interp(s, R.way.s, R.way.turn)
        go, lf = np.stack([np.sin(a), -np.cos(a), 0 * a], -1), np.stack([np.cos(a), np.sin(a), 0 * a], -1)
        far, wide, strong = 1.9 + rng.gamma(2.0, 0.75, n), rng.normal(0, 0.42, n), rng.uniform(0.2, 1.0, n)
        x, y = R.way.at(s, -far, wide * (1 + 0.25 * far) + R.aside)
        P = np.stack([x, y, self.ground.height(x, y) + 0.01], -1)
        V = go * (v * 0.15 - gale * (3.0 + 7.5 * strong))[:, None] + lf * (wide * 2.6 + 0.5 * rng.normal(size=n))[:, None] + np.array(Z_) * (gale * (0.4 + 2.2 * strong * rng.uniform(size=n)))[:, None]
        fine = rng.uniform(size=n)
        return k, P, V, 0.22 + 0.9 * fine ** 2, fine * 0.8

    def play(self, t, eye):
        """eye: where the camera is; the grains that pass right before it are finer, or they would look like gravel."""
        a = slice(np.searchsorted(self.born, t - 3.0), np.searchsorted(self.born, t))
        age, s = (t - self.born[a])[:, None], self.slow[a][:, None]
        end = WIND + np.array([0, 0, -9.81]) * s
        e = np.exp(-age / s)
        P = self.P[a] + end * age + (self.V[a] - end) * s * (1 - e)
        V = end + (self.V[a] - end) * e
        g = self.ground.height(P[:, 0], P[:, 1])
        fall = P[:, 2] < g
        r = self.r[a] * np.where(age[:, 0] > 0.5, np.clip(1.6 - age[:, 0] / 2.2, 0.2, 1), 1)
        rest = fall & (np.arange(a.start, a.stop) % 30 == 0) & (self.slow[a] > 0.75)        # a few coarse grains stay where they fell, for a while
        P[:, 2] = np.where(rest, g + 0.001, P[:, 2])
        V[fall] = 0
        keep = ~fall | rest
        P, V, r = P[keep], V[keep], r[keep]
        r = r * np.clip(np.linalg.norm(P - np.asarray(eye), axis=1) / 4.5, 0.30, 1.0)
        if self.ob:
            old = self.ob.data
            bpy.data.objects.remove(self.ob)
            bpy.data.pointclouds.remove(old)
        c = bpy.data.pointclouds.new("grains")
        c.resize(max(len(P), 1))
        for name, kind, field, v in (("position", "FLOAT_VECTOR", "vector", P), ("radius", "FLOAT", "value", r), ("velocity", "FLOAT_VECTOR", "vector", V)):
            at = c.attributes.get(name) or c.attributes.new(name, kind, "POINT")
            if len(P):
                at.data.foreach_set(field, v.astype(np.float32).ravel())
        c.materials.append(self.mat)
        self.ob = bpy.data.objects.new("grains", c)
        self.sc.collection.objects.link(self.ob)
        return len(P)

    def haze(self, t, seed=5):
        """The finest dust, in soft lumps: (who, place, radius, how thick, age, height of the sand there)."""
        R, out = self.ride, []
        every = 0.045
        for f, (ahead, left, _) in R.feet.items():
            slip = np.interp(R.s, R.way.s, R.way.bend) * R.v ** 2 / 9.81
            for i in range(max(int((t - 1.5) / every), 0), int(t / every)):
                born = i * every
                rng = np.random.default_rng([seed, i, sum(map(ord, f))])
                j = min(int(born * len(R.t) / R.t[-1]), len(R.t) - 1)
                age, press = t - born, min(R.press[f][j], 6.0) if R.over[f][j] < 0.01 else 0.0
                wheel = R.kind == "lame" and f == "rear"
                much = press * (0.10 + 0.5 * abs(slip[j]) + (0.16 if wheel else 0) + 0.12 * max(press - 2, 0)) * min(R.v[j] / 10, 1.3)
                much *= 1.0 if R.kind == "lame" else 0.55
                if much < 0.02:
                    continue
                n = rng.normal(0, 1, 3)
                s = (0.16 + (0.75 if wheel else 0.55) * age ** 0.7) * rng.uniform(0.75, 1.3)
                x, y = R.way.at(R.s[j] + 0.25 * R.v[j] * (1 - math.exp(-age / 0.3)), ahead, left + R.aside - slip[j] * 0.8 * (1 - math.exp(-age / 0.4)))
                x, y = float(x) + WIND[0] * age * 0.7 + 0.12 * n[0] * s, float(y) + WIND[1] * age * 0.7 + 0.12 * n[1] * s
                z = float(self.ground.height(np.array([x]), np.array([y]))[0])
                k = min(much, 1.1) * min(age / 0.06, 1) * math.exp(-age / 0.55)
                out.append((float(i * 7 + ord(f[-1])), (x, y, z + (0.42 + 0.35 * age) * s), s, k, age, z))
        if R.kind == "rafale":                                                             # the breath of the turbine
            for i in range(max(int((t - 1.9) / 0.05), 0), int(t / 0.05)):
                born = i * 0.05
                j = min(int(born * len(R.t) / R.t[-1]), len(R.t) - 1)
                much, age, n = R.gale[j] ** 3 * float(np.clip(1.1 - R.v[j] / 11, 0, 1)), t - born, np.random.default_rng([seed, i, 9]).normal(0, 1, 4)
                if much < 0.03:
                    continue
                far = 2.2 + 0.7 * abs(n[3]) + 7.0 * R.gale[j] * (1 - math.exp(-age / 0.9))
                x, y = R.way.at(R.s[j], -far, R.aside + n[0] * 0.28 * (1 + 0.35 * far))
                s = (0.35 + 1.35 * age ** 0.8) * (1 + 0.16 * n[1])
                z = float(self.ground.height(np.array([x]), np.array([y]))[0])
                out.append((float(i * 7 + 3), (float(x), float(y), z + (0.45 + 0.30 * age) * s), s, 0.85 * much * min(age / 0.15, 1) * math.exp(-age / 0.8), age, z))
        return out
