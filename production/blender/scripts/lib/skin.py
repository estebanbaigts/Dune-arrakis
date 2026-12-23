"""Skins: a body drawn by its cross-sections, then cut into real panels.

A skin is a surface P(s, a): s in metres from the nose, a in metres along the section, from
the spine (0) down the left flank to the keel (girth(s)). A negative a, or an a beyond the
keel, is the right flank. Panels are drawn flat in these coordinates, as a tinsmith would.
Axes: X left, -Y forward, Z up.
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import CubicSpline, RectBivariateSpline, make_interp_spline
from scipy.ndimage import gaussian_filter1d


def smooth_line(knots, values, blunt=False):
    """A curvature-continuous line through the values; `blunt` rounds the end at s = 0."""
    k = np.sqrt(knots) if blunt else np.asarray(knots, float)
    f = make_interp_spline(k, np.asarray(values, float), k=3, bc_type="natural")
    return lambda s: f(np.sqrt(np.maximum(s, 0)) if blunt else s)


def _rounded(pts, rnd, n=14):
    """Half section from its control polygon: each corner is replaced by a parabola.
    pts: (K, 2) from the spine to the keel, both on the axis; rnd: 0 sharp .. 1 softest."""
    mirror = np.array([-1.0, 1.0])
    p = np.vstack([pts[1] * mirror, pts, pts[-2] * mirror])
    out = []
    for i in range(1, len(p) - 1):
        a = p[i] + (p[i - 1] - p[i]) * rnd[i - 1] / 2
        b = p[i] + (p[i + 1] - p[i]) * rnd[i - 1] / 2
        lo, hi = (0.5 if i == 1 else 0.0), (0.5 if i == len(p) - 2 else 1.0)
        t = np.linspace(lo, hi, n)[:, None]
        out.append(a * (1 - t) ** 2 + 2 * p[i] * t * (1 - t) + b * t ** 2)
    return np.vstack(out)


def _even(curve, n):
    """The same curve, n points evenly spaced along it."""
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(curve, axis=0).T))]
    if d[-1] < 1e-9:
        return np.repeat(curve[:1], n, 0), 0.0
    keep = np.r_[True, np.diff(d) > 1e-12]
    u = np.linspace(0, d[-1], n)
    return np.stack([np.interp(u, d[keep], curve[keep, k]) for k in (0, 1)], 1), d[-1]


class Skin:
    def __init__(self, stations, y0=0.0, soft=0.03, blunt=True, nr=700, nt=361):
        """stations: [(s, [(x, z) ...], [rounding ...]) ...] with the same number of points each."""
        s = np.array([st[0] for st in stations], float)
        pts = np.array([st[1] for st in stations], float)
        rnd = np.array([st[2] for st in stations], float)
        self.y0, self.blunt, self.s0, self.s1 = y0, blunt, s[0], s[-1]
        key = (lambda v: np.sqrt(np.maximum(v, 0))) if blunt else (lambda v: np.asarray(v, float))
        self.key = key
        r = np.linspace(key(s[0]), key(s[-1]), nr)
        line = make_interp_spline(key(s), np.concatenate([pts.reshape(len(s), -1), rnd], 1), k=3, bc_type="natural")(r)
        K = pts.shape[1]
        X, Z, H, G = np.empty((nr, nt)), np.empty((nr, nt)), np.empty(nr), np.zeros((nr, K))
        for i in range(nr):
            q = line[i, :2 * K].reshape(K, 2)
            c, g = _even(_rounded(q, np.clip(line[i, 2 * K:], 0.05, 1.0)), nt)
            if g > 1e-6:                                           # soften the joins of the parabolas
                sig = min(soft, 0.03 * g) / (g / (nt - 1))
                m = min(int(4 * sig) + 1, nt - 1)
                ext = np.vstack([c[m:0:-1] * (-1, 1), c, c[-2:-m - 2:-1] * (-1, 1)])
                w = np.exp(-0.5 * (np.arange(-m, m + 1) / sig) ** 2)
                w /= w.sum()
                c = np.stack([np.convolve(ext[:, k], w, "valid") for k in (0, 1)], 1)
                c, g = _even(c, nt)
            X[i], Z[i], H[i] = c[:, 0], c[:, 1], g
            G[i] = np.argmin(np.hypot(c[None, :, 0] - q[:, :1], c[None, :, 1] - q[:, 1:]), 1) / (nt - 1) if g > 0.05 else np.nan
        X[:, 0] = X[:, -1] = 0.0
        ok = np.isfinite(G[:, 0])
        G = np.stack([gaussian_filter1d(np.interp(r, r[ok], G[ok, k]), nr / 175, mode="nearest") for k in range(K)], 1)
        G[:, 0], G[:, -1] = 0.0, 1.0
        self._g = make_interp_spline(r, G, k=1)
        phi = np.linspace(0, 1, nt)
        self._x, self._z = RectBivariateSpline(r, phi, X), RectBivariateSpline(r, phi, Z)
        self._h = make_interp_spline(r, H, k=3)
        # the same skin seen from the middle of each section: angle from the top -> radius, share of the half section
        psi, mid = np.linspace(0, np.pi, 361), (Z[:, 0] + Z[:, -1]) / 2
        R, F = np.zeros((nr, 361)), np.zeros((nr, 361))
        for i in range(nr):
            k = max(i, 1)
            ang = np.arctan2(X[k], Z[k] - mid[k])
            ang[0], ang[-1] = 0.0, np.pi
            ok = np.r_[True, np.diff(np.maximum.accumulate(ang)) > 1e-7]
            F[i] = CubicSpline(ang[ok], phi[ok])(psi)
            R[i] = CubicSpline(ang[ok], np.hypot(X[i], Z[i] - mid[i])[ok])(psi)
        self._R, self._F, self._mid = RectBivariateSpline(r, psi, R), RectBivariateSpline(r, psi, F), make_interp_spline(r, mid, k=3)

    def outside(self, p):
        """How far a point stands from the skin, seen from the middle of its section (negative inside)."""
        s = p[..., 1] - self.y0
        r = self.key(np.clip(s, self.s0, self.s1))
        x, z = np.abs(p[..., 0]), p[..., 2] - self._mid(r)
        return np.hypot(x, z) - self._R.ev(r, np.arctan2(x, z)) + np.maximum(self.s0 - s, 0)

    def locate(self, p):
        """(s, a) of points of the skin; the right flank comes back beyond the keel or before the spine."""
        s = p[..., 1] - self.y0
        r = self.key(np.clip(s, self.s0, self.s1))
        a = self._F.ev(r, np.arctan2(np.abs(p[..., 0]), p[..., 2] - self._mid(r))) * self.girth(s)
        return np.stack([s, np.where(p[..., 0] < 0, -a, a)], -1)

    def cast(self, origin, d, reach=6.0):
        """Distance from a point inside to the skin, along directions d."""
        lo, hi = np.zeros(d.shape[:-1]), np.full(d.shape[:-1], reach)
        for _ in range(34):
            m = (lo + hi) / 2
            out = self.outside(origin + d * m[..., None]) > 0
            lo, hi = np.where(out, lo, m), np.where(out, m, hi)
        return (lo + hi) / 2

    def girth(self, s):
        """Length of the half section, spine to keel."""
        return np.maximum(self._h(self.key(s)), 1e-6)

    def share(self, s, g):
        """Share of the half section of a point given by its facet: a whole number stands on a corner of the drawn
        section (0 spine .. K - 1 keel), 2.5 half way between the third and the fourth."""
        s, g = np.broadcast_arrays(np.asarray(s, float), np.asarray(g, float))
        G = self._g(np.clip(self.key(np.clip(s, self.s0, self.s1)), self._g.t[0], self._g.t[-1]))
        i = np.clip(np.floor(g).astype(int), 0, G.shape[-1] - 2)
        t = g - i
        return np.take_along_axis(G, i[..., None], -1)[..., 0] * (1 - t) + np.take_along_axis(G, i[..., None] + 1, -1)[..., 0] * t

    def _fold(self, s, a):
        s, a = np.broadcast_arrays(np.asarray(s, float), np.asarray(a, float))
        phi = a / self.girth(s)
        side = np.where((phi < 0) | (phi > 1), -1.0, 1.0)
        return s, self.key(s), np.clip(np.where(phi < 0, -phi, np.where(phi > 1, 2 - phi, phi)), 0, 1), side

    def point(self, s, a):
        s, r, phi, side = self._fold(s, a)
        return np.stack([self._x.ev(r, phi) * side, s + self.y0, self._z.ev(r, phi)], -1)

    def normal(self, s, a):
        s, r, phi, side = self._fold(s, a)
        dr = 0.5 / np.maximum(r, 1e-3) if self.blunt else np.ones_like(r)
        ps = np.stack([self._x.ev(r, phi, dx=1) * dr, np.ones_like(s), self._z.ev(r, phi, dx=1) * dr], -1)
        pf = np.stack([self._x.ev(r, phi, dy=1), np.zeros_like(s), self._z.ev(r, phi, dy=1)], -1)
        n = np.cross(pf, ps)
        n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)
        n[..., 0] *= side
        return n

    def off(self, s, a, lift):
        """Point standing `lift` metres above the skin."""
        return self.point(s, a) + self.normal(s, a) * np.asarray(lift)[..., None]


class Dome:
    """The head, seen from its middle: flat maps without a pole where the nose is.

    side map (p, q): p backwards, q up, around the left ear. band map (l, b): l from the crown
    over the nose to the chin, b towards the left. Both in metres at `scale` from the middle.
    """

    def __init__(self, skin, s, z, scale=1.4, span=2.95, n=321):
        self.c, self.k = np.array([0.0, s + skin.y0, z]), scale
        g = np.linspace(-span, span, n)
        P, Q = np.meshgrid(g, g, indexing="ij")
        self._t = RectBivariateSpline(g, g, skin.cast(self.c, self._dir(P, Q)))

    def _dir(self, p, q):
        th = np.hypot(p, q) / self.k
        f = np.sinc(th / np.pi) / self.k
        return np.stack([np.cos(th), f * p, f * q], -1)

    def _at(self, d):
        th = np.arccos(np.clip(d[..., 0], -1, 1))
        f = self.k / np.maximum(np.sinc(th / np.pi), 1e-6)
        return f * d[..., 1], f * d[..., 2]

    def side(self):
        return Chart(lambda p, q: self.c + self._dir(p, q) * self._t.ev(p, q)[..., None], self.locate_side)

    def locate_side(self, x):
        d = np.asarray(x, float) - self.c
        return np.stack(self._at(d / np.linalg.norm(d, axis=-1, keepdims=True)), -1)

    def _band_dir(self, l, b):
        l, b = l / self.k, b / self.k
        return np.stack([np.sin(b), -np.cos(b) * np.sin(l), np.cos(b) * np.cos(l)], -1)

    def band(self):
        def point(l, b):
            d = self._band_dir(l, b)
            return self.c + d * self._t.ev(*self._at(d))[..., None]
        return Chart(point, self.locate_band)

    def locate_band(self, x):
        d = np.asarray(x, float) - self.c
        d = d / np.linalg.norm(d, axis=-1, keepdims=True)
        return np.stack([self.k * np.arctan2(-d[..., 1], d[..., 2]), self.k * np.arcsin(np.clip(d[..., 0], -1, 1))], -1)


class Chart:
    """A flat map of a surface: point(u, v), and the way back."""

    def __init__(self, point, locate=None):
        self.point, self.locate = point, locate


def chart_of(skin):
    return Chart(skin.point, skin.locate)


def plane(origin, x, y):
    """A flat sheet, for plates and brackets."""
    o, x, y = (np.asarray(k, float) for k in (origin, x, y))
    return Chart(lambda u, v: o + np.asarray(u)[..., None] * x + np.asarray(v)[..., None] * y)
