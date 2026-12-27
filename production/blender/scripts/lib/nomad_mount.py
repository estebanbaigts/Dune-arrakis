"""The nomads mounted on their skeleton: dressed as they stand at rest, every piece bound to bones, and made to move.

    n = mounted("spires")          n.pieces (as nomad_body.Body keeps them), n.bind (four bones and weights for each point), n.bones
    moves = Moves(n, "walk")       moves.at(seconds) -> the turn and shift of every bone
    n.posed(i, moves_at)           the points of piece i there

What is hard follows one bone (a lame of a tail: one mix, the same for all of it). What is soft follows the body; what hangs below the hips is shared
between the hips and the thighs. What is held (a staff) stays upright in the hollow of the hand."""
from __future__ import annotations

import hashlib
import inspect
import pickle
from pathlib import Path

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import fremen_moves as M
import human as H
import nomad_gather as G
import nomad_body as NB
import nomad_rig as R
import nomad_shapes as S

CACHE = Path(__file__).resolve().parents[2] / "cache" / "nomads"
ramp = NB.ramp
CARRY = dict(spires="R", voiles="R", muets=None)
HELD = dict(spires=("Staff", "Ear", "Tip"))


def _dressed(who):
    NB.REST = True
    src = "".join((Path(__file__).parent / f).read_text() for f in ("nomad_shapes.py", "nomad_body.py"))
    f = CACHE / f"rest_{who}_{hashlib.sha1(src.encode()).hexdigest()[:10]}.pickle"
    if f.exists():
        return pickle.loads(f.read_bytes())
    o = getattr(S, who)()
    if o.cloths:
        o.settle(56, ((0, 0, 0), 0.0), 5)
    if getattr(o, "after", None):
        o.after()
    b = o.b
    keep = dict(pieces=o.pieces, at=o.o, p=o.p, W=b.W.astype(np.float32), names=list(b.names), size=o.h.size, bones=R.skeleton(o.h))
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(pickle.dumps(keep, 5))
    return keep


