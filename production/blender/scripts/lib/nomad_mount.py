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
        self.names = list(self.bones)
        self.k = d["size"] / 1.80
        self.tree = cKDTree(d["p"])
        W = np.zeros((len(d["p"]), len(self.names)), np.float32)
        for i, n in enumerate(d["names"]):
            W[:, self.names.index(n)] = d["W"][:, i]
        self.W = W
        sock = {e: self.bones[f"socket.{e}"][1] for e in "LR"}
        self.sock = sock[CARRY[who] or "R"]
        self._bare()
        self.roots = {i: self._roots(q) for i, q in enumerate(self.pieces) if q[0] == "Fringe"}
        self.bind = [self._bind(p) for p in self.pieces]

    @staticmethod
    def _smooth(q, inside=0.008):
        """The suit as it was before it was pressed in behind the lames (dressed still, those hollows open as soon as one bends), a little drawn in."""
        p = q[4] + np.median(q[2] - q[4], 0)
        return (*q[:2], p - NB.V.normals(p, q[3]) * inside, *q[3:])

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
        if name == "Fringe":
            p = p[self._roots(piece)]                                               # the whole strip goes with the root
        W = None
        if who in HELD and (base in HELD[who] or name.startswith("Ear")):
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
        if W is None:
            W = self._skin(p)
        i = np.argpartition(-W, 4, 1)[:, :4]
        w = np.take_along_axis(W, i, 1)
        return i.astype(np.int16), (w / w.sum(1, keepdims=True)).astype(np.float32)

    # ------------------------------------------------------------- moving ---
    def posed(self, i, mv, upright=None):
        p = self.pieces[i][2]
        (idx, w) = self.bind[i]
        if self.names[idx[0, np.argmax(w[0])]] == "held":
            e = CARRY[self.who]
            M_, t = mv[f"socket.{e}"]
            return (p - self.sock) @ (np.eye(3) if upright is None else upright).T + (M_ @ self.sock + t)
        T = np.stack([np.concatenate([mv[n][0], mv[n][1][:, None]], 1) for n in self.names]).astype(np.float32)
        A = np.einsum("nk,nkij->nij", w, T[idx])
        if i in self.roots:                                                        # it hangs straight down, turned as the hips are
            r = self.roots[i]
            h = mv["hips"][0]
            yaw = H.about((0, 0, 1), np.arctan2(h[1, 0], h[0, 0]))
            return np.einsum("nij,nj->ni", A[r, :, :3], p[r]) + A[r, :, 3] + (p - p[r]) @ yaw.T
        return np.einsum("nij,nj->ni", A[..., :3], p) + A[..., 3]


class _Rig:
    def __init__(self, bones):
        self.bones = bones


class Moves(M.Play):
    """The movements of the game (fremen_moves) with the whole skeleton and real hands, and `gather`: down on the heels, a handful, up again."""

    def __init__(self, n, act):
        self.n = n
        super().__init__(_Rig(n.bones), "sentinel", "idle" if act == "gather" else act)
        self.carry = CARRY[n.who] or ""
        self.hands = None
        if act == "gather":
            self.act, self.long = "gather", 4.0

    def turns(self, aims, twists, root, grip):
        spins = {}
        for e, m in grip.items():
            pose = (self.hands or {}).get(e)
            if pose is None:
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

    def at(self, time):
        if self.act != "gather":
            return super().at(time)
        t = time % self.long
        down = float(M.ease(t / 1.1) * (1 - M.ease((t - 2.9) / 1.0)))
        take = float(np.clip((t - 1.3) / 1.0, 0, 1))
        mix = lambda a, b, k=down: tuple(np.add(a, np.multiply(np.subtract(b, a), k)))
        R0, c = np.eye(3), np.array([0.0, self.b["hips"][1][1], self.up])
        c = c + (0.0, 0.13 * down, -0.50 * down)
        aims, twists = {}, {}
        for s, ball, out in (("L", (0.14, -0.20), 14), ("R", (-0.16, 0.04), 24)):
            self._leg(aims, s, c, R0, np.array([ball[0], ball[1] + self.b["hips"][1][1], self.sole[s] + (0.03 * down if s == "R" else 0)]), 30 * down if s == "R" else 0, out, knee=(0.35, -1.0, 0.1))
        aims.update({"spine1": mix((0, 0, 1), (0, -0.45, 1)), "spine2": mix((0.02, -0.03, 1), (0.05, -0.75, 1)), "chest": mix((0.01, -0.03, 1), (0.08, -0.85, 0.8)), "neck": mix((0, -0.16, 1), (0, -0.7, 1)), "head": mix((0.02, -0.07, 1), (0.08, -0.65, 0.8))})
        aims["upperarm.L"], aims["forearm.L"], aims["hand.L"] = mix((0.24, 0.02, -1), (0.12, -0.55, -0.9)), mix((0.04, -0.34, -1), (-0.06, -0.55, -0.85)), mix((0, -0.30, -1), (-0.04, -0.9, -0.45))
        if self.carry == "R":
            aims["upperarm.R"], aims["forearm.R"], aims["hand.R"] = mix((-0.46, -0.34, -0.90), (-0.60, -0.45, -0.60)), mix((-0.08, -0.92, 0.30), (-0.05, -1.0, 0.15)), (0.10, -0.85, 0.40)
        else:
            aims["upperarm.R"], aims["forearm.R"], aims["hand.R"] = mix((-0.24, 0.02, -1), (-0.30, -0.55, -0.8)), mix((-0.04, -0.34, -1), (0.15, -0.75, -0.55)), mix((0, -0.3, -1), (0.2, -0.8, -0.5))
        left = R.between(self.b, "L", "rest", "open", down) if t < 1.3 else R.between(self.b, "L", "open", "handful", take)
        self.hands = dict(L=left)
        mv = self.turns(aims, twists, (R0, c), dict(L=0.5, R=0.4))
        self.hands = None
        return mv
