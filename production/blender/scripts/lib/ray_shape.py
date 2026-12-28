"""The scout: a ray of steel that skims the sand. Its wings are bands of armour that slide over one another and ripple, a fan sunk in each;
two horns with a gun under them, a mouth that breathes in, one slit for eyes, gills that glow, a long tail with a sting.

    build(pose) -> Stock          metres, the nose towards -y, its left +x, z up; about 9.6 m wide, 6.5 m long without its tail"""
from __future__ import annotations

import math

import numpy as np

import swift_mesh as Q
from swift_mesh import Skin, Stock, bend, bolts, cell, curve, egg, hose, plate, ram, row, scales, spread, tube, turned, unit
from swift_shape import mark, plates, sleeve

CG = 2.6
FLIGHT = dict(lift=1.0, wave=0.10, phase=0.6, tail=(0.0, 0.10, 0.0), fan=0.0)
REST = dict(lift=0.35, wave=0.03, phase=0.6, tail=(0.0, 0.02, 0.0), fan=0.0)
BANK = dict(lift=1.35, wave=0.16, phase=2.2, tail=(0.5, 0.25, -0.3), fan=0.0)


def Y(s):
    return np.asarray(s, float) - CG


def hull(wide, top, chine, low, crease, flat, place):
    """A body from its lines: half width, height of the back, of the sides, of the belly, how sharp the side is (90: a curve), how flat the back.
    v: 0 the spine, 1 the side, 2 the keel; below 0 the other side."""
    def at(u, v):
        s, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        side = np.where(v < 0, -1.0, 1.0)
        v = np.abs(v)
        side, v = np.where(v > 2, -side, side), np.where(v > 2, 4 - v, v)
        w, t, c, l, a, f = wide(s), top(s), chine(s), low(s), np.radians(crease(s)), flat(s)
        k = np.where(v <= 1, v, 2 - v)
        h = np.where(v <= 1, t - c, l - c)
        m = 1 - k
        x = 3 * m * m * k * w * f + 3 * m * k * k * (w - 0.42 * w * np.cos(a)) + k ** 3 * w
        z = m ** 3 * h + 3 * m * m * k * h + 3 * m * k * k * 0.55 * h * np.sin(a)
        return np.stack([side * x, place(s), c + z], -1)
    return Skin(at, lambda u: np.stack(np.broadcast_arrays(0.0, place(u), chine(u) + 0.3 * top(u) + 0.3 * low(u)), -1))


def turned_round(skin, middle):
    """The same surface, its two ways exchanged: the first goes round, the second goes along."""
    return Skin(lambda a, b: skin.at(b, a), lambda a: np.broadcast_to(np.asarray(middle, float), (*np.shape(a), 3)))


# ------------------------------------------------------------------ the body ---
WIDE = curve({0.0: 0.80, 0.5: 0.93, 1.2: 1.08, 2.0: 1.20, 2.8: 1.18, 3.6: 1.02, 4.4: 0.80, 5.2: 0.56, 6.0: 0.30})
TOP = curve({0.0: 0.13, 0.4: 0.25, 0.9: 0.44, 1.4: 0.63, 2.0: 0.75, 2.8: 0.72, 3.6: 0.60, 4.4: 0.45, 5.2: 0.31, 6.0: 0.19})
CHINE = curve({0.0: -0.175, 0.4: -0.14, 1.0: -0.07, 1.7: 0.0, 2.2: 0.02, 6.0: 0.02})           # the corners of the mouth fall
LOW = curve({0.0: -0.25, 0.4: -0.33, 0.9: -0.39, 1.6: -0.44, 2.6: -0.42, 3.6: -0.36, 4.6: -0.27, 6.0: -0.13})
CREASE = curve({0.0: 52, 1.0: 34, 2.0: 24, 3.4: 26, 4.6: 40, 6.0: 60})
FLAT = curve({0.0: 0.62, 1.0: 0.46, 2.0: 0.36, 3.4: 0.36, 6.0: 0.5})
BODY = hull(WIDE, TOP, CHINE, LOW, CREASE, FLAT, Y)
OVER = turned_round(BODY, (0, Y(1.7), 0.0))

# the slit it looks through, from one cheek to the other: where it starts and where the brow hangs over it
SLIT = 0.74
_LOW = curve({0.0: 0.74, 0.2: 0.86, 0.5: 1.12, 0.74: 1.42, 1.0: 1.80})
_BROW = curve({0.0: 0.86, 0.06: 0.96, 0.2: 1.34, 0.4: 1.66, 0.6: 1.86, 0.74: 1.96, 0.86: 2.10, 1.0: 2.30})       # a beak in the middle: it frowns
_low = lambda v: _LOW(np.abs(v))
_brow = lambda v: _BROW(np.abs(v))


def body(st):
    for s0, s1, v0, v1 in ((0.04, 0.72, -2, 2), (2.0, 5.9, -2, 2), (0.72, 2.0, 0.80, 3.20)):
        u, v = np.meshgrid(np.linspace(s0, s1, int((s1 - s0) * 16) + 3), np.linspace(v0, v1, int((v1 - v0) * 26)), indexing="ij")
        P, N, _, _ = BODY.frame(u, v)
        st.add("body", "dark", P - N * 0.030, Q.grid(*u.shape))
    a, t = np.meshgrid(np.linspace(-0.82, 0.82, 60), np.linspace(0, 1, 10), indexing="ij")
    P, N, _, _ = BODY.frame(_brow(a) - 0.02 + t * (2.10 - _brow(a)), a)
    st.add("body", "dark", P - N * 0.030, Q.grid(*a.shape))


