"""Hands the ornithopter over to the website.

    python production/blender/scripts/export_ornithopter.py --out DIR

Written to DIR, for production/web/optimize_ornithopter.mjs of the branch `main`:

  craft.json   pieces, materials, skeleton, everything the site needs to move it
  craft.bin    their triangles, in metres, x left, y up, z forward

Only what can be seen from outside is kept: from both faces of every triangle, rays are sent out in three poses (parked,
on its feet with the wings spread, in flight with the legs folded). What never reaches the open air is left out, but for
the neighbours of what does. The rays also tell which face of a shell is the outer one, and how much of the sky each
point sees. A piece that exists on both sides is written once: the site mirrors it.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import bpy
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import flight as F  # noqa: E402
import leg_parts  # noqa: E402
import rig as R  # noqa: E402
import startup as S  # noqa: E402
import thopter_plan as P  # noqa: E402

CLEAR = ("Glass", "Lens", "Leaf", "Plume")                              # light goes through: they hide nothing


def triangles(ob, mesh):
    """Corner by corner: place, direction, uv; the numbers written on its points; its material."""
    mesh.calc_loop_triangles()
    n = len(mesh.loop_triangles)
    get = lambda src, key, shape, kind=np.float32: (lambda a: (src.foreach_get(key, a), a.reshape(shape))[1])(np.empty(int(np.prod(shape)), kind))
    loops, verts = get(mesh.loop_triangles, "loops", (n, 3), np.int32), get(mesh.loop_triangles, "vertices", (n, 3), np.int32)
    face = get(mesh.loop_triangles, "polygon_index", (n,), np.int32)
    slot = get(mesh.polygons, "material_index", (len(mesh.polygons),), np.int32)[face]
    p = get(mesh.vertices, "co", (len(mesh.vertices), 3))
    k = get(mesh.corner_normals, "vector", (len(mesh.loops), 3))
    uv = get(mesh.uv_layers.active.data, "uv", (len(mesh.loops), 2)) if mesh.uv_layers else np.zeros((len(mesh.loops), 2), np.float32)
    own = lambda name: get(mesh.attributes[name].data, "value", (len(mesh.vertices),)) if name in mesh.attributes else np.zeros(len(mesh.vertices), np.float32)
    names = [m.name for m in mesh.materials]
    return dict(p=p, verts=verts, normal=k[loops], uv=uv[loops], tone=own("tone"), edge=own("edge"), heat=own("heat"), slot=slot, names=names)


def world(ob):
    m = np.array(ob.matrix_world, np.float64)
    return m[:3, :3], m[:3, 3]


def posed(rig, obs, state, frame):
    """Every point of every piece, once the skeleton holds this pose."""
    R.pose(rig, state)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    out = {}
    for ob in obs:
        e = ob.evaluated_get(dg)
        me = e.data
        a = np.empty(3 * len(me.vertices), np.float32)
        me.vertices.foreach_get("co", a)
        m, t = world(e)
        out[ob.name] = (a.reshape(-1, 3) @ m.T + t).astype(np.float32)
    return out


def directions(n):
    """Evenly spread over the sphere."""
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    a = np.pi * (1 + 5 ** 0.5) * i
    r = np.sqrt(1 - z * z)
    return np.c_[r * np.cos(a), r * np.sin(a), z].astype(np.float32)


def _look(job):
    """Share of the open air seen from some points, before them and behind them: one process of its own."""
    path, first, last, rays, both = job
    from embreex import rtcore_scene as rs
    from embreex.mesh_construction import TriangleMesh
    d = np.load(path)
    scene = rs.EmbreeScene()
    TriangleMesh(scene, d["v"].astype(np.float32), d["f"].astype(np.int32))
    p, n = d["p"][first:last], d["n"][first:last]
    seen, weight, hits = (np.zeros((2, len(p)), np.float32) for _ in range(3))
    way, tried = np.zeros((len(p), 3), np.float32), np.zeros(len(p), np.float32)
    for w in directions(rays):
        c = n @ w
        go = np.flatnonzero(np.abs(c) > 0.02 if both else c > 0.02)
        if not len(go):
            continue
        side, c = (c[go] < 0).astype(int), np.abs(c[go])
        free = scene.run((p[go] + (0.0015 * (1 - 2 * side))[:, None] * n[go]).astype(np.float32), np.repeat(w[None], len(go), 0), query="INTERSECT") < 0
        seen[side, go] += c * free
        hits[side, go] += free
        weight[side, go] += c
        if not both:
            way[go] += free[:, None] * w
            tried[go] += 1
    if both:
        return seen / np.maximum(weight, 1e-6), hits, np.zeros((4, len(p)), np.float32)
    # which side of the point is free: k and k0, such that k0 + k.w is as close as can be to "a ray towards w gets out" over the half sphere before it
    way /= np.maximum(tried, 1)[:, None]
    a, b = hits[0] / np.maximum(tried, 1), (way * n).sum(1)
    k = 3 * (way - b[:, None] * n) + (12 * b - 6 * a)[:, None] * n
    return np.maximum(2 * b, 0)[None].repeat(2, 0), hits, np.where((tried > 0)[:, None], np.c_[k, 4 * a - 6 * b], 0).T.astype(np.float32)


def look(tmp, name, v, f, p, n, rays, both=False):
    """(share of the sky, rays that reach it), for the front of each point then for its back; and which side is free, for the front."""
    path = tmp / f"{name}.npz"
    np.savez(path, v=v, f=f, p=p, n=n)
    cut = np.linspace(0, len(p), 9).astype(int)
    with ProcessPoolExecutor(4) as pool:
        parts = list(pool.map(_look, [(path, a, b, rays, both) for a, b in zip(cut[:-1], cut[1:])]))
    path.unlink()
    return tuple(np.concatenate([q[i] for q in parts], 1) for i in range(3))


def shells(verts, points):
    """Number of the connected piece each triangle belongs to."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    e = np.concatenate([verts[:, :2], verts[:, 1:]])
    return connected_components(coo_matrix((np.ones(len(e), bool), (e[:, 0], e[:, 1])), (points, points)), False)[1][verts[:, 0]]


