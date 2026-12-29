"""Hands the three arms one carries over to the game: the Breaker, the Needle, the Rattle.

    node pull_arms.mjs <a checkout of main>                   # their measures, once
    python export_arms.py mesh  --kind breaker --out DIR      # what is seen, in two sizes, unfolded (seconds)
    python export_arms.py paint --kind breaker --out DIR      # its matters painted into four pictures (a few minutes)
    python export_arms.py gleam --kind breaker --out DIR      # what its ember throws on the metal around it (a minute)
    python export_arms.py pack  --kind breaker --out DIR      # breaker.json, breaker.bin, breaker_*.png for pack_arms.mjs
    node pack_arms.mjs DIR ../exports/arms                    # breaker.glb, breaker_light.glb

Every part that moves (body store bolt trigger spin lid) is a node of its own, left in the axes of the arm, so that the matrices of the game
(src/experience/arms/Arm.ts) move them as they are. On the site: metres from the middle of the right hand, x left, y up, z to the muzzle."""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402  before anything that needs mathutils
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import arms_model as M  # noqa: E402
import arms_shapes  # noqa: E402
import game_ready as G  # noqa: E402
from arms_play import MUZZLES, PORTS  # noqa: E402
from export_rides import bits, read, site, srgb  # noqa: E402

SIZE, NEAR, FAR = 2048, 0.00006, 0.0006                                                     # how far the surface may stray, near and far (metres)
BIG = 0.09                                                                                  # a machine is one; dark corners reach that much less far
LOOSE = ("store", "spin", "lid")                                                            # what comes off or opens: it leaves no shade behind
GLEAM = 0.5                                                                                 # as white in the picture of what the ember throws on the metal
HOT = dict(breaker=130, needle=260, rattle=130)                                             # how much of the end glows after too many shots, millimetres


def full(kind):
    """One Part for each thing that moves. piece: how worn, which share of the rounds a window tells of, nothing."""
    mats, out = M.materials(), {}
    for name, heap in arms_shapes.build(kind).items():
        me = M.mesh(name, heap, mats)
        me.calc_loop_triangles()
        get = lambda seq, key, n, kind=np.float32: (lambda a: (seq.foreach_get(key, a), a)[1])(np.empty(n, kind))
        L, T = len(me.loops), len(me.loop_triangles)
        v = get(me.loops, "vertex_index", L, np.int32)
        n = get(me.corner_normals, "vector", L * 3).reshape(-1, 3)
        P = get(me.vertices, "co", len(me.vertices) * 3).reshape(-1, 3)
        worn, share = (get(me.attributes[k].data, "value", L) for k in ("worn", "along"))
        _, first, idx = np.unique(np.c_[v, np.round(n * 200), np.round(worn * 100), np.round(share * 1000)].astype(np.int64), axis=0, return_index=True, return_inverse=True)
        F = idx.reshape(-1)[get(me.loop_triangles, "loops", T * 3, np.int32)].reshape(-1, 3)
        A = P[v[first]]
        good = np.linalg.norm(np.cross(A[F[:, 1]] - A[F[:, 0]], A[F[:, 2]] - A[F[:, 0]]), axis=1) > 1e-10
        stuffs = [s.name.split("MAT_Arm_")[1].split(".")[0] for s in me.materials]
        out[name] = G.Part(name, A, n[first], np.c_[worn[first], share[first], 0 * share[first]], worn[first], v[first], F[good], get(me.loop_triangles, "material_index", T, np.int32)[good], stuffs).keep(slice(None))
    return out


def mesh(kind, out):
    t, all_ = time.time(), full(kind)                                                       # every piece is closed and looks outwards already: G.outwards would turn the plates that lie half a millimetre under another
    # each part by itself: the drum comes off, the lid opens
    solid = {k: G.leave_out({k: p}, G.seen({k: p}, 128))[k] for k, p in all_.items()}
    count = lambda d: sum(len(p.F) for p in d.values())
    near = G.unfold({k: G.lighter(p, NEAR) for k, p in solid.items()}, SIZE, share=dict(trigger=1.0))
    far = {k: G.lighter(G.welded(p, True), FAR, 0.35, 0.3) for k, p in near.items()}
    near, far = ({k: G.shaded(p, solid[k], reach) for k, p in some.items()} for some, reach in ((near, 0.0004), (far, 0.002)))
    print(f"{kind}: {count(all_)} triangles, {count(solid)} that show, near {count(near)} ({sum(len(p.P) for p in near.values())} points), far {count(far)} ({sum(len(p.P) for p in far.values())}); {time.time() - t:.0f} s", flush=True)
    keep = {}
    for size, d in (("near", near), ("far", far)):
        for k, p in d.items():
            for a in ("P", "N", "piece", "tone", "src", "F", "mat", "UV"):
                keep[f"{size}|{k}|{a}"] = getattr(p, a)
            keep[f"{size}|{k}|stuffs"] = np.array(p.stuffs)
    np.savez(out / f"{kind}_mesh.npz", **keep)


