"""The wings: a pleated frame of spars and ribs, filled with overlapping leaves of bronze gauze.

The leaves are hinged on their front edge: they open like shutters on the way up, and close on
the way down. Wing axes: x along the span, y towards the trailing edge, z up; origin on the hinge.
"""
from __future__ import annotations

import numpy as np
import shapely
from shapely.geometry import LineString, Polygon, box as rect
from shapely.ops import linemerge, unary_union

import thopter_plan as P
import wing_plan as W
from parts import Part, actuator, bolt, hose, largest, plate, rod, sheet, tube, unit
from skin import Chart

RAD = dict(R=(.066, .015), C=(.052, .012), Sc=(.034, .015))            # half widths of the spars, root and tip


def skin_of(d):
    c = Chart(lambda u, v: np.stack([u, v, d["height"](u, v)], -1))
    c.out = lambda p: np.broadcast_to((0.0, 0.0, 1.0), p.shape)
    return c


def frame_of(d, which):
    """Spars, ribs, hem."""
    L, H = d["length"], d["height"]
    out, axes = [], []
    lead = np.linspace(P.ROOT, 0.996, 150) * L
    lines = dict(d["spars"])
    lines["C"] = np.c_[lead, d["lead"](lead)]
    for k, p in lines.items():
        n = 110 if k in RAD else 70
        t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))]
        q = np.linspace(0, t[-1], n)
        u, v = np.interp(q, t, p[:, 0]), np.interp(q, t, p[:, 1])
        a, b = RAD.get(k, (.024, .0055))
        x = (u / L - P.ROOT) / (1 - P.ROOT)
        r = b + (a - b) * (1 - x) ** (1.15 if k in RAD else 1.7)
        if k not in RAD:
            r = np.maximum(r * np.interp(q / q[-1], [0, .8, 1], [1, 1, .7]), .005)
        out.append(tube(np.c_[u, v, H(u, v)], r, 14 if k in RAD else 10, "spar" if k in RAD else "bronze", tone=0.45, up=(0, 0, 1), flat=np.where(k == "C", 0.72, 1.45)))
        axes.append(LineString(np.c_[u, v]))
    trail = np.linspace(0.108, 0.999, 170) * L
    v = d["trail"](trail)
    out.append(tube(np.c_[trail, v, H(trail, v)], np.interp(trail / L, [.1, 1], [.011, .006]), 8, "bronze", up=(0, 0, 1)))
    axes.append(LineString(np.c_[trail, v]))
    known = unary_union([a.buffer(0.007) for a in axes])
    net = unary_union([shapely.set_precision(c, 5e-4).exterior for c in d["cells"]])
    net = linemerge(net) if net.geom_type != "LineString" else net
    ribs = 0
    for g in getattr(net, "geoms", [net]):
        g = g.difference(known)
        for e in getattr(g, "geoms", [g]):
            if e.is_empty or e.length < 0.02:
                continue
            c = np.array(e.simplify(0.002).coords)
            c[0] -= unit(c[1] - c[0]) * 0.007
            c[-1] += unit(c[-1] - c[-2]) * 0.007
            t = np.r_[0, np.cumsum(np.linalg.norm(np.diff(c, axis=0), axis=1))]
            k = np.linspace(0, 1, 6)
            p = np.stack([np.interp(k * t[-1], t, c[:, i]) for i in (0, 1)], 1)
            x = p[:, 0].mean() / L
            r = (0.0085 - 0.0045 * x) * (1 + 0.95 * np.abs(2 * k - 1) ** 5)
            out.append(tube(np.c_[p, H(p[:, 0], p[:, 1])], r, 6, "bronze", tone=0.5, up=(0, 0, 1), flat=1.7, caps=False))
            ribs += 1
    return Part.join(out), ribs


