"""The nomads made light for the game: up close their real pieces, each with as few triangles as keep its shape, and none that is never seen.

    s = Whole(mounted("spires"))        all the pieces as one mesh per part of the game (Body, Gear, Cloak, Front, Back), points that touch being one
    q = near(s)                         fewer triangles (thin_nomads.mjs), without the hidden ones (Embree, in every movement)
    s.places(T)                         the points of the full figure in a movement (T: turns(n, moves))

Metres, z up, facing -y, their left is +x, as in nomad_mount."""
from __future__ import annotations

import json
import subprocess
import tempfile
from pathlib import Path

import numba
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components

import nomad_mount as NM

PARTS = ("Body", "Gear", "Cloak", "Front", "Back")
# what each part of the game is made of; what is not here is Body. Cloak, Front and Back take the colour of the player, and nobody sees their own Cloak.
# Gear is what one looks at most (head, hands, what they hold): it has a picture of its own.
OF = dict(
    spires=dict(Gear=("Glove", "Finger", "Gauntlet", "Vambrace", "Rerebrace", "Elbow", "Helm", "Glass", "Crest", "Collar", "Ammonite", "Lance", "Staff", "Ear", "Tip"), Cloak=("Robe",), Front=("Belt",), Back=("Hood",)),
    voiles=dict(Gear=("Hand", "Band", "Line", "Eye", "Face", "Boot", "Web", "Bone", "Bead", "Cord", "Keel", "Rim", "Lashing", "Plank", "Cap", "Rib", "Knuckle", "Tip", "Lace", "Hub", "Backplate", "Arm", "Sleeve_Ring"),
                Cloak=("Sail",), Front=("Sash",), Back=("Scarf", "Border")),
    muets=dict(Gear=("Glove", "Mirror", "Mirror_Rim", "Hood", "Collar", "Boot", "Sole", "Under", "Pouch"), Cloak=("Robe",), Front=("Band",), Back=("Mane",)),
)
# how far the shape may move as triangles go, metres; by name, else by default
SLACK = dict(spires=dict(_=0.0011, Under=0.0042, Hood=0.0030, Robe=0.0026, Staff_Grip=0.0022, Staff_Foot=0.0013, Finger=0.0005, Gauntlet=0.0006, Glove=0.0008, Helm=0.0009, Ammonite=0.0014, Staff=0.0009, Ear=0.0013, Boot=0.0026),
             voiles=dict(_=0.0011, Under=0.0020, Trousers=0.0026, Jacket=0.0018, Sleeve=0.0018, Skirt=0.0024, Nape=0.0022, Scarf=0.0018, Hand=0.0006, Cord=0.0011, Bead=0.0011, Sail=0.0013, Lace=0.0014, Strap=0.0012, Face=0.0022),
             muets=dict(_=0.0011, Under=0.0022, Robe=0.0030, Glove=0.0008, Collar=0.0012, Mirror=0.0007, Coat=0.0040, Coat_Yoke=0.0040, Fringe=0.0036, Mane=0.0032))
STRIPS = dict(Coat=0.0030, Coat_Yoke=0.0030, Fringe=0.0026, Mane=0.0022)                         # tongues of felt: flat ribbons, that far from their bends at most, metres
ONTO = dict(Strap_Thread="Strap", Belt_Thread="Belt")                          # stitches: painted on what they hold
CORDS = dict(voiles=("Line",))                                                 # ropes that bend as one moves: turns of seven points, one in two of them, whatever their shape at rest
SLEEVES = dict(spires=("Staff_Grip",), voiles=(), muets=())                    # a cord wound around something: a smooth sleeve, on which the turns are painted
LINED = dict(spires=(), voiles=("Nape",), muets=())                            # a cloth that one looks at from both sides, and whose sides are not in the same light


def triangles(f):
    f = np.asarray(f)
    return f if f.shape[1] == 3 else np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])


def _grid(g, closed=False):
    """The triangles between the rows of points g; closed: each row is a ring."""
    h = np.roll(g, -1, 1) if closed else g[:, 1:]
    g = g if closed else g[:, :-1]
    return triangles(np.stack([g[:-1], h[:-1], h[1:], g[1:]], -1).reshape(-1, 4))


def smooth_normals(p, t):
    n = np.zeros_like(p)
    c = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    for k in range(3):
        np.add.at(n, t[:, k], c)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


def islands(count, t):
    """Which connected piece each point belongs to."""
    a, b = t.ravel(), np.roll(t, 1, 1).ravel()
    return connected_components(coo_matrix((np.ones(len(a), np.int8), (a, b)), (count, count)), directed=False)[1]


def part_of(who, name, p):
    base = name if name in ("Mirror_Rim", "Sleeve_Ring") else name.split("_")[0]
    c = p.mean(0)
    for part in ("Gear", "Cloak", "Front", "Back"):
        if base in OF[who].get(part, ()):
            return part
    return "Body"


