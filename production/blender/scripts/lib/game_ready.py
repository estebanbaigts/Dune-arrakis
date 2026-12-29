"""Makes a machine drawn by swift_mesh.Stock ready for a game: what is never seen is left out, the rest is made lighter, unfolded, and its matters are painted
into pictures by Cycles. Every point remembers which point of the full machine it was, so that any other pose of that machine can be read back on it.

Blender's axes and metres; export_rides.py turns them for the site."""
from __future__ import annotations

import ctypes
import math

import bpy
import meshoptimizer as mo
import numpy as np
import xatlas
from scipy.ndimage import distance_transform_edt

import swift_matter

_f, _u, _n = ctypes.POINTER(ctypes.c_float), ctypes.POINTER(ctypes.c_uint), ctypes.c_size_t
_simplify = mo.simplifier.lib.meshopt_simplifyWithAttributes                                # called straight: the Python side of the library does not tell it the size of its numbers
_simplify.argtypes = [_u, _u, _n, _f, _n, _n, _f, _n, _f, _n, ctypes.POINTER(ctypes.c_ubyte), _n, ctypes.c_float, ctypes.c_uint, _f]
_simplify.restype = _n

GLOW = ("ember", "coal", "gaze", "lamp")
SHINE = 12.0                                                                                # the strongest light a point sends by itself, as white in its picture


class Part:
    """Triangles of one moving part. src: the point of the full machine each point was; mat: which matter each triangle is made of."""

    def __init__(self, name, P, N, piece, tone, src, F, mat, stuffs, UV=None):
        self.name, self.P, self.N, self.piece, self.tone, self.src, self.F, self.mat, self.stuffs, self.UV = name, P, N, piece, tone, src, F, mat, stuffs, UV

    def keep(self, faces):
        """Only these triangles, and the points they use."""
        F = self.F[faces]
        used, F = np.unique(F, return_inverse=True)
        return Part(self.name, self.P[used], self.N[used], self.piece[used], self.tone[used], self.src[used], F.reshape(-1, 3), self.mat[faces], self.stuffs, None if self.UV is None else self.UV[used])


def points(stock):
    """Where every point of each part is, in the order `parts` knows them."""
    out = {}
    for (part, _), heap in stock.heaps.items():
        out.setdefault(part, []).extend(v for v, *_ in heap)
    return {k: np.concatenate(v) for k, v in out.items()}


def parts(stock):
    """The full machine: one Part for each moving part, its normals as Blender shades them (sharp from 40 degrees)."""
    out, box = {}, bpy.data.collections.new("full")
    plain = {k[1]: bpy.data.materials.new("full_" + k[1]) for k in stock.heaps}
    for name, ob in stock.objects(box, plain).items():
        me = ob.data
        get = lambda seq, key, n, kind=np.float32: (lambda a: (seq.foreach_get(key, a), a)[1])(np.empty(n, kind))
        L = len(me.loops)
        v = get(me.loops, "vertex_index", L, np.int32)
        n = get(me.corner_normals, "vector", L * 3).reshape(-1, 3)
        m = get(me.polygons, "material_index", len(me.polygons), np.int32)
        P = get(me.vertices, "co", len(me.vertices) * 3).reshape(-1, 3)
        U = get(me.attributes["piece"].data, "vector", len(P) * 3).reshape(-1, 3)
        T = get(me.attributes["tone"].data, "value", len(P))
        key = np.c_[v, np.round(n * 200).astype(np.int32)]
        _, first, idx = np.unique(key, axis=0, return_index=True, return_inverse=True)
        q = idx.reshape(-1, 4)
        F, mat = np.r_[q[:, [0, 1, 2]], q[:, [0, 2, 3]]], np.r_[m, m]
        A = P[v[first]]
        area = np.linalg.norm(np.cross(A[F[:, 1]] - A[F[:, 0]], A[F[:, 2]] - A[F[:, 0]]), axis=1)
        good = area > 1e-10
        out[name] = Part(name, A, n[first], U[v[first]], T[v[first]], v[first], F[good], mat[good], [s.name.split("full_")[1].split(".")[0] for s in me.materials]).keep(slice(None))
        bpy.data.objects.remove(ob)
        bpy.data.meshes.remove(me)
    return out


