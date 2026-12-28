"""The martinet, drawn anew from the bird it is named after: a swift made into a hunter.

A low hooked head whose two slanted eyes are the glass one flies behind; a plated breast; a back of scales that grow towards the tail; two
turbines along the flanks; scythes for wings, each a jointed arm that opens and folds twenty-seven blades; a forked tail; two legs with talons.

    build(pose)      a Stock (swift_mesh); FLIGHT, STRIKE, PERCH: poses

Metres; s: from the nose towards the tail (y = s - CG); x its left; z up. The left side is drawn, the right one is its mirror."""
from __future__ import annotations

import math

import numpy as np

import swift_mesh as Q
from swift_mesh import Skin, Stock, bend, bolts, cell, curve, egg, feather, hose, plate, ram, row, scales, tube, turned, unit

CG = 5.4
SPAN_ARM, FORE, HAND = 1.75, 2.35, 2.15

FLIGHT = dict(arm=(-16, 13), fore=(6, 7), hand=(33, 2), fan=(42, 93), rise=0.075, roll=7, legs="tucked", tail=1.0, spread=1.0)
STRIKE = dict(arm=(-8, 34), fore=(4, 16), hand=(30, -4), fan=(38, 95), rise=0.085, roll=8, legs="reach", tail=1.25, spread=1.05)
PERCH = dict(arm=(66, 11), fore=(-52, -2), hand=(82, -5), fan=(85, 91), rise=0.012, roll=7, legs="stand", tail=0.45, spread=0.9)
STOOP = dict(arm=(72, 8), fore=(74, -1), hand=(85, -3), fan=(86, 91), rise=0.02, roll=8, legs="tucked", tail=0.35, spread=0.9)     # the dive: wings laid back along the hull
GLIDE = dict(FLIGHT, rise=0.095)                                                          # wings locked, open


def Y(s):
    return np.asarray(s, float) - CG


# ------------------------------------------------------------------ the body ---
WIDE = curve({0.0: 0.05, 0.25: 0.20, 0.7: 0.44, 1.4: 0.78, 2.2: 0.98, 2.9: 0.99, 3.5: 0.95, 4.2: 1.06, 5.0: 1.26, 5.8: 1.26, 6.8: 1.08, 8.0: 0.80, 9.2: 0.53, 10.2: 0.34, 11.0: 0.18})
TOP = curve({0.0: -0.20, 0.25: -0.02, 0.7: 0.20, 1.4: 0.52, 2.2: 0.78, 2.9: 0.85, 3.5: 0.86, 4.2: 0.95, 5.0: 1.05, 5.8: 1.03, 6.8: 0.88, 8.0: 0.63, 9.2: 0.42, 10.2: 0.28, 11.0: 0.20})
CHINE = curve({0.0: -0.30, 0.25: -0.24, 0.7: -0.18, 1.4: -0.08, 2.2: 0.02, 2.9: 0.07, 3.5: 0.08, 4.2: 0.10, 5.0: 0.14, 5.8: 0.16, 6.8: 0.16, 8.0: 0.15, 9.2: 0.14, 10.2: 0.12, 11.0: 0.11})
LOW = curve({0.0: -0.44, 0.25: -0.50, 0.7: -0.56, 1.4: -0.68, 2.2: -0.78, 2.9: -0.80, 3.5: -0.80, 4.2: -0.92, 5.0: -1.04, 5.8: -1.02, 6.8: -0.84, 8.0: -0.50, 9.2: -0.20, 10.2: -0.03, 11.0: 0.03})
CREASE = curve({0.0: 60, 0.7: 48, 1.4: 42, 2.6: 46, 3.5: 62, 4.4: 80, 6.0: 84, 8.0: 70, 11.0: 60})       # how sharp the side is: 90 a curve, less an edge
FLAT = curve({0.0: 0.5, 0.7: 0.42, 1.4: 0.40, 2.6: 0.48, 3.5: 0.55, 5.0: 0.62, 8.0: 0.55, 11.0: 0.5})      # how flat the back is


def _body(u, v):
    s, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    side = np.where(v < 0, -1.0, 1.0)
    v = np.abs(v)
    side, v = np.where(v > 2, -side, side), np.where(v > 2, 4 - v, v)
    w, t, c, l, a, f = WIDE(s), TOP(s), CHINE(s), LOW(s), np.radians(CREASE(s)), FLAT(s)
    k = np.where(v <= 1, v, 2 - v)
    h = np.where(v <= 1, t - c, l - c)
    p1x = w * f
    p2x, p2z = w - 0.42 * w * np.cos(a), 0.55 * h * np.sin(a)
    m = 1 - k
    x = 3 * m * m * k * p1x + 3 * m * k * k * p2x + k ** 3 * w
    z = m ** 3 * h + 3 * m * m * k * h + 3 * m * k * k * p2z
    return np.stack([side * x, Y(s), c + z], -1)


BODY = Skin(_body, lambda u: np.stack(np.broadcast_arrays(0.0, Y(u), (CHINE(u) + 0.3 * TOP(u) + 0.3 * LOW(u))), -1))

# the lines that part its plates: from the spine (0) over the brow to the side (1), the jaw and the keel (2)
BROW = curve({0.3: 0.66, 0.8: 0.60, 1.4: 0.47, 2.0: 0.39, 2.7: 0.37, 3.3: 0.42})
SILL = curve({0.3: 0.90, 0.8: 0.86, 1.4: 0.82, 2.0: 0.80, 2.7: 0.70, 3.3: 0.62})
CROWN = curve({0.3: 0.30, 1.0: 0.22, 2.0: 0.17, 3.3: 0.18})
JAW = curve({0.3: 1.30, 1.4: 1.24, 2.4: 1.22, 3.3: 1.30})
THROAT = curve({0.3: 1.62, 1.4: 1.56, 3.3: 1.60})
EYE = (1.02, 2.86)


def plates(st, part, stuff, skin, frames, v0, v1, rake=0.10, every=0.17, thick=0.03, bolt=True, gap=0.006, second=0.45, **kw):
    """A row of plates between two strakes; some carry a second one, an inspection hatch."""
    for i, (a, b) in enumerate(zip(frames, frames[1:])):
        P, N, U = cell(skin, a, b, v0, v1, gap=gap, rake0=rake, rake1=rake, **kw)
        plate(st, part, stuff, P, N, thick, 0.0045, uv=U)
        wide, long = np.abs(U[..., 1]).max() * 2, U[..., 0].max()
        if st.rng.random() < second and min(wide, long) > 0.20:
            q0, q1 = a + (b - a) * st.rng.uniform(0.0, 0.25), b - (b - a) * st.rng.uniform(0.0, 0.25)
            P2, N2, U2 = cell(skin, q0, q1, v0, v1, gap=0.055, rake0=rake, rake1=rake, lift=0.007, **kw)
            plate(st, part, stuff, P2, N2, 0.012, 0.004, uv=U2)
            bolts(st, part, *row(P2, N2, 0.24, 0.026), r=0.0075, stuff="mech")
        elif bolt:
            bolts(st, part, *row(P, N, every, 0.028), r=0.0055, stuff="mech")


def across(many, half, s):
    """Places for a row of scales astride the keel."""
    w = float(np.linalg.norm(BODY.frame(np.array(s), np.array(1.9))[3]))
    return 2.0 + (np.arange(many) - (many - 1) / 2) * half * 1.72 / w