class Whole:
    """Everything they wear, points that touch being one. p, t: points and triangles; piece, part: of each triangle; idx, w: the four bones of each point."""

    def __init__(self, n):
        self.n, self.who = n, n.who
        P, T, I, W, piece, name, inner, owner = [], [], [], [], [], [], [], []
        self.to, at = {}, 0
        by = {}
        for i, q in enumerate(n.pieces):                                       # the two sides of a lame are one closed shape
            by.setdefault(q[0].removesuffix("_Inside"), []).append(i)
        for nm, group in by.items():
            p = np.concatenate([np.asarray(n.pieces[i][2], np.float32) for i in group])
            off = np.cumsum([0] + [len(n.pieces[i][2]) for i in group])
            t = np.concatenate([triangles(n.pieces[i][3]) + o for i, o in zip(group, off)])
            of = np.concatenate([np.full(len(triangles(n.pieces[i][3])), i) for i in group])
            idx, w = np.concatenate([n.bind[i][0] for i in group]), np.concatenate([n.bind[i][1] for i in group])
            _, first, back = np.unique(np.round(p, 6), axis=0, return_index=True, return_inverse=True)
            back = back.ravel()
            t = back[t]
            t_ok = (t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])
            t, of = t[t_ok], of[t_ok]
            p, idx, w = p[first], idx[first], w[first]
            for i, o in zip(group, off):
                self.to[i] = at + back[o:o + len(n.pieces[i][2])]
            owner.append(np.repeat(group, [len(n.pieces[i][2]) for i in group])[first])
            P.append(p), T.append(t + at), I.append(idx), W.append(w), piece.append(of)
            within = np.array([n.pieces[i][0].endswith("_Inside") for i in range(len(n.pieces))])[of]
            out = np.zeros(len(p), bool)
            out[t[~within]] = True
            inner.append(~out)
            name.append(np.full(len(t), len(name)))
            at += len(p)
        self.names = list(by)
        self.p, self.t, self.idx, self.w = np.concatenate(P), np.concatenate(T), np.concatenate(I), np.concatenate(W)
        self.piece, self.name, self.inner = np.concatenate(piece), np.concatenate(name), np.concatenate(inner)
        self.owner = np.concatenate(owner)                                     # of each point: its piece
        self.whose = np.array([PARTS.index(part_of(self.who, q[0].removesuffix("_Inside"), np.asarray(q[2]))) for q in n.pieces])
        self.isle = islands(len(self.p), self.t)

    def panels(self, across=42):
        """The sail as it hangs: each panel one cloth, from the hub to its edge. Its three colours lie one on the other and have two sides, two millimetres apart: made lighter each on its own, they would cross."""
        out, k = [], [i for i, q in enumerate(self.n.pieces) if q[0] == "Sail"]
        for three in np.reshape(k, (-1, 3)):
            both = [self.to[i].reshape(2, -1, across) for i in three]
            p = [self.p[b[0]].astype(float) for b in both]
            way = p[2][-1, 0] - p[0][0, 0]
            far = [q[:, 0] @ way for q in p]                                    # along the rib
            g = np.concatenate([both[0][0][far[0] < far[1][0]], both[1][0], both[2][0][far[2] > far[1][-1]]])
            t = _grid(g)
            a, b, c = (self.p[t[:, j]].astype(float) for j in range(3))
            other = np.concatenate([b[1] for b in both]).ravel()
            mine = np.concatenate([b[0] for b in both]).ravel()
            thick = (self.p[mine].astype(float) - self.p[other]).mean(0)
            out.append(t if np.cross(b - a, c - a).sum(0) @ thick > 0 else t[:, ::-1])
        return np.concatenate(out)

    # ---------------------------------------------------------- moving ---
    def turns(self, mv, lean=None, planted=False):
        """(bones, 3, 4) for every bone of n.names; what is held stays upright in the hollow of the hand."""
        return turns(self.n, mv, lean, planted)

    def places(self, T, which=None):
        p, idx, w = (self.p, self.idx, self.w) if which is None else (self.p[which], self.idx[which], self.w[which])
        return laid(p, idx, w, T)

    # --------------------------------------------------------- lighter ---
    def thinner(self, much=1.0, within=1.7):
        """The triangles that are left when no shape moves by more than SLACK, `within` times that on the inner side of a lame. Points keep their numbers."""
        slack = SLACK[self.who]
        error = lambda k: much * slack.get(self.names[k], slack.get(self.names[k].split("_")[0], slack["_"]))

        def go(groups, locked):
            meta, blob, used = [], bytearray(), []
            for t, e in groups:
                u, back = np.unique(t, return_inverse=True)
                p, q = self.p[u].astype(np.float32), back.reshape(-1, 3).astype(np.uint32)
                a = len(blob)
                blob.extend(p.tobytes())
                b = len(blob)
                blob.extend(q.tobytes())
                meta.append({"points": len(p), "from": a, "triangles": len(q), "at": b, "error": e, "locked": locked})
                used.append(u)
            return [u[q] for u, q in zip(used, thin(meta, blob))]
        cords = CORDS.get(self.who, ())
        ks = [k for k, nm in enumerate(self.names) if nm not in (*STRIPS, *ONTO, *SLEEVES[self.who], *cords)]
        T = go([(self.panels() if self.names[k] == "Sail" else self.t[self.name == k], error(k)) for k in ks], False)
        deep = [self.inner[t].any(1) for t in T]                               # then the inner sides alone, their border staying where it is
        inner = go([(t[d], within * error(k)) for k, t, d in zip(ks, T, deep) if d.any()], True)
        at = iter(inner)
        T = [np.concatenate([t[~d], next(at)]) if d.any() else t for t, d in zip(T, deep)]
        for i, q in enumerate(self.n.pieces):
            if q[0] in cords:
                g = self.to[i][: len(q[2]) // 7 * 7].reshape(-1, 7)
                ks.append(self.names.index(q[0])), T.append(_grid(g[np.unique(np.r_[0: len(g): 2, len(g) - 1])], True))
        return np.concatenate(T), np.concatenate([np.full(len(t), k) for k, t in zip(ks, T)])


def bends(c, error):
    """The rows that are enough to keep a ribbon as it bends and turns (Douglas and Peucker). c: (rows, 6), its two edges."""
    keep, todo = {0, len(c) - 1}, [(0, len(c) - 1)]
    while todo:
        i, j = todo.pop()
        if j - i > 1:
            t = np.arange(1, j - i)[:, None] / (j - i)
            d = c[i + 1:j] - (c[i] * (1 - t) + c[j] * t)
            far = (np.maximum((d[:, :3] ** 2).sum(1), (d[:, 3:] ** 2).sum(1))) ** 0.5
            m = int(far.argmax())
            if far[m] > error:
                m += i + 1
                keep.add(m)
                todo += [(i, m), (m, j)]
    return sorted(keep)


def ribbons(s, much=1.0, narrow=0.94, every=1):
    """Each tongue of felt (nomad_body.strips: rings of eight points) as a flat ribbon between its two edges. Points, triangles two by two, name of these,
    which point of the whole figure each one is, and where it is on its ribbon: across, along, metres. every: one tongue in that many."""
    P, T, name, ids, lay, at = [np.zeros((0, 3), np.float32)], [np.zeros((0, 3), int)], [np.zeros(0, int)], [np.zeros(0, int)], [np.zeros((0, 2))], 0
    for i, q in enumerate(s.n.pieces):
        if q[0] not in STRIPS:
            continue
        k = s.names.index(q[0])
        for g in s.to[i].reshape((len(q[2]) - len(q[3])) // 8, -1, 8)[::every, :, [0, 4]]:
            c = s.p[g].astype(float)
            rows = bends(c.reshape(len(c), 6), much * STRIPS[q[0]])
            mid, half = c.mean(1), (c[:, 1] - c[:, 0]) / 2
            along = np.r_[0, np.cumsum(np.linalg.norm(np.diff(mid, axis=0), axis=1))]
            wide = np.linalg.norm(half, axis=1) * narrow
            P.append(np.stack([mid - half * narrow, mid + half * narrow], 1)[rows].reshape(-1, 3).astype(np.float32))
            ids.append(g[rows].ravel())
            lay.append(np.stack([np.stack([-wide, wide], 1), np.stack([along, along], 1)], -1)[rows].reshape(-1, 2))
            a = at + 2 * np.arange(len(rows) - 1)[:, None]
            T.append(np.stack([a + (0, 3, 1), a + (0, 2, 3)], 1).reshape(-1, 3))
            name.append(np.full(len(T[-1]), k))
            at += 2 * len(rows)
    return tuple(np.concatenate(x) for x in (P, T, name, ids, lay))


def shelves(w, h, zones):
    """Boxes in rows, the tallest first: where each goes in the zones (x, y, width, height), or None when there is no room."""
    order, out, k = np.argsort(-h), np.zeros((len(w), 2)), 0
    for X, Y, W, H in zones:
        y = 0.0
        while k < len(order) and y + h[order[k]] <= H:
            run = np.cumsum(w[order[k:k + 4096]])
            m = int(np.searchsorted(run, W, side="right"))
            if not m:
                break
            rows = order[k:k + m]
            out[rows, 0], out[rows, 1] = X + run[:m] - w[rows], Y + y
            y, k = y + h[rows[0]], k + m
    return out if k == len(order) else None


def rolled(t, lay, side, share=1.0, longer=3.0, gap=2.5):
    """The ribbons in their picture, each a straight band: seen along, they are longer than they are drawn. share: the side of the square kept for the rest, at the bottom left.
    (triangles, 3, 2) in 0..1, and how many points of the picture a metre has across."""
    isle = islands(len(lay), t)[t[:, 0]]
    _, isle = np.unique(isle, return_inverse=True)
    q = lay[t] / (1, longer)
    lo, hi = np.full((isle.max() + 1, 2), 1e9), np.full((isle.max() + 1, 2), -1e9)
    np.minimum.at(lo, isle, q.min(1)), np.maximum.at(hi, isle, q.max(1))
    size, keep = hi - lo, share * side
    zones = [(0, keep, side, side - keep), (keep, 0, side - keep, keep)] if share else [(0, 0, side, side)]
    zones = [(x + gap / 2, y + gap / 2, w - gap, h - gap) for x, y, w, h in zones]
    a, b = 1.0, 60000.0
    for _ in range(40):                                                        # as large as fits
        c = (a + b) / 2
        a, b = (c, b) if shelves(size[:, 0] * c + gap, size[:, 1] * c + gap, zones) is not None else (a, c)
    at = shelves(size[:, 0] * a + gap, size[:, 1] * a + gap, zones)
    return ((q - lo[isle][:, None]) * a + at[isle][:, None] + gap / 2) / side, a


def thin(meta, blob):
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        (d / "in.json").write_text(json.dumps(dict(pieces=meta)))
        (d / "in.bin").write_bytes(bytes(blob))
        subprocess.run(["node", str(Path(__file__).resolve().parents[1] / "thin_nomads.mjs"), str(d / "in.json"), str(d / "in.bin"), str(d / "out.bin")], check=True)
        o = np.fromfile(d / "out.bin", np.uint32)
    out, at = [], 0
    for _ in meta:
        k = int(o[at])
        out.append(o[at + 1:at + 1 + 3 * k].reshape(-1, 3).astype(np.int64))
        at += 1 + 3 * k
    return out


def turns(n, mv, lean=None, planted=False):
    T = np.stack([np.c_[mv[b][0], mv[b][1]] if b in mv else np.c_[np.eye(3), np.zeros(3)] for b in n.names])
    e = NM.CARRY[n.who]
    if n.who in NM.HELD:
        R, t = mv[f"socket.{e}"]
        at = R @ n.sock + t
        if planted:
            at = np.array([at[0], at[1], n.sock[2]])
        L = np.eye(3) if lean is None else lean
        T[n.names.index("held")] = np.c_[L, at - L @ n.sock]
    return T


def laid(p, idx, w, T):
    A = np.einsum("nk,nkij->nij", w, T[idx].astype(np.float32))
    return np.einsum("nij,nj->ni", A[..., :3], p) + A[..., 3]


# ------------------------------------------------------------- what is seen ---
def directions(k, seed=0):
    i = np.arange(k) + 0.5
    z, a = 1 - 2 * i / k, np.pi * (1 + 5 ** 0.5) * i + seed
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), r * np.sin(a), z], 1).astype(np.float32)


