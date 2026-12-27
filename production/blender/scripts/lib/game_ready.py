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


def lighter(p, error, turn=0.5, fold=0.0, target=0):
    """Fewer triangles: the surface strays by less than `error` (metres). turn: how much a normal that turns by one radian matters beside that; fold: the same for its place in the pictures."""
    F, mat = [], []
    A = [p.N * turn * error] + ([p.UV * fold * error] if p.UV is not None else [])
    A = np.ascontiguousarray(np.concatenate(A, 1), np.float32)
    P, ones, at = np.ascontiguousarray(p.P, np.float32), np.ones(A.shape[1], np.float32), lambda a, kind: a.ctypes.data_as(kind)
    for m in np.unique(p.mat):
        idx = np.ascontiguousarray(p.F[p.mat == m].ravel(), np.uint32)
        dst = np.zeros_like(idx)
        # the length of an attribute is measured against the error: a weight of one is one metre
        n = _simplify(at(dst, _u), at(idx, _u), len(idx), at(P, _f), len(P), 12, at(A, _f), 4 * A.shape[1], at(ones, _f), len(ones), None, target, error,
                      mo.SIMPLIFY_ERROR_ABSOLUTE | mo.SIMPLIFY_SPARSE | mo.SIMPLIFY_PRUNE, None)
        F.append(dst[:n].reshape(-1, 3).astype(np.int64))
        mat.append(np.full(n // 3, m))
    q = Part(p.name, p.P, p.N, p.piece, p.tone, p.src, np.concatenate(F), np.concatenate(mat), p.stuffs, p.UV)
    return q.keep(slice(None))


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
        elif what == "color":
            self._to("Base Color", self.e.inputs["Color"], (0.0, 0.0, 0.0, 1.0))
        elif what == "alpha":
            self._to("Alpha", self.e.inputs["Color"], 1.0)
        else:
            self._to("Roughness", self.mix.inputs[1], 0.6), self._to("Metallic", self.mix.inputs[2], 0.0)
            t.links.new(self.ao.outputs["AO"], self.mix.inputs[0])
            t.links.new(self.mix.outputs[0], self.e.inputs["Color"])
        t.links.new(self.e.outputs[0], surface)


def paint(all_, size, big=1.0, whirl=(), samples=24, skip=("glass",), fire=1.0):
    """The pictures of the whole machine, as they are seen from any side: color (linear), shade (dark corners, roughness, metal), light (what glows, 1 is SHINE), relief
    (how the normal leans), alpha. whirl: parts that turn, on which sand does not lie and which throw no shade on the others."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    c = sc.cycles
    c.device, c.use_denoising, c.max_bounces = "CPU", False, 4
    b = sc.render.bake
    b.margin, b.use_clear, b.use_selected_to_active, b.normal_space = 0, False, False, "TANGENT"
    lying, still = swift_matter.materials(fire, big), swift_matter.materials(fire, big)
    for m in still.values():
        for n in m.node_tree.nodes:
            if n.type == "SEPXYZ" and n.inputs[0].is_linked and n.inputs[0].links[0].from_node.type == "NEW_GEOMETRY":
                m.node_tree.links.remove(n.inputs[0].links[0])
                n.inputs[0].default_value = (0, 0, 0)
    box = bpy.data.collections.new("light")
    sc.collection.children.link(box)
    obs = {k: _object(p, still if k in whirl else lying, box) for k, p in all_.items()}
    painters = [Painter(m, big) for d in (lying, still) for m in d.values()]
    out, layer = {}, bpy.context.view_layer
    for what, n in (("color", samples), ("shade", samples), ("light", 4), ("relief", 8), ("alpha", 8)):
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
    full = out["color"][..., 3] > 0.5
    near = distance_transform_edt(~full, return_distances=False, return_indices=True)       # beyond its border each piece goes on with its last colour
    pics = {k: v[..., :3][tuple(near)] for k, v in out.items()}
    pics["relief"][pics["relief"][..., 2] < 0.6] = (0.5, 0.5, 1.0)                           # what glows has no relief of its own
    pics["light"] = np.clip(pics["light"] / SHINE, 0, 1)
    pics["alpha"] = pics["alpha"][..., 0]
    return pics
