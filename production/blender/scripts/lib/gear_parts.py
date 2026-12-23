"""Machinery of the ornithopter: wing drive and hinges, jet pods, tail fins."""
from __future__ import annotations

import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon, box as rect

import thopter_plan as P
from hull_parts import SCREW, screws, stamp
from parts import Part, actuator, bolt, collar, hose, largest, lathe, plate, ribbon, ring_of, rod, sheet, soften, spline, tube, unit
from skin import Chart

rng = np.random.default_rng(21)


def at(q):
    """(s, x, z) of the plan -> craft axes."""
    q = np.asarray(q, float)
    return np.stack([q[..., 1], q[..., 0] - P.CG, q[..., 2]], -1)


def loft(rings, mat="metal", tone=0.5, caps=True):
    """Skin over closed sections with the same number of points."""
    R = np.asarray(rings, float)
    n, m = R.shape[:2]
    du = np.gradient(R, axis=0)
    dt = np.roll(R, -1, 1) - np.roll(R, 1, 1)
    N = unit(np.cross(dt, du))
    c = R.mean(1, keepdims=True)
    s = np.sign(np.sum(N * (R - c)))
    i, j = np.meshgrid(np.arange(n - 1), np.arange(m), indexing="ij")
    j2 = (j + 1) % m
    Q = np.stack([i * m + j, i * m + j2, (i + 1) * m + j2, (i + 1) * m + j], -1).reshape(-1, 4)
    out = [Part(R.reshape(-1, 3), (N * s).reshape(-1, 3), None, Q if s > 0 else Q[:, ::-1], mat, tone=tone)]
    if caps:
        for k, d in ((0, -1), (n - 1, 1)):
            nrm = unit(c[k, 0] - c[k - d, 0])
            t = np.stack([np.zeros(m, int), np.arange(1, m + 1), np.arange(1, m + 1) % m + 1], 1)
            v = np.vstack([c[k], R[k]])
            a = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]]).sum(0)
            out.append(Part(v, np.tile(nrm, (m + 1, 1)), t if np.dot(a, nrm) > 0 else t[:, ::-1], None, mat, tone=tone))
    return Part.join(out)


def oval(center, x, y, a, b, n=36, e=2.4):
    """Rounded section: half axes a along x, b along y."""
    t = np.linspace(0, 2 * np.pi, n, endpoint=False)
    c, s = np.cos(t), np.sin(t)
    p = np.abs(c) ** (2 / e) * np.sign(c) * a, np.abs(s) ** (2 / e) * np.sign(s) * b
    return np.asarray(center, float) + np.outer(p[0], x) + np.outer(p[1], y)


# ------------------------------------------------------------------------- wing hinge and drive
# axes of these pieces: those of the wing (x span, y back, z up), origin on the beating hinge
# they are drawn for hinges of the first size, then grown by P.GEAR
K = P.GEAR
ARM, CRANK, ROD, SHAFT = P.ARM / K, P.CRANK / K, P.ROD / K, (P.SHAFT[0] / K, P.SHAFT[1] / K)
FOLD, PITCH = P.FOLD_AT / K, (0.36, P.PITCH_AT / K)                    # fold hinge, bearing where the wing turns on itself


def lever(l0, l1, r0, r1, depth, holes=2, mat="frame", waist=0.62):
    """Forged link between two pins on the x axis."""
    a, b = Point(l0, 0).buffer(r0, quad_segs=10), Point(l1, 0).buffer(r1, quad_segs=10)
    x = np.linspace(l0, l1, 12)
    w = np.interp(x, [l0, (l0 + l1) / 2, l1], [r0 * 0.86, waist * (r0 + r1) / 2, r1 * 0.86])
    g = shapely.unary_union([a, b, Polygon(np.r_[np.c_[x, w], np.c_[x, -w][::-1]])])
    g = soften(g, 0.01)
    for q, r in ((l0, r0 * 0.46), (l1, r1 * 0.46)):
        g = g.difference(Point(q, 0).buffer(r, quad_segs=10))
    if holes:
        for t in (np.arange(holes) + 1) / (holes + 1):
            q = l0 + r0 + (l1 - r1 - l0 - r0) * t
            g = g.difference(Point(q, 0).buffer(waist * 0.30 * (r0 + r1), quad_segs=8))
    return plate(largest(g), depth, 0.0035, mat, step=0.03)


