"""Shapes laid flat for their pictures, in as few and as large pieces as can be, so that nearly all of a picture is used.

    uv = flat(p, t, dear, border, gap)      uv: (triangles, 3, 2) in 0..1; dear: how much larger each triangle is wanted; border: a number per triangle, no piece holds two of them

Triangles are gathered while their directions stay close; each piece is then flattened by Blender (least stretch), and those that fold over themselves or stretch too much are cut again, finer."""
from __future__ import annotations

import heapq

import bpy
import numba as nb
import numpy as np


def _frames(p, t):
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    n = np.cross(b - a, c - a)
    size = np.linalg.norm(n, axis=1)
    return n / np.maximum(size, 1e-14)[:, None], size / 2


def pairs(t):
    """Neighbours: (one, other, edge as two points), for edges that two triangles share."""
    m = len(t)
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    of = np.tile(np.arange(m), 3)
    order = np.lexsort((e[:, 1], e[:, 0]))
    e, of = e[order], of[order]
    same = (e[1:] == e[:-1]).all(1)
    two = np.flatnonzero(same)
    alone = np.ones(len(two), bool)                                            # edges of three triangles are left alone
    alone[1:] &= two[1:] != two[:-1] + 1
    alone[:-1] &= two[:-1] + 1 != two[1:]
    two = two[alone]
    return of[two], of[two + 1], e[two]


def gather(p, t, border, spread, small, reach):
    """Groups of triangles that look the same way: `spread`, the cosine of the widest angle to the mean; none is longer than `reach`, of each triangle; groups under `small` m2 join their longest neighbour."""
    n, area = _frames(p, t)
    a, b, e = pairs(t)
    ok = border[a] == border[b]
    a, b, e = a[ok], b[ok], e[ok]
    long = np.linalg.norm(p[e[:, 0]] - p[e[:, 1]], axis=1)
    m = len(t)
    N = [n[i] * area[i] for i in range(m)]
    who = [[i] for i in range(m)]
    A = area.tolist()
    around = [0.0] * m
    near = [dict() for _ in range(m)]
    for i, j, l in zip(a.tolist(), b.tolist(), long.tolist()):
        near[i][j] = near[i].get(j, 0) + l
        near[j][i] = near[j].get(i, 0) + l
    tri = np.linalg.norm(p[t] - p[np.roll(t, 1, 1)], axis=2).sum(1)
    around = tri.tolist()
    lo, hi = p[t].min(1), p[t].max(1)
    alive = [True] * m
    stamp = [0] * m

    def price(i, j):
        s = N[i] + N[j]
        l = np.sqrt(s @ s)
        bend = 1 - l / max(A[i] + A[j], 1e-14)                                 # 0: all look the same way
        rim = around[i] + around[j] - 2 * near[i][j]
        ragged = rim * rim / max(12.6 * (A[i] + A[j]), 1e-14)                  # 1: a disc
        return bend + 0.004 * ragged

    def fits(i, j, wide):
        d = np.maximum(hi[i], hi[j]) - np.minimum(lo[i], lo[j])
        if d @ d > min(reach[i], reach[j]) ** 2:
            return False
        s = N[i] + N[j]
        s = s / max(np.sqrt(s @ s), 1e-14)
        return (n[who[i]] @ s).min() > wide and (n[who[j]] @ s).min() > wide
    heap = [(price(i, j), i, j, 0, 0) for i in range(m) for j in near[i] if i < j]
    heapq.heapify(heap)

    def join(i, j):
        if len(who[i]) < len(who[j]):
            i, j = j, i
        around[i] += around[j] - 2 * near[i][j]
        N[i], A[i] = N[i] + N[j], A[i] + A[j]
        lo[i], hi[i] = np.minimum(lo[i], lo[j]), np.maximum(hi[i], hi[j])
        who[i] += who[j]
        alive[j] = False
        del near[i][j]
        for k, l in near[j].items():
            if k != i:
                near[i][k] = near[i].get(k, 0) + l
                near[k][i] = near[k].get(i, 0) + l
                del near[k][j]
        near[j] = {}
        stamp[i] += 1
        for k in near[i]:
            x, y = (i, k) if i < k else (k, i)
            heapq.heappush(heap, (price(x, y), x, y, stamp[x], stamp[y]))
    while heap:
        _, i, j, si, sj = heapq.heappop(heap)
        if not (alive[i] and alive[j]) or stamp[i] != si or stamp[j] != sj:
            continue
        if fits(i, j, spread):
            join(i, j)
    for i in sorted((i for i in range(m) if alive[i] and A[i] < small), key=lambda i: A[i]):
        if alive[i] and A[i] < small and near[i]:
            join(i, max(near[i], key=near[i].get))
    lab = np.empty(m, int)
    for k, i in enumerate(i for i in range(m) if alive[i]):
        lab[who[i]] = k
    return lab