def leaves(d, width=0.060, lap=0.010, seed=4, opening=32.0):
    """Every cell behind the main spar, filled with overlapping leaves; and the same leaves open."""
    H = d["height"]
    rng = np.random.default_rng(seed)
    R = d["spars"]["R"]
    names = [k for k in d["spars"] if k not in ("Sc",)]
    V, N, Q, U, E, T, O = [], [], [], [], [], [], []
    base = 0
    solid = []
    for c in d["cells"]:
        m = np.array(c.representative_point().coords[0])
        if m[1] < np.interp(m[0], R[:, 0], R[:, 1]) or m[0] > 0.925 * d["length"]:      # in front of the main spar, and at the tip: solid sheets
            solid.append(c)
            continue
        best, ang = 9.0, 0.0                                           # leaves run beside the nearest vein
        for k in names:
            p = d["spars"][k]
            i = np.argmin(np.hypot(*(p - m).T))
            q = np.hypot(*(p[i] - m))
            if q < best:
                g = p[min(i + 1, len(p) - 1)] - p[max(i - 1, 0)]
                best, ang = q, np.arctan2(g[1], g[0])
        cs, sn = np.cos(ang), np.sin(ang)
        pts = np.array(c.buffer(-0.003).exterior.coords) if c.area > 1e-3 else np.zeros((0, 2))
        if len(pts) < 4:
            continue
        x, e = pts @ (cs, sn), pts @ (-sn, cs)
        e0, e1 = e.min(), e.max()
        n = max(int(round((e1 - e0) / width)), 1)
        w = (e1 - e0) / n
        poly = Polygon(np.c_[x, e])
        for i in range(n):
            strip = largest(poly.intersection(rect(-99, e0 + i * w, 99, min(e0 + (i + 1) * w + lap, e1))))
            if strip.area < 4e-4:
                continue
            xs0, xs1 = strip.bounds[0] + 5e-4, strip.bounds[2] - 5e-4
            xs = np.sort(np.r_[np.linspace(xs0, xs1, max(int((xs1 - xs0) / 0.055), 2) + 1), np.clip(np.array(strip.exterior.coords)[:, 0], xs0, xs1)])
            kept = []                                                  # of two stations side by side, the wider one stays
            for a in np.unique(xs):
                b = strip.intersection(LineString([(a, -99), (a, 99)])).bounds
                if not len(b):
                    continue
                if kept and a - kept[-1][0] < 2.5e-3:
                    if b[3] - b[1] > kept[-1][2] - kept[-1][1]:
                        kept[-1] = (a, b[1], b[3])
                    continue
                kept.append((a, b[1], b[3]))
            if len(kept) < 2:
                continue
            xs, lo, hi = np.array(kept).T
            k = len(xs)
            t = np.array([0.0, 0.33, 0.67, 1.0])
            ev = lo[:, None] + (hi - lo)[:, None] * t
            xv = np.repeat(xs[:, None], 4, 1)
            uu, vv = xv * cs - ev * sn, xv * sn + ev * cs
            s = (ev - (e0 + i * w)) / (w + lap)
            ww = H(uu, vv) - 0.0035 + 0.0085 * s + 0.0045 * np.sin(np.pi * np.clip(s, 0, 1)) + rng.uniform(-.0008, .0008)
            p = np.stack([uu, vv, ww], -1)
            g = unit(np.cross(np.gradient(p, axis=0), np.gradient(p, axis=1)))
            if g[..., 2].mean() < 0:
                g = -g
            dz = np.sin(np.radians(opening)) * (ev - lo.min())       # turned about the front edge
            dv = (1 - np.cos(np.radians(opening))) * (ev - lo.min())
            o = p - np.stack([-dv * sn, dv * cs, dz], -1)
            i_, j_ = np.meshgrid(np.arange(k - 1), np.arange(3), indexing="ij")
            q = np.stack([i_ * 4 + j_, (i_ + 1) * 4 + j_, (i_ + 1) * 4 + j_ + 1, i_ * 4 + j_ + 1], -1).reshape(-1, 4) + base
            if np.cross(p[1:, :-1] - p[:-1, :-1], p[:-1, 1:] - p[:-1, :-1])[..., 2].sum() < 0:
                q = q[:, ::-1]
            V.append(p.reshape(-1, 3)); N.append(g.reshape(-1, 3)); Q.append(q); O.append(o.reshape(-1, 3))
            U.append(np.c_[xv.ravel(), (ev - lo[:, None]).ravel()])
            E.append(np.minimum(ev - lo[:, None], hi[:, None] - ev).ravel())
            T.append(np.full(4 * k, rng.uniform()))
            base += 4 * k
    p = Part(np.concatenate(V), np.concatenate(N), None, np.concatenate(Q), "leaf", np.concatenate(U), edge=np.concatenate(E), tone=np.concatenate(T))
    return p, np.concatenate(O), solid


