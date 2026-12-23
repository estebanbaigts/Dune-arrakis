"""One leg of the ornithopter, built like the leg of a dragonfly.

Hip (turns on the hull), thigh (a channel, spined underneath), shin (two sliding tubes, spined),
foot in three toes that spread the weight on sand, and two claws. Folded, the shin rests inside
the thigh like the blade of a pocket knife and the soles close over it.

Each part is drawn in its own axes: x towards the foot, z up (the back of the leg), y across.
"""
from __future__ import annotations

import numpy as np
from shapely.geometry import Point, Polygon, box as rect

import thopter_plan as P
from gear_parts import loft
from hull_parts import HULL, SCREW
from parts import Part, bolt, box, eye, hose, lathe, largest, plate, ring_of, rod, soften, spline, sweep, tube, unit

X, Y, Z = np.eye(3)
CHEEK = 0.088                 # the two sides of the thigh stand this far from its middle
RAM_Y, RAM_X, HORN = 0.137, 0.30, 0.118                                # the pair of rams that works the knee
SPARE = 0.062                 # folded, the heel stops this far behind the pin of the hip
CLOSE = P.CLOSE
GUIDE = (0.053, 0.049)        # the two guides of the shin: across, above its axis
K = P.LEG_SCALE               # every piece is drawn for a lighter craft, then grown
HIP, SOLE = P.HIP / K, P.SOLE / K
GUIDE_EYE = lathe([(0.0078, -0.010), (0.0128, -0.010), (0.0128, 0.010), (0.0078, 0.010)], 16, 0.001, "bronze")


def shin_folded(which):
    """Length of the shin, pin to pin, once its tubes are pushed in."""
    return (P.LEGS[which]["femur"][0] + SPARE * K) / np.cos(np.radians(180 - CLOSE))


def _taper(path, r0, r1, seg=8, mat="steel", power=1.0):
    t = np.linspace(0, 1, len(path))
    return tube(path, r0 + (r1 - r0) * t ** power, seg, mat)


def quill(at, d, length, r=0.0062, bend=(0, 0, 0)):
    """A spring-steel spine on its rubber foot."""
    at, d = np.asarray(at, float), unit(np.asarray(d, float))
    t = np.linspace(0, 1, 9)[:, None]
    p = at + d * length * t + np.asarray(bend, float) * length * t ** 2
    return [_taper(p, r, 0.0012, 7, "steel"), lathe([(0.0135, -0.004), (0.0125, 0.010), (0.0080, 0.022), (0.0, 0.022)], 12, 0.001, "rubber").move(at, z=d)]


# ------------------------------------------------------------------------- hip
def hip(f):
    """What stays on the hull: a fairing that follows it, a crown gear. In craft axes."""
    a, base = f["turret"], f["base"]
    x = unit(np.cross(f["pin"], a))
    y = np.cross(a, x)
    t = np.linspace(0, 2 * np.pi, 56, endpoint=False)
    c, s = np.cos(t)[:, None], np.sin(t)[:, None]

    def on_hull(r):
        p = base + r * (x * c + y * s)
        lo, hi = np.full(56, -0.35), np.full(56, 0.35)
        for _ in range(26):
            m = (lo + hi) / 2
            o = HULL.outside(p + a * m[:, None]) > 0
            lo, hi = np.where(o, lo, m), np.where(o, m, hi)
        return p + a * lo[:, None]

    ring = lambda r, h: base + K * r * (x * c + y * s) + a * K * h
    g0, g1 = on_hull(0.262 * K), on_hull(0.250 * K)
    out = [loft([g0 - a * 0.04, g0 + a * 0.012, g1 + a * 0.024, 0.55 * (g1 + a * 0.024) + 0.45 * ring(0.205, 0.045), ring(0.205, 0.050), ring(0.196, 0.058), ring(0.10, 0.058)], "armour", 0.45)]
    for k in range(0, 56, 4):
        out.append(SCREW.scale(1.3).move(on_hull(0.256 * K)[k] + a * 0.018, z=a))
    crown = [lathe([(0.176, 0.050), (0.176, 0.078), (0.10, 0.078)], 56, 0.002, "steel")]
    tooth = box((0.020, 0.013, 0.024), 0.002, "steel")
    crown.append(ring_of(tooth, 40, 0.181).move((0, 0, 0.066)))
    out.append(Part.join(crown).scale(K).move(base, z=a, x=x))
    return Part.join(out)