def _object(p, t, lab):
    """Each group with points of its own: no need for seams."""
    key = t.astype(np.int64) + lab[:, None].astype(np.int64) * len(p)
    u, back = np.unique(key, return_inverse=True)
    q = back.reshape(-1, 3)
    me = bpy.data.meshes.new("flat")
    me.vertices.add(len(u))
    me.vertices.foreach_set("co", p[u % len(p)].astype(np.float32).ravel())
    me.loops.add(q.size)
    me.loops.foreach_set("vertex_index", q.astype(np.int32).ravel())
    me.polygons.add(len(q))
    me.polygons.foreach_set("loop_start", np.arange(0, q.size, 3, dtype=np.int32))
    me.update(calc_edges=True)
    me.uv_layers.new(name="UVMap")
    ob = bpy.data.objects.new("flat", me)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    return ob


def _uv(ob, value=None):
    layer = ob.data.uv_layers[0].uv
    if value is not None:
        layer.foreach_set("vector", value.astype(np.float32).ravel())
        return None
    a = np.empty(2 * len(ob.data.loops), np.float32)
    layer.foreach_get("vector", a)
    return a.reshape(-1, 3, 2).astype(float)


def _facing(p, t, g):
    """Each group as it is seen from in front of it."""
    n = _frames(p, t)[0]
    m = np.stack([np.bincount(g, n[:, k]) for k in range(3)], 1)
    m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-12)
    x = np.cross(m, np.where(np.abs(m[:, 2:]) < 0.9, (0.0, 0, 1), (1.0, 0, 0)))
    x /= np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-12)
    y = np.cross(m, x)
    return np.stack([np.einsum("ijk,ik->ij", p[t], x[g]), np.einsum("ijk,ik->ij", p[t], y[g])], -1)


def _in(ob, what):
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.context.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    what()
    bpy.ops.object.mode_set(mode="OBJECT")


def stretch(p, t, uv, lab):
    """Of each group: its scale, the share of its area that is stretched or squeezed, and the share that is folded."""
    k = lab.max() + 1
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    x = b - a
    l = np.maximum(np.linalg.norm(x, axis=1), 1e-12)
    x = x / l[:, None]
    nn = np.cross(b - a, c - a)
    area = np.linalg.norm(nn, axis=1) / 2
    y = np.cross(nn / np.maximum(2 * area, 1e-14)[:, None], x)
    q = c - a
    P = np.stack([np.stack([l, (q * x).sum(1)], 1), np.stack([np.zeros(len(t)), (q * y).sum(1)], 1)], 1)
    det = P[:, 0, 0] * P[:, 1, 1]
    ok = det > 1e-13
    U = np.stack([uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]], 2)
    J = np.zeros((len(t), 2, 2))
    J[ok] = U[ok] @ np.linalg.inv(P[ok])
    s = np.linalg.svd(J, compute_uv=False)
    flat = (U[:, 0, 0] * U[:, 1, 1] - U[:, 0, 1] * U[:, 1, 0]) / 2
    A = np.maximum(np.bincount(lab, area, k), 1e-14)
    scale = np.sqrt(np.maximum(np.bincount(lab, np.abs(flat), k), 1e-20) / A)
    r = s / scale[lab][:, None]
    bad = ok & ((r[:, 0] > 1.75) | (r[:, 1] < 0.52))
    sign = np.sign(np.bincount(lab, flat, k))[lab]
    return scale, np.bincount(lab, area * bad, k) / A, np.bincount(lab, np.abs(flat) * (flat * sign < 0), k) / np.maximum(np.bincount(lab, np.abs(flat), k), 1e-20)


