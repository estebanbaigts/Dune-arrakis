"""The yard: tools for a machine as large as a building. Flat armour cut in plates, girders, catwalks, ladders, pipes, lamps.
One unit is five metres (see harvester_plan): a guard rail stands 0.22 high, the rungs of a ladder are 0.06 apart."""
from __future__ import annotations

import numpy as np
from shapely.geometry import LineString, Polygon, box as rect

from hull_parts import SCREW, pieces, screws, stamp
from parts import Part, box, lathe, plate, ribbon, rod, sheet, tube, unit
from skin import Chart

X, Y, Z = np.eye(3)
RAIL = 0.22                   # height of a guard rail
rng = np.random.default_rng(41)


class Patch:
    """A side of a body, given by its four corners in turn: a flat map in units, u along a-b, v along a-d. inside: a point of the body."""

    def __init__(self, a, b, c, d, inside):
        self.k = np.array([a, b, c, d], float)
        self.U, self.V = (np.linalg.norm(self.k[1] - self.k[0]) + np.linalg.norm(self.k[2] - self.k[3])) / 2, (np.linalg.norm(self.k[3] - self.k[0]) + np.linalg.norm(self.k[2] - self.k[1])) / 2
        mid = self.k.mean(0)
        n = unit(np.cross(self.k[2] - self.k[0], self.k[3] - self.k[1]))
        self.n = n * np.sign(n @ (mid - np.asarray(inside, float)))
        self.chart = Chart(self.at)
        self.chart.out = lambda p: np.broadcast_to(self.n, p.shape)
        self.region = rect(0, 0, self.U, self.V)

    def at(self, u, v, up=0.0):
        s, t = np.asarray(u, float)[..., None] / self.U, np.asarray(v, float)[..., None] / self.V
        a, b, c, d = self.k
        return (a * (1 - s) + b * s) * (1 - t) + (d * (1 - s) + c * s) * t + self.n * up

    def quad(self, s0, t0, s1, t1):
        """A rectangle given by shares of the two sides."""
        return rect(s0 * self.U, t0 * self.V, s1 * self.U, t1 * self.V)


def bricks(region, row, brick, seed=0, upright=False):
    """Lines that cut a region in rows, and each row in plates whose joints do not line up."""
    r = np.random.default_rng(seed)
    x0, y0, x1, y1 = region.bounds
    if upright:
        x0, y0, x1, y1 = y0, x0, y1, x1
    n = max(int(round((y1 - y0) / row)), 1)
    ys = np.linspace(y0, y1, n + 1)
    ys[1:-1] += r.uniform(-0.16, 0.16, n - 1) * row
    out = [[(x0 - 1, y), (x1 + 1, y)] for y in ys[1:-1]]
    for a, b in zip(ys[:-1], ys[1:]):
        x = x0 + brick * r.uniform(0.25, 1.0)
        while x < x1 - 0.25 * brick:
            out.append([(x, a - 1e-4), (x, b + 1e-4)])
            x += brick * r.uniform(0.62, 1.35)
    return [[(q, p) for p, q in c] for c in out] if upright else out


def hang(p):
    """The map of a sheet starts at its highest edge: that is where the stains run down from."""
    z, v = p.v[:, 2] - p.v[:, 2].mean(), p.uv[:, 1]
    v = v if np.sum(z * (v - v.mean())) < 0 else -v
    p.uv[:, 1] = v - v.min()
    return p


