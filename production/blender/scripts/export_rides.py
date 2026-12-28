"""Hands the machines over to the game: the Lame and the Rafale for now, one after the other.

    python export_rides.py mesh  --ship lame --out DIR      # what is seen, in two sizes, unfolded (one minute)
    python export_rides.py paint --ship lame --out DIR      # its matters painted into four pictures (a few minutes)
    python export_rides.py pack  --ship lame --out DIR      # lame.json, lame.bin, lame_*.png for pack_rides.mjs
    node pack_rides.mjs DIR ../exports/lame lame            # lame.glb, lame_light.glb

Every part that moves is a node of its own, placed where it turns. What bends over a bump (GIVE, in lib/<ship>_shape.py) has one shape key: a tenth of a metre of it.
On the site: x left, y up, z ahead."""
from __future__ import annotations

import argparse
import importlib
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402  before anything that needs mathutils
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402

import game_ready as G  # noqa: E402

GIVE = 0.1                                                                                  # metres of a bump for one whole shape key
# how far the surface may stray, near and far (metres); the size of the picture; what turns so fast that sand does not stay on it; parts painted smaller than the rest
SHIPS = dict(
    lame=dict(near=0.0020, far=0.020, size=2048, whirl=("wheel",)),
    rafale=dict(near=0.0032, far=0.014, size=2048, whirl=("fans",)),
)


def site(p):
    p = np.asarray(p, float)
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1)


def told(name):
    """What the code needs to move it: where each part turns, its springs, what it leaves in the sand, where its rider sits."""
    from sand_play import Sand
    from sand_ride import GALE, MACHINES
    W, K = importlib.import_module(name + "_shape"), MACHINES[name]
    s = lambda p: [round(float(v), 4) for v in site(p)]
    feet = {f: dict(ahead=a, left=b, share=w) for f, (a, b, w) in K["feet"].items()}
    pins, follow = {}, {}
    if name == "lame":
        pins = dict(bars=W.HEAD, skate=(0, -1.12, 0.245), wheel=W.WHEEL)
        feet["front"].update(node="skate", steers=True), feet["rear"].update(node="wheel")
        extra = dict(bars=dict(axis=s((0, -0.10, 1.0)), at=s(W.HEAD), carries=["bars", "skate"]), wheel=K["wheel"], leans=True, steer=[2.2, 0.9])
    else:
        mounts = {n + d: ((1 if d == "L" else -1) * m[0], m[1], 0.245 * m[2]) for n, m in (("F", W.FRONT), ("B", W.BACK)) for d in "LR"}
        pins = dict(bars=(0, -0.62, 1.15), fans=W.HUB, **{"skate_" + k: v for k, v in mounts.items()}, **{"vane_" + n: (x, 1.79, 0) for x, n in ((-0.30, "R"), (0.0, "M"), (0.30, "L"))})
        for f in feet:
            feet[f].update(node="skate_" + f, steers=f[0] == "F")
        extra = dict(bars=dict(axis=s((0, -0.4, 1.0)), at=s((0, -0.62, 1.15)), carries=["bars"]), fan=dict(axis=s(W.AXIS), gale=GALE), vanes=dict(turn=-1.4, rod=0.14), leans=False, steer=[2.4, 1.6])
    for part, (foot, _) in W.GIVE.items():
        follow[part] = foot
    for f, (wide, deep, kind, early) in Sand.TRAILS[name].items():
        feet[f].update(trail=dict(wide=wide, deep=deep, kind=kind, early=early))
    R = dict(W.RIDER)
    rider = dict(who=R.pop("who"), seat=s(R.pop("seat")), grip=s(R.pop("grip")), peg=s(R.pop("peg")), **R)
    springs = {k: K[k] for k in ("pace", "damp", "out", "into", "high", "pitch", "roll")}
    return {k: s(v) for k, v in pins.items()}, dict(name=name, sunk=0.045, give=GIVE, feet=feet, follow=follow, springs=springs, rider=rider, **extra)