def overlaps(uv, lab, which):
    """Groups that lie over themselves."""
    import shapely
    out = []
    for k in which:
        q = uv[lab == k]
        tri = shapely.polygons(q)
        whole = shapely.area(tri).sum()
        if whole > 0 and shapely.area(shapely.union_all(tri, grid_size=1e-7 * max(np.ptp(q[..., 0]), np.ptp(q[..., 1]), 1e-9))) < 0.985 * whole:
            out.append(k)
    return out


def flat(p, t, dear, border, gap, say=None, spread=0.30, small=2.5e-5, side=1024):
    p = np.asarray(p, float)
    lab, uv = np.empty(len(t), int), np.zeros((len(t), 3, 2))
    # first the pieces as they are given (a lame, all in one), then groups, finer and finer
    todo, done = np.arange(len(t)), 0
    dear = np.asarray(dear, float)
    reach = 0.40 * np.sqrt((_frames(p, t)[1] * dear ** 2).sum() / 0.65) / dear
    _, first = np.unique(border, return_inverse=True)
    for wide in (None, spread, 0.55, 0.75, 0.88):
        sub = t[todo]
        if wide is None:
            g = _apart(sub, first[todo])
        else:
            g = gather(p, sub, first[todo], wide, small, reach[todo])
            g = _apart(sub, g)
        ob = _object(p, sub, g)
        _in(ob, lambda: bpy.ops.uv.unwrap(method="MINIMUM_STRETCH" if wide is None or wide < 0.8 else "ANGLE_BASED", fill_holes=True, iterations=24, margin=0.0))
        q = _uv(ob)
        lost = np.isin(g, np.unique(g[~np.isfinite(q).all((1, 2))]))
        q[lost] = 0
        lost |= (stretch(p, sub, q, g)[0] < 1e-6)[g]                           # what Blender could not lay flat: as seen from its own side
        if lost.any():
            q[lost] = _facing(p, sub, g)[lost]
        me = ob.data
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
        scale, worn, over = stretch(p, sub, q, g)
        limit = 0.05 if wide is None else 0.10 if wide < 0.8 else 0.4
        good = (worn < limit) & (over < 0.004) & np.isfinite(scale) & (scale > 1e-9)
        good[overlaps(q, g, np.flatnonzero(good))] = False
        long = np.max([_most(np.full(g.max() + 1, -1e18), g, q[..., k].max(1)) + _most(np.full(g.max() + 1, -1e18), g, -q[..., k].min(1)) for k in (0, 1)], 0)
        good &= long / np.maximum(scale, 1e-12) < 1.5 * _most(np.zeros(g.max() + 1), g, reach[todo])
        if wide is not None and wide > 0.8:
            good[:] = True
        keep = good[g]
        scale = np.maximum(scale, 1e-6)
        # each at its true size
        for ax in range(2):
            lo = np.full(g.max() + 1, 1e18)
            np.minimum.at(lo, np.repeat(g, 3), q[..., ax].ravel())
            q[..., ax] = (q[..., ax] - lo[g][:, None]) / scale[g][:, None]
        uv[todo[keep]], lab[todo[keep]] = q[keep], g[keep] + done
        done += g.max() + 1
        if say:
            say(f"    {'whole' if wide is None else wide}: {int(good.sum())} of {len(good)} pieces lie flat, {int((~keep).sum())} triangles left")
        todo = todo[~keep]
        if not len(todo):
            break
    lab = np.unique(lab, return_inverse=True)[1]
    _, area = _frames(p, t)
    big = np.bincount(lab, dear * area) / np.maximum(np.bincount(lab, area), 1e-14)
    uv = uv * big[lab][:, None, None]
    uv = pack(uv, lab, gap, side)
    if say:
        say(f"    {lab.max() + 1} pieces use {used(uv):.2f} of the picture")
    return uv, lab


def used(uv):
    s = (uv[:, 1, 0] - uv[:, 0, 0]) * (uv[:, 2, 1] - uv[:, 0, 1]) - (uv[:, 1, 1] - uv[:, 0, 1]) * (uv[:, 2, 0] - uv[:, 0, 0])
    return float(np.abs(s).sum() / 2)


