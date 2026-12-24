"""What the spice harvester throws in the air, grain by grain. Plain numpy and numba, no Blender (but once, to know the room that the machine takes: body()).

Its six pipes blow away the sand that holds no spice: the coarse part of it rains down behind in curtains, the fine part goes with the wind. The crown and the
chains throw what they break out of the crust, the belts lift sand and let it run. The air is a fluid on a grid, as for the worm (lib/sand_burst), and flows
round the machine; the light and the picture are those of the worm too (lib/sand_light, lib/sand_dust).

Those were made for a cloud a thousand metres high. This one is eight times smaller, so everything here is counted in eighths of a metre: x ahead of the machine,
y to its left, z up; it goes along x. The middle is BACK metres behind the place where the machine stands at the first second of the film, and SIDE metres to its left: there the plume goes."""
from __future__ import annotations

import math
from collections import defaultdict
from pathlib import Path

import numba as nb
import numpy as np
from scipy.ndimage import minimum_filter1d, uniform_filter1d

import harvester_head as D
import harvester_motion as K
import harvester_plan as P
import harvester_tracks as TK
import sand_burst as B
import sand_dust as SD
from rock import noise

S = 8.0                                                                # what a metre counts for here
BACK, SIDE = 20.0, 48.0                                                # metres
HALF, HIGH, LIFE = 1100.0, 900.0, 1.35                                 # LIFE: seconds that a pattern of folds lasts
G = 9.81 * S
WIND, HOT, HOT_DUST = 4.5, 8.0, 180.0                                  # metres a second, ten metres above the sand; how fast hot dust starts to rise, metres a second each second; as thick as this
CACHE = Path(__file__).resolve().parents[2] / "cache" / "harvester"
unit = lambda v: np.asarray(v, float) / np.linalg.norm(v)
# from the plan of the machine (left, back, up; units of five metres) to metres ahead, left, up
metres = lambda q: np.stack([-np.asarray(q, float)[..., 1], np.asarray(q, float)[..., 0], np.asarray(q, float)[..., 2]], -1) * P.UNIT


def axes(place, ground, yaw):
    """From the desert to here: f(points), f(directions, True)."""
    a = math.radians(yaw)
    M = np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]])
    o = np.array([*np.asarray(place, float)[:2], ground]) + M.T @ np.array([-BACK, SIDE, 0])
    return lambda v, vector=False: (np.asarray(v, float) @ M.T) if vector else (np.asarray(v, float) - o) @ M.T * S


# ----------------------------------------------------------- the machine in the air ---
def body():
    """Metres to the machine, for every metre around it: (distances, the first of these points)."""
    file = CACHE / "body.npz"
    if not file.exists():
        _measure(file)
    q = np.load(file)
    return q["far"], q["first"]


def _measure(file):
    """From the machine itself, at work, by Blender."""
    import bpy
    from scipy import ndimage

    import build_harvester as H
    import harvester_rig as R
    bpy.ops.wm.read_factory_settings(use_empty=True)
    root, rig, obs = H.assemble(defaultdict(lambda: None), bpy.context.scene.collection)
    R.pose(rig, H.AT_WORK)
    deps, rng, some = bpy.context.evaluated_depsgraph_get(), np.random.default_rng(1), []
    for ob in obs.values():
        e = ob.evaluated_get(deps)
        me = e.to_mesh()
        me.calc_loop_triangles()
        v, t = np.empty(3 * len(me.vertices), np.float32), np.empty(3 * len(me.loop_triangles), np.int32)
        me.vertices.foreach_get("co", v)
        me.loop_triangles.foreach_get("vertices", t)
        M = np.array(e.matrix_world)
        v = (v.reshape(-1, 3) @ M[:3, :3].T + M[:3, 3])
        a, b, c = v[t.reshape(-1, 3)].transpose(1, 0, 2)
        area = 0.5 * np.linalg.norm(np.cross(b - a, c - a), axis=1)
        k = np.repeat(np.arange(len(a)), rng.poisson(np.minimum(area * 5, 4000)))              # five points on each square metre
        r = rng.random((len(k), 2))
        r = np.where(r.sum(1, keepdims=True) > 1, 1 - r, r)
        some.append(a[k] + (b - a)[k] * r[:, :1] + (c - a)[k] * r[:, 1:])
        e.to_mesh_clear()
    q = np.concatenate(some)
    q = np.stack([-q[:, 1], q[:, 0], q[:, 2]], 1)                                              # ahead, left, up
    first = np.floor(q.min(0)) - 12.0
    first[2] = -6.0
    room = np.zeros((np.ceil(q.max(0) - first) + 13).astype(int), bool)
    room[tuple(np.clip(np.round(q - first).astype(int), 0, np.array(room.shape) - 1).T)] = True
    room = ndimage.binary_closing(room, iterations=1)
    for axis in range(3):                                                                    # the hull is hollow: it is filled slice by slice
        for i in range(room.shape[axis]):
            k = [slice(None)] * 3
            k[axis] = i
            room[tuple(k)] = ndimage.binary_fill_holes(room[tuple(k)])
    far = ndimage.distance_transform_edt(~room) - ndimage.distance_transform_edt(room)
    file.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(file, far=far.astype(np.float32), first=first)


