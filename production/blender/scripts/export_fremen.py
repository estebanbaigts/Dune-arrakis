"""Hands the Fremen over to the website: one light skin each, its pictures, a skeleton that also carries the cloak, eight moves.

    python production/blender/scripts/export_fremen.py rest  --who sentinel        the figure at rest, and what each point follows
    python production/blender/scripts/export_fremen.py skin  --who sentinel        one closed skin around it, in three sizes, unwrapped
    python production/blender/scripts/export_fremen.py bake  --who sentinel        its colours, reliefs and shines, taken from the full figure
    python production/blender/scripts/export_fremen.py cloth --who sentinel --act walk     what the cloak does meanwhile (Blender's simulation)
    python production/blender/scripts/export_fremen.py pack  --who sentinel --out DIR      everything in fremen_<who>.json and .bin, for pack_fremen.mjs

Each step keeps its work in cache/fremen/light. One loop of the walk and of the run is two steps of the game (lib/fremen_moves.py).
"""
from __future__ import annotations

import argparse
import json
import pickle
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402

import fremen as F  # noqa: E402
import fremen_light as L  # noqa: E402
import fremen_moves as M  # noqa: E402
import volume as V  # noqa: E402

KEEP = HERE.parent / "cache/fremen/light"
FPS = 25
SIZES = dict(near=(26000, 2048), mid=(8000, 1024), far=(1800, 512))
SHEET, PANEL = (61, 38), (9, 19)                                               # threads of the cloths as they are simulated for the game
ACROSS, DOWN = (-0.96, -0.62, -0.31, 0.0, 0.31, 0.62, 0.96), (0.03, 0.25, 0.48, 0.72, 0.97)
CAPE = [(u, v) for v in DOWN for u in ACROSS]          # where the bones of the cloak are, on its pattern
FLAPS = (0.10, 0.50, 0.90)
# where the wind goes and how strong, for each act; None: the wind of the figure's own portrait
WIND = dict(idle=None, walk=((0.30, 0.95, 0.10), 380), run=((0.12, 1.0, 0.14), 950), sandwalk=((0.80, 0.55, 0.10), 340), hang=((0.25, 1.0, 0.10), 1000), ride=((0.10, 1.0, 0.16), 1300), fall=((0.0, 0.35, 1.0), 1000), pilot=None)
say = lambda *k: print(*k, flush=True)


def read(who, what):
    return pickle.loads((KEEP / f"{who}_{what}.pickle").read_bytes())


def write(who, what, x):
    KEEP.mkdir(parents=True, exist_ok=True)
    (KEEP / f"{who}_{what}.pickle").write_bytes(pickle.dumps(x, 5))


# ------------------------------------------------------------------ bones ---
def fewer(names):
    """The fingers of a hand close together: two bones, and two for the thumb."""
    out, into, takes = [], {}, {}
    for n in names:
        if n.startswith("finger"):
            f, k, s = n[6], n[7], n[-1]
            m = f"{'thumb' if f == '1' else 'fingers'}{1 if k == '1' else 2}.{s}"
            takes.setdefault(m, f"finger{'1' if f == '1' else '3'}{1 if k == '1' else 2}.{s}")
        else:
            m = n
            takes[m] = n
        if m not in out:
            out.append(m)
        into[n] = out.index(m)
    return out, np.array([into[n] for n in names]), takes


def rest(who):
    from fremen_walk import Body
    d, b = F.dressed(who), Body(who)
    J, bones = d["joints"], b.suit.human.bones
    home = lambda p, q: (p - J[q][0]) @ J[q][2] + bones[q][1]                    # from the pose of the portrait back to rest
    grip = {e: np.mean([J[f"finger{i}{q}.{e}"][z] for i in (2, 3, 4) for q in (1, 2, 3) for z in (0, 1)], 0) for e in "LR"}
    gear = [(m, p, f, mk) for n, m, p, f, _, mk in d["pieces"] if n == "Gear"]
    hand = "L" if who == "bearer" else "R"
    held = [(m, p - grip[hand], f, mk) for m, p, f, mk in gear[:-10]]
    clasp = [(m, home(p.astype(float), "chest"), f, mk) for m, p, f, mk in gear[-10:]]
    from human import Human  # noqa: F401
    write(who, "rest", dict(pieces=b.pieces, face=b.face, eyes=b.eyes, hairs=b.hairs, names=list(b.names), bones=bones, k=d["k"], eye=d["eye"], chin=d["chin"], cage=b.cage, skin=b.skin, waist=b.suit.waist,
                            held=held, clasp=clasp, clasps=[home(np.asarray(c, float), "chest") for c in d["clasps"]], grip=float(grip[hand][2]), human=b.suit.human))
    say("rest", who, len(b.pieces), "pieces")


# ------------------------------------------------------------------- skin ---
def _hairs(h, r=0.00035):
    """Hairs as thin three-sided stalks."""
    n, m = h.shape[:2]
    way = np.gradient(h, axis=1)
    way /= np.maximum(np.linalg.norm(way, axis=-1, keepdims=True), 1e-9)
    a = np.cross(way, (1.0, 0.13, 0.2))
    a /= np.linalg.norm(a, axis=-1, keepdims=True)
    b = np.cross(way, a)
    t = np.array([1, 1, 0.9, 0.7, 0.3])[None, :, None] * r
    ring = np.stack([h + t * (a * np.cos(q) + b * np.sin(q)) for q in (0, 2.094, 4.189)], 2).reshape(-1, 3)
    i = (np.arange(n)[:, None, None] * m + np.arange(m - 1)[None, :, None]) * 3
    j = np.arange(3)[None, None]
    return ring, np.stack([i + j, i + (j + 1) % 3, i + 3 + (j + 1) % 3, i + 3 + j], -1).reshape(-1, 4)