def coxa(f):
    """Turns on the crown gear and holds the pin of the thigh between two cheeks. In craft axes."""
    a, base, h = f["turret"], f["base"], HIP
    x = unit(np.cross(f["pin"], a))                                    # across the pin, in the plane of the leg
    out = [lathe([(0.168, 0.081), (0.168, 0.098), (0.150, 0.106), (0.136, 0.128), (0.128, 0.150), (0, 0.150)], 52, 0.003, "frame"),
           ring_of(bolt(0.010), 10, 0.158).move((0, 0, 0.098)),
           lathe([(0.172, 0.083), (0.176, 0.086), (0.176, 0.093), (0.172, 0.096)], 52, 0.001, "bronze")]
    g = Polygon([(-0.120, 0.105), (0.120, 0.105), (0.095, 0.17), (0.070, h), (-0.070, h), (-0.095, 0.17)]).union(Point(0, h).buffer(0.074, quad_segs=14))
    g = soften(g, 0.012).difference(Point(0, h).buffer(0.040)).difference(soften(Polygon([(-0.052, 0.135), (0.052, 0.135), (0.026, 0.180), (-0.026, 0.180)]), 0.008))
    for d in (-1, 1):
        out.append(plate(largest(g), 0.026, 0.004, "frame", step=0.022).move((0, 0.1235 * d, 0), x=X, y=Z, z=-Y))
        out.append(rod((0, 0.110 * d, h), (0, 0.172 * d, h), 0.041, 26, "chrome"))
        out.append(lathe([(0, 0), (0.066, 0), (0.066, 0.012), (0.048, 0.020), (0, 0.020)], 30, 0.002, "bronze").move((0, 0.138 * d, h), z=Y * d))
        out.append(ring_of(bolt(0.007), 6, 0.054).move((0, 0.151 * d, h), z=Y * d))
        out.append(bolt(0.022, 0.012).move((0, 0.172 * d, h), z=Y * d))
    out.append(rod((0, -0.12, h), (0, 0.12, h), 0.034, 24, "chrome"))
    for k, d in ((-0.074, 1), (0.074, 1), (-0.074, -1), (0.074, -1)):  # tendons that come down to the wheels of the thigh
        out.append(rod((k, 0.196 * d, h), (k * 1.25, 0.165 * d, 0.105), 0.0042, 8, "steel"))
        out.append(lathe([(0.011, -0.012), (0.011, 0.018), (0.006, 0.024), (0, 0.024)], 12, 0.001, "bronze").move((k * 1.25, 0.165 * d, 0.100)))
    out.append(hose([(-0.13, 0.05, 0.10), (-0.17, 0.05, 0.19), (-0.10, 0.03, 0.295), (-0.01, 0.03, 0.317), (0.05, 0.02, 0.314)], 0.0085))
    out.append(hose([(-0.13, -0.05, 0.10), (-0.18, -0.05, 0.20), (-0.11, -0.03, 0.300), (-0.01, -0.03, 0.318), (0.05, -0.02, 0.312)], 0.0085))
    return Part.join(out).scale(K).move(base, z=a, x=x)


# ------------------------------------------------------------------------- thigh
def _thigh(L):
    top = lambda x: np.interp(x, np.array([0, 0.10, 0.26, 0.60, 0.88, 1]) * L, [0.088, 0.112, 0.128, 0.100, 0.078, 0.070])
    low = lambda x: -np.interp(x, np.array([0, 0.10, 0.26, 0.60, 0.88, 1]) * L, [0.080, 0.092, 0.100, 0.084, 0.070, 0.070])
    return top, low


