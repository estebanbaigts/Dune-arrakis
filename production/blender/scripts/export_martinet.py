"""Hands the martinet over to the game: one skeleton (lib/swift_rig.py), what is seen of it in two sizes, its matters painted into pictures, its poses.

    python export_martinet.py mesh  --out DIR                 # the bones, what is seen, unfolded (one minute)
    python export_martinet.py paint --out DIR                 # its matters painted; again with --which light --size 2048 for phones
    python export_martinet.py pack  --out DIR                 # martinet.json, martinet.bin for pack_martinet.mjs
    node pack_martinet.mjs DIR ../exports/martinet            # martinet.glb, martinet_light.glb

The left side is painted; the right one is its mirror and shares its pictures. On the site: x left, y up, z ahead."""
from __future__ import annotations

import argparse
import json
import math
import pickle
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402  before anything that needs mathutils
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from scipy.spatial.transform import Rotation  # noqa: E402

import game_ready as G  # noqa: E402
import swift_rig as R  # noqa: E402
import swift_shape as W  # noqa: E402
from export_rides import bits, site, srgb  # noqa: E402
from swift_mesh import Stock  # noqa: E402
from swift_motion import beat, blend, ease  # noqa: E402

NEAR, FAR, LIGHT = 0.0032, 0.030, 0.025                                                                 # how far the surface may stray, metres
PERIOD = 1.25                                                                             # seconds for one stroke of the wings
MIDDLE = ("body", "cabin", "back", "belly", "mark_L", "mark_R")                            # what has no mirror
WINGS = ("arm", "fore", "hand")
SHARE = dict(cabin=0.4, fan=0.6)                                                          # painted smaller than the rest


# -------------------------------------------------------------------- mesh ---
def drawing(rig):
    """The full machine at rest, its left side and its middle."""
    st, middle, half = Stock(), Stock(), Stock()
    W.body(middle), W.cabin(middle)
    for f in (W.head, W.torso, W.turbine, W.gun):
        f(half)
    st.take(middle)
    st.take(half, rename=lambda p: "flank" if p == "body" else p)
    for d in rig.drawn.values():
        st.take(d.stock, rename=lambda p: "shoulder" if p == "body" else p)
    st.take(W.marks(1), rename=lambda p: "mark_L")
    st.take(W.marks(-1), mirror=True, rename=lambda p: "mark_R")
    return st


def without(p, stuff, other=False):
    on = np.isin(p.mat, [i for i, s in enumerate(p.stuffs) if s == stuff])
    return p.keep(on if other else ~on)


def mirrored(p, name):
    return G.Part(name, p.P * (-1, 1, 1), p.N * (-1, 1, 1), p.piece, p.tone, p.src, p.F[:, ::-1].copy(), p.mat, p.stuffs, p.UV)      # its own faces: outwards() turns them over in place


def mesh(out):
    t = time.time()
    rig = R.Rig()
    print(f"{len(rig.bones)} bones on the left; the drawing and the skeleton differ by {rig.stray['mean'] * 1000:.1f} mm on average, {rig.worst}; {time.time() - t:.0f} s", flush=True)
    full = G.parts(drawing(rig))
    glass = without(full["flank"], "glass", True)
    full = {k: without(p, "glass") for k, p in full.items()}
    # each thing that moves is looked at by itself: what a folded leg hides will show
    hull = {k: full[k] for k in ("body", "cabin", "back", "belly", "flank", "shoulder")}
    twins = {k + "'": mirrored(full[k], k) for k in ("flank", "shoulder")}
    kept = {}
    for group in (hull | twins, *({k: full[k]} for k in (*WINGS, "leg", "tail", "fan"))):
        G.outwards(group)
        kept |= {k: p for k, p in G.leave_out(group, G.seen(group, 48)).items() if not k.endswith("'")}
    kept |= {k: full[k] for k in ("mark_L", "mark_R")}
    count = lambda d: sum(len(p.F) * (1 if k in MIDDLE else 2) for k, p in d.items())
    near = {k: G.lighter(p, NEAR * (2.5 if k in ("cabin", "fan") else 1)) for k, p in kept.items()}
    print({k: (len(full[k].F), len(kept[k].F), len(near[k].F)) for k in kept}, flush=True)
    near = G.unfold(near, 4096, share=SHARE)
    far = {k: G.lighter(p, FAR, 0.35, 0.6) for k, p in near.items()}
    for some, reach in ((near, 0.012), (far, 0.06)):
        for k in some:
            some[k] = G.shaded(some[k], kept[k], reach)
    light = phones(near)
    print(f"both sides: {count(full)} triangles, {count(kept)} that show, near {count(near)}, far {count(far)}, for phones {count(light)}; {time.time() - t:.0f} s", flush=True)
    (out / "martinet_mesh.pickle").write_bytes(pickle.dumps(dict(near=near, far=far, light=light, glass=G.lighter(glass, 0.004))))
    for d in rig.drawn.values():
        d.stock = None
    rig.poses = rig.kinds = None
    (out / "martinet_rig.pickle").write_bytes(pickle.dumps(rig))