def attitudes(n, more=True):
    """The figure in all that it does: [(turns of the bones)], to know what is never seen."""
    out = []
    for act, times in dict(idle=(0.0,), walk=(0.0, 0.25, 0.5, 0.75), run=(0.0, 0.25, 0.5, 0.75), hang=(0.0, 0.5), ride=(0.0,), fall=(0.0, 0.5), pilot=(0.0,), sandwalk=(0.3,), gather=(0.12, 0.26, 0.5, 0.8)).items():
        m = NM.Moves(n, act)
        for t in times:
            time = t * m.long
            out.append((turns(n, m.at(time), m.holds(time) if m.carry and act != "gather" else None, act == "gather"), act))
    if more:                                                                   # what the game does with their arms: both hands ahead on a weapon, one arm up, arms apart
        m = NM.Moves(n, "idle")
        up = {"hips": (0, 0, 1)}
        for arms in ({"upperarm.L": (0.10, -0.55, -0.75), "forearm.L": (-0.45, -0.85, 0.20), "hand.L": (-0.35, -0.9, 0.2), "upperarm.R": (-0.25, 0.05, -0.95), "forearm.R": (0.25, -0.90, 0.30), "hand.R": (0.1, -0.95, 0.2)},
                     {"upperarm.L": (0.55, -0.35, 0.75), "forearm.L": (0.1, -0.35, 0.95), "hand.L": (0.0, -0.2, 1.0), "upperarm.R": (-0.85, 0.0, -0.45), "forearm.R": (-0.75, -0.6, 0.1), "hand.R": (-0.7, -0.7, 0.0)}):
            aims = {k: np.asarray(v, float) / np.linalg.norm(v) for k, v in arms.items()}
            mv = n.hang(NM.R.turns(n.bones, aims, {}, None, {}), False)
            out.append((turns(n, mv), "arms"))
    return out


