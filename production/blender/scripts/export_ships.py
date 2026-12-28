"""Hands the ray and the Enclume over to the game: one skeleton each (lib/ship_rigs.py), what is seen of them in two sizes, their matters painted into pictures.

    python export_ships.py mesh  --ship ray --out DIR           # the bones, what is seen, unfolded (some minutes)
    python export_ships.py paint --ship ray --out DIR           # its matters painted; again with --which light --size 2048 for phones
    python export_ships.py pack  --ship ray --out DIR           # ray.json, ray.bin for pack_ships.mjs
    node pack_ships.mjs DIR ../exports/ships ray                # ray.glb, ray_light.glb

After `mesh`, always `paint` (both) and `pack`. The left side is painted; the right one is its mirror and shares its pictures. On the site: x left, y up, z ahead."""
from __future__ import annotations

import argparse
import json
import pickle
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402  before anything that needs mathutils
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import game_ready as G  # noqa: E402
import ship_rigs as R  # noqa: E402
from export_martinet import mirrored, without  # noqa: E402
from export_rides import bits, site, srgb  # noqa: E402
from swift_mesh import Stock  # noqa: E402

# how far the surface may stray, metres: near, far, for phones; from which size a piece is kept, near and for phones; how close `shaded` looks; the same wear, how much coarser
SHIPS = dict(
    ray=dict(near=0.0026, far=0.026, light=0.010, least=0.0, small=0.07, reach=(0.012, 0.06, 0.05), big=1.0, bolts=None, whirl=("fan", "inlet"), lamps=()),
    anvil=dict(near=0.014, far=0.11, light=0.09, least=0.09, small=0.45, reach=(0.05, 0.30, 0.25), big=5.0, bolts=(0.26, 0.016), whirl=(), lamps=((0, -13.0, 18.2), (0, -7.0, 19.4), (0, -1.0, 19.4))),
)
LAMPS = 2.0                                                                                # the brightest of what the lamps of the hold light, as white in its picture


def of(rig, name):
    """All of a rig in one Stock, each thing a part."""
    st = Stock()
    for k, t in rig.things.items():
        st.take(t.stock, rename=lambda p, k=k: k)
    return st


def mesh(name, out):
    S, t0 = SHIPS[name], time.time()
    rig = getattr(R, name)()
    full = G.parts(of(rig, name))
    glass = {k: without(p, "glass", True) for k, p in full.items() if "glass" in p.stuffs and k != "cabin"}
    full = {k: (without(p, "glass") if k in glass else p) for k, p in full.items()}
    print(f"{name}: {sum(len(p.F) for p in full.values())} triangles drawn, {time.time() - t0:.0f} s", flush=True)
    kept, groups = {}, {}
    for k, t in rig.things.items():
        groups.setdefault(t.group, []).append(k)
    for g, names in groups.items():
        some = {k: full[k] for k in names}
        if g:
            if g == "hull":
                some |= {k + "'": mirrored(full[k], k) for k in names if rig.things[k].twin}
            G.outwards(some, far=S["big"])
            some = G.leave_out(some, G.seen(some, 64 if g == "hull" else 40))
        kept |= {k: p for k, p in some.items() if k in full}
    twins = lambda d: sum(len(p.F) * (2 if rig.things[k].twin else 1) for k, p in d.items())
    share = {k: t.share for k, t in rig.things.items()}
    solid = {k: (G.not_small(p, S["least"]) if S["least"] and k[:4] != "mark" else p) for k, p in kept.items()}
    near = {k: G.lighter_bolts(p, S["near"], *S["bolts"]) if S["bolts"] else G.lighter(p, S["near"] * (0.5 if k[:4] == "mark" else 1)) for k, p in solid.items()}
    print({k: (len(full[k].F), len(kept[k].F), len(solid[k].F), len(near[k].F)) for k in kept}, f"{time.time() - t0:.0f} s", flush=True)
    near = G.unfold(near, 4096, share=share)
    far = {k: G.lighter(p, S["far"], 0.35, 0.6) for k, p in near.items()}
    slim = {k: G.sewn(p) for k, p in near.items()}
    slim = {k: G.sound(G.lighter(p if k[:4] == "mark" else G.not_small(p, S["small"]), S["light"] * (0.4 if k[:4] == "mark" else 1), 0.18, glow=0.15)) for k, p in slim.items()}
    light = G.unfold({k: p for k, p in slim.items() if len(p.F)}, 2048, share=share)
    done = {}
    for size, some, reach in zip(("near", "far", "light"), (near, far, light), S["reach"]):
        done[size] = {k: G.shaded(p, solid[k], reach) for k, p in some.items() if len(p.F)}
    print(f"both sides: seen {twins(kept)}, " + ", ".join(f"{s} {twins(d)}" for s, d in done.items()) + f"; {time.time() - t0:.0f} s", flush=True)
    done["glass"] = {k: G.lighter(p, S["near"]) for k, p in glass.items()}
    (out / f"{name}_mesh.pickle").write_bytes(pickle.dumps(done))