def arm():
    """What beats with the wing: trunnion, inner arm to the rod, fold hinge."""
    out = []
    y = (0, 1, 0)
    out.append(lathe([(0, -0.30), (0.052, -0.30), (0.052, -0.17), (0.085, -0.165), (0.105, -0.12), (0.105, 0.12), (0.085, 0.165), (0.052, 0.17), (0.052, 0.30), (0, 0.30)], 40, 0.004, "steel").move(z=y))
    out.append(ring_of(bolt(0.012), 8, 0.079).move((0, 0.166, 0), z=y))
    out.append(ring_of(bolt(0.012), 8, 0.079).move((0, -0.166, 0), z=(0, -1, 0)))
    for d in (-0.075, 0.075):                                          # two cheeks run inboard to the rod's pin
        out.append(lever(-ARM, 0.0, 0.062, 0.115, 0.036, 2).move((0, d, 0), x=(1, 0, 0), z=(0, -1, 0)))
    out.append(rod((-ARM, -0.115, 0), (-ARM, 0.115, 0), 0.028, 24, "chrome"))
    for d in (-1, 1):
        out.append(bolt(0.024, 0.014).move((-ARM, 0.115 * d, 0), z=(0, d, 0)))
    # outboard: a fork that carries the fold hinge's vertical pin
    for z in (-0.088, 0.088):
        g = Polygon([(0.03, -0.13), (0.16, -0.125), (0.24, -0.09), (0.34, -0.075), (0.36, 0), (0.34, 0.075), (0.24, 0.09), (0.16, 0.125), (0.03, 0.13)])
        g = soften(g, 0.02).difference(Point(FOLD, 0).buffer(0.034, quad_segs=10)).difference(Point(0.145, 0.055).buffer(0.020)).difference(Point(0.145, -0.055).buffer(0.020))
        out.append(plate(largest(g), 0.034, 0.004, "frame", step=0.03).move((0, 0, z)))
    out.append(rod((FOLD, 0, -0.135), (FOLD, 0, 0.135), 0.033, 28, "chrome"))
    for d in (-1, 1):
        out.append(lathe([(0, 0), (0.050, 0), (0.050, 0.014), (0.036, 0.018), (0, 0.018)], 26, 0.002, "bronze").move((FOLD, 0, 0.106 * d), z=(0, 0, d)))
        out.append(bolt(0.020, 0.012).move((FOLD, 0, 0.128 * d), z=(0, 0, d)))
    out.append(actuator((0.02, 0.150, -0.03), (0.47, 0.158, -0.02), 0.030, 0.60, axis=(0, 0, 1)))     # folds the wing back
    out.append(hose([(0.10, 0.18, 0.0), (0.06, 0.23, 0.05), (-0.05, 0.20, 0.08), (-0.18, 0.10, 0.05)], 0.010))
    out.append(hose([(0.26, 0.18, 0.0), (0.18, 0.25, 0.07), (-0.02, 0.22, 0.11), (-0.18, 0.05, 0.09)], 0.010))
    return Part.join(out).scale(K)