def room(v, half, s):
    """How many scales fit between strake v and its mirror: an even number, less one."""
    w = float(np.linalg.norm(BODY.frame(np.array(s), np.array(1.9))[3]))
    return max(2 * int(((2.0 - v) * w - half) / (half * 1.72)), 1)


def body(st):
    # the dark under the plates, but not behind the eyes
    for s0, s1, v0, v1 in ((0.05, 1.0, -2, 2), (2.9, 11.0, -2, 2), (1.0, 2.9, -0.40, 0.40), (1.0, 2.9, 0.84, 3.16)):
        u, v = np.meshgrid(np.linspace(s0, s1, int((s1 - s0) * 16) + 3), np.linspace(v0, v1, int((v1 - v0) * 26)), indexing="ij")
        P, N, _, _ = BODY.frame(u, v)
        st.add("body", "dark", (P - N * 0.028), Q.grid(*u.shape))
    # the hooked tip of the head: one piece of bare metal
    u, v = np.meshgrid(np.linspace(0.0, 0.30, 14), np.linspace(-2, 2, 73)[:-1], indexing="ij")
    P, N, _, _ = BODY.frame(np.maximum(u, 0.004), v)
    k = 1 - u / 0.30
    P = P * np.stack([1 - 0.25 * k, np.ones_like(k), np.ones_like(k)], -1) + np.stack([np.zeros_like(k), -0.16 * k ** 1.6, -0.115 * k ** 2.0], -1)
    P = np.concatenate([P[:1] * 0 + P[0].mean(0) + (0, -0.02, -0.012), P])
    st.add("body", "mech", P, Q.grid(P.shape[0], P.shape[1], True), tone=0.6)


def head(st):
    e0, e1 = EYE
    # the roof between the brows, then the brows themselves, thick, hanging over the glass
    plates(st, "body", "shell", BODY, (0.31, 0.92, 1.62, 2.40, 3.30), 0.004, CROWN, rake=0.10)
    plates(st, "body", "shell", BODY, (0.31, 1.02, 1.90, 2.62, 3.30), CROWN, lambda s: BROW(s) - 0.045, rake=-0.16)
    u, t = np.meshgrid(spread_(26), spread_(6), indexing="ij")
    s = 0.50 + (3.18 - 0.50) * u
    swell = np.sin(math.pi * np.clip(u * 1.04, 0, 1)) ** 0.5
    P, N, _, _ = BODY.frame(s, BROW(s) - 0.050 + (0.052 + 0.062 * swell) * t)
    P = P + N * (0.012 + 0.058 * swell * t ** 0.8)[..., None] + np.stack([0.035 * swell * t, -0.05 * t * swell, -0.012 * swell * t ** 2], -1)
    nn = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
    nn *= np.sign((nn * N).sum(-1, keepdims=True))
    plate(st, "body", "shell", P, nn, 0.05, 0.007, uv=np.stack([u * 2.7, t * 0.2, np.maximum(t ** 8, 0)], -1), tone=0.2)
    # the eye: a sheet of dark glass, its frame, two uprights
    P, N, U = cell(BODY, e0 - 0.02, e1 + 0.02, lambda s: BROW(s) - 0.03, SILL, gap=0.0, rake0=0.42, rake1=-0.20, step=0.06, lift=-0.010)
    plate(st, "body", "glass", P, N, 0.012, 0.002, uv=U)
    for a in (1.52, 2.18):
        P, N, U = cell(BODY, a, a + 0.045, lambda s: BROW(s) - 0.03, SILL, gap=0.0, rake0=0.22 - (a - 1.5) * 0.4, rake1=0.22 - (a - 1.5) * 0.4, step=0.04, lift=0.006)
        plate(st, "body", "mech", P, N, 0.03, 0.005, uv=U)
    P, N, U = cell(BODY, e0 - 0.22, e1 + 0.10, SILL, lambda s: SILL(s) + 0.055, gap=0.002, rake0=0.0, step=0.08, lift=0.012)
    plate(st, "body", "steel", P, N, 0.04, 0.007, uv=U)
    P, N, U = cell(BODY, e1 + 0.0, e1 + 0.10, lambda s: BROW(s) + 0.05, SILL, gap=0.0, rake0=-0.20, rake1=-0.20, step=0.05, lift=0.010)
    plate(st, "body", "mech", P, N, 0.04, 0.006, uv=U)
    # cheeks, jaw, throat
    low = lambda s: SILL(s) + 0.058
    plates(st, "body", "shell", BODY, (0.31, 0.86, 1.56, 2.30, 3.30), low, 0.998, rake=-0.08)
    plates(st, "body", "shell", BODY, (e1 + 0.12, 3.30), lambda s: BROW(s) + 0.075, SILL, rake=-0.12, bolt=False)
    for a, b, r0, r1 in ((0.31, 0.66, 0.0, 0.20), (0.66, e0 - 0.035, 0.20, 0.42)):
        P, N, U = cell(BODY, a, b, lambda s: BROW(s) + 0.012, SILL, gap=0.005, rake0=r0, rake1=r1, step=0.07)
        plate(st, "body", "shell", P, N, 0.03, 0.0045, uv=U)
    # under the brow, a thread of fire: the look of the thing
    P, N, U = cell(BODY, 1.02, 2.30, lambda s: BROW(s) + 0.030, lambda s: BROW(s) + 0.052 - 0.012 * (s - 1.0), gap=0.0, step=0.05, lift=0.008)
    plate(st, "body", "gaze", P, N, 0.006, 0.002, uv=U)
    plates(st, "body", "shell", BODY, (0.31, 0.80, 1.36, 2.02, 2.70, 3.30), 1.002, JAW, rake=0.14)
    plates(st, "body", "shell", BODY, (0.31, 0.96, 1.70, 2.36, 3.30), JAW, THROAT, rake=-0.12)
    plates(st, "body", "bone", BODY, (0.31, 0.90, 1.44), THROAT, 1.985, rake=0.08)
    rows = [(s, across(room(1.60, 0.092, s) + i % 2, 0.092, s), 0.40, 0.092) for i, s in enumerate(np.arange(1.42, 4.3, 0.205))]
    scales(st, "belly", BODY, rows, "bone", lift=(0.008, 0.032), keel=0.004)
    # gills behind the jaw: air for the one who flies, five blades
    for i in range(6):
        P, N, U = cell(BODY, 2.50 + 0.115 * i, 2.62 + 0.115 * i, lambda s: 1.03 + 0 * s, lambda s: JAW(s) - 0.05, gap=0.008, rake0=0.17, rake1=0.17, step=0.05, lift=0.004)
        k = np.linspace(-0.004, 0.034, P.shape[0])[:, None, None]
        plate(st, "body", "mech", P + N * k, N, 0.02, 0.004, uv=U)


def spread_(n):
    return Q.spread(n, 0.03)


