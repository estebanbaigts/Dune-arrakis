"""Hands the three nomads of Ocrane over to the game: their real pieces up close, one light skin from afar, their pictures, the whole skeleton, nine moves.

    python production/blender/scripts/export_nomads.py near  --who spires          their pieces with few triangles, unwrapped
    python production/blender/scripts/export_nomads.py skin  --who spires          one closed skin around each part, for a few steps away and for afar
    python production/blender/scripts/export_nomads.py bake  --who spires          colours, reliefs and shines, taken from the full figure
    python production/blender/scripts/export_nomads.py light --who spires          what each fold sees of the sky, as they stand, walk and kneel
    python production/blender/scripts/export_nomads.py pack  --who spires --out DIR    everything in fremen_<name>.json and .bin, for pack_nomads.mjs

Each step keeps its work in cache/nomads/light. The game looks for fremen_sentinel (the Spires), fremen_bearer (the Voiles) and fremen_elder (the Muets).
The tools are those of the first Fremen (export_fremen.py); what is new is in lib/nomad_light.py."""
from __future__ import annotations

import argparse
import json
import pickle
import subprocess
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
from scipy.sparse import coo_matrix  # noqa: E402

import export_fremen as X  # noqa: E402
import flat_charts as FC  # noqa: E402
import fremen_light as FL  # noqa: E402
import nomad_light as L  # noqa: E402
import nomad_mount as NM  # noqa: E402
import nomad_rig as R  # noqa: E402

KEEP = HERE.parent / "cache/nomads/light"
X.KEEP = KEEP
GAME = dict(spires="sentinel", voiles="bearer", muets="elder")
FPS = 25
HARD = {"steel", "metal", "bronze", "horn", "sole", "wood"}
WOVEN = {"ivory", "saffron", "tar", "ember", "thread"}
# the pictures of the nearest size: which parts share one, and its side in pixels
SHEETS = dict(body=("Body",), gear=("Gear",), cloth=("Cloak", "Front", "Back"))
SIDE = dict(spires=dict(body=2048, gear=2048, cloth=1024), voiles=dict(body=2048, gear=2048, cloth=2048), muets=dict(body=2048, gear=2048, cloth=1024))
# how much larger than the rest each thing is wanted in its picture
DEAR = dict(spires=dict(Under=0.50, Hood=0.45, Boot=0.60, Robe=0.55, Glove=1.5, Finger=1.9, Gauntlet=1.8, Vambrace=1.25, Helm=1.35, Glass=2.0, Trunk=1.15, Belt=0.8, Sole=0.7, Ammonite=1.0, Collar=0.8),
            voiles=dict(Under=0.45, Boot=0.75, Hand=1.7, Band=1.1, Sail=0.80, Trousers=0.80, Face=0.5, Jacket=0.95, Border=1.2, Nape=0.8, Skirt=0.8, Web=0.9, Backplate=0.7),
            muets=dict(Under=0.40, Robe=0.55, Glove=1.5, Mirror=1.6, Mirror_Rim=1.4, Collar=1.2, Boot=0.7))
WHOLE = dict(spires=("Glass", "Glass_Ring"), voiles=("Eye", "Bead", "Line", "Border", "Nape"), muets=("Mirror", "Mirror_Rim"))      # never made lighter for phones: what one looks at
LOOSE = dict(spires=("Robe",), voiles=("Skirt", "Sail", "Nape", "Sash", "Line", "Lace"), muets=("Robe", "Coat", "Fringe", "Mane"))
INNER = 0.55                                                                   # the inner side of a lame
# triangles of the closed skins; Held is what they carry and Head what their head wears, skins of their own that go with Gear
SIZES = dict(spires=dict(mid=dict(Body=5400, Gear=4400, Held=500, Cloak=900, Front=300, Back=400), far=dict(Body=950, Gear=600, Held=90, Cloak=170, Front=60, Back=70)),
             voiles=dict(mid=dict(Body=4000, Gear=4400, Cloak=1700, Front=300, Back=1100), far=dict(Body=850, Gear=700, Cloak=330, Front=60, Back=160)),
             muets=dict(mid=dict(Body=5600, Gear=3600, Cloak=1400, Front=300, Back=900), far=dict(Body=1000, Gear=600, Cloak=260, Front=60, Back=140)))
HELD, HEAD = 5, 6
TONGUES = dict(mid=dict(every=2, narrow=1.55, much=3.0), far=dict(every=5, narrow=3.0, much=8.0))      # from farther, felt is fewer tongues, wider and with fewer bends
TOP = dict(mid=1500, far=220)                                                  # triangles of Head
PICTURE = dict(mid=1024, far=512)
ACTS = ("idle", "walk", "run", "sandwalk", "hang", "ride", "fall", "pilot", "gather")


