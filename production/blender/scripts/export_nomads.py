"""Hands the nomads over to the website, as export_fremen does for the old figures.

    python production/blender/scripts/export_nomads.py parts --who spires        the light meshes, in three sizes, unwrapped, with what each point follows
    python production/blender/scripts/export_nomads.py bake  --who spires        their colours, reliefs and shines, taken from the full outfit
    python production/blender/scripts/export_nomads.py pack  --who spires        fremen_<name>.json, .bin and pictures, for pack_nomads.mjs

Each step keeps its work in cache/nomads/light. The files carry the names the game knows: spires = sentinel, voiles = bearer, muets = elder.

Near: the true pieces, each with fewer triangles. Farther: one skin around them. Body_: what one wears and one's hands; Gear_: what one holds or hangs
at the belt; Cloak_, Front_, Back_: the cloth that takes the colour of the player (Cloak_ is not seen through one's own eyes)."""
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
from scipy import ndimage as ndi  # noqa: E402
from scipy.sparse import coo_matrix  # noqa: E402
from scipy.sparse.csgraph import connected_components  # noqa: E402

import nomad_mount as NM  # noqa: E402

import build_fremen as B  # noqa: E402
import export_fremen as E  # noqa: E402
import fremen_light as L  # noqa: E402
import nomad_rig as R  # noqa: E402
import nomad_shader as S  # noqa: E402
import volume as V  # noqa: E402

KEEP = HERE.parent / "cache/nomads/light"
E.KEEP = KEEP
FPS = 25
GAME = dict(spires="sentinel", voiles="bearer", muets="elder")
# the cloth that takes the colour of the player
DYED = dict(spires=dict(cloak=("Robe",), front=("Belt",), back=("Hood",)),
            voiles=dict(cloak=("Sail",), front=("Sash",), back=("Scarf", "Border")),
            muets=dict(cloak=("Robe",), front=("Band",), back=("Mane",)))
GEAR = ("Staff", "Ear", "Tip", "Pouch")
ATLAS = dict(body=("body",), gear=("gear",), dyed=("cloak", "front", "back"))
# triangles of each atlas, and side of its pictures
SIZES = dict(near=dict(body=(40000, 2048), gear=(5000, 1024), dyed=(11000, 1024)),
             mid=dict(body=(7000, 1024), gear=(1100, 512), dyed=(2600, 512)),
             far=dict(body=(1700, 512), gear=(300, 128), dyed=(600, 256)))
MUCH = dict(Helm=1.8, Ammonite=1.3, Glove=2.2, Hand=3.0, Finger=2.0, Gauntlet=2.0, Face=1.6, Mirror=1.6, Plank=1.3, Under=0.35, Boot=0.7, Coat=1.3, Fringe=1.3, Scarf=3.0, Knee=1.8, Greave=1.5, Trunk=1.5)
HARD = {"steel", "metal", "bronze", "horn", "sole", "wood"}
WOVEN = {"ivory", "saffron", "tar", "ember", "thread"}
ACTS = ("idle", "walk", "run", "sandwalk", "hang", "ride", "fall", "pilot", "gather")
say = lambda *k: print(*k, flush=True)


def part_of(who, n, q, bind):
    base = q[0].split("_")[0]
    if base in GEAR:
        return "gear"
    return next((k for k, names in DYED[who].items() if base in names), "body")


def units(who):
    """The pieces gathered by name and matter: {part: [(base, [indices])]}."""
    n = NM.mounted(who)
    out = {}
    for i, q in enumerate(n.pieces):
        base = q[0].split("_")[0]
        out.setdefault(part_of(who, n, q, n.bind[i]), {}).setdefault(base, []).append(i)
    return n, out


def joined(n, ids):
    """One mesh of several pieces: points, triangles, what each point follows."""
    k = np.cumsum([0] + [len(n.pieces[i][2]) for i in ids])
    p = np.concatenate([n.pieces[i][2] for i in ids]).astype(float)
    t = np.concatenate([V.triangles(n.pieces[i][3]) + o for i, o in zip(ids, k)])
    bind = [np.concatenate([n.bind[i][j] for i in ids]) for j in (0, 1)]
    return p, t, bind


