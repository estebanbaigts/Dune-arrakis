"""What makes the ornithopter a war machine: brows over the eyes, cheekbones, shoulder plates, side intakes, guns under
the jaw, blades on the back, the sting at the end of the tail."""
from __future__ import annotations

import numpy as np
from shapely.geometry import Polygon, box as rect

import thopter_plan as P
from hull_parts import HULL, SA, SCREW, SHIELD, crease, outwards, rib, screws, sg, stamp
from parts import Part, bolt, box, lathe, ribbon, ring_of, rod, sheet, shrink, soften, spline, tube, unit
from skin import Chart

rng = np.random.default_rng(23)
X, Y, Z = np.eye(3)
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))


def edge_axes(k, s, back):
    """Points of crease k of the hull, the way out in the plane of the facet above it, and that facet's normal."""
    f = HULL.share(s, k) * HULL.girth(s)
    p = SA.point(s, f)
    q = SA.point(s, (HULL.share(s, k) - back) * HULL.girth(s))
    out = unit(p - q)
    way = unit(np.gradient(p, axis=0))
    out = unit(out - way * np.sum(out * way, 1, keepdims=True))
    return p, out, unit(np.cross(way, out)) * np.where(np.sum(np.cross(way, out) * (p - (0, 0, 0.1)) * (1, 0, 1), 1) > 0, 1, -1)[:, None]


def brow():
    """A thick plate that goes on past the forehead and hangs over the eye: the frown of the craft."""
    s = np.concatenate([np.linspace(0.11, 0.6, 16)[:-1], np.linspace(0.6, 3.66, 60)])
    p, o, n = edge_axes(2, s, 0.09)
    t = (s - s[0]) / (s[-1] - s[0])
    w = 0.205 * np.clip(np.minimum(t / 0.10, (1 - t) / 0.16), 0, 1) ** 0.55 * np.interp(t, [0, .3, .75, 1], [0.70, 1.0, 1.0, 0.8])
    w = np.maximum(w, 0.02)[:, None]
    k = np.interp(t, [0, .06, .9, 1], [0.35, 1, 1, 0.45])[:, None]
    inner = np.interp(t, [0, .08, .85, 1], [0.05, 0.24, 0.30, 0.10])[:, None]
    row = lambda x, z: p + o * x + n * z
    rows = np.stack([row(-0.05, -0.070 * k), row(w * 0.72, -0.046 * k), row(w - 0.004, -0.020 * k), row(w, 0.004), row(w - 0.022, 0.026 * k), row(w - 0.10, 0.052 * k), row(-inner + 0.03, 0.046 * k), row(-inner, 0.020 * k), row(-inner, -0.012)], 1)
    out = [ribbon(rows, "armour", 0.35)]
    for i in range(6, len(s) - 5, 4):                                  # held by heavy bolts along its inner edge
        q = p[i] + o[i] * (-inner[i, 0] + 0.075) + n[i] * 0.047
        out.append(bolt(0.0165, 0.010).move(q, z=n[i]))
    return Part.join(out)


