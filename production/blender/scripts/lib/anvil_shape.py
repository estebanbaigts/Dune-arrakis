"""The carrier: an anvil that flies. One forged block with a hollow waist, a horn ahead, a deck on its back where the other craft land,
a gate in its foot, four pads to stand on. It moves the whole company, its machines and the ember.

    build(pose) -> Stock          metres, the horn towards -y, its left +x, z up; the sand is z = 0 when it stands.
                                  About 66 m long, 30 m wide, 37 m to the deck, 53 m to the top of the tower."""
from __future__ import annotations

import math

import numpy as np

import swift_mesh as Q
from swift_mesh import Skin, Stock, bend, bolts, cell, curve, egg, plate, ram, row, spread, tube, turned, unit
from swift_shape import joint

BIG = 5.0                                                                               # how much coarser its wear is than on the small craft
STAND = dict(legs=1.0, ramp=1.0, door=1.0, fire=0.0)
FLIGHT = dict(legs=0.0, ramp=0.0, door=0.0, fire=1.0)
DECK, FLOOR, CY = 37.0, 8.6, 1.0
FEET = ((10.9, -10.6), (10.9, 12.0))                                                     # where the two left legs stand
GATE = 4.2                                                                              # half the width of the gate


def V(*p):
    return np.array(p, float)


# -------------------------------------------------------------- what it is made with ---
def standing(X, F, B, n=7.0, at=(0.0, CY)):
    """A body that stands. At each height: its half width, how far it goes ahead and behind. v goes round: 0 the front, 1 its left side,
    2 the back, 3 its right side; the corners are at .5, rounded by n."""
    def put(z, v):
        z, v = np.broadcast_arrays(np.asarray(z, float), np.asarray(v, float))
        q = np.floor(v + 0.5)
        t = 2 * (v - q)
        r = (1 + np.abs(t) ** n) ** (-1 / n)
        q = q.astype(int) % 4
        x = r * np.choose(q, [t, np.ones_like(t), -t, -np.ones_like(t)])
        y = r * np.choose(q, [-np.ones_like(t), t, np.ones_like(t), -t])
        return np.stack([at[0] + x * X(z), at[1] + np.where(y < 0, y * F(z), y * B(z)), z], -1)
    return Skin(put, lambda z: np.stack(np.broadcast_arrays(at[0], at[1], np.asarray(z, float)), -1))