def weld(t, keep, open_, sight):
    """Corners that share everything become one point."""
    f = np.flatnonzero(keep)
    v = t["verts"][f].ravel()
    k = np.round(t["normal"][f].reshape(-1, 3) * 120).astype(np.int32)
    uv = t["uv"][f].reshape(-1, 2)
    slot = np.repeat(t["slot"][f], 3)
    key = np.c_[v, k, np.round(uv * 2000).astype(np.int64), slot]
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    back = back.ravel()
    at = v[first]
    return dict(position=t["p"][at], normal=t["normal"][f].reshape(-1, 3)[first], uv=uv[first], tone=t["tone"][at], edge=t["edge"][at], heat=t["heat"][at], open=open_[at], sight=sight[at],
                slot=slot[first].astype(np.float32), index=back.astype(np.uint32))


def skeleton():
    """Bones and the numbers of the gait: lib/rig.py and lib/flight.py, for the site to play."""
    axis = lambda v: [round(float(v[0]), 6), round(float(v[2]), 6), round(-float(v[1]), 6)]       # x left, y up, z forward
    legs = {}
    for l in P.LEGS:
        f = leg_parts.frame(l)
        legs[l] = dict(turret=axis(f["turret"]), pin=axis(f["pin"]), angles=[float(a) for a in f["angles"]], folded=float(f["folded"]), lengths=[float(a) for a in f["lengths"]], along=axis(f["e"][1]),
                       joints=[axis(j) for j in f["joints"]], ram_foot=axis(f["ram_foot"]), horn_pin=axis(f["horn_pin"]), fold=[float(a) for a in P.FOLD[l]])
    wings = {w: dict(hinge=axis(R.at(d["hinge"])), sweep=float(d["sweep"]), rise=float(d["rise"]), phase=float(d["phase"]), length=float(d["length"]), parked=list(F.PARKED[w])) for w, d in P.WINGS.items()}
    return dict(bones=[dict(name=n, parent=p or "", head=axis(h)) for n, (p, h) in R.bones().items()], wings=wings, legs=legs, modes=F.MODES,
                shaft=[float(a) for a in P.SHAFT], crank=float(P.CRANK), arm=float(P.ARM), rod=float(P.ROD), hang=float(P.FOLD_AT), pivot=float(P.PITCH_AT), close=float(P.CLOSE), tuck=[float(a) for a in P.TUCK],
                span=dict(root=float(P.ROOT), nodus=float(P.NODUS)), ground=float(P.GROUND), tail=len(P.TAIL_LENGTHS),
                flicker={k: [float(c) for c in S._cuts(*S._BAR[k])] for k in "LR"})


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--rays", type=int, default=96, help="rays per point, all around, to find what can be seen")
    ap.add_argument("--sky", type=int, default=160, help="rays per point, all around, for the share of the sky and the side it is on")
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    t0 = time.time()
    bpy.ops.wm.open_mainfile(filepath=str(HERE.parent / "scenes" / "ornithopter.blend"), load_ui=False)
    rig = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    rig.animation_data.action = None
    obs = [o for o in bpy.data.objects if o.type == "MESH" and o.name not in ("Studio_Floor",)]
    ones = [o for o in obs if not (o.name.endswith("_R") and o.name[:-2] + "_L" in bpy.data.objects and not o.name.startswith("marks"))]
    twin = {o.name for o in ones if o.name.endswith("_L") and not o.name.startswith("marks")}
    print(f"{len(ones)} pieces to write, {len(twin)} of them on both sides")
    raw = {o.name: triangles(o, o.data) for o in obs}
    # the pose they were modelled in: all bones at rest
    rig.data.pose_position = "REST"
    bpy.context.view_layer.update()
    rest = {o.name: world(o) for o in obs}
    for o in obs:                                                       # flames and lamps move with drivers: as they were modelled
        if o.name.startswith("plume"):
            rest[o.name] = (np.diag([-1.0 if o.name.endswith("_R") else 1.0, 1, 1]), np.array(o.matrix_world.translation, float))
    rig.data.pose_position = "POSE"
    solid = [o for o in obs if not o.name.startswith(("plume", "hearth"))]
    states = {"spread": F.ready(), "parked": F.parked(), "flying": F.beat("Cruise", 0.0, 1.0)}
    faces = {o.name: np.zeros((2, len(raw[o.name]["verts"])), np.float32) for o in ones}
    best = {o.name: np.zeros(len(raw[o.name]["verts"]), np.float32) for o in ones}
    spread = None
    for name, st in states.items():
        at = posed(rig, obs, st, 0)
        v, f, n0 = [], [], 0
        for o in solid:
            t = raw[o.name]
            hides = ~np.isin(t["slot"], [i for i, m in enumerate(t["names"]) if m.split("_")[-1] in CLEAR])
            v.append(at[o.name])
            f.append(t["verts"][hides] + n0)
            n0 += len(at[o.name])
        v, f = np.concatenate(v), np.concatenate(f)
        spread = spread or (at, v, f)
        # one look from the middle of every triangle
        mids, dirs = [], []
        for o in ones:
            q = at[o.name][raw[o.name]["verts"]]
            k = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
            k /= np.maximum(np.linalg.norm(k, axis=1, keepdims=True), 1e-12)
            m = np.array(o.matrix_world, float)[:3, :3]
            mids.append(q.mean(1))
            dirs.append(k * np.sign(np.linalg.det(m)))
        air, free, _ = look(out, name, v, f, np.concatenate(mids), np.concatenate(dirs), a.rays, both=True)
        i = 0
        for o in ones:
            j = i + len(best[o.name])
            faces[o.name] += air[:, i:j]
            best[o.name] = np.maximum(best[o.name], free[:, i:j].max(0))
            i = j
        print(f"{name}: {len(f)} triangles in the way, {time.time() - t0:.0f} s", flush=True)
    # a shell modelled inside out is turned over: Blender draws both faces of everything, the site has to know which one is lit
    turned = 0
    for o in ones:
        t = raw[o.name]
        c = shells(t["verts"], len(t["p"]))
        q = t["p"][t["verts"]]
        area = np.linalg.norm(np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0]), axis=1)
        front, back = (np.bincount(c, area * faces[o.name][i], c.max() + 1) for i in (0, 1))
        over = (back > 1.15 * front)[c]
        t["verts"][over] = t["verts"][over][:, ::-1]
        t["normal"][over] = -t["normal"][over][:, ::-1]
        t["uv"][over] = t["uv"][over][:, ::-1]
        turned += int(over.sum())
        # what touches something seen stays too: half a strip of triangles would leave a saw where the other half ends
        touched = np.zeros(len(t["p"]), bool)
        touched[t["verts"][best[o.name] >= 1].ravel()] = True
        best[o.name] = np.maximum(best[o.name], touched[t["verts"]].any(1))
    print(f"{turned} triangles were inside out", flush=True)
    # share of the sky, point by point
    at, v, f = spread
    R.pose(rig, states["spread"])
    bpy.context.view_layer.update()
    pts, nor, back = [], [], {}
    for o in ones:
        t = raw[o.name]
        k = np.zeros_like(t["p"])
        np.add.at(k, t["verts"].ravel(), t["normal"].reshape(-1, 3))
        back[o.name] = np.linalg.inv(np.array(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).matrix_world, float)[:3, :3])
        k = k @ back[o.name]
        pts.append(at[o.name])
        nor.append(k / np.maximum(np.linalg.norm(k, axis=1, keepdims=True), 1e-9))
    (s, _), _, k = look(out, "sky", v, f, np.concatenate(pts).astype(np.float32), np.concatenate(nor).astype(np.float32), a.sky)
    sky, sight, i = {}, {}, 0
    for o in ones:
        j = i + len(raw[o.name]["p"])
        sky[o.name], sight[o.name] = s[i:j], np.c_[k[:3, i:j].T @ back[o.name].T, k[3, i:j]].astype(np.float32)
        i = j
    print(f"sky: {time.time() - t0:.0f} s", flush=True)
    names, pieces, blob, all_, kept = [], [], bytearray(), 0, 0
    turn = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], np.float32)     # to x left, y up, z forward
    for o in ones:
        t = raw[o.name]
        keep = best[o.name] >= (0 if o.name.startswith(("plume", "hearth")) else 1)
        all_, kept = all_ + len(keep), kept + int(keep.sum())
        if not keep.any():
            continue
        w = weld(t, keep, sky[o.name], sight[o.name])
        m, off = rest[o.name]
        w["position"] = ((w["position"] @ m.T + off) @ turn.T).astype(np.float32)
        w["normal"] = (w["normal"] @ np.linalg.inv(m) @ turn.T).astype(np.float32)
        w["sight"] = np.c_[w["sight"][:, :3] @ m.T @ turn.T, w["sight"][:, 3]].astype(np.float32)
        for x in t["names"]:
            if x not in names:
                names.append(x)
        w["slot"] = np.array([names.index(x) for x in t["names"]], np.float32)[w["slot"].astype(int)]
        if o.data.shape_keys and "flat" in o.data.shape_keys.key_blocks:                                      # spines of the shin: how far each point goes when they lie down
            k = o.data.shape_keys.key_blocks
            q = np.empty(3 * len(o.data.vertices), np.float32)
            k["flat"].data.foreach_get("co", q)
            moved = np.linalg.norm(q.reshape(-1, 3) - t["p"], axis=1)
            print("  spines of", o.name, int((moved > 1e-4).sum()), "points")
        piece = dict(name=o.name, bone=o.parent_bone if o.parent_type == "BONE" else "wing1" + o.name[4:].replace("_frame", "").replace("_leaves", ""), twin=o.name in twin, points=len(w["position"]), triangles=len(w["index"]) // 3, at={})
        for key in ("position", "normal", "uv", "tone", "edge", "heat", "open", "sight", "slot", "index"):
            piece["at"][key] = len(blob)
            blob += w[key].astype("<u4" if key == "index" else "<f4").tobytes()
        pieces.append(piece)
    (out / "craft.bin").write_bytes(bytes(blob))
    (out / "craft.json").write_text(json.dumps(dict(pieces=pieces, materials=names, rig=skeleton()), indent=1))
    print(f"{all_} triangles, {kept} of them can be seen; {len(blob) / 1e6:.0f} MB, {time.time() - t0:.0f} s")


if __name__ == "__main__":
    main()