def prow():
    """The nose guard: a blade of thick armour that comes down the middle of the face, from the forehead to the chin."""
    s = np.concatenate([np.linspace(1.42, 0.0, 34), np.linspace(0.0, 1.10, 28)[1:]])
    low = np.r_[np.zeros(34, bool), np.ones(27, bool)]
    p = np.array([HULL.point(max(a, 1e-3), HULL.girth(max(a, 1e-3)) if l else 0.0) for a, l in zip(s, low)])
    p[:, 0] = 0.0
    from scipy.ndimage import gaussian_filter1d
    t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
    u = np.linspace(0, t[-1], 90)
    p = np.stack([np.interp(u, t, p[:, i]) for i in range(3)], 1)
    p = gaussian_filter1d(p, 1.6, axis=0, mode="nearest")
    way = unit(np.gradient(p, axis=0))
    n = np.cross(way, X)
    n = gaussian_filter1d(n * np.sign(np.sum(n * (p - (0, 2.0 - P.CG, -0.25)), 1))[:, None], 1.5, axis=0, mode="nearest")
    n = unit(n)
    k = u / u[-1]
    w = np.interp(k, [0, .10, .30, .50, .62, .80, .94, 1], [.03, .10, .17, .20, .21, .17, .09, .03])[:, None]
    h = np.interp(k, [0, .08, .26, .42, .54, .62, .70, .84, 1], [.012, .045, .092, .150, .235, .270, .150, .070, .012])
    h = gaussian_filter1d(h, 1.2, mode="nearest")[:, None]                                    # it stands out in a beak, low on the face
    row = lambda x, z: p + X * x + n * z
    rows = np.stack([row(w, -0.05), row(w, 0.012 + 0.10 * h), row(w * 0.80, 0.014 + 0.34 * h), row(0.10 * w, h), row(-0.10 * w, h), row(-w * 0.80, 0.014 + 0.34 * h), row(-w, 0.012 + 0.10 * h), row(-w, -0.05)], 1)
    g = ribbon(rows, "armour", 0.35)
    if np.mean(np.sum(g.n * (g.v - (0, 2.0 - P.CG, -0.25)), 1)) < 0:
        g = ribbon(rows[:, ::-1], "armour", 0.35)
    out = [g]
    for i in range(9, 84, 6):
        for sx in (-1, 1):
            out.append(bolt(0.0135, 0.009).move(row(sx * w * 0.80, 0.014 + 0.34 * h)[i] - X * sx * 0.03 + n[i] * 0.004, z=unit(n[i] + X * sx * 0.35)))
    return Part.join(out)


def gills():
    """Slots cut in the snout on each side of the prow: the craft smells the wind through them."""
    from hull_parts import SIDE, on_side
    out = []
    for i, (g0, g1) in enumerate(((3.10, 3.36), (3.44, 3.70), (3.78, 4.02))):
        q = sg([(0.17 + 0.02 * i, g0), (0.86 - 0.10 * i, g0 + 0.10), (0.78 - 0.10 * i, g1), (0.18 + 0.02 * i, g1 - 0.06), (0.17 + 0.02 * i, g0)], 10)
        g = soften(Polygon(on_side(q)).buffer(0), 0.018)
        out.append(sheet(SIDE, Polygon(g.exterior, [shrink(SIDE, g, 0.026, 0.012).exterior]), 0, 0, 0.007, 0.03, 0.030, h=0.05, mat="armour", tone=0.4, step=0.025))
        out.append(sheet(SIDE, g.buffer(-0.01), 0, 0, 0.002, 0.004, 0.006, h=0.06, mat="inside"))
    return Part.join(out)


def cheekbone():
    """A blade of armour along the widest line of the head: it parts the blown sand, and guards the low windows."""
    s = np.linspace(0.30, 4.05, 78)
    p = SA.point(s, HULL.share(s, 3) * HULL.girth(s))
    way = unit(np.gradient(p, axis=0))
    n = unit(HULL.normal(s, HULL.share(s, 2.9) * HULL.girth(s)) + HULL.normal(s, HULL.share(s, 3.1) * HULL.girth(s)))
    o = unit(n - way * np.sum(n * way, 1, keepdims=True))
    u = unit(np.cross(o, way))
    u *= np.sign(u[:, 2:])
    t = (s - s[0]) / (s[-1] - s[0])
    w = (0.175 * np.clip(np.minimum(t / 0.16, (1 - t) / 0.12), 0, 1) ** 0.6 + 0.012)[:, None]
    k = np.clip(np.minimum(t / 0.05, (1 - t) / 0.05), 0.35, 1)[:, None]
    row = lambda x, z: p + o * x + u * z
    rows = np.stack([row(-0.03, -0.085 * k), row(w * 0.45, -0.042 * k), row(w - 0.006, -0.011), row(w, 0.0), row(w - 0.006, 0.010), row(w * 0.45, 0.034 * k), row(-0.03, 0.074 * k)], 1)
    return ribbon(rows, "armour", 0.45)