def flat(A, B, C, D, inside):
    """A flat face: u from A to B, v from A to D."""
    A, B, C, D, O = (np.asarray(p, float) for p in (A, B, C, D, inside))

    def put(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        return A * ((1 - u) * (1 - v))[..., None] + B * (u * (1 - v))[..., None] + C * (u * v)[..., None] + D * ((1 - u) * v)[..., None]
    return Skin(put, lambda u: O)


def under(st, skin, u0, u1, v0, v1, deep=0.25, nu=24, nv=60, stuff="dark", part="body"):
    u, v = np.meshgrid(np.linspace(u0, u1, nu), np.linspace(v0, v1, nv), indexing="ij")
    P, N, _, _ = skin.frame(u, v)
    st.add(part, stuff, P - N * deep, Q.grid(nu, nv))


def armour(st, skin, u0, u1, v0, v1, kind="plain", part="body", stuff="shell", lift=0.0, tile=0.10, thick=0.20, gap=0.03, step=0.8, tone=None, every=0.62):
    """One plate of the armour and what is on it. tile: how much its upper edge stands out over the next one."""
    r = st.rng
    size = lambda f, u: float(f(u)) if callable(f) else float(f)
    um = (u0 + u1) / 2
    a, b = size(v0, um), size(v1, um)
    X = skin.at(np.array([um, um, u0, u1]), np.array([a, b, (a + b) / 2, (a + b) / 2]))
    small = min(np.linalg.norm(X[1] - X[0]), np.linalg.norm(X[3] - X[2]))
    inner = lambda k0, k1: (lambda u: (v0(u) if callable(v0) else v0) * (1 - k0) + (v1(u) if callable(v1) else v1) * k0,
                            lambda u: (v0(u) if callable(v0) else v0) * (1 - k1) + (v1(u) if callable(v1) else v1) * k1)
    if kind == "vent" and small > 0.7:
        P, N, U = cell(skin, u0, u1, v0, v1, gap=gap, step=step, lift=-0.36)
        plate(st, part, "mech", P, N, 0.03, 0.01, tone=0.1)
        P, N, U = cell(skin, u0 + (u1 - u0) * 0.30, u0 + (u1 - u0) * 0.70, *inner(0.12, 0.88), gap=0.0, step=step, lift=-0.33)
        plate(st, part, "coal", P, N, 0.03, 0.01)
        n = max(int(np.linalg.norm(X[3] - X[2]) / 0.34), 3)
        for i in range(n):
            c = u0 + (u1 - u0) * (i + 0.12) / n
            P, N, U = cell(skin, c, c + (u1 - u0) * 0.80 / n, v0, v1, gap=gap, step=step, lift=0.0)
            plate(st, part, "mech", P + N * np.linspace(0.10, -0.18, P.shape[0])[:, None, None], N, 0.07, 0.014)
        return
    if kind == "open" and small > 0.8:                                                  # machinery laid bare
        P, N, U = cell(skin, u0, u1, v0, v1, gap=gap, step=step, lift=-0.34)
        plate(st, part, "mech", P, N, 0.04, 0.01, tone=0.2)
        for _ in range(int(5 + 9 * r.random())):
            x, y, w, h = r.uniform(0.03, 0.72), r.uniform(0.03, 0.72), r.uniform(0.08, 0.26), r.uniform(0.08, 0.26)
            P, N, U = cell(skin, u0 + (u1 - u0) * x, u0 + (u1 - u0) * (x + w), *inner(y, y + h), gap=0.0, step=0.6, lift=r.uniform(-0.26, -0.02))
            plate(st, part, r.choice(["mech", "steel", "shell"], p=[0.5, 0.2, 0.3]), P, N, 0.3, 0.025)
        for k in r.uniform(0.12, 0.88, 3):
            f, _ = inner(k, k)
            z = np.linspace(u0 + (u1 - u0) * 0.04, u1 - (u1 - u0) * 0.04, 10)
            P, N, _, _ = skin.frame(z, f(z))
            tube(st, part, r.choice(["burnt", "rubber", "steel"]), P - N * 0.10, r.uniform(0.05, 0.11), 10)
        return
    P, N, U = cell(skin, u0, u1, v0, v1, gap=gap, step=step, lift=lift)
    plate(st, part, stuff, P + N * np.linspace(0.0, tile, P.shape[0])[:, None, None], N, thick + tile, 0.035, uv=U, tone=tone)
    if small > 0.9:
        bolts(st, part, *row(P + N * np.linspace(0.0, tile, P.shape[0])[:, None, None], N, every, 0.16), r=0.036, stuff="mech", sides=8)
    if kind == "hatch" and small > 1.1:
        P, N, U = cell(skin, u0 + (u1 - u0) * 0.20, u1 - (u1 - u0) * 0.20, *inner(0.16, 0.84), gap=0.0, step=step, lift=lift + tile * 0.6 + 0.05)
        plate(st, part, stuff, P, N, 0.12, 0.022, uv=U)
        bolts(st, part, *row(P, N, 0.5, 0.11), r=0.026, stuff="steel", sides=8)
    if kind == "split" and small > 1.1:
        for k0, k1 in ((0.08, 0.44), (0.54, 0.92)):
            P, N, U = cell(skin, u0 + (u1 - u0) * 0.14, u1 - (u1 - u0) * 0.30, *inner(k0, k1), gap=0.0, step=step, lift=lift + tile * 0.5 + 0.06)
            plate(st, part, stuff, P, N, 0.12, 0.022, uv=U)


def coat(st, skin, frames, strakes, slant=0.0, kinds=(0.42, 0.24, 0.16, 0.08, 0.10), shift=True, **k):
    """Rows of armour between heights; slant: how much the joints lean over one row; each second row is shifted by half a plate."""
    s = np.asarray(strakes, float)
    for i, (u0, u1) in enumerate(zip(frames, frames[1:])):
        q = np.r_[s[0], (s[1:] + s[:-1]) / 2, s[-1]] if shift and i % 2 else s
        for j, (a, b) in enumerate(zip(q, q[1:])):
            lean = lambda v, on: (lambda u: v + (slant * ((u - u0) / (u1 - u0) - 0.5) if on else 0.0) * np.ones_like(u))
            armour(st, skin, u0, u1, lean(a, j > 0), lean(b, j < len(q) - 2), kind=st.rng.choice(["plain", "hatch", "split", "vent", "open"], p=kinds), **k)


def strip(st, skin, u0, u1, v0, v1, stuff="steel", lift=0.10, thick=0.4, step=0.5, part="body", tone=None):
    P, N, U = cell(skin, u0, u1, v0, v1, gap=0.0, step=step, lift=lift)
    plate(st, part, stuff, P, N, thick, 0.04, uv=U, tone=tone)


def pipe(st, skin, path, r=0.12, lift=0.12, stuff="burnt", clips=2.2, part="body"):
    """A pipe laid on the skin through points (u, v), held by collars."""
    X = bend([(*p, 0.0) for p in path], 60)
    P, N, _, _ = skin.frame(X[:, 0], X[:, 1])
    P = P + N * (lift + r)
    tube(st, part, stuff, P, r, 12)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    for c in np.arange(clips / 2, d[-1], clips):
        i = min(int(np.searchsorted(d, c)), len(P) - 2)
        turned(st, part, "steel", P[i], unit(P[i + 1] - P[i]), [(r, -0.10), (r * 1.4, -0.08), (r * 1.4, 0.08), (r, 0.10)], 14)


def railing(st, path, high=1.1, every=1.5, part="body"):
    """Two rails on posts: it is what gives the size."""
    P = np.asarray(path, float)
    d = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    s = np.linspace(0, d[-1], max(int(d[-1] / every), 1) + 1)
    X = np.stack([np.interp(s, d, P[:, k]) for k in range(3)], -1)
    for h in (0.55, 1.0):
        for a, b in zip(P, P[1:]):
            tube(st, part, "steel", [a + V(0, 0, high * h), b + V(0, 0, high * h)], 0.028, 6)
    for p in X:
        tube(st, part, "steel", [p, p + V(0, 0, high)], 0.032, 6)


def ladder(st, a, b, side, part="body"):
    a, b, side = np.asarray(a, float), np.asarray(b, float), unit(side) * 0.24
    for s in (1, -1):
        tube(st, part, "steel", [a + side * s, b + side * s], 0.03, 6)
    n = int(np.linalg.norm(b - a) / 0.32)
    for q in np.linspace(0.02, 0.98, n):
        p = a + (b - a) * q
        tube(st, part, "steel", [p - side, p + side], 0.018, 6)


def panes(st, skin, u, vs, high=0.42, wide=0.26, lift=-0.30, lit=0.5, part="body"):
    """Small windows in a row, some of them lit."""
    for v in vs:
        P, N, du, dv = skin.frame(np.array(u), np.array(v))
        hu, hv = high / 2 / np.linalg.norm(du), wide / 2 / np.linalg.norm(dv)
        P, N, U = cell(skin, u - hu * 1.35, u + hu * 1.35, v - hv * 1.5, v + hv * 1.5, gap=0.0, step=0.5, lift=lift + 0.03)
        plate(st, part, "steel", P, N, 0.06, 0.012, tone=0.3)
        P, N, U = cell(skin, u - hu, u + hu, v - hv, v + hv, gap=0.0, step=0.5, lift=lift + 0.045)
        plate(st, part, "lamp" if st.rng.random() < lit else "glass", P, N, 0.02, 0.004)


def nozzle(st, at, way, r, fire=0.0, part="body"):
    """An engine: a bell of burnt steel in rings, petals round its mouth, the fire deep inside."""
    at, d = np.asarray(at, float), unit(way)
    turned(st, part, "mech", at - d * r * 1.25, d, [(0.0, 0.0), (r * 0.7, 0.0), (r * 0.86, 0.14 * r), (r * 0.86, 0.55 * r), (r * 0.98, 0.62 * r), (r * 0.98, 0.95 * r), (r * 0.90, 1.0 * r)], 56)
    turned(st, part, "burnt", at - d * r * 0.42, d, [(r * 0.94, 0.0), (r * 1.04, 0.10 * r), (r * 1.02, 0.30 * r), (r * 0.98, 0.32 * r), (r * 0.96, 0.78 * r), (r * 0.91, 0.80 * r), (r * 0.80, 0.30 * r), (r * 0.44, -0.35 * r)], 64)
    turned(st, part, "ember" if fire > 0.5 else "coal", at - d * r * 0.70, d, [(r * 0.62, 0.0), (r * 0.01, 0.02)], 40)
    turned(st, part, "steel", at - d * r * 0.55, d, [(0.0, 0.45 * r), (r * 0.10, 0.40 * r), (r * 0.24, 0.10 * r), (r * 0.26, -0.1 * r)], 32)
    x = unit(np.cross(d, (0.0, 0, 1.0) if abs(d[2]) < 0.9 else (1.0, 0, 0)))
    y = np.cross(d, x)
    for i in range(18):
        a = math.tau * i / 18
        w, s = np.cos(a) * x + np.sin(a) * y, -np.sin(a) * x + np.cos(a) * y
        t, e = np.meshgrid(spread(6, 0.04), spread(5, 0.05), indexing="ij")
        half = r * 0.165 * (1 - 0.18 * t)
        P = at + d * (r * (-0.30 + 0.86 * t))[..., None] + w * (r * (1.07 - 0.10 * t ** 1.6 - 0.02 * (2 * e - 1) ** 2))[..., None] + s * ((2 * e - 1) * half)[..., None]
        plate(st, part, "shell" if i % 2 else "burnt", P, np.broadcast_to(w, P.shape), 0.05 * r, 0.02 * r, back=True)


def crate(st, at, long=4.2, wide=1.9, high=1.9, stuff="shell", part="load"):
    """A box of the hold: corner posts, ribbed sides, latches. at: the middle of its underside."""
    c = np.asarray(at, float)
    w, l, h = wide / 2, long / 2, high
    X = np.array([[x, y, z] for z in (0.06, h - 0.06) for x, y in ((-w + 0.07, -l + 0.07), (w - 0.07, -l + 0.07), (w - 0.07, l - 0.07), (-w + 0.07, l - 0.07))])
    st.add(part, "dark", c + X, [[0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7], [4, 5, 6, 7], [3, 2, 1, 0]])
    tone = st.rng.random()
    corner = [V(-w, -l, 0), V(w, -l, 0), V(w, l, 0), V(-w, l, 0)]
    for i, p in enumerate(corner):
        q = corner[(i + 1) % 4]
        for z in (0.08, h - 0.08):
            tube(st, part, "steel", [c + p + V(0, 0, z), c + q + V(0, 0, z)], 0.075, 4, twist=math.pi / 4, tone=0.3)
        tube(st, part, "steel", [c + p + V(0, 0, 0.05), c + p + V(0, 0, h - 0.05)], 0.085, 4, up=(1, 0, 0), twist=math.pi / 4, tone=0.3)
        s = unit(q - p)
        n = np.cross(s, (0.0, 0, 1.0))
        L = np.linalg.norm(q - p)
        for k in range(m := max(int(L / 0.42), 2)):
            a, b = p + s * (0.12 + (L - 0.24) * k / m), p + s * (0.12 + (L - 0.24) * (k + 1) / m)
            sk = flat(c + a + V(0, 0, 0.16), c + a + V(0, 0, h - 0.16), c + b + V(0, 0, h - 0.16), c + b + V(0, 0, 0.16), c)
            P, N, U = cell(sk, 0, 1, 0, 1, gap=0.018, step=0.6, lift=-0.02 if k % 2 else 0.02)
            plate(st, part, stuff, P, N, 0.05, 0.012, uv=U, tone=tone)
        if i % 2 == 0:
            for x in (-0.25, 0.25):
                tube(st, part, "steel", [c + (p + q) / 2 + s * x * wide + n * 0.06 + V(0, 0, 0.2), c + (p + q) / 2 + s * x * wide + n * 0.06 + V(0, 0, h - 0.2)], 0.025, 6)
    sk = flat(c + V(-w + 0.1, -l + 0.1, h), c + V(w - 0.1, -l + 0.1, h), c + V(w - 0.1, l - 0.1, h), c + V(-w + 0.1, l - 0.1, h), c)
    P, N, U = cell(sk, 0, 1, 0, 1, gap=0.02, step=0.8, lift=-0.03)
    plate(st, part, stuff, P, N, 0.05, 0.012, uv=U, tone=tone)


GUN = (-1.6, 1.05)                                                                       # where the guns of a turret rise and sink


def turret(at, yaw=0.0, s=1.0, rise=0.08, name="turret"):
    """Two long guns in a low wedge of armour. It turns on its ring, which stays; <name>_a and _b are its guns."""
    st = Stock()
    turned(st, "body", "steel", (0, 0, 0), (0, 0, 1), [(2.3, -0.5), (2.3, 0.12), (2.1, 0.22), (2.0, 0.24), (2.0, 0.42), (1.7, 0.5), (0.0, 0.5)], 72, tone=0.3)
    a = np.arange(20) * math.tau / 20
    bolts(st, "body", np.stack([2.2 * np.cos(a), 2.2 * np.sin(a), 0 * a + 0.16], -1), np.broadcast_to((0.0, 0, 1), (20, 3)), r=0.06, sides=6)
    skin = standing(curve({0.45: 2.0, 0.8: 1.95, 1.9: 1.15, 2.1: 0.9}), curve({0.45: 2.9, 0.8: 2.7, 1.9: 0.9, 2.1: 0.6}), curve({0.45: 2.2, 0.8: 2.3, 1.9: 1.7, 2.1: 1.4}), 9.0, (0, 0))
    under(st, skin, 0.45, 2.1, 0, 4, 0.06, 10, 120, part="top")
    coat(st, skin, (0.45, 0.80, 1.45, 2.05), (-0.5, -0.16, 0.16, 0.5, 0.8, 1.2, 1.5, 1.84, 2.16, 2.5, 2.8, 3.2, 3.5), kinds=(0.7, 0.3, 0, 0, 0), shift=False, tile=0.03, thick=0.08, gap=0.015, step=0.5, every=0.4, part="top")
    P, N, U = cell(flat((-0.9, -0.55, 2.1), (0.9, -0.55, 2.1), (0.9, 1.4, 2.1), (-0.9, 1.4, 2.1), (0, 0, 0)), 0, 1, 0, 1, gap=0.0, step=0.6)
    plate(st, "top", "shell", P, N, 0.10, 0.03, uv=U)
    turned(st, "top", "mech", (0.35, 0.7, 2.1), (0, 0, 1), [(0.42, 0), (0.42, 0.14), (0.34, 0.2), (0, 0.2)], 28)
    d = unit(V(0, -1, rise))
    for x, gun in ((-0.78, "a"), (0.78, "b")):
        p = V(x, *GUN)
        turned(st, gun, "shell", p, d, [(0.0, -0.4), (0.44, -0.4), (0.50, 0.0), (0.50, 0.9), (0.36, 1.3), (0.30, 1.35)], 36)
        turned(st, gun, "mech", p, d, [(0.24, 1.2), (0.24, 3.4), (0.29, 3.45), (0.29, 3.75), (0.22, 3.8), (0.18, 3.85), (0.17, 6.9), (0.26, 6.95), (0.28, 7.1), (0.28, 7.9), (0.22, 8.0), (0.12, 8.0), (0.11, 7.0)], 32)
        for i in range(5):
            turned(st, gun, "steel", p + d * (1.6 + 0.34 * i), d, [(0.24, 0.0), (0.33, 0.03), (0.33, 0.14), (0.24, 0.17)], 28)
        for i in range(3):
            turned(st, gun, "dark", p + d * (7.2 + 0.22 * i), d, [(0.283, 0.0), (0.286, 0.05), (0.283, 0.10)], 24)
    a, M = math.radians(yaw), np.eye(4)
    M[:3, :3] = s * np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])
    M[:3, 3] = at
    out = Stock()
    out.take(st, M=M, rename=lambda p: p if p == "body" else name if p == "top" else name + "_" + p)
    return out


