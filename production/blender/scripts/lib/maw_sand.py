"""The sand that the Gouffre throws in the air, grain by grain, shot by shot. Plain numpy and numba, no Blender.

The laws are those of sand_burst: the air is a fluid on a grid, dragged along by the sand that goes through it; coarse grains fly like stones, fine ones hang. What
is new: the body turns as it rises, so the sand that lies on its shell is thrown off in spirals; the plain itself turns, sinks and is pushed up; long arms fall flat
and throw a wall of sand on each side.

Everything is computed in the axes of the Gouffre, in metres, moved by SHIFT: the bottom of the funnel lies 250 metres under the plain, and most of it happens on
the side where it looks (Light and Dust, that light it, know a box of 2 200 metres above their own zero).
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np
from scipy import ndimage as ndi

import maw_body as M
import maw_ground as G
import maw_motion as K
import maw_shots as S
import sand_burst as B
from gouffre_sand import Rocks, _flow
from gouffre_shapes import step, unit
from rock import noise

SHIFT = np.array([250.0, -100.0, -280.0])
UP = -SHIFT[2]
BEGINS = dict(whirl=-6.9, brink=-1.8, crest=3.6, arms=14.3, roar=-0.6, swallow=0.6)         # seconds of the clip: the sand needs a while to be there
WIND = dict(whirl=(4.0, 7.0), brink=(3.0, 8.0), crest=(5.0, 8.0), arms=(5.0, 6.0), roar=(4.0, 6.0), swallow=(2.0, 5.0))
CELL1 = 14.0                                                         # how finely the room that the body takes is known
MUCH = dict(plain=0.20, boil=0.50, ring=0.70, rolls=0.48, stones=1.0, skin=0.32, door=1.0, arms=1.0, dust=1.0, cry=1.0, breath=1.0)          # how much of each kind of sand


def to_here(ground):
    """From the desert to the axes in which the sand is computed."""
    turn = S.to_maw(ground)
    return lambda v, vector=False: turn(v, vector) - (0 if vector else SHIFT)


# --------------------------------------------------------------- the body ---
@nb.njit(parallel=True, fastmath=True, cache=True)
def _placed(A, a0, ac, m, x1, cell, shape, spin, bv, near):
    """How far the shell is from every point of the grid; m: from these axes to those of the body. spin: how fast a point that belongs to it goes: (3, 4)."""
    X, Y, Z = shape
    D = np.empty(shape, np.float32)
    for i in nb.prange(X):
        for j in range(Y):
            for l in range(Z):
                x, y, z = x1[0] + i * cell, x1[1] + j * cell, x1[2] + l * cell
                a, b, c = m[0, 0] * x + m[0, 1] * y + m[0, 2] * z + m[0, 3], m[1, 0] * x + m[1, 1] * y + m[1, 2] * z + m[1, 3], m[2, 0] * x + m[2, 1] * y + m[2, 2] * z + m[2, 3]
                d = B._at(A, (a - a0[0]) / ac, (b - a0[1]) / ac, (c - a0[2]) / ac)
                D[i, j, l] = d
                for e in range(3):
                    bv[e, i, j, l] = spin[e, 0] * x + spin[e, 1] * y + spin[e, 2] * z + spin[e, 3] if d < near else 0.0
        D[i, :, Z - 1] = np.maximum(D[i, :, Z - 1], 50)
    return D


@nb.njit(parallel=True, fastmath=True, cache=True)
def _tubes(D, bv, P, V, R, last, x1, cell, reach, slabs=16):
    """The arms, laid in the same grid: lines P, how fast they go, how thick they are; last: 1 at the end of each."""
    X, Y, Z = D.shape
    for s in nb.prange(slabs):
        i0, i1 = X * s // slabs, X * (s + 1) // slabs
        for k in range(len(P) - 1):
            if last[k]:
                continue
            r = max(R[k], R[k + 1]) + reach
            a, b = int(np.floor((min(P[k, 0], P[k + 1, 0]) - r - x1[0]) / cell)), int(np.ceil((max(P[k, 0], P[k + 1, 0]) + r - x1[0]) / cell))
            c, d = int(np.floor((min(P[k, 1], P[k + 1, 1]) - r - x1[1]) / cell)), int(np.ceil((max(P[k, 1], P[k + 1, 1]) + r - x1[1]) / cell))
            e, g = int(np.floor((min(P[k, 2], P[k + 1, 2]) - r - x1[2]) / cell)), int(np.ceil((max(P[k, 2], P[k + 1, 2]) + r - x1[2]) / cell))
            u0, u1, u2 = P[k + 1, 0] - P[k, 0], P[k + 1, 1] - P[k, 1], P[k + 1, 2] - P[k, 2]
            long = u0 * u0 + u1 * u1 + u2 * u2 + 1e-6
            for i in range(max(a, i0), min(b + 1, i1)):
                for j in range(max(c, 0), min(d + 1, Y)):
                    for l in range(max(e, 0), min(g + 1, Z)):
                        x, y, z = x1[0] + i * cell - P[k, 0], x1[1] + j * cell - P[k, 1], x1[2] + l * cell - P[k, 2]
                        f = min(max((x * u0 + y * u1 + z * u2) / long, 0.0), 1.0)
                        h = np.sqrt((x - f * u0) ** 2 + (y - f * u1) ** 2 + (z - f * u2) ** 2) - R[k] * (1 - f) - R[k + 1] * f
                        if h < D[i, j, l]:
                            D[i, j, l] = h
                            for q in range(3):
                                bv[q, i, j, l] = V[k, q] * (1 - f) + V[k + 1, q] * f


@nb.njit(parallel=True, fastmath=True, cache=True)
def _sampled(A, o, k, shape):
    """A grid read on another: its first point is at `o` cells of A, its points are `k` cells of A apart."""
    out = np.empty(shape, np.float32)
    for i in nb.prange(shape[0]):
        for j in range(shape[1]):
            for l in range(shape[2]):
                out[i, j, l] = B._at(A, o[0] + i * k, o[1] + j * k, o[2] + l * k)
    return out


def _full(P, F, many=4):
    """Points all over the faces of a mesh."""
    a, b, c, d = (P[F[:, k]] for k in range(4))
    u = (np.arange(many) + 0.5) / many
    return np.concatenate([(1 - g) * ((1 - f) * a + f * b) + g * ((1 - f) * d + f * c) for f in u for g in u])


class Body:
    """The room it takes, moment by moment, and its skin: places, the way they look, square metres. Metres, axes of the body."""

    def __init__(self, clip, cell=12.0, fine=0.3):
        self.move, self.cell, pieces = K.MOVES[clip], cell, {}
        for key, p in M.body(fine).items():
            pieces.setdefault(key[0], []).append(p.all()[:2])
        self.rooms = {}
        for name, now in (("shut", K.shut()), ("open", K.MOVES["Watch"](0.0))):
            keep = [b for b in pieces if name == "open" or b == "shell" or b.startswith("leaf")]
            q = 10 * np.concatenate([_full(K.moved(V, now.bones[b]), F) for b in keep for V, F in pieces[b]])
            lo = q.min(0) - 90
            n = tuple(int(v) + 1 for v in (q.max(0) + 90 - lo) / cell)
            i, full = np.round((q - lo) / cell).astype(int), np.zeros(n, bool)
            full[i[:, 0], i[:, 1], i[:, 2]] = True
            full = ndi.binary_fill_holes(full)
            self.rooms[name] = ((ndi.distance_transform_edt(~full) - ndi.distance_transform_edt(full)) * cell).astype(np.float32), lo
        P, N, A = [], [], []
        for V, F in pieces["shell"]:
            q = 10 * V[F]
            n = np.cross(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1])
            a = np.linalg.norm(n, axis=1)
            P.append(q.mean(1)), N.append(n / np.maximum(a, 1e-6)[:, None]), A.append(0.5 * a)
        P, N, A = np.concatenate(P), np.concatenate(N), np.concatenate(A)
        D, lo = self.rooms["shut"]
        look = lambda q: ndi.map_coordinates(D, ((q - lo) / cell).T, order=1, mode="nearest")
        N = np.where((look(P + 25 * N) < look(P - 25 * N))[:, None], -N, N)                          # they look out of it
        out = look(P + 40 * N) > 14                                                             # what is folded inside is left out
        self.P, self.N, self.A = P[out].astype(np.float32), N[out].astype(np.float32), A[out].astype(np.float32)

    def at(self, t):
        """How it stands (a matrix, metres, axes of the sand), and its arms: places, sides, backs, how thick; all of them one after the other."""
        now = self.move(t)
        m = now.body.copy()
        m[:3, 3] = 10 * m[:3, 3] - SHIFT
        P = np.concatenate([l.p[::2] for l in now.arms]) * 10 - SHIFT
        return m, P, now


# -------------------------------------------------------------- the grains ---
@nb.njit(parallel=True, fastmath=True, cache=True)
def _go(x, v, vt, own, n, u, vv, w, whirl, D, bv, x1, cell1, dt, t, x0, cell, F, f0, cf, touch):
    """One step for every grain (see sand_burst._fly). D, bv: distance to the body and how fast its skin goes; F: how high the sand is."""
    for q in nb.prange(n):
        if vt[q] <= 0:
            continue
        a, b, c = (x[q, 0] - x0[0]) / cell, (x[q, 1] - x0[1]) / cell, (x[q, 2] - x0[2]) / cell
        U, V_, Wz = B._at(u, a, b, c), B._at(vv, a, b, c), B._at(w, a, b, c)
        s = B._at(whirl, a, b, c)
        r = B._rough(x[q, 0] + 1.5 * own[q], x[q, 1] - 1.5 * own[q], x[q, 2], t)
        k = dt * B.G / vt[q]
        gust = 0.30 * s * min(1.0, 14.0 / vt[q] + 0.25)
        v[q, 0] = (v[q, 0] + k * (U + gust * r[0])) / (1 + k)
        v[q, 1] = (v[q, 1] + k * (V_ + gust * r[1])) / (1 + k)
        v[q, 2] = (v[q, 2] - B.G * dt + k * (Wz + gust * r[2])) / (1 + k)
        for e in range(3):
            x[q, e] += v[q, e] * dt
        a, b, c = (x[q, 0] - x1[0]) / cell1, (x[q, 1] - x1[1]) / cell1, (x[q, 2] - x1[2]) / cell1
        d = B._at(D, a, b, c)
        skin = 0.6 + 4.0 * own[q]
        if d < skin:                                                                 # it lies on the body: slides, a little carried along
            h = 0.6
            g0, g1, g2 = B._at(D, a + h, b, c) - B._at(D, a - h, b, c), B._at(D, a, b + h, c) - B._at(D, a, b - h, c), B._at(D, a, b, c + h) - B._at(D, a, b, c - h)
            l = 1.0 / np.sqrt(g0 * g0 + g1 * g1 + g2 * g2 + 1e-9)
            g0, g1, g2 = g0 * l, g1 * l, g2 * l
            push = min(skin - d, 40.0)
            x[q, 0] += g0 * push
            x[q, 1] += g1 * push
            x[q, 2] += g2 * push
            b0, b1, b2 = B._at(bv[0], a, b, c), B._at(bv[1], a, b, c), B._at(bv[2], a, b, c)
            r0, r1, r2 = v[q, 0] - b0, v[q, 1] - b1, v[q, 2] - b2
            into = r0 * g0 + r1 * g1 + r2 * g2
            if into < 0:
                r0, r1, r2 = r0 - 1.2 * into * g0, r1 - 1.2 * into * g1, r2 - 1.2 * into * g2
            f = 1 - min(0.9 * dt, 0.5)
            v[q, 0], v[q, 1], v[q, 2] = b0 + f * r0, b1 + f * r1, b2 + f * r2
            touch[q] = 2
        a, b = min(max((x[q, 0] - f0[0]) / cf, 0.0), F.shape[1] - 1.001), min(max((x[q, 1] - f0[1]) / cf, 0.0), F.shape[0] - 1.001)
        i, j = int(b), int(a)
        g, h = b - i, a - j
        floor = (F[i, j] * (1 - h) + F[i, j + 1] * h) * (1 - g) + (F[i + 1, j] * (1 - h) + F[i + 1, j + 1] * h) * g
        if x[q, 2] < floor:
            x[q, 2] = floor + 0.4
            touch[q] = 1


@nb.njit(parallel=True, cache=True)
def _threads(a, b, c, s):
    """0..1: narrow streams, thin sheets between them."""
    out = np.empty(len(a), np.float32)
    for i in nb.prange(len(a)):
        x, y, z = a[i], b[i], c[i]
        jet = 1 - 2.4 * abs(noise(x, y, z, s) - 0.5)
        out[i] = min(max(0.55 * jet + 0.75 * (noise(3.1 * x, 3.1 * y, 1.7 * z, s + 1) - 0.5) + 0.55 * (noise(9.7 * x, 9.7 * y, 3.1 * z, s + 2) - 0.5) + 0.20, 0.0), 1.0)
    return out


_turns = K.keyed((-6.9, 0.0), (-5.6, 0.25), (-3.0, 0.75), (-1.0, 1.0), (4.5, 1.0), (7.0, 0.65), (10.0, 0.16), (12.0, 0.0))      # how much the turning plain smokes


class Storm(B.Burst):
    """The sand in the air of one shot. step() brings it to the next moment; `second`: seconds of the clip."""

    def __init__(self, name, plain, terrain, many=4_000_000, cell=20.0, seed=4, room=1.5, begins=None):
        shot = S.SHOTS[name]
        self.name, self.rise, self.clip = name, shot["clip"] == "Rise", shot["clip"]
        self.second, self.begun = (BEGINS[name] if begins is None else begins), None
        self.cell, self.rng, self.t, self.watched = cell, np.random.default_rng(seed), 100.0, None
        self.shape = (int(2 * B.HALF / cell), int(2 * B.HALF / cell), int(B.HIGH / cell))
        self.x0 = np.array([-B.HALF + cell / 2, -B.HALF + cell / 2, cell / 2])
        self.u = [np.zeros(self.shape, np.float32) for _ in range(3)]
        self.share, self.many, self.n, self.cut = 8_000_000 / many, int(many * room), 0, many
        self.x, self.v = np.zeros((self.many, 3), np.float32), np.zeros((self.many, 3), np.float32)
        self.vt, self.m, self.area, self.size, self.own, self.tint = (np.zeros(self.many, np.float32) for _ in range(6))
        self.free = np.zeros(0, np.int64)
        self.here = np.stack(np.meshgrid(*(self.x0[e] + cell * np.arange(self.shape[e]) for e in range(3)), indexing="ij")).astype(np.float32)
        self.birth, self.laid, self.shift = [self.here.copy(), self.here.copy()], [self.t, self.t - 0.5 * B.LIFE], self.rng.uniform(0, 500, (2, 3))
        self.lap, self.hole = B.spread(self.shape), np.array([0.0, 0.0, 1.0, 1.0])
        self.wind, self.blocks, self.rain = WIND[name], Rocks(self, many=2400), []
        # the plain and the body
        self.plain, self.body = plain, Body(self.clip)
        self.level = terrain.round_it(plain.X, plain.Y) + S.hump(name, plain.X, plain.Y)
        self.f0, self.cf = np.array([-G.REACH + G.CELL / 2, -G.REACH + G.CELL / 2]) - SHIFT[:2], G.CELL
        self.x1, self.cell1 = np.array([-B.HALF, -B.HALF, -30.0]), CELL1
        self.shape1 = (int(2 * B.HALF / CELL1) + 1, int(2 * B.HALF / CELL1) + 1, int((B.HIGH + 60) / CELL1) + 1)
        self.R = np.concatenate([1.06 * M.girth(np.linspace(0, 1, len(l.p))[::2], M.ARMS[i][2]) * 10 for i, l in enumerate(self.body.move(self.second).arms)]).astype(np.float32)
        self.ends = np.cumsum([len(l.p[::2]) for l in self.body.move(self.second).arms])
        self.last = np.zeros(len(self.R), np.uint8)
        self.last[self.ends - 1] = 1
        self.bare = np.full(len(self.R), -1e9)                                                  # when each part of an arm met the sand
        self.hit = np.zeros(len(self.R), np.float32)                                             # and how fast
        self.now = self.body.at(self.second)
        # since when each place of its shell is out of the sand
        self.out = np.full(len(self.body.P), 1e9, np.float32)
        if self.rise:
            for t in np.arange(0.0, 12.6, 1 / 12):
                m = self.body.at(t)[0]
                z = self.body.P @ m[2, :3] + m[2, 3] - UP
                r = np.hypot(self.body.P @ m[0, :3] + m[0, 3] + SHIFT[0], self.body.P @ m[1, :3] + m[1, 3] + SHIFT[1])
                self.out[(self.out > 1e8) & (z > G.funnel(r, t) + 6)] = t
        else:
            self.out[:] = -30.0
        self.set_ground()
        self.solid(1 / S.FPS)
        self.up_front()

    # ............................................................... what is solid
    def rises(self, t=None):
        """Seconds of Rise for the plain."""
        return (self.second if t is None else t) if self.rise else 30.0

    def set_ground(self):
        self.F = (self.level + self.plain.grid(self.rises()) + UP).astype(np.float32)

    def floor(self, x, y):
        a, b = np.clip((np.asarray(x) - self.f0[0]) / self.cf, 0, self.F.shape[1] - 1.001), np.clip((np.asarray(y) - self.f0[1]) / self.cf, 0, self.F.shape[0] - 1.001)
        return self.F[(b + 0.5).astype(int), (a + 0.5).astype(int)]

    def flows(self, x, y):
        """How fast the plain goes there, and how much of the whirl there is."""
        X, Y = x + SHIFT[0], y + SHIFT[1]
        t = self.rises()
        c = G.caught(np.hypot(X, Y), t)
        s = G.speed(t) * c
        return -s * Y - s * X / G.KAPPA, s * X - s * Y / G.KAPPA, c

    def solid(self, dt):
        """Its body in the grids, from this moment to the next."""
        m0, P0, now = self.now
        self.after = m1, P1, _ = self.body.at(self.second + dt)
        inv = np.linalg.inv(m0)
        spin = (m1 @ inv - np.eye(4))[:3] / dt
        self.spin = spin
        room, lo = self.body.rooms["shut" if self.rise and self.second < 13.4 else "open"]
        self.bv = np.zeros((3, *self.shape1), np.float32)
        self.D = _placed(room, lo, self.body.cell, inv[:3].copy(), self.x1, self.cell1, self.shape1, spin, self.bv, 45.0)
        self.Pa, self.Va = P0.astype(np.float32), ((P1 - P0) / dt).astype(np.float32)
        if not self.rise or self.second > min(K.OUTS.values()) - 0.1:
            _tubes(self.D, self.bv, self.Pa, self.Va, self.R, self.last, self.x1, self.cell1, 45.0)

    def up_front(self):
        """What is already in the air when the shot begins."""

    # ............................................................... new sand
    def emit(self, dt):
        if self.rise:
            self.plain_smokes(dt)
            self.through(dt)
            self.breath_of_door(dt)
        self.carried(dt)
        self.arms_fall(dt)
        if self.clip == "Roar":
            self.roars(dt)
        if self.clip == "Swallow":
            self.sucked(dt)

    def plain_smokes(self, dt):
        """The sand turns: dust leaves the crests of what turns, and the middle where all of it falls."""
        g, t = self.rng, self.second
        w = float(_turns(t))
        n = int(dt * self.cut * 0.22 * w * MUCH["plain"])
        if n:
            r, a = G.rim(t) * 1.02 * np.sqrt(g.random(n)), g.uniform(0, 2 * np.pi, n)
            x, y = r * np.cos(a), r * np.sin(a)
            h = G.ridges(x, y, t) / np.maximum(r, 90) / max(float(G._trace(t)), 0.1)
            crest = np.clip((h - 0.004) / 0.022, 0, 1)
            k = g.random(n) < 0.02 + 0.98 * crest ** 1.5
            x, y, crest = x[k] - SHIFT[0], y[k] - SHIFT[1], crest[k]
            n = len(x)
            u, v, c = self.flows(x, y)
            up = (2 + 15 * crest * g.random(n) ** 1.5) * (0.3 + 0.7 * c)
            f = g.uniform(0.70, 1.02, n)
            vt, m, area, size = self.grains(n, 0.10, 0.34)
            self.add(np.stack([x, y, self.floor(x, y) + 1 + 3 * g.random(n)], 1), np.stack([f * u, f * v, up], 1) + g.normal(0, 1.2, (n, 3)), vt, m, area, 0.8 * size, 0.25 * g.random(n) * crest)
        # it falls in the middle: dust boils there until the shell comes through
        n = g.poisson(26 * dt * MUCH["boil"] * float(step(-5.6, -3.0, t) * step(3.4, 1.8, t)))
        if n:
            a, d = g.uniform(0, 2 * np.pi, n), 95 * np.sqrt(g.random(n))
            x, y, R = d * np.cos(a) - SHIFT[0], d * np.sin(a) - SHIFT[1], 9 + 20 * g.random(n) ** 1.5
            u, v, _ = self.flows(x, y)
            way = np.stack([np.cos(a), np.sin(a)], 1)
            self.puffs(np.stack([x, y, self.floor(x, y) + 0.4 * R], 1), R, np.stack([0.8 * u, 0.8 * v, g.uniform(4, 22, n)], 1), way, g.uniform(4, 14, n), g.poisson(1.5 * R ** 2 / self.share), 0.7)

    def skin(self, i):
        """Places of its shell, now: where, the way they look, how fast they go."""
        m = self.now[0]
        P = self.body.P[i] @ m[:3, :3].T + m[:3, 3]
        return P, self.body.N[i] @ m[:3, :3].T, P @ self.spin[:, :3].T + self.spin[:, 3]

    def through(self, dt):
        """Where the shell goes through the plain: the sand is pushed up, thrown out, and smokes all round."""
        g, t, b = self.rng, self.second, self.body
        if t < 0.9 or t > 14.5:
            return
        m = self.now[0]
        some = g.integers(0, len(b.P), 60_000)
        x, y, z = (b.P[some] @ m[e, :3] + m[e, 3] for e in range(3))
        near = some[np.abs(z - self.floor(x, y)) < 16]
        if not len(near):
            return
        rise = float(self.spin[2, 3] + self.spin[2, :3] @ m[:3, 3])
        fast = min(max(rise, 0.0), 190.0)
        round_ = min(len(near) / 900.0, 1.6)                                                      # how long the ring is
        tall = float(step(3.6, 2.0, t))                                                             # its point bursts out; then it only pushes the sand aside
        n = int(dt * self.cut * 0.42 * round_ * fast / 190 * (0.55 + 0.45 * tall) * MUCH["ring"])
        if n:
            j = near[g.integers(0, len(near), n)]
            P, N, V = self.skin(j)
            a = np.arctan2(P[:, 1] + SHIFT[1], P[:, 0] + SHIFT[0])
            far = np.hypot(P[:, 0] + SHIFT[0], P[:, 1] + SHIFT[1])
            force = _threads(a * far / 95.0, np.full(n, 0.5 * t), np.zeros(n), 171)
            k = g.random(n) < 0.05 + force ** 1.7
            P, N, V, a, force = P[k], N[k], V[k], a[k], force[k]
            n = len(P)
            out = np.stack([np.cos(a), np.sin(a), 0 * a], 1)
            layer = np.abs(g.normal(0, 1, n))
            up = fast * (0.10 + (0.36 + 0.30 * tall) * force) * np.exp(-0.40 * layer)
            lean = np.radians(np.clip(33 + 40 * (0.5 - force) + 12 * layer + g.normal(0, 6, n), 10, 72))
            P = P + out * (3 + 9 * layer)[:, None]
            P[:, 2] = np.maximum(P[:, 2], self.floor(P[:, 0], P[:, 1])) + 2 + 10 * g.random(n)
            v = out * (up * np.sin(lean))[:, None] + (0.35 * V * (1, 1, 0))
            v[:, 2] = up * np.cos(lean)
            self.add(P, v + g.normal(0, 1.5, (n, 3)), *self.grains(n, 0.62), np.clip(0.5 * (force - 0.45), 0, 0.3))
        n = g.poisson((70 * fast / 190 + 34 * float(step(14.5, 11.5, t)) * min(t / 3, 1)) * min(round_, 1.2) * dt * MUCH["rolls"])
        if n:                                                                                     # and rolls away from it
            j = near[g.integers(0, len(near), n)]
            P, _, V = self.skin(j)
            a = np.arctan2(P[:, 1] + SHIFT[1], P[:, 0] + SHIFT[0])
            way = np.stack([np.cos(a), np.sin(a)], 1)
            R = (10 + 30 * g.random(n) ** 1.7) * (0.55 + 0.45 * fast / 190)
            c = P[:, :2] + way * (0.8 * R[:, None] + 130 * g.random((n, 1)) ** 1.2)
            go = g.uniform(6, 20, n) + 34 * fast / 190 * g.random(n)
            c = np.concatenate([c, (self.floor(c[:, 0], c[:, 1]) + 0.4 * R)[:, None]], 1)
            self.puffs(c, R, np.concatenate([way * go[:, None] + 0.25 * V[:, :2], (0.4 * go * g.random(n))[:, None]], 1), way, 0.5 * go, g.poisson(1.3 * R ** 2 / self.share), 0.9)
        n = g.poisson(46 * dt * fast / 190 * MUCH["stones"])
        if n:
            j = near[g.integers(0, len(near), n)]
            P, N, V = self.skin(j)
            a = np.arctan2(P[:, 1] + SHIFT[1], P[:, 0] + SHIFT[0])
            q = fast * g.uniform(0.25, 0.95, n)
            l = np.radians(g.uniform(10, 50, n))
            self.blocks.leave(self.t, dt, P + (0, 0, 8), np.stack([q * np.sin(l) * np.cos(a) + 0.3 * V[:, 0], q * np.sin(l) * np.sin(a) + 0.3 * V[:, 1], q * np.cos(l)], 1))

    def carried(self, dt):
        """The sand that lies on its shell: it turns, so it is thrown off its edges in spirals, and it runs down in curtains."""
        g, t, b = self.rng, self.second, self.body
        if self.rise and t < 1.4:
            return
        age = t - self.out
        load = np.where(age > 0, np.exp(-np.clip(age, 0, 60) / 1.9) + 0.20 * np.exp(-np.clip(age, 0, 60) / 6.0), 0)
        if self.rise:
            shaken = sum(k * math.exp(-(t - w) / l) for w, k, l in ((10.7, 0.34, 0.9), (12.2, 0.26, 0.8), *((v, 0.05, 0.6) for v in K.SLAM.values())) if t > w)
        elif self.clip == "Roar":
            shaken = 0.030 + 0.26 * float(step(2.5, 3.1, t) * step(6.4, 4.6, t))                         # its cry shakes it off
        else:
            shaken = 0.022
        m = self.now[0]
        up = b.N @ m[2, :3]
        w = b.A * (load + shaken * (age > 0.4)) * (0.22 + 0.78 * np.clip(up, 0, 1))
        w = np.cumsum(w, dtype=np.float64)
        n = int(dt * self.cut * 0.62 * min(w[-1] / (0.10 * b.A.sum()), 1.35) * MUCH["skin"])
        if n < 1:
            return
        i = np.searchsorted(w, g.random(n) * w[-1]).clip(0, len(w) - 1)
        flow = _flow(b.P[i].astype(np.float64), 70.0, t, 83)                                               # it runs where it has begun to run
        i = i[g.random(n) < np.clip((flow - 0.55) * 14, 0.012, 1)]
        P, N, V = self.skin(i)
        n = len(i)
        k = (np.abs(P[:, :2]) < B.HALF - 30).all(1) & (P[:, 2] < B.HIGH - 20) & (P[:, 2] > self.floor(P[:, 0], P[:, 1]) + 3)
        P, N, V = P[k], N[k], V[k]
        n = len(P)
        self.add(P + N * g.uniform(1.5, 6, (n, 1)) + g.normal(0, 1.2, (n, 3)), V * g.uniform(0.86, 1.0, (n, 1)) + N * g.uniform(2, 12, (n, 1)) + g.normal(0, 1.2, (n, 3)), *self.grains(n, 0.74, 0.8))
        n = g.poisson(30 * dt * min(w[-1] / (0.10 * b.A.sum()), 1.0))
        i = np.searchsorted(w, g.random(n) * w[-1]).clip(0, len(w) - 1)
        P, N, V = self.skin(i)
        k = (np.abs(P[:, :2]) < B.HALF - 60).all(1) & (P[:, 2] < B.HIGH - 60)
        self.blocks.leave(self.t, dt, (P + N * 10)[k], (V + N * g.uniform(4, 14, (n, 1)) + g.normal(0, 3, (n, 3)))[k])

    def gate(self):
        """The middle of its door, the way it looks, two sides: axes of the sand."""
        m = self.now[0]
        side = [m[:3, :3] @ M.turned(np.array(v, float)) for v in ((0, 0, 1), (1, 0, 0), (0, 1, 0))]
        return m[:3, :3] @ (10 * M.out_of(np.zeros(3))) + m[:3, 3], *side

    def breath_of_door(self, dt):
        """The door opens: what it holds comes out, and again with each arm."""
        g, t = self.rng, self.second
        burst = float(step(12.6, 13.2, t) * step(15.0, 13.9, t)) + sum(0.8 * math.exp(-max(t - w - 0.15, 0) / 0.5) * (t > w + 0.15) for w in K.OUTS.values())
        n = g.poisson(46 * dt * min(burst, 1.6) * MUCH["door"])
        if n:
            c, ahead, left, up = self.gate()
            a, d = g.uniform(0, 2 * np.pi, n), np.sqrt(g.random(n))
            P = c + ahead * g.uniform(0, 90, (n, 1)) + (left * (np.cos(a) * d * 150)[:, None] + up * (np.sin(a) * d * 150)[:, None])
            R = 9 + 24 * g.random(n) ** 1.6
            P[:, 2] = np.maximum(P[:, 2], self.floor(P[:, 0], P[:, 1]) + 0.4 * R)
            go = g.uniform(18, 70, n)
            v = ahead * go[:, None] + left * (np.cos(a) * 14)[:, None] + g.normal(0, 4, (n, 3))
            self.puffs(P, R, v, np.broadcast_to(unit(ahead[:2]), (n, 2)), 0.4 * go, g.poisson(0.9 * R ** 2 / self.share), 0.7)
        n = int(dt * self.cut * 0.14 * min(burst, 1.6) * MUCH["door"])
        if n:                                                                                     # and sand pours over its sill, in a few streams, none like another
            c, ahead, left, up = self.gate()
            a, d = g.normal(1.5 * np.pi, 0.60, n), g.uniform(0.86, 1.0, n)
            P = c + ahead * g.uniform(20, 95, (n, 1)) + left * (np.cos(a) * d * 175)[:, None] + up * (np.sin(a) * d * 160)[:, None]
            k = (P[:, 2] > self.floor(P[:, 0], P[:, 1]) + 4) & (g.random(n) < 0.01 + 1.4 * np.clip((_threads(a * 5.5, np.full(n, 0.5 * t), 0.4 * d, 191) - 0.50) / 0.35, 0, 1) ** 1.6)
            P = P[k]
            n = len(P)
            self.add(P, ahead * g.uniform(4, 26, (n, 1)) + g.normal(0, 2.0, (n, 3)), *self.grains(n, 0.70, 0.8))

    def arms_fall(self, dt):
        """An arm meets the plain: a wall of sand on each side of it, all along, then the dust that runs away from it."""
        g, t = self.rng, self.second
        if self.rise and t < 15.0:
            return
        P, V, R = self.Pa, self.Va, self.R
        gap = P[:, 2] - R - self.floor(P[:, 0], P[:, 1])
        fresh = (gap < 5) & (self.bare < -1e8)
        if self.bare.max() < -1e8 and not self.rise:                                                 # they already lie there
            self.bare[gap < 25], self.hit[gap < 25] = t - 60, 0
            fresh[:] = False
        first = fresh & (V[:, 2] < -12)
        self.bare[fresh], self.hit[fresh] = t, np.where(first, -V[:, 2], 0)[fresh]
        self.bare[(gap > 40) & (t - self.bare > 0.8)] = -1e9
        age = t - self.bare
        on = np.flatnonzero((age >= 0) & (age < 1.4) & (self.hit > 12))
        if not len(on):
            return
        go = np.zeros_like(P)
        go[:-1] = P[1:] - P[:-1]
        go[self.last > 0] = go[np.flatnonzero(self.last) - 1]
        long = np.linalg.norm(go, axis=1)
        side = np.stack([-go[:, 1], go[:, 0]], 1) / np.maximum(np.hypot(go[:, 0], go[:, 1]), 1e-3)[:, None]
        hit = np.minimum(self.hit, 190.0)
        inside = lambda q: (np.abs(q[:, :2]) < B.HALF - 15).all(1)
        # walls
        many = MUCH["arms"] * dt * self.cut * 0.020 * (R[on] / 55) * (long[on] / 20) * (hit[on] / 120) * np.exp(-age[on] / 0.26)
        i = np.repeat(on, g.poisson(np.maximum(many, 0)))
        n = len(i)
        if n:
            s = np.where(g.random(n) < 0.5, -1.0, 1.0)
            f = g.random(n)
            place = i + f
            force = _threads(place * 20 / 60.0, 3.1 * s + 0.4 * self.hit[i] / 100, np.full(n, 0.6 * t), 151)
            k = g.random(n) < 0.05 + force ** 1.6
            i, s, f, force = i[k], s[k], f[k], force[k]
            n = len(i)
            layer = np.abs(g.normal(0, 1, n))
            fast = hit[i] * (0.20 + 1.05 * force) * np.exp(-0.36 * layer) * np.exp(-0.5 * age[i])
            lean = np.radians(np.clip(38 + 34 * (0.5 - force) + 12 * layer + g.normal(0, 7, n), 8, 78))
            q = P[i] + go[i] * f[:, None]
            q[:, :2] += side[i] * (s * (0.72 * R[i] + 3 + 7 * layer))[:, None]
            q[:, 2] = self.floor(q[:, 0], q[:, 1]) + 2 + 10 * g.random(n)
            v = np.zeros((n, 3))
            v[:, :2] = side[i] * (s * fast * np.sin(lean))[:, None] + go[i][:, :2] / np.maximum(long[i], 1)[:, None] * (0.16 * fast)[:, None]
            v[:, 2] = fast * np.cos(lean)
            k = inside(q)
            self.add(q[k], v[k] + g.normal(0, 1.8, (k.sum(), 3)), *self.grains(int(k.sum()), 0.66), np.clip(0.6 * (force[k] - 0.42), 0, 0.30))
        # dust that runs away along the ground
        many = MUCH["dust"] * dt * 24 * 0.60 * (hit[on] / 120) * np.exp(-age[on] / 0.45) * (R[on] / 55) * (long[on] / 20)
        i = np.repeat(on, g.poisson(np.maximum(many, 0)))
        n = len(i)
        if n:
            s = np.where(g.random(n) < 0.5, -1.0, 1.0)
            q = P[i] + go[i] * g.random((n, 1))
            way = side[i] * s[:, None]
            r = (7 + 22 * g.random(n) ** 1.6) * (0.55 + 0.45 * hit[i] / 120)
            q[:, :2] += way * (R[i] * g.uniform(0.7, 1.5, n) + 0.5 * r)[:, None]
            q[:, 2] = self.floor(q[:, 0], q[:, 1]) + 0.45 * r
            f = hit[i] * g.uniform(0.18, 0.62, n)
            v = np.concatenate([way * f[:, None], (0.22 * f * g.random(n))[:, None]], 1)
            k = inside(q)
            if k.any():
                self.puffs(q[k], r[k], v[k], way[k], 0.4 * f[k], g.poisson(1.9 * r[k] ** 2 / self.share), 1.25, np.clip(0.5 * (g.random(int(k.sum())) - 0.45), 0, 0.3))
        # and pieces of the crust
        many = dt * 0.75 * (hit[on] / 120) * np.exp(-age[on] / 0.16) * (long[on] / 20) * 3.0
        i = np.repeat(on, g.poisson(np.maximum(many, 0)))
        n = len(i)
        if n:
            s, l, f = np.where(g.random(n) < 0.5, -1.0, 1.0), np.radians(g.uniform(15, 60, n)), hit[i] * g.uniform(0.25, 0.85, n)
            q = P[i] + go[i] * g.random((n, 1))
            q[:, :2] += side[i] * (s * 0.9 * R[i])[:, None]
            q[:, 2] = self.floor(q[:, 0], q[:, 1]) + 6
            k = inside(q)
            self.blocks.leave(self.t, dt, q[k], np.concatenate([side[i] * (s * f * np.sin(l))[:, None], (f * np.cos(l))[:, None]], 1)[k])

    def roars(self, dt):
        """What its cry drives out of its throat: a cone of sand and dust that turns as its teeth turn."""
        g, t = self.rng, self.second
        much = float(step(2.35, 3.0, t) * step(6.4, 4.9, t))
        if much <= 0:
            return
        c, ahead, left, up = self.gate()
        m = self.now[0]
        c = m[:3, :3] @ (10 * M.out_of(M.MOUTH + np.array([0, 0, 3.0]))) + m[:3, 3]
        n = int(dt * self.cut * 0.30 * much * MUCH["cry"] * (0.10 + 0.90 * math.exp(-max(t - 2.5, 0) / 0.35)))
        a, d = g.uniform(0, 2 * np.pi, n), 0.30 + 0.66 * np.sqrt(g.random(n))
        force = _threads(np.cos(a - 1.7 * t) * 2.6, np.sin(a - 1.7 * t) * 2.6, np.full(n, 1.2 * t), 211)
        k = g.random(n) < 0.05 + force ** 1.6
        a, d, force = a[k], d[k], force[k]
        n = len(a)
        out, round_ = left * np.cos(a)[:, None] + up * np.sin(a)[:, None], -left * np.sin(a)[:, None] + up * np.cos(a)[:, None]
        fast = (70 + 110 * force) * (0.75 + 0.4 * g.random(n)) * (0.5 + 0.5 * much)
        P = c + out * (d * 10 * M.WIDE)[:, None] + ahead * (g.random(n) * 40)[:, None]
        self.add(P, ahead * fast[:, None] + out * (fast * d * 0.22)[:, None] + round_ * (fast * 0.36)[:, None] + g.normal(0, 2.5, (n, 3)), *self.grains(n, 0.34, 0.55))
        n = g.poisson(34 * dt * much * (0.05 + 0.75 * math.exp(-max(t - 2.45, 0) / 0.22)))                 # a puff first, then one sees down its throat
        a, d = g.uniform(0, 2 * np.pi, n), 0.75 * np.sqrt(g.random(n))
        out = left * np.cos(a)[:, None] + up * np.sin(a)[:, None]
        R, fast = 9 + 20 * g.random(n) ** 1.6, g.uniform(60, 130, n)
        self.puffs(c + out * (d * 10 * M.WIDE)[:, None] + ahead * 30, R, ahead * fast[:, None] + out * (0.2 * d * fast)[:, None], np.broadcast_to(unit(ahead[:2]), (n, 2)), 0.3 * fast, g.poisson(0.9 * R ** 2 / self.share), 0.6)
        # the plain in front of it is swept
        n = g.poisson(40 * dt * much)
        P = c * (1, 1, 0) + ahead * (1, 1, 0) * g.uniform(120, 900, (n, 1)) + left * (1, 1, 0) * g.normal(0, 190, (n, 1))
        R = 6 + 14 * g.random(n) ** 1.6
        P[:, 2] = self.floor(P[:, 0], P[:, 1]) + 0.4 * R
        go = g.uniform(20, 60, n)
        self.puffs(P, R, ahead * (1, 1, 0) * go[:, None] + (0, 0, 3), np.broadcast_to(unit(ahead[:2]), (n, 2)), 0.5 * go, g.poisson(1.1 * R ** 2 / self.share), 0.7)

    def sucked(self, dt):
        """It breathes in: threads of sand leave the plain and its arms, and go into its throat, turning."""
        g, t = self.rng, self.second
        c, ahead, left, up = self.gate()
        much = float(step(1.0, 3.0, t))
        n = int(dt * self.cut * 0.16 * much * MUCH["breath"])
        a, d, l = g.uniform(0, 2 * np.pi, n), g.uniform(90, 330, n), g.uniform(60, 780, n)
        w = _threads(np.cos(a + 0.004 * l + 0.8 * t) * 2.2, np.sin(a + 0.004 * l + 0.8 * t) * 2.2, l / 260 + 0.9 * t, 231)
        k = g.random(n) < 0.02 + w ** 2.2
        a, d, l = a[k], d[k], l[k]
        n = len(a)
        out, round_ = left * np.cos(a)[:, None] + up * np.sin(a)[:, None], -left * np.sin(a)[:, None] + up * np.cos(a)[:, None]
        P = c + ahead * l[:, None] + out * d[:, None]
        k = P[:, 2] > self.floor(P[:, 0], P[:, 1]) + 3
        fast = 55 + 60 * g.random(n)
        v = -ahead * fast[:, None] - out * (0.30 * fast)[:, None] + round_ * (0.45 * fast)[:, None] + g.normal(0, 3, (n, 3))
        self.add(P[k], v[k], *self.grains(int(k.sum()), 0.30, 0.5))

    # .......................................................................... time
    def step(self, dt=1 / S.FPS):
        t, c = self.t, self.cell
        self.emit(dt)
        n, k, u = self.n, dt / c, self.u
        u = [B._carry(q, *u, k) for q in u]
        Q = B._give(self.x, self.v, self.vt, self.m, n, u[0], dt, self.x0, c, self.shape)
        air = 1.2 * c ** 3
        u = [(air * q + Q[e + 1]) / (air + Q[0]) for e, q in enumerate(u)]
        # its body and the plain push the air
        o, f = (self.x0 - self.x1) / self.cell1, c / self.cell1
        inside = np.clip(0.5 - _sampled(self.D, o, f, self.shape) / c, 0, 1) * min(9 * dt, 0.9)
        u = [q + (_sampled(self.bv[e], o, f, self.shape) - q) * inside for e, q in enumerate(u)]
        X, Y = self.here[0][:, :, 0], self.here[1][:, :, 0]
        gx, gy, _ = self.flows(X, Y)
        up = self.here[2][0, 0][None, None] - self.floor(X, Y)[:, :, None]                                 # how far above the sand
        hold = np.clip(0.5 - up / c, 0, 1) * 0.9 + np.where(up > -0.5 * c, np.exp(-np.clip(up, 0, None) / 50.0), 0) * min(1.6 * dt, 0.5)
        for e, q in enumerate((0.85 * gx, 0.85 * gy, 0 * gx)):
            u[e] = (u[e] + (q[:, :, None] - u[e]) * (hold if e < 2 else np.clip(0.5 - up / c, 0, 1) * 0.9)).astype(np.float32)
        z = np.maximum(up, 0) / 400
        gust = (0.45 + 0.55 * np.minimum(z, 1.6)) * (1 + 0.35 * math.sin(0.8 * t))
        for e in range(2):
            u[e] += ((self.wind[e] * gust).astype(np.float32) - u[e]) * np.float32(min(0.10 * dt, 1))
        if self.clip == "Roar":
            self.blast(u, dt)
        B.still(u, self.lap)
        self.u = u
        for e in range(2):
            self.birth[e] = np.stack([B._carry(q, *u, k) for q in self.birth[e]])
            if t + dt - self.laid[e] > B.LIFE:
                self.birth[e], self.laid[e], self.shift[e] = self.here.copy(), t + dt, self.rng.uniform(0, 500, 3)
        g = [np.gradient(q) for q in u]
        whirl = np.sqrt((g[2][1] - g[1][2]) ** 2 + (g[0][2] - g[2][0]) ** 2 + (g[1][0] - g[0][1]) ** 2) + 0.05 * np.sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2)
        touch = np.zeros(n, np.uint8)
        _go(self.x, self.v, self.vt, self.own, n, *u, whirl.astype(np.float32), self.D, self.bv, self.x1, self.cell1, dt, t, self.x0, c, self.F, self.f0, self.cf, touch)
        self.t, self.second, self.now = t + dt, self.second + dt, self.after
        if self.rise:
            self.set_ground()
        self.solid(dt)
        self.blocks.fly(dt)
        self.lands(np.flatnonzero(touch == 1), dt)
        stays = np.flatnonzero(touch == 2)                                                        # what lies on it is seen on its shell, no longer in the air
        stays = stays[self.rng.random(len(stays)) < 1 - math.exp(-dt / 0.35)]
        self.vt[stays], self.area[stays] = 0, 0
        self.free = np.concatenate([self.free, stays])
        thin = self.vt[:n] < 14
        self.area[:n][thin] *= 1 - 0.040 * dt
        self.size[:n][thin] += 0.30 * dt
        out = np.flatnonzero((np.abs(self.x[:n, :2]) > B.HALF + 60).any(1) & (self.vt[:n] > 0))
        self.vt[out], self.area[out] = 0, 0
        self.free = np.concatenate([self.free, out])

    def blast(self, u, dt):
        """The breath of its cry drags the air along."""
        much = float(step(2.35, 3.0, self.second) * step(6.4, 4.9, self.second))
        if much <= 0:
            return
        c, ahead, *_ = self.gate()
        q = [self.here[e] - c[e] for e in range(3)]
        l = sum(v * a for v, a in zip(q, ahead))
        d = np.sqrt(np.maximum(sum(v * v for v in q) - l * l, 0))
        w = (np.exp(-(d / (95 + 0.20 * np.maximum(l, 0))) ** 2) * (l > 20) * np.exp(-np.maximum(l, 0) / 420) * min(4 * dt, 1) * much).astype(np.float32)
        for e in range(3):
            u[e] += (95 * ahead[e] - u[e]) * w

    def lands(self, hit, dt):
        """Where stones land, dust starts; the rest stays on the ground."""
        self.rain.append((self.second, float(self.m[hit[self.vt[hit] > 14]].sum())))
        if not len(hit):
            return
        r = self.rng
        big = self.vt[hit] > 14
        k = hit[big]
        k = k[r.random(len(k)) < min(260 * dt / max(len(k), 1), 1)]
        n = len(k)
        if n:                                                                             # it breaks there like water at the foot of a fall
            c, R, a = self.x[k].astype(float), 7 + 22 * r.random(n) ** 1.6, r.uniform(0, 2 * np.pi, n)
            out, go = np.stack([np.cos(a), np.sin(a)], 1), r.uniform(5, 22, n)
            c[:, 2] = self.floor(c[:, 0], c[:, 1]) + 0.45 * R
            self.puffs(c, R, np.concatenate([out * go[:, None], (0.45 * go * r.random(n))[:, None]], 1), out, 0.5 * go, r.poisson(0.9 * R ** 2 / self.share), 0.55)
        dust = hit[big & (r.random(len(hit)) < 0.40)]
        gone = hit[big & ~np.isin(hit, dust)]
        fine = hit[~big]
        fall, a = np.linalg.norm(self.v[dust], axis=1), r.uniform(0, 2 * np.pi, len(dust))
        self.v[dust, 0], self.v[dust, 1] = 0.5 * self.v[dust, 0] + 0.36 * np.cos(a) * fall, 0.5 * self.v[dust, 1] + 0.36 * np.sin(a) * fall
        self.v[dust, 2] = 0.32 * fall * r.random(len(dust)) ** 2
        self.vt[dust], self.m[dust], self.area[dust], self.size[dust] = np.exp(r.normal(np.log(2.6), 0.5, len(dust))), 0.092 * self.m[dust], 3.8 * self.area[dust], r.uniform(1.4, 4.0, len(dust))
        self.v[fine, 2] = np.abs(self.v[fine, 2]) * 0.3
        gone = np.concatenate([gone, fine[r.random(len(fine)) < 0.10]])
        self.vt[gone], self.area[gone] = 0, 0
        self.free = np.concatenate([self.free, gone])


def combed(storm, heavy, dust, cell=20.0):
    """How much of the light each grain stops, once the thin haze that hides everything has been combed out: what is dense stays, plumes and sheets, what is thin goes.
    heavy, dust: from which density on (square metres in a cubic metre) it starts to be seen, from which one all of it is; how much is left of the thinnest; dose."""
    n, area = storm.n, storm.area.copy()
    for (low, high, least, dose), ok in ((heavy, storm.vt[:n] >= 14), (dust, (storm.vt[:n] > 0) & (storm.vt[:n] < 14))):
        k = np.flatnonzero(ok)
        if not len(k):
            continue
        x = storm.x[k]
        i = ((x - (x.min(0) - 2 * cell)) / cell).astype(np.int64)
        shape = tuple(i.max(0) + 3)
        at = np.ravel_multi_index(i.T, shape)
        many = ndi.gaussian_filter((np.bincount(at, area[k], int(np.prod(shape))).reshape(shape) / cell ** 3).astype(np.float32), 1.0).ravel()[at]
        area[k] *= dose * (least + (1 - least) * step(math.log(low), math.log(high), np.log(np.maximum(many, 1e-9))))
    return area


def running(t, frame, wind, reach=150.0):
    """What sand_light.picture asks of `low`: threads of sand that the wind drives over the ground, no higher than a knee (harvester_dust, which counts in eighths
    of a metre), on what is near the camera only; they leave the crest that hides the rest. wind: the way it goes, level."""
    import harvester_dust as H
    from sand_light import PASSES, SAND
    a = unit(np.array(wind, float))

    def low(C, V, far, light, eye, m, f, E, haze, vis):
        k = H.S
        h, w = V.shape
        j, i = np.meshgrid((np.arange(w) + 0.5 - w / 2) / f, (h / 2 - np.arange(h) - 0.5) / f)
        near = far < reach
        end = np.where(near, far, 0).astype(np.float32)
        ground = (eye[2] + end * (j * m[0, 2] + i * m[1, 2] - m[2, 2])).astype(np.float32)
        top = np.argmax(near, 0)                                                                   # the crest, column by column
        c = np.flatnonzero(near.any(0) & (top > 0))
        for up in range(1, 60):
            r = top[c] - up
            c = c[r >= 0]
            r = r[r >= 0]
            ground[r, c], end[r, c] = ground[top[c], c], end[top[c], c] + 1.5
        H._low(C, V, end * k, ground * k, a, t, np.asarray(eye, float) * k, m, f, light.through, light.shut, light.basis, light.o * k, light.cell * k, light.above, light.o2 * k, light.c2 * k,
               light.side, light.tilt, light.o3 * k, light.c3 * k, E, haze * 0.62, haze, vis * k, SAND, np.array(PASSES), frame)
    return low