def _strip(st, a0, a1, b0, b1, stuff="shell", hatch=False, thick=0.03, lift=0.0, gap=0.006, step=0.10, bolt=True, tone=None):
    P, N, U = cell(OVER, a0, a1, b0, b1, gap=gap, step=step, lift=lift)
    plate(st, "body", stuff, P, N, thick, 0.0045, uv=U, tone=tone)
    if hatch:
        f0, f1 = (b0 if callable(b0) else lambda v: b0 + 0 * v), (b1 if callable(b1) else lambda v: b1 + 0 * v)
        g = lambda k: (lambda v: f0(v) * (1 - k) + f1(v) * k)
        P, N, U = cell(OVER, a0 + (a1 - a0) * 0.18, a1 - (a1 - a0) * 0.18, g(0.22), g(0.80), gap=0.0, step=step, lift=lift + 0.007)
        plate(st, "body", stuff, P, N, 0.012, 0.004, uv=U)
        bolts(st, "body", *row(P, N, 0.18, 0.024), r=0.007, stuff="mech")
    elif bolt:
        bolts(st, "body", *row(P, N, 0.16, 0.026), r=0.0055, stuff="mech")


def head(st):
    """The left half of what is ahead of the shoulders."""
    # the deck ahead of the slit
    edge = lambda v: _low(v) - 0.055
    mid = lambda v: 0.38 + 0.36 * np.abs(v) ** 1.3
    for a0, a1, h in ((0.004, 0.26, False), (0.26, 0.52, True), (0.52, 0.80, False)):
        _strip(st, a0, a1, 0.05, mid, hatch=h)
    for a0, a1, h in ((0.004, 0.16, False), (0.16, 0.44, True), (0.44, 0.66, False), (0.66, 0.80, False)):
        _strip(st, a0, a1, mid, edge, hatch=h)
    # the glass, its frame, three uprights a side
    P, N, U = cell(OVER, 0.0, SLIT + 0.03, lambda v: _low(v) - 0.03, lambda v: np.maximum(_brow(v) + 0.05, _low(v) + 0.05), gap=0.0, step=0.05, lift=-0.012)
    plate(st, "body", "glass", P, N, 0.010, 0.002, uv=U)
    P, N, U = cell(OVER, 0.0, SLIT + 0.05, lambda v: _low(v) - 0.055, _low, gap=0.0, step=0.05, lift=0.010)
    plate(st, "body", "steel", P, N, 0.035, 0.006, uv=U)
    for a in (0.27, 0.50):
        P, N, U = cell(OVER, a, a + 0.022, _low, _brow, gap=0.0, step=0.05, lift=0.006)
        plate(st, "body", "mech", P, N, 0.03, 0.005, uv=U)
    # the brow: one thick blade that hangs over the slit, and the thread of fire under it
    a, t = np.meshgrid(spread(34, 0.02), spread(7), indexing="ij")
    v = a * 0.86
    s = _brow(v) - 0.15 * (1 - 0.4 * a) + t * 0.38
    P, N, _, _ = BODY.frame(s, v)
    hang = (1 - t) ** 1.5
    P = P + N * (0.020 + 0.060 * (1 - a ** 3) * (1 - 0.55 * t))[..., None] + np.stack([0.04 * a * hang, -0.05 * hang, -0.030 * hang], -1)
    nn = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    nn *= np.sign((nn * N).sum(-1, keepdims=True))
    plate(st, "body", "shell", P, nn, 0.045, 0.008, uv=np.stack([a * 1.4, t * 0.4, np.maximum((1 - t) ** 8, 0)], -1), tone=0.25)
    P, N, U = cell(OVER, 0.05, SLIT - 0.04, lambda v: _brow(v) - 0.050, lambda v: _brow(v) - 0.022, gap=0.0, step=0.05, lift=0.004)
    plate(st, "body", "gaze", P, N, 0.006, 0.002, uv=U)
    # cheek: from the slit to the side
    _strip(st, 0.80, 0.995, 0.05, 0.74)
    _strip(st, 0.80, 0.995, 0.74, 1.50, hatch=True)
    _strip(st, 0.80, 0.995, 1.50, 2.30)
    # the shoulders behind the brow
    back = lambda v: _brow(v) + 0.23
    for a0, a1, b1, h in ((0.004, 0.24, 2.04, True), (0.24, 0.50, 2.18, False), (0.50, 0.80, 2.32, True)):
        _strip(st, a0, a1, back, (lambda v: 0.5 * (back(v) + 2.0)) if a0 < 0.24 else b1, hatch=h and a0 > 0.3)
    _strip(st, 0.004, 0.24, lambda v: 0.5 * (back(v) + 2.0) , 2.04, hatch=True)
    # jaw and throat
    plates(st, "body", "shell", BODY, (0.05, 0.62, 1.34, 2.10), 1.005, 1.36, rake=0.12)
    plates(st, "body", "shell", BODY, (0.05, 0.86, 1.60, 2.10), 1.36, 1.70, rake=-0.12)
    plates(st, "body", "bone", BODY, (0.05, 0.70, 1.42, 2.10), 1.70, 1.985, rake=0.08)


