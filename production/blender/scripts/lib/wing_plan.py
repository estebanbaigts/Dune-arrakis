"""Veins of the wings: main spars fan out from the root, ribs close cells between them.

The cells follow the way real insect wings are laid out (Hoffmann et al., PNAS 2018): the
regions between the main veins are filled by evenly spread centres, and the ribs run half
way between neighbours.
"""
from __future__ import annotations

import numpy as np
import shapely
from scipy.interpolate import PchipInterpolator
from shapely.geometry import LineString, MultiPoint, Point, Polygon
from shapely.ops import polygonize, unary_union

import thopter_plan as P

# name, start (share of the span), share of the chord there, end on the trailing edge, bend
MAIN = {
    "fore": [("RP1", .097, .30, .955, 3.6), ("IR", .099, .37, .850, 3.0), ("RP2", .101, .45, .720, 2.7), ("MA", .103, .54, .570, 2.3), ("MP", .103, .63, .420, 1.9), ("CuA", .100, .74, .275, 1.6)],
    "mid": [("RP1", .097, .29, .955, 3.6), ("IR", .099, .36, .860, 3.1), ("RP2", .101, .43, .740, 2.8), ("RP3", .103, .50, .610, 2.5), ("MA", .104, .57, .480, 2.2), ("MP", .103, .65, .350, 1.9), ("CuA", .100, .75, .235, 1.6)],
    "hind": [("RP1", .097, .26, .955, 3.8), ("IR", .099, .31, .860, 3.3), ("RP2", .101, .37, .745, 3.0), ("RP3", .103, .43, .620, 2.7),
             ("MA", .104, .50, .495, 2.4), ("MP", .104, .58, .370, 2.1), ("CuA", .102, .66, .255, 1.8), ("AA", .098, .77, .170, 1.4)],
}
# how the wing is pleated: height of each vein, as a share of the pleat's depth
PLEAT = dict(C=.30, Sc=-.95, R=1.0, RP1=-.40, IR=.38, RP2=-.42, RP3=.36, MA=-.38, MP=.34, CuA=-.32, AA=.28, T=0.0)


def pleat_depth(x):
    return 0.024 + 0.066 * (1 - x) ** 1.6