def seen(p, idx, w, t, poses, eye=None, rays=48, both=None, hide=None, say=None):
    """How much each triangle is seen from outside, over the poses: (front, back), counts of rays that reach the sky. both: triangles whose back is asked too.
    eye: also from their own eyes, without the triangles in `hide`."""
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    n = len(t)
    count = np.zeros((n, 2), np.int32)
    B = np.array([(1 / 3, 1 / 3, 1 / 3), (0.72, 0.14, 0.14), (0.14, 0.72, 0.14), (0.14, 0.14, 0.72)])
    for j, (T, act) in enumerate(poses):
        v = laid(p, idx, w, T).astype(np.float32)
        scene = rtcore_scene.EmbreeScene()
        TriangleMesh(scene, v, t.astype(np.int32))
        a, b, c = v[t[:, 0]], v[t[:, 1]], v[t[:, 2]]
        g = np.cross(b - a, c - a)
        g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)
        d = directions(rays, 0.7 * j)
        for side in (0, 1):
            todo = np.flatnonzero(count[:, side] < 6) if side == 0 or both is None else np.flatnonzero((count[:, 1] < 6) & both)
            if not len(todo):
                continue
            m = g[todo] * (1 if side == 0 else -1)
            hit = np.zeros(len(todo), np.int32)
            for q in B:
                o = a[todo] * q[0] + b[todo] * q[1] + c[todo] * q[2] + m * 4e-4
                facing = m @ d.T > 0.06
                i, k = np.nonzero(facing)
                for s in range(0, len(i), 4_000_000):
                    ii, kk = i[s:s + 4_000_000], k[s:s + 4_000_000]
                    r = scene.run(o[ii].astype(np.float32), d[kk], query="OCCLUDED")
                    hit += np.bincount(ii[np.asarray(r) < 0], minlength=len(todo)).astype(np.int32) if np.asarray(r).dtype.kind == "i" else np.bincount(ii[~np.asarray(r, bool)], minlength=len(todo)).astype(np.int32)
            count[todo, side] += hit
        if eye is not None and act in ("idle", "walk", "gather", "arms", "run"):
            keep = ~hide
            scene = rtcore_scene.EmbreeScene()
            TriangleMesh(scene, v, t[keep].astype(np.int32))
            E = T[eye[0]][:, :3] @ eye[1] + T[eye[0]][:, 3]
            rows = np.flatnonzero(keep & (count[:, 0] < 6))
            for q in B:
                o = a[rows] * q[0] + b[rows] * q[1] + c[rows] * q[2] + g[rows] * 4e-4
                way = E - o
                far = np.linalg.norm(way, axis=1)
                ok = np.flatnonzero((way * g[rows]).sum(1) > 0.02 * far)
                r = np.asarray(scene.run(o[ok].astype(np.float32), (way[ok] / far[ok, None]).astype(np.float32), dists=far[ok].astype(np.float32), query="OCCLUDED"))
                free = r < 0 if r.dtype.kind == "i" else ~r.astype(bool)
                count[rows[ok[free]], 0] += 6
        if say:
            say(f"  pose {j + 1}/{len(poses)} {act}: seen {int((count[:, 0] > 0).sum())} of {n}")
    return count