def torso(st):
    # neck: rings of plates that slide over one another
    for i, s in enumerate((3.30, 3.52, 3.74, 3.96)):
        for v0, v1 in ((0.004, 0.36), (0.37, 0.70), (0.71, 1.02), (1.03, 1.36), (1.37, 1.66)):
            P, N, U = cell(BODY, s, s + 0.30, v0, v1, gap=0.005, rake0=0.10, rake1=0.10, step=0.07)
            k = np.linspace(-0.006, 0.030, P.shape[0])[:, None, None]
            plate(st, "body", "shell", P + N * k, N, 0.022, 0.005, uv=U)
    # the back: scales, small on the nape, long towards the tail
    s, i, rows = 4.12, 0, []
    while s < 9.6:
        t = (s - 4.1) / 5.5
        long, half = 0.34 + 0.40 * t, 0.115 + 0.055 * t
        w = float(np.linalg.norm(BODY.frame(np.array(s), np.array(0.3))[3]))                # metres for one of v
        dv = half * 1.72 / w
        end = 0.80 - 0.10 * t
        vs = np.arange(0.0 if i % 2 == 0 else dv / 2, end, dv)
        rows.append((s, np.unique(np.r_[-vs, vs]), long, half))
        s += long * 0.46
        i += 1
    scales(st, "back", BODY, rows, "shell", lift=(0.010, 0.050), keel=0.009, point=0.75)
    # flanks and belly
    f = (4.24, 5.0, 5.9, 6.7, 7.6, 8.5, 9.5)
    plates(st, "body", "shell", BODY, f, lambda s: 0.80 - 0.10 * (s - 4.1) / 5.5, 1.08, rake=0.16)
    plates(st, "body", "shell", BODY, (4.24, 5.4, 6.4, 7.3, 8.3, 9.5), 1.08, 1.40, rake=-0.16)
    plates(st, "body", "shell", BODY, (4.24, 4.9, 5.8, 6.9, 8.0, 9.5), 1.40, 1.72, rake=0.16)
    rows = [(s, across(room(1.72, 0.15, s) + i % 2, 0.15, s), 0.62, 0.15) for i, s in enumerate(np.arange(4.30, 9.2, 0.31))]
    scales(st, "belly", BODY, rows, "shell", lift=(0.010, 0.040), keel=0.004)
    # where the tail turns
    for i, (s, r) in enumerate(((9.62, 0.44), (9.80, 0.40), (9.98, 0.35), (10.16, 0.30))):
        at = (0, Y(s), 0.12 + 0.01 * i)
        turned(st, "body", "steel" if i % 2 == 0 else "mech", at, (0, 1, 0), [(r - 0.08, -0.05), (r, -0.04), (r, 0.05), (r - 0.08, 0.07)], 56)


# ------------------------------------------------------------ the turbines ---
NX = curve({3.9: 1.24, 4.6: 1.30, 5.6: 1.26, 7.0: 1.06, 8.4: 0.78, 9.4: 0.62})
NZ = curve({3.9: -0.36, 4.6: -0.36, 5.6: -0.34, 7.0: -0.22, 8.4: -0.06, 9.4: 0.02})
NA = curve({3.9: 0.36, 4.4: 0.42, 5.4: 0.44, 7.0: 0.40, 8.4: 0.33, 9.4: 0.27})
NB = curve({3.9: 0.44, 4.4: 0.47, 5.4: 0.47, 7.0: 0.41, 8.4: 0.33, 9.4: 0.26})
POD = egg(lambda s: np.stack([NX(s), Y(s), NZ(s)], -1), NA, NB, 2.35)


def turbine(st):
    part = "body"
    u, v = np.meshgrid(np.linspace(4.3, 9.1, 60), np.linspace(0, 2, 61)[:-1], indexing="ij")
    P, N, _, _ = POD.frame(u, v)
    st.add(part, "dark", P - N * 0.028, Q.grid(*u.shape, True))
    # the mouth, cut slantwise: its lip, its throat, the blades
    slant = lambda v: 4.18 - 0.30 * np.cos(math.pi * v)                                 # the upper lip leads
    v = np.linspace(0, 2, 73)
    lip = POD.at(slant(v), v)
    cx = np.stack([NX(slant(v)), Y(slant(v)), NZ(slant(v))], -1)
    lip = cx + (lip - cx) * 0.965
    a = np.arange(16) * math.tau / 16
    fwd, out = np.array([0, -1.0, 0]), unit(lip - cx)
    V = lip[:, None] + 0.045 * (1.5 * np.cos(a)[None, :, None] * fwd + np.sin(a)[None, :, None] * out[:, None])
    st.add(part, "steel", V, Q.grid(len(v), 16, True), np.stack(np.broadcast_arrays(v[:, None], a[None], 0.0), -1), 0.5)
    t, v = np.meshgrid(np.linspace(0, 1, 16), np.linspace(0, 2, 61)[:-1], indexing="ij")
    s = slant(v) * (1 - t) + 5.0 * t
    c = np.stack([NX(s), Y(s), NZ(s)], -1)
    P = c + (POD.at(s, v) - c) * (0.93 - 0.05 * t)[..., None]
    st.add(part, "liner", P, Q.grid(*t.shape, True), np.stack([t, v, 0 * v], -1))
    f = np.array([NX(4.82), Y(4.82), NZ(4.82)])
    turned(st, "fan", "steel", f, (0, -1, 0), [(0.135, -0.02), (0.13, 0.06), (0.10, 0.16), (0.05, 0.25), (0.004, 0.30)], 40)
    turned(st, "fan", "coal", f + (0, 0.17, 0), (0, -1, 0), [(0.40, 0.0), (0.02, 0.01)], 40)
    for i in range(22):
        a = math.tau * i / 22
        r = np.linspace(0.11, 0.40, 12)[:, None]
        c_ = np.linspace(-1, 1, 7)[None]
        th = a + 0.55 * ((r - 0.11) / 0.29) ** 1.4
        twist = np.radians(28 + 34 * (r - 0.11) / 0.29)
        w = 0.040 + 0.030 * (r - 0.11) / 0.29
        off, dep = c_ * w * np.sin(twist), c_ * w * np.cos(twist)
        x = r * np.cos(th) - off * np.sin(th)
        z = r * np.sin(th) + off * np.cos(th)
        P = f + np.stack([x, np.broadcast_to(dep, x.shape) + 0.02, z], -1)
        n = unit(np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1)))
        plate(st, "fan", "blade", P, n, 0.004, 0.0015, back=True, tone=0.6)
    # its shell: long plates, a slatted window on the outer side, hatches
    F = (4.34, 5.02, 5.70, 6.50, 7.30, 8.06, 8.80)
    for j, (v0, v1) in enumerate(((0.10, 0.34), (0.34, 0.66), (0.66, 0.98), (0.98, 1.30), (1.30, 1.62))):
        fr = F if j % 2 == 0 else (4.34, 4.80, 5.44, 6.10, 6.92, 7.70, 8.44, 8.80)
        for a, b in zip(fr, fr[1:]):
            if j == 1 and a in (5.44, 6.92):                                            # slats over what glows inside
                P, N, U = cell(POD, a + 0.06, b - 0.06, v0 + 0.05, v1 - 0.05, gap=0.0, lift=-0.022)
                plate(st, part, "ember", P, N, 0.004, 0.001, uv=U)
                n = 7
                for i in range(n):
                    c0 = a + 0.02 + (b - a - 0.04) * i / n
                    P, N, U = cell(POD, c0, c0 + (b - a - 0.04) / n * 1.25, v0, v1, gap=0.004, rake0=0.12, rake1=0.12, step=0.05)
                    k = np.linspace(-0.012, 0.030, P.shape[0])[:, None, None]
                    plate(st, part, "mech", P + N * k, N, 0.012, 0.004, uv=U)
                continue
            P, N, U = cell(POD, a, b, v0, v1, gap=0.006, rake0=0.14 * (-1) ** j, rake1=0.14 * (-1) ** j)
            plate(st, part, "shell", P, N, 0.03, 0.0045, uv=U)
            bolts(st, part, *row(P, N, 0.17, 0.028), r=0.0055, stuff="mech")
    # the nozzle: rings, two crowns of petals, the fire
    c = np.array([NX(8.86), Y(8.86), NZ(8.86)])
    d = unit(np.array([NX(9.4) - NX(8.6), 0.8, NZ(9.4) - NZ(8.6)]))
    r0 = 0.325
    for h, r, m in ((-0.04, 0.0, "mech"), (0.05, 0.012, "steel"), (0.13, 0.0, "mech")):
        turned(st, part, m, c + d * h, d, [(r0 + r - 0.07, 0.0), (r0 + r, 0.008), (r0 + r, 0.068), (r0 + r - 0.07, 0.08)], 64)
    x = unit(np.cross(d, (0, 0, 1.0)))
    z = np.cross(x, d)
    for crown, (n, l0, l1, ra, rb, m) in enumerate(((18, 0.20, 0.66, 0.315, 0.225, "burnt"), (18, 0.16, 0.44, 0.335, 0.285, "burnt"))):
        for i in range(n):
            a = math.tau * (i + 0.5 * crown) / n
            q, w = np.meshgrid(spread_(9), np.linspace(-1, 1, 7), indexing="ij")
            rr = ra + (rb - ra) * q ** 1.4
            th = a + w * math.pi / n * (1.08 - 0.30 * q ** 3)
            P = c + d * (l0 + (l1 - l0) * q)[..., None] + x * (rr * np.cos(th))[..., None] + z * (rr * np.sin(th))[..., None]
            N = unit(x * np.cos(th)[..., None] + z * np.sin(th)[..., None])
            plate(st, part, m, P, N, 0.012, 0.003, back=True, uv=np.stack([q * 0.4, w * 0.05, q], -1))
            if crown == 1 and i % 3 == 0:
                e = x * math.cos(a) + z * math.sin(a)
                ram(st, part, c + d * 0.0 + e * (r0 + 0.045), c + d * 0.36 + e * 0.325, 0.017)
    turned(st, part, "liner", c, d, [(0.30, 0.10), (0.24, 0.30), (0.20, 0.50)], 48)
    turned(st, part, "ember", c + d * 0.20, d, [(0.27, 0.0), (0.005, 0.02)], 48)
    for r in (0.07, 0.14, 0.205):
        turned(st, part, "burnt", c + d * 0.30, d, [(r - 0.012, 0.0), (r - 0.008, 0.05), (r + 0.008, 0.05), (r + 0.012, 0.0)], 40)
    turned(st, part, "burnt", c + d * 0.24, d, [(0.06, 0.0), (0.05, 0.10), (0.02, 0.22), (0.002, 0.28)], 32)