def plates(chart, region, cuts=(), holes=(), mat="paint", gap=0.012, corner=0.028, bevel=0.007, thick=0.030, lift=(0.0, 0.004, 0.008), h=0.14, tone=None, pins=0.115, least=0.02, rise=None, folds=(), r=rng):
    """A region covered with sheets, each with its own shade and its row of screws."""
    out, pos, nrm = [], [], []
    for g in pieces(region, cuts, holes, least) if len(cuts) or len(holes) else [region]:
        p = sheet(chart, g, gap, corner, bevel, thick, float(r.choice(lift)), h=h, tone=r.uniform() if tone is None else tone, mat=mat, rise=rise, folds=folds)
        if p is None:
            continue
        out.append(hang(p))
        if pins:
            q, n = screws(chart, p, 0.030, pins)
            pos.append(q)
            nrm.append(n)
    if pos:
        out.append(stamp(SCREW, np.concatenate(pos), np.concatenate(nrm), size=1.35))
    return Part.join(out)


# ------------------------------------------------------------------------- girders and blades
def spread(points, n):
    """n points evenly spaced along a smooth line through a few."""
    from parts import spline
    p = spline(points, 400)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    u = np.linspace(0, d[-1], n)
    return np.stack([np.interp(u, d, p[:, k]) for k in range(3)], 1)


def axes(path, up=Z):
    """Along, side and up of a line, at each of its points."""
    t = unit(np.gradient(np.asarray(path, float), axis=0))
    s = unit(np.cross(t, np.broadcast_to(np.asarray(up, float), t.shape)))
    return t, s, np.cross(s, t)


def outward(part, middle=None):
    """Turns a closed piece so that it looks out of itself."""
    c = part.v.mean(0) if middle is None else np.asarray(middle, float)
    if np.sum(part.n * (part.v - c)) < 0:
        part.n = -part.n
        part.faces = [(m, t[:, ::-1], q[:, ::-1]) for m, t, q in part.faces]
    return part


def beam(path, wide, high, up=Z, cut=0.22, mat="frame", tone=0.4, side=None):
    """A forged girder along a line: a box with broken corners. wide, high: half sizes, one or one per point; cut: share of the corner taken off."""
    p = np.asarray(path, float)
    n = len(p)
    t, s, u = axes(p, up)
    if side is not None:
        s = np.broadcast_to(unit(side), p.shape)
        u = unit(np.cross(s, t))
    w, h = (np.broadcast_to(np.asarray(k, float), (n,))[:, None] for k in (wide, high))
    c = cut * np.minimum(w, h) * 2
    at = lambda a, b: p + s * a + u * b
    rows = np.stack([at(-w, -h + c), at(-w + c, -h), at(w - c, -h), at(w, -h + c), at(w, h - c), at(w - c, h), at(-w + c, h), at(-w, h - c)], 1)
    g = ribbon(rows, mat, tone, closed=True)
    a = ribbon(rows[:, ::-1], mat, tone, closed=True)
    mid = p.mean(0)
    return g if np.sum(g.n * (g.v - p[np.argmin(np.linalg.norm(g.v[:, None] - p[None], axis=2), 1)])) >= np.sum(a.n * (a.v - p[np.argmin(np.linalg.norm(a.v[:, None] - p[None], axis=2), 1)])) else a


def truss(outline, holes, depth, at, x, y, mat="frame", tone=0.4, bevel=0.010):
    """A thick plate with openings, set in space by its two axes."""
    g = outline
    for q in holes:
        g = g.difference(q)
    return plate(g, depth, bevel, mat, tone, step=0.08).move(at, x=x, y=y)