def _within(s, q):
    """Which triangles are on the inner side of a lame: that of the full figure next to them which looks the same way."""
    from scipy.spatial import cKDTree
    out = s.inner[q["ids"]][q["t"]].any(1)
    deep = np.array([k[0].endswith("_Inside") for k in s.n.pieces])
    full, t = smooth_normals(s.p.astype(float), s.t), q["t"]
    p = q["p"].astype(float)
    g = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    g /= np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-12)
    c = p[t].mean(1)
    for k, nm in enumerate(s.names):
        rows = np.flatnonzero(q["name"] == k)
        on = np.unique(s.t[s.name == k])
        if not len(rows) or not s.inner[on].any():
            continue
        d, i = cKDTree(s.p[on]).query(c[rows], 24, workers=4)
        i = on[i]
        good = np.einsum("nkj,nj->nk", full[i], g[rows]) - d / 0.01
        out[rows] = deep[s.owner[i[np.arange(len(rows)), good.argmax(1)]]]
    return out


def sleeve(p, sides=16, rows=7):
    """The smooth sleeve around something long: points, triangles."""
    c = p.mean(0)
    way = np.linalg.svd(p[:: max(len(p) // 4000, 1)] - c, full_matrices=False)[2][0]
    way *= np.sign(way[np.argmax(np.abs(way))])
    x = np.cross(way, (0.0, 1, 0) if abs(way[1]) < 0.9 else (1.0, 0, 0))
    x /= np.linalg.norm(x)
    y = np.cross(way, x)
    q = p - c
    h, a, b = q @ way, q @ x, q @ y
    far = np.hypot(a, b)
    lo, hi = h.min(), h.max()
    at = np.r_[lo, np.linspace(lo + 0.003, hi - 0.003, rows), hi]
    wide = np.array([np.percentile(far[np.abs(h - z) < (hi - lo) / rows], 97) for z in at])
    wide[[0, -1]] *= 0.72
    t = np.arange(sides) * 2 * np.pi / sides
    ring = c + at[:, None, None] * way + wide[:, None, None] * (np.cos(t)[None, :, None] * x + np.sin(t)[None, :, None] * y)
    i, j = np.meshgrid(np.arange(len(at) - 1), np.arange(sides), indexing="ij")
    k = (j + 1) % sides
    f = np.stack([i * sides + j, i * sides + k, (i + 1) * sides + k, (i + 1) * sides + j], -1).reshape(-1, 4)
    return ring.reshape(-1, 3), triangles(f)


def _over(s, p, ids, q, much=0.0013):
    """A ring half sunk in the cord it holds comes out of the smooth sleeve."""
    c = q.mean(0)
    for isle in np.unique(s.isle[ids[: len(p) - len(q)]]):
        on = np.flatnonzero(s.isle[ids[: len(p) - len(q)]] == isle)
        a = p[on]
        if np.ptp(a[:, 2]) < 0.04 and np.linalg.norm(a.mean(0)[:2] - c[:2]) < 0.01 and q[:, 2].min() < a[:, 2].mean() < q[:, 2].max():
            out = a[:, :2] - c[:2]
            p[on, :2] += out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-6) * much


def crowd(what, jobs, hands=4):
    """The same work on several things at once; what each one needs is already there (fork)."""
    import multiprocessing as mp
    with mp.get_context("fork").Pool(hands) as pool:
        return pool.map(what, jobs)


def _look(j):
    p, idx, w, t, poses, eye, rays, both, hide = _SCENE
    return seen(p, idx, w, t, poses[j::4], eye, rays, both, hide)


def near(s, much=1.0, rays=40, say=print):
    """The figure for close by. p, idx, w: points; t: triangles, their front outside; part, name, isle: of each triangle; ids: which point of the whole figure each one is."""
    global _SCENE
    n = s.n
    t, name = s.thinner(much)
    ids, back = np.unique(t, return_inverse=True)
    t = back.reshape(-1, 3)
    p, idx, w = s.p[ids], s.idx[ids], s.w[ids]
    P, T, N, I, lay = ribbons(s, much)
    ribbon, lay = np.r_[np.zeros(len(t), bool), np.ones(len(T), bool)], np.r_[np.zeros((len(p), 2)), lay]
    t, name = np.concatenate([t, T + len(p)]), np.concatenate([name, N])
    p, idx, w, ids = np.concatenate([p, P]), np.concatenate([idx, s.idx[I]]), np.concatenate([w, s.w[I]]), np.concatenate([ids, I])
    for k, nm in enumerate(s.names):
        if nm in SLEEVES[s.who]:
            rows = s.t[s.name == k]
            on = np.unique(rows)
            sizes = np.bincount(s.isle[on])
            on = on[s.isle[on] == sizes.argmax()]
            q, f = sleeve(s.p[on].astype(float))
            from scipy.spatial import cKDTree
            as_ = on[cKDTree(s.p[on]).query(q)[1]]                             # each goes with the point nearest to it
            t, name = np.concatenate([t, f + len(p)]), np.concatenate([name, np.full(len(f), k)])
            p, idx, w, ids = np.concatenate([p, q.astype(np.float32)]), np.concatenate([idx, s.idx[as_]]), np.concatenate([w, s.w[as_]]), np.concatenate([ids, as_])
            ribbon, lay = np.r_[ribbon, np.zeros(len(f), bool)], np.r_[lay, np.zeros((len(q), 2))]
            _over(s, p, ids, q)
    isle = islands(len(p), t)[t[:, 0]]
    whole = len(t)
    # closed shapes are turned inside in when their volume is negative; for the others, light tells
    a, b, c = p[t[:, 0]].astype(float), p[t[:, 1]].astype(float), p[t[:, 2]].astype(float)
    count = isle.max() + 1
    mid = np.stack([np.bincount(isle, ((a + b + c) / 3)[:, k], count) for k in range(3)], 1) / np.maximum(np.bincount(isle, minlength=count), 1)[:, None]
    m = mid[isle]
    vol = np.bincount(isle, np.einsum("ij,ij->i", a - m, np.cross(b - m, c - m)) / 6, count)
    e = np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1)
    of = np.tile(isle, 3)
    _, inv, many = np.unique(e, axis=0, return_inverse=True, return_counts=True)
    open_ = np.bincount(of, many[inv.ravel()] == 1, count) > np.maximum(3, 0.002 * np.bincount(of, minlength=count))      # a cloth has a rim, a lame has none
    flip = (~open_ & (vol < 0))[isle]
    t[flip] = t[flip][:, ::-1]
    parts = s.whose[s.owner[ids[t[:, 0]]]]
    head = n.bones["head"]
    eye = (n.names.index("head"), head[1] + (0, -0.11, 0.075))                  # as in the game (EYES.over)
    neck = n.bones["neck"][1][2] - 0.03
    high = p[t][..., 2].min(1) > neck
    hide = high | (parts == PARTS.index("Cloak"))
    _SCENE = (p, idx, w, t, attitudes(n), eye, rays, open_[isle], hide)
    hits = sum(crowd(_look, range(4)))
    front, behind = hits[:, 0], hits[:, 1]
    # open sheets: the side that is seen is the front; seen from both, they are drawn twice
    turn, twice = np.zeros(len(t), bool), np.zeros(len(t), bool)
    area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
    F, K = np.bincount(isle, area * (front > 1), count), np.bincount(isle, area * (behind > 1), count)
    wrong, both = open_ & (K > 1.5 * F) & (F < 0.12 * K), open_ & (np.minimum(F, K) >= 0.12 * np.maximum(F, K)) & (np.maximum(F, K) > 0)
    turn = wrong[isle]
    t[turn] = t[turn][:, ::-1]
    turned = np.unique(s.isle[ids[t[(flip ^ turn) & ~ribbon, 0]]])                         # what was inside out in the full figure too
    tongues = np.isin(s.name, [k for k, nm in enumerate(s.names) if nm in STRIPS])
    if tongues.any():                                                          # each is closed in the full figure: its volume tells
        q, of = s.t[tongues], s.isle[s.t[tongues][:, 0]]
        many = np.maximum(np.bincount(of), 1)
        c = np.stack([np.bincount(of, s.p[q].astype(float).mean(1)[:, k]) for k in range(3)], 1) / many[:, None]
        a, b, d = (s.p[q[:, k]] - c[of] for k in range(3))
        turned = np.union1d(turned, np.flatnonzero(np.bincount(of, np.einsum("ij,ij->i", a, np.cross(b, d))) < 0))
    front = np.where(turn, behind, front)
    see = np.where(both[isle], np.maximum(front, behind), front) > 1
    # and whatever touches what is seen: movements that nobody has thought of
    again = np.zeros(len(p), np.int32)
    np.add.at(again, t[see], 1)
    see |= (again[t] > 0).sum(1) == 3
    see[ribbon] = see[ribbon].reshape(-1, 2).any(1).repeat(2)
    say(f"{s.who}: {whole} triangles, {int(see.sum())} are ever seen; {int(open_.sum())} open sheets of {count}, {int(wrong.sum())} turned, {int(both.sum())} seen from both sides")
    q = dict(p=p, idx=idx, w=w, t=t[see], part=parts[see], name=name[see], two=both[isle][see], names=s.names, ids=ids, turned=turned, ribbon=ribbon[see], lay=lay)
    q["inner"], q["isle"] = _within(s, q), s.isle[ids]                         # isle: of each point, in the full figure
    return _lined(s.who, q)


def _lined(who, q, gap=0.0012):
    """The two sides of such a cloth, each drawn for itself, with its own place in the pictures: with one place for both, the shade of the hat was as bright as the back of the veil."""
    m = np.isin(q["name"], [k for k, nm in enumerate(q["names"]) if nm in LINED[who]])
    if not m.any():
        return q
    on, t = np.unique(q["t"][m], return_inverse=True)
    n = smooth_normals(q["p"].astype(float), q["t"][m])[on]
    q["two"] = q["two"] & ~m
    first = len(q["p"])
    for k in ("idx", "w", "ids", "lay", "isle"):
        q[k] = np.concatenate([q[k], q[k][on]])
    q["p"] = np.concatenate([q["p"], (q["p"][on] - gap * n).astype(q["p"].dtype)])
    q["t"] = np.concatenate([q["t"], (first + t.reshape(-1, 3)[:, ::-1]).astype(q["t"].dtype)])
    for k in ("part", "name", "two", "ribbon"):
        q[k] = np.concatenate([q[k], q[k][m]])
    q["inner"] = np.r_[q["inner"], np.ones(int(m.sum()), bool)]
    return q


def open_air(p, n, scene_p, scene_t, far, rays=24):
    """What part of the half of the sky over each point nothing hides within `far` metres, 0..1."""
    global _AIR
    _AIR = (np.asarray(p, np.float32), np.asarray(n, np.float32), np.asarray(scene_p, np.float32), np.asarray(scene_t, np.int32), far, rays)
    cut = np.array_split(np.arange(len(p)), 16)
    return np.concatenate(crowd(_air, cut))


def _air(rows):
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    p, n, sp, st, far, rays = _AIR
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, sp, st)
    g = np.random.default_rng(int(rows[0]))
    d = directions(rays * 2)
    out = np.zeros(len(rows))
    o = p[rows] + n[rows] * 3e-4
    turn = g.integers(0, len(d), len(rows))
    total = np.zeros(len(rows))
    for k in range(len(d)):
        v = d[(turn + k) % len(d)]
        c = (v * n[rows]).sum(1)
        ok = np.flatnonzero(c > 0.02)
        r = np.asarray(scene.run(o[ok], v[ok], dists=np.full(len(ok), far, np.float32), query="OCCLUDED"))
        out[ok] += np.where(r < 0, c[ok], 0)
        total[ok] += c[ok]
    return (out / np.maximum(total, 1e-9)).astype(np.float32)


