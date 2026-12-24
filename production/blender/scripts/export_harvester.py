"""Hands the spice harvester over to the website.

    python production/blender/scripts/export_harvester.py --out DIR

It opens no scene: the machine is built again, by the same code as in Blender. Written to DIR, for pack_harvester.mjs:

  harvester.json   pieces, where they stand, materials, skeleton, everything needed to move it
  harvester.bin    their triangles, in metres, x left, y up, z ahead

Only what can be seen from outside is kept: from both faces of every triangle, rays are sent out. What never reaches the
open air is left out, but for the neighbours of what does. In its place stands a heart: a plain dark body, a hand behind
the plates, so that neither light nor sight goes through the machine by the gaps between them. Other rays tell how much of
the sky each point sees, on which side it is open, and how deep in a corner it is; how much light the sand around sends it,
where the machine leaves it in the sun, and the machine itself: of the sky, of the sun wherever it stands, of its own lamps.
A piece that exists on both sides, or at each of the tracks, is written once.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import numpy as np  # noqa: E402

import build_harvester as B  # noqa: E402
import harvester_fit as F  # noqa: E402
import harvester_head as D  # noqa: E402
import harvester_hull as U  # noqa: E402
import harvester_motion as K  # noqa: E402
import harvester_plan as P  # noqa: E402
import harvester_rig as R  # noqa: E402
import harvester_shell as H  # noqa: E402
import harvester_tracks as T  # noqa: E402
from parts import unit  # noqa: E402

SITE = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)              # to x left, y up, z ahead
FLIP = np.array([-1.0, 1, 1])
MARKS = ("mark_rust", "mark_dark")
CLEAR = (*MARKS, "glass")                                               # they stop neither light nor sight
LAMPS = dict(glow=95.0, screen=14.0, lamp=240.0)                        # how strong its lights are, as in lib/harvester_shader.py; the beacons only turn when it is called back
METAL, SAND = 0.141, 0.319                                              # how much green light they send back once it has met something, in the film (film_harvester.quick)
ROOM = np.array([[-1.98, -9.86, 2.79], [1.98, -6.95, 3.92]])            # the bridge, lit from inside: its windows show all of it
WHOLE = ("paint", "armour", "paint_dark", "rust", "mark_rust", "mark_dark", "frame", "bronze", "metal", "steel", "chrome", "titan", "rubber", "inside", "tread", "cloth", "glass", "glow", "beacon", "lamp", "screen")


def listed():
    """What the machine is made of: a part, where each copy of it stands on the left side (or in the middle) and which bone carries it."""
    out = []
    add = lambda name, part, copies, twin=False, turns=None, bend=None: out.append(dict(name=name, part=part, copies=[(np.asarray(a, float), b) for a, b in copies], twin=twin, turns=turns, bend=bend))
    for n, (p, both, bone) in B.pieces().items():
        bend = None if bone else R.snout_weights(p.bend) if n == "snout" else R.hose_weights(n.split("_")[1], p.v, "L")
        add(n, p, [((0, 0, 0), bone and bone + ("_L" if both and bone != "body" else ""))], both, (2, (*P.FUNNEL, 0)) if n == "crown" else None, bend)
    add("turret", F.turret(), [(F.turret_foot(), "turret_L")], True)
    add("fan", U.fan(), [(at, f"fan_{i + 1}") for i, at in enumerate(U.FANS)], turns=(1, (0, 0, 0)))
    at = {w: T.unit_at(w) for w in P.LEGS}
    for k, p in (("carriage", T.carriage()), ("guards", T.guards())):
        add(f"track_{k}", p, [(at[w], f"unit_{w}_L") for w in P.LEGS], True)
    for s, m in (("L", 1), ("R", -1)):
        add(f"track_marks_{s}", F.track_marks(m), [(at[w] * (m, 1, 1), f"unit_{w}_{s}") for w in P.LEGS])
    for k, (p, axles, _) in T.wheels().items():
        add(f"wheel_{k}", p, [(at[w] + (0, y, z), f"wheel_{w}_{k}{i}_L") for w in P.LEGS for i, (y, z) in enumerate(axles)], True, (0, (0, 0, 0)))
    return out


def corners(part):
    """Its triangles, the material of each point; a point shared by two materials becomes two."""
    v, t, slot = [], [], []
    owner = np.full(len(part.v), -1)
    extra, n = [], len(part.v)
    for mat, a, q in part.faces:
        f = np.concatenate([a, q[:, (0, 1, 2)], q[:, (0, 2, 3)]]) if len(q) else np.asarray(a)
        if not len(f):
            continue
        m, used = WHOLE.index(mat), np.unique(f)
        clash = used[(owner[used] >= 0) & (owner[used] != m)]
        if len(clash):
            to = np.arange(n)
            to = np.r_[to, np.zeros(0, int)]
            new = n + sum(len(e) for e, _ in extra) + np.arange(len(clash))
            to[clash] = new
            f = to[f]
            extra.append((clash, m))
        owner[used[owner[used] < 0]] = m
        t.append(f)
    keep = np.concatenate([np.arange(n), *[e for e, _ in extra]]).astype(int)
    slot = np.concatenate([owner, *[np.full(len(e), m) for e, m in extra]]).astype(int)
    return np.concatenate(t).astype(np.int32), keep, slot


# ------------------------------------------------------------------------- light
_some = np.random.default_rng(3).dirichlet((1, 1, 1), 28)
ENDS, ALL_OVER, ALL_OVER_AGAIN = np.array([[.90, .05, .05], [.05, .90, .05], [.05, .05, .90], [.48, .48, .04], [.04, .48, .48], [.48, .04, .48]]), _some[:8], _some[8:]


def directions(n):
    """Evenly spread over the sphere."""
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    a = np.pi * (1 + 5 ** 0.5) * i
    r = np.sqrt(1 - z * z)
    return np.c_[r * np.cos(a), r * np.sin(a), z].astype(np.float32)


def suns():
    """Where the sun may stand (x to the left of the machine, y back, z up): where it stands in the film; the same place for the other side of the machine;
    and all around, low and high. Then how much each of them counts."""
    from film_harvester import SUN, YAW
    a, e, y = np.radians((SUN["az"], SUN["el"], YAW))
    s = np.array([np.sin(a) * np.cos(e), np.cos(a) * np.cos(e), np.sin(e)])
    s = np.array([-s[0] * np.sin(y) + s[1] * np.cos(y), -s[0] * np.cos(y) - s[1] * np.sin(y), s[2]])
    round_ = [(np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)) for e, k in ((np.radians(13), 10), (np.radians(42), 5)) for a in 2 * np.pi * np.arange(k) / k]
    return np.array([s, s * FLIP, *round_], np.float32), np.array([4.0, 4.0, *([1.0] * 10), *([0.6] * 5)])


class World:
    """The whole machine standing on the sand, for rays."""
    suns, bright = np.zeros((0, 3), np.float32), None

    def __init__(self, v, f):
        from embreex import rtcore_scene as rs
        from embreex.mesh_construction import TriangleMesh
        self.scene = rs.EmbreeScene()
        TriangleMesh(self.scene, v.astype(np.float32), f.astype(np.int32))
        self.v, self.f, self.lit = v, f, None

    def free(self, p, w):
        """True where nothing stands in the way of a ray towards w."""
        return self.scene.run(p, np.repeat(w[None], len(p), 0), query="INTERSECT") < 0

    def look(self, p, w, near=0.3):
        """What comes from the direction w: 1 the sky, less the sand that the machine keeps in the shade, 0 the machine itself. Where something,
        machine or sand, stands within a metre and a half. And, if w goes down, which points see the sand, and where."""
        far = self.scene.run(p, np.repeat(w[None], len(p), 0), query="DISTANCE")
        if w[2] >= 0:
            return (far > 1e5).astype(np.float32), far < near, None, None
        t = np.maximum(p[:, 2], 0.0) / -w[2]
        q, on = p + w * t[:, None], far >= t
        return np.where(on, self.ground(q[:, 0], q[:, 1]), 0).astype(np.float32), np.minimum(far, t) < near, np.flatnonzero(on), q[on]

    def shine(self, suns, half=(47.0, 58.0), step=0.25):
        """Where the sand is in the light of each of these suns."""
        from scipy.ndimage import gaussian_filter
        x, y = np.arange(-half[0], half[0] + step, step), np.arange(-half[1], half[1] + step, step)
        X, Y = np.meshgrid(x, y)
        p = np.c_[X.ravel(), Y.ravel(), np.full(X.size, 0.004)].astype(np.float32)
        self.suns, self.near, self.cell = suns, half, step
        self.bright = np.stack([gaussian_filter(self.free(p, w).reshape(X.shape).astype(np.float32), 0.6) * w[2] for w in suns], -1)

    def sent(self, q):
        """The light of each sun on the sand at the points q, beside that on what faces it."""
        out = np.repeat(self.suns[None, :, 2], len(q), 0)
        if self.bright is not None:
            i, j = (np.round((q[:, e] + self.near[e]) / self.cell).astype(np.int32) for e in (0, 1))
            on = np.flatnonzero((i >= 0) & (j >= 0) & (i < self.bright.shape[1]) & (j < self.bright.shape[0]))
            out[on] = self.bright[j[on], i[on]]
        return out

    def shade(self, half=(26.0, 30.0), step=0.25, rays=256):
        """How much of the sky the sand sees under the machine and around it."""
        x, y = np.arange(-half[0], half[0] + step, step), np.arange(-half[1], half[1] + step, step)
        X, Y = np.meshgrid(x, y)
        p = np.c_[X.ravel(), Y.ravel(), np.full(X.size, 0.004)].astype(np.float32)
        s, k = np.zeros(len(p)), 0.0
        for w in directions(rays):
            if w[2] > 0.02:
                s += w[2] * self.free(p, w)
                k += w[2]
        self.lit, self.x, self.y, self.step = (s / k).reshape(X.shape), x, y, step
        return self.lit

    def ground(self, x, y):
        a, b = (np.clip((q - g[0]) / self.step, 0, len(g) - 1.001) for q, g in ((x, self.x), (y, self.y)))
        i, j = a.astype(int), b.astype(int)
        f, g, L = a - i, b - j, self.lit
        return (L[j, i] * (1 - f) + L[j, i + 1] * f) * (1 - g) + (L[j + 1, i] * (1 - f) + L[j + 1, i + 1] * f) * g

    def seen(self, p, n, rays):
        """How many rays reach the open air, before and behind a face; and the share of it seen on each side."""
        hits, open_, weight = np.zeros((2, len(p)), np.int32), np.zeros((2, len(p)), np.float32), np.zeros(len(p), np.float32)
        for w in directions(rays):
            c = n @ w
            side = (c < 0).astype(int)
            q = (p + (0.0004 * (1 - 2 * side))[:, None] * n).astype(np.float32)
            out = self.free(q, w)
            i = np.flatnonzero(out)
            hits[side[i], i] += 1
            open_[side[i], i] += np.abs(c[i])
            weight += np.abs(c) / 2
        return hits, open_ / np.maximum(weight, 1e-6)

    def sight(self, p, n, rays):
        """Share of the light of the open desert that reaches a point; k, k0 such that k0 + k.w is as close as can be to what comes from w; how
        deep in a corner it is, as the material of Blender counts it (lib/harvester_shader.py). Then, beside what an even glow all around would send, how
        much of the sky it sees, how much of the light of the sky the sand around sends it, and of the light of each sun."""
        total, way, tried = np.zeros(len(p), np.float32), np.zeros((len(p), 3), np.float32), np.zeros(len(p), np.float32)
        shut, all_, up, sand = (np.zeros(len(p), np.float32) for _ in range(4))
        sun = np.zeros((len(p), len(self.suns)), np.float32)
        for w in directions(rays):
            c = n @ w
            go = np.flatnonzero(c > 0.02)
            if not len(go):
                continue
            s, near, on, q = self.look((p[go] + 0.0006 * n[go]).astype(np.float32), w)
            (up if on is None else sand)[go] += c[go] * s
            if on is not None:
                sun[go[on]] += c[go[on]][:, None] * self.sent(q)
            total[go] += s
            way[go] += s[:, None] * w
            tried[go] += 1
            shut[go] += c[go] * near
            all_[go] += c[go]
        t = np.maximum(tried, 1)
        a, way = total / t, way / t[:, None]
        b = (way * n).sum(1)
        k = 3 * (way - b[:, None] * n) + (12 * b - 6 * a)[:, None] * n
        nook = np.clip((0.78 - 1 + shut / np.maximum(all_, 1e-6)) / 0.53, 0, 1)
        all_ = np.maximum(all_, 1e-6)
        return np.clip(2 * b, 0, 1), np.c_[k, 4 * a - 6 * b].astype(np.float32), (nook * nook * (3 - 2 * nook)).astype(np.float32), up / all_, sand / all_, sun / all_[:, None]

    def back(self, p, n, shines, rays, said):
        """What the machine sends back to itself, at each point, beside what an even glow all around would send: of the light of the sky, straight, then off
        the sand; and what its own lamps send. Of the light of each sun, straight; and off the sand. shines: how strong each triangle is as a lamp."""
        eps, w_all = 0.0006, directions(rays)
        asked, hit = [], []                                             # which points look towards each direction, and the triangle they meet
        for w in w_all:
            go = np.flatnonzero(n @ w > 0.02)
            t = self.scene.run((p[go] + eps * n[go]).astype(np.float32), np.repeat(w[None], len(go), 0), query="INTERSECT")
            asked.append(go[t >= 0].astype(np.int32))
            hit.append(t[t >= 0].astype(np.int32))
        met, of = np.unique(np.concatenate(hit), return_inverse=True)
        of = np.split(of.ravel().astype(np.int32), np.cumsum([len(h) for h in hit])[:-1])
        said(f"{sum(map(len, hit)) / 1e6:.0f} M looks meet {len(met) / 1e6:.1f} M triangles,")
        q = self.v[self.f[met]]
        c, m = q.mean(1).astype(np.float32), unit(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) + 1e-20).astype(np.float32)
        del q, hit
        S, one = len(self.suns), np.arange(len(met))
        above, below, off = np.zeros((2, len(met)), np.float32), np.zeros((2, len(met)), np.float32), np.zeros((2, len(met), S), np.float32)      # light of the sky, and of the sand, on the two faces of what they meet
        for w in directions(18):
            s = m @ w
            side = (s < 0).astype(int)
            free, _, on, at = self.look(c + (eps * np.where(s < 0, -1, 1))[:, None].astype(np.float32) * m, w)
            (above if on is None else below)[side, one] += np.abs(s) * free / 4.5
            if on is not None:
                off[side[on], on] += (np.abs(s[on]) / 4.5)[:, None] * self.sent(at)
        lit = np.zeros((len(met), S), np.float32)                       # light of the sun: more than 0 on the front face, less on the other one
        for j, w in enumerate(self.suns):
            s = m @ w
            lit[:, j] = s * self.free(c + (eps * np.sign(s))[:, None].astype(np.float32) * m, w)
        said("what they meet is lit,")
        light, sun, sand, all_ = np.zeros((len(p), 3), np.float32), np.zeros((len(p), S), np.float32), np.zeros((len(p), S), np.float32), np.zeros(len(p), np.float32)
        lamps = self.lamps(shines)
        nearby = lambda who, k: ((p[who] - lamps["at"][k]) ** 2).sum(1) < lamps["near"][k]
        for w, who, u in zip(w_all, asked, of):
            a = n @ w
            all_ += np.where(a > 0.02, a, 0)
            a, side = a[who], (m[u] @ w > 0).astype(int)
            light[who, 0] += a * above[side, u]
            light[who, 1] += a * below[side, u]
            sun[who] += a[:, None] * np.maximum(lit[u] * (1 - 2 * side)[:, None], 0)
            sand[who] += a[:, None] * off[side, u]
            k = lamps["of"][met[u]]
            i = np.flatnonzero(k >= 0)
            i = i[nearby(who[i], k[i])]
            light[who[i], 2] += a[i] * shines[met[u[i]]]
        for q in (light, sun, sand):
            q /= np.maximum(all_, 1e-6)[:, None]
        light[:, 2] += self.from_afar(p, n, lamps)
        said(f"light sent back: sky {light[:, 0].mean():.3f}, sun {sun[:, 0].mean():.3f}, both off the sand {light[:, 1].mean():.3f} {sand[:, 0].mean():.3f}, lamps {light[:, 2].mean():.2f}, {len(lamps['at'])} of them,")
        return light, sun, sand

    def lamps(self, shines, cell=0.12):
        """The triangles that shine, in heaps as wide as a cell: middle, strength by area, which way they send it, how near they must be taken one by one."""
        t = np.flatnonzero(shines > 0)
        q = self.v[self.f[t]].astype(float)
        a = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]) / 2
        area, c = np.linalg.norm(a, axis=1), q.mean(1)
        _, heap = np.unique(np.c_[np.floor(c / cell), np.round(a / np.maximum(area, 1e-12)[:, None])].astype(int), axis=0, return_inverse=True)
        heap = heap.ravel()
        add = lambda x: np.bincount(heap, x)
        power, whole = add(area * shines[t]), add(area)
        at = np.stack([add(c[:, k] * area) for k in range(3)], 1) / whole[:, None]
        of = np.full(len(self.f), -1, np.int32)
        of[t] = heap
        return dict(at=at, power=power, way=unit(np.stack([add(a[:, k]) for k in range(3)], 1) + 1e-12), near=np.maximum(9 * whole / np.pi, (1.5 * cell) ** 2), wide=np.sqrt(whole / np.pi), of=of)

    def from_afar(self, p, n, lamps, least=0.03):
        """Light of the lamps that are far from a point beside their own size: each heap as one small lamp, if nothing stands in the way."""
        from scipy.spatial import cKDTree
        tree, out, block = cKDTree(p), np.zeros(len(p)), []
        for at, power, way, near, wide in zip(lamps["at"], lamps["power"], lamps["way"], lamps["near"], lamps["wide"]):
            reach = np.sqrt(power / np.pi / least)
            if reach * reach <= near:
                continue
            i = np.asarray(tree.query_ball_point(at, reach), int)
            if not len(i):
                continue
            d = at - p[i]
            r2 = (d * d).sum(1)
            w = d / np.sqrt(r2)[:, None]
            e = power / np.pi * np.maximum((n[i] * w).sum(1), 0) * np.maximum(-(w @ way), 0) / r2
            go = (e > least) & (r2 >= near)
            block.append((i[go], w[go], np.sqrt(r2[go]) - wide - 0.006, e[go]))
        if not block:
            return out
        i, w, r, e = (np.concatenate(x) for x in zip(*block))
        free = self.scene.run((p[i] + 0.0006 * n[i]).astype(np.float32), w.astype(np.float32), query="DISTANCE") > r      # as far as the lamp itself
        np.add.at(out, i[free], e[free])
        return out


# ------------------------------------------------------------------------- the heart
def wrap(field, origin, cell):
    """The surface where a field passes one half: one point in each cell it crosses. Points, normals, triangles."""
    n = np.array(field.shape)
    corner = lambda a: field[a[0]:n[0] - 1 + a[0], a[1]:n[1] - 1 + a[1], a[2]:n[2] - 1 + a[2]]
    eight = [np.array([i >> 2 & 1, i >> 1 & 1, i & 1]) for i in range(8)]
    filled = np.stack([corner(a) > 0.5 for a in eight])
    crossed = filled.any(0) & ~filled.all(0)
    at = np.argwhere(crossed)
    which = np.full(crossed.shape, -1)
    which[crossed] = np.arange(len(at))
    value = np.stack([corner(a)[crossed] for a in eight])
    total, count = np.zeros((len(at), 3)), np.zeros(len(at))
    for a in range(8):
        for bit in (4, 2, 1):
            if a & bit:
                continue
            b = a | bit
            cut = (value[a] > 0.5) != (value[b] > 0.5)
            t = np.where(cut, (0.5 - value[a]) / np.where(cut, value[b] - value[a], 1), 0)[:, None]
            total += cut[:, None] * (eight[a] + t * (eight[b] - eight[a]))
            count += cut
    v = origin + (at + total / count[:, None]) * cell
    g = np.stack(np.gradient(field), -1)
    normal = unit(-g[tuple(np.minimum(at + 1, n - 1).T)] - g[tuple(at.T)] + 1e-9)
    tris = []
    for k in range(3):
        a, b = (k + 1) % 3, (k + 2) % 3
        step = np.eye(3, dtype=int)
        inner = [slice(1, -1)] * 3
        inner[k] = slice(0, -1)
        first = field[tuple(inner)] > 0.5
        inner[k] = slice(1, None)
        last = field[tuple(inner)] > 0.5
        for go in (True, False):
            e = np.argwhere(first & ~last if go else last & ~first) + 1 - step[k]
            q = [which[tuple((e - i * step[a] - j * step[b]).T)] for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))]
            q = q if go else q[::-1]
            tris += [np.c_[q[0], q[1], q[2]], np.c_[q[0], q[2], q[3]]]
    return v, normal, np.concatenate(tris)


def heart(world, box, cell, skin=0.10, rays=40, least=30, but=None):
    """What no look from outside reaches, less a skin: points, normals, triangles, and a function that tells which places are in it."""
    from scipy.ndimage import binary_erosion, gaussian_filter, label, map_coordinates
    lo, hi = np.asarray(box[0], float), np.asarray(box[1], float)
    n = np.ceil((hi - lo) / cell).astype(int) + 3
    origin = lo - cell
    p = np.stack(np.meshgrid(*[origin[k] + np.arange(n[k]) * cell for k in range(3)], indexing="ij"), -1).reshape(-1, 3).astype(np.float32)
    out, left = np.zeros(len(p), np.uint8), np.arange(len(p))
    for k, w in enumerate(directions(rays)[np.random.default_rng(1).permutation(rays)]):
        out[left] += world.free(p[left], w)
        if k % 3 == 2:
            left = left[out[left] < 2]
    shut = (out < 2).reshape(n)
    if but is not None:
        shut &= ~((p >= but[0]) & (p <= but[1])).all(1).reshape(n)
    shut[[0, -1]] = shut[:, [0, -1]] = shut[:, :, [0, -1]] = False
    ball = np.linalg.norm(np.stack(np.meshgrid(*[np.arange(-3, 4)] * 3, indexing="ij"), -1), axis=-1) <= skin / cell + 1e-6
    shut = binary_erosion(shut, ball)
    named, many = label(shut)
    size = np.bincount(named.ravel(), minlength=many + 1)
    size[0] = 0
    field = gaussian_filter((size >= least)[named].astype(np.float32), 0.7)
    if field.max() < 0.55:
        return None
    return (*wrap(field, origin, cell), lambda q: map_coordinates(field, ((q - origin) / cell).T, order=1, cval=0.0) > 0.5)


def shells(tris, points):
    """Number of the connected piece each triangle belongs to."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([tris[:, :2], tris[:, 1:]])
    return connected_components(coo_matrix((np.ones(len(e), bool), (e[:, 0], e[:, 1])), (points, points)), False)[1][tris[:, 0]]