def mouth(st):
    """The whole mouth: a lip that hangs, a throat with blades of baleen, two fans that glow behind."""
    v = np.linspace(-2, 2, 121)[:-1]
    lip = BODY.at(np.zeros_like(v) + 0.03, v)
    c = np.array([0.0, Y(0.03), -0.05])
    lead = np.where(np.abs(v) < 1, 0.16 * (1 - np.abs(v) ** 2), 0.0)
    lip = lip + np.stack([0 * v, -lead, -0.02 * lead / 0.16], -1)
    out = unit((lip - c) * (0.35, 0, 1.0))
    a = np.arange(14) * math.tau / 14
    V = lip[:, None] - out[:, None] * 0.030 + 0.036 * (1.7 * np.cos(a)[None, :, None] * np.array([0, -1.0, 0]) + np.sin(a)[None, :, None] * out[:, None])
    V = np.concatenate([V, V[:1]])
    st.add("body", "steel", V, Q.grid(len(V), 14, True), np.stack(np.broadcast_arrays(np.arange(len(V))[:, None] * 0.03, a[None], 0.0), -1), 0.5)
    t, q = np.meshgrid(np.linspace(0, 1, 18), v, indexing="ij")
    deep, mid = 0.03 + 1.0 * t, 0.5 * (TOP(0.03 + 1.0 * t) * 0.5 + LOW(0.03 + 1.0 * t) * 0.5 + CHINE(0.03 + 1.0 * t))
    axis_ = np.stack([0 * t, Y(deep), mid], -1)
    ring = axis_ + (BODY.at(deep, q) - axis_) * (0.93 - 0.12 * np.sqrt(t))[..., None]                 # it follows the body, a hand's breadth inside
    ring[0] = c + (lip - c) * 0.94
    st.add("body", "liner", ring, Q.grid(*t.shape, True), np.stack([t, q, 0 * q], -1))
    # upright blades, thicker in the middle, set back at the sides
    room = []
    for side, v_ in ((-1, np.linspace(1, 0, 60)), (1, np.linspace(1, 2, 60))):
        X = np.stack([BODY.at(np.full(60, q), v_) for q in (0.05, 0.20, 0.40, 0.58)])
        z_ = np.stack([np.interp(np.linspace(0, 0.8, 41), l[::-1, 0], l[::-1, 2]) for l in X])
        z_ = z_.min(0) - 0.045 if side < 0 else z_.max(0) + 0.035
        room.append(lambda x, z_=z_: np.interp(x, np.linspace(0, 0.8, 41), z_))
    for x in np.linspace(-0.66, 0.66, 17):
        z1, z0 = (float(f(abs(x))) for f in room)                                          # never through the lip
        y = float(Y(0.10)) + 0.20 * (x / 0.7) ** 2
        w, h = np.meshgrid(spread(5, 0.05), np.linspace(0, 1, 9), indexing="ij")
        P = np.stack([x + 0.05 * w * np.sign(x) * abs(x), y + 0.30 * w - 0.05 * np.sin(math.pi * h), z0 + (z1 - z0) * h], -1)
        nn = np.broadcast_to((1.0, 0, 0), P.shape)
        plate(st, "body", "mech", P, nn, 0.012, 0.004, back=True, tone=0.5)
    for s in (1, -1):
        f = np.array([0.34 * s, float(Y(0.80)), -0.03])
        turned(st, "body", "coal", f + (0, 0.10, 0), (0, -1, 0), [(0.21, 0.0), (0.01, 0.01)], 32)
        turned(st, "inlet", "steel", f, (0, -1, 0), [(0.07, -0.02), (0.065, 0.05), (0.03, 0.12), (0.003, 0.14)], 32)
        for i in range(15):
            fan_blade(st, "inlet", f, np.array([1.0, 0, 0]), np.array([0, 0, 1.0]), np.array([0, -1.0, 0]), math.tau * i / 15 * s, 0.06, 0.21, 0.028, s)


def fan_blade(st, part, at, x, y, ax, a, r0, r1, wide, way=1, pitch=(30, 62), sweep=0.5, thick=0.005):
    """One blade of a fan that turns round ax."""
    r = np.linspace(r0, r1, 10)[:, None]
    k = (r - r0) / (r1 - r0)
    c = np.linspace(-1, 1, 7)[None]
    th = a + way * sweep * k ** 1.4
    twist = np.radians(pitch[0] + (pitch[1] - pitch[0]) * k)
    w = wide * (1 + 0.8 * k)
    off, dep = way * c * w * np.sin(twist), c * w * np.cos(twist)
    P = at + ((r * np.cos(th) - off * np.sin(th))[..., None] * x + (r * np.sin(th) + off * np.cos(th))[..., None] * y + dep[..., None] * ax)
    n = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    plate(st, part, "blade", P, n, thick, thick * 0.3, back=True, tone=0.6)


