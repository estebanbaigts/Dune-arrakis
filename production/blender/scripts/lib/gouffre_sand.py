"""The sand that pours from the Gouffre when it stands up, whatever its shape: grain by grain, in moving air. Plain numpy and numba, no Blender.

The laws are those of sand_burst: a fluid on a grid, grains that weigh on it, stones that fall and dust that hangs. Here nothing explodes: the sand that lies
on the body slides down it, leaves its edges in curtains, takes seconds to reach the plain, and raises there the dust that hides the feet.

Metres, in the axes of the place: the middle of the plain at 0, z above it.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy import ndimage as ndi

import sand_burst as B
from rock import noise

G = 9.81


@nb.njit(parallel=True, fastmath=True, cache=True)
def _fall(x, v, vt, own, n, u, vv, w, whirl, D, x1, cell1, dt, t, x0, cell, F, f0, cf, touch):
    """One step for every grain (see sand_burst._fly). D: distance to the body, which stands still; F: how high the sand is on the plain."""
    for q in nb.prange(n):
        if vt[q] <= 0:
            continue
        a, b, c = (x[q, 0] - x0[0]) / cell, (x[q, 1] - x0[1]) / cell, (x[q, 2] - x0[2]) / cell
        U, V_, Wz = B._at(u, a, b, c), B._at(vv, a, b, c), B._at(w, a, b, c)
        s = B._at(whirl, a, b, c)
        r = B._rough(x[q, 0] + 1.5 * own[q], x[q, 1] - 1.5 * own[q], x[q, 2], t)
        k = dt * G / vt[q]
        gust = 0.30 * s * min(1.0, 14.0 / vt[q] + 0.25)
        v[q, 0] = (v[q, 0] + k * (U + gust * r[0])) / (1 + k)
        v[q, 1] = (v[q, 1] + k * (V_ + gust * r[1])) / (1 + k)
        v[q, 2] = (v[q, 2] - G * dt + k * (Wz + gust * r[2])) / (1 + k)
        for e in range(3):
            x[q, e] += v[q, e] * dt
        a, b, c = (x[q, 0] - x1[0]) / cell1, (x[q, 1] - x1[1]) / cell1, (x[q, 2] - x1[2]) / cell1
        d = B._at(D, a, b, c)
        skin = 0.3 + 2.2 * own[q]
        if d < skin:                                                                 # it lies on the body: it slides, more or less fast
            h = 0.6
            g0, g1, g2 = B._at(D, a + h, b, c) - B._at(D, a - h, b, c), B._at(D, a, b + h, c) - B._at(D, a, b - h, c), B._at(D, a, b, c + h) - B._at(D, a, b, c - h)
            l = 1.0 / np.sqrt(g0 * g0 + g1 * g1 + g2 * g2 + 1e-9)
            g0, g1, g2 = g0 * l, g1 * l, g2 * l
            push = min(skin - d, 12.0)
            x[q, 0] += g0 * push
            x[q, 1] += g1 * push
            x[q, 2] += g2 * push
            into = v[q, 0] * g0 + v[q, 1] * g1 + v[q, 2] * g2
            if into < 0:
                v[q, 0] -= 1.15 * into * g0
                v[q, 1] -= 1.15 * into * g1
                v[q, 2] -= 1.15 * into * g2
            f = 1 - min(0.22 * dt, 0.5)
            v[q, 0], v[q, 1], v[q, 2] = f * v[q, 0], f * v[q, 1], f * v[q, 2]
        a, b = min(max((x[q, 0] - f0) / cf, 0.0), F.shape[1] - 1.001), min(max((x[q, 1] - f0) / cf, 0.0), F.shape[0] - 1.001)
        i, j = int(b), int(a)
        g, h = b - i, a - j
        floor = (F[i, j] * (1 - h) + F[i, j + 1] * h) * (1 - g) + (F[i + 1, j] * (1 - h) + F[i + 1, j + 1] * h) * g
        if x[q, 2] < floor:
            x[q, 2] = floor + 0.5
            touch[q] = 1


@nb.njit(parallel=True, cache=True)
def _flow(p, size, t, s):
    """Where the sand runs: threads that wander. 0..1."""
    out = np.empty(len(p), np.float32)
    for i in nb.prange(len(p)):
        x, y, z = p[i, 0] / size, p[i, 1] / size, p[i, 2] / size
        a = noise(x, y, z * 0.35 + 0.05 * t, s) * 0.5 + noise(2.3 * x, 2.3 * y, 0.8 * z + 0.12 * t, s + 1) * 0.3 + noise(6.1 * x, 6.1 * y, 2.1 * z + 0.3 * t, s + 2) * 0.2
        out[i] = a
    return out


def distance(points, cell=6.0, high=B.HIGH):
    """Metres to the body, on a grid: less than 0 on it. points: metres."""
    n = (int(2 * B.HALF / cell) + 1, int(2 * B.HALF / cell) + 1, int((high + 50) / cell) + 1)
    x1 = np.array([-B.HALF, -B.HALF, -50.0])
    full = np.zeros(n, bool)
    i = np.round((points - x1) / cell).astype(int)
    i = i[((i >= 0) & (i < n)).all(1)]
    full[i[:, 0], i[:, 1], i[:, 2]] = True
    return (ndi.distance_transform_edt(~full) * cell - 0.5 * cell).astype(np.float32), x1


class Rocks(B.Blocks):
    """Slabs of dry crust that come off it and fall with the sand."""

    def leave(self, t, dt, P, V):
        g = self.rng
        i = np.flatnonzero(~self.alive & (self.r == 0))[: len(P)]
        self.x[i], self.v[i] = P[: len(i)], V[: len(i)]
        self.r[i] = 1.2 + 8.0 * g.random(len(i)) ** 4
        self.alive[i] = True

    def fly(self, dt):
        g, b, k = self.rng, self.b, np.flatnonzero(self.alive)
        if not len(k):
            return
        self.v[k, 2] -= G * dt
        fast = np.linalg.norm(self.v[k], axis=1)
        self.v[k] *= (1 - 0.0011 * fast / np.sqrt(self.r[k]) * dt * 1.5)[:, None]
        self.x[k] += self.v[k] * dt
        self.angle[k] += self.turn[k] * dt
        many = dt / b.share * 34 * self.r[k] ** 1.6 * (fast / 60)                                # its trail
        q = np.repeat(k, g.poisson(many))
        n = len(q)
        if n:
            e = g.normal(0, 1, (n, 3))
            b.add(self.x[q] - self.v[q] * g.random((n, 1)) * dt + e * self.r[q, None] * 0.7, self.v[q] * g.uniform(0.10, 0.80, (n, 1)) + e * 1.6, *b.grains(n, 0.80, 0.5), 0.0)
        down = k[self.x[k, 2] < b.floor(self.x[k, 0], self.x[k, 1]) + 0.3 * self.r[k]]
        q = np.repeat(down, (120 * self.r[down] ** 1.9 / b.share).astype(int))
        n = len(q)
        if n:
            a, u = g.uniform(0, 2 * np.pi, n), g.random(n)
            hit = np.linalg.norm(self.v[q], axis=1)
            v = np.stack([hit * 0.42 * u * np.cos(a), hit * 0.42 * u * np.sin(a), hit * 0.55 * g.random(n) ** 1.6 * (1.1 - u)], 1)
            b.add(self.x[q] + g.normal(0, 0.5, (n, 3)) * self.r[q, None] + (0, 0, 2), v, *b.grains(n, 0.30, 0.9), 0.0)
        self.alive[down] = False


class Cascade(B.Burst):
    """step() brings the sand to the next moment. points, normals, area: the body (metres, square metres for each point); bank: how high the plain is, on a
    square grid (step cf, from f0). pours: (places, strength) where sand falls out of it, besides what slides off its back."""

    def __init__(self, points, normals, area, bank, f0, cf, pours=(), wind=(9.0, 0.0), many=3_600_000, cell=18.0, seed=4, room=1.35, strength=1.0, slides=0.50, mist=300.0):
        self.cell, self.rng, self.t, self.watched = cell, np.random.default_rng(seed), 100.0, None
        self.shape = (int(2 * B.HALF / cell), int(2 * B.HALF / cell), int(B.HIGH / cell))
        self.x0 = np.array([-B.HALF + cell / 2, -B.HALF + cell / 2, cell / 2])
        self.u = [np.zeros(self.shape, np.float32) for _ in range(3)]
        self.share, self.many, self.n = 8_000_000 / many, int(many * room), 0
        self.cut, self.strength, self.slides, self.mist = many, strength, slides, mist
        self.x, self.v = np.zeros((self.many, 3), np.float32), np.zeros((self.many, 3), np.float32)
        self.vt, self.m, self.area, self.size, self.own, self.tint = (np.zeros(self.many, np.float32) for _ in range(6))
        self.free = np.zeros(0, np.int64)
        self.here = np.stack(np.meshgrid(*(self.x0[e] + cell * np.arange(self.shape[e]) for e in range(3)), indexing="ij")).astype(np.float32)
        self.birth, self.laid, self.shift = [self.here.copy(), self.here.copy()], [self.t, self.t - 0.5 * B.LIFE], self.rng.uniform(0, 500, (2, 3))
        self.lap = B.spread(self.shape)
        self.hole, self.wind = np.array([0.0, 0.0, 1.0, 1.0]), wind
        self.F, self.f0, self.cf = bank.astype(np.float32), f0, cf
        self.D, self.x1 = distance(points)
        self.cell1 = 6.0
        i = np.stack(np.meshgrid(*(((self.x0[e] - self.x1[e]) + cell * np.arange(self.shape[e])) / self.cell1 for e in range(3)), indexing="ij"))
        d = ndi.map_coordinates(self.D, i, order=1, mode="nearest")
        self.inside = np.clip(0.5 - d / cell, 0, 1).astype(np.float32)                         # the air goes round the body
        # what lies on its back, and where it meets the plain
        up = (normals[:, 2] > 0.12) & (points[:, 2] > 25) & (np.abs(points[:, :2]) < B.HALF - 60).all(1)
        w = area * np.clip(normals[:, 2], 0, 1) * up
        self.back = points[up], normals[up], np.cumsum(w[up]) / w[up].sum()
        low = np.abs(points[:, 2]) < 12
        self.foot = points[low & (np.abs(points[:, :2]) < B.HALF - 60).all(1)]
        self.pours = pours
        self.blocks = Rocks(self, many=900)
        self.begun = self.t

    def floor(self, x, y):
        a, b = np.clip((np.asarray(x) - self.f0) / self.cf, 0, self.F.shape[1] - 1.001), np.clip((np.asarray(y) - self.f0) / self.cf, 0, self.F.shape[0] - 1.001)
        return self.F[b.astype(int), a.astype(int)]

    def emit(self, dt):
        g, t = self.rng, self.t - self.begun
        per = dt * self.cut * self.strength
        # what slides from its back: threads, that become curtains at its edges
        n = int(self.slides * per * (0.35 + 0.65 * np.exp(-t / 9.0)))
        P, N, W = self.back
        i = np.searchsorted(W, g.random(n)).clip(0, len(P) - 1)
        i = i[g.random(n) < np.clip((_flow(P[i].astype(np.float64), 80.0, t, 83) - 0.575) * 15, 0.012, 1)]
        n = len(i)
        slope = np.stack([N[i, 0] * N[i, 2], N[i, 1] * N[i, 2], N[i, 2] ** 2 - 1], 1)
        self.add(P[i] + N[i] * g.uniform(2, 5, (n, 1)) + g.normal(0, 1.0, (n, 3)), slope * g.uniform(12, 40, (n, 1)) + g.normal(0, 1.0, (n, 3)), *self.grains(n, 0.80, 0.62))
        # what pours out of it
        for place, much, wide in self.pours:
            n = int(per * much)
            j = g.integers(0, len(place), n)
            j = j[g.random(n) < np.clip((_flow(place[j].astype(np.float64), 60.0, t, 57) - 0.47) * 8, 0.05, 1)]
            n = len(j)
            self.add(place[j] + g.normal(0, wide, (n, 3)) * (1, 1, 0.3), g.normal(0, 1.4, (n, 3)) - (0, 0, 6), *self.grains(n, 0.74))
        # the dust at its feet, that rolls away from them
        if len(self.foot):
            n = g.poisson(420 * dt * (0.35 + 0.65 * np.exp(-t / 5.0)))
            j = g.integers(0, len(self.foot), n)
            c = self.foot[j]
            a = g.uniform(0, 2 * np.pi, n)
            out = np.stack([np.cos(a), np.sin(a)], 1)
            R = 12 + 36 * g.random(n) ** 1.8
            c = np.concatenate([c[:, :2] + out * 130 * g.random((n, 1)) ** 1.3, (self.floor(c[:, 0], c[:, 1]) + 0.4 * R)[:, None]], 1)
            go = g.uniform(4, 26, n) * (0.4 + 0.6 * np.exp(-t / 8.0))
            self.puffs(c, R, np.concatenate([out * go[:, None], (0.35 * go * g.random(n))[:, None]], 1), out, 0.5 * go, g.poisson(0.70 * R ** 2 / self.share), 0.42)
        # and slabs of crust
        n = g.poisson(26 * dt * (0.4 + np.exp(-t / 7.0)))
        i = np.searchsorted(W, g.random(n)).clip(0, len(P) - 1)
        self.blocks.leave(self.t, dt, P[i] + N[i] * 12, N[i] * g.uniform(4, 16, (n, 1)) + g.normal(0, 3, (n, 3)))

    def pack(self):
        """Forget what is no longer in the air, and what only served to compute."""
        i = np.flatnonzero(self.vt[: self.n] > 0)
        for k in ("x", "v", "vt", "m", "area", "size", "own", "tint"):
            setattr(self, k, getattr(self, k)[i])
        self.n = self.many = len(i)
        self.free = np.zeros(0, np.int64)
        self.back = self.foot = self.here = self.inside = self.lap = None

    def step(self, dt=1 / 12):
        t, c = self.t, self.cell
        self.emit(dt)
        n, k, u = self.n, dt / c, self.u
        u = [B._carry(q, *u, k) for q in u]
        S = B._give(self.x, self.v, self.vt, self.m, n, u[0], dt, self.x0, c, self.shape)
        air = 1.2 * c ** 3
        u = [(air * q + S[e + 1]) / (air + S[0]) for e, q in enumerate(u)]
        hold = 1 - self.inside * min(8 * dt, 0.9)
        u = [q * hold for q in u]
        z = (np.arange(self.shape[2]) * c + self.x0[2]) / 400
        gust = (0.45 + 0.55 * np.minimum(z, 1.6)) * (1 + 0.35 * np.sin(0.8 * t))
        for e in range(2):
            u[e] += ((self.wind[e] * gust)[None, None].astype(np.float32) - u[e]) * np.float32(min(0.10 * dt, 1))
        B.still(u, self.lap)
        self.u = u
        for e in range(2):
            self.birth[e] = np.stack([B._carry(q, *u, k) for q in self.birth[e]])
            if t + dt - self.laid[e] > B.LIFE:
                self.birth[e], self.laid[e], self.shift[e] = self.here.copy(), t + dt, self.rng.uniform(0, 500, 3)
        g = [np.gradient(q) for q in u]
        whirl = np.sqrt((g[2][1] - g[1][2]) ** 2 + (g[0][2] - g[2][0]) ** 2 + (g[1][0] - g[0][1]) ** 2) + 0.05 * np.sqrt(u[0] ** 2 + u[1] ** 2 + u[2] ** 2)
        touch = np.zeros(n, np.uint8)
        _fall(self.x, self.v, self.vt, self.own, n, *u, whirl.astype(np.float32), self.D, self.x1, self.cell1, dt, t, self.x0, c, self.F, self.f0, self.cf, touch)
        self.t = t + dt
        self.blocks.fly(dt)
        hit = np.flatnonzero(touch)
        if len(hit):                                                                          # where stones land, dust starts; the rest stays on the ground
            r = self.rng
            big = self.vt[hit] > 14
            k = hit[big]
            k = k[r.random(len(k)) < min(self.mist * dt / max(len(k), 1), 1)]
            n = len(k)
            if n:                                                                             # it breaks there like water at the foot of a fall
                c, R, a = self.x[k].astype(float), 14 + 34 * r.random(n) ** 1.6, r.uniform(0, 2 * np.pi, n)
                out, go = np.stack([np.cos(a), np.sin(a)], 1), r.uniform(5, 24, n)
                c[:, 2] = self.floor(c[:, 0], c[:, 1]) + 0.45 * R
                self.puffs(c, R, np.concatenate([out * go[:, None], (0.45 * go * r.random(n))[:, None]], 1), out, 0.5 * go, r.poisson(0.70 * R ** 2 / self.share), 0.42)
            dust = hit[big & (r.random(len(hit)) < 0.42)]
            gone = hit[big & ~np.isin(hit, dust)]
            fine = hit[~big]
            fall, a = np.linalg.norm(self.v[dust], axis=1), r.uniform(0, 2 * np.pi, len(dust))
            self.v[dust, 0], self.v[dust, 1] = 0.5 * self.v[dust, 0] + 0.40 * np.cos(a) * fall, 0.5 * self.v[dust, 1] + 0.40 * np.sin(a) * fall
            self.v[dust, 2] = 0.34 * fall * r.random(len(dust)) ** 2
            self.vt[dust], self.m[dust], self.area[dust], self.size[dust] = np.exp(r.normal(np.log(2.6), 0.5, len(dust))), 0.092 * self.m[dust], 4.2 * self.area[dust], r.uniform(1.4, 4.0, len(dust))
            self.v[fine, 2] = np.abs(self.v[fine, 2]) * 0.3
            gone = np.concatenate([gone, fine[r.random(len(fine)) < 0.10]])
            self.vt[gone], self.area[gone] = 0, 0
            self.free = np.concatenate([self.free, gone])
        thin = self.vt[:n] < 14
        self.area[:n][thin] *= 1 - 0.045 * dt
        self.size[:n][thin] += 0.30 * dt
        out = np.flatnonzero((np.abs(self.x[:n, :2]) > B.HALF + 100).any(1) & (self.vt[:n] > 0))      # gone with the wind
        self.vt[out], self.area[out] = 0, 0
        self.free = np.concatenate([self.free, out])