# ------------------------------------------------------------- open air ---
STANDS = (("idle", 0.0, 2.0), ("walk", 0.0, 1.0), ("walk", 0.5, 1.0), ("run", 0.25, 0.5), ("gather", 0.5, 1.0), ("hang", 0.0, 0.5))    # where, and how much it counts


@numba.njit(cache=True)
def _drawn(uv, side, wide):
    """Which triangle each point of the picture is of (-1: none), and where in it. uv: from 0 to side, y down. wide: as far outside its edges, in points."""
    who, at, best = np.full((side, side), -1, np.int32), np.zeros((side, side, 2), np.float32), np.full((side, side), -1e9, np.float32)
    for k in range(len(uv)):
        (ax, ay), (bx, by), (cx, cy) = uv[k, 0], uv[k, 1], uv[k, 2]
        d = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        if abs(d) < 1e-9:
            continue
        la, lb, lc = np.hypot(cx - bx, cy - by) / abs(d), np.hypot(ax - cx, ay - cy) / abs(d), np.hypot(bx - ax, by - ay) / abs(d)
        for y in range(max(int(min(ay, by, cy) - wide), 0), min(int(max(ay, by, cy) + wide) + 1, side)):
            for x in range(max(int(min(ax, bx, cx) - wide), 0), min(int(max(ax, bx, cx) + wide) + 1, side)):
                px, py = x + 0.5, y + 0.5
                b = ((px - ax) * (cy - ay) - (cx - ax) * (py - ay)) / d
                c = ((bx - ax) * (py - ay) - (px - ax) * (by - ay)) / d
                far = min((1 - b - c) / la, b / lb, c / lc)                    # how far inside, in points
                if far > -wide and far > best[y, x]:
                    best[y, x], who[y, x] = far, k
                    b, c = min(max(b, 0.0), 1.0), min(max(c, 0.0), 1.0)
                    if b + c > 1:
                        b, c = b / (b + c), c / (b + c)
                    at[y, x, 0], at[y, x, 1] = b, c
    return who, at


