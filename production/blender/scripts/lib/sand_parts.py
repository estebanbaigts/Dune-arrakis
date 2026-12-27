"""The workshop of the craft that run on the sand: swept plates, wheels, skates, engines, all at the size of a rider.

Metres; the nose looks towards -y, the left side is +x, the sand is z = 0. One half is drawn, on the left, and mirrored.
"""
from __future__ import annotations

import math

import numpy as np
from mathutils import Matrix, Vector

import swift_mesh as Q
from swift_mesh import Skin, Stock, bend, bolts, plate, row, tube, turned, unit

TAU = math.tau
X_, Y_, Z_ = np.eye(3)


def V(*a):
    return np.array(a, float)


def shift(x=0.0, y=0.0, z=0.0, k=1.0):
    M = np.diag([k, k, k, 1.0])
    M[:3, 3] = x, y, z
    return M


def spin(axis, degrees, at=(0, 0, 0)):
    """A turn about an axis through a point."""
    return np.array(Matrix.Translation(Vector(at)) @ Matrix.Rotation(math.radians(degrees), 4, Vector(axis)) @ Matrix.Translation(-Vector(at)))


# ------------------------------------------------------------------ plates ---
class Sheet:
    """What is stretched between two flowing lines T and B, swollen towards `out`; u along them, v from T to B."""

    def __init__(self, T, B, out=(1, 0, 0), bulge=0.03, power=0.8, n=161):
        self.T, self.B, self.out = bend(np.array(T, float), n), bend(np.array(B, float), n), unit(V(*out))
        self.bulge, self.power, self.q = bulge, power, np.linspace(0, 1, n)
        self.long = np.linalg.norm(np.diff(self.T, axis=0), axis=1).sum()

    def line(self, X, u):
        return np.stack([np.interp(u, self.q, X[:, k]) for k in range(3)], -1)

    def at(self, u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        t, b = self.line(self.T, u), self.line(self.B, u)
        w = np.clip(v, 0, 1)
        high = np.linalg.norm(t - b, axis=-1)
        return t + (b - t) * v[..., None] + self.out * (self.bulge * np.sin(math.pi * w) ** self.power * np.clip(high / 0.18, 0, 1))[..., None]

    def skin(self):
        return Skin(self.at, lambda u: self.at(u, np.full(np.shape(u), 0.5)) - self.out)

    def grid(self, a, b, c=0.0, d=1.0, nv=9, step=0.04, lean=0.0):
        nu = max(int((b - a) * self.long / step), 5)
        u, v = np.meshgrid(np.linspace(a, b, nu), np.linspace(c, d, nv), indexing="ij")
        u = np.clip(u + lean * (v - 0.5), 0, 1)
        P = self.at(u, v)
        N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
        N = unit(N + 1e-12)
        return P, N * (np.sign((N * self.out).sum(-1).mean()) or 1.0)


def fairing(st, sheet, cuts=(0, 0.36, 0.72, 1), stuff="shell", part="body", thick=0.013, gills=None, second=True, edge="steel", lean=0.05, nails=True, tones=(0.25, 0.5, 0.75)):
    """A swept plate cut into panels; the gills open in one of them, the others carry a second plate."""
    for i, (a, b) in enumerate(zip(cuts, cuts[1:])):
        gap = 0.004 / max(sheet.long, 0.05)
        l0, l1 = (0 if a == 0 else lean), (0 if b == 1 else lean)
        nu = max(int((b - a) * sheet.long / 0.04), 5)
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, 9), indexing="ij")
        u = np.clip((a + gap + l0 * (v - 0.5)) * (1 - u) + (b - gap + l1 * (v - 0.5)) * u, 0, 1)
        P = sheet.at(u, v)
        N = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)) + 1e-12)
        N *= np.sign((N * sheet.out).sum(-1).mean()) or 1.0
        P = P + N * 0.005 * (i % 2)
        plate(st, part, stuff, P, N, thick, 0.004, tone=tones[i % len(tones)])
        high = np.linalg.norm(P[:, 0] - P[:, -1], axis=-1).mean()
        if nails and (b - a) * sheet.long > 0.16 and high > 0.05:
            bolts(st, part, *row(P, N, 0.115, 0.022), r=0.0058, stuff="steel")
        if gills == i:
            mouth(st, part, P, N, 0.20, 0.76)
        elif second and high > 0.10 and (b - a) * sheet.long > 0.2:
            overlay(st, part, stuff, P, N, tone=tones[(i + 1) % len(tones)])
    if edge:
        u = np.linspace(0.01, 0.99, 60)
        tube(st, part, edge, sheet.at(u, np.ones(60)), 0.0070, 8, tone=0.6)


def _pick(A, I, J):
    from scipy.ndimage import map_coordinates
    return np.stack([map_coordinates(A[..., k], (I, J), order=1, mode="nearest") for k in range(3)], -1)


def overlay(st, part, stuff, P, N, a=0.12, b=0.80, c=0.14, d=0.60, rake=0.20, thick=0.008, tone=None):
    """A second, smaller plate, cut on the slant, and a seam behind it."""
    nu, nv = P.shape[:2]
    I, J = np.meshgrid(np.linspace(a, b, max(nu, 8)) * (nu - 1), np.linspace(c, d, 7) * (nv - 1), indexing="ij")
    I = I + (J / (nv - 1) - (c + d) / 2) * nu * rake
    n = unit(_pick(N, I, J))
    p = _pick(P, I, J) + n * thick                                                     # the points of a plate are its upper face
    plate(st, part, stuff, p, n, thick, 0.003, tone=tone)
    bolts(st, part, *row(p, n, 0.085, 0.017), r=0.005, stuff="steel")