def phones(near):
    """For phones: neither bolts nor small things, and pictures of its own, for they need fewer cuts."""
    keep = {k: G.sound(G.lighter(G.sewn(p) if k[:4] == "mark" else G.not_small(G.sewn(p), 0.08), LIGHT * (0.5 if k[:4] == "mark" else 2.2 if k in ("back", "belly") else 0.7 if k in ("arm", "fore", "flank") else 1.2), 0.18, glow=0.12)) for k, p in near.items()}
    return {k: G.shaded(p, near[k], 0.05) for k, p in G.unfold(keep, 2048, share=SHARE).items()}


# ------------------------------------------------------------------- paint ---
def paint(out, which, size, samples):
    t = time.time()
    near = pickle.loads((out / "martinet_mesh.pickle").read_bytes())[which]
    pics = G.paint(near, size, 1.0, ("fan", "leg"), samples)
    Image.fromarray(np.dstack([bits(srgb(pics["color"])), bits(pics["alpha"])])).save(out / f"{which}_color.png")
    for k in ("shade", "relief"):
        Image.fromarray(bits(pics[k])).save(out / f"{which}_{k}.png")
    Image.fromarray(bits(srgb(pics["light"]))).save(out / f"{which}_light.png")
    print(f"painted in {time.time() - t:.0f} s", flush=True)


# ------------------------------------------------------------------- moves ---
def still(p):
    return [0.0, 1.0], [p, p]


def wakes(t):
    """It wakes on its feet: a shiver, then the wings unlock."""
    fire = ease(t, 0.55, 1.9)
    p = blend(W.PERCH, beat(0.0, 0.8), 0.45 * ease(t, 1.5, 3.4))
    q = 0.35 * fire * (math.sin(t * 61) + 0.8 * math.sin(t * 43)) * (1 - 0.6 * ease(t, 2.4, 3.4))
    return dict(p, arm=(p["arm"][0] + 0.4 * q, p["arm"][1] + q), hand=(p["hand"][0], p["hand"][1] + 1.6 * q))


def clips():
    """name -> (which bones, seconds, poses). The wings (and the tail) and the legs are apart: any of the ones goes with any of the others."""
    T = np.linspace(0, 3.4, 69)
    P = np.linspace(0, 1, 31)
    legs = lambda n: still(dict(W.FLIGHT, legs=n))
    return dict(perched=("wings", *still(W.PERCH)), wake=("wings", T, [wakes(t) for t in T]), beat=("wings", P * PERIOD, [beat(p) for p in P]),
                glide=("wings", *still(W.GLIDE)), dive=("wings", *still(W.STOOP)), brake=("wings", *still(W.STRIKE)),
                legs_tucked=("legs", *legs("tucked")), legs_reach=("legs", *legs("reach")), legs_stand=("legs", *legs("stand")))


def pose_of(rig, p):
    p = dict(p, legs=tuple(R.leg_pose(p)))
    return rig.at(p, {k: R.Drawn(f, p) for k, f in dict(wing=W.wing, leg=W.leg, tail=W.tail).items()})


LEG = ("thigh", "shin", "foot", "knee", "ankle", "toe", "claw")
TURN = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)                                 # Blender -> site
FLIP = np.diag([-1.0, 1, 1])


def named(bone, side):
    return bone if bone == "body" else f"{bone}_{side}"