# -------------------------------------------------------------- the horns ---
def horn(st):
    X = bend([(0.92, -1.35, 0.02), (1.06, -2.35, 0.00), (1.04, -3.25, -0.06), (0.84, -4.05, -0.20)], 60)
    q = np.linspace(0, 1, 60)
    path = lambda u: np.stack([np.interp(u, q, X[:, k]) for k in range(3)], -1)
    ra = curve({0.0: 0.13, 0.3: 0.135, 0.7: 0.085, 0.93: 0.035, 1.0: 0.012})
    rb = curve({0.0: 0.17, 0.3: 0.215, 0.7: 0.150, 0.93: 0.065, 1.0: 0.02})
    skin = egg(path, ra, rb, 1.9)
    u, v = np.meshgrid(np.linspace(0.0, 0.99, 50), np.linspace(0, 2, 37)[:-1], indexing="ij")
    P, N, _, _ = skin.frame(u, v)
    st.add("body", "dark", P - N * 0.012, Q.grid(*u.shape, True))
    f = [0.02, 0.15, 0.28, 0.41, 0.53, 0.64, 0.74, 0.83]
    for i, (a, b) in enumerate(zip(f, f[1:])):                                         # rings that slide over one another, open in front of the next
        for v0, v1 in ((0.10, 0.62), (0.62, 1.00), (1.00, 1.38), (1.38, 1.90)):
            P, N, U = cell(skin, a - 0.012, b, v0, v1, gap=0.003, rake0=0.03, rake1=0.03, step=0.05)
            k = np.linspace(0.020, -0.003, P.shape[0])[:, None, None]
            plate(st, "body", "shell", P + N * k, N, 0.014, 0.004, uv=U)
    P, N, U = cell(skin, 0.03, 0.84, -0.10, 0.10, gap=0.0, step=0.05, lift=0.016)          # the edge on top
    plate(st, "body", "steel", P, N, 0.02, 0.005, uv=U)
    u, v = np.meshgrid(np.linspace(0.82, 1.0, 16), np.linspace(0, 2, 37)[:-1], indexing="ij")
    P = skin.at(u, v)
    st.add("body", "mech", np.concatenate([P, P[-1:] * 0 + P[-1].mean(0)]), Q.grid(17, 36, True), tone=0.6)
    # a gun hangs under it, on two brackets
    a, d = np.array([1.04, -1.55, -0.30]), unit(np.array([-0.035, -1.0, -0.01]))
    turned(st, "body", "mech", a, d, [(0.0, 0.0), (0.075, 0.0), (0.095, 0.05), (0.095, 0.62), (0.080, 0.66), (0.080, 0.80), (0.060, 0.84), (0.052, 0.90), (0.0, 0.90)], 40)
    turned(st, "body", "shell", a + d * 0.12, d, [(0.094, 0.0), (0.108, 0.01), (0.108, 0.22), (0.094, 0.23)], 40)
    turned(st, "body", "shell", a + d * 0.37, d, [(0.094, 0.0), (0.108, 0.01), (0.108, 0.20), (0.094, 0.21)], 40)
    turned(st, "body", "steel", a + d * 0.88, d, [(0.0, 0.0), (0.036, 0.0), (0.034, 0.98), (0.0, 0.98)], 24)
    for i in range(8):
        turned(st, "body", "mech", a + d * (0.94 + 0.055 * i), d, [(0.034, 0.0), (0.052, 0.006), (0.052, 0.024), (0.034, 0.030)], 32)
    turned(st, "body", "steel", a + d * 1.72, d, [(0.034, 0.0), (0.050, 0.02), (0.052, 0.18), (0.044, 0.23), (0.026, 0.235), (0.022, 0.12)], 32)
    turned(st, "body", "ember", a + d * 1.80, d, [(0.024, 0.0), (0.001, 0.002)], 20)
    for y in (0.24, 0.52):
        p = a + d * y
        tube(st, "body", "mech", np.array([p + (0, 0, 0.06), p + (0.0, 0, 0.17)]), 0.040, 14, flat=2.0, up=(0, 1, 0))
    hose(st, "body", [a + d * 0.10 + (0.06, 0, -0.03), a + (0.13, 0.10, 0.02), (1.12, -1.20, -0.10)], 0.018, ribs=0.024)


# -------------------------------------------------------------- the wings ---
X0, XT = 1.00, 4.70
LEAD = curve({0.8: -1.72, 1.2: -1.66, 1.8: -1.40, 2.5: -0.98, 3.2: -0.38, 3.9: 0.46, 4.4: 1.26, 4.7: 1.92})
TRAIL = curve({0.8: 2.55, 1.2: 2.22, 1.8: 1.86, 2.5: 1.68, 3.2: 1.72, 3.9: 1.96, 4.4: 2.26, 4.7: 2.50})
THICK = curve({0.8: 0.40, 1.2: 0.31, 1.8: 0.225, 2.5: 0.160, 3.2: 0.115, 3.9: 0.080, 4.4: 0.055, 4.7: 0.035})
RISE = curve({0.8: 0.0, 1.2: 0.02, 1.8: 0.08, 2.5: 0.22, 3.2: 0.42, 3.9: 0.70, 4.4: 0.96, 4.7: 1.16})
HUB = np.array([2.02, 0.22])
DUCT = 0.60


def _foil(t):
    return 2.9 * (0.2969 * np.sqrt(t + 1e-6) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1015 * t ** 4) * 1.72


def blanket(pose):
    """The skin of the left wing: u metres from the middle, v from -1 (rear edge, above) over 0 (leading edge) to 1 (rear edge, below)."""
    def bent(x, y):
        k = np.clip((x - X0) / (XT - X0), 0, 1)
        return pose["lift"] * RISE(x) + pose["wave"] * np.sin(pose["phase"] + 1.55 * x - 0.55 * y) * k ** 1.3 * 2.2

    def at(u, v):
        x, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        t = np.abs(v) ** 1.7
        y = LEAD(x) + t * (TRAIL(x) - LEAD(x))
        return np.stack([x, y, bent(x, y) + 0.05 * t * (1 - t) - np.sign(v) * _foil(t) * THICK(x) * np.where(v > 0, 0.70, 1.0)], -1)

    def inside(u):
        x = np.asarray(u, float)
        y = LEAD(x) + 0.35 * (TRAIL(x) - LEAD(x))
        return np.stack([x, y, bent(x, y) + 0.01], -1)
    return Skin(at, inside)


def _v(x, y, side=-1):
    """Where on the skin the point (x, y) is, above (-1) or below (1)."""
    t = np.clip((y - LEAD(x)) / (TRAIL(x) - LEAD(x)), 0, 1)
    return side * t ** (1 / 1.7)


STATIONS = np.r_[1.00, 1.32, 1.64, 1.94, 2.24, 2.53, 2.81, 3.07, 3.32, 3.55, 3.77, 3.98, 4.17, 4.35, 4.52, 4.68]