# --------------------------------------------------------------------- the grains ---
@nb.njit(parallel=True, fastmath=True, cache=True)
def _hold(x, v, vt, m, n, dt, x0, cell, shape, T=4):
    """What the grains give to the air: how much of them holds on to it, and the push they bring."""
    X, Y, Z = shape
    out = np.zeros((T, 4, X, Y, Z), np.float32)
    for t in nb.prange(T):
        for q in range(n * t // T, n * (t + 1) // T):
            if vt[q] <= 0 or m[q] <= 0:
                continue
            a, b, c = (x[q, 0] - x0[0]) / cell, (x[q, 1] - x0[1]) / cell, (x[q, 2] - x0[2]) / cell
            i, j, l = int(a), int(b), int(c)
            if a < 0 or b < 0 or c < 0 or i > X - 2 or j > Y - 2 or l > Z - 2:
                continue
            f, g, h = a - i, b - j, c - l
            k = dt * G / vt[q]
            w = m[q] * k / (1 + k)
            for p in range(8):
                s = w * (f if p & 1 else 1 - f) * (g if p & 2 else 1 - g) * (h if p & 4 else 1 - h)
                I, J, L = i + (p & 1), j + ((p >> 1) & 1), l + (p >> 2)
                out[t, 0, I, J, L] += s
                for e in range(3):
                    out[t, e + 1, I, J, L] += s * v[q, e]
    for i in nb.prange(X):
        for t in range(1, T):
            out[0, :, i] += out[t, :, i]
    return out[0]


@nb.njit(parallel=True, fastmath=True, cache=True)
def _fly(x, v, vt, own, n, u, vv, w, whirl, far, x1, cell1, go, dt, t, x0, cell, edge, touch):
    """One step for every grain. far: distance to the machine, which goes ahead at `go`. Those that touch the ground are marked 1, those that leave 2."""
    for q in nb.prange(n):
        if vt[q] <= 0:
            continue
        a, b, c = (x[q, 0] - x0[0]) / cell, (x[q, 1] - x0[1]) / cell, (x[q, 2] - x0[2]) / cell
        U, V, Wz, s = B._at(u, a, b, c), B._at(vv, a, b, c), B._at(w, a, b, c), B._at(whirl, a, b, c)
        r = B._rough(x[q, 0] + 1.5 * own[q], x[q, 1] - 1.5 * own[q], x[q, 2], t)                # neighbours go together: threads and folds
        k = dt * G / vt[q]
        gust = 0.30 * s * min(1.0, 14.0 / vt[q] + 0.10)
        v[q, 0] = (v[q, 0] + k * (U + gust * r[0])) / (1 + k)
        v[q, 1] = (v[q, 1] + k * (V + gust * r[1])) / (1 + k)
        v[q, 2] = (v[q, 2] - G * dt + k * (Wz + gust * r[2])) / (1 + k)
        for e in range(3):
            x[q, e] += v[q, e] * dt
        a, b, c = (x[q, 0] - x1[0]) / cell1, (x[q, 1] - x1[1]) / cell1, (x[q, 2] - x1[2]) / cell1
        if 0 < a < far.shape[0] - 1 and 0 < b < far.shape[1] - 1 and c < far.shape[2] - 1 and vt[q] < 14:        # the dust goes round the machine; what is heavy is thrown clear of it
            d = B._at(far, a, b, c)
            if d < 0:
                h = 0.5
                g0, g1, g2 = B._at(far, a + h, b, c) - B._at(far, a - h, b, c), B._at(far, a, b + h, c) - B._at(far, a, b - h, c), B._at(far, a, b, c + h) - B._at(far, a, b, c - h)
                l = 1.0 / np.sqrt(g0 * g0 + g1 * g1 + g2 * g2 + 1e-9)
                push = min(-d, 0.5) * cell1 * l
                x[q, 0] += g0 * push
                x[q, 1] += g1 * push
                x[q, 2] += g2 * push
                v[q, 0] += (go - v[q, 0]) * min(4 * dt, 1.0)
        if x[q, 2] < 0:
            x[q, 2] = 0.3
            touch[q] = 1
        elif abs(x[q, 0]) > edge or abs(x[q, 1]) > edge:
            touch[q] = 2


class Pipe:
    def __init__(self, k, side, seed):
        base, way, long, r = P.PIPES[k]
        d = unit(way)
        self.mouth, self.way, self.r = metres((np.array(base) + d * long) * (side, 1, 1)) * S, unit(metres(d * (side, 1, 1))), 0.86 * r * P.UNIT * S
        g = np.random.default_rng(seed)
        self.beat, self.phase, self.slow = g.uniform(0.62, 0.95), g.random(), g.uniform(0, 100)

    def speed(self, t):
        """Of what it throws, metres a second."""
        return 15.0 + 12.0 * self.force(t)

    def force(self, t):
        """It breathes like a beast: 0.35 .. 1.25."""
        p = (t * self.beat + self.phase) % 1.0
        puff = math.exp(-((p - 0.22) / 0.16) ** 2)
        return 0.38 + 0.62 * puff + 0.28 * math.sin(0.61 * t + self.slow) * math.sin(0.23 * t + 2 * self.slow)


def pipes():
    return [Pipe(k, m, 10 * k + m + 2) for k in range(len(P.PIPES)) for m in (1, -1)]


class NoBlocks:
    """The worm tears blocks from the crust; the harvester does not."""
    alive, fell = np.zeros(1, bool), []


class Plume:
    """step() brings the sand to the next moment, from `start` seconds before the film. What sand_light needs: x, v, vt, area, size, own, tint, n and the air."""
    CLEAR = -9.0                                                        # sand_light asks for the moment of the worm's blow: there is none here

    def __init__(self, start=-26.0, many=1.0, cell=14.0, seed=5, stops=None, room=4_200_000):
        """many: how finely the sand is cut."""
        self.clock, self.stops, self.fine, self.cell, self.rng = start, stops, many, cell, np.random.default_rng(seed)
        self.t, self.hole = self.CLEAR, np.array([0.0, 0.0, 1.0, 1.0])
        n = int(2 * HALF / cell)
        self.shape = (n, n, int(HIGH / cell))
        self.x0 = np.array([-HALF + cell / 2, -HALF + cell / 2, cell / 2])
        self.here = np.stack(np.meshgrid(*(self.x0[e] + cell * np.arange(self.shape[e]) for e in range(3)), indexing="ij")).astype(np.float32)
        self.birth, self.laid, self.shift = [self.here.copy(), self.here.copy()], [start, start - 0.5 * LIFE], self.rng.uniform(0, 500, (2, 3))
        self.lap, self.many, self.n, self.free = B.spread(self.shape), room, 0, np.zeros(0, np.int64)
        self.x, self.v = np.zeros((room, 3), np.float32), np.zeros((room, 3), np.float32)
        self.vt, self.m, self.area, self.size, self.own, self.tint = (np.zeros(room, np.float32) for _ in range(6))
        self.blocks = NoBlocks()
        far, first = body()
        self.D, self.first, self.cell1 = (far * S).astype(np.float32), first * S + (BACK * S, -SIDE * S, 0), S
        high = np.maximum(self.here[2, 0, 0] / S, 0.3)
        w = WIND * np.log(high / 0.003) / math.log(10 / 0.003) * S
        self.steady = np.array(self.wind())[:, None] * w                                       # the wind far from the machine, layer by layer
        self.u = [np.broadcast_to(self.steady[e], self.shape).astype(np.float32).copy() for e in range(2)] + [np.zeros(self.shape, np.float32)]
        self.pipes, self.spots = pipes(), self.rng.random((len(P.LEGS), 2, 2, 7, 2))
        line, long = D.chain_path()
        way = unit_rows(np.roll(line, -1, 0) - np.roll(line, 1, 0))
        self.line, self.along, self.long = metres(line) * S, metres(way) / P.UNIT, long * P.UNIT
        self.place()

    @staticmethod
    def wind():
        """Which way it blows, ahead and to the left of the machine: towards the east (arrakis_layout.WIND_DIR), and the machine heads for the south-west."""
        import arrakis_layout as L
        from film_harvester import YAW
        a = math.radians(YAW)
        return L.WIND_DIR[0] * math.cos(a) + L.WIND_DIR[1] * math.sin(a), -L.WIND_DIR[0] * math.sin(a) + L.WIND_DIR[1] * math.cos(a)

    def place(self):
        self.run = K.run(self.clock, self.stops) * S
        self.x1 = self.first + (self.run, 0, 0)

    def at(self, q):
        """From the machine to here."""
        return np.asarray(q) + (self.run + BACK * S, -SIDE * S, 0)

    @property
    def works(self):
        """1: it works; 0: it has stopped."""
        return 1.0 if self.stops is None else 1 - K.smooth(self.stops, self.stops + 1.6, self.clock)

    @property
    def age(self):
        return (self.clock - np.array(self.laid)) / LIFE

    # ....................................................................... new sand
    def add(self, x, v, vt, m, area, size, tint):
        n = len(x)
        if n == 0:
            return
        i = self.free[:n]
        self.free = self.free[len(i):]
        fresh = min(n - len(i), self.many - self.n)
        i = np.concatenate([i, np.arange(self.n, self.n + fresh)])
        self.n += fresh
        n = len(i)
        for a, b in ((self.x, x), (self.v, v), (self.vt, vt), (self.m, m), (self.area, area), (self.size, size), (self.tint, tint)):
            a[i] = np.broadcast_to(b, (len(x), *a.shape[1:]))[:n]
        self.own[i] = self.rng.random(n)

    def dust(self, n, stops, tint):
        """n grains of dust that stop `stops` square metres of light in all. Returns fall speed, mass, area, size, tint."""
        g = self.rng
        a = stops * S * S / max(n, 1)
        return np.exp(g.normal(np.log(0.24 * S), 0.5, n)), np.full(n, 0.10 * a), np.full(n, a), g.uniform(1.0, 2.6, n), tint

    def sand(self, n, stops, tint, fall=4.2, size=0.45):
        """The same, of sand that falls: seen one by one."""
        g = self.rng
        a = stops * S * S / max(n, 1)
        return np.maximum(np.exp(g.normal(np.log(fall * S), 0.30, n)), 15.0), np.full(n, 0.9 * a), a * g.uniform(0.5, 1.5, n), size * g.uniform(0.6, 1.6, n), tint

    def emit(self, dt):
        g, t, go, on = self.rng, self.clock, K.PACE * S * (self.works > 0.02), self.works
        many = lambda q: int(g.poisson(max(q * self.fine * dt, 0)))
        for p in self.pipes:                                                                  # the pipes
            q = p.force(t) * on
            fast = p.speed(t) * S
            o = np.cross(p.way, (0, 0, 1.0))
            o /= np.linalg.norm(o)
            z = np.cross(o, p.way)
            for n, coarse in ((many(13000 * q), False), (many(4200 * q), True)):
                a, r = g.uniform(0, 2 * np.pi, n), np.sqrt(g.random(n))
                disc = (np.cos(a) * r)[:, None] * o + (np.sin(a) * r)[:, None] * z
                rim = 1 - 0.42 * r ** 2
                v = p.way * (fast * rim * g.normal(1, 0.06, n))[:, None] + disc * (0.09 * fast) + g.normal(0, 0.03 * fast, (n, 3)) + (go, 0, 0)
                x = self.at(p.mouth) + disc * p.r + v * (dt * g.random(n))[:, None]
                kind = self.sand(n, 60 * q * dt, 0.10, 3.4, 0.6) if coarse else self.dust(n, 540 * q * dt, 0.16)
                self.add(x, v, *kind)
        # the chains: each spade throws what it has torn from the crust, back along its way, out and up
        c = (K.run(t, self.stops) / K.PACE * K.CHAIN) if self.stops is None or t < self.stops else 0.0
        low = np.clip((1.9 * S * 1.0 - self.line[:, 2]) / (1.2 * S), 0, 1)                      # only where it is close to the sand
        for side in (1, -1):
            for n, coarse in ((many(11000 * on), True), (many(5200 * on), False)):
                k = g.integers(0, D.CUTTERS, n) / D.CUTTERS + (c / self.long) % 1.0 + g.normal(0, 0.0020, n)
                i = (k % 1.0 * len(self.line)).astype(int) % len(self.line)
                i = i[g.random(n) < low[i]]
                n = len(i)
                p, w = self.line[i] * (1, side, 1), self.along[i] * (1, side, 1)
                out = np.stack([w[:, 1], -w[:, 0], np.zeros(n)], 1) * side
                out /= np.linalg.norm(out, axis=1, keepdims=True) + 1e-9
                up = g.random(n) ** 1.7
                v = w * (K.CHAIN * S * g.uniform(0.5, 1.15, n))[:, None] + out * (S * g.uniform(0.4, 3.2, n))[:, None] + g.normal(0, 0.5 * S, (n, 3))
                v[:, 2] += S * (0.6 + (5.0 if coarse else 3.2) * up)
                v[:, 0] += go
                x = self.at(p * (1, 1, 0) + out * (S * g.uniform(0.0, 0.9, n))[:, None] + np.stack([np.zeros(n), np.zeros(n), S * 0.4 * g.random(n)], 1)) + v * (dt * g.random(n))[:, None]
                self.add(x, v, *(self.sand(n, 26 * on * dt, 0.62, 5.0, 0.34) if coarse else self.dust(n, 34 * on * dt, 0.50)))
        # the crown
        turn, R = K.CROWN / 360 * (c / K.CHAIN), 1.95 * P.UNIT * S
        for n, coarse in ((many(7000 * on), True), (many(5200 * on), False)):
            a = 2 * np.pi * (g.integers(0, 36, n) / 36 + turn) + g.normal(0, 0.02, n)
            o, w = np.stack([np.cos(a), np.sin(a), np.zeros(n)], 1), np.stack([-np.sin(a), np.cos(a), np.zeros(n)], 1)
            up = g.random(n) ** 1.8
            v = w * (4.2 * S * g.uniform(0.4, 1.1, n))[:, None] + o * (S * g.uniform(0.3, 2.6, n))[:, None] + g.normal(0, 0.4 * S, (n, 3))
            v[:, 2] += S * (0.5 + 3.4 * up)
            x = self.at(metres((*P.FUNNEL, 0.0)) * S + o * (R * g.uniform(0.92, 1.06, n))[:, None] + np.stack([np.zeros(n), np.zeros(n), S * 0.3 * g.random(n)], 1))
            self.add(x, v + (go, 0, 0), *(self.sand(n, 16 * on * dt, 0.66, 5.0, 0.34) if coarse else self.dust(n, 26 * on * dt, 0.55)))
        # the belts: sand runs off the shoes where they rise, behind; dust starts under those that come down, in front
        w = P.TRACK["wheels"] * P.UNIT * S
        for i, leg in enumerate(P.LEGS):
            king = metres((*P.LEGS[leg]["king"], 0.0))
            for side in (1, -1):
                beat = 0.5 + 0.5 * math.cos(2 * math.pi * (K.run(t, self.stops) / (P.PITCH * P.UNIT) + 0.37 * i + 0.21 * side))
                middle = self.at(king * (1, side, 1) * S)
                for belt in (-1, 1):
                    y = side * belt * 0.5 * (P.TRACK["belt"] + P.TRACK["gap"]) * P.UNIT * S
                    n = many(1500 * on)                                                      # off the rising shoes
                    a, r = g.uniform(0.1, 2.3, n), (P.TRACK["big"] + 0.10) * P.UNIT * S
                    x = middle + np.stack([-w - r * np.sin(a), y + g.uniform(-0.54, 0.54, n) * P.TRACK["belt"] * P.UNIT * S, P.TRACK["axle"] * P.UNIT * S - r * np.cos(a)], 1)
                    v = np.stack([go * (1 - np.cos(a)) + g.normal(0, 0.15 * S, n), g.normal(0, 0.20 * S, n), go * np.sin(a) * 0.8 + g.normal(0, 0.15 * S, n)], 1)
                    self.add(x, v, *self.sand(n, 3.2 * on * dt, 0.42, 4.5, 0.22))
                    n = many(900 * on * (0.25 + 1.5 * beat ** 3))                             # under the shoes that come down, and beside them
                    f = g.random(n) < 0.6
                    x = middle + np.stack([np.where(f, w + g.uniform(-0.1, 0.8, n) * r, g.uniform(-1, 1, n) * w), y + g.uniform(-0.8, 0.8, n) * P.TRACK["belt"] * P.UNIT * S, 0.35 * S * g.random(n)], 1)
                    v = np.stack([go * 0.4 + g.normal(0, 0.7 * S, n) + 0.8 * S * f, np.sign(x[:, 1] - middle[1] - y) * S * g.uniform(0.2, 1.6, n), S * 1.5 * g.random(n) ** 2], 1)
                    self.add(x, v, *self.dust(n, 9.0 * on * dt * (0.25 + 1.5 * beat ** 3), 0.40))
                for edge in (-1, 1):                                                         # what the shoes have carried up runs down from under the skirts, here, then there
                    for q in range(7):
                        a, b = self.spots[i, (side + 1) // 2, (edge + 1) // 2, q]
                        run = max(math.sin(t * (0.7 + 0.7 * a) + 6.28 * b) - 0.35, 0) / 0.65 * on
                        n = many(1500 * run)
                        x = middle + np.stack([((q + 0.2 + 0.6 * a) / 3.5 - 1) * w + g.normal(0, 0.055 * S, n), np.full(n, side * edge * TK.HALF * P.UNIT * S) + g.normal(0, 0.05 * S, n), 0.63 * P.UNIT * S - 0.3 * S * g.random(n)], 1)
                        v = np.stack([go + g.normal(0, 0.10 * S, n), g.normal(0.05 * edge * side * S, 0.10 * S, n), -S * g.uniform(0.0, 1.0, n)], 1)
                        self.add(x, v, *self.sand(n, 1.1 * run * dt, 0.42, 5.0, 0.16))

    # .......................................................................... time
    def step(self, dt=1 / 24):
        t, c, n = self.clock, self.cell, self.n
        self.place()
        self.emit(dt)
        n, k, u = self.n, dt / c, self.u
        u = [B._carry(q, *u, k) for q in u]
        hold = _hold(self.x, self.v, self.vt, self.m, n, dt, self.x0, c, self.shape)
        air = 1.2 * c ** 3
        u = [(air * q + hold[e + 1]) / (air + hold[0]) for e, q in enumerate(u)]
        heat = hold[0] * (1 + 0.24 * S / (dt * G)) / HOT_DUST                               # what comes out of the pipes is hot: it rises, less and less as it mixes with the air
        u[2] = u[2] + HOT * S * dt * np.minimum(heat, 1.2) * np.clip((self.here[2] / S - 14) / 10, 0, 1)
        go = (K.run(t + dt, self.stops) - K.run(t, self.stops)) / dt * S
        for p in self.pipes:                                                                  # the breath of the pipes
            q = p.force(t) * self.works
            for along in (0.4, 1.3, 2.2):
                i = np.round((self.at(p.mouth + p.way * along * c) - self.x0) / c).astype(int)
                a = tuple(slice(max(e, 0), e + 1) for e in i)
                for e in range(3):
                    u[e][a] += (p.way[e] * p.speed(t) * S * 0.9 - u[e][a]) * 0.6 * min(q, 1)
        far = _around(self.D, self.x0, c, self.x1, self.cell1, self.shape)
        inside = np.clip(0.5 - far / c, 0, 1)
        for e in range(3):
            u[e] += (go * (e == 0) - u[e]) * inside
            u[e] += ((self.steady[e] if e < 2 else 0.0) - u[e]) * (self.border() * min(2.0 * dt, 1) + 0.03 * dt)
        u = [q.astype(np.float32) for q in u]
        B.still(u, self.lap)
        self.u = u
        for e in range(2):                                                                    # where the air that is here now was, when the folds were laid
            self.birth[e] = np.stack([B._carry(q, *u, k) for q in self.birth[e]])
            if t + dt - self.laid[e] > LIFE:
                self.birth[e], self.laid[e], self.shift[e] = self.here.copy(), t + dt, self.rng.uniform(0, 500, 3)
        d = [np.gradient(q) for q in u]
        whirl = np.sqrt((d[2][1] - d[1][2]) ** 2 + (d[0][2] - d[2][0]) ** 2 + (d[1][0] - d[0][1]) ** 2) + 0.07 * np.sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2)
        touch = np.zeros(n, np.uint8)
        _fly(self.x, self.v, self.vt, self.own, n, *u, whirl.astype(np.float32), self.D, self.x1, self.cell1, go, dt, t, self.x0, c, HALF - 0.5 * c, touch)
        self.clock = t + dt
        hit = np.flatnonzero(touch)
        if len(hit):                                                                          # what falls stays on the ground; a little of it smokes
            g = self.rng
            big = (self.vt[hit] > 14) & (touch[hit] == 1)
            smoke = hit[big & (g.random(len(hit)) < 0.10)]
            low = hit[~big & (touch[hit] == 1)]
            self.v[low, 2] = np.abs(self.v[low, 2]) * 0.3
            gone = np.concatenate([np.setdiff1d(hit[big], smoke), hit[touch[hit] == 2], low[g.random(len(low)) < 0.06]])
            m = len(smoke)
            self.v[smoke] = 0.3 * self.v[smoke] + g.normal(0, 0.5 * S, (m, 3)) * (1, 1, 0.3)
            self.v[smoke, 2] = np.abs(self.v[smoke, 2])
            self.vt[smoke], self.m[smoke], self.area[smoke], self.size[smoke] = 0.22 * S, 0.1 * self.m[smoke], 0.9 * self.area[smoke], g.uniform(1.0, 2.4, m)
            self.vt[gone], self.area[gone] = 0, 0
            self.free = np.concatenate([self.free, gone])
        thin = self.vt[:n] < 14
        self.area[:n][thin] *= 1 - dt / 13.0                                                   # it thins out as it spreads
        self.size[:n][thin] += 0.8 * dt
        faint = np.flatnonzero(thin & (self.vt[:n] > 0) & (self.area[:n] < 0.03))
        if len(faint):
            self.vt[faint], self.area[faint] = 0, 0
            self.free = np.concatenate([self.free, faint])

    def border(self):
        if not hasattr(self, "_border"):
            x, y = (np.abs(self.here[e, :, :, 0]) / HALF for e in range(2))
            self._border = np.clip((np.maximum(x, y) - 0.86) / 0.12, 0, 1)[:, :, None].astype(np.float32)
        return self._border


@nb.njit(parallel=True, fastmath=True, cache=True)
def _around(far, x0, cell, x1, cell1, shape):
    """The distances to the machine, read at the points of the wind's grid."""
    out = np.full(shape, 1e3, np.float32)
    for i in nb.prange(shape[0]):
        for j in range(shape[1]):
            for k in range(shape[2]):
                a, b, c = (x0[0] + i * cell - x1[0]) / cell1, (x0[1] + j * cell - x1[1]) / cell1, (x0[2] + k * cell - x1[2]) / cell1
                if 0 <= a < far.shape[0] - 1 and 0 <= b < far.shape[1] - 1 and 0 <= c < far.shape[2] - 1:
                    out[i, j, k] = B._at(far, a, b, c)
    return out


def unit_rows(v):
    return v / np.linalg.norm(v, axis=1, keepdims=True)


# --------------------------------------------------- the sand that runs over the plain ---
def running(t, frame):
    """What sand_light.picture asks of `low`: threads of sand that the wind drives over the ground, no higher than a knee, in gusts."""
    from sand_light import PASSES, SAND
    a, b = Plume.wind()

    def low(C, V, far, light, eye, M, f, E, haze, vis):
        h, w = V.shape
        down = np.add.outer((h / 2 - np.arange(h) - 0.5) / f * M[1, 2], (np.arange(w) + 0.5 - w / 2) / f * M[0, 2]) - M[2, 2]
        g = eye[2] + far * down                                                                # how high is what each pixel sees: the lowest thing near by is the ground, which is not quite level
        g = minimum_filter1d(np.where(np.abs(g) < 0.9 * S, g, 1e3), w // 8, axis=1, mode="nearest")
        g = uniform_filter1d(np.where(g < 1e3, g, 0.0), w // 12, axis=1, mode="nearest").astype(np.float32)
        _low(C, V, far, g, np.array([a, b]), t, eye, M, f, light.through, light.shut, light.basis, light.o, light.cell, light.above, light.o2, light.c2, light.side, light.tilt, light.o3, light.c3, E, haze * 0.62, haze, vis,
             SAND, np.array(PASSES), frame)
    return low


@nb.njit(parallel=True, fastmath=True, cache=True)
def _low(C, V, far, ground, wind, t, eye, M, f, T1, S1, B1, o1, c1, T2, o2, c2, T3, B3, o3, c3, E, sky, haze, vis, sand, passes, frame):
    h, w = V.shape
    top, reach = 0.85 * S, 260.0 * S
    for i in nb.prange(h):
        for j in range(w):
            X_, Y_ = (j + 0.5 - w / 2) / f, (h / 2 - i - 0.5) / f
            r0, r1, r2 = X_ * M[0, 0] + Y_ * M[1, 0] - M[2, 0], X_ * M[0, 1] + Y_ * M[1, 1] - M[2, 1], X_ * M[0, 2] + Y_ * M[1, 2] - M[2, 2]
            if r2 > -0.0015:
                continue
            long, floor = np.sqrt(r0 * r0 + r1 * r1 + r2 * r2), ground[i, j]
            high = eye[2] - floor
            if high / -r2 > 1.3 * reach:
                continue
            n, v, was = 12, V[i, j], min(high, top)
            was_z = (high - was) / -r2
            off = SD._hash(j, i, frame, 11)
            for k_ in range(n):                                                              # closer and closer steps towards the ground: there is most of it
                u_ = min(high, top) * (1 - (k_ + 1.0) / n) ** 2
                z1 = (high - u_) / -r2
                z, step = was_z + off * (z1 - was_z), z1 - was_z
                was_z = z1
                if z >= min(far[i, j], reach) or v < 0.01:
                    break
                if z < 1.0 * S:
                    continue
                x, y, up = eye[0] + z * r0, eye[1] + z * r1, max(high + z * r2, 0.0) / S
                s, a, away = (x * wind[0] + y * wind[1]) / S, (y * wind[0] - x * wind[1]) / S, z * long / S
                g = noise((s - 5.2 * t) / 34.0, a / 17.0, 0.06 * t, 131) * 0.65 + noise((s - 5.2 * t) / 11.0, a / 7.0, 0.15 * t, 132) * 0.35
                g = min(max((g - 0.47) * 5.0, 0.0), 1.0)
                if g > 0:
                    a += 2.6 * (noise((s - 1.5 * t) / 13.0, a / 9.0, 0.2 * t, 133) - 0.5) + 0.8 * (noise((s - 2.5 * t) / 4.0, a / 3.0, 0.5 * t, 134) - 0.5)
                    fine, finer = min(max((130 - away) / 60, 0.0), 1.0), min(max((45 - away) / 25, 0.0), 1.0)
                    q = 0.42 * noise((s - 4.2 * t) / 9.0, a / 0.95, 0.3 * t, 135) + 0.36 * (0.5 + fine * (noise((s - 4.7 * t) / 4.2, a / 0.27, 0.6 * t, 136) - 0.5))
                    q += 0.22 * (0.5 + finer * (noise((s - 5.2 * t) / 1.7, a / 0.085, 1.1 * t, 137) - 0.5))
                    q = min(max((q - 0.47) * 4.4, 0.0), 1.0)
                    k = 0.34 * g * (0.05 + 0.95 * q) * np.exp(-up / (0.020 + 0.11 * q * g)) * min(max((230 - away) / 90, 0.0), 1.0) * min(max((away - 9) / 34, 0.03), 1.0)      # at our feet it is only grains, far apart
                    if k > 1e-4:
                        u = max(eye[2] + z * r2, 0.0)
                        l0, l1, l2 = ((x * B1[0, 0] + y * B1[0, 1] + u * B1[0, 2] - o1[0]) / c1[0], (x * B1[1, 0] + y * B1[1, 1] + u * B1[1, 2] - o1[1]) / c1[1], (x * B1[2, 0] + y * B1[2, 1] + u * B1[2, 2] - o1[2]) / c1[2])
                        through, open_ = B._at(T1, l0, l1, l2), 1 - B._at(S1, l0, l1, l2)
                        above = B._at(T2, (x - o2[0]) / c2[0], (y - o2[1]) / c2[1], (u - o2[2]) / c2[2])
                        beside = B._at(T3, (x * B3[0, 0] + y * B3[0, 1] + u * B3[0, 2] - o3[0]) / c3[0], (x * B3[1, 0] + y * B3[1, 1] + u * B3[1, 2] - o3[1]) / c3[1], (x * B3[2, 0] + y * B3[2, 1] + u * B3[2, 2] - o3[2]) / c3[2])
                        shade = (0.10 + 0.40 * np.exp(-0.26 * above) + 0.55 * np.exp(-0.36 * beside)) * (0.62 + 0.30 * q)
                        m = v * (1 - np.exp(-k * step * long / S))
                        veil = np.exp(-z * long / vis)
                        for e in range(3):
                            l_ = 0.0
                            for o in range(len(passes)):
                                l_ += passes[o, 0] * np.exp(-passes[o, 1] * through) * sand[e] ** passes[o, 2]
                            C[i, j, e] += m * ((l_ * open_ * E[e] + sand[e] * shade * (0.9 * sky[e] + 0.05 * E[e])) * veil + haze[e] * (1 - veil))
                        v -= m
            V[i, j] = v