# ------------------------------------------------------------ side by side ---
@nb.njit(cache=True)
def _drawn(q, w, h, gap):
    """Which squares of the grid a piece needs, `gap` squares around it included, 64 to a number."""
    m = np.zeros((h, w), np.uint8)
    for k in range(len(q)):
        ax, ay, bx, by, cx, cy = q[k, 0, 0], q[k, 0, 1], q[k, 1, 0], q[k, 1, 1], q[k, 2, 0], q[k, 2, 1]
        if (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) < 0:
            bx, by, cx, cy = cx, cy, bx, by
        e = ((ax, ay, bx - ax, by - ay), (bx, by, cx - bx, cy - by), (cx, cy, ax - cx, ay - cy))
        x0, x1 = int(np.floor(min(ax, bx, cx))), int(np.floor(max(ax, bx, cx)))
        y0, y1 = int(np.floor(min(ay, by, cy))), int(np.floor(max(ay, by, cy)))
        for y in range(max(y0, 0), min(y1, h - 1) + 1):
            for x in range(max(x0, 0), min(x1, w - 1) + 1):
                ok = True
                for px, py, dx, dy in e:                                       # the corner of the square that is the furthest inside
                    if dx * (y + (dx > 0) - py) - dy * (x + (dy < 0) - px) < 0:
                        ok = False
                        break
                if ok:
                    m[y, x] = 1
    out = np.zeros((h, w // 64 + 1), np.uint64)
    for y in range(h):
        for x in range(w):
            if m[y, x]:
                for j in range(max(y - gap, 0), min(y + gap, h - 1) + 1):
                    for i in range(max(x - gap, 0), min(x + gap, w - 1) + 1):
                        out[j, i >> 6] |= np.uint64(1) << np.uint64(i & 63)
    return out


@nb.njit(cache=True)
def _place(busy, m, w, h, side, top):
    """The lowest free place: (x, y), or (-1, -1) if it would end above `top`."""
    words = m.shape[1]
    order = np.argsort(np.array([(k * 0.618034) % 1.0 for k in range(h)]))
    for y in range(0, top - h + 1):
        for x in range(0, side - w + 1):
            at, s = x >> 6, np.uint64(x & 63)
            free = True
            for k in range(h):
                j = order[k]
                for i in range(words):
                    v = m[j, i]
                    if v == 0:
                        continue
                    if busy[y + j, at + i] & (v << s) or (s and busy[y + j, at + i + 1] & (v >> (np.uint64(64) - s))):
                        free = False
                        break
                if not free:
                    break
            if free:
                return x, y
    return -1, -1


@nb.njit(cache=True)
def _take(busy, m, x, y):
    at, s = x >> 6, np.uint64(x & 63)
    for j in range(m.shape[0]):
        for i in range(m.shape[1]):
            busy[y + j, at + i] |= m[j, i] << s
            if s:
                busy[y + j, at + i + 1] |= m[j, i] >> (np.uint64(64) - s)


@nb.njit(cache=True, parallel=True)
def _row(pts, start, long, turns, scale, side, gap):
    """All the pieces, one after the other. Gives the height they take, and of each: its turn, x, y."""
    n = len(start) - 1
    tall = 2 * side
    busy = np.zeros((tall + 2, side // 64 + 3), np.uint64)
    out = np.zeros((n, 3), np.int64)
    top = 0
    for c in range(n):
        q = pts[start[c]:start[c + 1]] * scale
        many = turns if long[c] < 5 else turns // 2
        best = np.full((turns, 3), -1, np.int64)
        for r in nb.prange(many):
            a = 2 * np.pi * r / many
            z = np.empty_like(q)
            z[..., 0], z[..., 1] = q[..., 0] * np.cos(a) - q[..., 1] * np.sin(a), q[..., 0] * np.sin(a) + q[..., 1] * np.cos(a)
            z[..., 0] -= z[..., 0].min() - gap
            z[..., 1] -= z[..., 1].min() - gap
            w, h = int(z[..., 0].max()) + 1 + gap, int(z[..., 1].max()) + 1 + gap
            if w > side or h > tall:
                continue
            m = _drawn(z, w, h, gap)
            x, y = _place(busy, m, w, h, side, tall)
            if x >= 0:
                best[r, 0], best[r, 1], best[r, 2] = x, y, y + h
        k = -1
        for r in range(many):
            if best[r, 0] >= 0 and (k < 0 or best[r, 2] < best[k, 2]):
                k = r
        if k < 0:
            return tall, out
        a = 2 * np.pi * k / many
        z = np.empty_like(q)
        z[..., 0], z[..., 1] = q[..., 0] * np.cos(a) - q[..., 1] * np.sin(a), q[..., 0] * np.sin(a) + q[..., 1] * np.cos(a)
        z[..., 0] -= z[..., 0].min() - gap
        z[..., 1] -= z[..., 1].min() - gap
        w, h = int(z[..., 0].max()) + 1 + gap, int(z[..., 1].max()) + 1 + gap
        _take(busy, _drawn(z, w, h, gap), best[k, 0], best[k, 1])
        out[c, 0], out[c, 1], out[c, 2] = k * (turns // many), best[k, 0], best[k, 1]
        top = max(top, best[k, 2])
    return top, out


def pack(uv, lab, gap, side=1024, turns=8, tries=5):
    """Every piece in the square, as large as can be, `gap` of the square's side between them."""
    n = lab.max() + 1
    order = np.argsort(lab, kind="stable")
    cut = np.searchsorted(lab[order], np.arange(n + 1))
    pts, size, long = [], np.empty(n), np.empty(n)
    for c in range(n):
        q = uv[order[cut[c]:cut[c + 1]]]
        z = q.reshape(-1, 2)
        a = np.radians(np.arange(0, 90, 3.0))                                  # lying straight: the smallest box
        x, y = np.outer(np.cos(a), z[:, 0]) - np.outer(np.sin(a), z[:, 1]), np.outer(np.sin(a), z[:, 0]) + np.outer(np.cos(a), z[:, 1])
        w, h = np.ptp(x, axis=1), np.ptp(y, axis=1)
        k = np.argmin(w * h)
        q = np.stack([x[k].reshape(-1, 3), y[k].reshape(-1, 3)], -1)
        pts.append(q - q.reshape(-1, 2).min(0))
        size[c], long[c] = max(w[k], h[k]) + 0.5 * min(w[k], h[k]), max(w[k], h[k]) / max(min(w[k], h[k]), 1e-9)
    first = np.argsort(-size)
    all_ = np.concatenate([pts[c] for c in first])
    start = np.cumsum([0] + [len(pts[c]) for c in first])
    m = max(int(np.ceil(gap * side / 2)), 1)
    scale = side * np.sqrt(0.62 / max(used(uv), 1e-12))
    best = None
    lo, hi = 0.0, np.inf
    for _ in range(tries):
        top, out = _row(all_, start, long[first], turns, scale, side, m)
        if top <= side:
            best, lo = (scale, out), scale
        else:
            hi = scale
        guess = scale * np.sqrt(side / top)
        scale = guess if lo * 1.002 < guess < hi else 1.01 * scale if hi == np.inf else (lo + hi) / 2 if lo else 0.94 * scale
        if lo and hi / lo < 1.006:
            break
    while best is None:
        scale *= 0.96
        top, out = _row(all_, start, long[first], turns, scale, side, m)
        best = (scale, out) if top <= side else None
    scale, out = best
    done = np.empty_like(uv)
    for i, c in enumerate(first):
        q, a = pts[c] * scale, 2 * np.pi * out[i, 0] / turns
        z = np.stack([q[..., 0] * np.cos(a) - q[..., 1] * np.sin(a), q[..., 0] * np.sin(a) + q[..., 1] * np.cos(a)], -1)
        done[order[cut[c]:cut[c + 1]]] = (z - z.reshape(-1, 2).min(0) + m + out[i, 1:]) / side
    return done


def _most(out, g, v):
    np.maximum.at(out, g, v)
    return out


def _apart(t, g):
    """Groups that are not in one piece are several."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    a, b, _ = pairs(t)
    ok = g[a] == g[b]
    return connected_components(coo_matrix((np.ones(ok.sum(), np.int8), (a[ok], b[ok])), (len(t),) * 2), directed=False)[1]
