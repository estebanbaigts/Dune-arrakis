"""What is bolted onto the hull: load straps, louvres, caps, steps, rails, hinges, probes, lights, antennas."""
from __future__ import annotations

import numpy as np
from shapely.geometry import Polygon, box as rect

import thopter_plan as P
from gear_parts import at, loft
from hull_parts import HATCH, HULL, RIVET, SA, screws, sg, stamp
from parts import Part, box, hose, lathe, plate, ring_of, rod, sheet, soften, spline, tube, unit

rng = np.random.default_rng(17)
X, Y, Z = np.eye(3)
STUD = RIVET.copy().paint("steel")


def flip(p):
    """Turns a part inside out (hollows, reflectors)."""
    p = p.copy()
    p.n = -p.n
    p.faces = [(m, t[:, ::-1], q[:, ::-1]) for m, t, q in p.faces]
    return p


def on(s, f=None, a=None, lift=0.0):
    """Place on the flank: point, normal, and the direction of the tail along the skin."""
    a = f * HULL.girth(s) if a is None else a
    n = HULL.normal(s, a)
    return HULL.off(s, a, lift), n, unit(Y - n * n[1])


def put(part, s, f=None, a=None, lift=0.0, turn=0.0):
    p, n, t = on(s, f, a, lift)
    b = np.cross(n, t)
    c, k = np.cos(np.radians(turn)), np.sin(np.radians(turn))
    return part.move(p, z=n, x=t * c + b * k)


def strap(line, half=0.046, flare=0.050, mat="frame"):
    """A riveted band that carries the load of a wing into the frames; wider at its ends."""
    c = np.asarray(line, float)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
    t = np.linspace(0, d[-1], 60)
    c = np.stack([np.interp(t, d, c[:, 0]), np.interp(t, d, c[:, 1])], 1)
    g = unit(np.gradient(c, axis=0))
    n = np.stack([-g[:, 1], g[:, 0]], 1)
    e = np.minimum(t, d[-1] - t)
    w = half + flare * np.exp(-e / 0.10)
    p = sheet(SA, Polygon(np.r_[c + n * w[:, None], (c - n * w[:, None])[::-1]]).buffer(0), 0, 0.014, 0.002, 0.0085, 0.0110, h=0.06, tone=0.4, mat=mat, step=0.03)
    return Part.join([p, stamp(STUD, *screws(SA, p, 0.014, 0.043), size=1.35)])


def louvre(width=0.23, chord=0.036, high=0.015):
    """A pressed slot: closed towards the nose, open towards the tail."""
    u, v = np.linspace(-1, 1, 17), np.linspace(0, 1, 6)
    U, V = np.meshgrid(u, v, indexing="ij")
    h = high * np.clip(1 - np.abs(U) ** 6, 0, 1) ** 0.5 * np.sin(V * np.pi / 2) ** 1.2
    p = np.stack([(V - 1) * chord, U * width / 2, h], -1)
    n = unit(np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1)))
    n *= np.sign(n[8, 3, 2])
    i, j = np.meshgrid(np.arange(16), np.arange(5), indexing="ij")
    q = np.stack([i * 6 + j, i * 6 + j + 1, (i + 1) * 6 + j + 1, (i + 1) * 6 + j], -1).reshape(-1, 4)
    f = p.reshape(-1, 3)[q[40]]
    q = q if np.cross(f[1] - f[0], f[3] - f[0])[2] > 0 else q[:, ::-1]
    e = p[:, -1]
    lo = e * (1, 1, 0)
    k = np.arange(16)
    mouth = Part(np.concatenate([lo, e]), np.tile(X, (34, 1)), None, np.stack([k, k + 1, k + 18, k + 17], 1), "inside")
    return Part.join([Part(p.reshape(-1, 3), n.reshape(-1, 3), None, q, "paint", tone=0.6), mouth])