# -------------------------------------------------------------- the wings ---
ROOT = np.array([1.02, 4.80 - CG, 0.60])


def _way(a, e):
    a, e = math.radians(a), math.radians(e)
    d = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)])
    n = np.array([-math.sin(e), 0.0, math.cos(e)])
    return unit(d), unit(n - d * (n @ d))


def sleeve(st, part, a, b, up, c0, c1, h0, h1, frames, ahead=0.30, bulge=0.12, strakes=((-0.94, -0.42), (-0.42, 0.0), (0.0, 0.42), (0.42, 0.94)), dark=True):
    """The armour of one bone of the wing, shaped like the front of a wing; v: -1 the rear edge, above .. 0 the leading edge .. 1 below."""
    d, L = unit(b - a), np.linalg.norm(b - a)
    aft = np.cross(up, d)

    def at(u, v):
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        full = 1 + bulge * np.sin(math.pi * np.clip(u, 0, 1))
        c, h = (c0 + (c1 - c0) * u) * full, (h0 + (h1 - h0) * u) * full
        t = np.abs(v) ** 1.7
        y = 2.9 * (0.2969 * np.sqrt(t + 1e-6) - 0.126 * t - 0.3516 * t ** 2 + 0.2843 * t ** 3 - 0.1015 * t ** 4) * 2
        return a + d * (u * L)[..., None] + aft * ((t - ahead) * c)[..., None] + up * (-np.sign(v) * y * h * np.where(v > 0, 0.8, 1.0))[..., None]
    skin = Skin(at, lambda u: a + d * (np.asarray(u) * L)[..., None] + aft * (0.1 * c0))
    if dark:
        u, v = np.meshgrid(np.linspace(0.0, 1.0, 14), np.linspace(-0.97, 0.97, 41), indexing="ij")
        P, N, _, _ = skin.frame(u, v)
        st.add(part, "dark", P - N * 0.022, Q.grid(*u.shape))
    for j, (v0, v1) in enumerate(strakes):
        fr = frames if j % 2 == 0 else [frames[0], *((np.array(frames[:-1]) + np.array(frames[1:])) / 2), frames[-1]]
        for k, (p, q) in enumerate(zip(fr, fr[1:])):
            rake = 0.05 * (1 if j in (0, 3) else -1)
            P, N, U = cell(skin, p, q, v0, v1, gap=0.005, rake0=0 if k == 0 else rake, rake1=0 if k == len(fr) - 2 else rake, step=0.09)
            plate(st, part, "shell", P, N, 0.022, 0.004, uv=U)
            bolts(st, part, *row(P, N, 0.16, 0.022), r=0.005, stuff="mech")
    # the leading edge: a strip of bare metal
    P, N, U = cell(skin, frames[0] + 0.01, frames[-1] - 0.01, -0.10, 0.10, gap=0.0, step=0.06, lift=0.010)
    plate(st, part, "steel", P, N, 0.02, 0.004, uv=U)
    return skin, aft


def joint(st, part, at, axis, r, h, along=None):
    """A turning joint: a drum of rings, a slit of fire, a crown of bolts."""
    ax = unit(axis)
    turned(st, part, "mech", at, ax, [(0.0, -h), (r * 0.62, -h), (r * 0.70, -h * 0.86), (r * 0.98, -h * 0.80), (r, -h * 0.70), (r, -h * 0.16), (r * 0.93, -h * 0.14), (r * 0.93, h * 0.14), (r, h * 0.16),
                                     (r, h * 0.70), (r * 0.98, h * 0.80), (r * 0.70, h * 0.86), (r * 0.62, h), (0.0, h)], 64, x=along)
    turned(st, part, "ember", at, ax, [(r * 0.935, -h * 0.05), (r * 0.945, 0.0), (r * 0.935, h * 0.05)], 64, x=along)
    x = unit(np.cross(ax, (1.0, 0.2, 0.1) if along is None else along))
    y = np.cross(ax, x)
    for side in (1, -1):
        for n, k, rr in ((16, 0.83, 0.055), (8, 0.42, 0.075)):
            a = np.arange(n) * math.tau / n
            hh = h * (0.83 if k > 0.6 else 1.0)
            P = at + ax * side * hh + k * r * (np.cos(a)[:, None] * x + np.sin(a)[:, None] * y)
            bolts(st, part, P, np.broadcast_to(ax * side, P.shape), r=r * rr, stuff="steel", sides=6)
        turned(st, part, "steel", at + ax * side * h * 0.98, ax * side, [(0.0, 0.03 * r), (r * 0.24, 0.03 * r), (r * 0.26, 0.10 * r), (r * 0.20, 0.16 * r), (0.0, 0.16 * r)], 32, x=along)
    for side in (1, -1):
        turned(st, part, "steel", at + ax * side * h * 0.45, ax, [(r * 0.99, -h * 0.13), (r * 1.05, -h * 0.10), (r * 1.05, h * 0.10), (r * 0.99, h * 0.13)], 64, x=along)