def lit_hold(some, size, S, pics):
    """What the lamps light in the hold, where no sun comes: written in the picture of what glows. Bare metal scatters little of it; what glows by itself keeps its own light."""
    lit, on = G.lamplight(some, size, ("hold", "cargo"), S["lamps"], S["big"])
    on &= pics["light"].max(2) * G.SHINE < 0.02
    lit = lit * pics["color"] * (1 - 0.7 * pics["shade"][..., 2:3])
    pics["light"] = np.where(on[..., None], np.clip(lit, 0, LAMPS) / LAMPS, pics["light"])


def relight(name, out, which, size):
    """The picture of what glows alone, once more, from the others already painted."""
    S, some = SHIPS[name], pickle.loads((out / f"{name}_mesh.pickle").read_bytes())[which]
    read = lambda k: np.asarray(Image.open(out / f"{name}_{which}_{k}.png")).astype(np.float32)[..., :3] / 255
    c = read("color")
    pics = G.paint(some, size, S["big"], S["whirl"], only=("light",)) | {"shade": read("shade"), "color": np.where(c < 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)}
    if S["lamps"]:
        lit_hold(some, size, S, pics)
    Image.fromarray(bits(srgb(pics["light"]))).save(out / f"{name}_{which}_light.png")


def paint(name, out, which, size, samples):
    S, t0 = SHIPS[name], time.time()
    some = pickle.loads((out / f"{name}_mesh.pickle").read_bytes())[which]
    pics = G.paint(some, size, S["big"], S["whirl"], samples)
    if S["lamps"]:
        lit_hold(some, size, S, pics)
    Image.fromarray(np.dstack([bits(srgb(pics["color"])), bits(pics["alpha"])])).save(out / f"{name}_{which}_color.png")
    for k in ("shade", "relief"):
        Image.fromarray(bits(pics[k])).save(out / f"{name}_{which}_{k}.png")
    Image.fromarray(bits(srgb(pics["light"]))).save(out / f"{name}_{which}_light.png")
    print(f"{name} {which}: painted in {time.time() - t0:.0f} s", flush=True)


def look(thing, stuff):
    """Which matter of the browser a thing is given."""
    if stuff in ("mark", "glass"):
        return stuff
    if stuff == "gaze":
        return "eye"
    if stuff in G.GLOW:
        return thing.look if thing.look in ("jets", "lift", "sting") else "lamps" if stuff == "lamp" else "embers"
    return thing.look if thing.look in ("inside", "throat", "hold", "lintel") else "throat" if stuff == "liner" else "solid"