def femur(L):
    top, low = _thigh(L)
    x = np.linspace(0, L, 60)
    side = Polygon(np.r_[np.c_[x, top(x)], np.c_[x, low(x)][::-1]]).union(Point(0, 0).buffer(0.092, quad_segs=14)).union(Point(L, 0).buffer(0.086, quad_segs=14))
    n = max(int(round(L / 0.135)), 6)                                   # a web of rounded triangles, like the cells of the wing
    k = np.linspace(0.115, L - 0.115, n + 2)
    q = [(a, top(a) - 0.014) if i % 2 else (a, low(a) + 0.014) for i, a in enumerate(k)]
    g = side.difference(Point(0, 0).buffer(0.042)).difference(Point(L, 0).buffer(0.036))
    for i in range(n):
        h = Polygon(q[i:i + 3]).buffer(-0.0125, join_style="mitre").buffer(-0.008).buffer(0.008)
        g = g.difference(h) if not h.is_empty else g
    g = largest(g)
    out = []
    for d in (-1, 1):
        out.append(plate(g, 0.018, 0.0035, "frame", step=0.022).move((0, CHEEK * d, 0), x=X, z=-Y))
        out.append(lathe([(0.050, 0), (0.092, 0), (0.092, 0.006), (0.050, 0.006)], 30, 0.002, "steel").move((0, 0.097 * d, 0), z=Y * d))
        for zf, r in ((top, 0.0085), (low, 0.0085)):                    # rolled edges
            xx = np.linspace(0.05, L - 0.05, 40)
            out.append(tube(np.c_[xx, np.full(40, 0.097 * d), zf(xx) + (-0.006 if zf is top else 0.006)], r, 8, "frame"))
        out.append(lathe([(0.034, 0), (0.034, 0.030), (0.020, 0.036), (0, 0.036)], 22, 0.002, "bronze").move((RAM_X, 0.097 * d, 0), z=Y * d))   # foot of the ram
        out.append(rod((RAM_X, 0.10 * d, 0), (RAM_X, 0.166 * d, 0), 0.0105, 14, "chrome"))
        w = lathe([(0.0, -0.014), (0.080, -0.014), (0.080, -0.009), (0.070, -0.004), (0.070, 0.004), (0.080, 0.009), (0.080, 0.014), (0.0, 0.014)], 40, 0.001, "bronze")
        out.append(w.move((0, 0.196 * d, 0), z=Y * d))                 # wheel of the tendons
        out.append(ring_of(lathe([(0.0125, 0), (0.0125, 0.0155), (0, 0.0155)], 14, 0.0008, "inside"), 6, 0.044).move((0, 0.196 * d, 0), z=Y * d))
        out.append(hose([(0.10, 0.104 * d, 0.075), (0.17, 0.125 * d, 0.070), (0.27, 0.150 * d, 0.052), (RAM_X + 0.055, 0.148 * d, 0.030)], 0.0065))
        s = np.linspace(0.20, L - 0.16, max(int((L - 0.36) / 0.105), 5))
        for i, a in enumerate(s):                                      # spines underneath, longest in the middle
            e = np.sin(np.pi * (i + 0.8) / (len(s) + 0.6))
            out += quill((a, 0.099 * d, low(a) + 0.012), (0.50, 0.66 * d, -0.56), 0.085 + 0.095 * e, bend=(0.16, 0, 0.05))
    for a, zz in q[1:-1:1]:                                            # cross bars tie the two sides together
        if zz > 0:
            out.append(rod((a, -CHEEK, zz), (a, CHEEK, zz), 0.0095, 12, "steel"))
    edge = [(-0.108, -0.026), (-0.108, 0.002), (-0.098, 0.014), (-0.05, 0.024), (0.0, 0.027), (0.05, 0.024), (0.098, 0.014), (0.108, 0.002), (0.108, -0.026)]
    cut = np.linspace(0.105, L - 0.075, 5)
    for i, (a, b) in enumerate(zip(cut[:-1], cut[1:])):                # scales over the back, each one slides under the last
        xx = np.linspace(a - (0.02 if i else 0), b, 18)
        lift = np.linspace(-0.004, 0.006, 18)
        w = np.interp(xx, [0, L], [1.0, 0.94])
        pth = np.c_[xx, np.zeros(18), top(xx) + lift]
        s_ = sweep(pth, np.tile(Y, (18, 1)), np.tile(Z, (18, 1)), edge, False, "paint", 0.35 + 0.15 * (i % 3))
        s_.marks["edge"] = np.minimum(np.tile(np.linspace(0, 0.06, 9), 18), np.repeat(np.minimum(xx - xx[0], xx[-1] - xx), 9))
        out.append(s_)
        out.append(tube(np.array([(b, y, top(b) + 0.006 + z) for y, z in edge[1:-1]]), 0.0042, 6, "frame"))
        for y in (-0.075, 0.075):
            for e in (0.25, 0.75):
                xs = a + (b - a) * e
                out.append(SCREW.move((xs, y, top(xs) + 0.0205), z=unit(np.array([0, np.sign(y) * 0.2, 1]))))
    out.append(rod((L, -0.118, 0), (L, 0.118, 0), 0.034, 26, "chrome"))
    return Part.join(out)


