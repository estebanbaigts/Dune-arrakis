"""
The spice, light enough for a browser: exports/spice/spice.glb and exports/spice/grains.bin.

    spice.glb    the 19 grains of simulate_spice.shapes(), each one twice: 42 points, then 12 for the grains further
                 away. They all share the same net of triangles, so that the web page draws any mix of them at once
    grains.bin   a square of the bed, 48 mm wide: grains that fell one by one and lie on one another. It goes on without
                 a seam on every side. The page lays it over the ripples wherever the visitor kneels; which of its grains
                 are spice depends on the place, by the same formula as in Blender (simulate_spice.Ground.share)

    python production/blender/scripts/export_spice.py            both files
    python production/blender/scripts/export_spice.py horizon    the desert seen from the ripples, for the example page
"""
from __future__ import annotations

import json
import struct
import sys
import time
from pathlib import Path

import numba as nb
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import simulate_spice as S  # noqa: E402

F = np.float32
OUT = HERE.parent / "exports" / "spice"
SIDE = 48.0                     # mm
LAYERS = 2.6                    # as thick as in the scene
BLOCK = 128                     # grains drawn together
SUNS = 8                        # directions in which the height of the neighbours is known
MATERIALS = [                   # colour, metal, roughness: for whoever opens the file elsewhere (the page has its own light)
    dict(name="Spice_Quartz", pbrMetallicRoughness=dict(baseColorFactor=[0.90, 0.74, 0.50, 1], metallicFactor=0, roughnessFactor=0.5)),
    dict(name="Spice_Amber", pbrMetallicRoughness=dict(baseColorFactor=[0.66, 0.29, 0.08, 1], metallicFactor=0, roughnessFactor=0.12)),
    dict(name="Spice_Flake", pbrMetallicRoughness=dict(baseColorFactor=[0.80, 0.44, 0.15, 1], metallicFactor=0.75, roughnessFactor=0.2)),
]


# ------------------------------------------------------------- the shapes ---
def ball(times):
    """An even net over the sphere: 12 points, or 42 once each triangle has been cut in four."""
    g = (1 + 5 ** 0.5) / 2
    co = np.array([(-1, g, 0), (1, g, 0), (-1, -g, 0), (1, -g, 0), (0, -1, g), (0, 1, g), (0, -1, -g), (0, 1, -g), (g, 0, -1), (g, 0, 1), (-g, 0, -1), (-g, 0, 1)], float)
    tri = np.array([(0, 11, 5), (0, 5, 1), (0, 1, 7), (0, 7, 10), (0, 10, 11), (1, 5, 9), (5, 11, 4), (11, 10, 2), (10, 7, 6), (7, 1, 8),
                    (3, 9, 4), (3, 4, 2), (3, 2, 6), (3, 6, 8), (3, 8, 9), (4, 9, 5), (2, 4, 11), (6, 2, 10), (8, 6, 7), (9, 8, 1)])
    for _ in range(times):
        mid, points, out = {}, list(co), []

        def between(a, b):
            k = (min(a, b), max(a, b))
            if k not in mid:
                mid[k] = len(points)
                points.append((points[a] + points[b]) / 2)
            return mid[k]
        for a, b, c in tri:
            u, v, w = between(a, b), between(b, c), between(c, a)
            out += [(a, u, w), (b, v, u), (c, w, v), (u, v, w)]
        co, tri = np.array(points), np.array(out)
    return co / np.linalg.norm(co, axis=1, keepdims=True), tri