def mouth(st, part, P, N, a, b, slats=7, fire=True):
    """An opening in a plate: dark, slats that stand up like gills, a little fire behind."""
    nu, nv = P.shape[:2]
    J = np.linspace(0.20, 0.80, 6) * (nv - 1)
    at = lambda u: (_pick(P, np.full(6, u * (nu - 1)), J), unit(_pick(N, np.full(6, u * (nu - 1)), J)))
    G = [at(u) for u in np.linspace(a, b, 8)]
    st.add(part, "dark", np.stack([p + n * 0.0015 for p, n in G]).reshape(-1, 3), Q.grid(8, 6))
    for k in range(slats):
        u0, u1 = a + (b - a) * (k + 0.08) / slats, a + (b - a) * (k + 0.96) / slats
        S = [at(u0 + (u1 - u0) * w) for w in np.linspace(0, 1, 4)]
        n0 = S[0][1]
        X = np.stack([p + n * (0.003 + 0.021 * w) for (p, n), w in zip(S, np.linspace(0, 1, 4))])
        plate(st, part, "mech" if k % 2 else "shell", X, np.broadcast_to(n0, X.shape), 0.0045, 0.0014, tone=0.4)
    if fire:
        X = np.stack([p[3] + n[3] * 0.003 for p, n in G])
        tube(st, part, "coal", X, 0.006, 8)


def seam(st, sheet, u0=0.05, u1=0.35, v=0.56, lift=0.016, r=0.0085, part="body"):
    """The line of fire of the family, laid on a plate in its dark groove."""
    u = np.linspace(u0, u1, 28)
    X = sheet.at(u, np.linspace(v + 0.06, v - 0.10, 28))
    tube(st, part, "ember", X + sheet.out * lift, r * np.linspace(0.55, 1.1, 28), 10)
    tube(st, part, "mech", X + sheet.out * (lift - r * 1.15), r * 1.9, 10)


def blade(st, root, tip, up, wide, thick=0.018, curve=0.12, stuff="blade", part="body", n=34):
    """A sabre between two points; `up` is where its back curves, the other side is sharp."""
    a, b = V(*root), V(*tip)
    d, L = unit(b - a), np.linalg.norm(b - a)
    s = unit(np.cross(d, unit(V(*up))))
    u, q = np.cross(s, d), np.linspace(0, 1, n)
    c = a + (b - a) * q[:, None] + u * (curve * L * np.sin(q * math.pi * 0.9))[:, None]
    w = wide * (1 - q ** 2.6) * (0.55 + 0.45 * np.sin(np.clip(q * 2.2, 0, 1) * math.pi / 2))
    rows = [(-0.5, 0), (-0.30, 0.5), (0.15, 0.5), (0.5, 0), (0.15, -0.5), (-0.30, -0.5)]
    P = np.stack([c + u * (w * i)[:, None] + s * thick * j for i, j in rows], 1)
    st.add(part, stuff, P.reshape(-1, 3), Q.grid(n, 6, True), tone=0.5)


def claw(st, c, R, wide, a0, a1, x=0.0, stuff="shell", taper=0.6, thick=0.016, hook=0.12, part="body"):
    """A thin blade that follows the top of a wheel, from a0 to a1 degrees (0: ahead), and leaves it in a point."""
    a, q = np.radians(np.linspace(a0, a1, 40)), np.linspace(0, 1, 40)
    A, T = np.meshgrid(a, np.linspace(-1, 1, 7), indexing="ij")
    r = (R + hook * q ** 3)[:, None]
    P = np.stack([c[0] + x + T * wide * 0.5 * (1 - taper * q ** 2)[:, None], c[1] - r * np.cos(A), c[2] + r * np.sin(A)], -1)
    N = np.stack([0 * A, -np.cos(A), np.sin(A)], -1)
    plate(st, part, stuff, P, N, thick, 0.005, tone=0.4)
    bolts(st, part, P[4:22:4, 3], N[4:22:4, 3], r=0.007, stuff="steel")
    for j in (0, -1):
        tube(st, part, "steel", P[:, j] + N[:, j] * 0.004, 0.0065, 8)


# ------------------------------------------------------------------ joints ---
def limb(st, a, b, r0=0.05, r1=0.04, flat=0.8, stuff="shell", part="body", rib=True):
    """A forged arm with a rib of steel on each side and an eye at each end."""
    a, b = V(*a), V(*b)
    q = np.linspace(0, 1, 18)
    P = a + (b - a) * q[:, None]
    tube(st, part, stuff, P, r0 + (r1 - r0) * q - 0.18 * min(r0, r1) * np.sin(q * math.pi), 16, flat=flat, tone=0.4)
    d = unit(b - a)
    s = unit(np.cross(d, Z_ if abs(d[2]) < 0.95 else Y_))
    if rib:
        for k in (-1, 1):
            tube(st, part, "steel", P[2:-2] + s * k * (min(r0, r1) * 0.86), min(0.008, r1 * 0.22), 8)
    for p, r in ((a, r0), (b, r1)):
        turned(st, part, "mech", p - s * r * 1.25, s, [(0, 0), (r * 0.9, 0), (r, 0.004), (r, r * 2.5 - 0.004), (r * 0.9, r * 2.5), (0, r * 2.5)], 28)
        for k in (-1, 1):
            turned(st, part, "steel", p + s * k * r * 1.25, s * k, [(r * 0.55, 0), (r * 0.52, r * 0.22), (0, r * 0.22)], 6)