# ------------------------------------------------------------------------- shin
def horn_angle(f):
    """Where the horn of the knee points in the shin's axes, so that its ram pulls well open and closed."""
    a = f["angles"]
    return 100.0 - 0.5 * ((a[1] - a[0]) - CLOSE)


def tibia(L, horn):
    """Upper tube, with the horns of the rams and the spines. Returns the part, and the same with its spines laid flat."""
    rest = [eye(0.076, 0.035, 0.150, "steel").move(z=-Y, x=X)]
    end = L - 0.085
    prof = [(0.034, 0.045), (0.056, 0.060), (0.066, 0.14), (0.0655, 0.30), (0.060, 0.62 * end), (0.057, end - 0.075), (0.066, end - 0.070), (0.066, end - 0.045), (0.060, end - 0.040), (0.060, end - 0.012), (0.045, end)]
    rest.append(lathe(prof, 36, 0.003, "paint_dark").move(z=X, x=Y))
    for a in (0.15, 0.40, 0.66):
        rest.append(lathe([(0.0640, -0.012), (0.0700, -0.009), (0.0700, 0.009), (0.0640, 0.012)], 36, 0.0015, "bronze").move((a * end, 0, 0), z=X, x=Y))
        rest += [GUIDE_EYE.move((a * end, y, GUIDE[1]), z=X, x=Y) for y in (-GUIDE[0], GUIDE[0])]
    c, s = np.cos(np.radians(horn)), np.sin(np.radians(horn))
    g = soften(Point(0, 0).buffer(0.072, quad_segs=12).union(Point(HORN * c, HORN * s).buffer(0.027)).union(Polygon([(-0.060 * s, 0.060 * c), (0.060 * s, -0.060 * c), (HORN * c + 0.022 * s, HORN * s - 0.022 * c), (HORN * c - 0.022 * s, HORN * s + 0.022 * c)])), 0.01)
    g = g.difference(Point(0, 0).buffer(0.033)).difference(Point(HORN * c, HORN * s).buffer(0.0115))
    for d in (-1, 1):
        rest.append(plate(largest(g), 0.018, 0.003, "bronze", step=0.02).move((0, 0.118 * d, 0), x=X, y=Z, z=-Y))
        rest.append(lathe([(0, 0), (0.050, 0), (0.050, 0.010), (0.036, 0.016), (0, 0.016)], 28, 0.002, "steel").move((0, 0.127 * d, 0), z=Y * d))
        rest.append(bolt(0.018, 0.010).move((0, 0.143 * d, 0), z=Y * d))
        rest.append(rod((HORN * c, 0.108 * d, HORN * s), (HORN * c, 0.158 * d, HORN * s), 0.0110, 14, "chrome"))
        rest.append(GUIDE_EYE.move((end - 0.058, GUIDE[0] * d, GUIDE[1]), z=X, x=Y))
    rest.append(hose([(0.10, 0.0, 0.055), (0.22, 0.0, 0.074), (0.45 * end, 0.0, 0.070), (0.60 * end, 0, 0.060)], 0.0065))
    rest = Part.join(rest)
    up, flat = [], []
    s = np.linspace(0.17, end - 0.14, max(int((end - 0.3) / 0.088), 7))
    for i, a in enumerate(s):
        e = 0.115 + 0.115 * np.sin(np.pi * (i + 1.2) / (len(s) + 1.4))
        for d in (-1, 1):
            q = (a, 0.040 * d, -0.036)
            up += quill(q, (0.58, 0.62 * d, -0.53), e, bend=(0.20, 0, 0.08))
            flat += quill((a, 0.046 * d, -0.040), (1.0, 0.045 * d, -0.02), e)
    up, flat = Part.join(up), Part.join(flat)
    a, b = Part.join([rest, up]), Part.join([rest, flat])
    return a, b.v