def _mesh(name, p, t, uv=None):
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(p))
    me.vertices.foreach_set("co", np.asarray(p, np.float32).ravel())
    me.loops.add(t.size)
    me.loops.foreach_set("vertex_index", np.asarray(t, np.int32).ravel())
    me.polygons.add(len(t))
    me.polygons.foreach_set("loop_start", np.arange(0, t.size, t.shape[1], dtype=np.int32))
    me.update(calc_edges=True)
    me.shade_smooth()
    if uv is not None:
        me.uv_layers.new(name="UVMap").uv.foreach_set("vector", np.asarray(uv, np.float32).ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def unwrap(p, t, dear=None, gap=0.0022):
    """Laid flat, as few tears as can be. dear: per triangle, how much larger it is wanted."""
    ob = _mesh("flat", p, t)
    bpy.ops.object.select_all(action="DESELECT")
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=1.22, island_margin=gap, area_weight=0.3, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    uv = np.empty(2 * t.size, np.float32)
    ob.data.uv_layers[0].uv.foreach_get("vector", uv)
    uv = uv.reshape(-1, 3, 2)
    if dear is not None:
        from scipy.sparse import coo_matrix
        from scipy.sparse.csgraph import connected_components
        key = np.unique(np.c_[t.reshape(-1, 1), np.round(uv.reshape(-1, 2) * 1e5)].astype(np.int64), axis=0, return_inverse=True)[1].ravel()
        tri = np.repeat(np.arange(len(t)), 3)
        n = len(t)
        lab = connected_components(coo_matrix((np.ones(len(tri)), (tri, n + key)), (n + key.max() + 1,) * 2), directed=False)[1][:n]
        mean = np.bincount(lab, dear) / np.maximum(np.bincount(lab), 1)
        uv = uv * mean[lab][:, None, None]
        ob.data.uv_layers[0].uv.foreach_set("vector", uv.astype(np.float32).ravel())
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.uv.select_all(action="SELECT")
        bpy.ops.uv.pack_islands(rotate=True, scale=True, margin=gap)
        bpy.ops.object.mode_set(mode="OBJECT")
        uv = np.empty(2 * t.size, np.float32)
        ob.data.uv_layers[0].uv.foreach_get("vector", uv)
        uv = uv.reshape(-1, 3, 2)
    bpy.data.objects.remove(ob)
    return uv


def follow(p, src, few, bones, most=4):
    """What each point follows, from the points of the full figure nearest to it."""
    from scipy.spatial import cKDTree
    d, i = cKDTree(src).query(p, 8, workers=2)
    w = 1 / (d + 0.004) ** 2
    W = np.zeros((len(p), bones))
    idx, val = few
    for k in range(8):
        for q in range(idx.shape[1]):
            np.add.at(W, (np.arange(len(p)), idx[i[:, k], q]), w[:, k] * val[i[:, k], q])
    top = np.argsort(-W, 1)[:, :most]
    v = np.take_along_axis(W, top, 1)
    v[v < 0.02 * v[:, :1]] = 0
    return top, v / v.sum(1, keepdims=True)


def skin(who):
    r = read(who, "rest")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    t0 = time.time()
    pieces = [(p, f) for n, m, p, f, few, mk in r["pieces"] if m != "thread"] + [(r["face"][0], r["face"][1])] + [(p, q) for p, q, _ in r["eyes"]]
    if who == "elder":
        pieces.append(_hairs(r["hairs"][1340:], 0.0010))
    p, f = L.envelope(pieces)
    say("envelope", len(p), round(time.time() - t0), "s")
    names, into, _ = fewer(r["names"])
    src = np.concatenate([q[2] for q in r["pieces"]] + [r["face"][0]])
    few = [np.concatenate([q[4][k] for q in r["pieces"]] + [r["face"][2][k]]) for k in (0, 1)]
    few[0] = into[few[0]]
    eye, k = r["eye"], r["k"]
    face = lambda q: np.exp(-(np.linalg.norm((q - (0, eye[1], eye[2] - 0.02)) / (0.085, 0.10, 0.10), axis=1) / k) ** 4)
    hand = lambda q: np.maximum.reduce([np.exp(-(np.linalg.norm(q - r["bones"][f"finger31.{s}"][1], axis=1) / 0.12) ** 4) for s in "LR"])
    keep = np.clip(1.0 * face(p) + 0.45 * hand(p), 0, 1)
    out = {}
    for name, (count, size) in SIZES.items():
        q, t = L.lighter(p, f, count, keep)
        c = q[t].mean(1)
        uv = unwrap(q, t, 1.0 + 0.9 * face(c), 0.0022 if size > 1500 else 0.005)
        out[name] = dict(p=q, t=t, uv=uv, bones=follow(q, src, few, len(names)))
        a, b = uv[:, 1] - uv[:, 0], uv[:, 2] - uv[:, 0]
        area = 0.5 * np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]).sum()
        say(name, len(q), len(t), "uses", round(float(area), 2), "of the picture", round(time.time() - t0), "s")
    write(who, "skin", out)
    gear(who, r)