def spring(st, a, b, r=0.05, n=8, wire=0.010, part="body"):
    """A coil over its damper, with its little tank on the side."""
    a, b = V(*a), V(*b)
    d, L = unit(b - a), np.linalg.norm(b - a)
    x = unit(np.cross(d, (0.1, 1.0, 0.2)))
    y, q = np.cross(d, x), np.linspace(0, 1, n * 20)
    X = a + d * (0.16 * L + q * 0.62 * L)[:, None] + r * (np.cos(q * n * TAU)[:, None] * x + np.sin(q * n * TAU)[:, None] * y)
    Q.ram(st, part, a, b, r * 0.62, 0.55)
    tube(st, part, "steel", X, wire, 9, tone=0.7)
    for h in (0.15 * L, 0.79 * L):
        turned(st, part, "mech", a + d * h, d, [(0, -0.012), (r * 1.2, -0.012), (r * 1.27, -0.008), (r * 1.27, 0.008), (r * 1.2, 0.012), (0, 0.012)], 32)
    turned(st, part, "steel", b - d * 0.02 * L + x * r * 1.55 - d * 0.20 * L, d, [(0, 0), (r * 0.42, 0), (r * 0.48, 0.008), (r * 0.48, 0.16 * L), (r * 0.42, 0.17 * L), (0, 0.17 * L)], 24)
    tube(st, part, "rubber", bend([b - d * 0.05 * L + x * r * 1.5, b + x * r * 0.9, b - d * 0.02 * L], 14), r * 0.12, 8)


def cable(st, points, r=0.007, stuff="rubber", part="body", clips=0):
    X = bend([V(*p) for p in points], 44)
    tube(st, part, stuff, X, r, 9)
    for i in np.linspace(6, 37, clips).astype(int) if clips else ():
        turned(st, part, "steel", X[i], unit(X[i + 1] - X[i]), [(r * 1.0, -0.006), (r * 1.7, -0.006), (r * 1.7, 0.006), (r * 1.0, 0.006)], 14)


# ------------------------------------------------------------------ wheels ---
def _round(a):
    return np.stack([0 * a, np.cos(a), np.sin(a)], -1)


def wheel(st, c, R, w, paddles=18, spokes=7, dish=1.0, part="wheel"):
    """A steel wheel for sand: a hoop between two bolted rings, curved paddles, forged spokes, a drilled disc, a hub that glows."""
    c = V(*c)
    turned(st, part, "mech", c, X_, [(R * 0.80, -w * 0.34), (R * 0.885, -w * 0.46), (R * 0.915, -w * 0.44), (R * 0.915, w * 0.44), (R * 0.885, w * 0.46), (R * 0.80, w * 0.34), (R * 0.78, w * 0.10),
                                    (R * 0.78, -w * 0.10), (R * 0.80, -w * 0.34)], 144)
    for s in (-1, 1):
        ax, a = X_ * s, np.arange(32) * TAU / 32
        turned(st, part, "steel", c + ax * w * 0.45, ax, [(R * 0.80, 0), (R * 0.90, 0), (R * 0.93, 0.004), (R * 0.93, 0.016), (R * 0.90, 0.022), (R * 0.82, 0.018), (R * 0.80, 0.010), (R * 0.80, 0)], 144)
        bolts(st, part, c + ax * (w * 0.45 + 0.020) + _round(a) * R * 0.865, np.tile(ax, (32, 1)), r=0.0085, stuff="mech")
        for i in range(spokes):
            q = np.linspace(0, 1, 16)
            a = i * TAU / spokes + (0.2 if s < 0 else 0) + 0.42 * q ** 1.3 * s
            P = c + _round(a) * (R * (0.20 + 0.62 * q))[:, None] + ax * (w * (0.10 + 0.30 * np.sin(q * 2.2) * dish))[:, None]
            tube(st, part, "shell", P, R * (0.070 - 0.030 * np.sin(q * 3.1)), 14, flat=0.42, up=X_, tone=0.4)
            tube(st, part, "steel", P + ax * R * 0.024, R * 0.011, 8)
            turned(st, part, "steel", P[-2] + ax * R * 0.02, ax, [(R * 0.030, 0), (R * 0.028, R * 0.016), (0, R * 0.016)], 6)
        disc(st, c + ax * w * 0.05, ax, R * 0.29, R * 0.48, part)
        turned(st, part, "mech", c, ax, [(0, 0), (R * 0.24, 0), (R * 0.25, w * 0.10), (R * 0.22, w * 0.32), (R * 0.21, w * 0.40), (R * 0.13, w * 0.44), (R * 0.125, w * 0.58), (0, w * 0.60)], 56)
        turned(st, part, "ember", c + ax * w * 0.355, ax, [(R * 0.223, 0), (R * 0.226, 0.006), (R * 0.218, 0.012)], 56)
        a = np.arange(8) * TAU / 8
        bolts(st, part, c + ax * w * 0.43 + _round(a) * R * 0.165, np.tile(ax, (8, 1)), r=0.012)
    for i in range(paddles):
        a0 = i * TAU / paddles
        T, S = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(0, 1, 5), indexing="ij")
        a = a0 + (0.085 * (1 - T ** 2) - 0.063 * S) * 0.5 / R
        P = c + _round(a) * (R * (0.905 + 0.115 * S))[..., None] + X_ * (T * w * 0.50)[..., None]
        N = unit(np.stack([0 * a, -np.sin(a), np.cos(a)], -1) - X_ * (T * 0.35)[..., None])
        plate(st, part, "steel", P, N, 0.016, 0.005, tone=0.35 + 0.3 * (i % 2))
        for x in (-0.28, 0.28):                                                        # each paddle is bolted on its foot
            e = _round(np.array([a0 + 0.10 * 0.5 / R]))[0]
            t = np.cross(X_, e)
            turned(st, part, "mech", c + e * R * 0.912 + X_ * x * w + t * 0.012, e, [(0.020, 0), (0.018, 0.014), (0, 0.014)], 6)