def cap(r, lid="bronze"):
    """Filler cap: flange, groove, lid with its bar."""
    out = [lathe([(1.30 * r, -0.004), (1.30 * r, 0.004), (1.06 * r, 0.005), (1.04 * r, 0.001), (0, 0.001)], 44, 0.0012, "frame"),
           lathe([(0.98 * r, 0.0), (0.98 * r, 0.011), (0.86 * r, 0.014), (0.60 * r, 0.013), (0, 0.013)], 40, 0.0015, lid),
           box((1.30 * r, 0.20 * r, 0.013), 0.003, "steel").move((0, 0, 0.018)), ring_of(STUD, 10, 1.18 * r).move((0, 0, 0.0045))]
    return Part.join(out)


def blade(high, chord, sweep, thick=0.022):
    """Aerial in the shape of a small fin; x towards the tail, z out."""
    t = np.linspace(0, 2 * np.pi, 28, endpoint=False)
    k = 0.5 + 0.5 * np.cos(t)
    rings = []
    for h in np.r_[np.linspace(0, 0.93, 7), 0.985, 1.0]:
        c = chord * (1 - 0.42 * h) * (1 if h < 0.94 else np.sqrt(max(1 - ((h - 0.93) / 0.075) ** 2, 0.02)))
        y = 0.5 * thick * (1 - 0.35 * h) * np.sign(np.sin(t)) * np.sqrt(np.clip(1 - k, 0, 1)) * np.sqrt(np.clip(k, 0, 1)) * 2 * (0.75 + 0.5 * k)
        rings.append(np.stack([sweep * h + (0.5 - k) * c, y, np.full(28, high * h)], -1))
    foot = plate(soften(rect(-chord * 0.62, -0.036, chord * 0.62, 0.036), 0.03), 0.008, 0.002, "frame").move((0, 0, 0.004))
    s = Part.join([STUD.move((x, y, 0.008)) for x in np.linspace(-chord * 0.52, chord * 0.52, 5) for y in (-0.026, 0.026)])
    return Part.join([loft(rings, "paint_dark", 0.5), foot, s])


