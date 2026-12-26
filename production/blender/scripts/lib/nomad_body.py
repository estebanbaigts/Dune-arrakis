"""Somebody of Ocrane, standing, and the tools that dress them: sheets that follow the skin, plates, cloth that falls, strips of felt. Metres, z up, facing -y,
their left is +x; the ground is at z = 0 and the hips are above the origin.

    b = Body("sentinel", aims, twists, fists)
    b.sheet("Sash", "sash", s, 0.004, 0.01)          a sheet cut on the skin where s > 0 (see garment.panel)
    b.put("Hat", "wood", *plate(points, 0.005))      any mesh, in the pose
    b.hang("Skirt", "ivory", points, closed=True)    cloth: b.settle() lets it fall
    b.pieces                                         (name, matter, points, faces, points at rest, marks)
"""
from __future__ import annotations

import hashlib
from pathlib import Path

import numpy as np
from scipy import ndimage as ndi

import drape as D
import fremen as F
import garment as G
import human as H
import nomad_rig as R_
import parts as P
import volume as V

TAU, SOLE = 2 * np.pi, 0.030
REST = False                                                                              # nomad_mount: everybody dressed as they stand at rest
ramp = lambda x, a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((np.asarray(x, float) - a) / (b - a), 0, 1))
unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)


def quads(m, n, closed=False):
    i, j = np.meshgrid(np.arange(m if closed else m - 1), np.arange(n - 1), indexing="ij")
    a, b = i * n + j, ((i + 1) % m) * n + j
    return np.stack([a, b, b + 1, a + 1], -1).reshape(-1, 4)


def plate(p, thick, closed=False, r=None, ends=True):
    """A sheet drawn by a grid of points (along, across, 3), made thick, its borders rounded: points, faces, metres to the border."""
    p = np.asarray(p, float)
    m, n = p.shape[:2]
    a = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else np.gradient(p, axis=0)
    u = unit(np.cross(a, np.gradient(p, axis=1)))
    x = np.concatenate([np.zeros((m, 1)), np.cumsum(np.linalg.norm(np.diff(p, axis=1), axis=-1), 1)], 1)
    e = np.minimum(x, x[:, -1:] - x)
    if not closed and ends:
        y = np.concatenate([np.zeros((1, n)), np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=-1), 0)])
        e = np.minimum(e, np.minimum(y, y[-1:] - y))
    h = (thick / 2 * G.roll(e, r or thick))[..., None]
    f = quads(m, n, closed)
    return np.concatenate([(p + u * h).reshape(-1, 3), (p - u * h).reshape(-1, 3)]), np.concatenate([f, f[:, ::-1] + m * n]), np.concatenate([e.ravel()] * 2)


def close_to_rims(n, near=0.12):
    """0..1 in n steps, closer to one another at both ends."""
    t = np.linspace(-1, 1, n)
    return 0.5 + 0.5 * np.sign(t) * (1 - (1 - np.abs(t)) ** (1 + 4 * near) * 1.0)


def finer(p, closed, times=3):
    """A cloth as it is drawn: (along, around, 3) -> the same, smooth, `times` finer."""
    g = np.concatenate([p[:, -5:], p, p[:, :6]], 1) if closed else p
    m, n = g.shape[:2]
    g = ndi.gaussian_filter(g, (0.55, 0.55, 0), mode="nearest")
    out = np.stack([ndi.zoom(g[..., i], (((m - 1) * times + 1) / m, ((n - 1) * times + 1) / n), order=3, mode="nearest", grid_mode=False) for i in range(3)], -1)
    return out[:, 5 * times:5 * times + p.shape[1] * times] if closed else out


def tube_around(path, meridian, pleats=0, deep=0.0, nu=96, nv=40, oval=(1.0, 1.0), turn=0.0):
    """A sleeve of cloth around a line. meridian: [(metres along the line, radius, share of the pleats)]; it may come back on itself: the cloth will hang over."""
    path = np.asarray(path, float)
    L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    q = np.asarray(meridian, float)
    s = np.r_[0, np.cumsum(np.hypot(np.diff(q[:, 0]), np.diff(q[:, 1])))]
    t = np.linspace(0, s[-1], nv)
    from scipy.interpolate import PchipInterpolator
    along, r, share = (PchipInterpolator(s, q[:, i])(t) for i in range(3))
    at = lambda x: np.stack([np.interp(x, L, path[:, i]) + np.where(x < 0, x, 0) * unit(path[1] - path[0])[i] + np.where(x > L[-1], x - L[-1], 0) * unit(path[-1] - path[-2])[i] for i in range(3)], -1)
    way = unit(at(along + 0.05) - at(along - 0.05))
    way = unit(ndi.gaussian_filter1d(way, 2, axis=0, mode="nearest"))
    e1 = unit(np.array([0, -1.0, 0]) - way * -way[:, 1:2])
    e2 = np.cross(way, e1)
    a = np.linspace(0, TAU, nu, endpoint=False) + turn
    wave = 1 + deep * share[:, None] * np.cos(pleats * a[None]) / np.maximum(r[:, None], 0.03)
    ra = r[:, None] * wave
    return at(along)[:, None] + e1[:, None] * (ra * np.cos(a) * oval[1])[..., None] + e2[:, None] * (ra * np.sin(a) * oval[0])[..., None]