def fewer(p, t, count):
    """Fewer triangles, no point left alone."""
    used, back = np.unique(t, return_inverse=True)
    p, t = p[used], back.reshape(-1, 3)
    if len(t) <= count:
        return p, t
    q, f = L.lighter(p, t, count)
    used, back = np.unique(f, return_inverse=True)
    return q[used], back.reshape(-1, 3)


RIBBONS = dict(near=(1, 6, 1.45), mid=(2, 3, 2.1), far=(5, 3, 3.3))                # one strip in so many, its rows, how much wider
ROOM = 0.45                                                                       # of a picture, at its top, kept for the strips


def ribbons(n, ids, level):
    """The tongues of felt, each a flat strip of its own shape: collapsed all together they tear to rags. A strip of the outfit is (steps + 1) rings of
    eight points (nomad_body.strips): its two edges are kept, at a few of its rings."""
    every, rows, wide = RIBBONS[level]
    P, T, I, W, strips, felt = [], [], [], [], [], []
    at = 0
    for i in ids:
        p, f = n.pieces[i][2], n.pieces[i][3]
        _, label = connected_components(coo_matrix((np.ones(f.size), (f.ravel(), np.roll(f, 1, 1).ravel())), (len(p), len(p))), directed=False)
        for c in range(0, label.max() + 1, every):
            k = np.flatnonzero(label == c)
            g = k.reshape(-1, 8)
            g = g[np.round(np.linspace(0, len(g) - 1, rows)).astype(int)][:, [0, 4]]
            marks = n.pieces[i][5]
            felt.append(shades(p[g[:, 0], 2], marks["share"][g[:, 0]], marks["tone"][g[:, 0]]))
            q = p[g].astype(float)
            mid = q.mean(1, keepdims=True)
            q = mid + (q - mid) * wide
            P.append(q.reshape(-1, 3)), I.append(n.bind[i][0][g.ravel()]), W.append(n.bind[i][1][g.ravel()])
            a = at + 2 * np.arange(rows - 1)[:, None]
            T.append(np.concatenate([a + (0, 1, 3), a + (0, 3, 2)]))
            at += 2 * rows
            strips.append((rows, len(T[-1]), felt[-1]))
    return np.concatenate(P), np.concatenate(T), (np.concatenate(I), np.concatenate(W)), strips