# -------------------------------------------------------------------- pack ---
def pack(out):
    z, rig = pickle.loads((out / "martinet_mesh.pickle").read_bytes()), pickle.loads((out / "martinet_rig.pickle").read_bytes())
    rig.pivot["fan"], rig.parents["fan"] = W.FAN, "body"
    left = [b for b in rig.bones if b != "body"] + ["fan"]
    bones = ["body"] + [named(b, s) for s in "LR" for b in left]
    index = {b: i for i, b in enumerate(bones)}
    pivot = {named(b, s): site(rig.pivot[b] * ((1 if s == "L" else -1), 1, 1)) for s in "LR" for b in ["body", *left]}
    parent = {named(b, s): (named(rig.parents[b], s) if rig.parents[b] else None) for s in "LR" for b in ["body", *left]}
    blob, views, meshes, at = [], {}, {}, 0

    def put(key, a):
        nonlocal at
        a = np.ascontiguousarray(a)
        views[key] = dict(at=at, type=a.dtype.name, shape=list(a.shape))
        blob.append(a.tobytes()), blob.append(b"\0" * (-a.nbytes % 4))
        at += a.nbytes + (-a.nbytes % 4)

    def look(name, stuff):
        if stuff in ("mark", "glass"):
            return stuff
        if stuff == "gaze":
            return "eye"
        if stuff in ("ember", "coal"):
            return "jets" if name in ("flank", "fan") else "embers"
        if stuff == "lamp":
            return "embers"
        return "inside" if name == "cabin" else "throat" if name == "fan" or stuff == "liner" else "solid"
    for size in ("near", "far", "light"):
        heaps = {}
        todo = [(k, p, s) for k, p in z[size].items() for s in (("",) if k in MIDDLE else ("L", "R"))] + [("glass", z["glass"], s) for s in "LR"]
        for k, p, s in todo:
            p = mirrored(p, k) if s == "R" else p
            src = {"shoulder": "body"}.get(k, k)
            names, w = rig.bound[src] if k in (*WINGS, "leg", "tail", "shoulder") else (None, None)
            for i, stuff in enumerate(p.stuffs):
                on = p.mat == i
                if not on.any():
                    continue
                q = p.keep(on)
                if names is None:
                    J = np.full((len(q.P), 2), index["fan_" + s] if k == "fan" else 0)
                    B = np.tile((1.0, 0.0), (len(q.P), 1))
                else:
                    used, inv = np.unique(names[q.src], return_inverse=True)
                    J, B = np.array([index[named(n, s)] for n in used])[inv].reshape(-1, 2), w[q.src]
                D = rig.lift[k][q.src] * ((-1 if s == "R" else 1), 1, 1) if k in WINGS else None
                node = f"wing_{s}" if k in WINGS else "hull"
                heaps.setdefault((node, look(k, stuff)), []).append((q, J, B, D))
        for (node, kind), heap in heaps.items():
            key = f"{node}|{size}|{kind}"
            off = np.cumsum([0] + [len(q.P) for q, *_ in heap])
            cat = lambda f: np.concatenate([f(*h) for h in heap])
            put(key + "|p", site(cat(lambda q, *_: q.P)).astype(np.float32))
            put(key + "|n", site(cat(lambda q, *_: q.N)).astype(np.float32))
            if kind != "glass":
                put(key + "|uv", cat(lambda q, *_: np.c_[q.UV[:, 0], 1 - q.UV[:, 1]]).astype(np.float32))
            put(key + "|i", np.concatenate([q.F + o for (q, *_), o in zip(heap, off)]).astype(np.uint32).ravel())
            put(key + "|j", cat(lambda q, J, *_: J).astype(np.uint32))
            put(key + "|w", cat(lambda q, J, B, D: B).astype(np.float32))
            if node != "hull":
                put(key + "|m", site(cat(lambda q, J, B, D: D)).astype(np.float32) * 0.1)
            meshes[key] = dict(node=node, size=size, kind=kind, triangles=int(sum(len(q.F) for q, *_ in heap)), points=int(off[-1]))

    # ---- the poses: where each bone is in its parent
    moves, C = {}, np.eye(4)
    C[:3, :3] = TURN
    for name, (which, times, poses) in clips().items():
        mine = [b for b in left if b != "fan" and b.startswith(LEG) == (which == "legs")]
        seen_, world = {}, []
        for p in poses:
            key = repr(sorted(p.items()))
            if key not in seen_:
                seen_[key] = pose_of(rig, p)
            world.append(seen_[key])
        tracks = {}
        for s in "LR":
            X = np.diag([-1.0 if s == "R" else 1.0, 1, 1, 1])
            abs_ = {}
            for b in ["body", *mine]:
                M = np.stack([C @ X @ T[b] @ X @ C.T for T in world])
                Pv = np.eye(4)
                Pv[:3, 3] = pivot[named(b, s)]
                abs_[b] = M @ Pv
            for b in mine:
                L = np.linalg.inv(abs_[rig.parents[b]]) @ abs_[b]
                q = Rotation.from_matrix(L[:, :3, :3]).as_quat()
                for i in range(1, len(q)):
                    if q[i] @ q[i - 1] < 0:
                        q[i] *= -1
                n = named(b, s)
                put(f"{name}|{n}|q", q.astype(np.float32)), put(f"{name}|{n}|t", L[:, :3, 3].astype(np.float32))
                tracks[n] = 1
        put(f"{name}|times", np.asarray(times, np.float32))
        if which == "wings":
            put(f"{name}|load", np.array([(p["rise"] - rig.rest["rise"]) / 0.1 for p in poses], np.float32))
        moves[name] = dict(bones=list(tracks), load=which == "wings")

    # ---- what the code needs to know, measured on the machine itself
    def spread(p):
        X = np.concatenate([d[0] for f in (W.wing, W.leg, W.tail) for d in R.Drawn(f, p).parts.values()])
        return X.min(0), X.max(0)
    foot = lambda n: R.Drawn(W.leg, dict(W.FLIGHT, legs=n)).parts["leg"][0]
    stand, belly = foot("stand"), min(float(p.P[:, 2].min()) for k, p in z["near"].items() if k in ("body", "belly", "flank"))
    ground = float(np.percentile(stand[:, 2], 0.5))
    A, B, Ck, *_ = R.toe_points(dict(W.FLIGHT, legs="stand"))
    A0, B0, C0, *_ = R.toe_points(rig.rest)
    near = z["near"]
    nose, end = min(float(p.P[:, 1].min()) for p in near.values()), spread(W.FLIGHT)[1][1]
    s_ = lambda p: [round(float(v), 3) for v in site(p)]
    jet = np.array([W.NX(9.4), W.Y(9.4), W.NZ(9.4)])
    flow = np.array([W.NX(9.4) - W.NX(8.6), 0.8, W.NZ(9.4) - W.NZ(8.6)])
    marks = {f"muzzle_{n}": s_(W.MUZZLE * (x, 1, 1)) for n, x in (("L", 1), ("R", -1))} | {f"jet_{n}": s_(jet * (x, 1, 1)) for n, x in (("L", 1), ("R", -1))}
    marks |= {f"sole_{n}": s_((Ck[0] * x, Ck[1], ground)) for n, x in (("L", 1), ("R", -1))} | dict(seat=s_((0, W.Y(2.30), -0.30)), eye=s_((0, W.Y(2.10), 0.45)), centre=[0, 0, 0])
    extras = dict(
        name="martinet", marks=marks, jet=dict(way=s_(flow / np.linalg.norm(flow)), radius=0.24), fan=dict(at=s_(W.FAN), axis=[0, 0, 1]), beat=dict(seconds=PERIOD, per_second=round(1 / PERIOD, 3)),
        size=dict(open=round(2 * float(spread(W.FLIGHT)[1][0]), 2), perched=round(2 * float(spread(W.PERCH)[1][0]), 2), dive=round(2 * float(spread(W.STOOP)[1][0]), 2), long=round(float(end - nose), 2),
                  stands=round(-ground, 3), belly=round(belly - ground, 3), top=round(float(W.TOP(5.0)) - ground, 3)),
        leg=dict(hip=s_(A), thigh=W.THIGH, shin=W.SHIN, ankle=s_(Ck), sole=round(float(Ck[2]) - ground, 3), rest=dict(thigh=s_((B0 - A0) / W.THIGH), shin=s_((C0 - B0) / np.linalg.norm(C0 - B0)))),
        clips=dict(wings=[k for k, m in moves.items() if m["load"]], legs=[k for k, m in moves.items() if not m["load"]]), load=0.1)
    (out / "martinet.bin").write_bytes(b"".join(blob))
    (out / "martinet.json").write_text(json.dumps(dict(name="martinet", bones=[dict(name=b, parent=parent[b], at=pivot[b].tolist()) for b in bones], meshes=meshes, views=views, moves=moves, shine=G.SHINE, extras=extras)))
    print({s: sum(m["triangles"] for m in meshes.values() if m["size"] == s) for s in ("near", "far", "light")}, len(bones), "bones", f"{at / 1e6:.1f} MB", json.dumps(extras["size"]))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("what", choices=("mesh", "paint", "pack"))
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--which", choices=("near", "light"), default="near", help="for computers, for phones")
    ap.add_argument("--size", type=int, default=4096)
    ap.add_argument("--samples", type=int, default=16)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mesh(a.out) if a.what == "mesh" else paint(a.out, a.which, a.size, a.samples) if a.what == "paint" else pack(a.out)