# ------------------------------------------------------------------------- for the crew
def ladder(a, b, side, wide=0.10, stand=0.06, cage=True):
    """From a up to b, rungs across `side`; it stands off the wall, away from which `stand` points when it is a vector."""
    a, b, s = np.asarray(a, float), np.asarray(b, float), unit(side)
    L = float(np.linalg.norm(b - a))
    d = (b - a) / L
    o = unit(np.cross(s, d)) if np.isscalar(stand) else unit(stand)
    out = [rod(a + s * k * wide / 2, b + s * k * wide / 2 + d * 0.18, 0.0065, 6, "steel", 0.0) for k in (-1, 1)]
    n = int(L / 0.06)
    out += [rod(a + d * (i + 0.5) * L / n - s * wide / 2, a + d * (i + 0.5) * L / n + s * wide / 2, 0.0042, 5, "steel", 0.0) for i in range(n)]
    if cage and L > 0.7:
        t = np.linspace(-np.pi / 2, np.pi / 2, 9)
        hoop = lambda q: q + np.outer(np.sin(t) * 0.075, s) + np.outer(np.cos(t) * 0.13, o)
        lv = np.arange(0.46, L + 0.16, 0.20)
        out += [tube(hoop(a + d * k), 0.0046, 5, "steel", caps=False) for k in lv]
        for k in (1, 4, 7):
            out.append(rod(hoop(a + d * lv[0])[k], hoop(a + d * lv[-1])[k], 0.0038, 5, "steel", 0.0))
    return Part.join(out)


def railing(path, every=0.30, up=Z, high=RAIL, mat="steel"):
    p = np.asarray(path, float)
    up = np.asarray(up, float)
    out = [tube(p + up * high * k, r, 6, mat, caps=False) for k, r in ((1.0, 0.0066), (0.52, 0.0044))]
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    for q in np.linspace(0, d[-1], max(int(round(d[-1] / every)), 1) + 1):
        c = np.array([np.interp(q, d, p[:, k]) for k in range(3)])
        out.append(rod(c - up * 0.015, c + up * high, 0.0058, 6, mat, 0.0))
    return Part.join(out)


def catwalk(path, wide=0.24, up=Z, rails=(True, True), every=0.30, mat="frame"):
    """A walkway along a line: a floor of treads between two edges, guard rails, brackets underneath."""
    p = np.asarray(path, float)
    t, s, u = axes(p, up)
    w = wide / 2
    out = [ribbon(np.stack([p - s * w - u * 0.012, p + s * w - u * 0.012, p + s * w, p - s * w], 1), "tread", 0.5, closed=True)]
    for k in (-1, 1):
        e = p + s * w * k
        out.append(ribbon(np.stack([e - s * 0.006 - u * 0.035, e + s * 0.006 - u * 0.035, e + s * 0.006 + u * 0.022, e - s * 0.006 + u * 0.022], 1), mat, 0.4, closed=True))
        if rails[0 if k < 0 else 1]:
            out.append(railing(e, every, up))
    return Part.join(out)


def pipe(points, r=0.03, mat="metal", n=40, seg=12, flanges=(0.0, 1.0), rings=0):
    """A pipe through points, with its flanges (shares of its length)."""
    p = spread(points, n)
    out = [tube(p, r, seg, mat, tone=rng.uniform(0.2, 0.8))]
    f = list(flanges) + [(i + 1) / (rings + 1) for i in range(rings)]
    for k in f:
        i = int(np.clip(round(k * (n - 1)), 0, n - 2))
        out.append(lathe([(0, -0.35 * r), (1.55 * r, -0.35 * r), (1.55 * r, 0.35 * r), (0, 0.35 * r)], seg + 4, 0.003, "steel").move(p[min(i, n - 1)], z=p[i + 1] - p[i]))
    return Part.join(out)


def lamp(r=0.10, deep=0.12, cage=True):
    """A floodlight; it shines along z. Returns the housing and what shines."""
    out = [lathe([(0, -deep), (0.55 * r, -deep), (0.95 * r, -0.45 * deep), (1.12 * r, 0), (1.12 * r, 0.16 * r), (0.92 * r, 0.16 * r), (0.90 * r, 0.0)], 26, 0.003, "frame")]
    if cage:
        out += [box((2.1 * r, 0.05 * r, 0.05 * r), 0.0, "steel").move((0, k * r, 0.14 * r)) for k in (-0.42, 0.0, 0.42)]
    return Part.join(out), lathe([(0.93 * r, 0.0), (0.72 * r, 0.10 * r), (0.50 * r, 0.15 * r), (0.26 * r, 0.175 * r), (0, 0.18 * r)], 26, 0.0, "lamp", heat=([0.0, 0.10 * r, 0.15 * r, 0.18 * r], [1.0, 0.72, 0.45, 0.0]))