def disc(st, at, ax, r0, r1, part="wheel", holes=22):
    """A brake disc: two rings of steel and the bridges between the holes."""
    ax = unit(ax)
    x = unit(np.cross(ax, (0.1, 0.2, 1.0)))
    y, m = np.cross(ax, x), (r0 + r1) / 2
    for a, b in ((r0, m - 0.16 * (r1 - r0)), (m + 0.16 * (r1 - r0), r1)):
        turned(st, part, "steel", at, ax, [(a, 0), (b, 0), (b, 0.007), (a, 0.007), (a, 0)], 112, tone=0.9)
    for k in range(holes):
        a = np.linspace(k, k + 0.52, 5) * TAU / holes
        e = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
        P = np.stack([at + ax * 0.007 + e * (m + s * 0.17 * (r1 - r0)) for s in (-1, 1)], 1)
        st.add(part, "steel", P.reshape(-1, 3), Q.grid(5, 2), tone=0.9)


def caliper(st, at, away, part="body"):
    """The jaw that bites a disc; away: from the middle of the wheel."""
    at, e = V(*at), unit(V(*away))
    t = np.cross(X_, e)
    for s in (-1, 1):
        a, b = np.meshgrid(np.linspace(-1, 1, 6), np.linspace(-1, 1, 6), indexing="ij")
        P = at + X_ * s * 0.016 + t * (a * 0.065)[..., None] + e * (b * 0.034 - 0.010 * a ** 2)[..., None]
        plate(st, part, "mech", P, np.broadcast_to(X_ * s, P.shape), 0.024, 0.006)
        for k in (-1, 0, 1):
            turned(st, part, "steel", at + X_ * s * 0.016 + t * k * 0.038, X_ * s, [(0.016, 0), (0.015, 0.006), (0, 0.006)], 20)
    tube(st, part, "steel", [at + e * 0.034 - X_ * 0.034, at + e * 0.034 + X_ * 0.034], 0.010, 10)


def chain(st, x, wheels, wide=0.026, pitch=0.030, part="body"):
    """A roller chain round toothed wheels [(y, z, r)...] in the plane x."""
    from scipy.spatial import ConvexHull
    a = np.linspace(0, TAU, 90, endpoint=False)
    X = np.concatenate([np.c_[y + r * np.cos(a), z + r * np.sin(a)] for y, z, r in wheels])
    H = X[ConvexHull(X).vertices]
    H = np.r_[H, H[:1]]
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(H, axis=0), axis=1))]
    n = int(d[-1] / pitch) // 2 * 2
    s = np.arange(n) * d[-1] / n
    P = np.stack([np.full(n, x), np.interp(s, d, H[:, 0]), np.interp(s, d, H[:, 1])], -1)
    for i in range(n):
        p, q = P[i], P[(i + 1) % n]
        turned(st, part, "steel", p - X_ * wide * 0.5, X_, [(0, 0), (0.0065, 0), (0.0065, wide), (0, wide)], 8)
        for k in (-1, 1):
            tube(st, part, "steel" if i % 2 else "mech", [p + X_ * k * wide * (0.30 + 0.14 * (i % 2)), q + X_ * k * wide * (0.30 + 0.14 * (i % 2))], 0.0085, 8, flat=0.3, up=X_)
    for y, z, r in wheels:
        c, teeth = V(x, y, z), max(int(TAU * r / pitch), 8)
        turned(st, part, "steel", c - X_ * wide * 0.18, X_, [(r * 0.45, 0), (r * 0.96, 0), (r * 0.96, wide * 0.36), (r * 0.45, wide * 0.36), (r * 0.45, 0)], 72, tone=0.6)
        turned(st, part, "mech", c - X_ * wide * 0.7, X_, [(0, 0), (r * 0.40, 0), (r * 0.44, 0.004), (r * 0.44, wide * 1.4), (0, wide * 1.4)], 32)
        for k in range(teeth):
            e = _round(np.array([k * TAU / teeth]))[0]
            tube(st, part, "steel", [c + e * r * 0.93, c + e * (r + 0.007)], [0.010, 0.004], 6)


def belt(st, y, wheels, wide=0.050, part="body"):
    """A toothed belt between pulleys [(x, z, r)...] in a plane across the craft."""
    from scipy.spatial import ConvexHull
    a = np.linspace(0, TAU, 120, endpoint=False)
    X = np.concatenate([np.c_[x + r * np.cos(a), z + r * np.sin(a)] for x, z, r in wheels])
    H = X[ConvexHull(X).vertices]
    H = np.r_[H, H[:1]]
    P = np.stack([np.stack([H[:, 0], np.full(len(H), y + k * wide * 0.5), H[:, 1]], -1) for k in (-1, 1)], 1)
    N = np.gradient(np.c_[H[:, 0], 0 * H[:, 0], H[:, 1]], axis=0)
    N = unit(np.cross(N, Y_))
    N *= np.sign((N * (P[:, 0] - P[:-1, 0].mean(0))).sum(-1).mean())
    o = P + N[:, None] * 0.010
    st.add(part, "rubber", np.concatenate([P[:, :1], o, P[:, 1:]], 1).reshape(-1, 3), Q.grid(len(H), 4))
    for x, z, r in wheels:
        turned(st, part, "steel", V(x, y - wide * 0.62, z), Y_, [(0, 0), (r * 0.30, 0), (r * 0.34, 0.006), (r * 1.06, 0.006), (r * 1.06, 0.012), (r * 0.985, 0.012), (r * 0.985, wide * 1.12), (r * 1.06, wide * 1.12), (r * 1.06, wide * 1.24),
                                                               (0, wide * 1.24)], 72)
        for k in range(5):
            e = np.array([math.cos(k * TAU / 5), 0, math.sin(k * TAU / 5)])
            turned(st, part, "dark", V(x, y - wide * 0.62 + 0.0055, z) + e * r * 0.66, -Y_, [(r * 0.20, 0), (r * 0.19, 0.001), (0, 0.001)], 24)