def wing(which, cell=0.052, seed=3):
    """dict: outline, spars {name: (n, 2)}, cells [polygons], all in metres in the wing's plane."""
    u, lead, trail = P.wing_outline(which)
    L = u[-1]
    fl, ft = PchipInterpolator(u, lead), PchipInterpolator(u, trail)
    outline = Polygon(np.r_[np.c_[u, lead], np.c_[u, trail][::-1]]).buffer(0)
    at = lambda x, c: np.c_[x * L, fl(x * L) * (1 - c) + ft(x * L) * c]
    spars = {}
    x = np.linspace(P.ROOT + 0.001, 0.985, 160)                        # R: along the leading edge, to the tip
    gap = np.interp(x, [P.ROOT, .16, .5, .86, 1], [.085, .15, .14, .10, .03])
    spars["R"] = np.c_[x * L, fl(x * L) + gap]
    x = np.linspace(P.ROOT + 0.001, P.NODUS, 80)                                # Sc: ends on the nodus
    spars["Sc"] = np.c_[x * L, fl(x * L) + 0.070 * np.clip((P.NODUS - x) / 0.10, 0, 1) ** 0.5]
    for name, x0, c0, x1, bend in MAIN[which]:
        t = np.linspace(0, 1, 110)
        spars[name] = at(x0 + (x1 - x0) * t, _fan(t, c0, bend))
    cuts = [LineString(np.vstack([2 * v[0] - v[1], v, v[-1] + (v[-1] - v[-2]) * (8 if k == "R" else 1)])) for k, v in spars.items() if k != "Sc"]
    cuts += [LineString(at(np.full(2, .108), np.array([-.2, 1.2])))]   # the arculus closes the fan at the root
    regions = [g for g in polygonize(unary_union([outline.exterior] + cuts)) if g.area > 1e-3 and outline.contains(g.representative_point())]
    rng = np.random.default_rng(seed)
    cells = []
    for g in regions:
        cells += _cells(g, cell, L, rng)
    names = ["C", "Sc", "R"] + [m[0] for m in MAIN[which]] + ["T"]
    grid = np.linspace(P.ROOT, 1, 400)
    lines = np.stack([fl(grid * L)] + [np.interp(grid * L, spars[k][:, 0], spars[k][:, 1], right=np.nan) for k in names[1:-1]] + [ft(grid * L)], 1)

    def height(u, v):
        """Height of the pleated surface above the wing's plane."""
        u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
        x = np.clip(u / L, P.ROOT, 1)
        vv = v.ravel()
        q = np.stack([np.interp(x.ravel(), grid, np.nan_to_num(lines[:, k], nan=9.0)) for k in range(len(names))], 1)
        h = np.tile([PLEAT[k] for k in names], (len(vv), 1))
        past = np.clip((x.ravel() - P.NODUS + 0.02) / 0.05, 0, 1)      # the second vein ends on the joint
        past = past * past * (3 - 2 * past)
        q[:, 1] = q[:, 0] + (q[:, 2] - q[:, 0]) * np.where(q[:, 1] < 8, np.clip((q[:, 1] - q[:, 0]) / np.maximum(q[:, 2] - q[:, 0], 1e-6), 0, 1), 0.5)
        h[:, 1] = h[:, 1] * (1 - past) + 0.5 * (h[:, 0] + h[:, 2]) * past
        q = np.maximum.accumulate(np.minimum(q, q[:, -1:]), 1)         # veins that already met the trailing edge
        k = np.clip((vv[:, None] >= q).sum(1) - 1, 0, len(names) - 2)
        r = np.arange(len(vv))
        a, b = q[r, k], q[r, k + 1]
        out = h[r, k] + (h[r, k + 1] - h[r, k]) * np.clip((vv - a) / np.maximum(b - a, 1e-6), 0, 1)
        c = np.maximum(q[:, -1] - q[:, 0], 1e-3)
        t = np.clip((vv - q[:, 0]) / c, 0, 1)
        return (out * pleat_depth(x.ravel()) + 0.17 * c * t * (1 - t)).reshape(u.shape)

    return dict(outline=outline, spars=spars, cells=cells, length=L, height=height, lead=fl, trail=ft)


def _fan(t, c0, bend):
    """Runs beside the leading edge, then turns towards the trailing edge."""
    return c0 * (1 - t) ** 1.3 + t ** bend


def _cells(region, area, L, rng):
    """Evenly spread cells (Lloyd): smaller towards the tip, never thinner than a hand."""
    x = region.centroid.x / L
    n = max(1, int(round(region.area / (area * (1.25 - 0.55 * x)))))
    b = region.bounds
    width = region.area / max(region.length / 2, 1e-6)
    n = max(n, int(region.length / 2 / max(3.2 * width, 0.30)))       # thin strips become ladders
    if n < 2:
        return [region]
    pts = []
    while len(pts) < n:
        q = Point(rng.uniform(b[0], b[2]), rng.uniform(b[1], b[3]))
        if region.contains(q):
            pts.append((q.x, q.y))
    for _ in range(40):
        vor = shapely.voronoi_polygons(MultiPoint(pts), extend_to=region.envelope.buffer(1))
        parts = [region.intersection(v) for v in vor.geoms]
        parts = [max(p.geoms, key=lambda q: q.area) if p.geom_type != "Polygon" and hasattr(p, "geoms") else p for p in parts]
        parts = [p for p in parts if p.geom_type == "Polygon" and p.area > 1e-5]
        pts = [(p.centroid.x, p.centroid.y) for p in parts]
    return parts


if __name__ == "__main__":
    for w in P.WINGS:
        d = wing(w)
        print(w, "cells", len(d["cells"]), "area %.1f m2" % d["outline"].area, "covered %.3f" % (sum(c.area for c in d["cells"]) / d["outline"].area))