def knuckle():
    """Turns about the fold hinge: carries the bearing in which the wing changes its pitch."""
    out = [collar((FOLD, 0, 0), (0, 0, 1), 0.034, 0.072, 0.138, 0, "steel")]
    y, z = np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
    out.append(loft([oval((u, 0, 0), y, z, a, b, 32, e) for u, a, b, e in ((FOLD + 0.03, .060, .064, 3.0), (FOLD + 0.07, .085, .070, 2.8), (PITCH[0], .125, .110, 2.2), (PITCH[0] + 0.02, .130, .118, 2.0))], "steel"))
    prof = [(0.06, 0.0), (0.134, 0.0), (0.150, 0.012), (0.150, 0.040), (0.137, 0.046), (0.137, 0.194), (0.150, 0.200), (0.150, 0.228), (0.134, 0.240), (0.06, 0.240)]
    out.append(lathe(prof, 56, 0.004, "frame").move((PITCH[0], 0, 0), z=(1, 0, 0)))
    for u in (0.026, 0.214):
        out.append(ring_of(lathe([(0, 0), (0.010, 0), (0.010, 0.007), (0, 0.007)], 8, 0.001, "steel").move((0, 0, 0), z=(1, 0, 0)), 14, 0.150).move((PITCH[0] + u, 0, 0), z=(1, 0, 0)))
    for k in range(6):                                                 # cooling fins
        out.append(lathe([(0.134, 0), (0.158, 0.002), (0.158, 0.008), (0.134, 0.010)], 56, 0.001, "metal").move((PITCH[0] + 0.062 + 0.021 * k, 0, 0), z=(1, 0, 0)))
    out.append(actuator((FOLD + 0.03, -0.085, 0.085), (PITCH[1] + 0.13, -0.120, 0.150), 0.024, 0.55, axis=(0, 1, 0)))
    return Part.join(out).scale(K)


def palm(which, plan):
    """Turns in the bearing: the casting from which the spars spread."""
    out = [lathe([(0, 0), (0.104, 0), (0.104, 0.05), (0, 0.05)], 44, 0.004, "chrome").move((PITCH[1] - 0.03, 0, 0), z=(1, 0, 0))]
    y, z = np.array([0, 1.0, 0]), np.array([0, 0, 1.0])
    u1 = P.ROOT * plan["length"]
    y0, y1 = float(plan["lead"](u1)) / K, float(plan["trail"](u1)) / K
    u1 = u1 / K
    sec = [(PITCH[1] + 0.015, 0, .118, .118, 2.0), (PITCH[1] + 0.045, 0, .118, .118, 2.0), (PITCH[1] + 0.07, 0, .098, .098, 2.0),
           (u1 - 0.09, (y0 + y1) / 2 * 0.4, .105, .086, 2.2), (u1 + 0.02, (y0 + y1) / 2 * 0.8, (y1 - y0) / 2 + .03, .072, 2.6), (u1 + 0.14, (y0 + y1) / 2 + 0.01, (y1 - y0) / 2 + .055, .050, 3.0), (u1 + 0.22, (y0 + y1) / 2 + 0.025, (y1 - y0) / 2 + .060, .028, 3.2)]
    k = spline([(a, b, c) for a, b, c, _, _ in sec], 26)
    d = spline([(a, h, e) for a, _, _, h, e in sec], 26)
    out.append(loft([oval((p[0], p[1], 0), y, z, p[2], q[1], 40, q[2]) for p, q in zip(k, d)], "steel"))
    out.append(ring_of(bolt(0.013), 10, 0.100).move((PITCH[1] + 0.047, 0, 0), z=(1, 0, 0)))
    horn = Polygon([(-0.045, 0.0), (0.045, 0.0), (0.030, 0.075), (0.022, 0.10), (-0.022, 0.10), (-0.030, 0.075)])
    for dx in (-0.018, 0.018):                                         # horn pulled by the pitch ram
        out.append(plate(soften(horn, 0.008).difference(Point(0, 0.078).buffer(0.010)), 0.012, 0.002, "frame", step=0.03).move((PITCH[1] + 0.13, -0.120 + dx, 0.072), x=(1, 0, 0), z=(0, -1, 0)))
    for s in (-1, 1):                                                  # stiffening ribs on the casting
        for b in (-0.055, 0.02, 0.085):
            q = np.array([(PITCH[1] + 0.09, b * 0.7, s * 0.085), (u1 - 0.02, b * 1.1 + 0.02, s * 0.080), (u1 + 0.10, b * 1.7 + 0.05, s * 0.058), (u1 + 0.20, b * 2.0 + 0.06, s * 0.032)])
            out.append(tube(spline(q, 14), np.linspace(0.013, 0.005, 14), 8, "steel"))
    return Part.join(out).scale(K)