def gear(who, r=None):
    """What is held, and the two clasps: fewer triangles, one picture for both."""
    r = r or read(who, "rest")
    out = {}
    for name, count, small in (("near", 2600, 420), ("mid", 900, 160), ("far", 160, 24)):
        P, T, B = [], [], []
        at = 0
        for part, many, bone in ((r["held"], count, "held"), (r["clasp"][:5], small, "chest"), (r["clasp"][5:], small, "chest")):
            p = part[0][1]
            f = np.concatenate([V.triangles(q[2]) for q in part])
            if name != "near":                                                 # one skin around all of its small parts
                h = (0.004 if name == "mid" else 0.008) * (1.0 if bone == "held" else 0.4)
                p, f = L.envelope([(np.asarray(p, float), f)], h, 1.05 * h)
                f = V.triangles(f)
            used, back = np.unique(f, return_inverse=True)
            q, t = L.lighter(np.asarray(p)[used], back.reshape(-1, 3), many)
            P.append(q)
            T.append(t + at)
            B += [bone] * len(q)
            at += len(q)
        p, t = np.concatenate(P), np.concatenate(T)
        away = np.where(np.array(B) == "held", 5.0, 0.0)[:, None] * (1, 0, 0)         # apart while they are painted
        out[name] = dict(p=p, t=t, uv=unwrap(p + away, t, None, 0.006), bone=B)
        say("gear", name, len(t))
    write(who, "gear", out)


# ------------------------------------------------------------------- bake ---
def _source(b, name, v=None):
    s = b.inputs[name]
    if s.is_linked:
        return s.links[0].from_socket, None
    v = s.default_value
    return None, tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)


def shown(mat, kind):
    """The material sends out its own colour, or its shine, as light."""
    t = mat.node_tree
    out = next(n for n in t.nodes if n.type == "OUTPUT_MATERIAL")
    b = next((n for n in t.nodes if n.type == "BSDF_PRINCIPLED"), None)
    e = t.nodes.new("ShaderNodeEmission")
    if b is None:                                                             # hair
        dark = mat.name.startswith("MAT_Fremen_Hair")
        e.inputs[0].default_value = ((0.014, 0.009, 0.007, 1) if dark else (0.33, 0.29, 0.24, 1)) if kind == "colour" else (1, 0.55, 0, 1)
    elif kind == "colour":
        s, v = _source(b, "Base Color")
        if s:
            t.links.new(s, e.inputs[0])
        else:
            e.inputs[0].default_value = v
    else:
        c = t.nodes.new("ShaderNodeCombineColor")
        c.inputs[0].default_value = 1
        for i, k in ((1, "Roughness"), (2, "Metallic")):
            s, v = _source(b, k)
            if s:
                t.links.new(s, c.inputs[i])
            else:
                c.inputs[i].default_value = 0.10 if "Eye" in mat.name and i == 1 else v[0]
        t.links.new(c.outputs[0], e.inputs[0])
    t.links.new(e.outputs[0], out.inputs[0])


def full(who, r, M_):
    """The full figure at rest, as in build_fremen.figure."""
    import build_fremen as B
    obs = []

    def keep(ob):
        bpy.context.scene.collection.objects.link(ob)
        obs.append(ob)
        return ob
    hard = {"steel", "metal", "bronze", "brass", "wood", "crystal", "rubber", "sole"}
    for name, mat, p, f, few, marks in r["pieces"]:
        m = {k: v for k, v in marks.items() if k in ("edge", "tone")}
        m.setdefault("edge", 0.02)
        m.setdefault("tone", 0.3)
        keep(B.mesh(name, p, f, M_[mat], corner=40 if mat in hard else None, rest=p, way=np.abs(B.normals(p, f)) if mat in ("quilt", "cap", "wrap", "thread") else 0.0, **m))
    p, f, _ = r["face"]
    red, shut = B._blush(r, p)
    keep(B.mesh("Face", p, f, M_["skin"], rest=p, edge=0.02, tone=0.0, red=red, shut=shut))
    for p, f, a in r["eyes"]:
        keep(B.mesh("Eye", p, f, M_["eye"], heat=a, rest=p))
    n = 1340 if who == "elder" else 1140
    for h, m in ((r["hairs"][:n], "beard" if who == "elder" else "brow"), (r["hairs"][n:], "beard")):
        if len(h):
            keep(B.mesh("Hair", *_hairs(h, 0.00042), M_[m]))
    return one(obs)


def one(obs):
    """All in one object: Blender starts a whole computation for each object that is painted from."""
    first = obs[0].data.attributes
    for o in obs[1:]:                                                          # only the marks that the first one has are kept
        for a in o.data.attributes:
            if a.domain == "POINT" and not a.name.startswith(".") and a.name not in first:
                first.new(a.name, a.data_type, "POINT")
    bpy.ops.object.select_all(action="DESELECT")
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    return [obs[0]]