def shield(i):
    """Armour plate i of a shoulder: flush with the hull in front, it stands off behind, over the root of a wing.
    Returns the plate alone (it can be painted), and everything that goes with it."""
    s0, s1, high = P.SHIELDS[i]
    out = []

    def along(u, v):
        """0 at the front edge of the plate, 1 at its rear edge; both lean, so go by facet."""
        f = v / HULL.girth(u)
        a = s0 + 0.55 * (0.5 - f)
        b = s1 + 0.10 * (0.5 - f)
        return np.clip((u - a) / (b - a), 0, 1)

    lift = lambda u, v: 0.016 + high * along(u, v) ** 1.45
    fold = crease(2, s0 - 0.4, s1 + 0.4, 60)
    main = p = sheet(SA, SHIELD[i], 0.0, 0.05, 0.012, 0.050, 0.0, h=0.055, rise=lambda q, u, v: lift(u, v), tone=0.30 + 0.12 * (i % 2), mat="armour", step=0.035, folds=[fold])
    out.append(stamp(SCREW, *screws(SA, p, 0.045, 0.150), size=1.5))
    # skirts close both sides, down to the hull
    for g, sg_ in ((0.98, -1), (2.70, 1)):
        a, b = rib(s0, 0.98, 2.70, 0.55, 50), rib(s1, 0.98, 2.70, 0.10, 50)
        e = 0 if sg_ < 0 else -1
        ss = np.linspace(a[e, 0] + 0.10, b[e, 0] - 0.012, 26)
        aa = HULL.share(ss, g) * HULL.girth(ss) - sg_ * 0.040
        base, nn = HULL.point(ss, aa), HULL.normal(ss, aa)
        h = lift(ss, aa)[:, None]
        side = unit(np.cross(np.gradient(base, axis=0), nn)) * 1.0
        side *= np.sign(np.sum(side * (HULL.point(ss, aa + sg_ * 0.05) - base), 1))[:, None]
        rows = [base + side * 0.016 - nn * 0.02, base + side * 0.004 + nn * (h - 0.012), base - side * 0.010 + nn * (h - 0.012), base - side * 0.004 - nn * 0.02]
        rows = np.stack(rows if sg_ > 0 else rows[::-1], 1)
        out.append(ribbon(rows, "frame", 0.4))
        for q in range(4, 24, 5):                                      # ribs of the skirt
            out.append(rod(base[q] - nn[q] * 0.01 + side[q] * 0.02, base[q] + side[q] * 0.012 + nn[q] * (h[q] - 0.02), 0.011, 8, "frame"))
    # struts under the open edge
    b = rib(s1, 1.15, 2.55, 0.10, 4)
    for q in b:
        s_, a_ = q[0] - 0.10, q[1]
        f, nn = HULL.point(s_, a_), HULL.normal(s_, a_)
        h = float(lift(np.array(s_), np.array(a_)))
        if h > 0.10:
            out.append(rod(f - nn * 0.03, f + nn * (h - 0.045), 0.018, 14, "chrome"))
            out.append(lathe([(0.034, -0.02), (0.034, 0.02), (0.022, 0.034), (0, 0.034)], 18, 0.002, "bronze").move(f, z=nn))
    return main, Part.join(out)


def neck_ring():
    """The collar on which the head is hung."""
    from parts import sweep
    for g0, g1 in ((-0.05, 5.05),):
        line = rib(P.NECK + 0.03, g0, g1, n=150)
        p = SA.point(line[:, 0], line[:, 1])
        n = HULL.normal(line[:, 0], line[:, 1])
        back = unit(np.cross(np.gradient(p, axis=0), n))
        back *= np.sign(back[:, 1:2])
        out = [sweep(p, back, n, [(-0.095, 0.0), (-0.085, 0.030), (-0.066, 0.042), (0.066, 0.042), (0.085, 0.030), (0.095, 0.0)], False, "frame", 0.4)]
        for i in range(5, 146, 5):
            out.append(bolt(0.0155, 0.010).move(p[i] + n[i] * 0.041, z=n[i]))
    return Part.join(out)