def shades(high, share, tone):
    """The colour of a tongue along its length, as nomad_shader.felt gives it: dark above, the colour of the sand below, worn at the ends."""
    ramp = lambda x, a, b: np.clip((x - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((x - a) / (b - a), 0, 1))
    mix = lambda a, b, k: a + (np.asarray(b) - a) * np.atleast_1d(k)[:, None]
    h = high + (tone - 0.5) * 0.34
    c = mix(np.tile((0.400, 0.262, 0.150), (len(h), 1)), (0.150, 0.088, 0.055), ramp(h, 0.18, 0.72))
    c = mix(c, (0.026, 0.020, 0.018), ramp(h, 0.62, 1.30))
    c = mix(c, (0.300, 0.190, 0.115), ramp(share, 0.55, 1.0) * 0.45)
    return mix(c, (0.012, 0.009, 0.008), np.clip(tone, 0, 1) * 0.40)


def laid(T, strips, side):
    """Each strip its own narrow column of the upper part of the picture."""
    count = len(strips)
    lines = max(int(round(np.sqrt(count * ROOM / 8))), 1)
    cols = int(np.ceil(count / lines))
    uv = np.zeros((len(T), 3, 2), np.float32)
    at_t, at_p = 0, 0
    cells = []
    for c, (rows, tris, colours) in enumerate(strips):
        line, col = divmod(c, cols)
        x = (col + np.array([0.18, 0.82])) / cols
        y = 1 - ROOM + 0.01 + (line + np.linspace(0.04, 0.96, rows)) / lines * (ROOM - 0.02)
        g = np.stack(np.meshgrid(x, y), -1).reshape(-1, 2)
        uv[at_t:at_t + tris] = g[T[at_t:at_t + tris] - at_p]
        cells.append((col / cols, (col + 1) / cols, y, colours))
        at_t, at_p = at_t + tris, at_p + 2 * rows
    return uv, cells


def painted(a, cells):
    """The strips are too fine to be baked: their pictures are painted, each in its own cell (y: up, as in uv; row 0 of a picture is its top)."""
    side = len(a["colour"])
    g = np.random.default_rng(3)
    for x0, x1, y, colours in cells:
        i, j = int(round(x0 * side)), max(int(round(x1 * side)), int(round(x0 * side)) + 1)
        pad = 0.01 * (y[-1] - y[0])
        top, low = int((1 - (y[-1] + pad)) * side), int(np.ceil((1 - (y[0] - pad)) * side))
        v = 1 - (np.arange(top, low) + 0.5) / side
        c = np.stack([np.interp(v, y, colours[:, k]) for k in range(3)], 1)[:, None]
        across = np.clip(((np.arange(i, j) + 0.5) / side - (x0 + x1) / 2) / (0.32 * (x1 - x0)), -1, 1)    # -1 and 1: the edges of the strip
        hair = g.uniform(0.85, 1.12, j - i)                                       # fibres along it
        a["colour"][top:low, i:j] = c * (hair * (1.0 - 0.65 * across ** 2))[None, :, None] * 0.52    # round: dark at its edges
        tilt = 0.75 * across
        a["relief"][top:low, i:j] = (np.stack([tilt, 0 * tilt, np.sqrt(1 - tilt ** 2)], 1) * 0.5 + 0.5)[None]
        a["shine"][top:low, i:j] = (1.0, 0.95, 0.0)
        a["shade"][top:low, i:j] = 0.9


def tongued(n, ids):
    return all(n.pieces[i][1] == "tongues" for i in ids)


SMALL = dict(mid=0.035, far=0.09)                                                  # metres: a bead, a stitch, a knot no one sees from there


def seen(p, t, level):
    """Without the small loose bits."""
    _, label = connected_components(coo_matrix((np.ones(t.size), (t.ravel(), np.roll(t, 1, 1).ravel())), (len(p), len(p))), directed=False)
    big = np.zeros(label.max() + 1, bool)
    for c in np.unique(label[t]):
        q = p[label == c]
        big[c] = np.linalg.norm(q.max(0) - q.min(0)) >= SMALL[level]
    return t[big[label[t[:, 0]]]]


def area(p, t):
    return float(np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1).sum() / 2)