def versions(who):
    """The two files of each, and the side of their pictures: for computers, for phones."""
    near_ = {f"near_{k}": v for k, v in SIDE[who].items()}
    return [dict(tail="", levels=["near", "mid", "far"], size={**near_, **PICTURE}),
            dict(tail="_light", levels=["near", "mid", "far"], size={**{k: v // 2 for k, v in near_.items()}, "mid": 512, "far": 256}, near=32000)]


say = lambda *k: print(*k, flush=True)


def read(who, what):
    return pickle.loads((KEEP / f"{who}_{what}.pickle").read_bytes())


def write(who, what, x):
    KEEP.mkdir(parents=True, exist_ok=True)
    (KEEP / f"{who}_{what}.pickle").write_bytes(pickle.dumps(x, 5))


def dear(who, names, name, inner):
    table = DEAR[who]
    each = np.array([table.get(nm, table.get(nm.split("_")[0], 1.0)) for nm in names])
    return each[name] * np.where(inner, INNER, 1.0)


# ------------------------------------------------------------------- near ---
def near(who):
    t0 = time.time()
    s = L.Whole(NM.mounted(who))
    q = L.near(s, say=say)
    write(who, "near", q)
    apart = [subprocess.Popen([sys.executable, __file__, "flat", "--who", who, "--sheets", k]) for k in SHEETS]
    assert not any(k.wait() for k in apart)
    q["uv"] = np.zeros((len(q["t"]), 3, 2))
    for k in SHEETS:
        q["uv"][of_sheet(q["part"], k)] = np.load(KEEP / f"{who}_flat_{k}.npy")
    write(who, "near", q)
    say("near", who, round(time.time() - t0), "s")


def of_sheet(part, sheet):
    return np.flatnonzero(np.isin(part, [L.PARTS.index(k) for k in SHEETS[sheet]]))


def flat(who, sheets):
    """Their pieces laid flat, one picture at a time."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    q = read(who, "near")
    want = dear(who, q["names"], q["name"], q["inner"])
    for k in sheets:
        m, side = of_sheet(q["part"], k), SIDE[who][k]
        felt = q["ribbon"][m]
        uv, rest, share = np.zeros((len(m), 3, 2)), m[~felt], 1.0
        if felt.any() and len(rest):                                           # as large as one another, seen from the front
            wide = lambda i: np.linalg.norm(np.cross(*(q["p"][q["t"][i][:, j]] - q["p"][q["t"][i][:, 0]] for j in (1, 2))), axis=1) / 2
            a, b = (wide(rest) * want[rest] ** 2).sum() / 0.60, (wide(m[felt]) * want[m[felt]] ** 2).sum() / 3 / 0.75
            share = np.sqrt(a / (a + b))
        if len(rest):
            uv[~felt] = FC.flat(q["p"], q["t"][rest], want[rest], q["isle"][q["t"][rest][:, 0]] * 2 + q["inner"][rest], 3.7 / side / share, say=lambda *z: say(f"  {k}", *z))[0] * share
        if felt.any():
            uv[felt], fine = L.rolled(q["t"][m[felt]], q["lay"], side, share if len(rest) else 0.0)
            say(f"  {k}     {int(felt.sum())} triangles of ribbons, {1000 / fine:.2f} mm a point across them")
        np.save(KEEP / f"{who}_flat_{k}.npy", uv)


# ------------------------------------------------------------------- skin ---
CELL = dict(mid=0.0045, far=0.011)                                             # how fine the closed skin is, metres
AROUND = {"muets": dict(mid=0.014, far=0.022),                                 # what is narrower than twice this is filled: a coat of tongues becomes one cloth, its tongues are painted on it;
          ("voiles", "Body"): dict(mid=0.015, far=0.022)}                      # and pleats that touch no longer make a thousand holes
HOLLOW = {("voiles", "Body"): 0.03}                                             # wide clothes with nothing under them: else the skin has an inner wall too, that comes through


def _shell(job):
    """One skin around the pieces, without its crumbs."""
    pieces, h, around, hollow = job
    p, f = FL.envelope(pieces, h, around, hollow)
    isle = L.islands(len(p), L.triangles(f))
    size = np.max([FC._most(np.full(isle.max() + 1, -1e9), isle, p[:, k]) + FC._most(np.full(isle.max() + 1, -1e9), isle, -p[:, k]) for k in range(3)], 0)
    keep = size[isle] > 9 * h
    new = np.cumsum(keep) - 1
    f = np.asarray(f)
    return p[keep], new[f[keep[f].all(1)]]


def skin(who):
    """One closed skin around each part: what is carried, what the head wears and what is worn do not grow into one another."""
    n = NM.mounted(who)
    s = L.Whole(n)
    t0, out = time.time(), {}
    whose = s.whose.copy()
    whose[[q[0].split("_")[0] in NM.HELD.get(who, ()) for q in n.pieces]] = HELD
    head = np.array([(w * (idx == n.names.index("head"))).sum(1).mean() for idx, w in n.bind])
    whose[(whose == L.PARTS.index("Gear")) & (head > 0.5)] = HEAD                  # else a spike of the shoulder that touches the helmet pulls at it when it turns
    strips = np.array([q[0] in L.STRIPS for q in n.pieces])
    parts = [k for k in range(7) if ((whose == k) & ~strips).any()]
    names = L.PARTS + ("Held", "Head")
    pieces = {k: [(np.asarray(n.pieces[i][2], float), n.pieces[i][3]) for i in np.flatnonzero((whose == k) & ~strips)] for k in parts}
    jobs = [(k, size) for size in CELL for k in parts]
    got = dict(zip(jobs, L.crowd(_shell, [(pieces[k], CELL[size], AROUND.get((who, names[k]), AROUND.get(who, CELL))[size], HOLLOW.get((who, names[k]))) for k, size in jobs])))
    say("shells", {(names[k], size): len(g[0]) for (k, size), g in got.items()}, round(time.time() - t0), "s")
    shells = {size: {k: got[k, size] for k in parts} for size in CELL}
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for size, counts in SIZES[who].items():
        P, T, of, bones, at = [], [], [], [], 0
        for k, (p, f) in shells[size].items():
            p, f = FL.lighter(p, f, TOP[size] if k == HEAD else counts[names[k]])
            on = np.unique(s.t[whose[s.piece] == k])                               # each skin follows what it is made of, nothing that is only near it
            bones.append(X.follow(p, s.p[on], (s.idx[on].astype(int), s.w[on]), len(n.names)) if k != HELD else
                         (np.tile([n.names.index("held"), 0, 0, 0], (len(p), 1)), np.tile([1.0, 0, 0, 0], (len(p), 1))))
            P.append(p), T.append(f + at), of.append(np.full(len(f), k))
            at += len(p)
        lay = np.zeros((at, 2))
        if strips.any():
            p, f, _, ids, lie = L.ribbons(s, **TONGUES[size])
            P.append(p), T.append(f + at), of.append(whose[s.owner[ids[f[:, 0]]]]), bones.append((s.idx[ids].astype(int), s.w[ids]))
            lay = np.r_[lay, lie]
        P, T, part, idx, w = np.concatenate(P), np.concatenate(T), np.concatenate(of), np.concatenate([b[0] for b in bones]), np.concatenate([b[1] for b in bones])
        part[part >= HELD] = L.PARTS.index("Gear")
        felt = (T >= at).all(1)
        if felt.any():                                                         # their front is the side that is seen most; those that never are go away
            hits, isle = L.seen(P, idx, w, T, L.attitudes(n, False), rays=24, both=felt), L.islands(len(P), T)[T[:, 0]]
            F, K = (np.bincount(isle, hits[:, k]) for k in (0, 1))
            turn = felt & (K > F)[isle]
            T[turn] = T[turn][:, ::-1]
            stay = ~felt | (F + K > 6)[isle]
            T, part, felt = T[stay], part[stay], felt[stay]
        side, share, uv = PICTURE[size], 1.0, np.zeros((len(T), 3, 2))
        if felt.any():
            wide = lambda m: np.linalg.norm(np.cross(P[T[m][:, 1]] - P[T[m][:, 0]], P[T[m][:, 2]] - P[T[m][:, 0]]), axis=1).sum() / 2
            share = np.sqrt(1 / (1 + wide(felt) / 3 / 0.75 / (wide(~felt) / 0.60)))
            uv[felt], fine = L.rolled(T[felt], lay, side, share)
            say(f"  {size}     {int(felt.sum())} triangles of tongues, {1000 / fine:.1f} mm a point across them")
        uv[~felt] = FC.flat(P, T[~felt], np.where(part[~felt] == L.PARTS.index("Gear"), 1.3, 1.0), np.zeros((~felt).sum(), int), 3 / side / share, say=lambda *z: say(f"  {size}", *z), spread=0.2, small=8e-4 if size == "mid" else 4e-3, side=side)[0] * share
        out[size] = dict(p=P, t=T, uv=uv, part=part, bones=(idx, w), two=felt)
    write(who, "skin", out)
    say("skin", who, round(time.time() - t0), "s")


# ------------------------------------------------------------------- bake ---
def _nacre(mat):
    """The browser knows no thin film: its colours are painted, as they are seen from the front."""
    t = mat.node_tree
    b = next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED")
    film, base = b.inputs["Thin Film Thickness"], b.inputs["Base Color"]
    if not film.is_linked or not base.is_linked:
        return
    thick, colour = film.links[0].from_socket, base.links[0].from_socket
    c = t.nodes.new("ShaderNodeCombineColor")
    for i, wave in enumerate((612.0, 549.0, 465.0)):
        m = t.nodes.new("ShaderNodeMath")
        m.operation, m.inputs[1].default_value = "MULTIPLY", 4 * np.pi * 1.6 / wave
        t.links.new(thick, m.inputs[0])
        q = t.nodes.new("ShaderNodeMath")
        q.operation = "COSINE"
        t.links.new(m.outputs[0], q.inputs[0])
        a = t.nodes.new("ShaderNodeMath")
        a.operation, a.inputs[1].default_value, a.inputs[2].default_value = "MULTIPLY_ADD", -0.08, 1.0
        t.links.new(q.outputs[0], a.inputs[0])
        t.links.new(a.outputs[0], c.inputs[i])
    x = t.nodes.new("ShaderNodeMix")
    x.data_type, x.blend_type = "RGBA", "MULTIPLY"
    x.inputs[0].default_value = 1.0
    colours = [k for k in x.inputs if k.type == "RGBA"]
    t.links.new(colour, colours[0]), t.links.new(c.outputs[0], colours[1])
    t.links.new(next(k for k in x.outputs if k.type == "RGBA"), base)


def _amber(mat):
    """Light goes through amber and comes out of its colour: the browser draws it as a metal, whose reflections are of its colour too."""
    b = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (0.95, 0.38, 0.055, 1)
    b.inputs["Metallic"].default_value, b.inputs["Roughness"].default_value = 0.72, 0.15


def folds(s, turned=()):
    """How much air is left within two centimetres of each point; what hangs loose moves away, and does not count for what is under it. turned: the islands that are inside out."""
    n = L.smooth_normals(s.p.astype(float), s.t) * np.where(np.isin(s.isle, turned), -1, 1)[:, None]
    loose = np.isin(s.name, [k for k, nm in enumerate(s.names) if nm.split("_")[0] in LOOSE[s.who]])
    on = np.zeros(len(s.p), bool)
    on[s.t[loose]] = True
    out = np.empty(len(s.p), np.float32)
    out[on] = L.open_air(s.p[on], n[on], s.p, s.t, 0.022, 16)
    out[~on] = L.open_air(s.p[~on], n[~on], s.p, s.t[~loose], 0.022, 16)
    soft = s.t[np.isin(s.name, [s.names.index(q[0]) for q in s.n.pieces if q[0] in s.names and q[1] not in HARD | {"shell", "nacre", "amber", "mirror"} and q[0] not in L.STRIPS])]
    a, b = np.concatenate([soft, soft[:, ::-1]]).ravel(), np.concatenate([np.roll(soft, 1, 1), np.roll(soft[:, ::-1], 1, 1)]).ravel()
    near = coo_matrix((np.ones(len(a)), (a, b)), (len(out),) * 2).tocsr()     # on a cloth dust has no sharp border, even where a lame stops
    many = np.asarray(near.sum(1)).ravel()
    for _ in range(14):
        out = np.where(many > 0, 0.4 * out + 0.6 * (near @ out) / np.maximum(many, 1), out).astype(np.float32)
    strips = s.t[np.isin(s.name, [k for k, nm in enumerate(s.names) if nm in L.STRIPS])]
    if len(strips):                                                            # points are far apart along a tongue: what is covered must not dust what shows
        most = out.copy()
        for k in range(3):
            np.maximum.at(most, strips[:, k], out[strips].max(1))
        out = most
    return out


def _given(M_):
    """Dust lies in the folds, which the materials look for around them: the pieces are painted apart, so each point brings what was around it ("open")."""
    g = bpy.data.node_groups.get("NG_Fremen_Wear")
    ao = next(n for n in g.nodes if n.type == "AMBIENT_OCCLUSION")
    a = g.nodes.new("ShaderNodeAttribute")
    a.attribute_name = "open"
    out = a.outputs["Fac"] if "Fac" in a.outputs else a.outputs["Factor"]
    for l in list(ao.outputs["AO"].links):
        g.links.new(out, l.to_socket)


def full(n, s, M_, which, away, dust, turned=()):
    """The pieces `which` of the full figure, each island moved by `away` (one row per island), all in one object."""
    import build_fremen as B
    obs = []
    for i in which:
        nm, mat, p, f, rest, marks = n.pieces[i]
        p = np.asarray(p, float)
        m = {k: v for k, v in marks.items() if k not in ("sheet",)}
        if mat in WOVEN:
            m["way"] = np.abs(B.normals(p, f))
        of = s.isle[s.to[i]]
        q = p if away is None else p + away[of]
        wrong = np.isin(of[f[:, 0]], turned)
        f = np.where(wrong[:, None], f[:, ::-1], f)
        ob = B.mesh(nm, q, f, M_[mat], corner=45 if mat in HARD else None, rest=rest, open=dust[s.to[i]], **m)
        bpy.context.scene.collection.objects.link(ob)
        obs.append(ob)
    first = max(obs, key=lambda o: len(o.data.uv_layers))                      # the one with a map of its own comes first: the others get one too
    obs.remove(first)
    return X.one([first] + obs)


def _sewn(s, away):
    """Stitches go where what they hold goes."""
    from scipy.spatial import cKDTree
    for thread, cloth in L.ONTO.items():
        if thread in s.names:
            on, of = (np.unique(s.t[s.name == s.names.index(k)]) for k in (thread, cloth))
            isles, first = np.unique(s.isle[on], return_index=True)
            away[isles] = away[s.isle[of[cKDTree(s.p[of]).query(s.p[on[first]])[1]]]]


def _low(p, t, uv, sharp=48):
    ob = X._canvas(X._mesh("Low", p, t, uv))
    ob.data.set_sharp_from_angle(angle=np.radians(sharp))
    return ob


def room(who, q):
    """How far outside each triangle the rays start: as much as its shape was allowed to move, and a little."""
    slack = L.SLACK[who]
    each = np.array([slack.get(nm, slack.get(nm.split("_")[0], slack["_"])) for nm in q["names"]])[q["name"]]
    return 0.0008 + 1.3 * each * np.where(q["inner"], 1.9, 1.0)


def _cage(p, t, far):
    v = np.zeros(len(p))
    np.maximum.at(v, t.ravel(), np.repeat(far, 3))
    return X._mesh("Cage", p + L.smooth_normals(p.astype(float), t) * v[:, None], t)


def _corners(ob):
    a = np.empty(3 * len(ob.data.loops), np.float32)
    ob.data.corner_normals.foreach_get("vector", a)
    return a.reshape(-1, 3, 3)


def bake(who, only=None, what=None, sheets=None):
    import nomad_shader as S
    n = NM.mounted(who)
    s = L.Whole(n)
    q = read(who, "near")
    z = read(who, "skin") if not only or "skin" in only else None
    t0 = time.time()
    dust = folds(s, q["turned"])
    say("folds", round(time.time() - t0), "s")
    # apart: every island in a row
    lo, hi = np.full((s.isle.max() + 1, 3), 1e9), np.full((s.isle.max() + 1, 3), -1e9)
    np.minimum.at(lo, s.isle, s.p), np.maximum.at(hi, s.isle, s.p)
    samples = dict(colour=5, shine=4, relief=4)
    for kinds, turn in ((("relief",), None), (("colour",), "colour"), (("shine",), "shine")):
        if what and not set(kinds) & set(what):
            continue
        bpy.ops.wm.read_factory_settings(use_empty=True)
        sc = bpy.context.scene
        sc.render.engine = "CYCLES"
        sc.cycles.device = "CPU"
        M_ = S.materials()
        for mat in {p[1] for p in n.pieces}:
            M_[mat]                                                            # made as it is asked for
        if "nacre" in M_:
            _nacre(M_["nacre"])
        if "amber" in M_:
            _amber(M_["amber"])
        _given(M_)
        if turn:
            for m in list(M_.values()):
                X.shown(m, turn)
        if not only or "near" in only:
            for sheet, parts in SHEETS.items():
                if sheets and sheet not in sheets:
                    continue
                side = SIDE[who][sheet]
                ks = [L.PARTS.index(k) for k in parts]
                which = [i for i in np.flatnonzero(np.isin(s.whose, ks)) if n.pieces[i][0].removesuffix("_Inside") in q["names"]]
                isles = np.unique(np.concatenate([s.isle[s.to[i][n.pieces[i][3]].ravel()] for i in which]))
                away = np.zeros((len(lo), 3))
                wide = (hi - lo)[isles, 0] + 0.05
                away[isles, 0] = np.cumsum(wide) - wide - lo[isles, 0]
                _sewn(s, away)
                high = full(n, s, M_, which, away, dust, q["turned"])
                m = np.isin(q["part"], ks)
                p = q["p"] + away[q["isle"]]
                low = _low(p, q["t"][m], q["uv"][m])
                cage = _cage(p, q["t"][m], room(who, q)[m])
                X._paint(low, high, (side, side), kinds, f"{who}_near_{sheet}", sheet, 0.0, samples, cage)
                bpy.data.objects.remove(low), bpy.data.objects.remove(cage)
                for o in high:
                    bpy.data.objects.remove(o)
        if z is not None:
            high = full(n, s, M_, range(len(n.pieces)), None, dust, q["turned"])
            for size in CELL:
                low = X._canvas(X._mesh("Low", z[size]["p"], z[size]["t"], z[size]["uv"]))
                X._paint(low, high, (PICTURE[size],) * 2, kinds, f"{who}_{size}", size, dict(mid=0.012, far=0.028)[size], samples)
                bpy.data.objects.remove(low)
            for o in high:
                bpy.data.objects.remove(o)
    say("baked", who, round(time.time() - t0), "s")


# ------------------------------------------------------------------ light ---
def light(who, only=None):
    """How much of the sky each point of the pictures sees, over what they do."""
    n, t0 = NM.mounted(who), time.time()
    q, z = read(who, "near"), read(who, "skin")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    near_ = {}
    for sheet, side in SIDE[who].items():
        m = of_sheet(q["part"], sheet)
        near_[f"near_{sheet}"] = (m, q["uv"][m], side, _corners(_low(q["p"], q["t"][m], q["uv"][m])), q["two"][m])
    got = L.lit(n, (q["p"], q["idx"].astype(int), q["w"], q["t"]), near_, say=say) if not only or "near" in only else {}
    for size, g in z.items() if not only or "skin" in only else ():
        got.update(L.lit(n, (g["p"], *g["bones"], g["t"]), {size: (np.arange(len(g["t"])), g["uv"], PICTURE[size], L.smooth_normals(g["p"], g["t"])[g["t"]], g["two"])}, say=say))
    for name, a in got.items():
        np.save(KEEP / f"{who}_{name}_shade.npy", a.astype(np.float16))
    say("light", who, round(time.time() - t0), "s")


# ------------------------------------------------------------------- pack ---
S = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)                        # the axes of the site: x to their left, y up, z ahead


def skeleton(n):
    """Of each bone in the file: name, parent (-1: none), where it is at rest."""
    e, held = NM.CARRY[n.who] or "R", n.names.index("held")
    at = np.array([n.bones[q][1] for q in n.names], float)
    at[held] = n.sock
    up = [n.names.index(n.bones[q][0]) if n.bones[q][0] and q != "held" else -1 for q in n.names]
    return at, up, held, e


def played(n, act):
    """One move, from bone to bone: turns (x y z w), places, sizes at each key; the last key is the first one again."""
    from scipy.spatial.transform import Rotation
    heads, up, held, e = skeleton(n)
    m = NM.Moves(n, act)
    keys = int(round(m.long * FPS))
    rot, pos, size = np.empty((keys, len(up), 4)), np.empty((keys, len(up), 3)), np.ones((keys, len(up)))
    if m.stowed:
        size[:, held] = 0
    for f in range(keys):
        t = f / FPS
        mv = m.at(t)
        Rw, tw = np.stack([mv[q][0] for q in n.names]), np.stack([mv[q][1] for q in n.names])
        U = m.holds(t) if m.carry and act != "gather" else np.eye(3)
        at = mv[f"socket.{e}"][0] @ n.sock + mv[f"socket.{e}"][1]
        if act == "gather":
            at = np.array([at[0], at[1], n.sock[2]])                               # it stays planted in the sand
        Rw[held], tw[held] = U, at - U @ n.sock
        world = np.einsum("bij,bj->bi", Rw, heads) + tw
        for b, q in enumerate(up):
            r, p = Rw[b], world[b]
            if q >= 0:
                r, p = Rw[q].T @ r, Rw[q].T @ (p - world[q])
            rot[f, b] = Rotation.from_matrix(S @ r @ S.T).as_quat()
            pos[f, b] = p @ S.T
    close = lambda a: np.concatenate([a, a[:1]])
    rot = close(rot)
    for f in range(1, keys + 1):
        rot[f, np.einsum("bi,bi->b", rot[f], rot[f - 1]) < 0] *= -1
    return m, rot, close(pos), close(size)


def mended(a, bad):
    """Where a ray met the wrong side, the picture is filled from around."""
    if not bad.any():
        return a
    w = (~bad).astype(np.float32)[..., None]
    steps = [(a * w, w)]
    while steps[-1][0].shape[0] > 2:
        c, w = (x.reshape(x.shape[0] // 2, 2, x.shape[1] // 2, 2, -1).sum((1, 3)) for x in steps[-1])
        steps.append((c / np.maximum(w, 1e-6) * np.minimum(w, 1), np.minimum(w, 1)))
    c = steps[-1][0]
    for x, w in steps[-2::-1]:
        up = c.repeat(2, 0).repeat(2, 1)
        up = (up + np.roll(up, 1, 0) + np.roll(up, -1, 0) + np.roll(up, 1, 1) + np.roll(up, -1, 1)) / 5
        c = x + up * (1 - w)
    return c


GIVES = dict(spires=0.108, voiles=0.227, muets=0.048)                          # how much light the game takes a cloth to give back before it dyes it: `WOVEN`, in src/content/looks.ts


def _dyed(g, side):
    """Where a picture that holds everything shows the cloths a player's colour changes."""
    from PIL import Image, ImageDraw
    from scipy import ndimage as ndi
    im = Image.new("L", (side, side))
    pen, cloth = ImageDraw.Draw(im), np.isin(g["part"], [L.PARTS.index(k) for k in SHEETS["cloth"]])
    for c, uv in zip(cloth, g["uv"]):
        pen.polygon([(float(u) * side, float(1 - v) * side) for u, v in uv], fill=2 if c else 1)
    a = np.asarray(im)
    return a[tuple(ndi.distance_transform_edt(a == 0, return_distances=False, return_indices=True))] == 2


def pictures(who, out):
    from PIL import Image
    from scipy import ndimage as ndi
    near_ = lambda a: a[tuple(ndi.distance_transform_edt(np.isnan(a), return_distances=False, return_indices=True))]
    srgb = lambda x: np.where(x < 0.0031308, 12.92 * x, 1.055 * np.maximum(x, 1e-9) ** (1 / 2.4) - 0.055)
    save = lambda a, k: Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)).save(out / f"fremen_{GAME[who]}_{k}.png")
    q, z = read(who, "near"), read(who, "skin")
    lined, woven = any(k.endswith("_Inside") for k in q["names"]), GIVES[who] / cloth_of(who, q)["gives"]
    for name in [f"near_{k}" for k in SHEETS] + list(CELL):
        a = {k: np.load(KEEP / f"{who}_{name}_{k}.npy").astype(np.float32) for k in ("colour", "shine", "relief")}
        shade = near_(np.load(KEEP / f"{who}_{name}_shade.npy").astype(np.float32))
        none = a["colour"].sum(-1) <= 0                                          # between the pieces nothing is painted: it must not run into them
        bad = ndi.binary_dilation(a["relief"][..., 2] < 0.5) & ~none
        for k in ("colour", "shine", "relief"):                                 # a cloth has the same colours on both sides, a lame of the Spires has not
            a[k] = mended(a[k], bad | none if k == "relief" or lined else none)
        if name in CELL or name == "near_cloth":
            a["colour"][_dyed(z[name], len(a["colour"])) if name in CELL else ...] *= woven
        save(srgb(a["colour"]), f"{name}_colour")
        r = 2 * a["relief"] - 1
        save(r / np.maximum(np.linalg.norm(r, axis=-1, keepdims=True), 1e-6) / 2 + 0.5, f"{name}_relief")
        a["shine"][..., 0] = L.bounced(shade, np.clip(a["colour"], 0, 1) @ np.array([[0.2126], [0.7152], [0.0722]], np.float32))[..., 0]
        save(a["shine"], f"{name}_shine")
        say(" ", name, f"{100 * bad.mean():.1f} % mended")


def pack(who, out):
    """Everything in the axes of the site, for pack_nomads.mjs. Bones, moves and what is told of them are what the game reads: they do not change with the meshes."""
    n = NM.mounted(who)
    q, z = read(who, "near"), read(who, "skin")
    at, up, held, _ = skeleton(n)
    blob, views = bytearray(), {}

    def put(name, a):
        while len(blob) % 4:
            blob.append(0)
        views[name] = dict(at=len(blob), type=a.dtype.name, shape=list(a.shape))
        blob.extend(a.tobytes())
    clips = {}
    for act in ACTS:
        m, rot, pos, size = played(n, act)
        put(f"{act}_turn", rot.astype(np.float32)), put(f"{act}_place", pos.astype(np.float32)), put(f"{act}_size", size.astype(np.float32))
        clips[act] = dict(seconds=m.long, metres=m.far, keys=len(rot))
    meshes = {}

    def mesh(name, p, t, uv, normal, idx, w, picture, two, stay=None, under=None):
        """normal: of each corner; stay: the triangles that no version may simplify; under: the points of the inner side of a lame. Points are split where the picture is torn or an edge is sharp."""
        p = p.astype(float)
        k = np.c_[t.reshape(-1, 1).astype(np.float64), np.round(uv.reshape(-1, 2) * 16384), np.round(normal.reshape(-1, 3) * 24)]
        _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True)
        v = t.reshape(-1)[first]
        u = uv.reshape(-1, 2)[first].astype(np.float32).copy()
        u[:, 1] = 1 - u[:, 1]
        put(f"{name}_p", (p[v] @ S.T).astype(np.float32)), put(f"{name}_n", (normal.reshape(-1, 3)[first] @ S.T).astype(np.float32)), put(f"{name}_uv", u)
        if stay is not None:
            lock = 2 * under[v].astype(np.uint8)
            lock[inv.reshape(-1, 3)[stay]] |= 1
            put(f"{name}_k", lock)
        put(f"{name}_i", inv.reshape(-1, 3).astype(np.uint32)), put(f"{name}_b", idx[v].reshape(-1, 4).astype(np.uint16)), put(f"{name}_w", w[v].astype(np.float32))
        meshes[name] = dict(picture=picture, triangles=len(t), two=bool(two))
        return len(v)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    points = {}
    for sheet, parts in SHEETS.items():
        for part in parts:
            m = q["part"] == L.PARTS.index(part)
            if not m.any():
                continue
            low = _low(q["p"], q["t"][m], q["uv"][m])
            c, t, uv, two = _corners(low), q["t"][m], q["uv"][m], q["two"][m]
            stay = np.isin(q["name"][m], [k for k, nm in enumerate(q["names"]) if nm in WHOLE[who]])
            under = np.zeros(len(q["p"]), bool)
            under[t[q["inner"][m]]] = True
            under[t[~q["inner"][m]]] = False                                       # its rim stays where it is
            double = two.any() if sheet == "cloth" else two.mean() > 0.12
            if two.any() and not double:                                        # seen from both sides: twice, back to back
                t, uv, c, stay = np.concatenate([t, t[two][:, ::-1]]), np.concatenate([uv, uv[two][:, ::-1]]), np.concatenate([c, -c[two][:, ::-1]]), np.r_[stay, stay[two]]
            points[f"{part}_near"] = mesh(f"{part.lower()}_near", q["p"], t, uv, c, q["idx"].astype(int), q["w"], f"near_{sheet}", double, stay, under)
    for size, g in z.items():
        smooth = L.smooth_normals(g["p"], g["t"])
        for k, part in enumerate(L.PARTS):
            m = g["part"] == k
            points[f"{part}_{size}"] = mesh(f"{part.lower()}_{size}", g["p"], g["t"][m], g["uv"][m], smooth[g["t"][m]], *g["bones"], size, g["two"][m].mean() > 0.5)
    out.mkdir(parents=True, exist_ok=True)
    (out / f"fremen_{GAME[who]}.bin").write_bytes(bytes(blob))
    pictures(who, out)
    extras = dict(vrm=R.standard(n.bones), follow=dict({b: dict(of=o, turn=k) for b, (o, k) in R.FOLLOW.items()}, **{b: dict(of=o, twist=k) for b, (o, k) in R.TWIST.items()}), hang=n.hangers, outfit=who)
    (out / f"fremen_{GAME[who]}.json").write_text(json.dumps(dict(who=GAME[who], tall=float(q["p"][:, 2].max()), bones=[dict(name=b, parent=p, at=(S @ a).tolist()) for b, p, a in zip(n.names, up, at)],
                                                                  clips=clips, meshes=meshes, views=views, versions=versions(who), extras=extras)))
    say("packed", who, "as", GAME[who], len(n.names), "bones", points, round(len(blob) / 1e6, 1), "MB before compression; what a player's colour replaces:", cloth_of(who, q))


def cloth_of(who, q):
    """What a player's colour takes the place of: how much light it gives back, and its own colour (linear)."""
    uv, c = q["uv"], np.load(KEEP / f"{who}_near_cloth_colour.npy").astype(float)
    m = of_sheet(q["part"], "cloth")
    p = q["p"][q["t"][m]]
    area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1)
    at = np.clip(uv[m].mean(1) * len(c), 0, len(c) - 1).astype(int)
    mean = (c[len(c) - 1 - at[:, 1], at[:, 0]] * area[:, None]).sum(0) / area.sum()
    return dict(gives=round(float(mean @ (0.2126, 0.7152, 0.0722)), 4), colour=[round(float(x), 4) for x in mean])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("step", choices=("near", "flat", "skin", "bake", "light", "pack"))
    ap.add_argument("--who", default="spires", choices=tuple(GAME))
    ap.add_argument("--only", nargs="*", help="near, skin")
    ap.add_argument("--what", nargs="*", help="relief, shade, colour, shine")
    ap.add_argument("--sheets", nargs="*", help="body, gear, cloth")
    ap.add_argument("--out", type=Path)
    a = ap.parse_args()
    if a.step == "bake":
        bake(a.who, a.only, a.what, a.sheets)
    elif a.step == "pack":
        pack(a.who, a.out)
    elif a.step == "light":
        light(a.who, a.only)
    elif a.step == "flat":
        flat(a.who, a.sheets or list(SHEETS))
    else:
        globals()[a.step](a.who)


if __name__ == "__main__":
    main()