def drawn_over(net, tri, co, normal):
    """The net pulled over a grain. Each of its points settles where it is closest to all the flat faces around it:
    that is on their edges and corners, which stay crisp with very few triangles. A scale is so thin that its two faces
    would be taken for one another: it is worked on as a thick one, then flattened again."""
    from scipy.spatial import cKDTree
    high = np.ptp(co[:, 2]) / np.ptp(co[:, :2], axis=0).mean()
    if high < 0.3:
        thick = np.array([1, 1, 0.8 / high])
        n = normal / thick
        p, m = drawn_over(net, tri, co * thick, n / np.linalg.norm(n, axis=1, keepdims=True))
        m = m * thick
        return (p / thick).astype(F), (m / np.linalg.norm(m, axis=1, keepdims=True)).astype(F)
    way = co / np.linalg.norm(co, axis=1, keepdims=True)
    _, near = cKDTree(way).query(net, 6)
    p = net * np.linalg.norm(co[near], axis=2).mean(1)[:, None]
    tree = cKDTree(co)
    w = np.array([(i, j, 7 - i - j) for i in range(8) for j in range(8 - i)], float) / 7        # points spread over a triangle
    for turn in range(60):
        at = np.einsum("sk,tkc->tsc", w, p[tri])
        _, q = tree.query(at.reshape(-1, 3))
        n, c = normal[q].reshape(at.shape), co[q].reshape(at.shape)
        size = np.linalg.norm(np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]]), axis=1)[:, None]
        A, b = np.zeros((len(p), 3, 3)), np.zeros((len(p), 3))
        for k in range(3):
            m = size * w[None, :, k] ** 2
            np.add.at(A, tri[:, k], np.einsum("ts,tsi,tsj->tij", m, n, n))
            np.add.at(b, tri[:, k], np.einsum("ts,tsi,ts->ti", m, n, (n * c).sum(2)))
        # a little pull towards the middle of its neighbours keeps the triangles even
        ring, count = np.zeros_like(p), np.zeros(len(p))
        for k in range(3):
            np.add.at(ring, tri[:, k], p[tri[:, (k + 1) % 3]])
            np.add.at(count, tri[:, k], 1)
        hold = 0.03 * np.trace(A, axis1=1, axis2=2)[:, None] / 3 + 1e-6
        A += hold[:, :, None] * np.eye(3)
        p = 0.4 * p + 0.6 * np.linalg.solve(A, (b + hold * (0.6 * p + 0.4 * ring / count[:, None]))[:, :, None])[:, :, 0]
    _, q = tree.query(p, 5)
    n = normal[q].sum(1)
    return p.astype(F), (n / np.linalg.norm(n, axis=1, keepdims=True)).astype(F)