def ways(n):
    """n directions, even over the sphere."""
    k = np.arange(n) + 0.5
    z, a = 1 - 2 * k / n, k * math.pi * (1 + 5 ** 0.5)
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), r * np.sin(a), z], 1)


def seen(all_, rays=64, far=None):
    """For each part, which triangles can be seen from outside: a ray that leaves one of their sides meets nothing (or nothing nearer than `far`)."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    V = np.concatenate([p.P[p.F] for p in all_.values()]).astype(np.float32)
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, V)
    n = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-20)
    size = np.linalg.norm(V.max((0, 1)) - V.min((0, 1)))
    rng, W, open_ = np.random.default_rng(4), ways(rays).astype(np.float32), np.zeros(len(V), np.int16)
    for w in W:
        todo = np.flatnonzero(open_ < 2)
        r = rng.dirichlet((1.2, 1.2, 1.2), len(todo)).astype(np.float32)                    # another place of the triangle each time
        d = w + rng.normal(0, 0.12, (len(todo), 3)).astype(np.float32)
        d /= np.linalg.norm(d, axis=1, keepdims=True)
        side = np.sign((n[todo] * d).sum(1, keepdims=True))
        o = (V[todo] * r[:, :, None]).sum(1) + n[todo] * side * 2e-5 * size
        hit = scene.run(o, d.astype(np.float32), query="INTERSECT" if far is None else "DISTANCE")
        open_[todo[(hit < 0) if far is None else (hit > far)]] += 1
    out, at = {}, 0
    for k, p in all_.items():
        out[k] = open_[at: at + len(p.F)]
        at += len(p.F)
    return out


def outwards(all_, rays=10, far=1.0):
    """Turns over every piece whose faces look inwards: it would be painted, and lit, from its dark side. Of the two sides of a piece, the outer one has more room before it."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    V = np.concatenate([p.P[p.F] for p in all_.values()]).astype(np.float32)
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, V)
    n = np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0])
    area = np.linalg.norm(n, axis=1)
    n /= np.maximum(area[:, None], 1e-20)
    rng, room = np.random.default_rng(6), np.zeros(len(V))
    for _ in range(rays):
        r = rng.dirichlet((1.2, 1.2, 1.2), len(V)).astype(np.float32)
        d = n + 0.9 * unit3(rng.normal(size=(len(V), 3)))
        d = (d / np.linalg.norm(d, axis=1, keepdims=True)).astype(np.float32)
        o = (V * r[:, :, None]).sum(1)
        for side in (1, -1):
            hit = scene.run(o + n * side * 1e-4, d * side, query="DISTANCE")
            room += side * np.minimum(hit, far)
    at, turned = 0, 0
    for p in all_.values():
        k = slice(at, at + len(p.F))
        at += len(p.F)
        of = pieces(p)
        bad = np.bincount(of, room[k] * area[k]) < 0
        f = bad[of]
        p.F[f] = p.F[f][:, ::-1]
        p.N[np.unique(p.F[f])] *= -1
        turned += f.sum()
    print(f"{turned} of {at} triangles looked inwards", flush=True)
    return all_


def unit3(a):
    return a / np.linalg.norm(a, axis=1, keepdims=True)


def leave_out(all_, light, least=1):
    """Drops what is not seen, but for the neighbours of what is."""
    out = {}
    for k, p in all_.items():
        ok = light[k] >= least
        near = np.zeros(len(p.P), bool)
        near[p.F[ok]] = True
        ok |= near[p.F].any(1)
        if ok.any():
            out[k] = p.keep(ok)
    return out


def sewn(p):
    """The points that were cut apart to lay the pictures flat, made one again."""
    _, f, i = np.unique(np.c_[np.round(p.P * 2e4), np.round(p.N * 6)].astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return Part(p.name, p.P[f], p.N[f], p.piece[f], p.tone[f], p.src[f], i.reshape(-1)[p.F], p.mat, p.stuffs)


def sound(p):
    """Without the triangles that have no surface, or that are there twice: Blender falls over them."""
    T = p.P[p.F]
    ok = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) > 1e-9
    one = np.zeros(len(ok), bool)
    one[np.unique(np.sort(p.F, 1), axis=0, return_index=True)[1]] = True
    return p.keep(ok & one)