def wing(pose):
    st = Stock()
    st.rng = np.random.default_rng(31)
    skin = blanket(pose)
    ring = DUCT + 0.075
    hole = lambda x, k: HUB[1] + k * np.sqrt(np.clip(ring ** 2 - (x - HUB[0]) ** 2, 0, None))
    for side, edges in ((-1, (0.13, 0.36, 0.43, 0.72, 0.985)), (1, (0.13, 0.50, 0.985))):
        u, v = np.meshgrid(np.linspace(0.92, 4.69, 70), np.linspace(0.0, 0.985, 34) ** 1.0 * side, indexing="ij")
        P, N, _, _ = skin.frame(u, v)
        F = Q.grid(*u.shape)
        x, y = P.reshape(-1, 3)[F].mean(1)[:, :2].T
        st.add("wing", "dark", P - N * 0.022, F[np.hypot(x - HUB[0], y - HUB[1]) > DUCT + 0.03])
        for i, (a, b) in enumerate(zip(STATIONS, STATIONS[1:])):
            shift = (0.035 if i % 2 else -0.035)
            t = [edges[0], *[e + (shift if side > 0 or j != 1 else 0) for j, e in enumerate(edges[1:-1]) if True], edges[-1]]
            if side < 0:
                t[1], t[2] = edges[1], edges[2]
            v_of = [side * np.asarray(q) ** (1 / 1.7) for q in t]
            crosses = b > HUB[0] - ring and a < HUB[0] + ring
            for j, (q0, q1) in enumerate(zip(v_of, v_of[1:])):
                channel = side < 0 and j == 1
                if channel and not crosses and a < 4.2:
                    continue                                                           # the sinew runs there, bare
                pieces = [(lambda x, q=q0: np.full(np.shape(x), q), lambda x, q=q1: np.full(np.shape(x), q))]
                if crosses:                                                             # what lies ahead of the duct and what lies behind it
                    fore, aft = (lambda x: _v(x, hole(x, -1), side)), (lambda x: _v(x, hole(x, 1), side))
                    lo, hi = (np.minimum, np.maximum) if side > 0 else (np.maximum, np.minimum)          # towards the leading edge / the rear
                    pieces = [(lambda x, q=q0: np.full(np.shape(x), q), lambda x, q=q1: lo(q, fore(x))), (lambda x, q=q0: hi(q, aft(x)), lambda x, q=q1: np.full(np.shape(x), q))]
                for f0, f1 in pieces:
                    probe = np.linspace(a, b + 0.035, 41)                                  # only where there is room for it beside the duct
                    fits = np.abs(f1(probe)) - np.abs(f0(probe)) > 0.035
                    if fits.sum() < 9:
                        continue
                    runs = np.split(np.nonzero(fits)[0], np.nonzero(np.diff(np.nonzero(fits)[0]) > 1)[0] + 1)
                    run = max(runs, key=len)
                    P, N, U = cell(skin, probe[run[0]], probe[run[-1]], f0, f1, gap=0.005, step=0.075)
                    k = np.linspace(-0.004, 0.024, P.shape[0])[:, None, None]
                    plate(st, "wing", "shell", P + N * k, N, 0.018, 0.004, uv=U)
                    if P.shape[0] > 2:
                        bolts(st, "wing", *row(P + N * k, N, 0.15, 0.022), r=0.005, stuff="mech")
    # the leading edge: a blade of bare metal, in lengths, a pin between two
    for i, (a, b) in enumerate(zip(STATIONS, STATIONS[1:])):
        e = 0.13 ** (1 / 1.7)
        P, N, U = cell(skin, a, b, -e, e, gap=0.004, step=0.05, lift=0.004)
        plate(st, "wing", "steel", P, N, 0.02, 0.005, uv=U, tone=0.35 + 0.3 * (i % 2))
        P, N, _, _ = skin.frame(np.full(3, b), np.array([-0.19, 0.0, 0.19]))
        bolts(st, "wing", P + N * 0.006, N, r=0.013, stuff="steel", sides=6)
    # the sinews: two bright rods in their channel, a ram over every other joint
    q = (0.395) ** (1 / 1.7)
    xs = np.linspace(HUB[0] + ring + 0.02, 4.20, 60)
    P, N, _, dv = skin.frame(xs, np.full(60, -q))
    aft = unit(-dv)
    for k in (-0.020, 0.020):
        tube(st, "wing", "chrome", P + N * -0.006 + aft * k, 0.0085, 10)
    for x in STATIONS[6:13]:
        p, n, _, _ = skin.frame(np.array([x - 0.085, x + 0.085]), np.full(2, -q))
        ram(st, "wing", p[0] + n[0] * 0.016, p[1] + n[1] * 0.016, 0.017)
    duct(st, skin, pose)
    # the rear edge: blades that trail, longer towards the tip
    xs = np.linspace(1.18, 4.56, 24)
    for i, x in enumerate(xs):
        p0, _, du, _ = skin.frame(np.array([x]), np.array([-0.97]))
        p1 = skin.at(np.array([x]), np.array([0.97]))
        k = i / (len(xs) - 1)
        p = (p0 + p1)[0] / 2 + (0, -0.16, 0.0)
        up = np.cross(unit(du[0]), (0.0, 1.0, 0.0))
        Q.feather(st, "wing", p + up * (0.004 * (i % 2)), (0.20 * k + 0.05, 1.0, -0.03 + 0.10 * k), up, 0.58 + 0.34 * k ** 1.5, 0.27 - 0.03 * k, curve=0.10 + 0.25 * k, roll=-0.10, blunt=0.30, thick=0.014, cuts=0, rachis=True, n=40)
    p, _, du, _ = skin.frame(np.array([4.60]), np.array([-0.55]))
    Q.feather(st, "wing", p[0] + (-0.02, 0.0, 0.0), (0.42, 1.0, 0.34), np.cross(unit(du[0]), (0.0, 1.0, 0.0)), 1.45, 0.40, curve=0.30, lift=0.06, thick=0.022, stuff="blade", blunt=0.0, n=56)
    return st