def parts(who):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    n, byp = units(who)
    nb = len(n.names)
    t0 = time.time()
    out = {}
    for level, size in SIZES.items():
        out[level] = {}
        out.setdefault("cells", {})
        for atlas, names in ATLAS.items():
            budget = size[atlas][0] + (12000 if (who, level, atlas) == ("spires", "near", "body") else 0)    # its lames tear before the others' cloth
            got = []                                                              # (part, unit, p, t, bind)
            every = [(part, base, joined(n, ids)) for part in names for base, ids in byp.get(part, {}).items() if not tongued(n, ids)]
            flat = [(part, base, ribbons(n, ids, level)) for part in names for base, ids in byp.get(part, {}).items() if tongued(n, ids)]
            if level == "near" or who == "voiles":                                  # its sail and its loose cloth do not stand one skin around them
                w = np.array([min(area(*m[:2]), 3.0) ** 0.55 * len(m[1]) ** 0.30 * MUCH.get(base, 1.0) for _, base, m in every])
                for (part, base, (p, t, bind)), share in zip(every, w / w.sum()):
                    if level != "near":
                        t = seen(p, t, level)
                        if not len(t):
                            continue
                    q, f = fewer(p, t, max(int(budget * share), dict(near=60, mid=40, far=16)[level]))
                    got.append((part, base, q, f, E.follow(q, p, bind, nb)))
            else:                                                                  # one skin around each part
                for part in names:
                    mine = [m for pp, _, m in every if pp == part]
                    if not mine:
                        continue
                    src = np.concatenate([m[0] for m in mine])
                    bind = [np.concatenate([m[2][j] for m in mine]) for j in (0, 1)]
                    count = max(int(budget * sum(len(m[1]) for m in mine) / sum(len(m[1]) for _, _, m in every)), 150)
                    h = dict(mid=0.006, far=0.011)[level] * (0.6 if atlas == "gear" else 1.0)
                    at = 0
                    T = []
                    for m in mine:
                        T.append(m[1] + at)
                        at += len(m[0])
                    p, f = L.envelope([(src, np.concatenate(T))], h, 1.05 * h)
                    q, f = fewer(p, V.triangles(f), count)
                    got.append((part, part, q, f, E.follow(q, src, bind, nb)))
            # all of an atlas is unwrapped together; the strips have the top of the picture to themselves
            if not got:
                got = [(flat[0][0], "none", np.zeros((3, 3)) + np.eye(3) * 1e-4, np.array([[0, 1, 2]]), (np.zeros((3, 4), np.int16), np.tile([1.0, 0, 0, 0], (3, 1))))]
            k = np.cumsum([0] + [len(g[2]) for g in got])
            P = np.concatenate([g[2] for g in got])
            T = np.concatenate([g[3] + o for g, o in zip(got, k)])
            dear = np.concatenate([np.full(len(g[3]), dict(Hand=1.8, Glove=1.4, Face=1.6).get(g[1], 1.0)) for g in got])
            uv = E.unwrap(P, T, dear, 0.0022 if size[atlas][1] > 600 else 0.006)
            if flat:
                uv = uv * np.array([1.0, 1 - ROOM - 0.005], np.float32)
                k = np.cumsum([0] + [len(m[0]) for _, _, m in flat])
                all_t = np.concatenate([m[1] + o for (_, _, m), o in zip(flat, k)])
                strips = [s_ for _, _, m in flat for s_ in m[3]]
                theirs, out["cells"][f"{atlas}_{level}"] = laid(all_t, strips, size[atlas][1])
            at = 0
            for part, base, q, f, bind in got:
                out[level].setdefault(part, []).append(dict(unit=base, p=q, t=f, uv=uv[at:at + len(f)], idx=bind[0], w=bind[1]))
                at += len(f)
            at = 0
            for part, base, (q, f, bind, _) in flat:
                out[level].setdefault(part, []).append(dict(unit=base, p=q, t=f, uv=theirs[at:at + len(f)], idx=bind[0], w=bind[1]))
                at += len(f)
            say(level, atlas, len(T) + sum(len(m[1]) for _, _, m in flat), "triangles", round(time.time() - t0), "s")
    KEEP.mkdir(parents=True, exist_ok=True)
    (KEEP / f"{who}_parts.pickle").write_bytes(pickle.dumps(out, 5))