def shin(S, L):
    """Lower tube, polished, with its two guides and the fork of the heel. S: length out, L: length pushed in."""
    r0 = S - (L - 0.16)
    out = [lathe([(0, r0), (0.043, r0), (0.043, S - 0.055), (0, S - 0.055)], 32, 0.003, "chrome").move(z=X, x=Y),
           lathe([(0.043, S - 0.215), (0.052, S - 0.205), (0.054, S - 0.050), (0.036, S - 0.040), (0, S - 0.040)], 32, 0.002, "paint_dark").move(z=X, x=Y)]
    g = soften(Polygon([(S - 0.070, -0.030), (S, -0.034), (S, 0.034), (S - 0.070, 0.030)]).union(Point(S, 0).buffer(0.036, quad_segs=10)), 0.004).difference(Point(S, 0).buffer(0.017))
    for d in (-1, 1):
        out.append(plate(largest(g), 0.014, 0.002, "steel", step=0.02).move((0, 0.034 * d, 0), x=X, z=-Y))
        out.append(rod((r0 - 0.035, GUIDE[0] * d, GUIDE[1]), (S - 0.062, GUIDE[0] * d, GUIDE[1]), 0.0062, 10, "chrome"))
        out.append(bolt(0.0095, 0.006).move((S - 0.057, GUIDE[0] * d, GUIDE[1]), z=X))
    g = soften(Polygon([(-GUIDE[0] - 0.014, GUIDE[1] + 0.012), (GUIDE[0] + 0.014, GUIDE[1] + 0.012), (GUIDE[0] + 0.014, GUIDE[1] - 0.014), (0.030, -0.030), (-0.030, -0.030), (-GUIDE[0] - 0.014, GUIDE[1] - 0.014)]), 0.006)
    out.append(plate(g, 0.010, 0.002, "steel", step=0.02).move((S - 0.062, 0, 0), x=Y, y=Z, z=X))
    out.append(rod((S, -0.050, 0), (S, 0.050, 0), 0.0165, 18, "chrome"))
    return Part.join(out)


def rams(f):
    """The pair of rams of one knee, each half in the axes of the thigh (body) or of the shin (rod); lengths open and closed."""
    a = f["angles"]
    h = np.radians(horn_angle(f))
    ends = []
    for bend in (a[1] - a[0], -CLOSE):
        q = np.radians(bend) + h
        ends.append(np.array([f["lengths"][0] / K + HORN * np.cos(q) - RAM_X, HORN * np.sin(q)]))
    d = [float(np.hypot(*e)) for e in ends]
    lo, hi = min(d), max(d)
    body = 0.60 * lo
    B, R = [], []
    for s in (-1, 1):
        o = (0, RAM_Y * s, 0)
        B.append(Part.join([eye(0.021, 0.0108, 0.026, "steel").move(z=-Y, x=X),
                            lathe([(0, 0.016), (0.0125, 0.018), (0.0125, 0.036), (0.0225, 0.042), (0.0225, body - 0.040), (0.0260, body - 0.038), (0.0260, body - 0.008), (0.0135, body), (0, body)], 24, 0.0015, "paint_dark").move(z=X, x=Y),
                            lathe([(0.0232, 0.070), (0.0262, 0.072), (0.0262, 0.092), (0.0232, 0.094)], 24, 0.001, "bronze").move(z=X, x=Y)]).move(o))
        R.append(Part.join([eye(0.021, 0.0108, 0.026, "steel").move(z=-Y, x=X),
                            lathe([(0, 0.016), (0.0145, 0.018), (0.0145, 0.034), (0.0098, 0.040), (0.0098, hi - body + 0.05), (0, hi - body + 0.05)], 18, 0.001, "chrome").move(z=X, x=Y)]).move(o))
    return Part.join(B).scale(K), Part.join(R).scale(K), dict(open=ends[0] * K, closed=ends[1] * K)