def matters():
    """The matters of the arms, reading what a Part carries: `rest` (metres, Blender's axes), `piece`."""
    mats = M.materials()
    for m in mats.values():
        t = m.node_tree
        for n in [n for n in t.nodes if n.type == "ATTRIBUTE"]:
            was, name = [(s, l.to_socket) for s in n.outputs for l in s.links], n.attribute_name
            if name == "at":                                                                # millimetres, in the axes of the arm
                n.attribute_name = "rest"
                a, b = t.nodes.new("ShaderNodeSeparateXYZ"), t.nodes.new("ShaderNodeCombineXYZ")
                t.links.new(n.outputs["Vector"], a.inputs[0])
                for i, (axis, k) in enumerate(((0, 1000), (2, 1000), (1, -1000))):
                    x = t.nodes.new("ShaderNodeMath")
                    x.operation, x.inputs[1].default_value = "MULTIPLY", k
                    t.links.new(a.outputs[axis], x.inputs[0]), t.links.new(x.outputs[0], b.inputs[i])
                new = b.outputs[0]
            elif name == "open":
                v = t.nodes.new("ShaderNodeValue")
                v.outputs[0].default_value, new = 1.0, v.outputs[0]
            else:
                n.attribute_name = "piece"
                a = t.nodes.new("ShaderNodeSeparateXYZ")
                t.links.new(n.outputs["Vector"], a.inputs[0])
                new = a.outputs[dict(worn=0, along=1)[name]]
            for _, to in was:
                t.links.new(new, to)
    return mats


def paint(kind, out, samples):
    t = time.time()
    pics = G.paint(read(kind, out, "near"), SIZE, BIG, LOOSE, samples, matters=matters)
    Image.fromarray(bits(srgb(pics["color"]))).save(out / f"{kind}_color.png")
    for k in ("shade", "relief"):
        Image.fromarray(bits(pics[k])).save(out / f"{kind}_{k}.png")
    Image.fromarray(bits(srgb(pics["light"]))).save(out / f"{kind}_light.png")
    print(f"{kind}: painted in {time.time() - t:.0f} s", flush=True)


def gleam(kind, out):
    """What its ember throws on the metal around it."""
    t = time.time()
    a = G.gleam(read(kind, out, "near"), SIZE // 2, matters, ("ember", "cell"))
    print(kind, "gleam: 99.9 % under", np.percentile(a.max(-1), 99.9).round(2), flush=True)
    Image.fromarray(bits(srgb(a / GLEAM))).save(out / f"{kind}_gleam.png")
    print(f"{kind}: gleam in {time.time() - t:.0f} s", flush=True)


def pack(kind, out):
    meta, common = M.data(kind)[0], json.loads((M.CACHE / "common.json").read_text())
    blob, views, meshes, at = [], {}, {}, 0

    def put(key, a):
        nonlocal at
        a = np.ascontiguousarray(a)
        views[key] = dict(at=at, type=a.dtype.name, shape=list(a.shape))
        blob.append(a.tobytes()), blob.append(b"\0" * (-a.nbytes % 4))
        at += a.nbytes + (-a.nbytes % 4)
    end = MUZZLES[kind][2] * 1000
    for size in ("near", "far"):
        for k, p in read(kind, out, size).items():
            clear = k == "body" and kind == "breaker"                                       # one looks through its sight; for the needle's, the game shows its own picture
            of = np.array([s if s in ("ember", "cell") or s == "glass" and clear else "solid" for s in p.stuffs])[p.mat]
            for what in ("solid", "ember", "cell", "glass"):
                if not (of == what).any():
                    continue
                q, key = p.keep(of == what), f"{k}|{size}|{what}"
                P = site(q.P)
                put(key + "|p", P.astype(np.float32)), put(key + "|n", site(q.N).astype(np.float32))
                put(key + "|uv", np.c_[q.UV[:, 0], 1 - q.UV[:, 1]].astype(np.float32))
                put(key + "|i", q.F.astype(np.uint32).ravel())
                z = P[:, 2] * 1000
                if what == "cell":                                                          # past one: where it is along the arm, millimetres; the light runs there
                    share = q.piece[:, 1]
                    put(key + "|s", np.where((share > 0.999) & (k == "body"), np.maximum(z, 2), np.where(share > 0.999, 0, share)).astype(np.float32))
                if what == "solid" and k in ("body", "spin"):
                    put(key + "|h", np.clip((z - end + HOT[kind]) / HOT[kind], 0, 1).astype(np.float32))
                meshes[key] = dict(part=k, size=size, kind=what, triangles=len(q.F), points=len(q.P))
    mm = lambda v: [round(x * 1e-3, 5) for x in v]
    port, goes = PORTS[kind]
    extras = dict(name=kind, muzzle=MUZZLES[kind], port=dict(at=port, goes=goes), held=meta["held"], right=meta["right"], heart=meta["score"]["store"]["heart"])
    if kind == "rattle":
        extras.update(wheel=mm(common["wheel"][:2]), bore=common["bore"] * 1e-3, hinge=mm(common["hinge"]))
    (out / f"{kind}.bin").write_bytes(b"".join(blob))
    (out / f"{kind}.json").write_text(json.dumps(dict(name=kind, meshes=meshes, views=views, shine=G.SHINE, gleam=GLEAM, extras=extras)))
    print(kind, {s: sum(m["triangles"] for m in meshes.values() if m["size"] == s) for s in ("near", "far")}, f"{at / 1e6:.1f} MB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("mesh", "paint", "gleam", "pack"))
    ap.add_argument("--kind", choices=tuple(M.NAMES), required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--samples", type=int, default=24)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)                                        # no cube in the way
    mesh(a.kind, a.out) if a.what == "mesh" else paint(a.kind, a.out, a.samples) if a.what == "paint" else gleam(a.kind, a.out) if a.what == "gleam" else pack(a.kind, a.out)