# ------------------------------------------------------------------- its lines ---
# the foot, the hollow waist, and up again under the head: one line, forged
WIDE = curve({5.2: 14.0, 6.0: 15.0, 8.4: 14.7, 10: 12.3, 12: 9.9, 15: 7.7, 19: 6.7, 22: 6.8, 25: 7.8, 28: 9.5, 30.2: 10.6})
AHEAD = curve({5.2: 15.2, 6.0: 16.2, 8.4: 15.9, 10: 13.4, 12: 11.0, 15: 8.8, 19: 7.8, 22: 8.2, 25: 10.0, 28: 13.0, 30.2: 15.0})
BEHIND = curve({5.2: 14.2, 6.0: 15.2, 8.4: 14.9, 10: 12.6, 12: 10.4, 15: 8.4, 19: 7.6, 22: 8.2, 25: 10.6, 28: 14.4, 30.2: 17.0})
BODY = standing(WIDE, AHEAD, BEHIND, 6.0)
# the head: a thick table
HEAD = standing(curve({30.0: 10.5, 30.8: 11.2, 34.0: 11.7, 36.4: 11.9, 37.0: 11.7}), curve({30.0: 15.0, 30.8: 15.8, 34.0: 16.3, 36.4: 16.5, 37.0: 16.3}), curve({30.0: 17.0, 30.8: 18.0, 34.0: 18.8, 36.4: 19.0, 37.0: 18.8}), 8.0)
# the horn
_line = bend([(0, -11.0, 32.7), (0, -20.0, 33.1), (0, -30.0, 34.0), (0, -39.0, 35.5), (0, -47.0, 37.6)], 80)
_q = np.linspace(0, 1, 80)
HORN = egg(lambda u: np.stack([np.interp(u, _q, _line[:, k]) for k in range(3)], -1), curve({0: 9.2, 0.12: 9.0, 0.35: 7.4, 0.6: 4.7, 0.82: 2.1, 0.95: 0.62, 1.0: 0.10}), curve({0: 3.5, 0.12: 3.45, 0.35: 3.1, 0.6: 2.2, 0.82: 1.15, 0.95: 0.40, 1.0: 0.08}), 2.25)