def _paint(low, high, size, kinds, out, name, reach, samples, cage=None):
    """Rays go from the light skin to the full figure, and bring back what they meet. cage: where each one starts, when `reach` is not the same everywhere."""
    sc = bpy.context.scene
    mat = low.data.materials[0]
    node = mat.node_tree.nodes.active
    for kind in kinds:
        im = bpy.data.images.new(f"{name}_{kind}", size[0], size[1], alpha=False, float_buffer=True, is_data=kind != "colour")
        im.colorspace_settings.name = "Linear Rec.709" if kind == "colour" else "Non-Color"
        node.image = im
        bpy.ops.object.select_all(action="DESELECT")
        for o in high:
            o.select_set(True)
        low.select_set(True)
        bpy.context.view_layer.objects.active = low
        sc.cycles.samples = samples[kind]
        what = dict(colour="EMIT", shine="EMIT", relief="NORMAL", shade="AO")[kind]
        t = time.time()
        bpy.ops.object.bake(type=what, use_selected_to_active=bool(high), **(dict(use_cage=True, cage_object=cage.name) if cage else dict(cage_extrusion=reach, max_ray_distance=3 * reach)), margin=max(4, size[0] // 170), margin_type="EXTEND", use_clear=True, normal_space="TANGENT")
        a = np.empty(size[0] * size[1] * 4, np.float32)
        im.pixels.foreach_get(a)
        np.save(KEEP / f"{out}_{kind}.npy", a.reshape(size[1], size[0], 4)[::-1, :, :3].astype(np.float16))
        bpy.data.images.remove(im)
        say(out, kind, size, round(time.time() - t), "s")


def _canvas(ob):
    m = bpy.data.materials.new("canvas")
    m.use_nodes = True
    n = m.node_tree.nodes.new("ShaderNodeTexImage")
    m.node_tree.nodes.active = n
    ob.data.materials.append(m)
    return ob


def bake(who, only=None, what=None):
    import build_fremen as B
    import fremen_shader as S
    r = read(who, "rest")
    S.SKINS[who] = tuple(a * b for a, b in zip(S.SKINS[who], (0.74, 0.66, 0.60)))        # the browser's skin lets no light in: as brown as it looks in the film
    samples = dict(colour=6, shine=4, relief=4, shade=20)
    for kinds, turn in ((("relief", "shade"), None), (("colour",), "colour"), (("shine",), "shine")):
        if what and not set(kinds) & set(what):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        w = bpy.data.worlds.new("w")
        sc.world = w
        w.light_settings.distance = 0.16
        M_ = S.materials(who)
        if turn:
            for m in M_.values():
                shown(m, turn)
        if not only or "skin" in only:
            high = full(who, r, M_)
            z = read(who, "skin")
            for name, (_, size) in SIZES.items():
                low = _canvas(_mesh("Low", z[name]["p"], z[name]["t"], z[name]["uv"]))
                _paint(low, high, (size, size), kinds, f"{who}_skin_{name}", name, dict(near=0.010, mid=0.014, far=0.030)[name], samples)
                bpy.data.objects.remove(low)
            for o in high:
                bpy.data.objects.remove(o)
        if not only or "gear" in only:
            z = read(who, "gear")
            high = []
            for part, away in ((r["held"], 5.0), (r["clasp"], 0.0)):
                for m, p, f, mk in part:
                    q = np.asarray(p, float)
                    o = B.mesh("Gear", q + (away, 0, 0), f, M_[m], corner=40, rest=q + ((0, 0, r["grip"]) if away else (0, 0, 0)), way=np.abs(B.normals(q, f)) if m in ("quilt", "cap", "wrap", "thread") else 0.0, edge=mk["edge"], tone=mk["tone"])
                    sc.collection.objects.link(o)
                    high.append(o)
            high = one(high)
            for name, size in (("near", 1024), ("mid", 512), ("far", 128)):
                g = z[name]
                p = g["p"] + np.where(np.array(g["bone"]) == "held", 5.0, 0.0)[:, None] * (1, 0, 0)
                low = _canvas(_mesh("Low", p, g["t"], g["uv"]))
                _paint(low, high, (size, size), kinds, f"{who}_gear_{name}", name, 0.008, samples)
                bpy.data.objects.remove(low)
            for o in high:
                bpy.data.objects.remove(o)
        if not only or "cloth" in only:                                       # each cloth on its own pattern, as it lies when one stands
            c = read(who, "cloth_idle")
            for i, name in enumerate(("cloak", "front", "back")):
                shape = SHEET if i == 0 else PANEL
                q, f, uv, e = F.fine(c["p"][i][0].astype(float), c["flat"][i], shape, 6 if i == 0 else 4)
                uvn = pattern(c["flat"][i], shape, 6 if i == 0 else 4)
                o = B.mesh(name, q, f, M_["cloak" if i == 0 else "panel"], rest=np.c_[uv, np.zeros(len(uv))] + (0, 0, 1.0), edge=e, tone=0.3, uv=uv)
                o.data.uv_layers.new(name="Lay").uv.foreach_set("vector", uvn[f.ravel()].astype(np.float32).ravel())
                o.data.uv_layers.active = o.data.uv_layers["Lay"]
                sc.collection.objects.link(o)
                m = o.data.materials[0]
                for n in m.node_tree.nodes:
                    if n.type == "UVMAP":
                        n.uv_map = "UVMap"
                n = m.node_tree.nodes.new("ShaderNodeTexImage")
                m.node_tree.nodes.active = n
                _paint(o, [], (2048, 1024) if i == 0 else (256, 512), kinds, f"{who}_{name}", name, 0.0, samples)
                m.node_tree.nodes.remove(n)
                bpy.data.objects.remove(o)


def pattern(flat, shape, times=1):
    """Where each thread of a cloth is in its picture: across and down, 0..1."""
    nu, nv = shape
    u, v = np.meshgrid(np.linspace(0, 1, (nu - 1) * times + 1), np.linspace(1, 0, (nv - 1) * times + 1))
    return np.stack([u, v], -1).reshape(-1, 2) * 0.996 + 0.002


# ------------------------------------------------------------------ cloth ---
def cloth(who, act):
    import drape as D
    import fremen_walk as W
    r = read(who, "rest")
    F.SHEET, F.PANEL = SHEET, PANEL
    bones, names = r["bones"], r["names"]
    idle, play = M.Play(r["human"], who, "idle"), M.Play(r["human"], who, act)
    n = int(round(play.long * FPS))
    ahead = int(0.8 * FPS)
    loops = max(2, int(np.ceil((2.0 if act != "idle" else 4.0) * FPS / n)) + 1)

    def moves(i):
        a = play.at((i - ahead) / FPS)
        k = M.ease(np.clip(i / ahead, 0, 1))
        if k >= 1 or act == "idle":
            return a
        b = idle.at(0.0)
        return {q: ((1 - k) * b[q][0] + k * a[q][0], (1 - k) * b[q][1] + k * a[q][1]) for q in a}

    def bend(p, few, mv):
        T = np.stack([np.concatenate([mv[q][0], mv[q][1][:, None]], 1) for q in names]).astype(np.float32)
        A = np.einsum("nk,nkij->nij", few[1], T[few[0]])
        return np.einsum("nij,nj->ni", A[..., :3], p.astype(np.float32)) + A[..., 3]
    mv0 = moves(0)
    cp, cf, cq = r["cage"]
    d = dict(k=r["k"], joints={q: (mv0[q][0] @ bones[q][1] + mv0[q][1], mv0[q][0] @ bones[q][2] + mv0[q][1], mv0[q][0]) for q in names}, skin=(bend(*r["skin"], mv0).astype(float), None))
    d["cage"] = (d["skin"][0][:len(cp)], cq)
    d["waist"] = float((mv0["spine1"][0] @ np.array([0, 0, r["waist"]]) + mv0["spine1"][1])[2] - 0.02)
    sheets, flat = F.cut(who, d)
    for e in (-1, 1):                                                          # so few threads: the clasps hold the two nearest ones
        sheets[0]["pin"][np.argsort(np.hypot(flat[0][:, 0] - e * 0.385 * d["k_now"], flat[0][:, 1]))[:2]] = 1.0
    out = lambda p: p + V.normals(p, cq) * 0.022
    skins, moved = [], [[] for _ in sheets]
    for i in range(ahead + loops * n):
        mv = moves(i)
        skins.append(out(bend(cp, cf, mv).astype(float)))
        rel = {q: (mv[q][0] @ np.linalg.inv(mv0[q][0]), mv[q][1] - mv[q][0] @ np.linalg.inv(mv0[q][0]) @ mv0[q][1]) for q in ("head", "chest", "hips")}
        go = lambda p, q: p @ rel[q][0].T + rel[q][1]
        k = np.clip((sheets[0]["p"][:, 2] - d["joints"]["neck"][1][2] + 0.02) / 0.06, 0, 1)[:, None]
        moved[0].append(go(sheets[0]["p"], "chest") * (1 - k) + go(sheets[0]["p"], "head") * k)
        for j in (1, 2):
            moved[j].append(go(sheets[j]["p"], "hips"))
    K = F.CLOAK[who]
    way, strong = WIND[act] or (K["way"], 0.7 * K["wind"])
    if WIND[act]:
        strong *= dict(sentinel=1.0, bearer=0.8, elder=0.9)[who]
    rng = np.random.default_rng(len(act) + len(who))
    span = (ahead + loops * n) / FPS
    gusts = [(0.0, 0.25)] + [(t, float(rng.uniform(0.75, 1.1)) if t > 0.6 else 0.6) for t in np.arange(0.4, span, 0.55)]
    t0 = time.time()
    got = D.fall_moving(sheets, (out(d["cage"][0]), cq), skins, moved, 40, (way, strong), gusts, FPS, quality=7)
    loop = []
    for a in got:
        a = np.asarray(a, np.float32)
        last, before = a[-n:], a[-2 * n:-n]
        w = M.ease(np.arange(n) / n)[:, None, None].astype(np.float32)
        loop.append(last * (1 - w) + before * w)                               # the end meets the beginning
    jump = [float(np.linalg.norm(a[0] - a[-1], axis=-1).max()) for a in loop]
    pace = [float(np.linalg.norm(np.diff(a, axis=0), axis=-1).max()) for a in loop]
    write(who, f"cloth_{act}", dict(p=loop, flat=flat))
    say("cloth", who, act, n, "frames", round(time.time() - t0), "s; seam", np.round(jump, 3), "against", np.round(pace, 3))


# ------------------------------------------------------------------- pack ---
def fit(rest_p, W, frames, dear):
    """The turn and shift of each bone that best carry the cloth at rest onto each frame. (n frames, bones, 3x4). dear: of each point, how much it matters"""
    nb = W.shape[1]
    c = (W[:, :, None] * rest_p[:, None]).sum(0) / W.sum(0)[:, None]
    dear = dear / dear.mean()
    near = [np.flatnonzero(W[:, b] > 1e-4) for b in range(nb)]
    out = np.zeros((len(frames), nb, 3, 4))
    A = W.T @ (dear[:, None] * W) + 1e-3 * np.eye(nb) * len(rest_p) / nb
    for i, x in enumerate(frames):
        R = np.empty((nb, 3, 3))
        for b in range(nb):
            w = W[:, b] ** 1.0
            m = (w[:, None] * x).sum(0) / w.sum()
            C = ((x - m) * w[:, None]).T @ (rest_p - c[b])
            if i:
                C += 0.02 * np.trace(C @ out[i - 1, b, :, :3].T) * out[i - 1, b, :, :3]
            u, s, v = np.linalg.svd(C)
            R[b] = u @ np.diag([1, 1, np.sign(np.linalg.det(u @ v))]) @ v
        turned = np.einsum("nb,bij,nj->ni", W, R, rest_p)
        first = np.stack([(W[:, b][:, None] * x).sum(0) / W[:, b].sum() - R[b] @ c[b] for b in range(nb)])
        t = first + np.linalg.solve(A, W.T @ (dear[:, None] * (x - turned - W @ first)))
        left = x - np.einsum("nb,bij,nj->ni", W, R, rest_p) - W @ t
        for _ in range(8):                                                     # each bone turned again, the others being where they are
            for b in range(nb):
                on = near[b]
                w, r = W[on, b, None], rest_p[on]
                mine = left[on] + w * (r @ R[b].T + t[b])
                q = dear[on, None] * w * w
                y = mine / w
                my, mp = (q * y).sum(0) / q.sum(), (q * r).sum(0) / q.sum()
                C = ((y - my) * q).T @ (r - mp)
                u, s, v = np.linalg.svd(C + 0.12 * np.linalg.norm(C) * R[b])
                R[b] = u @ np.diag([1, 1, np.sign(np.linalg.det(u @ v))]) @ v
                t[b] = my - R[b] @ mp
                left[on] = mine - w * (r @ R[b].T + t[b])
        out[i, :, :, :3], out[i, :, :, 3] = R, t
    return out, c


def cloth_weights(shape, across, down):
    """Each thread follows the four bones around it, across and down its pattern: softly from one to the next."""
    def share(x, at):
        at = np.asarray(at, float)
        out = np.zeros((len(x), len(at)))
        if len(at) == 1:
            return out + 1
        k = np.clip(np.searchsorted(at, x) - 1, 0, len(at) - 2)
        t = np.clip((x - at[k]) / (at[k + 1] - at[k]), 0, 1)
        t = t * t * (3 - 2 * t)
        i = np.arange(len(x))
        out[i, k], out[i, k + 1] = 1 - t, t
        return out
    u, v = np.linspace(-1, 1, shape[0]), np.linspace(0, 1, shape[1])
    return (share(v, down)[:, None, :, None] * share(u, across)[None, :, None, :]).reshape(shape[0] * shape[1], -1)


def _quat(R):
    from scipy.spatial.transform import Rotation
    return Rotation.from_matrix(R).as_quat()


def pack(who, out):
    """Everything in the axes of the site: x to its left, y up, z ahead."""
    r = read(who, "rest")
    S = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float) @ np.diag([1, 1, 1])
    S = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)
    names, into, takes = fewer(r["names"])
    bones = r["bones"]
    head = {n: bones[takes[n]][1] for n in names}
    parent = {}
    for n in names:
        q = bones[takes[n]][0]
        while q is not None and q not in r["names"]:
            q = bones[q][0]
        parent[n] = names[into[r["names"].index(q)]] if q is not None else None
        if n[:-3] in ("fingers", "thumb") and n[-3] == "2":
            parent[n] = n.replace("2.", "1.")
    # the cloths: bones on their pattern
    from scipy import ndimage as ndi
    def soft(c):                                                               # the smallest creases are in the pictures
        c["p"] = [ndi.gaussian_filter(np.asarray(a, float).reshape(len(a), n[1], n[0], 3), (0, 0.9, 0.9, 0), mode="nearest").reshape(len(a), -1, 3) for a, n in zip(c["p"], (SHEET, PANEL, PANEL))]
        return c
    idle = soft(read(who, "cloth_idle"))
    cw, groups = [], []
    for i in range(3):
        shape = SHEET if i == 0 else PANEL
        spots = CAPE if i == 0 else [(0.0, v) for v in FLAPS]
        cw.append(cloth_weights(shape, ACROSS, DOWN) if i == 0 else cloth_weights(shape, (0.0,), FLAPS))
        groups.append([f"{('cape', 'front', 'back')[i]}{k}" for k in range(len(spots))])
    # the light skin, posed: the cloth is kept off it
    from scipy.spatial import cKDTree
    light = read(who, "skin")["mid"]
    lp, (li, lw), ln = light["p"].astype(float), light["bones"], V.normals(light["p"].astype(float), light["t"])

    def off(x, mv, gap):
        T = np.stack([np.c_[mv[takes[q]][0], mv[takes[q]][1]] for q in names])
        A = np.einsum("nk,nkij->nij", lw, T[li])
        p, n = np.einsum("nij,nj->ni", A[..., :3], lp) + A[..., 3], np.einsum("nij,nj->ni", A[..., :3], ln)
        d, i = cKDTree(p).query(x)
        out = np.maximum(gap - ((x - p[i]) * n[i]).sum(1), 0) * (d < 0.075)
        return x + n[i] * np.minimum(out, 0.06)[:, None]
    acts = {}
    J = lambda mv, n: (mv[takes[n]][0], mv[takes[n]][1])
    still = M.Play(r["human"], who, "idle").at(0.0)
    rest_cloth = [off(off(idle["p"][i][0].astype(float), still, g), still, g) for i, g in enumerate((0.034, 0.014, 0.014))]
    middle = [None] * 3
    worst = {}
    for act, (long, far) in M.LOOPS.items():
        play = M.Play(r["human"], who, act)
        n = int(round(long * FPS))
        T = np.zeros((n, len(names), 3, 4))
        held = np.zeros((n, 3, 4))
        for f in range(n):
            mv = play.at(f / FPS)
            for b, q in enumerate(names):
                T[f, b, :, :3], T[f, b, :, 3] = J(mv, q)
            e = "L" if who == "bearer" else "R"
            g = np.mean([mv[f"finger{q}{k}.{e}"][0] @ bones[f"finger{q}{k}.{e}"][z] + mv[f"finger{q}{k}.{e}"][1] for q in (2, 3, 4) for k in (1, 2, 3) for z in (1, 2)], 0)
            held[f] = np.c_[play.holds(f / FPS), g]
        c = soft(read(who, f"cloth_{act}")) if act != "pilot" else None
        if c is not None:
            for i, gap in enumerate((0.030, 0.012, 0.012)):
                c["p"][i] = np.stack([off(x, play.at(f / FPS), gap) for f, x in enumerate(c["p"][i])])
        K = []
        for i in range(3):
            if c is None:
                K.append(None)
                continue
            got, middle[i] = fit(rest_cloth[i], cw[i], c["p"][i].astype(float), 1 + 4 * np.exp(-np.linalg.norm(idle["flat"][i], axis=1) / (0.45 if i == 0 else 9.0)))
            back = np.einsum("nb,fbij,nj->fni", cw[i], got[..., :3], rest_cloth[i]) + np.einsum("nb,fbi->fni", cw[i], got[..., 3])
            worst[f"{act}{i}"] = float(np.sqrt(((back - c["p"][i]) ** 2).sum(-1).mean()))
            K.append(got)
        acts[act] = (T, held, K, long, far)
    say("cloth on bones, mean error (m):", {k: round(v, 3) for k, v in worst.items()})
    # the skeleton: name, parent, where it is at rest
    all_, par, at = list(names), [parent[n] for n in names], [head[n] for n in names]
    all_.append("held"), par.append(None), at.append(np.zeros(3))
    for i in range(3):
        for k, q in enumerate(groups[i]):
            all_.append(q), par.append("chest" if i == 0 else "hips"), at.append(middle[i][k])
    pi = [all_.index(q) if q else -1 for q in par]
    at = np.array(at)
    blob, views = bytearray(), {}

    def put(name, a):
        while len(blob) % 4:
            blob.append(0)
        views[name] = dict(at=len(blob), type=a.dtype.name, shape=list(a.shape))
        blob.extend(a.tobytes())
    clips = {}
    for act, (T, held, K, long, far) in acts.items():
        n = len(T)
        W = np.zeros((n, len(all_), 3, 4))
        W[:, :len(names)] = T
        k = len(names)
        W[:, k] = held
        k += 1
        size = np.ones((n, len(all_)))
        for i in range(3):
            m = len(groups[i])
            if K[i] is None:                                                   # seated, the cloak is put away
                b = names.index("chest" if i == 0 else "hips")
                W[:, k:k + m] = T[:, b:b + 1]
                size[:, k:k + m] = 0
            else:
                W[:, k:k + m] = K[i]
            k += m
        if act in ("hang", "ride", "fall", "pilot"):
            size[:, len(names)] = 0
        world_t = np.einsum("fbij,bj->fbi", W[..., :3], at) + W[..., 3]
        if act == "pilot":                                                     # all of it in one point, inside the body
            for b in range(len(names) + 1, len(all_)):
                world_t[:, b] = world_t[:, pi[b]]
        rot, pos = np.empty((n, len(all_), 4)), np.empty((n, len(all_), 3))
        for b, q in enumerate(pi):
            Rw, tw = W[:, b, :, :3], world_t[:, b]
            if q >= 0:
                Rp, tp = W[:, q, :, :3], world_t[:, q]
                Rw, tw = np.einsum("fji,fjk->fik", Rp, Rw), np.einsum("fji,fj->fi", Rp, tw - tp)
            Rw = np.einsum("ij,fjk,lk->fil", S, Rw, S)
            z = _quat(Rw)
            for f in range(1, n):
                if z[f] @ z[f - 1] < 0:
                    z[f] = -z[f]
            rot[:, b], pos[:, b] = z, tw @ S.T
        close = lambda a: np.concatenate([a, a[:1]])                           # the last key is the first one again
        q = close(rot)
        flip = np.einsum("bi,bi->b", q[-1], q[-2]) < 0
        q[-1, flip] *= -1
        put(f"{act}_turn", q.astype(np.float32))
        put(f"{act}_place", close(pos).astype(np.float32))
        put(f"{act}_size", close(size).astype(np.float32))
        clips[act] = dict(seconds=long, metres=far, keys=n + 1)
    # the meshes
    skin_, gear_ = read(who, "skin"), read(who, "gear")
    meshes = {}

    def mesh(name, p, t, uv, idx, w, picture):
        """Points are split where the picture is torn."""
        n = V.normals(p, t)
        k = np.c_[t.reshape(-1, 1).astype(np.float64), np.round(uv.reshape(-1, 2) * 16384)]
        _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
        v = t.reshape(-1)[first]
        u = uv.reshape(-1, 2)[first].astype(np.float32).copy()
        u[:, 1] = 1 - u[:, 1]
        put(f"{name}_p", (p[v] @ S.T).astype(np.float32)), put(f"{name}_n", (n[v] @ S.T).astype(np.float32)), put(f"{name}_uv", u)
        put(f"{name}_i", inv.reshape(-1, 3).astype(np.uint32)), put(f"{name}_b", idx[v].reshape(-1, 4).astype(np.uint16)), put(f"{name}_w", w[v].astype(np.float32))
        meshes[name] = dict(picture=picture, triangles=len(t))
    for level in SIZES:
        s = skin_[level]
        mesh(f"body_{level}", s["p"], s["t"], s["uv"], *s["bones"], f"skin_{level}")
        g = gear_[level]
        p, b = g["p"].copy(), np.array(g["bone"])
        idx, w = np.zeros((len(p), 4), int), np.tile([1.0, 0, 0, 0], (len(p), 1))
        idx[:, 0] = np.where(b == "held", all_.index("held"), all_.index("chest"))
        R = M.Play(r["human"], who, "idle").at(0.0)["chest"][0]
        for e, c in zip((-1, 1), r["clasps"]):                                 # the clasps: where the cloth is held, and with it
            near = (b == "chest") & (np.linalg.norm(p - c, axis=1) < 0.07)
            k = np.argmin(np.hypot(idle["flat"][0][:, 0] - e * 0.385 * top(r), idle["flat"][0][:, 1]))
            p[near] = (p[near] - c) @ R.T + rest_cloth[0][k]
            o = np.argsort(-cw[0][k])[:4]
            idx[near], w[near] = o + all_.index(groups[0][0]), cw[0][k][o]
        mesh(f"gear_{level}", p, g["t"], g["uv"], idx, w, f"gear_{level}")
        for i, name in enumerate(("cloak", "front", "back")):
            step = dict(near=1, mid=2, far=4)[level] if i == 0 else dict(near=1, mid=2, far=4)[level]
            shape = SHEET if i == 0 else PANEL
            a, bb = np.unique(np.r_[np.arange(0, shape[0], step), shape[0] - 1]), np.unique(np.r_[np.arange(0, shape[1], step), shape[1] - 1])
            ids = (bb[:, None] * shape[0] + a[None]).ravel()
            f = V.triangles(__import__("drape").grid(len(a), len(bb)))
            uv = pattern(None, shape)[ids]
            W = cw[i][ids]
            o = np.argsort(-W, 1)[:, :4]
            w = np.take_along_axis(W, o, 1)
            off = all_.index(groups[i][0])
            more = ((0, 0), (0, 4 - o.shape[1]))                               # always four of them in the file
            o, w = np.pad(o, more), np.pad(w, more)
            mesh(f"{name}_{level}", rest_cloth[i][ids], f, uv[f], o + off, w / w.sum(1, keepdims=True), name)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"fremen_{who}.bin").write_bytes(bytes(blob))
    (out / f"fremen_{who}.json").write_text(json.dumps(dict(who=who, tall=float(skin_["near"]["p"][:, 2].max()), bones=[dict(name=n, parent=p, at=(S @ a).tolist()) for n, p, a in zip(all_, pi, at)], clips=clips, meshes=meshes, views=views)))
    pictures(who, out)
    say("packed", who, len(all_), "bones", round(len(blob) / 1e6, 1), "MB before compression")