def flank():
    """Everything of the left side; the right side is its mirror."""
    out = []
    at_g = lambda s, g: float(HULL.share(s, g))
    for a, b in ((4.62, 6.60), (7.44, 9.00)):                          # rails under the jaw line tie the hips to each other
        out.append(strap(sg([(a, 4.07), ((a + b) / 2, 4.05), (b, 4.07)]), 0.032, 0.034))
    out.append(strap(sg([(7.50, 2.38), (7.62, 2.72), (7.66, 3.02)]), 0.050, 0.050))      # and carry the load of the wings down to them
    out.append(strap(sg([(9.16, 2.30), (9.30, 2.80), (9.42, 3.30), (9.44, 3.62)]), 0.050, 0.050))
    for n in ("louvre_fore", "louvre_hind"):
        b = HATCH[n].bounds
        m = HATCH[n].centroid
        k = int((b[2] - b[0] - 0.15) / 0.050)
        for i in range(k):
            for d in (-0.135, 0.135):
                out.append(put(louvre(), m.x + (i - (k - 1) / 2) * 0.050 + 0.018 - 0.192 * d, a=m.y + d, lift=0.0032, turn=0.0))
    out += [put(cap(0.066), 4.36, at_g(4.36, 1.42), lift=0.004), put(cap(0.050, "steel"), 10.42, at_g(10.42, 1.40), lift=0.004), put(cap(0.046, "steel"), 4.24, at_g(4.24, 3.34), lift=0.004)]
    for n in ("step_high", "step_low"):                                # steps under the door
        g = HATCH[n]
        rim = Polygon(g.buffer(0.022).exterior, [g.exterior])
        out.append(sheet(SA, rim, 0, 0, 0.003, 0.090, 0.0095, h=0.05, mat="frame", tone=0.4, step=0.025))
        out.append(sheet(SA, g.buffer(0.02), 0, 0, 0.002, 0.004, -0.080, h=0.05, mat="inside"))
        b = g.bounds
        v = np.linspace(b[0] + 0.015, b[2] - 0.015, 8)
        a = np.full(8, b[3] - 0.035)
        out.append(tube(HULL.off(v, a, np.full(8, -0.012)), 0.011, 10, "steel"))
    for line in (sg([(4.06, 0.62), (4.52, 0.62)], 14), sg([(8.78, 3.16), (8.70, 3.72)], 14)):   # grab rails
        n = len(line)
        h = 0.055 * np.clip(np.minimum(np.linspace(0, 1, n), np.linspace(1, 0, n)) / 0.10, 0, 1) ** 0.5
        out.append(tube(spline(HULL.off(line[:, 0], line[:, 1], h), 40), 0.0115, 12, "steel"))
        for e in (0, -1):
            out.append(put(lathe([(0.030, -0.003), (0.030, 0.006), (0.016, 0.012), (0, 0.012)], 22, 0.002, "frame"), line[e, 0], a=line[e, 1], lift=0.002))
    for g in (3.26, 3.76):                                             # hinges of the door
        f = at_g(7.6, g)
        s = 7.52 + P.LEAN * (0.5 - f)
        p, n, t = on(s, f, lift=0.014)
        q = on(s - 0.05 * P.LEAN, f + 0.05)[0] - on(s + 0.05 * P.LEAN, f - 0.05)[0]
        b = unit(q - n * np.dot(q, n))
        t = np.cross(b, n) * np.sign(np.dot(np.cross(b, n), t))
        out.append(rod(p - b * 0.080, p + b * 0.080, 0.0165, 18, "steel"))
        for e, L in ((1, 0.185), (-1, 0.100)):
            k = soften(Polygon([(0, -0.064), (L * 0.6, -0.046), (L, -0.028), (L, 0.028), (L * 0.6, 0.046), (0, 0.064)]), 0.01)
            out.append(plate(k, 0.013, 0.003, "bronze").move(p - n * 0.004, x=t * e, z=n))
            for x, y in ((0.35, 0.027), (0.35, -0.027), (0.78, 0.0)):
                out.append(STUD.scale(1.3).move(p + n * 0.002 + t * e * L * x + b * y, z=n))
    f = at_g(8.3, 3.58)
    s = 8.30 + P.LEAN * (0.5 - f)                                      # handle of the door, in its cup
    out.append(put(plate(soften(rect(-0.058, -0.110, 0.058, 0.110), 0.03), 0.006, 0.001, "frame"), s, f, lift=0.0165))
    out.append(put(plate(soften(rect(-0.043, -0.093, 0.043, 0.093), 0.025), 0.003, 0.0006, "inside"), s, f, lift=0.0190))
    out.append(put(plate(soften(rect(-0.016, -0.078, 0.016, 0.065), 0.01), 0.013, 0.003, "bronze"), s, f, lift=0.0260))
    # lances: two long needles under the snout, that read the wind and the charge of the air
    p = HULL.off(0.52, at_g(0.52, 4.30) * HULL.girth(0.52), 0.004)
    d = unit(np.array([0.05, -1.0, -0.035]))
    out.append(lathe([(0, -0.05), (0.048, -0.05), (0.048, 0.030), (0.034, 0.045), (0.028, 0.170), (0.020, 0.190)], 28, 0.003, "frame").move(p, z=d))
    line = spline([p + d * 0.17, p + d * 0.70, p + d * 1.25, p + d * 1.72], 30)
    out.append(tube(line, np.linspace(0.0190, 0.0080, 30), 14, "steel"))
    out.append(lathe([(0.0080, -0.02), (0.0150, 0.0), (0.0150, 0.050), (0.0125, 0.054), (0.0125, 0.066), (0.0150, 0.070), (0.0150, 0.160), (0.0090, 0.250), (0.0030, 0.300), (0, 0.302)], 18, 0.0008, "bronze").move(line[-1], z=d))
    for k in (6, 15):
        out.append(lathe([(0.0150, -0.022), (0.0235, -0.016), (0.0235, 0.016), (0.0150, 0.022)], 18, 0.0015, "bronze").move(line[k], z=d))
    return Part.join(out)


LIGHT = unit(np.array([0.06, -0.94, -0.33]))                           # where the landing lights look