def duct(st, skin, pose):
    """The fan sunk in the wing: it holds the craft up when it hardly moves."""
    (pt, pb), (nt, nb), _, _ = skin.frame(np.array([HUB[0]] * 2), np.array([_v(HUB[0], HUB[1], -1), _v(HUB[0], HUB[1], 1)]))
    ax = unit(nt - nb)
    x = unit(np.cross((0.0, 1.0, 0.0), ax))
    y = np.cross(ax, x)
    c = (pt + pb) / 2
    h = float((pt - c) @ ax)
    r = DUCT
    for s in (1, -1):                                                                   # a collar on each face
        turned(st, "wing", "mech", c, ax * s, [(r - 0.005, h - 0.16), (r, h - 0.02), (r + 0.012, h + 0.030), (r + 0.060, h + 0.052), (r + 0.110, h + 0.034), (r + 0.150, h - 0.050)], 96)
        turned(st, "wing", "steel", c, ax * s, [(r + 0.004, h + 0.016), (r + 0.010, h + 0.042), (r + 0.034, h + 0.052), (r + 0.040, h + 0.040)], 96)
        a = np.arange(28) * math.tau / 28
        w = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
        bolts(st, "wing", c + ax * s * (h + 0.045) + w * (r + 0.082), np.broadcast_to(ax * s, w.shape), r=0.010, stuff="steel", sides=6)
    turned(st, "wing", "liner", c, ax, [(r, -h - 0.02), (r - 0.02, -h * 0.5), (r - 0.02, h * 0.5), (r, h + 0.02)], 80)
    turned(st, "wing", "ember", c, ax, [(r - 0.017, -0.006), (r - 0.024, 0.0), (r - 0.017, 0.006)], 80)
    hub = c + ax * (h * 0.15)
    turned(st, "fan", "mech", hub, ax, [(0.0, -0.06), (0.15, -0.05), (0.165, 0.0), (0.15, 0.05), (0.10, 0.10), (0.03, 0.125), (0.0, 0.127)], 48)
    turned(st, "fan", "steel", hub, ax, [(0.164, -0.012), (0.172, 0.0), (0.164, 0.012)], 48)
    for i in range(11):
        fan_blade(st, "fan", hub, x, y, ax, pose["fan"] + math.tau * i / 11, 0.15, r - 0.035, 0.075, pitch=(38, 68), sweep=0.42, thick=0.008)
    for i in range(6):                                                                  # what holds the hub: curved arms, above
        a = math.tau * i / 6 + 0.2
        q = np.linspace(0, 1, 16)
        th = a - 0.55 * q ** 1.3
        rr = 0.10 + (r - 0.09) * q
        P = c + ax * (h - 0.012 - 0.02 * q)[:, None] + (rr * np.cos(th))[:, None] * x + (rr * np.sin(th))[:, None] * y
        tube(st, "wing", "shell", P, 0.017 + 0.010 * q, 12, flat=2.1, up=ax)
    turned(st, "wing", "shell", c + ax * (h - 0.02), ax, [(0.0, -0.05), (0.125, -0.05), (0.135, 0.0), (0.12, 0.03), (0.07, 0.05), (0.0, 0.055)], 48)
    turned(st, "wing", "ember", c + ax * (h - 0.02), ax, [(0.052, 0.046), (0.058, 0.056), (0.064, 0.046)], 40)


# ---------------------------------------------------------- the back, the belly ---
def torso(st):
    """The left half behind the shoulders."""
    # scales along the spine, small then long
    s, i, rows = 1.98, 0, []
    while s < 5.5:
        t = (s - 2.0) / 3.5
        long, half = 0.30 + 0.24 * t, 0.095 + 0.015 * t
        w = float(np.linalg.norm(BODY.frame(np.array(s), np.array(0.2))[3]))
        dv = half * 1.72 / w
        vs = np.arange(0.0 if i % 2 == 0 else dv / 2, 0.40 + 0.25 * t, dv)
        rows.append((s, np.unique(np.r_[-vs, vs]), long, half))
        s += long * 0.46
        i += 1
    scales(st, "back", BODY, rows, "shell", lift=(0.010, 0.045), keel=0.010, point=0.8)
    # gills: five deep slots over the fire, each under a blade
    P, N, U = cell(BODY, 2.50, 3.90, 0.52, 0.78, gap=0.0, lift=-0.026)
    plate(st, "body", "ember", P, N, 0.004, 0.001, uv=U)
    n = 7
    for i in range(n):
        a = 2.34 + 1.62 * i / n
        P, N, U = cell(BODY, a, a + 1.62 / n * 0.99, 0.45, 0.85, gap=0.004, rake0=0.34, rake1=0.34, step=0.05)
        k = np.linspace(-0.012, 0.055, P.shape[0])[:, None, None]
        plate(st, "body", "shell", P + N * k, N, 0.014, 0.005, uv=U)
        bolts(st, "body", *[z[1:2, ::4].reshape(-1, 3) for z in (P + N * (k + 0.002), N)], r=0.006, stuff="mech")
    # the edge that covers the root of the wing
    plates(st, "body", "shell", BODY, (2.10, 2.75, 3.45, 4.15, 4.80, 5.40), 0.86, 1.0, rake=0.10)
    plates(st, "body", "shell", BODY, (4.02, 4.60, 5.10, 5.40), lambda s: 0.44 + 0.07 * (s - 2.0), 0.86, rake=0.20)
    # the belly, and its own gills
    plates(st, "body", "shell", BODY, (2.10, 2.80, 3.50, 4.20, 4.90, 5.60), 1.005, 1.24, rake=0.14)
    plates(st, "body", "shell", BODY, (3.62, 4.30, 4.95, 5.60), 1.24, 1.42, rake=0.14)
    P, N, U = cell(BODY, 2.24, 3.50, 1.28, 1.39, gap=0.0, lift=-0.026)
    plate(st, "body", "coal", P, N, 0.004, 0.001, uv=U)
    for i in range(6):
        a = 2.10 + 1.50 * i / 6
        P, N, U = cell(BODY, a, a + 0.25, 1.245, 1.43, gap=0.004, rake0=-0.20, rake1=-0.20, step=0.05)
        plate(st, "body", "shell", P + N * np.linspace(-0.014, 0.040, P.shape[0])[:, None, None], N, 0.014, 0.005, uv=U)
    rows = []
    for i, s in enumerate(np.arange(2.05, 5.4, 0.25)):
        w = float(np.linalg.norm(BODY.frame(np.array(s), np.array(1.9))[3]))
        m = max(2 * int((0.58 * w - 0.11) / (0.11 * 1.72)), 1) + i % 2
        rows.append((s, 2.0 + (np.arange(m) - (m - 1) / 2) * 0.11 * 1.72 / w, 0.46, 0.11))
    scales(st, "belly", BODY, rows, "bone", lift=(0.008, 0.032), keel=0.004)