def leading_edge(d, solid, which):
    """Solid riveted sheets in front of the main spar, on both faces; the weight and lamp near the tip."""
    c = skin_of(d)
    L = d["length"]
    out = []
    rng = np.random.default_rng(8)
    pod = []
    for g in solid:
        x = g.centroid.x / L
        if P.STIGMA[0] < x < P.STIGMA[1]:
            pod.append(g)
            continue
        if min(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]) < 0.02:
            continue
        for lift, sgn in ((0.004, 1), (-0.004, -1)):
            p = sheet(c, g, 0.004, 0.0, 0.0015, 0.002, 0.0, h=0.06, tone=rng.uniform(), mat="spar", step=0.06)
            if p is None:
                continue
            p.v = p.v + (0, 0, lift)
            if sgn < 0:
                p.n = -p.n
                p.faces = [(m, t[:, ::-1], q[:, ::-1]) for m, t, q in p.faces]
            out.append(p)
    if pod:
        a, b = P.STIGMA[0] * L, P.STIGMA[1] * L
        u = np.linspace(a - 0.05, b + 0.05, 40)
        t = (u - u[0]) / (u[-1] - u[0])
        v = d["lead"](u) + 0.045
        r = 0.052 * np.sqrt(np.clip(1 - (2 * t - 1) ** 6, 0.0, 1)) + 0.004
        path = np.c_[u, v, d["height"](u, v)]
        out.append(tube(path, r, 18, "frame", 0.4, up=(0, 0, 1), flat=0.62))
        k = slice(15, 26)
        out.append(tube(path[k] - (0, 0.034, 0), 0.020, 14, "lamp", up=(0, 0, 1), flat=0.8))
        for i in (8, 12, 28, 32):
            out.append(tube([path[i] - (0.012, 0, 0), path[i] + (0.012, 0, 0)], r[i] + 0.006, 20, "steel", up=(0, 0, 1), flat=0.66))
    return Part.join(out)


def nodus(d):
    """The joint half way along the leading edge: two forks, a pin, a ram that locks it."""
    L, H = d["length"], d["height"]
    u0 = P.NODUS * L
    at = lambda u, k: np.array([u, float(np.interp(u, *(d["spars"]["R"].T if k == "R" else (np.linspace(0, L, 9), d["lead"](np.linspace(0, L, 9)))))), 0.0])
    lift = lambda p: p + (0, 0, float(H(p[0], p[1])))
    a, b = lift(at(u0, "C")), lift(at(u0, "R"))
    out = []
    for s, m in ((-1, "frame"), (1, "frame")):
        g = Polygon([(-0.02, -0.055), (0.17, -0.040), (0.21, 0.0), (0.21, 0.13), (0.17, 0.185), (-0.02, 0.205), (-0.05, 0.16), (-0.05, -0.02)])
        g = g.difference(shapely.geometry.Point(0.125, 0.085).buffer(0.030)).difference(shapely.geometry.Point(0.06, 0.125).buffer(0.018))
        p = plate(g, 0.014, 0.003, m, corner=0.012, step=0.03)
        for z in (0.052, -0.030) if s > 0 else (0.036, -0.014):
            out.append(p.move(a + (0, 0, z), x=(s, 0, 0), z=(0, 0, s)) if s > 0 else p.mirror().move(a + (0, 0, z)))
    out.append(rod(a + (0, 0.02, -0.062), a + (0, 0.02, 0.082), 0.021, 18, "chrome"))
    out.append(rod(b + (0, 0.02, -0.062), b + (0, 0.02, 0.082), 0.017, 18, "chrome"))
    for q in (a, b):
        for z, s in ((0.060, 1), (-0.040, -1)):
            out.append(bolt(0.022, 0.014).move(q + (0, 0.02, z), z=(0, 0, s)))
    for k, u in (("R", u0 - 0.34), ("R", u0 + 0.30), ("C", u0 - 0.30), ("C", u0 + 0.26)):
        q = lift(at(u, k))
        r = 0.052 if k == "R" else 0.044
        out.append(tube([q - (0.018, 0, 0), q + (0.018, 0, 0)], r, 22, "steel", up=(0, 0, 1), flat=1.25 if k == "R" else 0.8))
    p0, p1 = lift(at(u0 - 0.72, "R")) + (0, 0, 0.075), b + (-0.06, 0, 0.070)
    out.append(actuator(p0, p1, 0.024, 0.62, axis=(0, 1, 0)))
    out.append(hose([p0 + (0.08, 0.02, 0.01), p0 + (0.0, 0.06, 0.02), p0 + (-0.25, 0.03, -0.01), p0 + (-0.6, 0.0, -0.02)], 0.008))
    return Part.join(out)


def wing(which):
    d = W.wing(which)
    fr, ribs = frame_of(d, which)
    lf, opened, solid = leaves(d)
    le = leading_edge(d, solid, which)
    return dict(frame=Part.join([fr, le, nodus(d)]), leaves=lf, opened=opened, plan=d, ribs=ribs)


if __name__ == "__main__":
    import time
    for w in P.WINGS:
        t = time.time()
        k = wing(w)
        print(w, "ribs", k["ribs"], "frame", len(k["frame"].v), "leaves", len(k["leaves"].v), "%.1fs" % (time.time() - t))