# ------------------------------------------------------------------------- side intakes
def intake():
    """The gills: a duct of armour plate on each shoulder. Its raked mouth breathes for the jets; bronze vanes in it
    throw out the sand."""
    d = P.INTAKE
    s0, s1 = d["s"]
    R = 0.15                                                           # radius of the corners
    inside = lambda s, z: np.interp(z, *_flank(float(np.clip(s, 0.5, 12.0))))
    N = 60
    U = np.linspace(0, 1, N)
    prof, cs = [], []
    for u in U:
        s = s0 + (s1 - s0) * u
        lo, hi = (d[k][0] + (d[k][1] - d[k][0]) * u for k in ("low", "high"))
        wide = np.interp(u, [0, .22, .55, .82, 1], [0.92, 1.0, .82, .40, -0.10]) * d["out"]
        xo = max(inside(s, (lo + hi) / 2), inside(s, lo + 0.3)) + wide * 0.9 - 0.02
        x0, x1 = inside(s, hi) - 0.10, inside(s, lo) - 0.10
        free = max(xo - max(x0, x1), 0.03)
        lean = d["lean"] * np.interp(u, [0, .6, 1], [1, .7, 0]) * min(free / 0.8, 1)
        cut = min(R, 0.35 * free)
        c = np.array([(x0, hi), (xo - 1.9 * cut, hi), (xo, hi - 1.25 * cut), (xo - lean, lo + 0.9 * cut), (xo - lean - 0.9 * cut, lo), (min(x1, xo - lean - cut - 0.02), lo)])
        cs.append(c)
        t = np.r_[0, np.cumsum(np.hypot(*np.diff(c, axis=0).T))]
        prof.append(np.stack([np.interp(np.linspace(0, 1, 121), t / t[-1], c[:, k]) for k in (0, 1)], 1))
    prof = np.array(prof)
    L = np.r_[0, np.cumsum(np.hypot(*np.diff(prof[0], axis=0).T))]
    from scipy.interpolate import RegularGridInterpolator
    rake = lambda z, u: (0.46 * (z - d["low"][0]) / (d["high"][0] - d["low"][0])) * (1 - u) ** 1.5
    G = np.stack([prof[..., 0], (s0 + (s1 - s0) * U)[:, None] + rake(prof[..., 1], U[:, None]) - P.CG, prof[..., 1]], -1)
    look = RegularGridInterpolator((U * (s1 - s0), L), G, bounds_error=False, fill_value=None)
    ch = Chart(lambda u, v: look(np.stack(np.broadcast_arrays(u, v), -1)))
    mid = G[:, :].mean((0, 1)) * (0.75, 1, 1)
    outwards(ch, mid)
    W = s1 - s0
    top0, top, low0, low = np.cumsum(np.hypot(*np.diff(cs[0], axis=0).T))[:4]          # where the section bends
    out, pins = [], []
    v0, v1 = 0.06, L[-1] - 0.06
    midv = (top + low0) / 2
    for a, b, rows in ((0.02, 0.66, (v0, top0, top, midv, low0, v1)), (0.66, 1.42, (v0, top0, top, low0, v1)), (1.42, 2.10, (v0, top, midv, v1)), (2.10, W - 0.02, (v0, midv, v1))):
        for c, e in zip(rows[:-1], rows[1:]):
            folds = [[(-1, k), (W + 1, k)] for k in (top0, top, low0, low) if c + 0.03 < k < e - 0.03]
            p = sheet(ch, rect(a, c, b, e), 0.012, 0.022, 0.007, 0.034, float(rng.choice([0, 0.004])), h=0.07, tone=rng.uniform(), folds=folds)
            out.append(p)
            pins.append(screws(ch, p, 0.028, 0.115))
    out.append(stamp(SCREW, *(np.concatenate([k[i] for k in pins]) for i in (0, 1))))
    # its lip, its throat, the vanes
    rim = G[0]
    n = unit(np.cross(np.gradient(rim, axis=0), Y))
    n *= np.sign(np.sum(n * (rim - rim.mean(0)), 1))[:, None]
    f = np.broadcast_to(-Y, rim.shape)
    rows = np.stack([rim + n * 0.010 - f * 0.10, rim + n * 0.016 + f * 0.004, rim + n * 0.004 + f * 0.030, rim - n * 0.020 + f * 0.034, rim - n * 0.050 + f * 0.012, rim - n * 0.056 - f * 0.12], 1)
    lip = ribbon(rows, "armour", 0.35)
    if np.mean(np.sum(lip.n * (lip.v - (rim.mean(0) + Y * 0.02)) * (1, 0, 1), 1)) < 0:
        lip.n = -lip.n
        lip.faces = [(m, t[:, ::-1], q_[:, ::-1]) for m, t, q_ in lip.faces]
    out.append(lip)
    deep = []
    for u, g in ((0.0, 0.052), (0.25, 0.10), (0.55, 0.16), (0.95, 0.24)):
        i = int(u / W * (N - 1))
        c = G[i]
        m = unit(np.cross(np.gradient(c, axis=0), Y))
        m *= np.sign(np.sum(m * (c - c.mean(0)), 1))[:, None]
        w = c - m * g + Y * 0.01
        w[:, 0] = np.maximum(w[:, 0], c[:, 0].min() - 0.05)
        deep.append(w)
    deep.append(np.broadcast_to(deep[-1].mean(0) + Y * 0.02, deep[-1].shape))
    D = np.array(deep)
    i, j = np.meshgrid(np.arange(len(D) - 1), np.arange(D.shape[1] - 1), indexing="ij")
    k = D.shape[1]
    quads = np.stack([i * k + j, i * k + j + 1, (i + 1) * k + j + 1, (i + 1) * k + j], -1).reshape(-1, 4)
    nn = -unit(np.cross(np.gradient(D, axis=1), np.gradient(D, axis=0) + 1e-9))
    s_ = 1 if np.sum(nn[0] * (D[0] - D[0].mean(0))) < 0 else -1
    a_, b_, c_ = (D.reshape(-1, 3)[quads[:, e]] for e in (0, 1, 3))
    good = np.sum(np.cross(b_ - a_, c_ - a_) * (nn * s_).reshape(-1, 3)[quads[:, 0]]) > 0
    out.append(Part(D.reshape(-1, 3), (nn * s_).reshape(-1, 3), None, quads if good else quads[:, ::-1], "inside"))
    lo, hi = d["low"][0] + 0.07, d["high"][0] - 0.07
    c = cs[0]
    wall = lambda z: np.interp(z, [c[3, 1], c[2, 1], c[1, 1]], [c[3, 0], c[2, 0], c[1, 0]])
    for k in np.linspace(0.08, 0.86, 9):                               # upright vanes, leaning with the outer wall
        z = np.linspace(lo, hi, 18)
        s = s0 + rake(z, 0.0) + 0.10
        x = wall(z) - k * 0.78
        keep = x > np.array([inside(a, b) for a, b in zip(s, z)]) + 0.02
        if keep.sum() < 4:
            continue
        z, s, x = z[keep], s[keep], x[keep]
        A = np.stack([x, s - P.CG, z], -1)
        B = A + (0.050, 0.17, 0)
        out.append(ribbon(np.stack([A - X * 0.004, A + X * 0.004, B + X * 0.004, B - X * 0.004], 1), "bronze", 0.5, closed=True))
    for z in np.linspace(lo + 0.22, hi - 0.22, 3):
        s = s0 + rake(z, 0.0) + 0.085
        a = np.array([inside(s, z) + 0.01, s - P.CG, z])
        out.append(rod(a, (float(wall(z)) - 0.04, s - P.CG, z), 0.012, 12, "steel"))
    return Part.join(out)