def nozzle(st):
    """A flat mouth of fire beside the root of the tail, under a hood of petals."""
    c = np.array([0.40, float(Y(5.05)), 0.10])
    d = unit(np.array([0.07, 1.0, 0.03]))
    x = unit(np.cross(d, (0, 0, 1.0)))
    z = np.cross(x, d)
    oval = lambda th, r, a, b: x * (np.sign(np.cos(th)) * np.abs(np.cos(th)) ** 0.7 * (a + r))[..., None] + z * (np.sign(np.sin(th)) * np.abs(np.sin(th)) ** 0.7 * (b + r))[..., None]
    th = np.linspace(0, math.tau, 73)[:-1]
    for h0, h1, r0, r1, m in ((-0.35, 0.02, 0.012, 0.0, "shell"), (0.02, 0.10, 0.018, 0.018, "steel"), (0.10, 0.17, 0.0, 0.0, "mech")):
        prof = [(h0, r0 - 0.05), (h0, r0), (h1, r1), (h1, r1 - 0.05)]
        V = np.stack([c + d * h + oval(th, r, 0.255, 0.130) for h, r in prof])
        st.add("body", m, V, Q.grid(4, 72, True))
    for crown, (l1, tight, lift) in enumerate(((0.62, 0.045, 0.0), (0.40, 0.012, 0.014))):
        n = 20
        for i in range(n):
            q, w = np.meshgrid(spread(9), np.linspace(-1, 1, 6), indexing="ij")
            t = math.tau * (i + 0.5 * crown) / n + w * math.pi / n * (1.10 - 0.35 * q ** 3)
            P = c + d * (0.15 + (l1 - 0.15) * q)[..., None] + oval(t, 0, 0.245 + lift, 0.120 + lift) * (1 - tight / 0.12 * q[..., None] ** 1.4 * 0.6)
            N = unit(oval(t, 0, 0.13, 0.26))
            plate(st, "body", "burnt", P, N, 0.010, 0.003, back=True, uv=np.stack([q * 0.4, w * 0.04, q], -1))
    V = np.stack([c + d * h + oval(th, r, 0.21, 0.085) for h, r in ((0.12, 0.0), (0.30, -0.015), (0.52, -0.02))])
    st.add("body", "liner", V, Q.grid(3, 72, True))
    V = np.stack([c + d * 0.24 + oval(th, 0, 0.20, 0.08) * k for k in (1.0, 0.5, 0.01)])
    st.add("body", "ember", V, Q.grid(3, 72, True))


def fin(st):
    """A small blade that stands at the root of the tail and leans outwards."""
    a = np.array([0.62, float(Y(4.55)), 0.30])
    b = a + np.array([0.42, 0.78, 0.86])
    up = unit(np.cross(unit(b - a), (0.0, 1.0, 0.0))) * -1
    sleeve(st, "body", a, b, up, 0.95, 0.34, 0.075, 0.028, (0.0, 0.32, 0.60, 0.86, 1.0), bulge=0.04)
    turned(st, "body", "mech", a - unit(b - a) * 0.06, unit(b - a), [(0.0, -0.05), (0.14, -0.05), (0.16, -0.02), (0.16, 0.05), (0.11, 0.09), (0.0, 0.09)], 40)