def waist(h):
    """The left half of the foot and the waist (mirrored afterwards)."""
    under(h, BODY, 5.2, 8.3, 0.0, 2.0, 0.30, 12, 90)
    under(h, BODY, 8.3, 30.2, 0.36, 2.0, 0.42, 46, 90)
    under(h, BODY, 21.0, 30.2, 0.0, 0.40, 0.42, 20, 20)
    # the skirt: heavy, plain, two rows
    armour_row = lambda u0, u1, vs, **k: coat(h, BODY, (u0, u1), vs, shift=False, **k)
    armour_row(5.25, 6.75, (0.16, 0.36, 0.64, 0.86, 1.14, 1.36, 1.64, 1.86, 2.0), slant=0.03, kinds=(0.7, 0.3, 0, 0, 0), stuff="shell", tile=0.16)
    for a in np.arange(0.20, 1.98, 0.09):                                               # a few embers in the joint, no more
        strip(h, BODY, 6.84, 6.94, a, a + 0.028, "coal", -0.14, 0.05)
    armour_row(7.05, 8.4, (0.16, 0.28, 0.5, 0.72, 0.9, 1.1, 1.28, 1.5, 1.72, 2.0), slant=-0.03, kinds=(0.5, 0.2, 0.3, 0, 0), tile=0.22)
    # the slope of the foot
    coat(h, BODY, (8.45, 9.6, 11.0, 12.6), (0.36, 0.5, 0.62, 0.78, 0.92, 1.08, 1.22, 1.38, 1.5, 1.62, 1.82, 2.0), slant=0.04, tile=0.12, kinds=(0.40, 0.22, 0.14, 0.10, 0.14))
    # the waist: tall blades of armour that follow its hollow, machinery between them
    for v0, v1 in ((0.36, 0.45), (0.45, 0.55), (0.55, 0.64), (0.76, 0.86), (1.14, 1.24), (1.36, 1.45), (1.45, 1.55), (1.55, 1.64), (1.80, 2.0)):
        coat(h, BODY, (12.7, 15.0, 17.4, 19.8, 22.4, 25.2, 28.0, 30.1), (v0, v1), shift=False, kinds=(0.6, 0.2, 0.2, 0, 0), tile=0.16)
    for v0, v1, k in ((0.64, 0.76, 0.5), (0.86, 1.14, 0.6), (1.24, 1.36, 0.5), (1.64, 1.80, 0.6)):
        coat(h, BODY, (12.7, 14.6, 16.6, 18.4, 20.6, 23.0, 25.4, 27.8, 30.1), (v0, (v0 + v1) / 2, v1) if v1 - v0 > 0.2 else (v0, v1), shift=False, kinds=(0.12, 0.16, 0, 0.10, 0.62), tile=0.05, lift=-0.18)
    coat(h, BODY, (21.6, 23.6, 25.6, 27.8, 30.1), (0.0, 0.14, 0.27, 0.36), slant=0.02, kinds=(0.45, 0.25, 0.3, 0, 0), tile=0.14)
    # ribs: from the foot to the head, standing out
    for v in (0.55, 0.76, 1.24, 1.45, 1.80):
        z = np.linspace(8.6, 30.0, 60)
        P, N, _, _ = BODY.frame(z, np.full(60, v))
        S = unit(np.cross(np.gradient(P, axis=0), N))
        w = np.linspace(-1, 1, 7)
        G = P[:, None] + S[:, None] * (0.32 * w)[None, :, None] + N[:, None] * (0.62 - 0.30 * w ** 4)[None, :, None]
        for i in range(0, 60, 12):
            plate(h, "body", "shell", G[i:i + 12 if i < 48 else 60], np.broadcast_to(N[i:i + 12 if i < 48 else 60, None], G[i:i + 12 if i < 48 else 60].shape), 0.75, 0.05, tone=0.35)
        bolts(h, "body", (P + N * 0.63)[3::6], N[3::6], r=0.07, stuff="steel", sides=6)
    for path, r in (([(9.0, 0.70), (13, 0.705), (18, 0.69), (24, 0.70), (29.8, 0.71)], 0.20), ([(9.0, 0.73), (15, 0.73), (21, 0.735), (29.8, 0.73)], 0.13), ([(12.5, 0.90), (17, 0.93), (23, 0.93), (29.8, 0.90)], 0.24), ([(12.5, 1.07), (20, 1.05), (29.8, 1.09)], 0.15),
                    ([(9.0, 1.30), (16, 1.31), (23, 1.29), (29.8, 1.30)], 0.20), ([(9.0, 1.70), (18, 1.72), (29.8, 1.70)], 0.26)):
        pipe(h, BODY, path, r, 0.06)
    # a landing half way up, its rail, its ladder
    P, N, _, _ = BODY.frame(np.full(40, 20.2), np.linspace(0.62, 1.38, 40))
    G = np.stack([P + N * 0.2, P + N * 1.5], 1)
    plate(h, "body", "mech", G, np.broadcast_to((0.0, 0, 1), G.shape), 0.14, 0.03, back=True)
    railing(h, G[::3, 1] + V(0, 0, 0.02))
    for i in range(3, 40, 6):
        tube(h, "body", "steel", [G[i, 1] - V(0, 0, 0.1), P[i] - V(0, 0, 1.4) + N[i] * 0.3], 0.06, 8)
    panes(h, BODY, 21.6, (0.80, 0.83, 1.17, 1.20), lift=0.14, lit=0.7)
    ladder(h, BODY.at(np.array(20.3), np.array(1.0)) + V(0.6, 0, 0), HEAD.at(np.array(30.8), np.array(1.0)) + V(-0.2, 0, 0), (0, 1, 0))
    # the four great jacks between the foot and the head
    for y, y1 in ((-9.4, -10.6), (12.2, 14.0)):
        a, b = V(12.0, y, 9.4), V(9.9, y1, 30.6)
        d, L = unit(b - a), np.linalg.norm(b - a)
        turned(h, "body", "shell", a, d, [(0.0, -0.6), (1.35, -0.6), (1.35, 0.9), (1.0, 1.2), (1.0, 5.0), (1.16, 5.1), (1.16, 5.7), (1.0, 5.8), (1.0, 10.4), (1.22, 10.6), (1.22, 11.5), (0.8, 11.8)], 56, tone=0.4)
        turned(h, "body", "chrome", a, d, [(0.66, 11.0), (0.66, L - 0.8)], 48)
        turned(h, "body", "mech", a, d, [(0.7, L - 1.9), (1.05, L - 1.7), (1.25, L - 0.9), (1.25, L)], 48)
        for q in (2.2, 3.3, 8.0):
            turned(h, "body", "steel", a, d, [(1.0, q), (1.09, q + 0.05), (1.09, q + 0.25), (1.0, q + 0.3)], 48)
        for s in (-1, 1):
            tube(h, "body", "rubber", bend([a + d * 11 + V(0.2, s * 1.1, 0), a + d * 13.4 + V(1.1, s * 1.5, 0), a + d * 16.4 + V(0.9, s * 1.7, 0), BODY.at(np.array(28.6), np.array(0.74 if y < 0 else 1.28))], 40), 0.11, 10)


def head(h):
    """The left half of the table: chin, armour, the gallery, the thick edge of the deck."""
    under(h, HEAD, 30.0, 34.1, 0.0, 2.0, 0.30, 14, 110)
    under(h, HEAD, 34.0, 35.6, 0.0, 2.0, 0.95, 5, 110, "mech")
    under(h, HEAD, 35.5, 37.0, 0.0, 2.0, 0.30, 5, 110)
    vs = (0.0, 0.17, 0.33, 0.5, 0.64, 0.79, 0.93, 1.07, 1.21, 1.36, 1.5, 1.68, 1.84, 2.0)
    coat(h, HEAD, (30.05, 31.0), vs, slant=0.04, shift=False, kinds=(0.8, 0.2, 0, 0, 0), stuff="shell", tile=0.10)
    coat(h, HEAD, (31.05, 32.6, 34.0), vs, slant=-0.05, kinds=(0.42, 0.22, 0.20, 0.08, 0.08), tile=0.16)
    # the gallery: a slot in the armour, posts, a few windows at the back
    vv = np.arange(0.36, 2.0, 0.066)
    for i, v in enumerate(vv):
        strip(h, HEAD, 34.05, 35.55, v - 0.008, v + 0.008, "shell", 0.02, 0.8, tone=0.3)
        if i < len(vv) - 1 and i % 3 != 1:
            panes(h, HEAD, 34.85, (v + 0.024, v + 0.044), 0.55, 0.42, -0.94, 0.42)
    pipe(h, HEAD, [(35.35, 0.37), (35.35, 0.8), (35.35, 1.3), (35.35, 1.98)], 0.10, -0.72, clips=3)
    pipe(h, HEAD, [(34.25, 0.37), (34.25, 0.8), (34.25, 1.3), (34.25, 1.98)], 0.14, -0.70, "steel", clips=3)
    strip(h, HEAD, 34.02, 34.12, 0.0, 2.0, "steel", 0.16, 0.9)
    coat(h, HEAD, (35.6, 36.75), (0.0, 0.2, 0.37, 0.5, 0.63, 0.82, 1.0, 1.18, 1.37, 1.5, 1.63, 1.82, 2.0), slant=0.03, shift=False, kinds=(0.55, 0.15, 0.3, 0, 0), tile=0.10, lift=0.10)
    strip(h, HEAD, 36.8, 37.06, 0.0, 2.0, "steel", 0.22, 0.9)
    v = np.linspace(0.52, 2.0, 90)
    P = HEAD.at(np.full(90, 37.0), v)
    railing(h, (P + unit(P - V(0, CY, 37)) * -0.35)[::2] + V(0, 0, 0.06), every=1.4)
    for v in np.linspace(0.55, 1.95, 15):
        P, N, _, _ = HEAD.frame(np.array(36.2), np.array(v))
        turned(h, "body", "lamp", P + N * 0.34, N, [(0.10, 0), (0.09, 0.05), (0.0, 0.07)], 14)