# ------------------------------------------------------------------ skates ---
def skate(st, x=0.0, y=0.0, k=1.0, wide=1.0, part="skate"):
    """The steel skate: a hoop of a blade, its keel, its ribs, its posts; the mount stands 0.245 k over (x, y)."""
    h, n = Stock(), 48
    q = np.linspace(0, 1, n)
    Y = -0.90 + 1.30 * q
    Z = 0.035 + 0.42 * np.clip((0.42 - q) / 0.42, 0, 1) ** 2.1 + 0.05 * np.clip((q - 0.8) / 0.2, 0, 1) ** 2
    W = 0.13 * wide * np.clip(q / 0.45, 0, 1) ** 0.7 * (1 - 0.35 * np.clip((q - 0.75) / 0.25, 0, 1))
    t = np.linspace(-1, 1, 9)
    P = np.stack([W[:, None] * t, np.broadcast_to(Y[:, None], (n, 9)), Z[:, None] + 0.035 * (1 - np.abs(t))], -1)
    d = np.gradient(np.c_[Y, Z], axis=0)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    N = np.broadcast_to(np.stack([0 * q, -d[:, 1], d[:, 0]], -1)[:, None], P.shape)
    plate(h, part, "steel", P, N, 0.020, 0.006, tone=0.5)
    for j in (0, -1):                                                                  # the cutting edges
        tube(h, part, "chrome", P[3:-1, j] - N[3:-1, j] * 0.004, 0.0055, 8)
    for i in range(16, 46, 5):                                                         # ribs across it
        tube(h, part, "mech", P[i, 1:-1] + N[i, 1:-1] * 0.003, 0.0085, 8)
    for i in range(18, 44, 5):
        bolts(h, part, P[i][[1, 2, 6, 7]] + N[i][[1, 2, 6, 7]] * 0.001, N[i][[1, 2, 6, 7]], r=0.007, stuff="mech")
    blade(h, (0, -0.80, 0.36), (0, 0.14, 0.10), (0, 0.2, 1), 0.20, 0.022, -0.10, "steel", part)
    tube(h, part, "mech", np.stack([0 * q, Y, Z + 0.05], -1)[6:-3], 0.018, 10)
    for p in (0.45, 0.62, 0.80):
        i = int(p * n)
        for s in (-1, 1):
            limb(h, (s * 0.035, Y[i], Z[i] + 0.03), (s * 0.055, Y[i] + 0.08, Z[i] + 0.19), 0.019, 0.023, 0.8, "mech", part, rib=False)
    for s in (-1, 1):
        limb(h, (s * 0.062, -0.36, 0.235), (s * 0.062, 0.22, 0.255), 0.028, 0.028, 0.8, "shell", part)
    Q.ram(h, part, V(0, -0.40, 0.20), V(0, -0.02, 0.235), 0.018, 0.5)
    turned(h, part, "mech", V(-0.095, 0, 0.245), X_, [(0, 0), (0.038, 0), (0.044, 0.006), (0.044, 0.184), (0.038, 0.19), (0, 0.19)], 32)
    turned(h, part, "coal", V(-0.012, 0, 0.245), X_, [(0.046, 0), (0.047, 0.003), (0.047, 0.021), (0.046, 0.024)], 32)
    tube(h, part, "rubber", bend([V(0.03, -0.34, 0.27), V(0.035, -0.20, 0.31), V(0.03, -0.05, 0.29)], 16), 0.007, 8)
    st.take(h, M=shift(x, y, 0, k))


# ----------------------------------------------------------------- engines ---
def cylinder(st, c, r=0.15, long=0.34, ax=(1.0, 0, 0), rings=9, part="body"):
    """A cylinder with its cooling rings, the fire seen between them; a bolted head at each end."""
    c, ax = V(*c), unit(V(*ax))
    turned(st, part, "coal", c - ax * long / 2, ax, [(r * 0.84, 0), (r * 0.84, long)], 56)
    for i in range(rings):
        h = long / rings
        turned(st, part, "burnt" if i % 2 else "mech", c + ax * (-long / 2 + (i + 0.5) * h), ax, [(r * 0.6, -h * 0.30), (r * 0.98, -h * 0.30), (r, -h * 0.2), (r, h * 0.2), (r * 0.98, h * 0.30), (r * 0.6, h * 0.30)], 64)
    x = unit(np.cross(ax, (0, 0.3, 1.0)))
    y, a = np.cross(ax, x), np.arange(10) * TAU / 10
    e = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
    for s in (-1, 1):
        turned(st, part, "steel", c + ax * s * long / 2, ax * s, [(r * 1.05, -0.018), (r * 1.05, 0.012), (r * 0.92, 0.030), (r * 0.80, 0.030), (r * 0.76, 0.020), (r * 0.50, 0.020), (r * 0.46, 0.045), (r * 0.40, 0.060), (0, 0.060)], 56)
        bolts(st, part, c + ax * s * (long / 2 + 0.028) + e * r * 0.86, np.tile(ax * s, (10, 1)), r=max(0.055 * r, 0.006))
    for k in (0, 3, 5, 8):                                                             # the long studs
        tube(st, part, "steel", [c + e[k] * r * 1.0 - ax * long / 2, c + e[k] * r * 1.0 + ax * long / 2], max(r * 0.045, 0.005), 8)