def told(sun, weight, suns):
    """Light of the sun that comes to each point, off the sand and off the machine: as it is where the sun stands in the film, for this side of the machine and
    for the other one; and k, such that it grows by k.d when the sun goes by d."""
    A = np.c_[np.ones(len(suns)), suns]
    k = np.linalg.lstsq(A * weight[:, None], (sun * weight).T, rcond=None)[0].T
    return np.c_[sun[:, :2], k[:, 1:]].astype(np.float32), float(np.abs(np.maximum(k @ A.T, 0) - sun).mean())


def turned(v, n, sight, *others, turns):
    """What turns wears the same light all round: the average along its circle. others: numbers, or rows of them, for each point."""
    axis, about = turns
    a, b = [i for i in range(3) if i != axis]
    d = v - np.asarray(about, float)
    r = np.hypot(d[:, a], d[:, b])
    out = np.stack([d[:, a], d[:, b]], 1) / np.maximum(r, 1e-6)[:, None]
    key = np.round(np.c_[d[:, axis] / 0.03, r / 0.03, n[:, axis] / 0.34, (n[:, (a, b)] * out).sum(1) / 0.34]).astype(int)
    _, i = np.unique(key, axis=0, return_inverse=True)
    i = i.ravel()
    c = np.bincount(i)
    mean = lambda q: (np.bincount(i, q) / c)[i]
    s = np.zeros_like(sight)
    s[:, axis], s[:, 3] = mean(sight[:, axis]), mean(sight[:, 3])
    return s, *(mean(a).astype(np.float32) if a.ndim == 1 else np.stack([mean(q) for q in a.T], 1).astype(np.float32) for a in others)