# ------------------------------------------------------------------- bake ---
def bake(who, levels=("near", "mid", "far"), what=None):
    n, byp = units(who)
    z = pickle.loads((KEEP / f"{who}_parts.pickle").read_bytes())
    samples = dict(colour=4, shine=2, relief=4, shade=14)
    for kinds, turn in ((("relief", "shade"), None), (("colour",), "colour"), (("shine",), "shine")):
        if what and not set(kinds) & set(what):
            continue
        for level in levels:
            for atlas, names in ATLAS.items():
                bpy.ops.wm.read_factory_settings(use_empty=True)
                sc = bpy.context.scene
                sc.render.engine = "CYCLES"
                sc.cycles.device = "CPU"
                w = bpy.data.worlds.new("w")
                sc.world = w
                w.light_settings.distance = 0.16
                M_ = S.materials()
                apart = {}                                                        # true pieces: each on its own, or the lames paint one another
                if level == "near" or who == "voiles":
                    for part in names:
                        for u in z[level].get(part, []):
                            apart[(part, u["unit"])] = np.array([5.0 * len(apart), 0, 0])
                high = []
                for part in names:
                    for base, ids in byp.get(part, {}).items():
                        off = apart.get((part, base), np.zeros(3))
                        for i in ids:
                            name, mat, p, f, rest, marks = n.pieces[i]
                            mk = {k: v for k, v in marks.items() if k != "sheet"}
                            if mat in WOVEN:
                                mk["way"] = np.abs(B.normals(p, f))
                            ob = B.mesh(f"{name}_{i}", p + off, f, M_[mat], corner=45 if mat in HARD else None, rest=rest, **mk)
                            sc.collection.objects.link(ob)
                            high.append(ob)
                if turn:                                                          # they are made as they are first asked for
                    for m in list(M_.values()):
                        E.shown(m, turn)
                high = E.one(high)
                us = [(part, u) for part in names for u in z[level].get(part, [])]
                k = np.cumsum([0] + [len(u["p"]) for _, u in us])
                P = np.concatenate([u["p"] + apart.get((part, u["unit"]), 0) for part, u in us])
                T = np.concatenate([u["t"] + o for (_, u), o in zip(us, k)])
                low = E._canvas(E._mesh("Low", P, T, np.concatenate([u["uv"] for _, u in us])))
                side = SIZES[level][atlas][1]
                E._paint(low, high, (side, side), kinds, f"{who}_{atlas}_{level}", level, dict(near=0.011, mid=0.018, far=0.035)[level], samples)