def crank():
    """Origin on the shaft, axis along y: disc, pin, counterweight. Turns with the motor."""
    g = Point(0, 0).buffer(0.30, quad_segs=24)
    for a in np.radians((60, 120, 180, 240, 300)):
        g = g.difference(Point(0.185 * np.cos(a), 0.185 * np.sin(a)).buffer(0.052, quad_segs=10))
    out = [plate(g, 0.040, 0.005, "frame", step=0.04).move(z=(0, -1, 0), x=(1, 0, 0))]
    w = Polygon([(0.30 * np.cos(a), 0.30 * np.sin(a)) for a in np.radians(np.linspace(125, 235, 24))] + [(0.215 * np.cos(a), 0.215 * np.sin(a)) for a in np.radians(np.linspace(235, 125, 24))])
    for d in (-0.040, 0.040):
        out.append(plate(w, 0.034, 0.005, "bronze", step=0.05).move((0, d, 0), z=(0, -1, 0), x=(1, 0, 0)))
    out.append(rod((CRANK, -0.07, 0), (CRANK, 0.07, 0), 0.034, 24, "chrome"))
    out.append(lathe([(0, -0.10), (0.075, -0.10), (0.075, 0.10), (0, 0.10)], 32, 0.005, "steel").move(z=(0, 1, 0)))
    return Part.join(out).scale(K)


def conrod():
    """From the crank's pin (origin) to the arm's pin at x = ROD."""
    out = [lever(0, ROD, 0.070, 0.058, 0.042, 3, "steel", 0.50).move(z=(0, -1, 0), x=(1, 0, 0))]
    for q, r in ((0, 0.070), (ROD, 0.058)):
        out.append(lathe([(0.034, -0.030), (0.047, -0.030), (0.047, 0.030), (0.034, 0.030)], 28, 0.002, "bronze").move((q, 0, 0), z=(0, 1, 0)))
        for s in (-1, 1):
            out.append(bolt(0.010).move((q - 0.0, 0.022 * s, r * 0.80), z=(0, s, 0)))
    return Part.join(out).scale(K)


def motor(which):
    """Fixed to the frame: motor drum behind the crank, bearing blocks of the beating hinge, dark well behind them."""
    h = np.zeros(3)
    c = h + (SHAFT[0], 0, SHAFT[1])
    out = []
    y = (0, 1.0, 0)
    prof = [(0, 0.10), (0.16, 0.10), (0.20, 0.12), (0.27, 0.13), (0.27, 0.16)] + [(r, 0.17 + 0.028 * i + d) for i in range(9) for r, d in ((0.24, 0.0), (0.24, 0.012), (0.27, 0.014), (0.27, 0.026))] + [(0.25, 0.44), (0.20, 0.47), (0.10, 0.50), (0, 0.50)]
    out.append(lathe(prof, 48, 0.003, "metal").move(c, z=y, x=(1, 0, 0)))
    for d in (-0.215, 0.215):                                          # bearings of the hinge, on webs that go down to the frame
        out.append(collar(h + (0, d, 0), y, 0.054, 0.115, 0.060, 8, "steel"))
        g = Polygon([(-0.10, 0.02), (0.10, 0.02), (0.10, -0.12), (0.02, -0.42), (-0.55, -0.60), (-0.62, -0.42), (-0.24, -0.20)]).difference(Point(0, 0).buffer(0.112, quad_segs=12))
        for q, r in (((-0.14, -0.27), 0.055), ((-0.34, -0.42), 0.050), ((-0.03, -0.24), 0.035)):
            g = largest(g).difference(Point(q).buffer(r, quad_segs=10))
        out.append(plate(soften(largest(g), 0.012), 0.024, 0.003, "frame", step=0.04).move(h + (0, d, 0), x=(1, 0, 0), z=(0, -1, 0)))
    for k in range(4):                                                 # pipes and looms in the well
        q = h + np.array([(-0.55, -0.30 + 0.03 * k, -0.08 - 0.05 * k), (-0.40, -0.05, -0.16 - 0.05 * k), (-0.42, 0.22, -0.13 - 0.05 * k), (-0.60, 0.36, -0.05 - 0.05 * k)])
        out.append(tube(spline(q, 24), 0.011 + 0.004 * (k % 2), 10, "bronze" if k % 2 else "rubber"))
    return Part.join(out).scale(K).move(at(P.WINGS[which]["hinge"]))