# ------------------------------------------------------------------------- the skeleton, and what the machine needs to move
def skeleton():
    """Everything in the axes of Blender and in units of five metres, as lib/harvester_rig.py and lib/harvester_motion.py use it."""
    q = lambda a: np.round(np.asarray(a, float), 5).tolist()
    bones = {n: (p or "", h) for n, (p, h, _) in R.bones().items()}
    for w in P.LEGS:
        for s, m in R.SIDES.items():
            for k, (_, axles, _) in T.wheels().items():
                for i, (y, z) in enumerate(axles):
                    bones[f"wheel_{w}_{k}{i}_{s}"] = (f"unit_{w}_{s}", (T.unit_at(w) + (0, y, z)) * (m, 1, 1))
    for s, m in R.SIDES.items():
        bones[f"turret_{s}"] = ("body", F.turret_foot() * (m, 1, 1))
    for i, at in enumerate(U.FANS):
        bones[f"fan_{i + 1}"] = ("body", at)
    legs = {}
    for w in P.LEGS:
        f, th, sh = T.limbs(w)
        ram = {n: (a, b) for n, a, b, _, _ in T.rams(w)}
        mid = lambda n, i: (ram[n + "a"][i] + ram[n + "b"][i]) / 2
        legs[w] = dict(**{k: q(f[k]) for k in ("king", "out", "pin", "hip", "knee", "ankle")}, lengths=q((th.L, sh.L)), at=q(T.unit_at(w)), rams={n: q([mid(n, 0), mid(n, 1)]) for n in ("lift", "knee")})
    rings, _, follow = R.snout_rings()
    line, _, _ = D.snout_line(P.RINGS * 8 + 1)
    loop, long = P.track_loop(720)
    chain, round_ = D.chain_path()
    seen = D.chain(0.0)
    one = len(D.cutter().v)
    first = seen.v[:one]                                                # which side of the chain is the outside
    way = unit(np.roll(chain, -2, 0) - np.roll(chain, 2, 0))
    out = unit(np.cross((0, 0, 1.0), way))
    side = np.sign(np.sum((first.mean(0) - chain[0]) * out[0]))
    return dict(unit=P.UNIT, bones=[dict(name=n, parent=p, head=q(h)) for n, (p, h) in bones.items()], legs=legs, funnel=q((*P.FUNNEL, 0)), snout=dict(line=q(line), rings=q(rings), stay=int(np.argmin(np.linalg.norm(rings - np.array(H.STAY["snout"][0]) * (0, 1, 1), axis=1)))),
                stays={k: q(p) for k, (p, _) in H.STAY.items()}, stay_top=q(H.STAY_TOP), jaw=q(R.JAW), jaw_ram=q(D.JAW_RAM), wheels={k: dict(axles=q(a), radius=float(r)) for k, (_, a, r) in T.wheels().items()},
                belt=dict(loop=q(loop), length=float(long), shoes=P.TRACK["shoes"], apart=float(T.BELT)), chain=dict(path=q(chain[::2]), length=float(round_), cutters=D.CUTTERS, side=float(side)),
                pace=dict(run=K.PACE, chain=K.CHAIN, crown=K.CROWN, fan=K.FAN, jaw=K.JAW), leg_order=list(P.LEGS))