def headlights():
    """Landing lights in the chin: the housings, and what shines in them."""
    f = float(HULL.share(0.80, 4.13))
    p, n, _ = on(0.80, f)
    d = LIGHT
    c = p + n * 0.055 - d * 0.02
    out = [lathe([(0, -0.40), (0.055, -0.37), (0.100, -0.28), (0.130, -0.15), (0.140, -0.02), (0.140, 0.040), (0.153, 0.046), (0.153, 0.074), (0.128, 0.084), (0.118, 0.072)], 48, 0.003, "frame").move(c, z=d)]
    out.append(flip(lathe([(0.0, -0.055), (0.055, -0.040), (0.096, 0.006), (0.119, 0.066)][::-1], 40, 0, "chrome")).move(c, z=d))
    out.append(lathe([(0.119, 0.062), (0.085, 0.072), (0.0, 0.077)], 40, 0, "lens").move(c, z=d))
    for k in np.radians((0, 60, 120)):
        e = frame_axes(d, k)
        out.append(tube(np.linspace(c + d * 0.080 - e * 0.126, c + d * 0.080 + e * 0.126, 5), 0.0045, 6, "steel"))
    glow = [lathe([(0.0, -0.055), (0.024, -0.048), (0.027, -0.012), (0.017, 0.005), (0, 0.009)], 18, 0, "glow").move(c, z=d),
            lathe([(0.105, 0.050), (0.0, 0.052)], 36, 0, "glow").move(c, z=d).paint(heat=0.75)]
    return Part.join(out), Part.join(glow)


def frame_axes(d, a):
    """A direction across d, turned by a."""
    x = unit(np.cross(d, Z))
    return x * np.cos(a) + np.cross(d, x) * np.sin(a)


def beacon(p, n):
    """A flashing lamp under its cage: housing, and what shines."""
    out = [lathe([(0.078, -0.004), (0.078, 0.013), (0.060, 0.025), (0, 0.025)], 32, 0.002, "frame").move(p, z=n)]
    for a in (0, 90):
        t = np.radians(np.linspace(0, 180, 15))
        q = np.stack([0.063 * np.cos(t), np.zeros(15), 0.025 + 0.083 * np.sin(t) ** 0.7], 1)
        out.append(tube(q, 0.0036, 6, "steel", caps=False).move(p, z=n, x=unit(np.array([np.cos(np.radians(a + 45)), np.sin(np.radians(a + 45)), 0]))))
    return Part.join(out), lathe([(0.050, 0.023), (0.050, 0.056), (0.043, 0.078), (0.023, 0.090), (0, 0.093)], 28, 0, "glow").move(p, z=n)


def middle():
    """Aerials on the belly, eye of the navigation ball, beacons; and what shines in these."""
    out, glow = [], []
    top = lambda s, lift=0.012: HULL.off(s, 0.0, lift)
    low = lambda s, lift=0.012: HULL.off(s, HULL.girth(s), lift)
    for s, h in ((5.10, 0.26), (6.40, 0.34), (9.35, 0.26)):
        out.append(blade(h, 0.24, 0.13, 0.028).move(low(s), z=HULL.normal(s, HULL.girth(s)), x=Y))
    for p, n in ((top(4.34), HULL.normal(4.34, 0.0)), (low(7.90), HULL.normal(7.90, HULL.girth(7.90)))):
        a, b = beacon(p, n)
        out.append(a)
        glow.append(b)
    ball = []                                                          # ball with the lenses that read the ground
    ball.append(lathe([(0.20, 0.06), (0.20, -0.020), (0.186, -0.034), (0.150, -0.036)][::-1], 48, 0.003, "armour"))
    c = np.array([0, 0, -0.105])
    t = np.linspace(-np.pi / 2, np.pi / 2, 25)
    ball.append(lathe(np.c_[0.142 * np.cos(t), 0.142 * np.sin(t)], 48, 0, "paint_dark").move(c))
    ball.append(lathe([(0.1435, -0.010), (0.1455, -0.006), (0.1455, 0.006), (0.1435, 0.010)], 48, 0.001, "steel").move(c, z=X))
    for k, r in (((0.034, -1.0, -0.42), 0.050), ((-0.52, -1.0, -0.36), 0.030), ((0.62, -1.0, -0.40), 0.024)):
        d = unit(np.array(k))
        ball.append(lathe([(r * 1.25, -0.02), (r * 1.25, 0.010), (r, 0.013), (r * 0.94, 0.006)], 30, 0.001, "steel").move(c + d * 0.1435, z=d))
        ball.append(lathe([(r * 0.95, 0.004), (r * 0.6, 0.009), (0, 0.011)], 30, 0, "lens").move(c + d * 0.1435, z=d))
        ball.append(lathe([(r * 0.95, 0.001), (0, 0.001)], 24, 0, "inside").move(c + d * 0.1435, z=d))
    out.append(Part.join(ball).scale(1.55).move(low(1.66, 0.0)))
    t = np.linspace(0, 2 * np.pi, 49)                                  # loop that finds the beacons
    p = low(4.30, 0.0)
    out.append(rod(p + (0, 0, 0.02), p - (0, 0, 0.13), 0.020, 16, "frame", r2=0.014))
    out.append(tube(np.stack([0.135 * np.cos(t), np.zeros(49), 0.135 * np.sin(t)], 1) + p - (0, 0, 0.265), 0.0105, 10, "bronze", caps=False))
    return Part.join(out), Part.join(glow)