def pieces(p):
    """Which piece each triangle belongs to."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, same = np.unique(np.round(p.P * 2e4).astype(np.int64), axis=0, return_inverse=True)
    T = same.reshape(-1)[p.F]
    m = T.max() + 1
    return connected_components(coo_matrix((np.ones(2 * len(T)), (np.r_[T[:, 0], T[:, 1]], np.r_[T[:, 1], T[:, 2]])), shape=(m, m)), directed=False)[1][T[:, 0]]


def big(p, least):
    """For each triangle: does its piece measure more than this?"""
    of = pieces(p)
    lo, hi = np.full((of.max() + 1, 3), 9e9), np.full((of.max() + 1, 3), -9e9)
    for a in range(3):
        np.minimum.at(lo, of, p.P[p.F[:, a]]), np.maximum.at(hi, of, p.P[p.F[:, a]])
    return np.linalg.norm(hi - lo, axis=1)[of] > least


def not_small(p, least):
    """Without the pieces that measure less than this, bolts first."""
    return p.keep(big(p, least))


def welded(p, pictures=False):
    """One point for each place, whatever its normals: only then does a small piece lose its edges. `shaded` gives them back.
    pictures: one for each place in the pictures too, which it then keeps."""
    key = np.c_[np.round(p.P * 2e5), np.round(p.UV * 8192)] if pictures else np.c_[np.round(p.P * 2e4), np.zeros(len(p.P))]
    _, f, i = np.unique(key.astype(np.int64), axis=0, return_index=True, return_inverse=True)
    i = i.reshape(-1)
    N = np.zeros((len(f), 3))
    np.add.at(N, i, p.N)
    return Part(p.name, p.P[f], unit3(N + 1e-9), p.piece[f], p.tone[f], p.src[f], i[p.F], p.mat, p.stuffs, p.UV[f] if pictures else None)


def lighter_bolts(p, error, least, bolts):
    """`lighter`, but the pieces that measure less than `least` only keep their outline: they may stray by `bolts`."""
    on = big(p, least)
    if on.all():
        return lighter(p, error)
    a, b = lighter(p.keep(on), error) if on.any() else None, lighter(welded(p.keep(~on)), bolts, 0.05)
    if a is None:
        return b
    join = lambda n: np.concatenate([getattr(a, n), getattr(b, n)])
    return Part(p.name, join("P"), join("N"), join("piece"), join("tone"), join("src"), np.concatenate([a.F, b.F + len(a.P)]), join("mat"), p.stuffs, None if p.UV is None else join("UV"))


def lighter(p, error, turn=0.5, fold=0.0, target=0, rim=12.0, glow=1.0, whole=()):
    """Fewer triangles: the surface strays by less than `error` (metres). turn: how much a normal that turns by one radian matters beside that; fold: the same for its place in the pictures; rim: the same for how near
    the edge of its blade it is, which says where the metal is worn;
    glow: how much finer what glows is kept; whole: the stuffs that lose nothing."""
    F, mat = [], []
    blade = np.zeros(len(p.P))
    blade[p.F[np.isin(p.mat, [i for i, s in enumerate(p.stuffs) if s == "blade"])]] = 1
    A = [p.N * turn * error, p.piece[:, 2:3] * blade[:, None] * rim * error] + ([p.UV * fold * error] if p.UV is not None else [])
    A = np.ascontiguousarray(np.concatenate(A, 1), np.float32)
    P, ones, at = np.ascontiguousarray(p.P, np.float32), np.ones(A.shape[1], np.float32), lambda a, kind: a.ctypes.data_as(kind)
    for m in np.unique(p.mat):
        idx = np.ascontiguousarray(p.F[p.mat == m].ravel(), np.uint32)
        if p.stuffs[m] in whole:
            F.append(p.F[p.mat == m]), mat.append(np.full(len(idx) // 3, m))
            continue
        dst = np.zeros_like(idx)
        # the length of an attribute is measured against the error: a weight of one is one metre
        n = _simplify(at(dst, _u), at(idx, _u), len(idx), at(P, _f), len(P), 12, at(A, _f), 4 * A.shape[1], at(ones, _f), len(ones), None, target, error * (glow if p.stuffs[m] in GLOW else 1),
                      mo.SIMPLIFY_ERROR_ABSOLUTE | mo.SIMPLIFY_SPARSE | mo.SIMPLIFY_PRUNE, None)
        F.append(dst[:n].reshape(-1, 3).astype(np.int64))
        mat.append(np.full(n // 3, m))
    q = Part(p.name, p.P, p.N, p.piece, p.tone, p.src, np.concatenate(F), np.concatenate(mat), p.stuffs, p.UV)
    return q.keep(slice(None))


def shaded(p, like, reach, inside=0.18, fold=0.82):
    """Gives each corner of a lightened part the normal the full one (`like`) has a little inside its triangle. A corner that stands on the rounded edge of a plate would else
    spread the slant of that edge over the whole plate, which then looks padded."""
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, like.P[like.F].astype(np.float32))
    T = p.P[p.F]
    n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
    area = np.linalg.norm(n, axis=1)
    n = n / np.maximum(area[:, None], 1e-20)
    own = p.N[p.F]
    face = np.where(area[:, None] > 1e-10, n, unit3(own.mean(1) + 1e-12))
    flat = np.repeat(face[:, None], 3, 1)
    C = flat.copy()
    at = (T * (1 - inside) + T.mean(1, keepdims=True) * inside).reshape(-1, 3)
    d = np.repeat(face, 3, 0)
    best = np.full(len(at), 9e9)
    for side in (1, -1):                                                                    # the nearest of what lies above and below
        r = scene.run(at.astype(np.float32), (d * side).astype(np.float32), output=1)
        hit = np.flatnonzero((r["primID"] >= 0) & (r["tfar"] < reach))
        u, v = r["u"][hit, None], r["v"][hit, None]
        f = like.F[r["primID"][hit]]
        m = like.N[f[:, 0]] * (1 - u - v) + like.N[f[:, 1]] * u + like.N[f[:, 2]] * v
        m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-20)
        ok = ((m * d[hit]).sum(1) > 0.5) & (r["tfar"][hit] < best[hit])
        best[hit[ok]] = r["tfar"][hit[ok]]
        C.reshape(-1, 3)[hit[ok]] = m[ok]
    # corners that nearly agree at a point share one normal; the others stay apart, as along a fold
    c, F = C.reshape(-1, 3), p.F.ravel()
    out, group = c.copy(), np.zeros(len(F), np.int64)
    weight = np.repeat(np.sqrt(area) + 1e-9, 3)
    left = np.ones(len(F), bool)
    for turn in range(1, 7):
        i = np.flatnonzero(left)
        if not len(i):
            break
        big = i[np.lexsort((-weight[i], F[i]))]
        lead = np.full(len(p.P), -1)
        first = np.r_[True, F[big][1:] != F[big][:-1]]
        lead[F[big[first]]] = big[first]
        near = i[(c[i] * c[lead[F[i]]]).sum(1) > (fold if turn < 6 else -2)]
        total = np.zeros((len(p.P), 3))
        np.add.at(total, F[near], c[near] * weight[near, None])
        out[near] = total[F[near]] / np.maximum(np.linalg.norm(total[F[near]], axis=1, keepdims=True), 1e-20)
        group[near], left[near] = turn, False
    _, first, new = np.unique(F * 8 + group, return_index=True, return_inverse=True)
    v = F[first]
    return Part(p.name, p.P[v], out[first], p.piece[v], p.tone[v], p.src[v], new.reshape(-1, 3), p.mat, p.stuffs, None if p.UV is None else p.UV[v])


def unfold(all_, size, gap=3, share=None):
    """Lays every triangle flat in one square picture. share: how large a part is painted beside the others (1: the same)."""
    atlas = xatlas.Atlas()
    names = list(all_)
    for k in names:
        p, s = all_[k], (share or {}).get(k, 1.0)
        atlas.add_mesh((p.P * s).astype(np.float32), p.F.astype(np.uint32), p.N.astype(np.float32))
    c, o = xatlas.ChartOptions(), xatlas.PackOptions()
    c.max_cost, c.normal_deviation_weight, c.normal_seam_weight, c.straightness_weight, c.roundness_weight = 3.0, 1.6, 2.0, 4.0, 0.01
    c.max_iterations = 2
    o.resolution, o.padding, o.bilinear, o.blockAlign, o.bruteForce = size, gap, True, False, False
    atlas.generate(chart_options=c, pack_options=o)
    out = {}
    wide, high = atlas.width, atlas.height
    for i, k in enumerate(names):
        p = all_[k]
        v, F, uv = atlas[i]
        F = F.astype(np.int64)
        # the triangles come back in the order they went in
        out[k] = Part(k, p.P[v], p.N[v], p.piece[v], p.tone[v], p.src[v], F, p.mat, p.stuffs, uv * (1, 1))
    print(f"unfolded in {atlas.chart_count} pieces, {wide} x {high}, {atlas.utilization * 100:.0f} % painted, {atlas.atlas_count} picture(s)", flush=True)
    return out


# ------------------------------------------------------------------- paint ---
def _object(p, mats, box):
    me = bpy.data.meshes.new(p.name)
    me.vertices.add(len(p.P))
    me.vertices.foreach_set("co", p.P.astype(np.float32).ravel())
    me.loops.add(p.F.size)
    me.loops.foreach_set("vertex_index", p.F.astype(np.int32).ravel())
    me.polygons.add(len(p.F))
    me.polygons.foreach_set("loop_start", np.arange(0, p.F.size, 3, dtype=np.int32))
    for s in p.stuffs:
        me.materials.append(mats[s])
    me.polygons.foreach_set("material_index", p.mat.astype(np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(p.F), bool))
    uv = me.uv_layers.new(name="atlas")
    uv.data.foreach_set("uv", p.UV[p.F.ravel()].astype(np.float32).ravel())
    me.update(calc_edges=True)
    me.normals_split_custom_set(p.N[p.F.ravel()].astype(np.float32))
    me.attributes.new("piece", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", p.piece.astype(np.float32).ravel())
    me.attributes.new("tone", "FLOAT", "POINT").data.foreach_set("value", p.tone.astype(np.float32))
    me.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", p.P.astype(np.float32).ravel())
    ob = bpy.data.objects.new(p.name, me)
    box.objects.link(ob)
    return ob


def joined(all_, name="all"):
    """Several parts as one: Cycles goes over the whole picture once for each part it paints."""
    stuffs = sorted({s for p in all_.values() for s in p.stuffs})
    off = np.cumsum([0] + [len(p.P) for p in all_.values()])
    cat = lambda n: np.concatenate([getattr(p, n) for p in all_.values()])
    mat = np.concatenate([np.array([stuffs.index(s) for s in p.stuffs])[p.mat] for p in all_.values()])
    return Part(name, cat("P"), cat("N"), cat("piece"), cat("tone"), cat("src"), np.concatenate([p.F + o for p, o in zip(all_.values(), off)]), mat, stuffs, cat("UV"))


class Painter:
    """Rewires a matter so that it glows with one of its own properties, which Cycles then paints."""

    def __init__(self, mat, big):
        self.mat, t = mat, mat.node_tree
        self.t = t
        self.out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
        self.was = self.out.inputs["Surface"].links[0].from_socket
        self.main = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
        self.glow = next((n for n in t.nodes if n.type == "EMISSION"), None) if not self.main else None
        self.e = t.nodes.new("ShaderNodeEmission")
        self.mix = t.nodes.new("ShaderNodeCombineColor")
        self.ao = t.nodes.new("ShaderNodeAmbientOcclusion")
        self.ao.samples, self.ao.inputs["Distance"].default_value = 8, 0.45 * big
        self.tex = t.nodes.new("ShaderNodeTexImage")

    def _to(self, name, target, default):
        s = self.main.inputs[name] if self.main else None
        for l in list(target.links):
            self.t.links.remove(l)
        if s is not None and s.is_linked:
            self.t.links.new(s.links[0].from_socket, target)
        else:
            v = s.default_value if s is not None else default
            target.default_value = v if np.isscalar(target.default_value) or not np.isscalar(v) else (v, v, v, 1)

    def show(self, what, image):
        t = self.t
        self.tex.image = image
        t.nodes.active = self.tex
        surface = self.out.inputs["Surface"]
        for l in list(self.e.inputs["Strength"].links):
            t.links.remove(l)
        self.e.inputs["Strength"].default_value = 1.0
        if what == "relief":
            t.links.new(self.was, surface)
            return
        if what == "light":
            if self.glow:
                t.links.new(self.glow.outputs[0], surface)
                return
            for l in list(self.e.inputs["Color"].links):
                t.links.remove(l)
            self.e.inputs["Color"].default_value = (0, 0, 0, 1)
            strong = self.main.inputs["Emission Strength"] if self.main else None
            if strong is not None and strong.is_linked:                                     # it glows by itself
                self._to("Emission Color", self.e.inputs["Color"], (0.0, 0.0, 0.0, 1.0))
                t.links.new(strong.links[0].from_socket, self.e.inputs["Strength"])
        elif what == "color":
            self._to("Base Color", self.e.inputs["Color"], (0.0, 0.0, 0.0, 1.0))
        elif what == "alpha":
            self._to("Alpha", self.e.inputs["Color"], 1.0)
        else:
            self._to("Roughness", self.mix.inputs[1], 0.6), self._to("Metallic", self.mix.inputs[2], 0.0)
            t.links.new(self.ao.outputs["AO"], self.mix.inputs[0])
            t.links.new(self.mix.outputs[0], self.e.inputs["Color"])
        t.links.new(self.e.outputs[0], surface)


def paint(all_, size, big=1.0, whirl=(), samples=24, fire=1.0, only=None, matters=None):
    """The pictures of the whole machine, as they are seen from any side: color (linear), shade (dark corners, roughness, metal), light (what glows, 1 is SHINE), relief
    (how the normal leans), alpha. whirl: parts that turn, on which sand does not lie and which throw no shade on the others.
    only: some of these pictures. matters: what makes the matters by their name, if they are not those of the ships."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device, c.use_denoising, c.max_bounces = "CPU", False, 4
    b = sc.render.bake
    b.margin, b.use_clear, b.use_selected_to_active, b.normal_space = 0, False, False, "TANGENT"
    matters = matters or (lambda: swift_matter.materials(fire, big))
    lying, still = matters(), matters()
    for m in still.values():
        for n in m.node_tree.nodes:
            if n.type == "SEPXYZ" and n.inputs[0].is_linked and n.inputs[0].links[0].from_node.type == "NEW_GEOMETRY":
                m.node_tree.links.remove(n.inputs[0].links[0])
                n.inputs[0].default_value = (0, 0, 0)
    box = bpy.data.collections.new("light")
    sc.collection.children.link(box)
    calm = {k: p for k, p in all_.items() if k not in whirl}
    obs = {k: _object(p, still if k in whirl else lying, box) for k, p in ({"all": joined(calm)} | {k: all_[k] for k in whirl if k in all_}).items()}
    painters = [Painter(m, big) for d in (lying, still) for m in d.values()]
    out, layer = {}, bpy.context.view_layer
    for what, n in (("color", samples), ("shade", samples), ("light", 4), ("relief", 8), ("alpha", 8)):
        if only and what not in only:
            continue
        im = bpy.data.images.new(what, size, size, alpha=True, float_buffer=True)
        im.colorspace_settings.name = "Non-Color"
        im.generated_color = (0, 0, 0, 0)
        for q in painters:
            q.show(what, im)
        c.samples = n
        for k, ob in obs.items():
            for other, o in obs.items():
                o.hide_render = other != k if k in whirl else other in whirl and other != k
                o.select_set(other == k)
            layer.objects.active = ob
            bpy.ops.object.bake(type="NORMAL" if what == "relief" else "EMIT")
        a = np.empty(size * size * 4, np.float32)
        im.pixels.foreach_get(a)
        out[what] = a.reshape(size, size, 4)[::-1]                                          # first line at the top, as pictures are
        bpy.data.images.remove(im)
        print("painted", what, flush=True)
    full = next(iter(out.values()))[..., 3] > 0.5
    near = distance_transform_edt(~full, return_distances=False, return_indices=True)       # beyond its border each piece goes on with its last colour
    pics = {k: v[..., :3][tuple(near)] for k, v in out.items()}
    if only:
        return {k: np.clip(v / SHINE, 0, 1) if k == "light" else v for k, v in pics.items()}
    pics["relief"][pics["relief"][..., 2] < 0.6] = (0.5, 0.5, 1.0)                           # what glows has no relief of its own
    pics["light"] = np.clip(pics["light"] / SHINE, 0, 1)
    pics["alpha"] = pics["alpha"][..., 0]
    return pics