def _flank(s, n=160, cache={}):
    """(z, x) of the hull's flank at a station, z rising."""
    k = round(s, 3)
    if k not in cache:
        q = HULL.point(np.full(n, s), np.linspace(0.10, 0.97, n) * HULL.girth(s))
        o = np.argsort(q[:, 2])
        cache[k] = (q[o, 2], q[o, 0])
    return cache[k]


# ------------------------------------------------------------------------- guns
def gun():
    """One of the two guns under the jaw: breech in an armoured box, barrel in a pierced sleeve, muzzle brake, feed."""
    d = P.GUN
    r, f, m = (np.array([q[1], q[0] - P.CG, q[2]]) for q in (d["rear"], d["front"], d["muzzle"]))
    y = unit(f - r)                                                     # along the gun, forwards
    L = float(np.linalg.norm(f - r))
    x = unit(np.cross(y, Z))
    z = np.cross(x, y)
    put = lambda p: p.move(r, x=y, z=z)                                 # drawn with x forwards, z up
    out = []
    # breech: a box with bent corners, thinner towards the barrel
    oct_ = lambda w, h, c: np.array([(-w, -h + c), (-w, h - c), (-w + c, h), (w - c, h), (w, h - c), (w, -h + c), (w - c, -h), (-w + c, -h)])[::-1]
    st = [(0.0, .10, .10, .03), (0.05, .165, .165, .045), (0.62, .185, .195, .055), (1.42, .185, .195, .055), (1.60, .165, .165, .05), (2.20, .145, .140, .05), (2.42, .115, .110, .04), (L, .085, .085, .035)]
    rows = np.array([[(s, a, b) for a, b in oct_(w, h, c)] for s, w, h, c in st])
    body = ribbon(rows, "armour", 0.4, closed=True)
    out.append(body)
    for s, w in ((0.62, .012), (1.42, .012)):                          # bands
        k = oct_(.185 + w, .195 + w, .058)
        out.append(ribbon(np.array([[(s + e, a, b) for a, b in k] for e in (-0.035, 0.035)]), "frame", 0.4, closed=True))
        for sx in (-1, 1):
            for b in (-0.09, 0.0, 0.09):
                out.append(bolt(0.012, 0.008).move((s, sx * (.185 + w), b), z=Y * sx))
    for i in range(9):                                                 # slots that let the heat out, on the flank
        for sx in (-1, 1):
            out.append(box((0.026, 0.012, 0.19), 0.003, "inside").move((0.80 + 0.058 * i, sx * 0.1835, 0.0), x=unit(np.array([1.0, 0, 0.0])), y=Y))
    for i in range(6):                                                 # and on top of the forward part
        out.append(box((0.030, 0.17, 0.012), 0.003, "inside").move((1.68 + 0.075 * i, 0, np.interp(1.68 + 0.075 * i, [1.60, 2.20], [.165, .140]) - 0.004)))
    out.append(lathe([(0.0, 0), (0.07, 0), (0.085, -0.03), (0.085, -0.10), (0.05, -0.13), (0, -0.13)][::-1], 28, 0.003, "steel").move((0.0, 0, 0), z=X))
    out = [put(p) for p in out]
    # barrel
    y2 = unit(m - f)
    B = float(np.linalg.norm(m - f))
    e = lambda p: p.move(f, z=y2, x=x)
    out.append(e(lathe([(0.0, -0.10), (0.092, -0.10), (0.092, 0.03), (0.078, 0.05), (0.078, 0.62), (0.084, 0.63), (0.084, 0.69), (0.070, 0.71), (0.0, 0.71)], 32, 0.003, "frame")))
    for ring in range(6):                                              # pierced sleeve
        out.append(e(ring_of(lathe([(0.0135, 0), (0.0135, 0.0035), (0, 0.0035)], 12, 0.001, "inside").move((0, 0, 0), z=X), 8, 0.0765, 22.5 * (ring % 2)).move((0, 0, 0.115 + 0.085 * ring))))
    out.append(e(lathe([(0.0, 0.70), (0.050, 0.70), (0.046, B - 0.36), (0.0, B - 0.36)], 32, 0.002, "steel")))
    out.append(e(lathe([(0.046, 0.98), (0.060, 0.99), (0.060, 1.05), (0.046, 1.06)], 28, 0.002, "bronze")))
    k = B - 0.40                                                        # muzzle brake: three cups
    out.append(e(lathe([(0.046, k), (0.066, k + 0.02), (0.066, k + 0.075), (0.050, k + 0.085), (0.050, k + 0.115), (0.074, k + 0.125), (0.074, k + 0.185), (0.052, k + 0.195), (0.052, k + 0.225), (0.080, k + 0.235), (0.082, k + 0.335), (0.070, k + 0.40), (0.040, k + 0.40), (0.036, k + 0.30), (0, k + 0.30)], 36, 0.003, "armour", heat=([k, k + 0.4], [0.35, 0.9]))))
    # two yokes hang it on the jaw, a flexible chute feeds it
    for s in (0.42, 1.95):
        c = r + y * s + z * 0.14
        s_ = c[1] + P.CG
        a = HULL.share(s_, 4.02) * HULL.girth(s_)
        h = HULL.point(s_, a)
        ax = unit(h - c + 1e-6)
        ln = float(np.linalg.norm(h - c)) + 0.05
        for dx in (-0.075, 0.075):
            out.append(ribbon(np.stack([np.array([c + x * dx + y * a_ * (1 - 0.35 * t) + ax * ln * t + x * b_ for a_, b_ in ((-0.17, -0.013), (0.17, -0.013), (0.17, 0.013), (-0.17, 0.013))]) for t in (0.0, 1.0)]), "frame", 0.4, closed=True))
        out.append(rod(c - x * 0.13 + z * 0.02, c + x * 0.13 + z * 0.02, 0.026, 18, "chrome"))
    q = spline([r + y * 1.10 - x * 0.12 + z * 0.17, r + y * 1.02 - x * 0.20 + z * 0.34, r + y * 0.98 - x * 0.24 + z * 0.62], 15)
    for i in range(14):
        d_ = q[i + 1] - q[i]
        out.append(box((0.060, 0.15, 0.030), 0.004, "bronze" if i % 2 else "frame").move(q[i], z=d_, x=x))
    return Part.join(out)