def normals(co, quads):
    n = np.cross(co[quads[:, 2]] - co[quads[:, 0]], co[quads[:, 3]] - co[quads[:, 1]])
    out = np.zeros_like(co)
    for k in range(4):
        np.add.at(out, quads[:, k], n)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def write_shapes(path):
    nets = [ball(1), ball(0)]
    views, accessors, meshes, nodes, blob = [], [], [], [], bytearray()

    def add(a, target, kind, component, **more):
        while len(blob) % 4:
            blob.append(0)
        views.append(dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target))
        accessors.append(dict(bufferView=len(views) - 1, componentType=component, count=len(a), type=kind, **more))
        blob.extend(a.tobytes())
        return len(accessors) - 1
    index = [add(tri.astype(np.uint8).ravel(), 34963, "SCALAR", 5121) for _, tri in nets]
    worst = 0.0
    for name, co, quads in S.shapes():
        # Blender: z up. glTF: y up
        n = normals(co, quads)
        assert (n * co).sum() > 0, "inside out"
        kind = ["Quartz", "Spice", "Flake"].index(name.split("_")[0])
        for k, (net, tri) in enumerate(nets):
            p, m = drawn_over(net, tri, co.astype(float), n)
            volume = lambda a, t: np.einsum("ti,ti->", a[t[:, 0]], np.cross(a[t[:, 1]], a[t[:, 2]])) / 6         # noqa: E731
            full = volume(co, np.concatenate([quads[:, [0, 1, 2]], quads[:, [0, 2, 3]]]))
            p *= float(np.clip((full / volume(p, tri)) ** (1 / 3), 0.9, 1.15))                                # as much matter as before
            worst = max(worst, abs(volume(p, tri) / full - 1))
            up = lambda a: a[:, [0, 2, 1]] * np.array([1, 1, -1], F)                                          # noqa: E731
            q = np.ascontiguousarray(up(p), F)
            at = dict(POSITION=add(q, 34962, "VEC3", 5126, min=q.min(0).tolist(), max=q.max(0).tolist()),
                      NORMAL=add(np.ascontiguousarray(up(m), F), 34962, "VEC3", 5126))
            meshes.append(dict(name=f"{name}_far" if k else name, primitives=[dict(attributes=at, indices=index[k], material=kind)]))
            nodes.append(dict(name=meshes[-1]["name"], mesh=len(meshes) - 1, translation=[2.6 * (len(nodes) // 2), 0.0, 2.6 * k]))
    root = dict(name="Grains", scale=[0.0002] * 3, children=list(range(1, len(nodes) + 1)))                   # a grain is 0.2 mm
    gltf = dict(asset=dict(version="2.0", generator="production/blender/scripts/export_spice.py"), scene=0, scenes=[dict(name="Spice", nodes=[0])], nodes=[root] + nodes,
                meshes=meshes, materials=MATERIALS, accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob) + (-len(blob)) % 4)])
    head = json.dumps(gltf, separators=(",", ":")).encode()
    head += b" " * (-len(head) % 4)
    blob += b"\0" * (-len(blob) % 4)
    path.write_bytes(struct.pack("<4sII", b"glTF", 2, 28 + len(head) + len(blob)) + struct.pack("<I4s", len(head), b"JSON") + head + struct.pack("<I4s", len(blob), b"BIN\0") + blob)
    print(path.name, len(meshes), "shapes,", round(path.stat().st_size / 1e3), "kB, volume within", f"{100 * worst:.0f} %", flush=True)


# ---------------------------------------------------- a bed without a seam ---
@nb.njit(fastmath=True)
def _rest(x, y, r, co, rad, cell, count, c, side):
    """Height at which a grain dropped at (x, y) first touches something; what leaves by one side comes back by the other."""
    z, m, room = 0.85 * r, count.shape[0], cell.shape[2]
    i, j = int(x / c) % m, int(y / c) % m
    for b in range(j - 1, j + 2):
        for a in range(i - 1, i + 2):
            for q in range(min(count[b % m, a % m], room)):
                k = cell[b % m, a % m, q]
                dx, dy = co[k, 0] - x, co[k, 1] - y
                dx -= side * np.round(dx / side)
                dy -= side * np.round(dy / side)
                s = rad[k] + r
                d = s * s - dx * dx - dy * dy
                if d > 0.0:
                    up = co[k, 2] + np.sqrt(d)
                    if up > z:
                        z = up
    return z


@nb.njit(fastmath=True)
def _settle(px, py, rad, stuck, travel, side, seed):
    np.random.seed(seed)
    n = px.size
    m = int(side / (2.05 * rad.max()))
    c = side / m
    co = np.empty((n, 3), np.float32)
    cell, count = np.zeros((m, m, 14), np.int32), np.zeros((m, m), np.int32)
    for k in range(n):
        x, y, r = px[k], py[k], rad[k]
        if stuck[k]:
            z = 0.2 * r
        else:
            z = _rest(x, y, r, co, rad, cell, count, c, side)
            s, sx, sy = 0.6 * r, x, y
            for _ in range(40):
                turn = np.random.random() * 6.2831853
                bx, by, bz = x, y, z
                for q in range(6):
                    a = turn + q * 1.04719755
                    tx, ty = x + s * np.cos(a), y + s * np.sin(a)
                    tz = _rest(tx % side, ty % side, r, co, rad, cell, count, c, side)
                    if tz < bz:
                        bx, by, bz = tx, ty, tz
                if bz < z - 1e-3 * r and (bx - sx) ** 2 + (by - sy) ** 2 < travel * travel:
                    x, y, z = bx, by, bz
                else:
                    s *= 0.5
                    if s < 0.05 * r:
                        break
        co[k, 0], co[k, 1], co[k, 2] = x % side, y % side, z
        i, j = int(co[k, 0] / c) % m, int(co[k, 1] / c) % m
        cell[j, i, count[j, i] % 14] = k                # the oldest ones are buried: forgotten
        count[j, i] += 1
    return co


@nb.njit(fastmath=True, parallel=True)
def _seen(co, rad, ways, side, px):
    """For each way of looking: how much of each grain is in sight, 0..1."""
    n, m = co.shape[0], int(side / px)
    out = np.zeros((ways.shape[0], n), np.float32)
    for w in nb.prange(ways.shape[0]):
        dx, dy, dz = ways[w]
        cut = 1.0 / dz
        near, who = np.full((m, m), -1e9, np.float32), np.full((m, m), -1, np.int32)
        for k in range(n):
            r = rad[k]
            u, v = co[k, 0] - co[k, 2] * dx * cut, co[k, 1] - co[k, 2] * dy * cut            # where its middle falls on the level z = 0
            ru, rv = r * np.sqrt(1 + (dx * cut) ** 2), r * np.sqrt(1 + (dy * cut) ** 2)
            for j in range(int(np.floor((v - rv) / px)), int((v + rv) / px) + 1):
                for i in range(int(np.floor((u - ru) / px)), int((u + ru) / px) + 1):
                    a, b, c = u - (i + 0.5) * px + co[k, 2] * dx * cut, v - (j + 0.5) * px + co[k, 2] * dy * cut, co[k, 2]
                    t = a * dx + b * dy + c * dz
                    d = r * r - (a * a + b * b + c * c - t * t)
                    if d > 0:
                        t += np.sqrt(d)
                        if t > near[j % m, i % m]:
                            near[j % m, i % m], who[j % m, i % m] = t, k
        for j in range(m):
            for i in range(m):
                if who[j, i] >= 0:
                    out[w, who[j, i]] += 1
        for k in range(n):
            out[w, k] *= px * px * dz / (np.pi * rad[k] ** 2)
    return out


@nb.njit(fastmath=True, parallel=True)
def _skyline(co, rad, side, suns, far):
    """How high the neighbours stand above the middle of each grain, in each direction: tangent of the angle."""
    n = co.shape[0]
    c = side / int(side / 0.8)
    m = int(np.round(side / c))
    order = np.argsort((np.minimum((co[:, 1] / c).astype(np.int64), m - 1)) * m + np.minimum((co[:, 0] / c).astype(np.int64), m - 1))
    first = np.zeros(m * m + 1, np.int64)
    for k in range(n):
        first[min(int(co[k, 1] / c), m - 1) * m + min(int(co[k, 0] / c), m - 1) + 1] += 1
    first = np.cumsum(first)
    out, reach = np.zeros((n, suns), np.float32), int(far / c) + 1
    for k in nb.prange(n):
        x, y, z = co[k]
        i, j = min(int(x / c), m - 1), min(int(y / c), m - 1)
        best = np.full((suns, 3), -0.2, np.float32)
        for b in range(j - reach, j + reach + 1):
            for a in range(i - reach, i + reach + 1):
                box = (b % m) * m + a % m
                for q in range(first[box], first[box + 1]):
                    o = order[q]
                    if o == k:
                        continue
                    dx, dy, dz = co[o, 0] - x, co[o, 1] - y, co[o, 2] - z
                    dx -= side * np.round(dx / side)
                    dy -= side * np.round(dy / side)
                    if dz + rad[o] < 0.05 * np.sqrt(dx * dx + dy * dy):
                        continue
                    for w in range(suns):
                        ca, sa = np.cos(w * 6.2831853 / suns), np.sin(w * 6.2831853 / suns)
                        along, across = dx * ca + dy * sa, dy * ca - dx * sa
                        if along <= 0:
                            continue
                        for e in range(3):
                            d = rad[o] ** 2 - (across - (e - 1) * 0.55 * rad[k]) ** 2
                            if d <= 0:
                                continue
                            q2 = along * along + dz * dz
                            if along * along <= d * 1.02:
                                t = 6.0 if dz > 0 else -0.2
                            else:
                                t = (dz * along + np.sqrt(d * max(q2 - d, 0.0))) / (along * along - d)
                            if t > best[w, e]:
                                best[w, e] = t
        for w in range(suns):
            out[k, w] = (best[w, 0] + best[w, 1] + best[w, 2]) / 3
    return out


def bed(seed=11):
    """The grains of the square, computed once until the recipe changes."""
    import hashlib
    import inspect
    recipe = "".join(inspect.getsource(f) for f in (_drop, _rest, _settle, _seen, _skyline)) + repr((seed, SIDE, LAYERS, BLOCK, SUNS))
    path = HERE.parent / "cache" / "spice" / f"bed_{hashlib.md5(recipe.encode()).hexdigest()[:10]}.npz"
    if not path.is_file():
        path.parent.mkdir(parents=True, exist_ok=True)
        np.savez(path, **_drop(seed))
    return dict(np.load(path))


def _drop(seed):
    rng = np.random.default_rng(seed)
    n = int(SIDE ** 2 / (np.pi * S.SAND_R ** 2) * (0.62 + 0.80 * LAYERS))
    r = np.clip(0.187 * np.exp(rng.normal(0, 0.24, n)), 0.09, 0.38).astype(F)       # between a grain of sand and one of spice
    stuck = np.arange(n) < n * 0.62 / (0.62 + 0.80 * LAYERS)
    t = time.time()
    co = _settle(rng.random(n) * SIDE, rng.random(n) * SIDE, r, stuck, 2.4, SIDE, seed)
    # who is in sight of someone kneeling, or standing: 24 directions, low and high
    ways = []
    for el, many in ((9, 8), (20, 6), (38, 6), (62, 3), (90, 1)):
        for k in range(many):
            a, e = 2 * np.pi * (k + 0.37 * el) / many, np.radians(el)
            ways.append((np.cos(e) * np.cos(a), np.cos(e) * np.sin(a), np.sin(e)))
    ways = np.array(ways)
    seen = _seen(co, r, ways, SIDE, 0.03)
    weight = np.array([1.0] * 8 + [1.2] * 6 + [1.2] * 6 + [0.9] * 3 + [0.6])
    worth = (seen * weight[:, None]).sum(0) * r ** 2
    sky = (seen * ways[:, 2:3] * np.array([0.32] * 8 + [0.9] * 6 + [1.6] * 6 + [2.2] * 3 + [1.4])[:, None]).sum(0)
    sky /= (ways[:, 2] * np.array([0.32] * 8 + [0.9] * 6 + [1.6] * 6 + [2.2] * 3 + [1.4])).sum()
    line = _skyline(co, r, SIDE, SUNS, 3.6)
    by = np.sort(worth)[::-1].cumsum() / worth.sum()
    keep = np.argsort(-worth)[: int(np.searchsorted(by, 0.985)) // BLOCK * BLOCK]
    print(f"{n} grains dropped in {time.time() - t:.0f} s, {len(keep)} kept: {len(keep) / SIDE ** 2:.1f} per mm2; half of what one sees in {np.searchsorted(by, 0.5)}, nine tenths in {np.searchsorted(by, 0.9)}", flush=True)
    return dict(co=co[keep], r=r[keep], worth=worth[keep], sky=np.clip(sky[keep], 0, 1), line=line[keep])


def write_bed(path):
    g = bed()
    n = len(g["r"])
    # neighbours are drawn together: blocks of 128, along a curve that never jumps far
    q = np.minimum((g["co"][:, :2] / SIDE * 256).astype(np.int64), 255)
    d, x, y = np.zeros(n, np.int64), q[:, 0].copy(), q[:, 1].copy()
    s = 128
    while s:                                                                        # Hilbert
        rx, ry = (x & s) > 0, (y & s) > 0
        d += s * s * ((3 * rx) ^ ry)
        flip = ~ry
        x[flip & rx], y[flip & rx] = 255 - x[flip & rx], 255 - y[flip & rx]
        x[flip], y[flip] = y[flip].copy(), x[flip].copy()
        s //= 2
    order = np.argsort(d)
    order = np.concatenate([b[np.argsort(-g["worth"][b])] for b in order.reshape(-1, BLOCK)])        # in a block, the most visible first
    g = {k: v[order] for k, v in g.items()}
    co = g["co"].astype(float)
    middle, near = [], np.empty((n, 2))                                            # where each grain is, from the middle of its block: it may lie across the seam
    for k in range(n // BLOCK):
        at = slice(k * BLOCK, (k + 1) * BLOCK)
        c = co[at][0, :2]
        p = co[at][:, :2] - c
        p -= SIDE * np.round(p / SIDE)
        half = (p.min(0) + p.max(0)) / 2
        near[at] = p - half
        middle.append([round(float(v), 3) for v in (*((c + half) % SIDE), np.hypot(*(p - half).T).max() + 0.4)])
    reach = float(np.ceil(np.abs(near).max() * 10) / 10)
    rng = np.random.default_rng(12)
    lo, hi = float(co[:, 2].min()), float(co[:, 2].max())
    place = np.concatenate([np.round((near + reach) / (2 * reach) * 65535), np.round((co[:, 2:] - lo) / (hi - lo) * 65535),
                            (np.round(g["r"] / 0.4 * 255) * 256 + rng.integers(0, 256, n))[:, None]], 1).astype("<u2")      # east, north, height, radius and hue
    line = np.round(np.clip((g["line"] + 0.2) / 2.2, 0, 1) ** 0.5 * 255).astype(np.uint8)
    more = np.stack([rng.integers(0, 256, n), np.round(g["sky"] * 255)], 1).astype(np.uint8)              # chance to be spice, share of the sky
    head = dict(side=SIDE, grains=n, block=BLOCK, reach=reach, low=lo, high=hi, radius=0.4, suns=SUNS, line=[-0.2, 2.2], blocks=middle,
                parts=[["place", "u16", 4], ["line", "u8", SUNS], ["more", "u8", 2]], units="mm, z up, wind towards +x")
    text = json.dumps(head, separators=(",", ":")).encode()
    text += b" " * (-(len(text) + 4) % 8)
    path.write_bytes(struct.pack("<I", len(text)) + text + place.tobytes() + line.tobytes() + more.tobytes())
    r = [np.linalg.norm([m[2] for m in middle], np.inf), np.mean([m[2] for m in middle])]
    print(path.name, n, "grains,", len(middle), f"blocks {r[1]:.1f} mm wide on average ({r[0]:.1f} at most), top {lo:.2f} to {hi:.2f} mm,", round(path.stat().st_size / 1e3), "kB", flush=True)
    print("share of the sky", np.percentile(g["sky"], [5, 50, 95]).round(2), "neighbours at", np.percentile(g["line"], [5, 50, 95]).round(2), flush=True)


# --------------------------------------------- the desert behind, for the page ---
def horizon(out, wide=2048):
    """What stands around the ripples of scenes/spice.blend, seen from them: a band of the panorama, linear light."""
    import bpy
    bpy.ops.wm.open_mainfile(filepath=str(HERE.parent / "scenes" / "spice.blend"))
    scene = bpy.data.scenes["Spice"]
    bpy.context.window.scene = scene
    for ob in scene.objects:
        if ob.type == "MESH" and ob.name != "Spice_Desert":
            ob.hide_render = True
    eye = scene.camera
    cam = bpy.data.objects.new("CAM_Around", bpy.data.cameras.new("CAM_Around"))
    scene.collection.objects.link(cam)
    cam.location = (eye.location.x, eye.location.y, 0.5)
    cam.rotation_euler = (np.pi / 2, 0, 0)
    cam.data.type, cam.data.panorama_type = "PANO", "EQUIRECTANGULAR"
    cam.data.clip_start, cam.data.clip_end = 0.3, 60000
    cam.data.latitude_min, cam.data.latitude_max = np.radians(-6), np.radians(18)
    scene.camera = cam
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = wide, round(wide * 24 / 360), 100
    r.use_motion_blur = False
    scene.cycles.device, scene.cycles.samples = "CPU", 48
    scene.use_nodes = False
    if hasattr(scene, "compositing_node_group"):
        scene.compositing_node_group = None
    r.image_settings.file_format = "OPEN_EXR"
    r.image_settings.color_mode, r.image_settings.color_depth = "RGB", "16"
    r.filepath = str(out)
    bpy.ops.render.render(write_still=True, scene=scene.name)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[1:2] == ["horizon"]:
        horizon(Path(sys.argv[2]))
    else:
        write_shapes(OUT / "spice.glb")
        write_bed(OUT / "grains.bin")