def lamplight(all_, size, which, lamps, big=1.0, power=2200.0, color=(1.0, 0.66, 0.38), samples=256):
    """How much light the lamps of a hold give to each place of the parts `which`, all the others standing in the way; and where in the picture those parts are."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device, c.samples, c.max_bounces = "CPU", samples, 4
    b = sc.render.bake
    b.margin, b.use_clear, b.use_selected_to_active = 0, False, False
    b.use_pass_direct, b.use_pass_indirect, b.use_pass_color = True, True, False
    im = bpy.data.images.new("lamps", size, size, alpha=True, float_buffer=True)
    im.colorspace_settings.name, im.generated_color = "Non-Color", (0, 0, 0, 0)
    m = bpy.data.materials.new("grey")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.19, 0.18, 1)
    tex = m.node_tree.nodes.new("ShaderNodeTexImage")
    tex.image = im
    m.node_tree.nodes.active = tex
    box = bpy.data.collections.new("lamps")
    sc.collection.children.link(box)
    for o in list(sc.collection.all_objects):
        o.hide_render = True
    two = {"in": joined({k: p for k, p in all_.items() if k in which}), "out": joined({k: p for k, p in all_.items() if k not in which and k not in ("door", "drop")})}
    obs = {k: _object(p, {s: m for s in p.stuffs}, box) for k, p in two.items()}
    for p in lamps:
        l = bpy.data.lights.new("lamp", "AREA")
        l.energy, l.size, l.color = power, 4.0, color
        o = bpy.data.objects.new("lamp", l)
        o.location = p
        box.objects.link(o)
    layer = bpy.context.view_layer
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obs["in"].select_set(True)
    layer.objects.active = obs["in"]
    bpy.ops.object.bake(type="DIFFUSE")
    a = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(size, size, 4)[::-1]
    full = a[..., 3] > 0.5
    d, near = distance_transform_edt(~full, return_indices=True)
    return a[..., :3][tuple(near)], d < 4


def gleam(all_, size, matters, glows, samples=64):
    """What the parts that glow (`glows`: their matters) throw on all the others, with no other light: linear. What glows itself is left out.
    A picture is painted from straight above each place, where a mirror sees nothing of its neighbours: metal is taken for something dull of the same colour."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device, c.samples, c.max_bounces, c.use_denoising = "CPU", samples, 3, False
    sc.world = bpy.data.worlds.new("dark")
    sc.world.use_nodes = True
    sc.world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0
    b = sc.render.bake
    b.margin, b.use_clear, b.use_selected_to_active = 0, False, False
    b.use_pass_direct = b.use_pass_indirect = b.use_pass_color = True
    im = bpy.data.images.new("gleam", size, size, alpha=True, float_buffer=True)
    im.colorspace_settings.name, im.generated_color = "Non-Color", (0, 0, 0, 0)
    mats = matters()
    dull = bpy.data.images.new("dull", 8, 8)                                                # what glows is painted somewhere else
    for k, m in mats.items():
        tex = m.node_tree.nodes.new("ShaderNodeTexImage")
        tex.image = dull if k in glows else im
        m.node_tree.nodes.active = tex
        main = next((n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if main and k not in glows:
            for name, v in (("Metallic", 0.0), ("Roughness", 0.7), ("Normal", None)):
                for l in list(main.inputs[name].links):
                    m.node_tree.links.remove(l)
                if v is not None:
                    main.inputs[name].default_value = v
    box = bpy.data.collections.new("gleam")
    sc.collection.children.link(box)
    for o in list(sc.collection.all_objects):
        o.hide_render = True
    ob = _object(joined(all_), mats, box)
    for o in bpy.context.selected_objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.bake(type="DIFFUSE")
    a = np.empty(size * size * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(size, size, 4)[::-1]
    full = a[..., 3] > 0.5
    # the grain of the few rays, smoothed inside each piece
    from scipy.ndimage import gaussian_filter, median_filter
    rgb = np.stack([median_filter(a[..., i], 3) * full for i in range(3)], -1)
    w = gaussian_filter(full.astype(np.float32), 0.8)
    rgb = np.stack([gaussian_filter(rgb[..., i], 0.8) for i in range(3)], -1) / np.maximum(w, 1e-3)[..., None]
    near = distance_transform_edt(~full, return_distances=False, return_indices=True)
    return np.clip(rgb[tuple(near)], 0, None)