def wing(pose):
    """The left wing."""
    st = Stock()
    st.rng = np.random.default_rng(8)
    d1, n1 = _way(*pose["arm"])
    d2, n2 = _way(pose["fore"][0], pose["fore"][1])
    d3, n3 = _way(pose["hand"][0], pose["hand"][1])
    S = ROOT + d1 * 0.18
    E = S + d1 * SPAN_ARM
    W = E + d2 * FORE
    H = W + d3 * HAND
    sleeve(st, "arm", S + d1 * 0.16, E - d1 * 0.10, n1, 0.98, 0.72, 0.21, 0.155, (0.0, 0.26, 0.52, 0.78, 1.0))
    sleeve(st, "fore", E + d2 * 0.10, W - d2 * 0.09, n2, 0.70, 0.50, 0.15, 0.105, (0.0, 0.2, 0.4, 0.6, 0.8, 1.0))
    sleeve(st, "hand", W + d3 * 0.08, H, n3, 0.48, 0.16, 0.10, 0.030, (0.0, 0.18, 0.38, 0.58, 0.78, 1.0))
    joint(st, "arm", E, unit(n1 + n2), 0.215, 0.20, d1)
    joint(st, "fore", W, unit(n2 + n3), 0.155, 0.145, d2)
    # what moves it, underneath
    a1, a2, a3 = np.cross(n1, d1), np.cross(n2, d2), np.cross(n3, d3)
    ram(st, "arm", S + d1 * 0.35 - n1 * 0.30 + a1 * 0.12, E - d1 * 0.05 - n1 * 0.215 + a1 * 0.18, 0.052, up=n1)
    ram(st, "arm", S + d1 * 0.30 - n1 * 0.27 - a1 * 0.06, E - d1 * 0.25 - n1 * 0.20 - a1 * 0.02, 0.036, up=n1)
    ram(st, "fore", E + d2 * 0.18 - n2 * 0.19 + a2 * 0.16, W - d2 * 0.02 - n2 * 0.15 + a2 * 0.13, 0.036, up=n2)
    hose(st, "arm", [S - n1 * 0.18 + a1 * 0.30, S + d1 * 0.7 - n1 * 0.27 + a1 * 0.34, E - n1 * 0.23 + a1 * 0.28, E + d2 * 0.5 - n2 * 0.20 + a2 * 0.24], 0.022, ribs=0.03, n=480)
    hose(st, "arm", [S - n1 * 0.20 + a1 * 0.22, S + d1 * 0.8 - n1 * 0.29 + a1 * 0.24, E - n1 * 0.25 + a1 * 0.22, E + d2 * 0.7 - n2 * 0.20 + a2 * 0.20], 0.016, "mech", n=110)

    def fan(part, b0, b1, dih, upn, roots, angs, longs, wides, curves, rise, covers=True, cut=2, tones=0.0):
        e = math.radians(dih)
        o = np.array([math.cos(e), 0.0, math.sin(e)])
        for i, (t, b, L, w, c) in enumerate(zip(roots, angs, longs, wides, curves)):
            r = b0 + (b1 - b0) * t
            b = math.radians(b)
            way = o * math.cos(b) + np.array([0, 1.0, 0]) * math.sin(b)
            up = upn
            back = np.cross(up, way)
            roll = math.radians(pose["roll"])
            j = st.rng.uniform(-1, 1)
            feather(st, part, r + back * 0.0 - up * 0.012, way, up, L * (1 + 0.012 * j), w, c + 0.012 * j, rise * (L / 6) ** 1.0, roll, "blade", cuts=int(st.rng.integers(cut + 1)), thick=0.030 if L > 3 else 0.022, hollow=0.055)
            # the quill, held in a socket
            turned(st, part, "mech", r - way * 0.10 + up * 0.0, way, [(0.0, 0.0), (0.040, 0.0), (0.048, 0.02), (0.048, 0.16), (0.036, 0.19), (0.036, 0.30), (0.028, 0.33), (0.0, 0.33)], 20, x=up * math.cos(roll) + unit(np.cross(up, unit(way))) * math.sin(roll))
            if covers:
                for side, k1, k2 in ((1, 0.36, 0.20), (-1, 0.30, 0.0)):
                    la = min(L * k1, 1.55) + 0.12
                    feather(st, part, r + up * side * 0.045 + way * 0.02, way, up * side, la, w * 1.04, c * 0.25 * side, 0.004, roll * side, "shell", blunt=0.75, lead=0.36 if side > 0 else 0.64, thick=0.020, n=34, hollow=0.05)
                    if k2:
                        q = r + (b1 - b0) * (roots[min(i + 1, len(roots) - 1)] - t) * 0.5 if i + 1 < len(roots) else r
                        feather(st, part, q + up * 0.085 - way * 0.05, way, up, min(L * k2, 0.80) + 0.16, w * 1.0, c * 0.15, 0.0, roll, "shell", blunt=0.8, lead=0.40, thick=0.020, n=28, hollow=0.05)
    f0, f1 = pose["fan"]
    n = 11
    q = np.linspace(0, 1, n)
    fan("hand", W + a3 * 0.02, H, pose["hand"][1] * 0.7 + pose["fore"][1] * 0.3, n3, 1 - q ** 0.92 * 0.98, f0 + (f1 - f0) * q ** 0.82,
        np.interp(q, [0, .1, .2, .35, .5, .7, 1], [7.3, 7.7, 7.15, 5.9, 4.8, 3.7, 2.8]), np.interp(q, [0, .3, 1], [0.46, 0.58, 0.56]), np.interp(q, [0, .4, 1], [0.50, 0.34, 0.08]), pose["rise"] * 2.4, cut=3)
    n = 10
    q = np.linspace(0.04, 0.97, n)
    fan("fore", W + a2 * 0.06, E + a2 * 0.10, pose["fore"][1], n2, q, f1 + 1 + q * 5, 2.72 - 0.15 * q + 0.25 * q ** 3, np.full(n, 0.54), np.full(n, 0.06), pose["rise"] * 1.2)
    n = 7
    q = np.linspace(0.04, 0.92, n)
    fan("arm", E + a1 * 0.12, S + a1 * 0.20, pose["arm"][1] * 0.8, n1, q, f1 + 7 + q * 7, 2.75 + 0.30 * q, np.full(n, 0.55), np.full(n, 0.04), pose["rise"] * 0.6)
    # the thumb: three short blades at the wrist, that open when it slows down
    for i, (b, L) in enumerate(((16, 1.35), (24, 1.10), (33, 0.86))):
        b = math.radians(b + pose["hand"][0] * 0.35)
        o = d3 * math.cos(b - math.radians(pose["hand"][0])) + a3 * math.sin(b - math.radians(pose["hand"][0]))
        feather(st, "hand", W + d3 * (0.10 + 0.09 * i) - a3 * (0.17 - 0.035 * i) + n3 * (0.10 - 0.02 * i), o, n3, L, 0.26, 0.18, 0.03, math.radians(5), "blade", thick=0.022, n=40)
    # the shoulder
    turned(st, "body", "mech", ROOT + (0.02, 0, 0), (0, 1, 0), [(0.0, -0.52), (0.20, -0.52), (0.25, -0.47), (0.25, -0.36), (0.315, -0.33), (0.33, -0.28), (0.33, -0.05), (0.30, -0.035), (0.30, 0.035), (0.33, 0.05), (0.33, 0.28), (0.315, 0.33),
                                                              (0.25, 0.36), (0.25, 0.47), (0.20, 0.52), (0.0, 0.52)], 64)
    turned(st, "body", "ember", ROOT + (0.02, 0, 0), (0, 1, 0), [(0.303, -0.018), (0.306, 0.0), (0.303, 0.018)], 64)
    for k in (-0.17, 0.17):
        turned(st, "body", "steel", ROOT + (0.02, k, 0), (0, 1, 0), [(0.325, -0.05), (0.350, -0.04), (0.350, 0.04), (0.325, 0.05)], 64)
    turned(st, "arm", "steel", S - d1 * 0.02, d1, [(0.0, 0.0), (0.24, 0.0), (0.26, 0.04), (0.26, 0.10), (0.21, 0.13), (0.21, 0.20), (0.17, 0.24), (0.0, 0.24)], 48, x=n1)
    ram(st, "arm", ROOT + (-0.10, -0.40, -0.62), S + d1 * 0.62 - n1 * 0.19 - a1 * 0.14, 0.060, body=0.62, up=(0, 1, 0))
    ram(st, "arm", ROOT + (-0.10, 0.42, -0.58), S + d1 * 0.62 - n1 * 0.19 + a1 * 0.20, 0.050, body=0.60, up=(0, 1, 0))
    return st