# ------------------------------------------------------------------------- the back
def spine(s, k):
    """A blade on the back, k: its size. Its two cheeks hold a stack of fins between them: it cools the drive of the wings."""
    top = lambda q: float(HULL.point(q, 0.0)[2])
    y = lambda q: q - P.CG
    c = 0.66 * k                                                        # chord at the foot
    foot = np.array([(0, y(s), top(s) + 0.01), (0, y(s + c), top(s + c) + 0.01)])
    h = 0.60 * k
    tip = np.array([(0, y(s + 0.98 * k), top(s + 0.6 * k) + h * 0.96), (0, y(s + 1.14 * k), top(s + 0.6 * k) + h)])
    out = []
    n = 9
    t = np.linspace(0, 1, n)[:, None]
    lead = foot[0] * (1 - t) + tip[0] * t + (Z - Y) * 0.05 * k * np.sin(np.pi * t)
    trail = foot[1] * (1 - t) + tip[1] * t - Y * 0.10 * k * np.sin(np.pi * t)
    w = (0.062 * k * (1 - t[:, 0]) ** 0.8 + 0.010)[:, None] * X
    d = unit(trail - lead)
    ch = np.linalg.norm(trail - lead, axis=1)[:, None]
    e = np.minimum(0.30 * ch, 0.10)
    rows = np.stack([lead - w * 0.08, lead + d * e - w, trail - d * e * 0.8 - w, trail - w * 0.08, trail + w * 0.08, trail - d * e * 0.8 + w, lead + d * e + w, lead + w * 0.08], 1)
    out.append(ribbon(rows[:, ::-1], "armour", 0.35, closed=True))
    x = np.linspace(s - 0.09 * k, s + c + 0.05 * k, 12)                 # its shoe
    wd = 0.085 * np.interp(np.linspace(0, 1, 12), [0, .12, .85, 1], [0.35, 1, 1, 0.55])[:, None]
    z = np.array([top(q) for q in x])
    base = np.stack([0 * x, y(x), z], 1)
    rows = np.stack([base + X * wd - Z * 0.03, base + X * wd + Z * 0.028, base + X * wd * 0.72 + Z * 0.052, base - X * wd * 0.72 + Z * 0.052, base - X * wd + Z * 0.028, base - X * wd - Z * 0.03], 1)
    out.append(ribbon(rows, "frame", 0.4))
    for q in np.linspace(0.12, 0.88, 4):
        for sx in (-1, 1):
            i = q * 11
            p = np.array([np.interp(i, range(12), base[:, a]) for a in range(3)])
            out.append(bolt(0.012, 0.008).move(p + X * sx * 0.074 + Z * 0.036, z=unit(np.array([0.55 * sx, 0, 1.0]))))
    return Part.join(out)