# ------------------------------------------------------------------------- foot
WIDTH = ((0.068, 0.098), (0.074, 0.112), (0.086, 0.122))                # half widths of the toes, near and far end


def toe(i, L):
    """One joint of the foot: a trough that widens towards the front, on a ribbed sole."""
    w0, w1 = WIDTH[i]
    z0 = -SOLE
    out = []
    end = 0.045 if i < 2 else 0.085
    nose = [(L - 0.02, w1), (L + end * 0.5, w1 * 0.90), (L + end, w1 * 0.55), (L + end, -w1 * 0.55), (L + end * 0.5, -w1 * 0.90), (L - 0.02, -w1)]
    if i < 2:
        nose = [(L - 0.055, w1), (L - 0.030, w1 * 0.62), (L - 0.030, -w1 * 0.62), (L - 0.055, -w1)]
    sole = soften(Polygon([(0.030, w0 * 0.80), (0.055, w0)] + nose + [(0.055, -w0), (0.030, -w0 * 0.80)]), 0.012)
    out.append(plate(sole, 0.020, 0.005, "frame", step=0.022).move((0, 0, z0 + 0.012)))
    b = sole.bounds
    for x in np.arange(b[0] + 0.035, b[2] - 0.02, 0.036):              # ribs that bite into the sand
        c = largest(sole.buffer(-0.010).intersection(rect(x - 1e-3, -1, x + 1e-3, 1)))
        if c.is_empty:
            continue
        y = c.bounds[3]
        out.append(tube(np.array([(x - 0.012, -y, z0 + 0.003), (x + 0.004, -y * 0.5, z0 - 0.003), (x + 0.008, 0, z0 - 0.004), (x + 0.004, y * 0.5, z0 - 0.003), (x - 0.012, y, z0 + 0.003)]), 0.0070, 7, "rubber"))
    s = np.linspace(0, L, 26)
    hi = np.interp(s / L, [0, 0.12, 0.5, 0.86, 1], [0.030, 0.012, -0.018, 0.012, 0.030])
    g = Polygon(np.r_[np.c_[s, hi], [(L, z0 + 0.004), (0.02, z0 + 0.004)]]).union(Point(0, 0).buffer(0.031, quad_segs=8)).union(Point(L, 0).buffer(0.031, quad_segs=8))
    g = g.difference(Point(0, 0).buffer(0.0125)).difference(Point(L, 0).buffer(0.0125))
    for k in np.linspace(0.24, 0.76, 3):
        g = g.difference(Point(k * L, -0.042).buffer(0.0125))
    for d in (-1, 1):
        a = np.array([0, (w0 - 0.004) * d, 0])
        out.append(plate(largest(soften(g, 0.004)), 0.010, 0.002, "paint_dark", step=0.022).move(a, x=(L, (w1 - w0) * d, 0), y=Z))
        out.append(bolt(0.0115, 0.007).move((0, (w0 + 0.002) * d, 0), z=Y * d))
        q = np.array([(L - 0.035, (w1 - 0.004) * d, -0.030), (L + 0.020, (w1 + 0.016) * d, -0.040), (L + 0.075, (w1 + 0.022) * d, -0.066)])
        out.append(_taper(spline(q, 9), 0.0095, 0.0016, 8, "steel"))    # spurs at the end of every joint
    out.append(rod((0, -w0 - 0.004, 0), (0, w0 + 0.004, 0), 0.0125, 14, "chrome"))
    out.append(rod((L, -w1 - 0.010, 0), (L, w1 + 0.010, 0), 0.0125, 14, "chrome"))
    for d in (-1, 1):
        out.append(bolt(0.0115, 0.007).move((L, (w1 + 0.006) * d, 0), z=Y * d))
    if i:                                                              # knuckle that enters the joint before it
        w = WIDTH[i - 1][1] - 0.016
        out.append(lathe([(0.0135, -w), (0.026, -w), (0.026, w), (0.0135, w)], 20, 0.002, "bronze").move(z=-Y, x=X))
        out.append(box((0.070, 1.3 * w0, 0.014), 0.003, "frame").move((0.045, 0, -0.030)))
    else:
        out.append(lathe([(0.0135, -0.024), (0.028, -0.024), (0.028, 0.024), (0.0135, 0.024)], 20, 0.002, "bronze").move(z=-Y, x=X))
    q = np.array([(0.02, 0, 0.020), (0.30 * L, 0, -0.030), (0.70 * L, 0, -0.030), (L - 0.01, 0, 0.022)])
    out.append(tube(spline(q, 16), 0.0055, 8, "steel"))                # tendon
    return Part.join(out)