# --------------------------------------------------------------- the tail ---
def tail(pose):
    st = Stock()
    st.rng = np.random.default_rng(3)
    base = np.array([0.10, Y(10.05), 0.13])
    n = 6
    for i in range(n):
        q = i / (n - 1)                                                                # 0 the middle, 1 the outer blade
        b = math.radians((3.0 + 21.0 * q ** 1.15) * pose["tail"])
        way = np.array([math.sin(b), math.cos(b), 0.02 + 0.02 * q])
        up = unit(np.array([-0.10 - 0.16 * q, 0.0, 1.0]))
        L = np.interp(q, [0, .4, .7, .85, 1], [1.9, 2.25, 2.9, 3.7, 5.2])
        r = base + np.array([0.24 * q, 0.10 - 0.08 * q, 0.02 - 0.03 * i * 0.3])
        feather(st, "tail", r, way, up, L, 0.50 - 0.10 * q, -0.10 * q ** 2, 0.02 + 0.02 * q, math.radians(-6), "blade", lead=0.72, cuts=int(st.rng.integers(3)), thick=0.026)
        turned(st, "tail", "mech", r - unit(way) * 0.08, way, [(0.0, 0.0), (0.040, 0.0), (0.050, 0.02), (0.050, 0.18), (0.036, 0.21), (0.036, 0.32), (0.0, 0.34)], 20)
        for side in (1, -1):
            feather(st, "tail", r + up * side * 0.045, way, up * side, 0.62 + 0.55 * q, 0.42, 0.0, 0.0, math.radians(-6) * side, "shell", blunt=0.75, lead=0.5, thick=0.02, n=30)
    for i in range(4):
        q = i / 3
        b = math.radians(2 + 16 * q)
        feather(st, "tail", base + (0.02 + 0.17 * q, -0.22, 0.135 - 0.05 * q), (math.sin(b), math.cos(b), -0.06), (-0.25 * q, 0, 1), 0.66, 0.30, 0.0, 0.0, 0.0, "shell", blunt=0.8, lead=0.5, thick=0.02, n=26)
    return st


# --------------------------------------------------------------- the legs ---
HIP, THIGH, SHIN = (0.66, 5.90, -0.66), 1.55, 1.68
LEGS = dict(
    # where the ankle is (x, s, z), where the toes point (degrees: 0 ahead, 90 down, 180 back), how closed they are, how flat they lie on the ground
    tucked=(0.72, 9.03, -0.74, 158, 0.85, 0.0),
    reach=(1.02, 5.15, -2.95, 34, 0.25, 0.0),
    stand=(1.12, 5.90, -3.20, 0, 0.0, 1.0),
)