class mounted:
    def __init__(self, who):
        d = _dressed(who)
        self.who, self.pieces = who, d["pieces"]
        if who == "spires":                                                        # loose cloth between lames crumples as soon as they part: the close suit under it stays
            self.pieces = [q for q in self.pieces if q[0].split("_")[0] not in ("Trousers", "Sleeve")]
            self.pieces = [self._smooth(q) if q[0].split("_")[0] in ("Under", "Boot") else q for q in self.pieces]
        self.bones = {n: (q, a - d["at"], b - d["at"]) for n, (q, a, b) in d["bones"].items()}
        self.hangers = {}
        if who == "muets":                                                         # what hangs from an arm goes with a bone that stays upright
            for s in "LR":
                for q in ("upperarm", "forearm"):
                    _, a, b = self.bones[f"{q}.{s}"]
                    c = (a + b) / 2
                    self.hangers[f"hang_{q}.{s}"] = f"{q}.{s}"
                    self.bones[f"hang_{q}.{s}"] = (f"{q}.{s}", c, c - (0, 0, 0.2))
                _, a, b = self.bones[f"thigh.{s}"]                                  # the coat on a leg: with the thigh, but not when one sits
                self.bones[f"skirt.{s}"] = (f"thigh.{s}", a, b)
        self.names = list(self.bones)
        self.k = d["size"] / 1.80
        self.tree = cKDTree(d["p"])
        W = np.zeros((len(d["p"]), len(self.names)), np.float32)
        for i, n in enumerate(d["names"]):
            W[:, self.names.index(n)] = d["W"][:, i]
        self.W = W
        sock = {e: self.bones[f"socket.{e}"][1] for e in "LR"}
        self.sock = sock[CARRY[who] or "R"]
        if who == "muets":
            self.pieces = [self._slim(q) if q[0].split("_")[0] == "Robe" else q for q in self.pieces]
        self._bare()
        self.pieces.append(self._pouch())
        self.bind = [self._bind(p) for p in self.pieces]

    def _pouch(self):
        """The pouch for the ember, on the left of the belt, over whatever is worn there."""
        hip = self.bones["thigh.L"][1][2]
        x, z = 0.14, hip - 0.02
        front = [q[2] for q in self.pieces if q[0].split("_")[0] not in ("Staff", "Line", "Lace", "Sail", "Rib", "Glove", "Hand", "Finger", "Gauntlet")]
        p = np.concatenate(front)
        near = p[(np.abs(p[:, 0] - x) < 0.05) & (np.abs(p[:, 2] - z) < 0.07)]
        y = float(near[:, 1].min()) - 0.024
        self.pouch = np.array([x, y, z + 0.035])                                   # its mouth
        n, m = 40, 24
        a, v = np.meshgrid(np.linspace(0, 2 * np.pi, n, endpoint=False), np.linspace(0, 1, m))
        r = np.sin(np.pi * np.clip(v * 0.80, 0, 1)) ** 0.6 * (1 - 0.30 * ramp(v, 0.6, 0.85)) + 0.18 * ramp(v, 0.88, 1.0)
        r = r * (1 + 0.06 * np.sin(9 * a) * ramp(v, 0.55, 1.0))
        P = np.stack([x + 0.052 * r * np.cos(a), y + 0.030 * r * np.sin(a), z - 0.085 + 0.12 * v], -1).reshape(-1, 3)
        i = np.arange(n * m).reshape(m, n)
        f = np.stack([i[:-1], np.roll(i[:-1], -1, 1), np.roll(i[1:], -1, 1), i[1:]], -1).reshape(-1, 4)
        return ("Pouch", "hide", P, f, P.copy(), dict(edge=np.zeros(len(P)), tone=np.full(len(P), 0.45)))

    @staticmethod
    def _smooth(q, inside=0.008):
        """The suit as it was before it was pressed in behind the lames (dressed still, those hollows open as soon as one bends), a little drawn in."""
        p = q[4] + np.median(q[2] - q[4], 0)
        return (*q[:2], p - NB.V.normals(p, q[3]) * inside, *q[3:])

    def _slim(self, q, much=0.16):
        """Under the coat the robe is drawn in below the hips: the legs no longer push it out through the tongues as they walk."""
        p = q[2].copy()
        hip = self.bones["thigh.L"][1][2]
        k = ramp((hip - p[:, 2]) / 0.45, 0, 1)[:, None]
        p[:, :2] -= (p[:, :2] - self.bones["hips"][1][:2]) * much * k
        top = ramp((p[:, 2] - self.bones["chest"][1][2]) / 0.14, 0, 1)[:, None]       # and at the shoulders, under the collar, where it showed
        p[:, :2] -= (p[:, :2] - self.bones["chest"][1][:2]) * 0.20 * top
        return (*q[:2], p, *q[3:])

    def _bare(self, near=0.025):
        """What is under a garment is taken away: two cloths one against the other cross as soon as one moves."""
        cover = [q[2] for q in self.pieces if q[0].split("_")[0] in ("Trousers", "Jacket", "Sleeve") and q[1] not in ("bronze", "steel", "metal", "horn")]
        if not cover:
            return
        tree = cKDTree(np.concatenate(cover))
        for i, q in enumerate(self.pieces):
            if q[0].split("_")[0] == "Under":
                p, f = q[2], q[3]
                hid = tree.query(p, distance_upper_bound=near)[0] < near
                edge = np.zeros(len(p), bool)
                edge[f[~hid[f].all(1)]] = True                                      # the last row stays, under the hem
                self.pieces[i] = (*q[:3], f[~(hid[f] & ~edge[f]).all(1)], *q[4:])

    @staticmethod
    def _roots(piece):
        """For each point of a fringe, the highest point of its strip: the strip hangs from there."""
        p, f = piece[2], piece[3]
        a = f.ravel()
        b = np.roll(f, 1, 1).ravel()
        _, label = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (len(p), len(p))), directed=False)
        order = np.lexsort((-p[:, 2], label))
        top = order[np.r_[True, np.diff(label[order]) > 0]]
        return top[label]

    # ------------------------------------------------------------ weights ---
    def _col(self, n):
        return self.names.index(n)

    def _skin(self, p, without=()):
        """What the body under a point follows."""
        d, i = self.tree.query(p, 4)
        w = 1 / np.maximum(d, 1e-4) ** 2
        W = np.einsum("ij,ijk->ik", w / w.sum(1, keepdims=True), self.W[i])
        for j, n in enumerate(self.names):
            if n.startswith(without) and without:
                W[:, j] = 0
        W[W.sum(1) < 1e-6, self._col("chest")] = 1
        W /= W.sum(1, keepdims=True)
        return R.shared(p, W, self.bones, self.k)

    def _skirt(self, p, W, much=0.85):
        """Below the hips, what hangs goes with the hips and, lower, more and more with the thigh of its side."""
        hip = self.bones["thigh.L"][1][2]
        low = ramp((hip + 0.06 - p[:, 2]) / 0.30, 0, 1)
        thigh = much * ramp((hip + 0.02 - p[:, 2]) / 0.40, 0, 1)
        left = ramp(p[:, 0], -0.09, 0.09)
        G = np.zeros_like(W)
        G[:, self._col("hips")] = 1 - thigh
        G[:, self._col("thigh.L")] = thigh * left
        G[:, self._col("thigh.R")] = thigh * (1 - left)
        return W * (1 - low[:, None]) + G * low[:, None]

    def _nearest(self, c, bones):
        def far(n):
            _, a, b = self.bones[n]
            t = np.clip((c - a) @ (b - a) / ((b - a) @ (b - a)), 0, 1)
            return np.linalg.norm(c - a - t * (b - a))
        return min(bones, key=far)

    def _one(self, p, bone):
        W = np.zeros((len(p), len(self.names)), np.float32)
        W[:, self._col(bone)] = 1
        return W

    def _bind(self, piece):
        name, mat, p = piece[0], piece[1], piece[2].astype(float)
        base, who, c = name.split("_")[0], self.who, p.mean(0)
        s = "L" if c[0] > 0 else "R"
        arm = ("upperarm", "forearm", "hand", "wristtwist", "elbow", "finger", "thumb", "clavicle")
        if name == "Fringe":                                                      # the whole strip hangs from where its root is
            top = p[self._roots(piece)]
            c = np.stack([self.bones[h][1] for h in self.hangers])
            near = np.linalg.norm(top[:, None] - c[None], axis=2).argmin(1)
            W = np.zeros((len(p), len(self.names)), np.float32)
            W[np.arange(len(p)), np.array([self._col(h) for h in self.hangers])[near]] = 1
            i = np.argpartition(-W, 4, 1)[:, :4]
            w = np.take_along_axis(W, i, 1)
            return i.astype(np.int16), (w / w.sum(1, keepdims=True)).astype(np.float32)
        W = None
        if name == "Pouch":
            W = self._one(p, "hips")
        elif who in HELD and (base in HELD[who] or name.startswith("Ear")):
            W = self._one(p, "held")
        elif who == "spires":
            rule = dict(Helm=["head"], Glass=["head"], Crest=["head"], Ammonite=[f"pauldron.{s}"], Lance=[f"pauldron.{s}"], Trunk=["spine1", "spine2", "chest"], Vambrace=[f"forearm.{s}", f"wristtwist.{s}"],
                        Rerebrace=[f"upperarm.{s}"], Elbow=[f"elbow.{s}"], Knee=[f"knee.{s}"], Greave=[f"shin.{s}"], Sole=[f"foot.{s}"], Claw=[f"toe.{s}"], Toe=[f"foot.{s}", f"toe.{s}"],
                        Gauntlet=[f"hand.{s}"], Collar=["neck", "chest"], Buckle=["hips", "spine1"], Finger=[f"finger{i}{k}.{s}" for i in range(1, 6) for k in (1, 2, 3)])
            if base == "Lance" and c[2] > self.bones["head"][1][2] + 0.1 and abs(c[0]) < 0.1:
                W = self._one(p, "head")
            elif base in rule:
                W = self._one(p, self._nearest(c, rule[base]))
            elif base == "Robe":
                W = self._skirt(p, self._one(p, "hips"), 0.8)                       # its own shape, not the folds of the body under it
            elif base == "Tail":
                m = c[None]
                W = np.repeat(self._skirt(m, self._skin(m, arm)), len(p), 0)
        elif who == "voiles":
            if base in ("Plank", "Keel", "Rim", "Lashing", "Cap", "Cord", "Bead", "Nape", "Eye", "Face"):
                W = self._one(p, "head") if base != "Face" else None
            elif base in ("Rib", "Knuckle", "Tip", "Lace", "Sail", "Hub", "Backplate", "Arm") or name.startswith("Sleeve_Ring"):
                W = self._one(p, "chest")
            elif base in ("Web", "Bone"):
                W = self._one(p, f"foot.{s}")
            elif base == "Line":                                                   # from the hand to the last rib
                hand, chest = self.bones["socket.R"][1], self.bones["chest"][1]
                a = np.linalg.norm(p - hand, axis=1)
                t = ramp(a / 0.6, 0, 1)[:, None]
                W = self._one(p, "hand.R") * (1 - t) + self._one(p, "chest") * t
            elif base in ("Skirt", "Sash", "Trousers") and base != "Trousers":
                W = self._skirt(p, self._skin(p, arm))
        elif who == "muets":
            if base in ("Mirror", "Mane"):
                W = self._one(p, "head")
            elif base == "Collar":
                W = self._one(p, "chest")
            elif base == "Sole":
                W = self._one(p, f"foot.{s}")
            elif base in ("Coat", "Robe"):
                W = self._skirt(p, self._skin(p, arm), 0.75 if base == "Coat" else 0.45)
                if base == "Coat":
                    for s_ in "LR":
                        W[:, self._col(f"skirt.{s_}")] += W[:, self._col(f"thigh.{s_}")]
                        W[:, self._col(f"thigh.{s_}")] = 0
        if W is None:
            W = self._skin(p)
        i = np.argpartition(-W, 4, 1)[:, :4]
        w = np.take_along_axis(W, i, 1)
        return i.astype(np.int16), (w / w.sum(1, keepdims=True)).astype(np.float32)

    # ------------------------------------------------------------- moving ---
    def posed(self, i, mv, upright=None, planted=False, seated=False):
        p = self.pieces[i][2]
        (idx, w) = self.bind[i]
        if self.names[idx[0, np.argmax(w[0])]] == "held":
            e = CARRY[self.who]
            M_, t = mv[f"socket.{e}"]
            at = M_ @ self.sock + t
            if planted:
                at = np.array([at[0], at[1], self.sock[2]])                        # it stays in the sand: the hand slides on it
            return (p - self.sock) @ (np.eye(3) if upright is None else upright).T + at
        T = np.stack([np.concatenate([mv[n][0], mv[n][1][:, None]], 1) for n in self.names]).astype(np.float32)
        A = np.einsum("nk,nkij->nij", w, T[idx])
        q = np.einsum("nij,nj->ni", A[..., :3], p) + A[..., 3]
        return q

    def hang(self, mv, seated):
        """The helpers of what hangs: moved by the arm, turned only as the hips are."""
        if not self.hangers:
            return mv
        h = mv["hips"][0]
        yaw = H.about((0, 0, 1), np.arctan2(h[1, 0], h[0, 0]))
        for n, of in self.hangers.items():
            c = self.bones[n][1]
            mv[n] = (yaw, mv[of][0] @ c + mv[of][1] - yaw @ c)
        if seated:
            for s in "LR":
                c = self.bones[f"skirt.{s}"][1]
                mv[f"skirt.{s}"] = (yaw, mv[f"thigh.{s}"][0] @ c + mv[f"thigh.{s}"][1] - yaw @ c)
        return mv