def horn(h):
    """The left half of the horn: rings of armour that overlap towards the point, a crest of steel."""
    u, v = np.meshgrid(np.linspace(0.05, 0.97, 60), np.linspace(-1.0, 0.0, 40), indexing="ij")
    P, N, _, _ = HORN.frame(u, v)
    h.add("body", "dark", P - N * 0.20 * (1.05 - u)[..., None], Q.grid(60, 40))
    f = (0.09, 0.20, 0.31, 0.415, 0.515, 0.605, 0.69, 0.765, 0.83, 0.885)
    for i, (a, b) in enumerate(zip(f, f[1:])):
        big = 1.0 - 0.72 * a
        s = (-0.055, -0.30, -0.485) if i % 2 else (-0.055, -0.21, -0.36, -0.485)
        w = (-0.515, -0.74, -1.0) if i % 2 else (-0.515, -0.66, -0.83, -1.0)
        for row_, lean in ((s, 0.035), (w, -0.035)):
            for v1, v0 in zip(row_, row_[1:]):
                kind = h.rng.choice(["plain", "hatch", "split"], p=(0.4, 0.35, 0.25)) if i < 6 else "plain"
                if (i, v1) in ((1, -0.74), (2, -0.66), (4, -0.66), (0, -0.21), (3, -0.515)):
                    armour(h, HORN, a, b, v0, v1, kind="open", step=0.6)
                    continue
                P, N, U = cell(HORN, a - 0.012, b, v0, v1, gap=0.03 * big, rake0=lean, rake1=lean, step=0.7 * big)
                k = np.linspace(0.34, 0.02, P.shape[0])[:, None, None] * big                # each ring stands open over the next
                plate(h, "body", "shell", P + N * k, N, 0.30 * big, 0.04 * big, uv=U)
                bolts(h, "body", *row(P + N * k, N, 0.62 * big, 0.17 * big), r=0.036 * big, stuff="mech", sides=8)
                if kind != "plain":
                    P, N, U = cell(HORN, a + (b - a) * 0.22, b - (b - a) * 0.22, v0 + (v1 - v0) * 0.18, v1 - (v1 - v0) * 0.18, gap=0.0, rake0=lean * 0.7, rake1=lean * 0.7, step=0.7 * big, lift=0.24 * big)
                    plate(h, "body", "shell", P, N, 0.12, 0.022, uv=U)
                    bolts(h, "body", *row(P, N, 0.5, 0.11), r=0.026, stuff="steel", sides=8)
    P, N, U = cell(HORN, 0.10, 0.885, -0.055, 0.0, gap=0.0, step=0.5)
    k = np.linspace(1, 0.12, P.shape[0])[:, None, None]
    plate(h, "body", "steel", P + N * 0.42 * k, N, 0.4, 0.05, uv=U, tone=0.4)
    P, N, U = cell(HORN, 0.10, 0.88, -0.512, -0.488, gap=0.0, step=0.5, lift=0.06)           # the edge of its side
    plate(h, "body", "steel", P, N, 0.3, 0.04, uv=U, tone=0.4)
    # the collar where it leaves the table
    for a, b, lift, stuff in ((0.045, 0.085, 0.42, "steel"), (0.085, 0.10, 0.10, "mech")):
        P, N, U = cell(HORN, a, b, -1.0, 0.0, gap=0.0, step=0.5, lift=lift)
        plate(h, "body", stuff, P, N, 0.6, 0.05, uv=U, tone=0.4)
    P, N, _, _ = HORN.frame(np.full(16, 0.065), np.linspace(-0.96, -0.04, 16))
    bolts(h, "body", P + N * 0.42, N, r=0.13, stuff="mech", sides=6)
    # two jacks hold it from below
    ram(h, "body", BODY.at(np.array(24.6), np.array(0.22)) + V(0, 0.4, 0), HORN.at(np.array(0.36), np.array(-0.80)) + V(0, 0, 0.2), 0.62, share=0.60)


def tip(m):
    u, v = np.meshgrid(np.r_[np.linspace(0.875, 0.999, 34)], np.linspace(0, 2, 49)[:-1], indexing="ij")
    P, N, _, _ = HORN.frame(u, v)
    P = P + N * (0.10 * (1 - (u - 0.875) / 0.125))[..., None]
    m.add("body", "steel", np.concatenate([P, P[-1:] * 0 + P[-1].mean(0)]), Q.grid(35, 48, True), np.concatenate([np.stack([u * 47, v * 2, 0 * v], -1), np.zeros((1, 48, 3))]), 0.35)


def underneath(h, fire):
    """The left half of what one sees from the sand: ribs, engines."""
    O = V(0, 1, 20)
    P = BODY.at(np.full(60, 5.4), np.linspace(0, 2, 60))
    G = np.stack([V(0, CY, 5.6) + (P - V(0, CY, 5.4)) * k * (1, 1, 0) for k in np.linspace(0.0, 1.0, 8)], 0)
    h.add("body", "dark", G, Q.grid(8, 60))
    for i, y in enumerate(np.arange(-13.5, 15.6, 2.4)):
        x1 = 13.6 if abs(y - 1) < 12 else 11.5
        for a, b in ((0.0, x1 * 0.34), (x1 * 0.34, x1 * 0.67), (x1 * 0.67, x1)):
            armour(h, flat((a, y - 1.2, 5.35), (b, y - 1.2, 5.35), (b, y + 1.2, 5.35), (a, y + 1.2, 5.35), O), 0, 1, 0, 1, kind=h.rng.choice(["plain", "hatch", "open"], p=(0.5, 0.2, 0.3)), tile=0.02, step=1.2)
    for x, y, r in ((0.0, -9.0, 2.1), (5.6, -3.6, 2.5), (5.6, 5.6, 2.5), (0.0, 11.4, 2.1)):
        nozzle(h, (x, y, 4.75), (0, 0, -1), r, fire, "lifters")
    for x in (3.0, 9.0):
        P = np.stack([np.full(2, x), np.array([-13.0, 14.0]), np.full(2, 5.1)], -1)
        tube(h, "body", "steel", P, 0.28, 4, twist=math.pi / 4, tone=0.3)


def foot(h, down):
    """The two left legs: a barrel, a polished rod, a pad as wide as a house."""
    for x, y, n in (*FEET[0], "F"), (*FEET[1], "B"):
        lift = V(0, 0, 3.7 * (1 - down))
        turned(h, "body", "shell", (x, y, 6.2), (0, 0, -1), [(2.5, 0.0), (2.5, 1.3), (2.2, 1.5), (2.0, 1.55), (2.0, 2.3), (2.15, 2.4), (2.15, 2.9), (1.8, 3.0), (1.3, 3.0)], 64, tone=0.4)
        turned(h, "rod_" + n, "chrome", V(x, y, 3.9) + lift, (0, 0, -1), [(1.15, -1.0), (1.15, 2.9)], 56)
        c = V(x, y, 0.0) + lift
        turned(h, "pad_" + n, "mech", c, (0, 0, 1), [(0.0, 0.62), (1.7, 0.62), (1.7, 1.15), (1.45, 1.5), (1.2, 1.55)], 56)
        turned(h, "pad_" + n, "shell", c, (0, 0, 1), [(3.2, 0.0), (3.35, 0.10), (3.35, 0.34), (3.0, 0.62), (1.6, 0.78)], 8, tone=0.3)
        for i in range(8):
            a = math.tau * (i + 0.5) / 8
            w = V(math.cos(a), math.sin(a), 0)
            if i % 2:
                ram(h, "pad_" + n, c + w * 2.75 + V(0, 0, 0.62), c + w * 1.5 + V(0, 0, 1.9 + 0.6 * down), 0.17)
            tube(h, "pad_" + n, "steel", [c + w * 1.7 + V(0, 0, 0.80), c + w * 3.1 + V(0, 0, 0.42)], 0.14, 6)


def portal(h):
    """The left half of the gate: a frame of armour that comes out of the foot, its slot for the doors."""
    f, r = -17.6, -7.0                                                                   # its front at the bottom, where it enters the waist
    lean = lambda z: f - 0.10 * (z - FLOOR)
    out = [V(6.3, 0, 7.0), V(6.3, 0, 17.4), V(4.0, 0, 21.2), V(0, 0, 21.2)]
    inn = [V(GATE, 0, 7.0), V(GATE, 0, 16.6), V(2.7, 0, 19.2), V(0, 0, 19.2)]
    at = lambda p, y: V(p[0], y, p[2])
    O = V(0, -12, 14)
    for i, (a, b) in enumerate(zip(out, out[1:])):
        A, B, C, D = at(a, lean(a[2])), at(b, lean(b[2])), at(b, r), at(a, r)
        sk = flat(A, B, C, D, O)
        under(h, sk, 0, 1, 0, 1, 0.3, 4, 4)
        n = max(int(np.linalg.norm(B - A) / 2.2), 1)
        coat(h, sk, np.linspace(0, 1, n + 1), np.linspace(0, 1, 5), slant=0.05, kinds=(0.40, 0.25, 0.15, 0.08, 0.12), tile=0.12)
        tube(h, "body", "steel", [A, B], 0.22, 10, tone=0.4)
        tube(h, "body", "steel", [B, C], 0.16, 10, tone=0.4)
        # the front: chamfered inwards, thick
        E, F_ = at(inn[i], lean(inn[i][2]) + 1.1), at(inn[i + 1], lean(inn[i + 1][2]) + 1.1)
        sk = flat(A, B, F_, E, V(0, 0, 14) + (A + B) / 2 * (1, 0, 0))
        under(h, sk, 0, 1, 0, 1, 0.2, 4, 4)
        m = max(int(np.linalg.norm(B - A) / 1.7), 1)
        for j in range(m):
            armour(h, sk, j / m, (j + 1) / m, 0.02, 0.98, kind=("plain", "hatch")[j % 2], tile=0.05, thick=0.25)
        tube(h, "body", "steel", [E, F_], 0.15, 10, tone=0.4)
        G, H = at(inn[i], r + 3), at(inn[i + 1], r + 3)                                     # its inner side
        sk = flat(E, F_, H, G, V(20, -12, 30) if i < 2 else V(0, -12, 60))
        coat(h, sk, np.linspace(0, 1, n + 1), np.linspace(0, 1, 6), shift=False, kinds=(0.5, 0.3, 0.2, 0, 0), stuff="mech", tile=0.02, lift=-0.05)
    line = [at(p, lean(p[2]) + 1.35) * (0.985, 1, 1) - V(0, 0, 0.12) for p in inn]
    for a, b in zip(line, line[1:]):
        tube(h, "body", "ember", [a, b], 0.045, 8)
    for z in (9.4, 11.9, 14.4, 16.3):                                                   # the clamps that hold the doors shut
        a, b = V(6.05, lean(z) + 0.35, z), V(4.35, lean(z) + 0.95, z)
        d, n = unit(b - a), unit(V(-0.33, -1, 0))
        sk = flat(a - V(0, 0, 0.34) + n * 0.30, a + V(0, 0, 0.34) + n * 0.30, b + V(0, 0, 0.20) + n * 0.34, b - V(0, 0, 0.20) + n * 0.34, a - n * 9)
        P, N, U = cell(sk, 0, 1, 0, 1, gap=0.0, step=0.4)
        plate(h, "body", "steel", P, N, 0.34, 0.05, uv=U, tone=0.3)
        bolts(h, "body", np.array([a + d * 0.22 + n * 0.32, a + d * 0.55 + n * 0.32]), np.array([n, n]), r=0.10, stuff="mech", sides=6)
        tube(h, "body", "chrome", [a + d * 1.45 + n * 0.30 - V(0, 0, 0.3), a + d * 1.45 + n * 0.30 + V(0, 0, 0.3)], 0.09, 12)