def told(v):
    """What the code reads, in the axes of the site."""
    if isinstance(v, dict):
        return {k: told(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [told(x) for x in v]
    if isinstance(v, np.ndarray):
        return [round(float(x), 4) for x in site(v)]
    return round(float(v), 5) if isinstance(v, (float, np.floating)) else v


def pack(name, out):
    rig, z = getattr(R, name)(), pickle.loads((out / f"{name}_mesh.pickle").read_bytes())
    other = lambda n: n[:-2] + "_R" if n.endswith("_L") else n
    bones = {}
    for side in "LR":
        for n, (up, at) in rig.bones.items():
            if side == "L" or n.endswith("_L"):
                p = np.array(at, float) * ((-1 if side == "R" else 1), 1, 1)
                bones[n if side == "L" else other(n)] = (up if side == "L" or up is None else other(up), site(p))
    order, todo = [], dict(bones)
    while todo:
        for n in [n for n, (up, _) in todo.items() if up is None or up in order]:
            order.append(n), todo.pop(n)
    index = {n: i for i, n in enumerate(order)}
    marks = {}
    for n, (bone, at) in rig.points.items():
        marks[n] = [bone, told(np.array(at, float))]
        if n.endswith("_L"):
            marks[other(n)] = [other(bone), told(np.array(at, float) * (-1, 1, 1))]
    blob, views, meshes, at = [], {}, {}, 0

    def put(key, a):
        nonlocal at
        a = np.ascontiguousarray(a)
        views[key] = dict(at=at, type=a.dtype.name, shape=list(a.shape))
        blob.append(a.tobytes()), blob.append(b"\0" * (-a.nbytes % 4))
        at += a.nbytes + (-a.nbytes % 4)
    for size in ("near", "far", "light"):
        heaps = {}
        for k, p in [*z[size].items(), *z["glass"].items()]:
            t = rig.things[k]
            for side in "LR" if t.twin else "L":
                names, w = (np.full((len(p.P), 2), t.bone, object), np.tile((1.0, 0.0), (len(p.P), 1))) if isinstance(t.bone, str) else t.bone(p.P.astype(float))
                J = np.zeros(names.shape, np.uint32)
                for n in np.unique(names.astype(str)):
                    J[names == n] = index[other(n) if side == "R" else n]
                q = mirrored(p, k) if side == "R" else p
                for i, stuff in enumerate(q.stuffs):
                    if (on := q.mat == i).any():
                        F = q.F[on]
                        used, F = np.unique(F, return_inverse=True)
                        heaps.setdefault(look(t, stuff), []).append((q.P[used], q.N[used], None if q.UV is None else q.UV[used], F.reshape(-1, 3), J[used], w[used]))
        for kind, heap in heaps.items():
            key, off = f"{size}|{kind}", np.cumsum([0] + [len(h[0]) for h in heap])
            put(key + "|p", site(np.concatenate([h[0] for h in heap])).astype(np.float32)), put(key + "|n", site(np.concatenate([h[1] for h in heap])).astype(np.float32))
            if kind != "glass":
                put(key + "|uv", np.concatenate([np.c_[h[2][:, 0], 1 - h[2][:, 1]] for h in heap]).astype(np.float32))
            put(key + "|i", np.concatenate([h[3] + o for h, o in zip(heap, off)]).astype(np.uint32).ravel())
            put(key + "|j", np.concatenate([h[4] for h in heap]).astype(np.uint32)), put(key + "|w", np.concatenate([h[5] for h in heap]).astype(np.float32))
            meshes[key] = dict(size=size, kind=kind, triangles=int(sum(len(h[3]) for h in heap)), points=int(off[-1]))
    P = np.concatenate([p.P for p in z["near"].values()])
    lo, hi = P.min(0), P.max(0)
    extras = dict(name=name, size=dict(wide=round(2 * float(hi[0]), 2), long=round(float(hi[1] - lo[1]), 2), low=round(float(lo[2]), 3), top=round(float(hi[2]), 2)), marks=marks, **told(rig.extras))
    if name == "ray":
        extras["size"]["belly"] = round(min(float(z["near"][k].P[:, 2].min()) for k in ("body", "flank", "spine")), 3)
    (out / f"{name}.bin").write_bytes(b"".join(blob))
    (out / f"{name}.json").write_text(json.dumps(dict(name=name, bones=[dict(name=n, parent=bones[n][0], at=[float(x) for x in bones[n][1]]) for n in order], meshes=meshes, views=views, shine=G.SHINE, lamps=LAMPS, extras=extras)))
    print(name, {s: sum(m["triangles"] for m in meshes.values() if m["size"] == s) for s in ("near", "far", "light")}, len(order), "bones", f"{at / 1e6:.1f} MB", extras["size"])


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("mesh", "paint", "relight", "pack"))
    ap.add_argument("--ship", choices=tuple(SHIPS), required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--which", choices=("near", "light"), default="near", help="for computers, for phones")
    ap.add_argument("--size", type=int, default=4096)
    ap.add_argument("--samples", type=int, default=16)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh(a.ship, a.out) if a.what == "mesh" else paint(a.ship, a.out, a.which, a.size, a.samples) if a.what == "paint" else relight(a.ship, a.out, a.which, a.size) if a.what == "relight" else pack(a.ship, a.out)