def lit(n, mesh, pictures, far=0.40, rays=20, say=None):
    """How much of the sky each point of each picture sees, 0..1, as they stand, walk and kneel: no lame uncovers a black one as they move.
    mesh: p, idx, w, t (the whole figure, which hides). pictures: {name: (rows of t, uv of these from 0 to 1, side, normals of their corners, both sides)}."""
    global _LIT
    p, idx, w, t = mesh
    stands = []
    for act, share, much in STANDS:
        m = NM.Moves(n, act)
        time = share * m.long
        T = turns(n, m.at(time), m.holds(time) if m.carry and act != "gather" else None, act == "gather")
        stands.append((laid(p, idx, w, T).astype(np.float32), np.einsum("nk,nkij->nij", w, T[idx][..., :3].astype(np.float32)).astype(np.float32), much))
    out = {}
    for name, (rows, uv, side, normal, both) in pictures.items():
        q = np.stack([uv[..., 0] * side, (1 - uv[..., 1]) * side], -1)
        who, at = _drawn(q.astype(np.float64), side, 1.5)
        y, x = np.nonzero(who >= 0)
        k = who[y, x]
        b = np.c_[1 - at[y, x].sum(1), at[y, x]].astype(np.float32)
        _LIT = (stands, t, t[rows][k], b, normal[k].astype(np.float32), np.asarray(both)[k], far, rays)
        order = np.array_split(np.arange(len(k)), 24)
        a = np.zeros((side, side), np.float32)
        a[y, x] = np.concatenate(crowd(_lit, order))
        out[name] = np.where(who >= 0, a, np.nan)
        if say:
            say(f"  light in {name}: {len(k)} points, {a[y, x].mean():.2f} open")
    return out