def leg(pose):
    st = Stock()
    st.rng = np.random.default_rng(21)
    at = LEGS[pose["legs"]] if isinstance(pose["legs"], str) else pose["legs"]
    P = lambda p: np.array([p[0], p[1] - CG, p[2]], float)
    A, C, (toes, close, flat) = P(HIP), P(at[:3]), at[3:]
    side = np.array([1.0, 0, 0])
    # two bones that keep their length: the heel goes where it must, behind the line from hip to ankle
    D = C - A
    far = min(np.linalg.norm(D), THIGH + SHIN - 0.004)
    D = unit(D)
    C = A + D * far
    k = (THIGH ** 2 - SHIN ** 2 + far ** 2) / (2 * far)
    B = A + D * k + unit(np.cross(side, D)) * math.sqrt(max(THIGH ** 2 - k ** 2, 0.0))
    # the thigh: a long shell of scales, wide at the hip
    line = bend([A, A + (B - A) * 0.5 + (0.05, 0, 0.02), B], 60)
    q = np.linspace(0, 1, 60)
    path = lambda u: np.stack([np.interp(u, q, line[:, k]) for k in range(3)], -1)
    ra = curve({0.0: 0.27, 0.25: 0.30, 0.6: 0.19, 0.85: 0.115, 1.0: 0.10})
    rb = curve({0.0: 0.36, 0.25: 0.40, 0.6: 0.24, 0.85: 0.135, 1.0: 0.115})
    front = np.cross(unit(B - A), side)
    thigh = egg(path, ra, rb, 2.1, up=front)
    u, v = np.meshgrid(np.linspace(0.02, 0.98, 30), np.linspace(0, 2, 41)[:-1], indexing="ij")
    X, N, _, _ = thigh.frame(u, v)
    st.add("leg", "dark", X - N * 0.012, Q.grid(*u.shape, True))
    rows, s, i = [], 0.03, 0
    L = np.linalg.norm(B - A)
    while s < 0.86:
        r = float(ra(s) + rb(s)) / 2
        half = max(0.36 * r, 0.050)
        m = max(int(round(math.tau * r / (half * 1.72))), 7)
        rows.append((s, (np.arange(m) + 0.5 * (i % 2)) * 2 / m, half * 3.1, half))
        s += half * 1.45 / L
        i += 1
    scales(st, "leg", thigh, rows, "shell", lift=(0.008, 0.032), keel=0.006, thick=0.012)
    joint(st, "leg", A + side * 0.10, side, 0.25, 0.22)
    joint(st, "leg", B, side, 0.150, 0.150)
    # the shin: a bare strut, plates down its front, rams and hoses behind
    d = unit(C - B)
    f = unit(np.cross(d, side))
    q = np.linspace(0.06, 0.94, 24)[:, None]
    tube(st, "leg", "mech", B + (C - B) * q, 0.086 + 0.02 * np.abs(q[:, 0] * 2 - 1) ** 3, 24, flat=1.35, up=f)
    LS = np.linalg.norm(C - B)
    n = 11
    for i in range(n):
        t0 = 0.10 + 0.78 * i / n
        a, w = np.meshgrid(spread_(5), np.linspace(-1, 1, 11), indexing="ij")
        th = w * 1.25
        r = 0.128 + 0.012 * (1 - w ** 2) + 0.020 * a + 0.012 * np.exp(-(w * 4) ** 2)
        X = B + (C - B) * (t0 + a * 0.78 / n * 1.55 + 0.012 * (1 - w ** 2) * a)[..., None] + side * (r * np.sin(th) * 0.86)[..., None] + f * (r * np.cos(th))[..., None]
        nn = unit(np.cross(np.gradient(X, axis=0), np.gradient(X, axis=1)))
        nn *= np.sign((nn * (X - B - (C - B) * (t0 + a * 0.1)[..., None])).sum(-1, keepdims=True))
        plate(st, "leg", "shell", X, nn, 0.014, 0.004, uv=np.stack([a * 0.2, w * 0.1, np.maximum(a ** 5, np.abs(w) ** 5)], -1))
    for x in (0.062, -0.062):
        ram(st, "leg", B + d * 0.10 - f * 0.175 + side * x * 1.2, C - d * 0.16 - f * 0.120 + side * x * 1.2, 0.037, 0.6, up=f)
    hose(st, "leg", [B - f * 0.12 + side * 0.11, B + d * LS * 0.35 - f * 0.17 + side * 0.12, C - d * 0.2 - f * 0.09 + side * 0.08], 0.015, ribs=0.022, n=400)
    hose(st, "leg", [B - f * 0.12 - side * 0.11, B + d * LS * 0.4 - f * 0.18 - side * 0.12, C - d * 0.2 - f * 0.09 - side * 0.08], 0.013, n=60)
    spur = B - f * 0.10
    tube(st, "leg", "steel", bend([spur, spur - f * 0.13 - d * 0.04, spur - f * 0.24 - d * 0.16], 16), np.linspace(0.045, 0.004, 16), 14)
    # the foot: three toes ahead, one behind, each of three bones, then a talon
    turned(st, "leg", "mech", C - side * 0.13, side, [(0.0, 0.0), (0.085, 0.0), (0.105, 0.02), (0.105, 0.24), (0.085, 0.26), (0.0, 0.26)], 40)
    t = math.radians(toes)
    ahead, floor = np.array([0.0, -math.cos(t), -math.sin(t)]), np.array([0.0, -math.sin(t), math.cos(t)])             # floor: up, for the foot
    for k, (a, long, big) in enumerate(((0, 1.0, 1.0), (30, 0.84, 0.92), (-30, 0.84, 0.92), (180, 0.60, 0.95))):
        a = math.radians(a * (1 - 0.72 * close if a != 180 else 1))
        way = ahead * math.cos(a) + side * math.sin(a)
        if a > 3:
            way = unit(way + floor * 0.0)
        p, ang = C + way * 0.06, 0.32 - 0.9 * close
        joints = [p]
        for b, step in ((0.36, 0.30), (0.33, 0.38), (0.27, 0.40)):
            p = p + (way * math.cos(ang) + floor * math.sin(ang)) * b * long
            joints.append(p)
            ang -= step + 0.75 * close
        J = bend(joints, 40)
        J[:, 2] += flat * (np.maximum(J[:, 2], C[2] - 0.02) - J[:, 2])
        r = np.linspace(0.096, 0.062, 40) * big
        tube(st, "leg", "rubber", J - floor * 0.018, r * 0.92, 16, flat=0.9, up=floor)
        T = unit(np.gradient(J, axis=0))
        across = unit(np.cross(floor, way))
        n = 8
        for i in range(n):
            t0 = 0.03 + 0.90 * i / n
            q, w = np.meshgrid(spread_(4), np.linspace(-1, 1, 9), indexing="ij")
            tt = np.clip(t0 + q * 0.90 / n * 1.5, 0, 1) * 39
            base = np.stack([np.interp(tt, np.arange(40), J[:, c]) for c in range(3)], -1)
            tan = unit(np.stack([np.interp(tt, np.arange(40), T[:, c]) for c in range(3)], -1))
            u_ = np.cross(tan, across)
            rr = np.interp(tt, np.arange(40), r) * (1.10 + 0.16 * q) + 0.008 * np.exp(-(w * 4) ** 2)
            X = base + across * (rr * np.sin(w * 1.35))[..., None] + u_ * (rr * np.cos(w * 1.35))[..., None]
            nn = unit(X - base)
            plate(st, "leg", "shell", X, nn, 0.010, 0.003, uv=np.stack([q * 0.1, w * 0.06, np.maximum(q ** 5, np.abs(w) ** 5)], -1))
        for i in (13, 26):
            turned(st, "leg", "steel", J[i] - across * r[i] * 1.32 - floor * 0.01, across, [(0.0, 0.0), (r[i] * 0.55, 0.0), (r[i] * 0.62, 0.012), (r[i] * 0.62, r[i] * 2.64 - 0.012), (r[i] * 0.55, r[i] * 2.64), (0.0, r[i] * 2.64)], 24, x=T[i])
        e, te = J[-1], T[-1]
        up_ = unit(np.cross(te, across))
        cl = 0.50 * long * big
        claw = bend([e - te * 0.05, e + te * cl * 0.34 + up_ * 0.045, e + te * cl * 0.74 - up_ * 0.02, e + te * cl * 0.94 - up_ * cl * 0.46], 30)
        tube(st, "leg", "steel", claw, np.r_[np.linspace(0.068, 0.050, 12), 0.050 * (1 - np.linspace(0.02, 0.97, 18)) ** 0.75] * big, 18, flat=1.25, up=up_, tone=0.75)
    return st


# --------------------------------------------------------------- the guns ---
def gun(st):
    x, z = 0.54, -0.72
    path = lambda s: np.stack([x + 0.05 * (np.asarray(s) - 2.0) * 0.5, Y(s), z - 0.02 * (np.asarray(s) - 2.0)], -1)
    ra = curve({1.35: 0.075, 1.6: 0.115, 2.3: 0.150, 3.2: 0.135, 4.0: 0.05})
    pod = egg(path, ra, lambda s: ra(s) * 1.15, 2.6)
    u, v = np.meshgrid(np.linspace(1.36, 3.98, 40), np.linspace(0, 2, 37)[:-1], indexing="ij")
    X, N, _, _ = pod.frame(u, v)
    st.add("body", "dark", X - N * 0.014, Q.grid(*u.shape, True))
    for j in range(4):
        fr = (1.36, 1.90, 2.52, 3.12, 3.96) if j % 2 else (1.36, 2.20, 2.86, 3.96)
        plates(st, "body", "shell", pod, fr, 0.25 + 0.5 * j, 0.75 + 0.5 * j, rake=0.07, every=0.10, thick=0.016, gap=0.004)
    d = unit(path(1.3) - path(1.5))
    p = path(1.40)
    turned(st, "body", "mech", p, d, [(0.0, 0.0), (0.066, 0.0), (0.070, 0.10), (0.060, 0.13), (0.060, 0.30), (0.052, 0.33), (0.045, 0.36), (0.040, 1.05), (0.040, 1.06), (0.0, 1.07)], 40)
    for i in range(9):
        turned(st, "body", "steel", p + d * (0.40 + 0.052 * i), d, [(0.040, 0.0), (0.056, 0.006), (0.056, 0.022), (0.040, 0.028)], 40)
    turned(st, "body", "steel", p + d * 1.02, d, [(0.038, 0.0), (0.058, 0.02), (0.060, 0.20), (0.052, 0.27), (0.034, 0.275), (0.030, 0.22), (0.028, 0.06)], 40)
    turned(st, "body", "ember", p + d * 1.06, d, [(0.029, 0.0), (0.001, 0.002)], 24)