def put_hearts(things, belts):
    """The dark bodies behind the plates, one for each bone that carries a hollow piece. What of its own pieces is inside is left out."""
    by = {o["name"]: o for o in things}
    out = []

    def one(name, own, bone, cell, about=(), twin=False, copies=None, skin=0.10, more=(), bend=None, box=None, but=None):
        """own: the pieces it fills; about: others that close it; more: loose triangles that do too."""
        v, f, n0 = [], [], 0
        for k in (*own, *about):
            o = by[k]
            for at in ([c[0] for c in o["copies"]] if copies is None else [c[0] - copies[0][0] for c in o["copies"] if c[1].split("_")[1] == bone.split("_")[1]]):
                for m in ((1, 1, 1), FLIP) if o["twin"] and not twin else ((1, 1, 1),):
                    v.append((o["v"] + at) * m)
                    f.append(o["solid"] + n0)
                    n0 += len(o["v"])
        for q, t in more:
            v.append(q)
            f.append(t + n0)
            n0 += len(q)
        v, f = np.concatenate(v), np.concatenate(f)
        size = box or (v.min(0), v.max(0))
        got = heart(World(v, f), size, cell, skin, but=but)
        if got is None:
            return
        q, n, t, within = got
        for k in own:
            o = by[k]
            for at in [c[0] for c in o["copies"]][:1] if copies is None else [np.zeros(3)]:
                c = o["v"][o["tris"]] + at
                o["keep"] &= ~(within(c.mean(1)) & within(c[:, 0]) & within(c[:, 1]) & within(c[:, 2]) & (o["hits"] < 2))      # what sticks out of it stays
        z = np.zeros(len(q))
        out.append(dict(name=f"heart_{name}", v=q, n=n, tris=t, keep=np.ones(len(t), bool), slot=np.full(len(q), WHOLE.index("inside")), uv=np.zeros((len(q), 2)), tone=z + 0.5, edge=z + 1.0, heat=z,
                        copies=copies or [(np.zeros(3), bone)], twin=twin, turns=None, bend=bend and bend(q)))

    one("body", [o["name"] for o in things if all(b == "body" for _, b in o["copies"])], "body", 0.10, but=ROOM)
    snout, funnel = by["snout"], by["funnel"]
    follow = lambda q: {k: w for k, w in R.snout_weights(snout["ring"][nearest(snout["v"], q)]).items() if np.any(w > 0.01)}
    one("snout", ["snout"], None, 0.07, about=["funnel", "cheeks", "face"], skin=0.07, bend=follow, box=(snout["v"].min(0), snout["v"].max(0)))
    one("funnel", ["funnel"], "funnel", 0.07, about=["crown", "snout"], skin=0.07, box=(funnel["v"].min(0), funnel["v"].max(0)))
    one("mandible", ["mandible"], "jaw_L", 0.05, twin=True, skin=0.05)
    for w in P.LEGS:
        one(f"thigh_{w}", [f"leg_{w}_thigh"], f"thigh_{w}_L", 0.05, twin=True, skin=0.05)
        one(f"shin_{w}", [f"leg_{w}_shin", f"leg_{w}_foot"], f"shin_{w}_L", 0.05, twin=True, skin=0.05)
    unit_ = by["track_carriage"]
    k = len(T.shoe().v)
    ground = (np.array([[-9, -9, 0], [9, -9, 0], [9, 9, 0], [-9, 9, 0]], float), np.array([[0, 1, 2], [0, 2, 3]]))
    shoes = (belts.v, (corners(T.shoe())[0][None] + k * np.arange(len(belts.v) // k)[:, None, None]).reshape(-1, 3))
    wheels = [n for n in by if n.startswith("wheel_")]
    one("track", ["track_carriage", "track_guards"], "unit_fore_L", 0.06, about=wheels, twin=True, copies=unit_["copies"], skin=0.06, more=[ground, shoes], box=(unit_["v"].min(0), unit_["v"].max(0)))
    return out


def nearest(v, q):
    from scipy.spatial import cKDTree
    return cKDTree(v).query(q)[1]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--rays", type=int, default=96, help="rays from each face, all around, to find what can be seen")
    ap.add_argument("--sky", type=int, default=128, help="rays from each point, all around, for the light it gets")
    ap.add_argument("--again", help="a folder this script wrote before, for the same shape: what can be seen, and what comes back, is read there")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    said = lambda *k: print(*k, f"{time.time() - t0:.0f} s", flush=True)
    things = listed()
    for o in things:
        p = o["part"]
        o["tris"], keep, o["slot"] = corners(p)
        o["v"], o["n"], o["uv"] = p.v[keep], unit(p.n[keep]), p.uv[keep]
        o["tone"], o["edge"], o["heat"] = (p.marks[k][keep] for k in ("tone", "edge", "heat"))
        o["bend"] = o["bend"] and {k: np.asarray(w)[keep] for k, w in o["bend"].items() if np.any(np.round(np.asarray(w) * 64) > 0)}
        o["ring"] = np.asarray(p.bend)[keep] if o["name"] == "snout" else None
        o["part"] = None
    # everything that stands in the way of the light
    v, f, shines, n0 = [], [], [], 0
    strong = np.array([LAMPS.get(m, 0.0) for m in WHOLE], np.float32)
    wire = lambda heat: (1 - 0.78 * np.clip(heat, 0, 1)) ** 3            # a floodlight is bright around its wire only: lib/harvester_shader.floodlight
    def stand(q, t, slot=None, heat=None):
        nonlocal n0
        shines.append(np.zeros(len(t), np.float32) if slot is None else strong[slot[t[:, 0]]])
        if slot is not None and (k := np.flatnonzero(slot[t[:, 0]] == WHOLE.index("lamp"))).size:
            h = heat[t[k]]
            shines[-1][k] *= np.mean([wire(h @ (np.array(w) / 6)) for w in ((2, 2, 2), (4, 1, 1), (1, 4, 1), (1, 1, 4))], 0)
        v.append(q.astype(np.float32))
        f.append((t + n0).astype(np.int32))
        n0 += len(q)
    for o in things:
        t = o["solid"] = o["tris"][~np.isin(o["slot"][o["tris"][:, 0]], [WHOLE.index(m) for m in CLEAR])]
        for at, _ in o["copies"]:
            stand(o["v"] + at, t, o["slot"], o["heat"])
            if o["twin"]:
                stand((o["v"] + at) * FLIP, t, o["slot"], o["heat"])
    shoe, cutter = T.shoe(), D.cutter()
    ts, tc = corners(shoe)[0], corners(cutter)[0]
    belts, chain = T.belts(), D.chain()
    many = lambda t, n, k: (t[None] + n * np.arange(k)[:, None, None]).reshape(-1, 3)
    for w in P.LEGS:
        q = belts.v + T.unit_at(w)
        stand(q, many(ts, len(shoe.v), len(q) // len(shoe.v)))
        stand(q * FLIP, many(ts, len(shoe.v), len(q) // len(shoe.v)))
    for k in ((1, 1, 1), FLIP):
        stand(chain.v * k, many(tc, len(cutter.v), D.CUTTERS))
    v, f, shines = np.concatenate(v), np.concatenate(f), np.concatenate(shines)
    world = World(v, f)
    said(f"{len(things)} pieces, {len(f)} triangles in the way,")
    del v, f
    # one look from the middle of every triangle
    turned_over = kept = all_ = 0
    known, seen = np.load(Path(a.again) / "seen.npz") if a.again else None, {}
    for o in things:
        q = o["v"][o["tris"]]
        k = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
        area = np.linalg.norm(k, axis=1)
        k /= np.maximum(area, 1e-12)[:, None]
        hits, air = np.zeros(len(q), np.int32), np.zeros((2, len(q)), np.float32)
        for at, _ in o["copies"] if known is None else ():
            h, s = world.seen(q.mean(1) + at, k, a.rays)
            hits, air = np.maximum(hits, h.max(0)), air + s
        if known is not None:
            hits, air = known[o["name"]].astype(np.int32), known[o["name"] + ".air"]
        # the middle of a long triangle may be covered while one end of it shows: more looks, from its ends and from all over it
        long = np.linalg.norm(q - np.roll(q, 1, 1), axis=2).max(1) * P.UNIT                  # metres
        for least, places in ((0.05, ENDS), (0.5, ALL_OVER), (2.0, ALL_OVER_AGAIN)) if known is None or not str(known.get("ends", "")) else ():
            for at, _ in o["copies"]:
                for b in places:
                    rest = np.flatnonzero((hits == 0) & (long > least) & (area > 0))
                    if len(rest):
                        hits[rest] = world.seen(np.einsum("j,ijk->ik", b, q[rest]) + at, k[rest], a.rays)[0].max(0)
        seen[o["name"]], seen[o["name"] + ".air"] = np.minimum(hits, 255).astype(np.uint8), air.astype(np.float16)
        # a shell modelled inside out is turned over: Blender draws both faces of everything, the site has to know which one is lit
        c = shells(o["tris"], len(o["v"]))
        front, back = (np.bincount(c, area * air[i], c.max() + 1) for i in (0, 1))
        over = (back > 1.15 * front)[c]
        o["tris"][over] = o["tris"][over][:, ::-1]
        lone = np.zeros(len(o["v"]), bool)
        lone[o["tris"][over].ravel()] = True
        o["n"][lone] *= -1
        # what touches something seen stays too: half a strip of triangles would leave a saw where the other half ends
        touched = np.zeros(len(o["v"]), bool)
        touched[o["tris"][hits >= 1].ravel()] = True
        o["hits"], o["keep"] = hits, (hits >= 1) | touched[o["tris"]].any(1)
        if o["name"] in ("bridge", "eye"):
            o["keep"] |= ((q.mean(1) >= ROOM[0]) & (q.mean(1) <= ROOM[1])).all(1)
        turned_over, kept, all_ = turned_over + int(over.sum()), kept + int(o["keep"].sum()), all_ + len(q)
    np.savez(out / "seen.npz", ends="yes", **seen)
    said(f"{all_} triangles, {kept} of them can be seen, {turned_over} were inside out,")
    hearts = put_hearts(things, belts)
    said("hearts: " + ", ".join(f"{o['name'][6:]} {len(o['tris'])}" for o in hearts) + f"; what they swallow leaves {sum(int(o['keep'].sum()) for o in things)} triangles,")
    lit = world.shade()
    stands, weight = suns()
    world.shine(stands)
    said(f"light on the sand under the machine: least {lit.min():.2f},")
    blob, pieces = bytearray(), []

    def write(x, kind="<f4"):
        at = len(blob)
        blob.extend(np.asarray(x).astype(kind).tobytes())
        blob.extend(b"\0" * (-len(blob) % 4))
        return at

    ps, ns = [], []
    for o in things:
        used = np.unique(o["tris"][o["keep"]])
        for to, _ in o["copies"]:
            ps.append(o["v"][used] + to)
            ns.append(o["n"][used])
    o_first = np.r_[0, np.cumsum([len(q) for q in ps])]
    file = Path(a.again or a.out) / f"back_{a.rays}_{a.sky}.npz"         # the longest part: kept for --again
    if a.again and file.exists():
        light, sun, sand = (np.load(file)[k] for k in ("light", "sun", "sand"))
    else:
        light, sun, sand = world.back(np.concatenate(ps), np.concatenate(ns), shines, a.sky, said)
        np.savez(out / file.name, light=light, sun=sun.astype(np.float16), sand=sand.astype(np.float16))
    del ps, ns
    done, gaps, bones = 0, [], [b["name"] for b in skeleton()["bones"]]
    for o in things + hearts:
        if not o["keep"].any():
            done += 0 if o["name"].startswith("heart_") else len(o["copies"])
            continue
        used, index = np.unique(o["tris"][o["keep"]], return_inverse=True)
        v, n = o["v"][used], o["n"][used]
        at = dict(position=write(v @ SITE.T * P.UNIT), normal=write(n @ SITE.T), uv=write(o["uv"][used] * P.UNIT), tone=write(o["tone"][used]), edge=write(o["edge"][used] * P.UNIT), heat=write(o["heat"][used]), slot=write(o["slot"][used], "<u1"), index=write(index, "<u4"))
        copies = []
        for to, bone in o["copies"]:
            if o["name"].startswith("heart_"):
                k, nook, up, l, su, by = np.zeros((len(v), 4)), np.ones(len(v)), np.zeros(len(v)), np.zeros((len(v), 3)), np.zeros((len(v), 5)), np.zeros((len(v), 2))
            else:
                _, k, nook, up, around, off = world.sight(v + to, n, a.sky)
                i = slice(o_first[done], o_first[done + 1])
                done += 1
                l = np.c_[light[i, 0], around + METAL * light[i, 1], light[i, 2]]
                own, off = METAL * sun[i], SAND * (off + METAL * sand[i])                 # green light, off the machine and off the sand
                by = off[:, :2] / np.maximum((own + off)[:, :2], 1e-6)                   # the share of the sand
                if o["turns"]:
                    k, nook, up, l, off, by = turned(v, n, k, nook, up, l, own + off, by, turns=o["turns"])
                else:
                    off = own + off
                su, gap = told(off, weight, stands)
                gaps.append((gap, len(v)))
            copies.append(dict(at=np.round(SITE @ to * P.UNIT, 5).tolist(), bone=bones.index(bone) if bone else -1, open=write(up), sight=write(np.c_[k[:, :3] @ SITE.T, k[:, 3]]), nook=write(nook), light=write(l),
                               sun=write(np.c_[su[:, :2], su[:, 2:] @ SITE.T]), sand=write(by)))
        piece = dict(name=o["name"], points=len(v), triangles=index.size // 3, twin=o["twin"], copies=copies, at=at)
        if o["bend"]:
            names = list(o["bend"])
            w = np.stack([o["bend"][k][used] for k in names], 1)
            best = np.argsort(-w, 1)[:, :4]
            if best.shape[1] < 4:
                best = np.pad(best, ((0, 0), (0, 4 - best.shape[1])))
                share = np.take_along_axis(w, best, 1)
                share[:, w.shape[1]:] = 0
            else:
                share = np.take_along_axis(w, best, 1)
            share /= np.maximum(share.sum(1, keepdims=True), 1e-6)
            piece["bend"] = dict(bones=write(np.array([bones.index(k) for k in names])[best], "<u1"), shares=write(share))
        pieces.append(piece)
    said(f"light on the machine; that of another sun is told within {sum(g * n for g, n in gaps) / sum(n for _, n in gaps):.4f},")
    # what runs by itself: one shoe, one cutter, and the light at every place they go through
    runs = {}
    row = np.concatenate([shoe.v + (0, i * P.PITCH, 0) for i in (-2, -1, 0, 1, 2)])
    for name, p, t, alone, spots in (("shoe", shoe, ts, World(row, many(ts, len(shoe.v), 5)), [belts.v + T.unit_at(w) for w in P.LEGS]), ("cutter", cutter, tc, World(cutter.v, tc), [chain.v])):
        _, keep, slot = corners(p)
        v, n = p.v[keep], unit(p.n[keep])
        alone.lit, alone.x, alone.y, alone.step = np.ones((2, 2)), np.array([-1e3, 1e3]), np.array([-1e3, 1e3]), 2e3
        s, _, nook, *_ = alone.sight(v, n, a.sky)
        m = len(p.v)
        places = []
        for whole in spots:
            k = len(whole) // m
            pick = np.flatnonzero(p.n[:, 2] > 0.5)[::9] if name == "shoe" else np.arange(m)[::9]
            q = whole.reshape(k, m, 3)
            src = (belts if name == "shoe" else chain).n.reshape(k, m, 3)
            got, *_, up, sand_, off = world.sight(q[:, pick].reshape(-1, 3), unit(src[:, pick].reshape(-1, 3)), a.sky)
            mean = lambda x: x.reshape(k, len(pick), -1).mean(1)
            su, _ = told(mean(off) / np.maximum(1 - mean(up) - 0.5 * (1 - mean(got)), 0.12), weight, stands)      # how bright the sand is that is seen from there
            places.append(np.round(np.c_[mean(got), np.clip(su[:, :2], 0, 1), su[:, 2:] @ SITE.T], 3).tolist())
        runs[name] = dict(points=len(v), triangles=len(t), places=places, at=dict(position=write(v @ SITE.T * P.UNIT), normal=write(n @ SITE.T), uv=write(p.uv[keep] * P.UNIT), tone=write(p.marks["tone"][keep]), edge=write(p.marks["edge"][keep] * P.UNIT), heat=write(p.marks["heat"][keep]), slot=write(slot, "<u1"), index=write(t, "<u4"), open=write(s), nook=write(nook)))
    shade = dict(at=write(np.round(255 * np.clip(lit[::-1], 0, 1)), "<u1"), size=lit.shape[::-1], half=[float((q[-1] + world.step / 2) * P.UNIT) for q in (world.x, world.y)])     # first row: behind the machine
    (out / "harvester.bin").write_bytes(bytes(blob))
    (out / "harvester.json").write_text(json.dumps(dict(pieces=pieces, runs=runs, shade=shade, materials=list(WHOLE), rig=skeleton(), sun=np.round(SITE @ stands[0], 5).tolist())))
    said(f"{len(blob) / 1e6:.0f} MB,")


if __name__ == "__main__":
    main()