# ------------------------------------------------------------------------- jet pods
NOZZLE = 2.79                                                          # where the exhaust leaves the pod, before it is grown


def _inside_out(p):
    p.faces = [(m, t[:, ::-1], q[:, ::-1]) for m, t, q in p.faces]
    p.n = -p.n
    return p


def pod(p):
    """From the pod's own axes (y backwards along it) to the left side of the craft."""
    return p.scale(P.JET["scale"]).move(at((P.JET["s"], P.JET["x"], P.JET["z"])))


def jet():
    """Nacelle in panels under a hood of armour, its lip, its spinner, its petals, three strakes, and the pylon."""
    r = P.JET["r"]
    prof = spline([(-0.6, 0.94 * r), (0.0, 0.94 * r), (0.25, 1.02 * r), (0.8, 1.06 * r), (1.45, 1.04 * r), (2.0, 0.93 * r), (2.36, 0.80 * r)], 70)
    R = lambda t: np.interp(t, prof[:, 0], prof[:, 1])
    ch = Chart(lambda t, a: np.stack([R(t) * np.sin(a / r), np.asarray(t, float), R(t) * np.cos(a / r)], -1))
    ch.sense = lambda p: p * (1, 0, 1)
    out, pins = [], []
    C = 2 * np.pi * r
    for (a, b), n, o in (((0.03, 0.62), 3, 0.1), ((0.62, 1.42), 4, 0.35), ((1.42, 2.02), 4, 0.0), ((2.02, 2.34), 3, 0.2)):
        for k in range(n):
            g = rect(a, (k + o) * C / n, b, (k + 1 + o) * C / n)
            p = sheet(ch, g, 0.007, 0.02, 0.004, 0.02, 0, h=0.08, tone=rng.uniform(), mat="titan" if a > 2 else "paint")
            p.marks["heat"] = np.clip((p.v[:, 1] - 1.35) / 1.0, 0, 1)
            out.append(p)
            pins.append(screws(ch, p, 0.018, 0.09))
    # hood: a thick plate cut on the slant, that goes on past the lip like the peak of a helmet
    hood = Polygon([(-0.30, 0), (0.10, -0.245 * C), (0.86, -0.185 * C), (1.16, 0), (0.86, 0.185 * C), (0.10, 0.245 * C)])
    p = sheet(ch, hood, 0, 0.012, 0.009, 0.040, 0.030, h=0.05, tone=0.35, mat="armour", step=0.03, folds=[[(-1, 0), (2, 0)]])
    out.append(p)
    pins.append(screws(ch, p, 0.030, 0.105))
    pos, nrm = (np.concatenate([q[i] for q in pins]) for i in (0, 1))
    out.append(stamp(SCREW, pos, nrm, size=0.8))
    # strakes: three blades along the back of the pod
    for a, k in ((52, 1.0), (128, 0.85), (-38, 0.8)):
        d = np.array([np.sin(np.radians(a)), 0, np.cos(np.radians(a))])
        e = np.cross(d, (0, 1.0, 0))
        t = np.linspace(0, 1, 12)
        y = 0.95 + 1.42 * t
        h = 0.215 * k * t ** 1.5 * np.interp(t, [0, .92, 1], [1, 1, .55])
        foot = np.stack([d * (R(q) - 0.015) + (0, q, 0) for q in y])
        tip = foot + np.outer(h + 0.02, d)
        w = np.outer(0.015 * (1 - 0.3 * t), e)
        q = ribbon(np.stack([foot - w * 1.4, tip - w * 0.35, tip + w * 0.35, foot + w * 1.4], 1), "armour", 0.35)
        c = np.stack([d * (R(1.7) + 0.05) + (0, 1.7, 0)])
        if np.sum(q.n * (q.v - c) * np.abs(e)) < 0:
            q = ribbon(np.stack([foot - w * 1.4, tip - w * 0.35, tip + w * 0.35, foot + w * 1.4], 1)[:, ::-1], "armour", 0.35)
        out.append(q)
    lip = [(0.70 * r, 0.42), (0.74 * r, 0.10), (0.78 * r, 0.0), (0.86 * r, -0.045), (0.94 * r, -0.02), (0.965 * r, 0.03)]
    out.append(_inside_out(lathe(lip[::-1], 64, 0.0, "steel").move(z=(0, 1, 0))))
    out.append(_inside_out(lathe([(0.10 * r, 0.36), (0.66 * r, 0.36)], 48, 0, "inside").move(z=(0, 1, 0))))
    out.append(lathe([(0.0, 0.0), (0.03, -0.012), (0.075, -0.055), (0.105, -0.15), (0.105, -0.30)][::-1], 32, 0, "bronze").move((0, 0.12, 0), z=(0, -1, 0)).paint(tone=0.5))
    blade = []
    for k in range(18):                                                # first stage of the compressor
        a = 2 * np.pi * k / 18
        rr = np.linspace(0.10, 0.70 * r + 0.03, 7)
        tw = np.radians(np.linspace(28, 58, 7))
        ch_ = 0.052
        e = np.stack([np.sin(a) * np.ones(7), np.zeros(7), np.cos(a) * np.ones(7)], 1)
        f = np.array([np.cos(a), 0, -np.sin(a)])
        lo = e * rr[:, None] + (0, 0.27, 0) - np.outer(np.sin(tw), f) * ch_ - np.outer(np.cos(tw), (0, 1, 0)) * ch_
        hi = e * rr[:, None] + (0, 0.27, 0) + np.outer(np.sin(tw), f) * ch_ + np.outer(np.cos(tw), (0, 1, 0)) * ch_
        V = np.concatenate([lo, hi])
        n = unit(np.cross(hi - lo, np.gradient(lo, axis=0)))
        i = np.arange(6)
        blade.append(Part(V, np.concatenate([n, n]), None, np.stack([i, i + 1, i + 8, i + 7], 1), "steel"))
    out.append(blade)
    for k in range(12):                                                # petals of the nozzle
        a = np.radians(360 * (k + np.array([0.03, 0.97])) / 12)
        t = np.linspace(2.35, NOZZLE, 8)
        rad = np.interp(t, [2.35, NOZZLE], [0.80 * r, 0.56 * r])
        g = np.linspace(a[0], a[1], 5)
        for off, sg in ((0.0, 1), (-0.012, -1)):
            T_, G_ = np.meshgrid(t, g, indexing="ij")
            RR = np.interp(T_, t, rad) + off + 0.010 * (1 - (2 * (G_ - a[0]) / (a[1] - a[0]) - 1) ** 2)
            V = np.stack([RR * np.sin(G_), T_, RR * np.cos(G_)], -1)
            n = unit(np.stack([np.sin(G_), 0.28 * np.ones_like(G_), np.cos(G_)], -1)) * sg
            i, j = np.meshgrid(np.arange(7), np.arange(4), indexing="ij")
            q = np.stack([i * 5 + j, i * 5 + j + 1, (i + 1) * 5 + j + 1, (i + 1) * 5 + j], -1).reshape(-1, 4)
            f0 = np.cross(V.reshape(-1, 3)[q[0, 1]] - V.reshape(-1, 3)[q[0, 0]], V.reshape(-1, 3)[q[0, 3]] - V.reshape(-1, 3)[q[0, 0]])
            if np.dot(f0, n[0, 0]) < 0:
                q = q[:, ::-1]
            out.append(Part(V.reshape(-1, 3), n.reshape(-1, 3), None, q, "titan", np.c_[(G_ * r).ravel(), T_.ravel()], tone=rng.uniform(), heat=np.interp(T_, [2.35, NOZZLE], [0.75, 1.0]).ravel()))
        m = np.radians(360 * (k + 0.5) / 12)                            # each petal is pulled by its own small ram
        d = np.array([np.sin(m), 0, np.cos(m)])
        out.append(rod(d * 0.835 * r + (0, 2.27, 0), d * 0.735 * r + (0, 2.60, 0), 0.0075, 10, "chrome"))
        out.append(rod(d * 0.855 * r + (0, 2.14, 0), d * 0.835 * r + (0, 2.30, 0), 0.0125, 12, "steel"))
    out.append(lathe([(0.0, 0), (0.10, 0.01), (0.09, 0.16), (0.045, 0.34), (0.0, 0.40)], 32, 0, "titan", heat=([0, 0.4], [0.9, 1.0])).move((0, 2.32, 0), z=(0, 1, 0)))
    out = [pod(Part.join(out))]
    # pylon: a short thick wing between hull and pod
    root = []
    s0 = P.JET["s"]
    for t in np.linspace(0, 1, 9):
        s = np.interp(t, [0, 1], [s0 + 0.55, s0 + 0.75])
        chord = np.interp(t, [0, 0.12, 1], [2.30, 2.05, 1.90])
        th = np.interp(t, [0, 0.12, 1], [0.32, 0.21, 0.19])
        x = np.interp(t, [0, 1], [0.70, P.JET["x"] - 0.30])
        z = np.interp(t, [0, 1], [0.30, P.JET["z"] + 0.12])
        a = np.linspace(0, 2 * np.pi, 48, endpoint=False)
        k = 0.5 + 0.5 * np.cos(a)
        y = th * np.sign(np.sin(a)) * np.sqrt(np.clip(1 - k, 0, 1)) * (1.5 * k + 0.35 * np.sqrt(np.clip(k, 0, 1))) * 0.75
        root.append(np.stack([np.full(48, x), s - P.CG + (1 - k) * chord, z + y], -1))
    out.append(loft(root, "paint", 0.55, caps=False))
    return Part.join(out)