def vee(st, c, pairs=2, step=0.24, r=0.09, long=0.24, spread=42, part="body"):
    """An engine with its cylinders in a V: covers, rails, leads, a trumpet over each."""
    c = V(*c)
    y = (np.arange(pairs) - (pairs - 1) / 2) * step
    e0, e1 = y[0] - step * 0.62, y[-1] + step * 0.62
    tube(st, part, "mech", [c + Y_ * e0, c + Y_ * e1], r * 1.45, 32, flat=1.1)
    tube(st, part, "steel", [c + V(0, e0 * 0.9, -r * 1.2), c + V(0, e1 * 0.9, -r * 1.2)], r * 0.6, 16)
    for z in np.linspace(e0, e1, 2 * pairs + 1):
        turned(st, part, "steel", c + Y_ * z, Y_, [(r * 1.44, -0.008), (r * 1.56, -0.006), (r * 1.56, 0.006), (r * 1.44, 0.008)], 48)
    for s in (-1, 1):
        w = math.radians(spread)
        d = V(s * math.sin(w), 0, math.cos(w))
        for i, j in enumerate(y):
            cylinder(st, c + Y_ * j + d * (r * 1.25 + long * 0.5), r, long, d, 7, part)
            e = c + Y_ * j + d * (r * 1.3 + long + 0.075)
            a, b = np.meshgrid(np.linspace(-1, 1, 7), np.linspace(-1, 1, 7), indexing="ij")
            P = e + Y_ * (a * r * 0.92)[..., None] + np.cross(d, Y_) * (b * r * 0.62)[..., None] + d * (0.022 - 0.022 * (b ** 2))[..., None]
            plate(st, part, "shell", P, np.broadcast_to(d, P.shape), 0.022, 0.006, tone=0.6)
            bolts(st, part, *row(P, np.broadcast_to(d, P.shape), 0.05, 0.014), r=0.006)
            b0 = c + V(s * 0.05, j, r + long * 0.72)
            q = b0 + V(s * 0.012, 0, long * 0.62)
            tube(st, part, "mech", [b0, q], r * 0.40, 16)
            for h in (0.3, 0.7):
                turned(st, part, "steel", b0 + (q - b0) * h, q - b0, [(r * 0.40, -0.005), (r * 0.47, -0.004), (r * 0.47, 0.004), (r * 0.40, 0.005)], 28)
            turned(st, part, "steel", q, (s * 0.06, 0, 1), [(r * 0.38, -0.02), (r * 0.42, 0), (r * 0.50, 0.05), (r * 0.68, 0.085), (r * 0.72, 0.088), (r * 0.60, 0.07), (r * 0.36, 0.0), (r * 0.30, -0.02)], 36)
            cable(st, [e + d * 0.02, e + V(s * 0.05, -0.05, 0.05), c + V(s * 0.13, j - step * 0.45, r * 1.3 + long * 0.5), c + V(s * 0.05, e0 * 0.9, r * 1.2)], 0.0055, part=part)
        p = c + V(s * 0.055, 0, r + long * 1.02)
        tube(st, part, "steel", [p + Y_ * (y[0] - 0.05), p + Y_ * (y[-1] + 0.05)], 0.010, 10)


def turbo(st, c, r=0.075, side=1, part="body"):
    """A snail: the scroll, its mouth, the small wheel inside."""
    c, ax = V(*c), X_ * side
    a = np.linspace(0, TAU * 0.98, 50)
    R = r * (0.86 + 0.10 * a / TAU)
    X = c + np.stack([0 * a, np.cos(a) * R, np.sin(a) * R], -1)
    X = np.concatenate([X, X[-1:] + np.linspace(0.02, 0.10, 4)[:, None] * unit(X[-1] - X[-3])])
    tube(st, part, "burnt", X, r * np.r_[0.22 + 0.24 * a / TAU, np.full(4, 0.47)], 18)
    turned(st, part, "mech", c, ax, [(r * 0.86, -r * 0.35), (r * 0.80, r * 0.40), (r * 0.62, r * 0.52), (r * 0.62, r * 1.0), (r * 0.70, r * 1.05), (r * 0.56, r * 1.06), (r * 0.52, r * 0.6), (r * 0.50, r * 0.42), (0, r * 0.42)], 48)
    for k in range(9):
        e = _round(np.array([k * TAU / 9, k * TAU / 9 + 0.5]))
        tube(st, part, "chrome", [c + ax * r * 0.80 + e[0] * r * 0.10, c + ax * r * 0.62 + e[1] * r * 0.48], r * 0.05, 6)
    turned(st, part, "steel", c + ax * r * 0.78, ax, [(r * 0.14, 0), (r * 0.13, r * 0.10), (0, r * 0.20)], 6)


def pipe(st, points, r=0.045, part="body", hot=True):
    """An exhaust: burnt steel, collars, a flared mouth."""
    X = bend([V(*p) for p in points], 60)
    tube(st, part, "burnt", X, r, 22)
    for i in (8, 26, 46):
        turned(st, part, "steel", X[i], unit(X[i + 1] - X[i]), [(r * 1.02, -0.013), (r * 1.16, -0.011), (r * 1.16, 0.011), (r * 1.02, 0.013)], 32)
        turned(st, part, "mech", X[i] + X_ * r * 1.18, unit(X[i + 1] - X[i]), [(0, -0.010), (0.009, -0.010), (0.009, 0.010), (0, 0.010)], 8)
    d = unit(X[-1] - X[-2])
    turned(st, part, "burnt", X[-1], d, [(r * 0.7, -0.05), (r * 1.1, -0.02), (r * 1.34, 0.085), (r * 1.27, 0.090), (r * 0.95, 0), (r * 0.9, -0.05)], 44)
    if hot:
        turned(st, part, "coal", X[-1] - d * 0.03, d, [(r * 0.95, 0), (0.004, 0.004)], 28)