def claws(big=1.0):
    out = [lathe([(0.013, -0.075), (0.027, -0.075), (0.027, 0.075), (0.013, 0.075)], 20, 0.002, "bronze").move(z=-Y, x=X)]
    for d in (-1, 1):
        q = np.array([(0.005, 0.046 * d, 0.004), (0.085, 0.062 * d, 0.040), (0.165, 0.084 * d, 0.030), (0.222, 0.100 * d, -0.022), (0.245, 0.106 * d, -0.082)]) * (big, 1, big)
        k = spline(q, 22)
        t = np.linspace(0, 1, 22)
        out.append(tube(k, 0.0235 * (1 - t) ** 0.62 + 0.0022, 12, "steel", up=Y * d, flat=0.78))
        out.append(lathe([(0.026, -0.014), (0.029, 0.0), (0.026, 0.014)], 18, 0.001, "bronze").move(k[4], z=k[5] - k[3]))
    pad = np.array([(0.0, 0, -0.012), (0.060, 0, -0.022), (0.115, 0, -0.046)])
    out.append(tube(spline(pad, 10), np.array([0.030, 0.034, 0.038, 0.041, 0.043, 0.043, 0.041, 0.036, 0.026, 0.010]), 14, "rubber", up=Z, flat=0.55))
    return Part.join(out)


def frame(which):
    """Joints and axes of a left leg at rest, with the ends of its ram and its folded length."""
    f = P.leg_frame(which, HULL)
    J, A = f["joints"], np.radians(f["angles"])
    e = [f["out"] * np.cos(a) + Z * np.sin(a) for a in A]
    up = [np.cross(f["pin"], k) for k in e]
    h = np.radians(horn_angle(f))
    f.update(e=e, up=up, folded=shin_folded(which), horn=horn_angle(f), ram_foot=J[0] + e[0] * RAM_X * K,
             horn_pin=J[1] + (e[1] * np.cos(h) + up[1] * np.sin(h)) * HORN * K)
    return f


def leg(which):
    """Every piece of a left leg at rest, in craft axes: name -> Part; tibia_flat: the shin's points with the spines down."""
    f = frame(which)
    J, e, up = f["joints"], f["e"], f["up"]
    put = lambda p, i, at: p.scale(K).move(at, x=e[i], z=up[i])
    Lf, S, L = f["lengths"][0] / K, f["lengths"][1] / K, f["folded"] / K
    t, t_flat = tibia(L, f["horn"])
    M = np.stack([e[1], np.cross(up[1], e[1]), up[1]])
    body, bar, ends = rams(f)
    a, b = f["ram_foot"], f["horn_pin"]
    d = unit(b - a)
    out = dict(hip=hip(f), coxa=coxa(f), femur=put(femur(Lf), 0, J[0]), tibia=put(t, 1, J[1]), shin=put(shin(S, L), 1, J[1]),
               ram=body.move(a, x=d, z=np.cross(f["pin"], d)), piston=bar.move(b, x=-d, z=np.cross(f["pin"], -d)))
    for i in range(3):
        out[f"toe{i + 1}"] = put(toe(i, f["lengths"][2 + i] / K), 2 + i, J[2 + i])
    out["claw"] = put(claws(1.0 if which != "hind" else 1.12), 4, J[5])
    f.update(tibia_flat=t_flat * K @ M + J[1], ends=ends)
    return out, f