def hearth():
    """What burns in the pod: a ring of jets and the hot core around it, seen through the petals. It glows with the thrust."""
    r = P.JET["r"]
    around = lambda p: np.arctan2(p.v[:, 2], p.v[:, 0])
    core = lathe(np.c_[np.linspace(0, 0.74 * r, 40), np.zeros(40)][::-1], 144, 0, "fire").move((0, 2.375, 0), z=(0, -1, 0))
    core = _inside_out(core) if core.n[:, 1].mean() < 0 else core
    q = np.hypot(core.v[:, 0], core.v[:, 2]) / (0.74 * r)
    rings, spokes = 0.5 + 0.5 * np.cos(2 * np.pi * 3.5 * q), np.clip(1 - np.abs(np.sin(6 * around(core))) * q / 0.16, 0, 1)
    core.marks["heat"] = (0.50 + 0.50 * np.maximum(rings ** 2, spokes)) * np.interp(q, [0, 0.8, 1], [1, 0.95, 0.6])
    t = np.linspace(2.38, NOZZLE - 0.02, 24)
    inner = _inside_out(lathe(np.c_[np.interp(t, [2.35, NOZZLE], [0.765 * r, 0.525 * r]), t], 144, 0, "fire").move(z=(0, 1, 0), x=(1, 0, 0)))
    deep = 1 - (inner.v[:, 1] - 2.38) / (NOZZLE - 2.38)                  # 1 against the burner, 0 at the lip
    inner.marks["heat"] = (0.10 + 0.62 * deep ** 1.3) * (0.80 + 0.20 * np.cos(24 * around(inner))) * (0.90 + 0.10 * np.cos(2 * np.pi * 7 * deep))
    return pod(Part.join([core, inner]))