def cooler(st, c, wide, high, deep=0.045, tilt=0, fins=22, part="body"):
    """A radiator: thin fins in a frame, a tank above and below."""
    b = Stock()
    for x in np.linspace(-1, 1, fins) * (wide * 0.5 - 0.02):
        P = np.array([[(x, -deep * 0.45, -high * 0.42), (x, -deep * 0.45, high * 0.42)], [(x, deep * 0.45, -high * 0.42), (x, deep * 0.45, high * 0.42)]])
        b.add(part, "steel", P.reshape(-1, 3), Q.grid(2, 2), tone=0.3)
    for z in np.linspace(-0.36, 0.36, 6) * high:
        tube(b, part, "mech", [V(-wide * 0.5, 0, z), V(wide * 0.5, 0, z)], 0.006, 8)
    for s in (-1, 1):
        tube(b, part, "shell", [V(-wide * 0.5, 0, s * high * 0.46), V(wide * 0.5, 0, s * high * 0.46)], deep * 0.62, 14)
        tube(b, part, "mech", [V(s * wide * 0.5, 0, -high * 0.46), V(s * wide * 0.5, 0, high * 0.46)], deep * 0.38, 12)
    turned(b, part, "steel", V(wide * 0.30, 0, high * 0.46 + deep * 0.5), Z_, [(0.020, 0), (0.024, 0.008), (0.024, 0.020), (0, 0.024)], 10)
    st.take(b, M=shift(*c) @ spin(X_, tilt))


# ------------------------------------------------------- what one touches ---
def bars(st, at, wide=0.36, back=0.16, up=0.05, part="bars"):
    """Handlebars: grips, levers, tanks, dials, their cables."""
    x, y, z = at
    for s in (-1, 1):
        tube(st, part, "mech", bend([V(0, y, z), V(s * 0.10, y - 0.01, z + up), V(s * wide * 0.72, y + back * 0.55, z + up), V(s * wide, y + back, z)], 28), 0.014, 14)
        g0, g1 = V(s * wide * 0.74, y + back * 0.58, z + up * 0.96), V(s * (wide + 0.02), y + back * 1.05, z - 0.004)
        tube(st, part, "rubber", [g0, g1], 0.0195, 16)
        for k in np.linspace(0.08, 0.92, 9):
            turned(st, part, "rubber", g0 + (g1 - g0) * k, g1 - g0, [(0.019, -0.004), (0.0225, -0.002), (0.0225, 0.002), (0.019, 0.004)], 18)
        turned(st, part, "steel", g1, g1 - g0, [(0.021, 0), (0.023, 0.006), (0.020, 0.026), (0, 0.030)], 20)
        tube(st, part, "steel", bend([V(s * wide * 0.64, y + back * 0.42, z + up), V(s * wide * 0.82, y + back * 0.36, z + up * 0.8), V(s * wide * 1.02, y + back * 0.66, z - 0.01)], 14), 0.0070, 8, flat=1.6)
        turned(st, part, "mech", V(s * wide * 0.60, y + back * 0.40, z + up + 0.012), Z_, [(0, 0), (0.024, 0), (0.026, 0.004), (0.026, 0.030), (0.020, 0.034), (0, 0.034)], 24)
        cable(st, [(s * wide * 0.62, y + back * 0.38, z + up), (s * wide * 0.52, y - 0.05, z + up + 0.03), (s * 0.12, y - 0.13, z - 0.01), (s * 0.05, y - 0.20, z - 0.12)], 0.0055, part=part)
        turned(st, part, "mech", V(s * 0.060, y - 0.022, z + 0.012), (0, 0.7, 0.7), [(0, 0), (0.032, 0), (0.036, 0.006), (0.036, 0.024), (0.030, 0.028), (0.028, 0.022)], 32)
        turned(st, part, "gaze", V(s * 0.060, y - 0.004, z + 0.031), (0, 0.7, 0.7), [(0.028, 0), (0.002, 0.001)], 24)
    turned(st, part, "mech", V(0, y - 0.045, z + 0.030), (0, 0.7, 0.7), [(0, 0), (0.050, 0), (0.056, 0.008), (0.056, 0.034), (0.049, 0.040), (0.045, 0.030)], 40)
    turned(st, part, "gaze", V(0, y - 0.022, z + 0.053), (0, 0.7, 0.7), [(0.045, 0), (0.002, 0.001)], 28)
    tube(st, part, "steel", [V(0, y - 0.022, z + 0.055), V(0.022, y - 0.036, z + 0.071)], 0.0028, 6)


def seat(st, y0, y1, z0, z1, wide=0.15, thick=0.05, part="body"):
    """A hollow seat of worn hide: ribs, studs, a steel hem."""
    q, t = np.linspace(0, 1, 26), np.linspace(-1, 1, 11)
    A, T = np.meshgrid(q, t, indexing="ij")
    z = z0 + (z1 - z0) * A - 0.10 * np.sin(A * math.pi) - 0.05 * T ** 2 + 0.006 * np.abs(np.sin(A * math.pi * 8)) ** 0.6
    P = np.stack([T * wide * (0.62 + 0.38 * np.sin(np.clip(A * 1.5 + 0.15, 0, 1) * math.pi / 2)), y0 + (y1 - y0) * A, z], -1)
    N = np.broadcast_to(Z_, P.shape)
    plate(st, part, "rubber", P, N, thick, 0.016)
    for j in (0, -1):
        tube(st, part, "steel", P[:, j] + Z_ * 0.004, 0.0060, 8)
        bolts(st, part, P[2:-1:3, j] + V(-np.sign(P[5, j, 0]) * 0.016, 0, 0), np.tile(Z_, (len(P[2:-1:3]), 1)), r=0.006)