# ------------------------------------------------------------------- pack ---
def pack(who, out):
    from PIL import Image
    from scipy.spatial.transform import Rotation
    n = NM.mounted(who)
    z = pickle.loads((KEEP / f"{who}_parts.pickle").read_bytes())
    S_ = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)                       # to the axes of the site: x to its left, y up, z ahead
    names = list(n.names)
    heads = np.array([n.bones[q][1] for q in names])
    held = names.index("held")
    e = NM.CARRY[who] or "R"
    heads[held] = n.sock
    par = [n.bones[q][0] for q in names]
    par[held] = None
    pi = [names.index(q) if q else -1 for q in par]
    blob, views = bytearray(), {}

    def put(key, a):
        while len(blob) % 4:
            blob.append(0)
        views[key] = dict(at=len(blob), type=a.dtype.name, shape=list(a.shape))
        blob.extend(a.tobytes())
    clips = {}
    for act in ACTS:
        moves = NM.Moves(n, act)
        keys = int(round(moves.long * FPS))
        rot, pos, size = np.empty((keys, len(names), 4)), np.empty((keys, len(names), 3)), np.ones((keys, len(names), 1))
        if moves.stowed:
            size[:, held] = 0
        for f in range(keys):
            t = f / FPS
            mv = moves.at(t)
            Rw = np.stack([mv[q][0] for q in names])
            tw = np.stack([mv[q][1] for q in names])
            U = moves.holds(t) if moves.carry and act != "gather" else np.eye(3)
            at = mv[f"socket.{e}"][0] @ n.sock + mv[f"socket.{e}"][1]
            if act == "gather":
                at = np.array([at[0], at[1], n.sock[2]])
            Rw[held], tw[held] = U, at - U @ n.sock
            world = np.einsum("bij,bj->bi", Rw, heads) + tw
            for b, q in enumerate(pi):
                r, p = Rw[b], world[b]
                if q >= 0:
                    r, p = Rw[q].T @ r, Rw[q].T @ (p - world[q])
                rot[f, b] = Rotation.from_matrix(S_ @ r @ S_.T).as_quat()
                pos[f, b] = p @ S_.T
        for f in range(1, keys):
            flip = np.einsum("bi,bi->b", rot[f], rot[f - 1]) < 0
            rot[f, flip] *= -1
        close = lambda a: np.concatenate([a, a[:1]])                               # the last key is the first one again
        q = close(rot)
        q[-1, np.einsum("bi,bi->b", q[-1], q[-2]) < 0] *= -1
        put(f"{act}_turn", q.astype(np.float32))
        put(f"{act}_place", close(pos).astype(np.float32))
        put(f"{act}_size", close(size[..., 0]).astype(np.float32))
        clips[act] = dict(seconds=moves.long, metres=moves.far, keys=keys + 1)
        say("move", act, keys)
    meshes = {}
    for level in SIZES:
        for part, us in z[level].items():
            atlas = next(a for a, ps in ATLAS.items() if part in ps)
            k = np.cumsum([0] + [len(u["p"]) for u in us])
            p = np.concatenate([u["p"] for u in us])
            t = np.concatenate([u["t"] + o for u, o in zip(us, k)])
            uv = np.concatenate([u["uv"] for u in us])
            idx = np.concatenate([u["idx"] for u in us])
            w = np.concatenate([u["w"] for u in us])
            nrm = V.normals(p, t)
            key = np.c_[t.reshape(-1, 1).astype(np.float64), np.round(uv.reshape(-1, 2) * 16384)]
            _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
            v = t.reshape(-1)[first]
            u2 = uv.reshape(-1, 2)[first].astype(np.float32).copy()
            u2[:, 1] = 1 - u2[:, 1]
            m = f"{part}_{level}"
            put(f"{m}_p", (p[v] @ S_.T).astype(np.float32)), put(f"{m}_n", (nrm[v] @ S_.T).astype(np.float32)), put(f"{m}_uv", u2)
            put(f"{m}_i", inv.reshape(-1, 3).astype(np.uint32)), put(f"{m}_b", idx[v].astype(np.uint16)), put(f"{m}_w", w[v].astype(np.float32))
            meshes[m] = dict(picture=f"{atlas}_{level}", triangles=len(t))
    name = GAME[who]
    out.mkdir(parents=True, exist_ok=True)
    (out / f"fremen_{name}.bin").write_bytes(bytes(blob))
    extras = dict(vrm=R.standard(n.bones), follow=dict({q: dict(of=of, turn=much) for q, (of, much) in R.FOLLOW.items()}, **{q: dict(of=of, twist=much) for q, (of, much) in R.TWIST.items()}),
                  hang=n.hangers, outfit=who)
    (out / f"fremen_{name}.json").write_text(json.dumps(dict(who=name, tall=float(max(u["p"][:, 2].max() for us in z["near"].values() for u in us)),
                                                           bones=[dict(name=q, parent=p, at=(S_ @ a).tolist()) for q, p, a in zip(names, pi, heads)], clips=clips, meshes=meshes, views=views, extras=extras)))
    srgb = lambda x: np.where(x < 0.0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)
    save = lambda a, k: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out / f"fremen_{name}_{k}.png")
    for level in SIZES:
        for atlas in ATLAS:
            a = {k: np.load(KEEP / f"{who}_{atlas}_{level}_{k}.npy").astype(np.float32) for k in ("colour", "shine", "relief", "shade")}
            missed = a["colour"].sum(2) < 1e-4                                     # where no ray met anything: as the nearest that did
            if missed.any() and not missed.all():
                at = tuple(ndi.distance_transform_edt(missed, return_distances=False, return_indices=True))
                a = {k: v[at] for k, v in a.items()}
            painted(a, z["cells"].get(f"{atlas}_{level}", []))
            save(srgb(a["colour"]), f"{atlas}_{level}_colour")
            save(a["relief"], f"{atlas}_{level}_relief")
            s = a["shine"].copy()
            s[..., 0] = 0.3 + 0.7 * a["shade"][..., 0]                             # never quite black in the folds
            save(s, f"{atlas}_{level}_shine")
    say("packed", who, "as", name, len(names), "bones", round(len(blob) / 1e6, 1), "MB before compression")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=("parts", "bake", "pack"))
    ap.add_argument("--who", default="spires", choices=tuple(GAME))
    ap.add_argument("--level", nargs="*", default=["near", "mid", "far"])
    ap.add_argument("--what", nargs="*")
    ap.add_argument("--out", type=Path, default=KEEP / "pack")
    a = ap.parse_args()
    if a.step == "parts":
        parts(a.who)
    elif a.step == "bake":
        bake(a.who, a.level, a.what)
    else:
        pack(a.who, a.out)


if __name__ == "__main__":
    main()