class Body:
    def __init__(self, who, aims, twists=None, fists=None, point=(), hands=None):
        if REST:
            aims, twists, fists, hands = {}, {}, {}, {}
        h = self.h = H.Human(**F.WHO[who])
        b = self.b = G.Fine(h)
        self.k = b.size / 1.80
        spins = {}
        for e, m in (fists or {}).items():
            spins.update({q: v for q, v in H.fist(b.bones, e, m).items() if not (e in point and q.startswith("finger2"))})
        for e, pose in (hands or {}).items():                                          # a hand held as in nomad_rig
            spins.update(R_.hand(b.bones, e, pose))
        self.mv = H.turns(b.bones, aims, twists, None, spins)
        p = H.bend(b.p, b.W, b.names, self.mv)
        R, t = self.mv["hips"]
        at = R @ b.bones["hips"][1] + t
        self.o = np.array([at[0], at[1], p[:, 2].min() - SOLE])
        self.p, self.n = p - self.o, V.normals(p, b.q)
        N = len(h.points)
        self.cage = [(self.p[:N] + self.n[:N] * 0.006, h.quads)]
        self.pieces, self.cloths = [], []
        # the body under loose clothes: no muscle shows
        q = b.p.copy()
        ring = V.ring_mean(len(q), b.q)
        for _ in range(45):
            q = 0.4 * q + 0.6 * (ring @ q)
        self.soft = q

    # ------------------------------------------------------------ places ---
    def joint(self, n, s=0.0):
        R, t = self.mv[n]
        _, a, b = self.b.bones[n]
        return R @ (a + s * (b - a)) + t - self.o

    def grip(self, e):
        return np.mean([self.joint(f"finger{i}{q}.{e}", z) for i in (2, 3, 4) for q in (1, 2, 3) for z in (0, 1)], 0)

    def with_head(self, q):
        """Points given around the head as it is at rest."""
        R, t = self.mv["head"]
        return np.asarray(q) @ R.T + t - self.o

    def back(self, z, x=0.0, wide=0.05, ahead=False):
        """How far behind (or ahead) the trunk reaches at this height."""
        m = (np.abs(self.p[:, 2] - z) < 0.02) & (np.abs(self.p[:, 0] - x) < wide) & (self.b.trunk > 0.5)
        return self.p[m, 1].min() if ahead else self.p[m, 1].max()

    # ------------------------------------------------------------ pieces ---
    def put(self, name, mat, p, f, edge=0.02, tone=0.3, rest=None, **more):
        n = len(p)
        marks = {k: np.broadcast_to(np.asarray(v, np.float32), (n,) + np.shape(v)[1:]).copy() for k, v in dict(edge=edge, tone=tone, **more).items()}
        self.pieces.append((name, mat, np.asarray(p, np.float32), np.asarray(f), np.asarray(p if rest is None else rest, np.float32), marks))

    def part(self, name, part):
        for m, t, q in part.faces:
            f = np.concatenate([t] + ([V.triangles(q)] if len(q) else []))
            used, back = np.unique(f, return_inverse=True)
            self.put(name, m, part.v[used], back.reshape(-1, 3), part.marks["edge"][used], part.marks["tone"][used])

    def sheet(self, name, mat, s, thick, under, tone=0.3, **kw):
        q = G.panel(self.b, s, thick, under, mat, **kw)
        if q is None:
            return None
        go = lambda x: H.bend(x.p, x.W, self.b.names, self.mv) - self.o
        self.put(name, mat, go(q), q.f, q.marks["edge"], tone, q.p)
        if getattr(q, "seam", None) is not None and kw.get("stitch"):
            st = G.stitches(q)
            if st is not None:
                self.put(name + "_Thread", "thread", go(st), st.f, 0.01, 0.5, st.p)
        return q

    def face(self, hands=True):
        b, h = self.b, self.h
        f = b.q[(b.p[b.q][..., 2] > b.bones["neck"][1][2] - 0.01).all(1)]
        used, back = np.unique(f, return_inverse=True)
        self.put("Face", "skin", self.p[used], back.reshape(-1, 4), rest=b.p[used])
        for p, q, a in F.eyes(h, self.k):
            self.put("Eye", "eye", self.with_head(p), q, rest=p, heat=a)
        if hands:
            for e in "LR":
                f = b.q[(b.hand[e][b.q] > 0.35).all(1)]
                used, back = np.unique(f, return_inverse=True)
                self.put("Hand", "skin", self.p[used], back.reshape(-1, 4), rest=b.p[used])

    # ------------------------------------------------------------- cloth ---
    def hang(self, name, mat, p, closed=False, pin=None, layer=0, times=3, **stuff):
        """p: (along, around, 3) before it falls; pin: (along, around) 0..1, the first line if it is not given."""
        m, n = p.shape[:2]
        if pin is None:
            pin = np.zeros((m, n))
            pin[:2] = 1
        f = quads(m, n) if not closed else np.concatenate([quads(m, n), np.stack([np.arange(m - 1) * n + n - 1, np.arange(1, m) * n + n - 1, np.arange(1, m) * n, np.arange(m - 1) * n], -1)])
        self.cloths.append(dict(name=name, mat=mat, p=p, f=f, pin=pin, closed=closed, layer=layer, times=times, stuff=stuff))

    def settle(self, frames=60, wind=((0, 0, 0), 0.0), quality=6, gap=0.006, hold=None):
        for k in sorted({c["layer"] for c in self.cloths}):
            now = [c for c in self.cloths if c["layer"] == k]
            n, P_, F_ = 0, [], []
            for p, f in self.cage:
                P_.append(p), F_.append(f + n)
                n += len(p)
            sheets, on = [dict(p=c["p"].reshape(-1, 3), f=c["f"], pin=c["pin"].ravel(), **c["stuff"]) for c in now], (np.concatenate(P_), np.concatenate(F_))
            key = hashlib.sha1(b"".join(np.round(np.asarray(x, np.float64), 5).tobytes() for q in sheets for x in (q["p"], q["pin"])) + np.round(on[0], 5).tobytes() + repr((frames, wind, quality, gap, hold, [c["stuff"] for c in now])).encode())
            f_ = Path(__file__).resolve().parents[2] / "cache" / "nomads" / f"cloth_{key.hexdigest()[:14]}.npz"
            if f_.exists():
                with np.load(f_) as z:
                    got = [z[f"arr_{i}"] for i in range(len(now))]
            else:
                got = D.fall(sheets, on, frames=frames, wind=wind, quality=quality, gap=gap, hold=hold)
                f_.parent.mkdir(parents=True, exist_ok=True)
                np.savez(f_, *got)
            for c, g in zip(now, got):
                m, w = c["p"].shape[:2]
                self.cage.append((g, c["f"]))
                q = finer(g.reshape(m, w, 3), c["closed"], c["times"])
                a, b = q.shape[:2]
                flat = np.linalg.norm(np.diff(c["p"], axis=0), axis=-1).mean(1)
                y = np.interp(np.linspace(0, m - 1, a), np.arange(m), np.r_[0, np.cumsum(flat)])
                around = np.linalg.norm(np.diff(c["p"][m // 2], axis=0), axis=-1).sum()
                x = np.linspace(0, around, b)
                e = np.minimum(y, y[-1] - y)[:, None] * np.ones(b)
                if not c["closed"]:
                    e = np.minimum(e, np.minimum(x, x[-1] - x)[None])
                uv = np.stack(np.broadcast_arrays(x[None], y[:, None]), -1).reshape(-1, 2)
                f = quads(a, b) if not c["closed"] else np.concatenate([quads(a, b), np.stack([np.arange(a - 1) * b + b - 1, np.arange(1, a) * b + b - 1, np.arange(1, a) * b, np.arange(a - 1) * b], -1)])
                self.put(c["name"], c["mat"], q.reshape(-1, 3), f, e.ravel(), 0.3, np.c_[uv, np.zeros(len(uv))][:, [0, 2, 1]], uv=uv, sheet=1.0)
        self.cloths = []


# ------------------------------------------------------------ strips of felt ---
def strips(root, normal, long, wide, lift=0.5, wind=(0, 0, 0), seed=0, steps=9, thick=0.0028, wild=0.12, down=(0, 0, -1.0), stiff=0.35):
    """Tongues of felt that hang one over the other: they leave the body, bend to the ground, and the wind takes their ends. Points, faces, edge, tone, share along."""
    g = np.random.default_rng(seed)
    n = len(root)
    long, wide = np.broadcast_to(long, (n,)) * g.uniform(0.70, 1.15, n), np.broadcast_to(wide, (n,)) * np.where(g.random(n) < 0.3, g.uniform(1.3, 1.9, n), g.uniform(0.6, 1.1, n))
    down, wind = np.broadcast_to(np.asarray(down, float), (n, 3)), np.broadcast_to(np.asarray(wind, float), (n, 3))
    tang = unit(down - normal * np.sum(down * normal, 1, keepdims=True) + g.normal(0, wild, (n, 3)))
    start = unit(tang + normal * np.broadcast_to(lift, (n,))[:, None])
    puff = g.uniform(0.35, 1.25, n)[:, None]
    p, c = [root], root
    for i in range(steps):
        t = (i + 0.5) / steps
        d = unit(start * (1 - t) ** (1 / stiff) + (np.array([0, 0, -1.0]) + 0.25 * tang + wind * puff * t ** 0.7) * (1 - (1 - t) ** (1 / stiff)) + normal * 0.16 * np.sin(9 * t + g.uniform(0, 6))[..., None] * t)
        c = c + d * (long / steps)[:, None]
        p.append(c)
    p = np.stack(p, 1)                                                                     # (n, steps + 1, 3)
    d = unit(np.gradient(p, axis=1))
    side = unit(np.cross(normal[:, None] + 1e-6, d) + g.normal(0, 0.10, (n, 1, 3)))
    side = unit(side - d * np.sum(side * d, -1, keepdims=True))
    up = np.cross(d, side)
    t = np.linspace(0, 1, steps + 1)
    q = (g.normal(0, 0.9, n)[:, None] * t ** 1.5 + 0.35 * np.sin(7 * t + g.uniform(0, 6, n)[:, None]) * t)[..., None]          # they turn on themselves
    side, up = side * np.cos(q) + up * np.sin(q), up * np.cos(q) - side * np.sin(q)
    w = np.interp(t, [0, 0.10, 0.60, 0.93, 1.0], [0.70, 0.95, 1.0, 0.86, 0.45])[None, :, None, None] * wide[:, None, None, None] / 2
    x = np.array([-1.0, -0.72, 0.0, 0.72, 1.0, 0.72, 0.0, -0.72])
    z = np.array([0.0, 1.0, 1.35, 1.0, 0.0, -1.0, -0.65, -1.0]) * thick / 2
    cup = 0.07 * (1 - x ** 2)
    v = p[:, :, None] + side[:, :, None] * x[None, None, :, None] * w + up[:, :, None] * (z[None, None, :, None] + cup[None, None, :, None] * w)
    i, j = np.meshgrid(np.arange(steps), np.arange(8), indexing="ij")
    f = np.stack([i * 8 + j, i * 8 + (j + 1) % 8, (i + 1) * 8 + (j + 1) % 8, (i + 1) * 8 + j], -1).reshape(-1, 4)
    m = (steps + 1) * 8
    e = (1 - np.abs(x))[None, None] * w[..., 0]
    e = np.minimum(e, (1 - t)[None, :, None] * long[:, None, None])
    rest = np.stack([np.broadcast_to(x[None, None] * w[..., 0], v.shape[:-1]) + g.uniform(0, 9, n)[:, None, None], np.broadcast_to(z[None, None], v.shape[:-1]), np.broadcast_to(t[None, :, None] * long[:, None, None], v.shape[:-1]) + g.uniform(0.6, 9, n)[:, None, None]], -1)
    tone = np.repeat(g.random(n), m)
    return v.reshape(-1, 3), (f[None] + m * np.arange(n)[:, None, None]).reshape(-1, 4), np.broadcast_to(e, v.shape[:-1]).ravel(), tone, np.broadcast_to(t[None, :, None], v.shape[:-1]).ravel(), rest.reshape(-1, 3)


def sown(p, f, gap, seed=0, where=None):
    """Places spread evenly over a skin, `gap` metres apart (one value per point, or one for all)."""
    from scipy.spatial import cKDTree
    g = np.random.default_rng(seed)
    t = V.triangles(f) if f.shape[1] == 4 else f
    if where is not None:
        t = t[where[t].all(1)]
    gap = np.broadcast_to(gap, (len(p),))
    a = np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1) / 2
    w = a / gap[t].mean(1) ** 2
    m = int(w.sum() * 9)
    i = g.choice(len(t), m, p=w / w.sum())
    u = g.random((m, 2))
    u = np.where(u.sum(1, keepdims=True) > 1, 1 - u, u)
    c = np.c_[1 - u.sum(1), u]
    q = (p[t[i]] * c[..., None]).sum(1)
    n = (V.normals(p, f)[t[i]] * c[..., None]).sum(1)
    r = (gap[t[i]] * c).sum(1)
    tree, out, keep = cKDTree(q), np.ones(m, bool), []
    for k in range(m):
        if out[k]:
            keep.append(k)
            out[tree.query_ball_point(q[k], r[k])] = False
    return q[keep], unit(n[keep])