def top(r):
    return r["skin"][0][:, 2].max() / 1.88


def pictures(who, out):
    from PIL import Image, ImageDraw
    srgb = lambda x: np.where(x < 0.0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)
    save = lambda a, n: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out / f"fremen_{who}_{n}.png")
    for name in [f"{k}_{s}" for k in ("skin", "gear") for s in SIZES] + ["cloak", "front", "back"]:
        a = {k: np.load(KEEP / f"{who}_{name}_{k}.npy").astype(np.float32) for k in ("colour", "shine", "relief", "shade")}
        c = a["colour"]
        if name.startswith("skin"):                                            # the eyes lie deep in the light skin: smooth, and open to the sky
            from scipy import ndimage as ndi
            blue = ndi.binary_dilation((c[..., 2] > 1.9 * c[..., 0]) & (c[..., 2] > 0.02), iterations=max(1, len(c) // 700))
            blue = np.clip(ndi.gaussian_filter(blue.astype(np.float32), len(c) / 1400), 0, 1)[..., None]
            a["relief"] = a["relief"] * (1 - blue) + np.float32([0.5, 0.5, 1.0]) * blue
            a["shade"] = np.maximum(a["shade"], 0.75 * blue)
            # hair: thousands of strands in a few pixels: their relief is calmed, their shade goes half into the colour
            n, body = len(c), read(who, "skin")[name[5:]]
            uv, q = body["uv"], body["p"][body["t"]].mean(1)
            ij = np.clip(np.c_[1 - uv[:, :, 1].mean(1), uv[:, :, 0].mean(1)] * n, 0, n - 1).astype(int)
            eyes = q[(blue[ij[:, 0], ij[:, 1], 0] > 0.5) & (q[:, 2] > 0.8 * q[:, 2].max())].mean(0)
            face = Image.new("L", (n, n))
            for f in np.flatnonzero((np.abs(q[:, 0] - eyes[0]) < 0.085) & (q[:, 1] < eyes[1] + 0.09) & (q[:, 2] < eyes[2] + 0.045) & (q[:, 2] > eyes[2] - (0.26 if who == "elder" else 0.02))):
                ImageDraw.Draw(face).polygon([(u * n, (1 - v) * n) for u, v in uv[f]], fill=255, outline=255)
            face = np.asarray(face) > 0
            hair = face & (((c.min(-1) > 0.17) & (c[..., 2] > 0.60 * c[..., 0])) if who == "elder" else (c.max(-1) < 0.07) & (blue[..., 0] < 0.1))
            hair = ndi.gaussian_filter(ndi.binary_closing(hair, iterations=2).astype(np.float32), n / 2048)[..., None]
            calm = ndi.gaussian_filter(a["relief"], (n / 1024, n / 1024, 0)) - np.float32([0.5, 0.5, 1.0])
            a["relief"] = a["relief"] * (1 - hair) + (np.float32([0.5, 0.5, 1.0]) + 0.5 * calm) * hair
            dark = ndi.gaussian_filter(a["shade"], (n / 4096, n / 4096, 0))
            a["colour"] = c * (1 - hair) + c * (0.62 + 0.55 * dark) * hair
            if who != "elder":                                                 # brows: some skin is seen between the strands
                skin = np.median(c[face & (c[..., 0] > 0.12) & (c[..., 2] < c[..., 0])], 0)
                a["colour"] = a["colour"] * (1 - 0.30 * hair) + skin * 0.30 * hair
            a["shade"] = a["shade"] * (1 - hair) + (0.70 + 0.30 * dark) * hair
        save(srgb(a["colour"]), f"{name}_colour")
        save(a["relief"], f"{name}_relief")
        s = a["shine"].copy()
        s[..., 0] = a["shade"][..., 0]
        save(s, f"{name}_shine")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=("rest", "skin", "gear", "bake", "cloth", "pack"))
    ap.add_argument("--who", default="sentinel", choices=tuple(F.WHO))
    ap.add_argument("--act", nargs="*", default=[k for k in M.LOOPS if k != "pilot"])
    ap.add_argument("--only", nargs="*", help="skin, gear, cloth")
    ap.add_argument("--what", nargs="*", help="relief, shade, colour, shine")
    ap.add_argument("--out", type=Path, default=KEEP / "pack")
    a = ap.parse_args()
    if a.step == "cloth":
        for act in a.act:
            cloth(a.who, act)
    elif a.step == "bake":
        bake(a.who, a.only, a.what)
    elif a.step == "pack":
        pack(a.who, a.out)
    else:
        globals()[a.step](a.who)


if __name__ == "__main__":
    main()