def _lit(cut):
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    stands, t, corners, b, normal, both, far, rays = _LIT
    c, b, normal, both = corners[cut], b[cut], normal[cut], both[cut]
    g = np.random.default_rng(int(cut[0]) + 1)
    total, out = 0.0, np.zeros(len(cut), np.float32)
    for v, A, much in stands:
        scene = rtcore_scene.EmbreeScene()
        TriangleMesh(scene, v, t.astype(np.int32))
        p = np.einsum("nk,nkj->nj", b, v[c])
        m = np.einsum("nk,nkij,nkj->ni", b, A[c], normal)
        m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
        sides = [_sky(scene, p, m, far, rays, g)]
        if both.any():
            back = np.zeros(len(cut), np.float32)
            back[both] = _sky(scene, p[both], -m[both], far, rays, g)
            sides.append(back)
        out += much * np.max(sides, 0)
        total += much
    return out / total


def _sky(scene, p, m, far, rays, g):
    """Rays spread as the light that falls on a surface; what they meet hides less when it is far."""
    x = np.cross(m, np.where(np.abs(m[:, 2:]) < 0.9, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]])))
    x /= np.maximum(np.linalg.norm(x, axis=1, keepdims=True), 1e-9)
    y = np.cross(m, x)
    o, turn, shift = (p + m * 6e-4).astype(np.float32), g.random(len(p)) * 2 * np.pi, g.random(len(p))
    out = np.zeros(len(p), np.float32)
    for k in range(rays):
        u = (k + shift) / rays
        a, r = turn + 2.399963 * k, np.sqrt(u)
        d = (np.cos(a) * r)[:, None] * x + (np.sin(a) * r)[:, None] * y + np.sqrt(np.maximum(1 - u, 0))[:, None] * m
        met = np.asarray(scene.run(o, d.astype(np.float32), dists=np.full(len(o), far, np.float32), query="DISTANCE"))
        out += np.minimum(met / far, 1.0)
    return out / rays


def bounced(open_, colour):
    """What light finds its way into a fold all the same, from one side to the other: more of it in what is pale (Jimenez and others, 2016)."""
    a, b, c = 2.0404 * colour - 0.3324, -4.7951 * colour + 0.6417, 2.7552 * colour + 0.6903
    o = open_[..., None]
    return np.clip(np.maximum(o, ((o * a + b) * o + c) * o), 0, 1)