def tail_line(i):
    """The pipe that follows ring i of the tail, and its loop over the next joint."""
    skin, a, b = P.tail_segment(i)
    f = 0.520
    s = np.linspace(a + 0.07, b - 0.10, 16)
    g = f * skin.girth(s)
    p = skin.off(s, g, np.full(16, 0.024))
    out = [tube(p, 0.0095, 10, "bronze")]
    for k in np.linspace(0.02, 0.98, 4):
        j = s[0] + (s[-1] - s[0]) * k
        o, n = skin.off(j, f * skin.girth(j), 0.012), skin.normal(j, f * skin.girth(j))
        out.append(box((0.026, 0.050, 0.030), 0.004, "frame").move(o + n * 0.008, z=n, x=Y))
    if i + 1 < len(P.TAIL_LENGTHS):
        t2, a2, _ = P.tail_segment(i + 1)
        q = t2.off(a2 + 0.09, f * t2.girth(a2 + 0.09), 0.026)
        n = skin.normal(b - 0.1, f * skin.girth(b - 0.1))
        out.append(hose([p[-1], p[-1] + (0, 0.06, 0) + n * 0.016, (p[-1] + q) / 2 + n * 0.050, q - (0, 0.06, 0) + n * 0.016, q], 0.0085, n=30))
    return Part.join(out)


def tail_end():
    """Closes the last ring: a stepped cone, out of which the sting comes."""
    skin, a, b = P.tail_segment(len(P.TAIL_LENGTHS) - 1)
    t = np.linspace(0, 2, 65)[:-1]
    r = skin.point(np.full(64, b - 0.004), t * skin.girth(b - 0.004))
    c = np.array([0, b - P.CG, float(P.tail_axis(b))])
    rings = [c + (r - c) * k * (1, 0, 1) + (0, y, 0) for y, k in ((-0.10, 0.90), (0.0, 0.92), (0.020, 0.90), (0.026, 0.78), (0.060, 0.72), (0.120, 0.52), (0.150, 0.40), (0.156, 0.30))]
    out = [loft(rings, "frame", 0.4)]
    return Part.join(out)


def wicks(name):
    """Thin brushes at the end of a fin that bleed off the charge of blown sand."""
    q = at(np.array(P.FINS[name]))
    out = []
    for k in (0.62, 0.76, 0.90):
        p = q[1] + (q[2] - q[1]) * k
        out.append(rod(p - (0, 0.02, 0), p + (0, 0.03, 0), 0.006, 10, "steel"))
        out.append(tube(spline([p, p + (0, 0.09, 0.0), p + (0, 0.17, -0.012)], 8), np.linspace(0.0032, 0.0014, 8), 6, "rubber"))
    return Part.join(out)