def tank(length, r, mat="paint", tone=0.5, bands=3):
    """A pressure tank along z, with its hoops."""
    k = length / 2
    out = [lathe([(0, -k), (0.55 * r, -k + 0.05 * r), (0.90 * r, -k + 0.28 * r), (r, -k + 0.62 * r), (r, k - 0.62 * r), (0.90 * r, k - 0.28 * r), (0.55 * r, k - 0.05 * r), (0, k)], 26, 0.0, mat, tone)]
    out += [lathe([(r, q - 0.05 * r), (1.05 * r, q - 0.05 * r), (1.05 * r, q + 0.05 * r), (r, q + 0.05 * r)], 26, 0.002, "steel") for q in np.linspace(-k + 0.75 * r, k - 0.75 * r, bands)]
    return Part.join(out)


def grille(patch, region, n, mat="frame"):
    """Leaning slats in an opening of a side; n of them, stacked along v."""
    a, b, c, d = region.bounds
    out = []
    for v in np.linspace(b, d, n + 1)[:-1]:
        e = (d - b) / n
        low, top = patch.at(np.array([a, c]), np.array([v, v]), -0.05), patch.at(np.array([a, c]), np.array([v + 0.8 * e, v + 0.8 * e]), 0.004)
        k = patch.n * 0.006
        out.append(ribbon(np.stack([low - k, low + k, top + k, top - k], 1), mat, 0.45, closed=True))
    return Part.join(out)


# ------------------------------------------------------------------------- many times the same
def copies(part, at, x, y, z):
    """The same part at many places, each with its own axes."""
    at, M = np.asarray(at, float), np.stack([np.broadcast_to(k, np.shape(at)) for k in (x, y, z)], 1)
    n, m = len(at), len(part.v)
    out = Part((np.einsum("vi,nij->nvj", part.v, M) + at[:, None]).reshape(-1, 3), np.einsum("vi,nij->nvj", part.n, M).reshape(-1, 3))
    o = (np.arange(n) * m)[:, None, None]
    out.faces = [(q, (t[None] + o).reshape(-1, 3), (f[None] + o).reshape(-1, 4)) for q, t, f in part.faces]
    out.uv = np.tile(part.uv, (n, 1))
    out.marks = {k: np.tile(v, n) for k, v in part.marks.items()}
    return out


def shield(path, half, high, side, up, thick=0.05, ridge=0.45, mat="armour", tone=0.35):
    """A guard of armour pulled along a line, with a ridge down its middle. half, high: per point, its half width and how far the ridge stands
    out; side, up: its axes; ridge: how flat its two slopes are (share of the width at half height)."""
    p = np.asarray(path, float)
    w, h = (np.broadcast_to(np.asarray(k, float), (len(p),))[:, None] for k in (half, high))
    s, u = np.broadcast_to(np.asarray(side, float), p.shape), np.broadcast_to(np.asarray(up, float), p.shape)
    at = lambda a, b: p + s * a + u * b
    e = np.minimum(thick, 0.5 * w)
    rows = np.stack([at(-w, -e), at(-w + e, -e), at(0 * w, h - 1.6 * e), at(w - e, -e), at(w, -e), at(w, 0.3 * e), at(ridge * w, h * 0.74), at(0.06 * w, h), at(-0.06 * w, h), at(-ridge * w, h * 0.74), at(-w, 0.3 * e)], 1)
    g = ribbon(rows, mat, tone, closed=True)
    top = np.sum(g.n * (u[0] * 1.0), 1)
    far = np.sum((g.v - p.mean(0)) * u[0], 1)
    if np.sum(top * (far - far.mean())) < 0:
        g = ribbon(rows[:, ::-1], mat, tone, closed=True)
    return g