def doors(h, open_):
    """The left leaf, toothed, slid into the wall; above, a blade that comes down between the teeth."""
    x0 = 0.0 + (GATE - 1.0) * open_
    y0 = -14.6
    for i, z in enumerate(np.arange(FLOOR, 19.0, 1.3)):
        out = x0 + (0.0 if i % 2 else 0.55)
        z1 = z + 1.26
        top = min(z1, 19.1)
        sk = flat((out, y0, z), (out, y0, top), (GATE + 1.6, y0, top), (GATE + 1.6, y0, z), (0, 50, 14))
        P, N, U = cell(sk, 0, 1, 0, 1, gap=0.015, step=0.8)
        plate(h, "door", "shell", P, N, 0.6, 0.05, back=True, uv=U, tone=0.3)
        bolts(h, "door", *row(P, N, 0.5, 0.14), r=0.04, stuff="steel", sides=6)
    drop = 9.6 + 8.6 * open_
    for i in range(4):
        a, b = 0.0 + i * 1.05, 1.05 + i * 1.05
        t, s = np.meshgrid(spread(6, 0.05), spread(5, 0.05), indexing="ij")
        low = drop - 0.75 * (1 - np.abs(s * 2 - 1))
        P = np.stack([a + (b - a) * s, np.full_like(s, y0 - 0.9), 19.4 + (low - 19.4) * t], -1)
        plate(h, "drop", "steel", P, np.broadcast_to((0.0, -1, 0), P.shape), 0.35, 0.04, back=True, tone=0.4)


def hold(m, h):
    """What one sees through the gate: ribs, a rail with its winch, boxes to the ceiling on both sides."""
    y0, y1 = -16.0, 7.4
    m.add("body", "mech", np.array([[-6.0, y0 - 1.6, FLOOR], [6.0, y0 - 1.6, FLOOR], [6.0, y1, FLOOR], [-6.0, y1, FLOOR], [-6, y1, 21], [6, y1, 21]]), [[0, 1, 2, 3], [3, 2, 5, 4]], tone=0.4)
    m.add("body", "dark", np.array([[-6.0, -8, 20.6], [6.0, -8, 20.6], [6.0, y1, 20.6], [-6.0, y1, 20.6]]), [[0, 1, 2, 3]])
    h.add("body", "mech", np.array([[6.0, -8.0, FLOOR], [6.0, y1, FLOOR], [6.0, y1, 20.6], [6.0, -8.0, 20.6]]), [[0, 1, 2, 3]], tone=0.3)
    for y in np.arange(-7.6, 7.2, 2.4):
        tube(h, "body", "steel", bend([(5.7, y, FLOOR), (5.7, y, 16.5), (5.0, y, 19.2), (2.5, y, 20.3), (0, y, 20.4)], 40), 0.30, 4, up=(0, 1, 0), twist=math.pi / 4, tone=0.3)
        tube(h, "body", "lamp", [(5.42, y + 0.5, 10.0), (5.42, y + 0.5, 17.0)], 0.07, 8)
    for y in np.arange(y0 - 1.2, y1, 0.8):
        tube(m, "body", "steel", [(-1.7, y, FLOOR + 0.03), (1.7, y, FLOOR + 0.03)], 0.05, 6)
    for x in (1.8, 2.05):
        tube(h, "body", "steel", [(x, y0 - 1.4, FLOOR + 0.05), (x, y1, FLOOR + 0.05)], 0.05, 6)
    tone = ("shell", "bone", "shell", "mech", "shell", "steel", "shell", "bone")
    for i, y in enumerate((-5.4, -0.9, 3.6)):
        for j in range(4):
            crate(h, (3.55, y + 0.12 * ((i + j) % 2), FLOOR + 0.05 + 2.0 * j), 4.1, 2.2, 1.92, tone[(3 * i + j) % 8])
    for j in range(3):
        crate(m, (0.0, 5.6, FLOOR + 0.05 + 2.0 * j), 2.6, 3.2, 1.92, tone[(j + 2) % 8])
    tube(h, "body", "mech", [(1.1, -13.5, 18.6), (1.1, y1, 18.6)], 0.22, 4, twist=math.pi / 4)
    turned(m, "body", "shell", (-1.4, -6.4, 18.0), (1, 0, 0), [(0.0, 0.0), (0.7, 0.0), (0.7, 0.5), (0.45, 0.6), (0.45, 2.2), (0.7, 2.3), (0.7, 2.8), (0.0, 2.8)], 32)
    tube(m, "body", "steel", [(0, -6.4, 17.7), (0, -6.4, 14.4)], 0.05, 8)
    tube(m, "body", "steel", bend([(0, -6.4, 14.4), (0.28, -6.4, 13.9), (0, -6.4, 13.4), (-0.35, -6.4, 13.8)], 20), np.linspace(0.13, 0.05, 20), 10)


HINGE, SILL = (0, -17.3, FLOOR - 0.15), (0, -34.6, 0.25)                                  # the gangway: where it turns, where it touches the sand
JACK = (5.0, -16.9, 7.2)


def ramp(m, h, down):
    """The gangway: beams, treads, two jacks. In two halves: once up, the second hangs folded on the outer side of the first."""
    top, sill = V(*HINGE), V(*SILL)
    d = unit(sill - top)
    n = unit(np.cross((1.0, 0, 0), d))
    n = n * np.sign(n[2])
    L = np.linalg.norm(sill - top)
    k = 8
    M, half = Stock(), Stock()
    M.rng, half.rng = m.rng, h.rng
    for i in range(k):
        a, b = top + d * L * i / k, top + d * L * (i + 1) / k
        part = "ramp_a" if i < k // 2 else "ramp_b"
        for x0, x1 in ((0.0, 1.9), (1.9, 3.6)):
            sk = flat(a + V(x0, 0, 0), b + V(x0, 0, 0), b + V(x1, 0, 0), a + V(x1, 0, 0), top - n * 50)
            P, N, U = cell(sk, 0, 1, 0, 1, gap=0.03, step=1.0)
            plate(half, part, "mech", P, N, 0.28, 0.04, back=True, uv=U)
        for q in np.arange(0.2, 2.2, 0.42):
            tube(M, part, "steel", [a + d * q + V(-3.4, 0, 0) + n * 0.03, a + d * q + V(3.4, 0, 0) + n * 0.03], 0.05, 6)
    for part, t0, t1 in (("ramp_a", 0.0, 0.497), ("ramp_b", 0.503, 1.0)):
        w, t = np.meshgrid(spread(5, 0.06), np.linspace(t0, t1, 8), indexing="ij")
        P = V(3.6, 0, 0) + top + (sill - top) * t[..., None] + V(1, 0, 0) * (w * 0.55)[..., None] + n * (0.42 * (1 - 0.6 * t ** 4))[..., None]
        plate(half, part, "shell", P, np.broadcast_to(n, P.shape), 1.0, 0.06, back=True, tone=0.4)
    c = top + (sill - top) * 0.5 + V(3.6, 0, 0) - n * 0.55
    for part, x in (("ramp_a", -0.10), ("ramp_b", 0.30)):                                   # the hinge between the two
        turned(half, part, "steel", c + V(x, 0, 0), (1, 0, 0), [(0.0, 0.0), (0.24, 0.0), (0.24, 0.36), (0.0, 0.36)], 24)
    for q in np.arange(1.2, L - 0.6, 1.9):
        if abs(q - L / 2) > 0.3:
            turned(half, "ramp_a" if q < L / 2 else "ramp_b", "lamp", top + d * q + V(3.72, 0, 0) + n * 0.42, n, [(0.07, 0.0), (0.06, 0.05), (0, 0.06)], 10)
    ram(half, "jack", V(*JACK), top + d * L * 0.42 + V(3.9, 0, 0) - n * 0.3, 0.30)
    if down < 1:                                                                          # folding: first the second half, then the whole
        turn = lambda p, a: (lambda c, s: np.array([[1, 0, 0, 0], [0, c, -s, p[1] - c * p[1] + s * p[2]], [0, s, c, p[2] - s * p[1] - c * p[2]], [0, 0, 0, 1.0]]))(math.cos(a), math.sin(a))
        A, B = turn(top, -math.radians(110) * (1 - down)), turn(c, math.radians(174) * (1 - down))
        for st, to in ((M, m), (half, h)):
            for part, X in (("ramp_a", A), ("ramp_b", A @ B)):
                one = Stock()
                one.heaps = {k: v for k, v in st.heaps.items() if k[0] == part}
                to.take(one, M=X)
        ram(h, "jack", V(*JACK), (A @ np.r_[top + d * L * 0.42 + V(3.9, 0, 0) - n * 0.3, 1.0])[:3], 0.30)
        return
    m.take(M), h.take(half)