def spines():
    return Part.join([spine(s, k) for s, k in P.SPINES])


def tail_barbs(i):
    """Blades of ring i of the tail: one on the back, one on each flank."""
    skin, a, b = P.tail_segment(i)
    out = []
    for g, k, m in ((0, 1.0, "armour"), (2, 0.52, "armour")):
        k = k * float(np.interp(i, [0, 3, 6], [0.95, 0.85, 0.62]))
        s = np.array([b - 0.86 * k, b - 0.02])
        f = skin.share(s, g) * skin.girth(s)
        p = skin.point(s, f)
        n = skin.normal(s, f) if g == 0 else unit(skin.normal(s, f + 0.03) + skin.normal(s, f - 0.03))
        n = unit(n * (1, 0, 1))
        across = unit(np.cross(n[1], Y))
        t = np.linspace(0, 1, 8)[:, None]
        tip = p[1] + Y * 0.44 * k + n[1] * 0.42 * k
        lead = p[0] * (1 - t) + (tip - Y * 0.10 * k) * t + n[0] * 0.05 * k * np.sin(np.pi * t)
        trail = p[1] * (1 - t) + tip * t - Y * 0.07 * k * np.sin(np.pi * t)
        lead[0] -= n[0] * 0.03
        trail[0] -= n[1] * 0.03
        w = (0.040 * k * (1 - t[:, 0]) ** 0.8 + 0.007)[:, None] * across
        d = unit(trail - lead)
        e = np.minimum(0.32 * np.linalg.norm(trail - lead, axis=1), 0.07)[:, None]
        rows = np.stack([lead - w * 0.08, lead + d * e - w, trail - d * e * 0.8 - w, trail - w * 0.08, trail + w * 0.08, trail - d * e * 0.8 + w, lead + d * e + w, lead + w * 0.08], 1)
        c = ribbon(rows, m, 0.35, closed=True)
        if np.sum(c.n * (c.v - c.v.mean(0)) @ np.abs(across)) < 0:
            c = ribbon(rows[:, ::-1], m, 0.35, closed=True)
        out.append(c)
        if g:
            out.append(c.mirror())
    return Part.join(out)