def gun(st, a, long=0.75, r=0.026, part="body"):
    """A small gun looking ahead: breech, sleeve with its slits, flash-hider, feed."""
    a, d = V(*a), -Y_
    turned(st, part, "mech", a - d * 0.30, d, [(0, 0), (r * 1.7, 0), (r * 1.9, 0.03), (r * 1.9, 0.24), (r * 1.4, 0.30), (r * 1.15, 0.32), (r * 1.15, long * 0.62), (r * 1.3, long * 0.63), (r * 1.3, long * 0.70), (r * 0.86, long * 0.72),
                                               (r * 0.80, long * 1.08), (r * 1.35, long * 1.10), (r * 1.35, long * 1.24), (r * 0.7, long * 1.25), (r * 0.6, long * 1.0)], 36)
    for k in range(5):
        turned(st, part, "steel", a + d * (0.06 + 0.05 * k), d, [(r * 1.14, 0), (r * 1.30, 0.004), (r * 1.30, 0.016), (r * 1.14, 0.020)], 28)
    tube(st, part, "steel", [a - d * 0.24 + Z_ * r * 2.2, a + d * long * 0.30 + Z_ * r * 1.9], r * 0.36, 10)
    tube(st, part, "steel", bend([a - d * 0.16 - Z_ * r * 1.2, a - d * 0.14 - Z_ * r * 4.0, a - d * 0.04 - Z_ * r * 5.6], 14), r * 0.75, 10, flat=0.45, up=X_)


def step(st, x, y, z, x0, wide=0.12, part="body"):
    """A place for a foot: a toothed plate on two rods, a pedal before it."""
    T, L = np.meshgrid(np.linspace(-1, 1, 6), np.linspace(-1, 1, 8), indexing="ij")
    P = np.stack([x + T * wide * 0.5, y + L * 0.13, z + 0 * T], -1)
    plate(st, part, "mech", P, np.broadcast_to(Z_, P.shape), 0.016, 0.004)
    for k in np.linspace(-0.11, 0.11, 9):
        tube(st, part, "steel", [V(x - wide * 0.46, y + k, z + 0.004), V(x + wide * 0.46, y + k, z + 0.004)], 0.0050, 6)
    for k in (-0.07, 0.07):
        tube(st, part, "mech", [V(x0, y + k * 0.6, z + 0.04), V(x, y + k, z - 0.012)], 0.014, 10)
    tube(st, part, "steel", bend([V(x0 + 0.02, y - 0.06, z + 0.03), V(x - 0.02, y - 0.17, z + 0.03), V(x + 0.02, y - 0.20, z + 0.075)], 14), 0.008, 8)
    turned(st, part, "rubber", V(x + 0.0, y - 0.20, z + 0.075), X_, [(0, 0), (0.013, 0), (0.013, 0.05), (0, 0.05)], 14)


def canister(st, a, b, r=0.055, part="body"):
    """A flask of ember, strapped on: steel caps, a cage, the glow behind glass."""
    a, b = V(*a), V(*b)
    d, L = unit(b - a), np.linalg.norm(b - a)
    turned(st, part, "coal", a + d * 0.16 * L, d, [(r * 0.80, 0), (r * 0.80, 0.68 * L)], 40)
    for p, s in ((a, 1), (b, -1)):
        turned(st, part, "shell", p, d * s, [(0, 0), (r * 0.55, 0), (r * 0.62, 0.006), (r * 0.94, 0.012), (r, 0.022), (r, 0.17 * L), (r * 0.94, 0.19 * L), (r * 0.80, 0.19 * L)], 44)
        turned(st, part, "steel", p, -d * s, [(r * 0.34, 0), (r * 0.34, 0.016), (r * 0.22, 0.020), (r * 0.22, 0.034), (0, 0.036)], 24)
    x = unit(np.cross(d, (0.2, 0.1, 1.0)))
    y = np.cross(d, x)
    for k in range(8):
        e = math.cos(k * TAU / 8) * x + math.sin(k * TAU / 8) * y
        tube(st, part, "mech", [a + d * 0.12 * L + e * r * 0.93, b - d * 0.12 * L + e * r * 0.93], r * 0.085, 8)
    for h in (0.38, 0.62):
        turned(st, part, "rubber", a + d * h * L, d, [(r * 0.95, -0.011), (r * 1.06, -0.010), (r * 1.06, 0.010), (r * 0.95, 0.011)], 40)
        turned(st, part, "steel", a + d * h * L + x * r * 1.05, x, [(0.014, 0), (0.013, 0.008), (0, 0.008)], 4)


def roll(st, a, b, r=0.07, part="body"):
    """A blanket rolled up, tied with two straps."""
    a, b = V(*a), V(*b)
    d, L = unit(b - a), np.linalg.norm(b - a)
    q = np.linspace(0, 1, 40)
    lump = 1 + 0.03 * np.sin(q * 23) + 0.02 * np.sin(q * 61 + 1) - 0.13 * sum(np.exp(-((q - h) / 0.035) ** 2) for h in (0.24, 0.76))
    tube(st, part, "cloth", a + d * (q * L)[:, None], r * lump, 28, ends=False)
    x = unit(np.cross(d, Z_))
    y = np.cross(d, x)
    for p, s in ((a, -1), (b, 1)):
        w = np.linspace(0, TAU * 3.2, 90)
        tube(st, part, "cloth", p + d * s * (0.010 - 0.012 * w / w[-1])[:, None] + (np.cos(w)[:, None] * x + np.sin(w)[:, None] * y) * (r * (0.08 + 0.86 * w / w[-1]))[:, None], r * 0.13, 8)
    for h in (0.24, 0.76):
        turned(st, part, "rubber", a + d * h * L, d, [(r * 0.86, -0.012), (r * 0.94, -0.011), (r * 0.94, 0.011), (r * 0.86, 0.012)], 36)


def half(make, *a):
    """What a function draws on the left, and the same on the right."""
    st, one = Stock(), Stock()
    make(one, *a)
    st.take(one)
    st.take(one, mirror=True)
    return st