def deck(m):
    """The back of the anvil: thick plates, two circles to land on, the well of the lift."""
    X = lambda y: 11.7 * (1 + (abs(y - CY) / (16.3 if y < CY else 18.8)) ** 8) ** (-1 / 8)
    ys = np.linspace(-15.2, 19.6, 13)
    O = V(0, 0, 0)
    r = m.rng
    for i, (a, b) in enumerate(zip(ys, ys[1:])):
        e = min(X(a), X(b)) - 0.15
        cut = np.linspace(-e, e, 8 if i % 2 else 7)
        for c0, c1 in zip(cut, cut[1:]):
            armour(m, flat((c0, a, DECK), (c1, a, DECK), (c1, b, DECK), (c0, b, DECK), O), 0, 1, 0, 1, kind=r.choice(["plain", "hatch"], p=(0.75, 0.25)), tile=0.0, thick=0.25, lift=0.0, step=1.2)
    m.add("body", "dark", np.array([[-11.4, -15, 36.85], [11.4, -15, 36.85], [11.4, 19.4, 36.85], [-11.4, 19.4, 36.85]]), [[0, 1, 2, 3]])
    q = np.linspace(0, math.tau, 97)
    for y, R in ((-6.5, 6.4), (9.0, 5.6)):
        x = 0.0 if y < 0 else -2.6
        for r0, r1, stuff, z in ((R - 0.45, R, "mark", 0.09), (R * 0.52, R * 0.52 + 0.22, "mark", 0.09)):
            for a in range(0, 96, 8):
                k = q[a:a + 8 - 1]
                w = np.stack([np.cos(k), np.sin(k), 0 * k], -1)
                P = V(x, y, DECK + z) + np.stack([w * r0, w * r1], 1)
                m.add("body", stuff, P, Q.grid(len(k), 2), tone=0.5)
        for a in np.arange(12) * math.tau / 12:
            turned(m, "body", "lamp", V(x + (R + 0.35) * math.cos(a), y + (R + 0.35) * math.sin(a), DECK + 0.05), (0, 0, 1), [(0.09, 0.0), (0.08, 0.05), (0.0, 0.06)], 12)
    # stores and a jib crane on the right side
    for p, l in (((-9.6, 2.0, DECK + 0.1), 4.2), ((-9.6, 6.6, DECK + 0.1), 4.2), ((-9.6, 2.2, DECK + 2.05), 4.2), ((9.7, 0.6, DECK + 0.1), 3.6)):
        crate(m, p, l, 1.9, 1.9, "bone" if l < 4 else "shell")
    c = V(*CRANE[0])
    turned(m, "body", "shell", c, (0, 0, 1), [(1.5, 0.0), (1.5, 0.5), (1.15, 0.7), (1.0, 4.4), (1.3, 4.6), (1.3, 5.4), (0.9, 5.7), (0, 5.7)], 40)
    a, b, e = (c + V(*q) for q in CRANE[1:])
    for q, p, s, w0, w1 in (("boom", a, b, 0.62, 0.42), ("jib", b, e, 0.42, 0.20)):
        for x in (-1, 1):
            side = unit(np.cross(s - p, (0, 0, 1.0))) * x
            tube(m, q, "shell", [p + side * w0, s + side * w1], 0.16, 4, twist=math.pi / 4, tone=0.4)
            tube(m, q, "shell", [p + side * w0 * 0.6 + V(0, 0, w0 * 1.5), s + side * w1 * 0.6 + V(0, 0, w1 * 1.5)], 0.11, 4, twist=math.pi / 4, tone=0.4)
            for k in range(8):
                g = lambda t: p + (s - p) * t + side * (w0 + (w1 - w0) * t)
                u = lambda t: p + (s - p) * t + side * 0.6 * (w0 + (w1 - w0) * t) + V(0, 0, 1.5 * (w0 + (w1 - w0) * t))
                tube(m, q, "steel", [g(k / 8), u((k + 0.5) / 8), g((k + 1) / 8)], 0.05, 6)
    joint(m, "jib", b, unit(np.cross(b - a, (0, 0, 1.0))), 0.62, 0.8)
    ram(m, "lift", c + V(-0.6, -1.2, 3.0), a + (b - a) * 0.55 - V(0, 0, 0.3), 0.26)
    tube(m, "cable", "steel", [e, e - V(0, 0, 5.2)], 0.05, 8)
    tube(m, "hook", "steel", bend([e - V(0, 0, 5.2), e - V(-0.35, 0, 5.8), e - V(0, 0, 6.4), e - V(0.4, 0, 5.9)], 20), np.linspace(0.16, 0.06, 20), 10)


CRANE = ((-8.6, 13.6, DECK), (0, 0, 5.2), (-3.0, -7.0, 10.6), (-6.6, -13.0, 10.2))            # its foot; from there: where the boom turns, where the jib does, its end
FIN_X, FIN_Y = 7.5, 9.2


def _fin(h, v):
    """The tower: a slab of steel with a sharp edge ahead and behind, its top cut aslant like a chisel. h: 0 the deck, 1 the cut."""
    h, v = np.broadcast_arrays(np.asarray(h, float), np.asarray(v, float))
    q = np.mod(v + 2, 4.0) - 2                                                         # 0 the front edge, +-1 the sides, +-2 the back edge
    a, side = np.abs(q), np.where(q < 0, -1.0, 1.0)
    along = np.interp(a, (0, 0.5, 1.5, 2.0), (-1.0, -0.50, 0.55, 1.0))
    full = np.interp(a, (0, 0.06, 0.5, 0.62, 1.38, 1.5, 1.94, 2.0), (0.0, 0.13, 0.93, 1.0, 1.0, 0.93, 0.13, 0.0))
    foot = np.clip(1 - h / 0.16, 0, 1) ** 2
    chord = 6.2 - 1.5 * h + 1.2 * foot
    wide = 2.15 - 0.55 * h + 0.75 * foot
    z = DECK + h * (13.6 - 3.0 * along)
    return np.stack([FIN_X + side * wide * full, FIN_Y - 1.9 * h + chord * along, z], -1)


FIN = Skin(_fin, lambda h: np.stack(np.broadcast_arrays(FIN_X, FIN_Y - 1.9 * np.asarray(h, float), DECK + 13.6 * np.asarray(h, float)), -1))