def sting():
    """The end of the tail: a long lance between two short blades. It reads the sand ahead of a storm, and draws its lightning."""
    skin, a, b = P.tail_segment(len(P.TAIL_LENGTHS) - 1)
    c = np.array([0, b - P.CG, float(P.tail_axis(b))])
    q = spline([c + (0, 0.08, 0.0), c + (0, 0.55, 0.10), c + (0, 1.15, 0.30), c + (0, 1.95, 0.70)], 40)
    r = np.interp(np.linspace(0, 1, 40), [0, .08, .16, .18, .5, .52, 1], [.105, .105, .080, .062, .046, .038, .004])
    out = [tube(q, r, 20, "steel", 0.4)]
    for i, k in ((3, 1.25), (8, 1.35), (20, 1.4)):
        out.append(lathe([(r[i] * 1.02, -0.05), (r[i] * k, -0.035), (r[i] * k, 0.035), (r[i] * 1.02, 0.05)], 28, 0.003, "bronze").move(q[i], z=q[i + 1] - q[i - 1]))
    for sx in (-1, 1):
        t = np.linspace(0, 1, 10)[:, None]
        p0, p1 = c + (0.11 * sx, 0.0, -0.02), c + (0.34 * sx, 0.95, 0.12)
        mid = p0 * (1 - t) + p1 * t + X * sx * 0.10 * np.sin(np.pi * t)
        w = 0.085 * (1 - t) ** 0.7 + 0.004
        rows = np.stack([mid - Z * w, mid + X * sx * w * 0.35, mid + Z * w, mid - X * sx * w * 0.35], 1)
        g = ribbon(rows if sx > 0 else rows[:, ::-1], "armour", 0.35, closed=True)
        out.append(g)
    return Part.join(out)