PLUME = 3.1                                                            # length of the flame at full thrust, metres


def plume():
    """The flame: a hollow sheath around a white core. uv: along the flame 0..1, and which of the two."""
    r = P.JET["r"] * P.JET["scale"]
    out = []
    for i, (w, L) in enumerate(((0.515, 1.0), (0.330, 0.62))):
        t = np.linspace(0, 1, 40)
        rad = w * r * np.interp(t, [0, .06, .22, .60, 1], [0.92, 1.06, 1.10, 0.72, 0.02])
        p = lathe(np.c_[rad, t * L * PLUME], 40, 0, "plume").move(z=(0, 1, 0), x=(1, 0, 0))
        p.uv = np.c_[p.v[:, 1] / PLUME, np.full(len(p.v), float(i))]
        out.append(p)
    end = at((P.JET["s"], P.JET["x"], P.JET["z"])) + (0, (NOZZLE - 0.03) * P.JET["scale"], 0)
    return Part.join(out).move(end), end


# ------------------------------------------------------------------------- fins
def fin(name):
    """Thin swept fin: two skins in panels, a bare leading edge."""
    q = at(np.array(P.FINS[name]))
    x = unit(q[1] - q[0])
    n = unit(np.cross(x, q[2] - q[0]))
    y = np.cross(n, x)
    flat = np.stack([(q - q[0]) @ x, (q - q[0]) @ y], 1)
    g = soften(Polygon(flat).buffer(0), 0.05)
    out = []
    border = g.exterior
    for sgn in (1, -1):
        ch = Chart(lambda u, v: q[0] + np.asarray(u)[..., None] * x + np.asarray(v)[..., None] * y + (sgn * 0.046 * np.sqrt(np.clip(shapely.distance(shapely.points(np.asarray(u), np.asarray(v)), border) / 0.20, 0, 1)))[..., None] * n)
        ch.sense = lambda p: np.broadcast_to(n * sgn, p.shape)
        root, tip = (flat[0] + flat[1]) / 2, (flat[2] + flat[3]) / 2
        chord = flat[1] - flat[0]
        end = root + (tip - root) * 0.80                               # the end of the fin is painted
        cuts = [np.array([flat[0] * 0.45 + flat[1] * 0.55, flat[2] * 0.45 + flat[3] * 0.55]), np.array([end - chord * 1.5, end + chord * 1.5])]
        cuts[0] += np.outer((-0.3, 0.3), cuts[0][1] - cuts[0][0])
        for k in shapely.ops.polygonize(shapely.unary_union([g.boundary, *(LineString(c) for c in cuts)])):
            if k.area < 0.004:
                continue
            side = lambda q: chord[0] * (q - end)[1] - chord[1] * (q - end)[0]
            tip = side(np.array(k.centroid.coords[0])) * side(root) < 0
            p = sheet(ch, k, 0.006, 0, 0.002, 0.008, 0.0, h=0.06, tone=rng.uniform(), mat="rust" if tip else "paint", step=0.03)
            out.append(p)
            a, b = screws(ch, p, 0.060, 0.11)
            out.append(stamp(SCREW, a, b))
    ring = np.array(g.exterior.segmentize(0.03).coords)[:-1]
    e = q[0] + ring[:, :1] * x + ring[:, 1:] * y
    e = np.vstack([e, e[:1]])
    out.append(tube(e, 0.0085, 8, "steel", caps=False))
    return Part.join(out)