# ------------------------------------------------------------- who flies it ---
def cabin(st):
    """What the glass lets one guess: a tub, a seat, a pilot leaning forward, a few lights."""
    c = lambda x, s, z: np.array([x, Y(s), z])
    u, v = np.meshgrid(np.linspace(1.0, 2.9, 20), np.linspace(0.84, 3.16, 40), indexing="ij")
    P, N, _, _ = BODY.frame(u, v)
    st.add("cabin", "rubber", P - N * 0.10, Q.grid(*u.shape))
    seat = [c(0, 2.10, -0.40), c(0, 2.42, -0.36), c(0, 2.62, 0.0), c(0, 2.72, 0.42)]
    tube(st, "cabin", "rubber", bend(seat, 24), np.linspace(0.24, 0.17, 24), 20, flat=0.35, up=(0, -1, 1))
    tube(st, "cabin", "cloth", bend([c(0, 2.34, -0.24), c(0, 2.36, 0.02), c(0, 2.24, 0.24)], 20), np.r_[np.linspace(0.17, 0.22, 14), np.linspace(0.21, 0.09, 6)], 24, flat=0.72, up=(0, -1, 0))
    h = c(0, 2.14, 0.41)
    a, b = np.meshgrid(np.linspace(0.02, math.pi - 0.02, 20), np.linspace(0, math.tau, 33)[:-1], indexing="ij")
    st.add("cabin", "bone", h + np.stack([0.125 * np.sin(a) * np.cos(b), 0.155 * np.sin(a) * np.sin(b), 0.150 * np.cos(a)], -1), Q.grid(20, 32, True))
    a, b = np.meshgrid(np.linspace(1.10, 1.85, 10), np.linspace(math.pi * 1.12, math.pi * 1.88, 20), indexing="ij")
    st.add("cabin", "glass", h + np.stack([0.131 * np.sin(a) * np.cos(b), 0.162 * np.sin(a) * np.sin(b), 0.156 * np.cos(a)], -1), Q.grid(10, 20))
    for s in (1, -1):
        tube(st, "cabin", "cloth", bend([c(0.21 * s, 2.28, 0.18), c(0.30 * s, 2.12, -0.06), c(0.24 * s, 1.80, -0.08)], 20), np.linspace(0.075, 0.048, 20), 14)
        tube(st, "cabin", "mech", bend([c(0.24 * s, 1.76, -0.02), c(0.24 * s, 1.72, -0.12), c(0.20 * s, 1.60, -0.34)], 14), 0.020, 10)
        for i in range(7):
            p = c(0.50 * s, 1.55 + 0.12 * i, -0.10 + 0.01 * i)
            turned(st, "cabin", "lamp" if i % 3 else "ember", p, (-0.5 * s, 0, 1), [(0.0, 0.0), (0.014, 0.0), (0.014, 0.008), (0.0, 0.009)], 12)
    q, w = np.meshgrid(np.linspace(0, 1, 6), np.linspace(-1, 1, 16), indexing="ij")
    st.add("cabin", "mech", np.stack([w * 0.34, Y(1.52) - 0.10 * (1 - w ** 2) + 0.02 * q, -0.24 + 0.16 * q], -1), Q.grid(6, 16))
    for x in (-0.2, -0.08, 0.04, 0.16):
        turned(st, "cabin", "lamp", c(x, 1.50, -0.12), (0, 1, 0.2), [(0.0, 0.0), (0.03, 0.0), (0.03, 0.006), (0.0, 0.007)], 16)


def mark(st, part, text, skin, s, v, high, lift=0.0085, side=1, turn=1):
    """Words painted on a skin, read from outside. s: where they are centred; v: the line they stand across; high: metres."""
    import bpy
    cu = bpy.data.curves.new("_t", "FONT")
    cu.body, cu.align_x, cu.align_y, cu.size, cu.resolution_u = text, "CENTER", "CENTER", 1.0, 3
    ob = bpy.data.objects.new("_t", cu)
    me = ob.to_mesh()
    me.calc_loop_triangles()
    X = np.array([p.co[:2] for p in me.vertices])
    T = np.array([t.vertices[:] for t in me.loop_triangles])
    ob.to_mesh_clear()
    bpy.data.objects.remove(ob)
    bpy.data.curves.remove(cu)
    X *= high / 0.72
    A, B, C = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]                                         # each triangle into three quads, so that it can bend
    P = np.stack([A, (A + B) / 2, B, (B + C) / 2, C, (C + A) / 2, (A + B + C) / 3], 1).reshape(-1, 2)
    k = np.arange(len(T))[:, None] * 7
    F = np.concatenate([k + [0, 1, 6, 5], k + [1, 2, 3, 6], k + [6, 3, 4, 5]])
    _, _, du, dv = skin.frame(np.array(float(s)), np.array(float(v)))
    # on the left side one reads towards the tail with the nose to the left; mirrored letters are turned back for the right side
    Q_, N, _, _ = skin.frame(s + side * P[:, 0] / np.linalg.norm(du), v - turn * P[:, 1] / np.linalg.norm(dv))
    st.add(part, "mark", Q_ + N * lift, F)


def marks(side):
    """The paint of one side (drawn on the left; for the right one the letters are written backwards before the mirror)."""
    st = Stock()
    mark(st, "body", "07", BODY, 2.86, 0.875, 0.200, side=side)
    mark(st, "body", "OCRANE", BODY, 2.30, 1.115, 0.060, side=side)
    mark(st, "body", "VERRIÈRE", BODY, 1.62, 0.905, 0.030, side=side)
    mark(st, "body", "BRAISE", POD, 4.62, 0.500, 0.070, side=side)
    mark(st, "body", "NE PAS APPROCHER", POD, 5.36, 0.400, 0.034, side=side)
    mark(st, "body", "III", POD, 7.62, 0.500, 0.110, side=side)
    return st


def build(pose=FLIGHT, right=None):
    """The whole craft; `right`: another pose for the right wing (it banks)."""
    st = Stock()
    middle = Stock()
    body(middle)
    cabin(middle)
    half = Stock()
    for f in (head, torso, turbine, gun):
        f(half)
    st.take(middle)
    st.take(half)
    other = Stock()                                                                    # the scales of the back and of the belly already lie on both sides
    other.heaps = {k: h for k, h in half.heaps.items() if k[0] not in ("back", "belly")}
    st.take(other, mirror=True, rename=lambda p: "fan_R" if p == "fan" else p)
    st.take(marks(1))
    st.take(marks(-1), mirror=True)
    for name, make in (("L", pose), ("R", right or pose)):
        for piece in (wing(make), leg(make), tail(make)):
            st.take(piece, mirror=name == "R", rename=lambda p, n=name: f"{p}_{n}")
    return st


MUZZLE = np.array([0.496, float(Y(0.12)), -0.703])                                         # the mouth of the left gun
FAN = np.array([float(NX(4.82)), float(Y(4.82)), float(NZ(4.82))])                      # the hub of the left turbine's blades