# --------------------------------------------------------------- the tail ---
def tail(pose):
    st = Stock()
    st.rng = np.random.default_rng(13)
    sway, rise, curl = pose["tail"]
    q = np.linspace(0, 1, 200)
    long = 5.4
    yaw, pitch = 0.9 * sway * q + 0.8 * curl * q ** 2, 0.10 + rise * 1.2 * q - 0.5 * rise * np.sin(math.pi * q)
    T = np.stack([np.sin(yaw) * np.cos(pitch), np.cos(yaw) * np.cos(pitch), np.sin(pitch)], -1)
    X = np.array([0, float(Y(5.55)), 0.03]) + np.concatenate([[np.zeros(3)], np.cumsum(T[1:] * long / 199, axis=0)])
    r = 0.165 * (1 - q) ** 0.75 + 0.028
    tube(st, "tail", "rubber", X, r * 0.74, 16)
    n = 38
    steps = np.linspace(1.45, 0.62, n)
    marks_ = np.r_[0, np.cumsum(steps)] / steps.sum()
    for i, (a, b) in enumerate(zip(marks_, marks_[1:])):
        k = np.array([np.interp(a, q, r), np.interp(b, q, r)])
        p = np.stack([np.interp((a, b), q, X[:, c]) for c in range(3)], -1)
        t = unit(p[1] - p[0])
        L = np.linalg.norm(p[1] - p[0])
        side = unit(np.cross(t, (0, 0, 1.0)))
        up = np.cross(side, t)
        turned(st, "tail", "shell" if i % 4 else "steel", p[0], t, [(k[0] * 0.70, 0.0), (k[0] * 0.98, 0.004), (k[0] * 1.10, L * 0.30), (k[1] * 1.16, L * 0.80), (k[1] * 1.10, L * 0.98), (k[1] * 0.75, L * 1.02)], 28)
        if i % 2 == 0 and i > 1:                                                         # a thorn on every other ring
            e, w = np.meshgrid(spread(8), np.linspace(-1, 1, 7), indexing="ij")
            hh = k[0] * (1.3 - 0.3 * a) * np.sin(math.pi * np.clip(e, 0, 1) ** 1.6 * 0.5 + 0.0)
            base = p[0] + t * (e * L * 1.7)[..., None] + up * (k[0] * 1.02 + hh * (1 - np.abs(w)))[..., None] + side * (w * k[0] * 0.34 * (1 - 0.8 * e))[..., None]
            nn = unit(np.cross(np.gradient(base, axis=0), np.gradient(base, axis=1)))
            nn *= np.sign((nn * up).sum(-1, keepdims=True) + 1e-6)
            plate(st, "tail", "mech", base, nn, 0.008, 0.002, tone=0.4)
    for s in (1, -1):
        off = np.cross(T, (0, 0, 1.0)) * s
        hose(st, "tail", list((X + off * (r * 1.12)[:, None] - np.array([0, 0, 1.0]) * (r * 0.25)[:, None])[:120:14]), 0.013)
    e, t = X[-1], T[-1]                                                                   # the sting
    side = unit(np.cross(t, (0, 0, 1.0)))
    up = np.cross(side, t)
    turned(st, "tail", "mech", e, t, [(0.0, -0.03), (0.055, -0.02), (0.062, 0.03), (0.05, 0.10), (0.02, 0.14), (0.0, 0.14)], 28)
    turned(st, "tail", "ember", e, t, [(0.060, 0.036), (0.066, 0.044), (0.060, 0.052)], 28)
    Q.feather(st, "tail", e + t * 0.08, t, up, 0.95, 0.17, thick=0.030, lead=0.5, blunt=0.0, stuff="steel", rachis=False, hollow=0.0, n=48, tone=0.8)
    for s in (1, -1):
        for d, l in ((0.24, 0.30), (0.46, 0.22)):
            Q.feather(st, "tail", e + t * d + side * s * 0.03, -t * 0.72 + side * s * 0.70, up, l, 0.055, curve=0.4 * s, thick=0.018, lead=0.5, stuff="steel", rachis=False, hollow=0.0, n=24, tone=0.8)
    return st


def cabin(st):
    """Who flies it lies on their belly, chin on a rest, both hands ahead."""
    c = lambda x, s, z: np.array([x, float(Y(s)), z])
    u, v = np.meshgrid(np.linspace(1.00, 2.3, 24), np.linspace(-0.84, 0.84, 40), indexing="ij")
    P, N, _, _ = BODY.frame(u, v)
    st.add("cabin", "rubber", P * (0.90, 1, 0) + (0, 0, -0.16), Q.grid(*u.shape))
    tube(st, "cabin", "cloth", bend([c(0, 2.45, 0.05), c(0, 2.05, 0.14), c(0, 1.78, 0.24)], 24), np.linspace(0.24, 0.17, 24), 24, flat=0.62)
    h = c(0, 1.56, 0.33)
    a, b = np.meshgrid(np.linspace(0.02, math.pi - 0.02, 20), np.linspace(0, math.tau, 33)[:-1], indexing="ij")
    st.add("cabin", "bone", h + np.stack([0.120 * np.sin(a) * np.cos(b), 0.150 * np.sin(a) * np.sin(b), 0.135 * np.cos(a)], -1), Q.grid(20, 32, True))
    a, b = np.meshgrid(np.linspace(1.05, 1.90, 10), np.linspace(math.pi * 1.12, math.pi * 1.88, 20), indexing="ij")
    st.add("cabin", "glass", h + np.stack([0.126 * np.sin(a) * np.cos(b), 0.157 * np.sin(a) * np.sin(b), 0.141 * np.cos(a)], -1), Q.grid(10, 20))
    for s in (1, -1):
        tube(st, "cabin", "cloth", bend([c(0.20 * s, 1.82, 0.20), c(0.34 * s, 1.52, 0.12), c(0.26 * s, 1.20, 0.10)], 20), np.linspace(0.070, 0.042, 20), 14)
        for i in range(6):
            turned(st, "cabin", "lamp" if i % 3 else "ember", c(0.44 * s, 1.10 + 0.11 * i, 0.10 + 0.02 * i), (-0.6 * s, 0, 1), [(0.0, 0.0), (0.013, 0.0), (0.013, 0.008), (0.0, 0.009)], 12)
    for x in (-0.16, -0.05, 0.06, 0.17):
        turned(st, "cabin", "lamp", c(x, 1.06, 0.12), (0, 1, 0.5), [(0.0, 0.0), (0.028, 0.0), (0.028, 0.006), (0.0, 0.007)], 16)


def marks(side):
    st = Stock()
    mark(st, "body", "11", BODY, 1.86, 0.880, 0.150, side=side)
    mark(st, "body", "OCRANE", BODY, 1.12, 0.890, 0.050, side=side)
    return st


def build(pose=FLIGHT, right=None):
    st, middle, half = Stock(), Stock(), Stock()
    for f in (body, mouth, cabin):
        f(middle)
    for f in (head, torso, horn, nozzle, fin):
        f(half)
    st.take(middle)
    st.take(half)
    other = Stock()
    other.heaps = {k: h for k, h in half.heaps.items() if k[0] not in ("back", "belly")}
    st.take(other, mirror=True)
    st.take(marks(1))
    st.take(marks(-1), mirror=True)
    st.take(tail(pose))
    for name, make in (("L", pose), ("R", right or pose)):
        st.take(wing(make), mirror=name == "R", rename=lambda p, n=name: f"{p}_{n}")
    return st