class _Rig:
    def __init__(self, bones):
        self.bones = bones


class Moves(M.Play):
    """The movements of the game (fremen_moves) with the whole skeleton and real hands, and `gather`: down on the heels, a handful, up again."""

    def __init__(self, n, act):
        self.n = n
        super().__init__(_Rig(n.bones), "sentinel", "idle" if act == "gather" else act)
        self.carry = CARRY[n.who] or ""
        if act == "gather":
            self.act, self.long = "gather", G.LONG

    def turns(self, aims, twists, root, grip):
        spins = {}
        for e, m in grip.items():
            pose = R.hand(self.b, e, "staff") if e == self.carry else R.between(self.b, e, "open", "rope" if m > 0.9 else "rest" if m < 0.6 else "handful", 1.0)
            spins.update(pose)
        twists = dict(twists)
        e = self.carry
        if e and f"hand.{e}" in aims:                                                # the stick stands: the hand turns about itself
            twists.pop(f"hand.{e}", None)
            mv = R.turns(self.b, aims, twists, root, spins)
            _, a, b = self.b[f"hand.{e}"]
            d = R.unit(mv[f"hand.{e}"][0] @ (b - a))
            axis = R.unit(mv[f"hand.{e}"][0] @ (self.b[f"socket.{e}"][2] - self.b[f"socket.{e}"][1]))
            u, z = axis - d * (axis @ d), np.array([0, 0, 1.0]) - d * d[2]
            twists[f"hand.{e}"] = np.degrees(np.arctan2(np.cross(u, z) @ d, u @ z))
        return R.turns(self.b, aims, twists, root, spins)

    def holds(self, time):
        """Running, the stick leans less than the old staff did and its foot goes wide: it is longer, and there is armour to clear."""
        if self.act != "run":
            return super().holds(time)
        return H.about((0, 1, 0), 0.22) @ H.about((1, 0, 0), 0.50 + 0.05 * np.sin(2 * np.pi * time / self.long))

    @property
    def stowed(self):
        """What is held is put away (the game shows none of it then)."""
        return self.act in ("hang", "ride", "fall", "pilot")

    def at(self, time):
        mv = super().at(time) if self.act != "gather" else G.pose(self, time)
        return self.n.hang(mv, self.act == "pilot")