def mesh(name, out):
    S, W, t = SHIPS[name], importlib.import_module(name + "_shape"), time.time()
    full = G.outwards(G.parts(W.build(W.RIDE)))
    light = G.seen(full, 64)
    solid = {k: p.keep(~np.isin(p.mat, [i for i, s in enumerate(p.stuffs) if s == "glass"])) for k, p in G.leave_out(full, light).items()}
    count = lambda d: sum(len(p.F) for p in d.values())
    near = {k: G.lighter(p, S["near"]) for k, p in solid.items()}
    near = G.unfold(near, S["size"])
    far = {k: G.lighter(p, S["far"], 0.35, 0.6, whole=("mark",)) for k, p in near.items()}
    if hasattr(W, "sink"):
        far["body"] = W.sink(far["body"])
    near, far = ({k: G.shaded(p, solid[k], reach) for k, p in some.items()} for some, reach in ((near, 0.010), (far, 0.05)))
    print(f"{name}: {count(full)} triangles, {count(solid)} that show, near {count(near)} ({sum(len(p.P) for p in near.values())} points), far {count(far)} ({sum(len(p.P) for p in far.values())}); {time.time() - t:.0f} s", flush=True)
    keep = {}
    for size, d in (("near", near), ("far", far)):
        for k, p in d.items():
            for a in ("P", "N", "piece", "tone", "src", "F", "mat", "UV"):
                keep[f"{size}|{k}|{a}"] = getattr(p, a)
            keep[f"{size}|{k}|stuffs"] = np.array(p.stuffs)
    np.savez(out / f"{name}_mesh.npz", **keep)


def read(name, out, size):
    z = np.load(out / f"{name}_mesh.npz")
    names = dict.fromkeys(k.split("|")[1] for k in z.files if k.startswith(size + "|"))
    return {k: G.Part(k, *(z[f"{size}|{k}|{a}"] for a in ("P", "N", "piece", "tone", "src", "F", "mat")), [str(s) for s in z[f"{size}|{k}|stuffs"]], z[f"{size}|{k}|UV"]) for k in names}


def bits(a):
    return (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)


def srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, 12.92 * a, 1.055 * a ** (1 / 2.4) - 0.055)


def paint(name, out, samples):
    S, W, t = SHIPS[name], importlib.import_module(name + "_shape"), time.time()
    pics = G.paint(read(name, out, "near"), S["size"], W.BIG, S["whirl"], samples)
    Image.fromarray(np.dstack([bits(srgb(pics["color"])), bits(pics["alpha"])])).save(out / f"{name}_color.png")
    for k in ("shade", "relief"):
        Image.fromarray(bits(pics[k])).save(out / f"{name}_{k}.png")
    Image.fromarray(bits(srgb(pics["light"]))).save(out / f"{name}_light.png")
    print(f"{name}: painted in {time.time() - t:.0f} s", flush=True)


def pack(name, out):
    W = importlib.import_module(name + "_shape")
    pins, extras = told(name)
    blob, views, meshes, at = [], {}, {}, 0

    def put(key, a):
        nonlocal at
        a = np.ascontiguousarray(a)
        views[key] = dict(at=at, type=a.dtype.name, shape=list(a.shape))
        blob.append(a.tobytes()), blob.append(b"\0" * (-a.nbytes % 4))
        at += a.nbytes + (-a.nbytes % 4)
    for size in ("near", "far"):
        for k, p in read(name, out, size).items():
            marks = [i for i, s in enumerate(p.stuffs) if s == "mark"]
            for kind, on in (("solid", ~np.isin(p.mat, marks)), ("mark", np.isin(p.mat, marks))):
                if not on.any():
                    continue
                q, key = p.keep(on), f"{k}|{size}|{kind}"
                if kind == "mark":                                                         # paint stays on top of the steel, which strays by as much once lightened
                    q.P = q.P + q.N * SHIPS[name][size] * 0.7
                put(key + "|p", (site(q.P) - np.array(pins.get(k, (0, 0, 0)))).astype(np.float32))
                put(key + "|n", site(q.N).astype(np.float32))
                put(key + "|uv", np.c_[q.UV[:, 0], 1 - q.UV[:, 1]].astype(np.float32))
                put(key + "|i", q.F.astype(np.uint32).ravel())
                if k in W.GIVE:
                    share = np.clip(W.GIVE[k][1](*q.P.T.astype(float)), 0, None) * GIVE
                    put(key + "|m", np.stack([0 * share, share, 0 * share], 1).astype(np.float32))
                meshes[key] = dict(part=k, size=size, kind=kind, triangles=len(q.F), points=len(q.P))
    (out / f"{name}.bin").write_bytes(b"".join(blob))
    (out / f"{name}.json").write_text(json.dumps(dict(name=name, pins=pins, meshes=meshes, views=views, shine=G.SHINE, extras=extras)))
    print(name, {s: sum(m["triangles"] for m in meshes.values() if m["size"] == s) for s in ("near", "far")}, f"{at / 1e6:.1f} MB")


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("mesh", "paint", "pack"))
    ap.add_argument("--ship", choices=tuple(SHIPS), required=True)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--samples", type=int, default=24)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)                                        # no cube in the way
    mesh(a.ship, a.out) if a.what == "mesh" else paint(a.ship, a.out, a.samples) if a.what == "paint" else pack(a.ship, a.out)