def bridge(m):
    """The tower at the back left: a slab like the sail of a submarine; slits to look through, a balcony on each side."""
    f = (0.005, 0.10, 0.205, 0.31, 0.415, 0.52, 0.60)
    for s in (1, -1):
        w = lambda *a: [s * k for k in a]
        under(m, FIN, 0.0, 1.0, 0.0, 2.0 * s, 0.14, 30, 60)
        coat(m, FIN, f, w(0.07, 0.29, 0.5, 0.75, 1.0, 1.25, 1.5, 1.72, 1.93), slant=0.08 * s, tile=0.10, thick=0.12, kinds=(0.42, 0.24, 0.16, 0.04, 0.14), step=0.6)
        # the bridge: two rows of slits that go round the front edge, a heavy brow over each
        for a, b, back in ((0.625, 0.715, 1.42), (0.80, 0.875, 0.92)):
            P, N, U = cell(FIN, a, b, 0.02 * s, back * s, gap=0.0, step=0.4, lift=-0.10)
            plate(m, "body", "glass", P, N, 0.03, 0.006, uv=U)
            if back > 1:                                                                # one thread of light, under the lower brow
                P, N, U = cell(FIN, b - 0.010, b - 0.003, 0.05 * s, back * 0.90 * s, gap=0.0, step=0.4, lift=-0.04)
                plate(m, "body", "gaze", P, N, 0.03, 0.006, uv=U)
            for v in np.arange(0.14, back, 0.115):
                P, N, U = cell(FIN, a, b, v * s, (v + 0.018) * s, gap=0.0, step=0.4, lift=0.02)
                plate(m, "body", "shell", P, N, 0.2, 0.012, uv=U, tone=0.3)
            P, N, U = cell(FIN, b, b + 0.055, 0.0, (back + 0.06) * s, gap=0.0, step=0.4, lift=0.10)
            k = np.linspace(0.62, 0.0, P.shape[0])[:, None, None] * np.linspace(1.0, 0.45, P.shape[1])[None, :, None]
            plate(m, "body", "shell", P + N * k, N, 0.5, 0.04, uv=U, tone=0.3)
            P, N, U = cell(FIN, a - 0.022, a, 0.02 * s, (back + 0.04) * s, gap=0.0, step=0.4, lift=0.12)
            plate(m, "body", "steel", P, N, 0.4, 0.03, uv=U, tone=0.4)
        coat(m, FIN, (0.605, 0.715, 0.775), w(1.48, 1.72, 1.93), shift=False, kinds=(0.6, 0.4, 0, 0, 0), tile=0.05, thick=0.12, step=0.6)
        coat(m, FIN, (0.77, 0.875, 0.995), w(0.98, 1.22, 1.5, 1.72, 1.93), kinds=(0.5, 0.3, 0.1, 0, 0.1), tile=0.06, thick=0.12, step=0.6)
        coat(m, FIN, (0.935, 0.995), w(0.07, 0.35, 0.65, 0.98), shift=False, kinds=(1, 0, 0, 0, 0), tile=0.0, thick=0.12, step=0.6)
        # the balcony
        q = np.linspace(0.62, 1.46, 16)
        P, N, _, _ = FIN.frame(np.full(16, 0.56), q * s)
        z = P[:, 2].mean()
        P[:, 2] = z
        out = P + V(s, 0, 0) * (2.3 * np.sin(np.linspace(0.10, 0.96, 16) * math.pi) ** 0.35)[:, None]
        G = np.stack([P - V(s, 0, 0) * 0.3, out], 1)
        plate(m, "body", "shell", G, np.broadcast_to((0.0, 0, 1), G.shape), 0.22, 0.04, back=True, tone=0.35)
        railing(m, np.concatenate([P[:1], out, P[-1:]]) + V(0, 0, 0.02), every=1.2)
        for i in (3, 8, 12):
            tube(m, "body", "steel", [out[i] - V(s * 0.3, 0, 0.2), P[i] - V(0, 0, 2.0)], 0.09, 8)
        panes(m, FIN, 0.26, (0.85 * s, 0.95 * s), lift=0.12, lit=0.6)
        panes(m, FIN, 0.47, (0.80 * s, 0.90 * s, 1.10 * s), lift=0.12, lit=0.6)
        ladder(m, FIN.at(np.array(0.02), np.array(1.62 * s)) + V(0.3 * s, 0, 0), FIN.at(np.array(0.56), np.array(1.42 * s)) + V(0.35 * s, 0, 0), (0, 1, 0))
    for a in (0.0, 2.0):                                                                # its two edges
        P, N, _, _ = FIN.frame(np.linspace(0.0, 1.0, 40), np.full(40, a + 1e-4))
        tube(m, "body", "steel", P, 0.17, 10, tone=0.4)
    v = np.linspace(0.0, 2.0, 21)                                                        # the cut
    L, R = FIN.at(np.full(21, 0.99), v), FIN.at(np.full(21, 0.99), -v)
    G = np.stack([L * (1 - k) + R * k for k in np.linspace(0, 1, 7)], 1)
    n = unit(np.cross(np.gradient(G[2:-2], axis=0), np.gradient(G[2:-2], axis=1)))
    plate(m, "body", "shell", G[1:-1], np.broadcast_to(unit(n.mean((0, 1)) * np.sign(n.mean((0, 1))[2])), G[1:-1].shape), 0.2, 0.05, tone=0.35)
    top = lambda y: V(FIN_X, y, float(np.interp(y, L[:, 1], L[:, 2])))
    for y, high, r in ((8.6, 11.0, 0.20), (9.7, 7.6, 0.13), (10.7, 5.6, 0.11)):          # masts, a periscope, the radar
        p = top(y)
        turned(m, "body", "mech", p, (0, 0, 1), [(r * 3.2, -0.3), (r * 3.2, 0.5), (r * 2.0, 0.8), (r * 2.0, high * 0.34), (r, high * 0.35)], 24)
        tube(m, "body", "steel", [p + V(0, 0, high * 0.34), p + V(0, 0, high * 0.7), p + V(0, 0, high)], np.array([r, r * 0.6, 0.03]), 10)
        for z in np.arange(high * 0.45, high - 0.6, 1.3):
            tube(m, "body", "steel", [p + V(-0.55, 0, z), p + V(0.55, 0, z)], 0.03, 6)
    p = top(6.4)
    turned(m, "body", "mech", p, (0, 0, 1), [(0.6, -0.6), (0.5, 0.3), (0.22, 0.5), (0.22, 3.1), (0, 3.1)], 28)
    u, v = np.meshgrid(np.linspace(-1, 1, 17), np.linspace(-1, 1, 7), indexing="ij")
    P = p + V(0, 0, 3.4) + np.stack([1.7 * u, -0.3 + 0.4 * u ** 2, 0.30 * v], -1)
    plate(m, "radar", "mech", P, unit(np.stack([-0.4 * u, -np.ones_like(u), 0 * u], -1)), 0.08, 0.02, back=True)
    for t in np.linspace(-0.9, 0.9, 9):
        tube(m, "radar", "steel", [p + V(1.7 * t, -0.35 + 0.4 * t * t, 3.1), p + V(1.7 * t, -0.35 + 0.4 * t * t, 3.7)], 0.025, 6)


def rear(m, h, fire):
    """The heel: three engines, a box that hangs from its winch."""
    nozzle(m, (0, 21.2, 33.2), (0, 1, 0), 2.3, fire, "pushers")
    nozzle(h, (6.4, 21.0, 33.2), (0, 1, 0), 2.0, fire, "pushers")
    nozzle(h, (8.4, 16.6, 7.0), (0, 1, 0), 1.0, fire, "pushers")
    for x in (-1.1, 1.1):
        for y in (14.6, 17.4):
            tube(m, "body", "steel", [(x * 0.5, 16.0, 30.6), (x, y, 25.6)], 0.045, 8)
    turned(m, "body", "mech", (-1.0, 16.0, 30.4), (1, 0, 0), [(0, 0), (0.8, 0), (0.8, 0.3), (0.5, 0.4), (0.5, 1.6), (0.8, 1.7), (0.8, 2.0), (0, 2.0)], 32)
    crate(m, (0, 16.0, 23.6), 4.4, 2.4, 2.0, "bone")


# where they stand, which way they look, how large; the two at the foot have their mirrors on the right
TURRETS = dict(foot_F=((12.4, -11.9, 9.0), 28, 1.0), foot_M=((12.6, 1.4, 9.1), 88, 0.85), deck_R=((-7.4, -12.0, DECK + 0.1), 8, 0.8), deck_L=((8.4, -11.6, DECK + 0.1), -6, 0.8))


def drawn(pose):
    """What stands in the middle, and its left half."""
    m, h = Stock(), Stock()
    waist(h), head(h), horn(h), tip(m), underneath(h, pose["fire"]), foot(h, pose["legs"]), portal(h), doors(h, pose["door"]), hold(m, h), ramp(m, h, pose["ramp"]), deck(m), bridge(m), rear(m, h, pose["fire"])
    for name, (at, yaw, size) in TURRETS.items():
        (m if name[:4] == "deck" else h).take(turret(at, yaw, size, name=name))
    return m, h


def build(pose=STAND, right=None):
    m, h = drawn(pose)
    st = Stock()
    st.take(m), st.take(h), st.take(h, mirror=True)
    return st
