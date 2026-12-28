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
from scipy import ndimage as ndi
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
EVEN = ("Sash", "Jacket", "Trousers", "Band", "Boot", "Belt")                       # cloths cut out of the body: their borders went up and down in steps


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
        if who == "spires":
            self.pieces = [self._knees(q) if q[0].split("_")[0] == "Under" else self._hem(q) if q[0] == "Robe" else q for q in self.pieces]
            self._clear()
        if who == "voiles":
            self.pieces = [q for q in self.pieces if q[0] != "Skirt"]                # the wide trousers hid it, but for a few folds that came through them
            self.pieces = [(*q[:3], q[3][~((q[2][:, 2] > 0.40) & (q[2][:, 2] < 0.75))[q[3]].all(1)], *q[4:]) if q[0] == "Band" else q for q in self.pieces]      # nor the windings of the leg, at the knee
            self._waist()
        if who == "muets":
            self.pieces = [self._slim(q) if q[0].split("_")[0] == "Robe" else self._aside(q) if q[0] == "Coat" else q for q in self.pieces]
            self.pieces.append(self._yoke())
            self.pieces.append(self._hood())
        self._bare()
        self.pieces = [self._even(q) if q[0] in EVEN else q for q in self.pieces]
        self.pieces.append(self._pouch())
        self.bind = [self._bind(p, self._whole(i)) for i, p in enumerate(self.pieces)]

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

    def _yoke(self, gap=0.0185):
        """More tongues, whose roots are hidden by the collar: arms down, the ones of the coat start too low and the suit showed between them and the collar."""
        cy, around = -0.10, np.linspace(0, 2 * np.pi, 145)[:-1]
        of = {k: np.concatenate([q[2] for q in self.pieces if q[0] == k]).astype(float) for k in ("Collar", "Under", "Coat")}
        rim = of["Collar"][:, 2].min()

        def reach(p, z, high):
            """How far it goes from the axis at that height, by angle."""
            q = p[np.abs(p[:, 2] - z) < high] - (0, cy, 0)
            a, r = np.arctan2(q[:, 0], -q[:, 1]) % (2 * np.pi), np.hypot(q[:, 0], q[:, 1])
            i = np.round(a / (2 * np.pi) * 144).astype(int) % 144
            r = np.where(np.abs(q[:, 0]) < 0.285, r, 0)                            # the arms go further
            out = np.zeros(144)
            np.maximum.at(out, i, r)
            return ndi.gaussian_filter1d(ndi.maximum_filter1d(out, 7, mode="wrap"), 4, mode="wrap")
        z = np.linspace(rim - 0.085, rim + 0.030, 14)[:, None]
        low, top = np.maximum(reach(of["Under"], rim - 0.085, 0.02), 0) + 0.024, reach(of["Collar"], rim + 0.012, 0.012) - 0.016
        k = ramp((z - z[0]) / (z[-1] - z[0]), 0, 1)
        r = low * (1 - k) + np.minimum(top, low + 0.02) * k
        skin = np.stack([r * np.sin(around), cy - r * np.cos(around), np.broadcast_to(z, r.shape)], -1).reshape(-1, 3)
        i = np.arange(14 * 144).reshape(14, 144)
        f = np.stack([i[:-1], np.roll(i[:-1], -1, 1), np.roll(i[1:], -1, 1), i[1:]], -1).reshape(-1, 4)
        root, out = NB.sown(skin, f, gap, 77)
        wind = np.array([0.80, 0.42, 0.16]) * (0.30 + 0.35 * np.clip(out @ NB.unit(np.array([0.80, 0.42, 0.16])), 0, 1))[:, None]
        P, F, edge, tone, share, rest = NB.strips(root, out, 0.40, 0.022, 0.24, wind, 78, 12, 0.0020, 0.10, stiff=0.30)
        return ("Coat_Yoke", "tongues", P, F, rest, dict(edge=edge, tone=tone, share=share, high=P[:, 2]))

    def _hood(self, n=180, m=30, end=-0.050, low=1.605):
        """A hood of felt, taut from the rim of the mirror to the skull and down into the collar: seen from the side there was no head between the mirror and the mane."""
        c = next(q[2] for q in self.pieces if q[0] == "Mirror_Rim").astype(float).reshape(-1, 10, 3).mean(1)
        mid, turn = (c[:, 2].min() + c[:, 2].max()) / 2, np.linspace(-np.pi, np.pi, n, endpoint=False)
        a = np.arctan2(c[:, 2] - mid, c[:, 0])
        i = np.argsort(a)
        rim, far = (np.interp(turn, a[i], v[i], period=2 * np.pi) for v in (c[:, 1], np.hypot(c[:, 0], c[:, 2] - mid)))
        p = self.tree.data
        p = p[(self.W[:, self._col("head")] + self.W[:, self._col("neck")] > 0.4) & (p[:, 2] > low)]
        rows = np.linspace(rim.min(), 0.0, 60)                                     # how far the head goes, by angle around the line of sight and by depth
        skull = np.zeros((n, len(rows)))
        np.maximum.at(skull, (np.round((np.arctan2(p[:, 2] - mid, p[:, 0]) + np.pi) / (2 * np.pi) * n).astype(int) % n, np.clip(np.round((p[:, 1] - rows[0]) / (rows[1] - rows[0])).astype(int), 0, len(rows) - 1)), np.hypot(p[:, 0], p[:, 2] - mid))
        skull = ndi.gaussian_filter(ndi.maximum_filter(skull, (5, 3), mode=("wrap", "nearest")), (2.5, 1.0), mode=("wrap", "nearest")) + 0.007
        s = np.linspace(0, 1, m) ** 1.25
        y = rim[:, None] + 0.002 + (end - rim[:, None]) * s
        r = np.empty((n, m))
        for k in range(n):
            q = np.stack([np.r_[rim[k], rows[rows > rim[k] + 0.012]], np.r_[far[k] - 0.001, skull[k, rows > rim[k] + 0.012]]], 1)
            top = []
            for x in q:                                                            # what a cloth held at the rim touches
                while len(top) > 1 and (top[-1][0] - top[-2][0]) * (x[1] - top[-2][1]) >= (top[-1][1] - top[-2][1]) * (x[0] - top[-2][0]):
                    top.pop()
                top.append(x)
            r[k] = np.interp(y[k], *np.array(top).T)
        soft = ndi.gaussian_filter(r, (3, 1.5), mode=("wrap", "nearest"))
        d = y - y[:, :1]
        r = soft + (r[:, :1] - soft[:, :1]) * np.exp(-d / 0.02)
        gather = np.abs(np.sin(15 * turn + 0.9 * np.sin(3 * turn + 1) + 0.5 * np.sin(7 * turn)))[:, None] ** 0.7
        r += 0.0055 * gather * ramp(d / 0.022, 0, 1) * np.exp(-d / 0.075)           # gathered behind the rim, under a rolled border
        r += 0.0050 * np.sqrt(np.clip(1 - ((d - 0.012) / 0.0075) ** 2, 0, 1))
        P, F, e = NB.plate(NB.finer(np.stack([r * np.cos(turn)[:, None], y, mid + r * np.sin(turn)[:, None]], -1).transpose(1, 0, 2), True, 2).transpose(1, 0, 2), 0.004, closed=True)
        return ("Hood", "felt", P.astype(np.float32), F, P.astype(np.float32), dict(edge=e, tone=np.full(len(P), 0.62)))

    @staticmethod
    def _smooth(q, inside=0.008):
        """The suit as it was before it was pressed in behind the lames (dressed still, those hollows open as soon as one bends), a little drawn in."""
        p = q[4] + np.median(q[2] - q[4], 0)
        return (*q[:2], p - NB.V.normals(p, q[3]) * inside, *q[3:])

    def _knees(self, q, much=0.020, wide=0.21):
        """The suit drawn in around the knees: it came out between the lames there, like a torn rag."""
        p = q[2].astype(float)
        for s in "LR":
            hip, knee, ankle = (self.bones[f"{k}.{s}"][1] for k in ("thigh", "shin", "foot"))
            along = NB.unit(hip - ankle)
            d = p - knee
            h = d @ along
            r = d - h[:, None] * along
            far = np.linalg.norm(r, axis=1)
            k = much * ramp(1 - np.abs(h) / wide, 0, 0.75) * (p[:, 0] * knee[0] > 0)
            p -= r * (np.minimum(k, 0.4 * far) / np.maximum(far, 1e-6))[:, None]
        return (*q[:2], p.astype(np.float32), *q[3:])

    @staticmethod
    def _hem(q, high=0.72):
        """The robe stops above the lames of the knees, that went through it; between the legs it hangs as before."""
        p, f = q[2], q[3]
        keep = (p[:, 2] > high * ramp(np.abs(p[:, 0]), 0.050, 0.085))[f].all(1)
        used, back = np.unique(f[keep], return_inverse=True)
        return (*q[:2], p[used], back.reshape(-1, f.shape[1]), q[4][used], {k: np.asarray(v)[used] for k, v in q[5].items()})

    def _clear(self):
        """The last lame of the two tails ahead went through the knees, and that of the tail behind through the shins, as soon as one walked: they are left out."""
        low = [i for i, q in enumerate(self.pieces) if q[0] == "Tail" and (lambda c: c[2] < 0.53 or (c[1] < -0.1 and c[2] < 0.69))(q[2].mean(0))]
        out = {i + k for i in low for k in (0, 1)}
        assert len(low) == 3 and all(self.pieces[i + 1][0] == "Tail_Inside" for i in low)
        self.pieces = [q for i, q in enumerate(self.pieces) if i not in out]

    def _waist(self, deep=0.010, puff=0.115, blouse=0.045, tuck=0.045):
        """Trousers and jacket go in under the sash all around, and move with it there: they came through it. What is well under it is cut away."""
        which = next(i for i, q in enumerate(self.pieces) if q[0] == "Sash")
        p = self.pieces[which][2].astype(float)
        c = (p[:, :2].min(0) + p[:, :2].max(0)) / 2
        turn = lambda p: np.arctan2(p[:, 0] - c[0], c[1] - p[:, 1]) / (2 * np.pi) % 1
        m, step = 90, 0.010
        a, r, wide = (turn(p) * m).astype(int) % m, np.hypot(*(p[:, :2] - c).T), np.zeros(m)
        np.maximum.at(wide, a, r)
        belt = r > 0.78 * ndi.maximum_filter1d(wide, 3, mode="wrap")[a]                 # the rest are ends rolled inside it: on the hips, where it is highest, they came through the trousers
        self.pieces[which] = self._kept(self.pieces[which], belt[self.pieces[which][3]].any(1))
        p, a, r = p[belt], a[belt], r[belt]
        floor = p[:, 2].min()
        lo, hi, far = np.full(m, 9.0), np.full(m, -9.0), np.full((m, int(np.ptp(p[:, 2]) / step) + 1), 9.0)
        np.minimum.at(lo, a, p[:, 2]), np.maximum.at(hi, a, p[:, 2])
        cell = (a, ((p[:, 2] - floor) / step).astype(int))
        most = np.zeros(far.shape)
        np.maximum.at(most, cell, r)
        most = ndi.maximum_filter(most, 3, mode="wrap")[cell]
        on = r > most - 0.020                                                      # its outer side, down to the hollows of its folds; it has scraps inside
        np.minimum.at(far, tuple(x[on] for x in cell), r[on])
        lo, hi = (ndi.gaussian_filter1d(ndi.median_filter(x, 5, mode="wrap"), 1.5, mode="wrap") for x in (lo, hi))
        far = far[tuple(ndi.distance_transform_edt(np.tile(far, (3, 1)) > 8, return_distances=False, return_indices=True)[:, m:2 * m] % np.array([m, 10 ** 6])[:, None, None])]
        around = lambda x, p: np.interp(turn(p) * m - 0.5, np.arange(-1, m + 1), np.r_[x[-1], x, x[0]])

        def under(p, base):
            """0: free, 1: under the sash."""
            return ramp((p[:, 2] - around(lo, p)) / puff + 1, 0, 1) if base == "Trousers" else ramp((around(hi, p) - p[:, 2]) / blouse + 1, 0, 1)
        self.under = under
        self.clad = lambda p: (p[:, 2] > lo.min() - 0.45) & (p[:, 2] < hi.max() + 0.20) & (np.hypot(*(p[:, :2] - c).T) < 0.26)      # hips and belly: clothes all around
        p = np.concatenate([q[2] for q in self.pieces if q[0] == "Trousers"]).astype(float)
        p = p[np.hypot(*(p[:, :2] - c).T) > 0.09]
        top = np.full(m, -9.0)
        np.maximum.at(top, (turn(p) * m).astype(int) % m, p[:, 2])
        short = ndi.gaussian_filter1d(np.maximum(np.minimum(lo + tuck, hi) - top, 0), 1.5, mode="wrap")
        for i, q in enumerate(self.pieces):
            if q[0] in ("Trousers", "Jacket"):
                p, f = q[2].astype(float), q[3]
                r = np.hypot(*(p[:, :2] - c).T)
                if q[0] == "Trousers":                                             # on the hips they hardly reached it: they are pulled up
                    p[:, 2] += around(short, p) * ramp((p[:, 2] - around(lo, p)) / 0.08 + 1, 0, 1)
                z = np.clip(p[:, 2], around(lo, p) + 0.006, around(hi, p) - 0.006)
                most = ndi.map_coordinates(np.pad(far, ((1, 1), (0, 0)), mode="wrap"), [turn(p) * m + 0.5, (z - floor) / step - 0.5], order=1, mode="nearest") - deep
                if q[0] == "Jacket":                                               # where the sash is narrow the jacket goes on down, inside the trousers
                    most -= 0.012 * ramp((around(hi, p) - p[:, 2]) / 0.02, 0, 1)
                r_ = r - under(p, q[0]) * np.maximum(r - most, 0)
                p[:, :2] = c + (p[:, :2] - c) * (r_ / np.maximum(r, 1e-6))[:, None]
                gone = p[:, 2] > around(lo, p) + 0.055 if q[0] == "Trousers" else p[:, 2] < around(hi, p) - 0.055
                over = (p[:, 2] > around(hi, p) - 0.003) & (q[0] == "Trousers")
                self.pieces[i] = self._kept((*q[:2], p.astype(np.float32), *q[3:]), ~gone[f].all(1) & ~over[f].any(1))

    @staticmethod
    def _even(q, most=0.006, far=0.022):
        """The free border of a cloth, drawn as one line; the cloth follows it for two centimetres."""
        p, f = q[2].astype(float), q[3]
        w = np.unique(p.round(5), axis=0, return_inverse=True)[1].ravel()
        t = w[f if f.shape[1] == 3 else np.concatenate([f[:, :3], f[:, [0, 2, 3]]])]
        t = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 2] != t[:, 0])]
        e, c = np.unique(np.sort(np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]), 1), axis=0, return_counts=True)
        e = e[c == 1]
        if len(e) < 8:
            return q
        P = np.zeros((w.max() + 1, 3))
        P[w] = p
        n = np.bincount(e.ravel(), minlength=len(P))
        on, x = n == 2, P.copy()
        for k in range(120):                                                       # there and back, so that a wrist does not get narrower
            a = np.stack([np.bincount(e.ravel(), x[e[:, ::-1].ravel(), i], len(P)) for i in range(3)], 1)
            x[on] += (0.50 if k % 2 == 0 else -0.52) * (a[on] / 2 - x[on])
        d = x - P
        d *= np.minimum(1, most / np.maximum(np.linalg.norm(d, axis=1), 1e-9))[:, None]
        edge = np.flatnonzero(n > 0)
        r, i = cKDTree(P[edge]).query(P, k=12, distance_upper_bound=far)
        g = np.where(np.isfinite(r), 1 / (np.where(np.isfinite(r), r, 1) ** 2 + 0.0003 ** 2) ** 2, 0)      # the nearest point of the border counts for nearly all
        go = (g[..., None] * d[np.r_[edge, edge[0]][i]]).sum(1) / np.maximum(g.sum(1), 1e-9)[:, None] * (1 - ramp(r[:, 0] / far, 0, 1))[:, None]
        return (*q[:2], (p + np.nan_to_num(go)[w]).astype(np.float32), *q[3:])

    @staticmethod
    def _kept(q, faces):
        """That piece with these faces only."""
        used, back = np.unique(q[3][faces], return_inverse=True)
        return (*q[:2], q[2][used], back.reshape(-1, q[3].shape[1]), q[4][used], {k: np.asarray(v)[used] for k, v in q[5].items()})

    def _slim(self, q, much=0.16):
        """Under the coat the robe is drawn in below the hips: the legs no longer push it out through the tongues as they walk."""
        p = q[2].copy()
        hip = self.bones["thigh.L"][1][2]
        k = ramp((hip - p[:, 2]) / 0.45, 0, 1)[:, None]
        p[:, :2] -= (p[:, :2] - self.bones["hips"][1][:2]) * much * k
        top = ramp((p[:, 2] - self.bones["chest"][1][2]) / 0.14, 0, 1)[:, None]       # and at the shoulders, under the collar, where it showed
        p[:, :2] -= (p[:, :2] - self.bones["chest"][1][:2]) * 0.20 * top
        return (*q[:2], p, *q[3:])

    @staticmethod
    def _aside(q, far=0.40, high=0.95):
        """A tongue that lay on an arm held apart floats alone once the arm is down: it is left out."""
        p, f = q[2], q[3]
        tip = p.reshape((len(p) - len(f)) // 8, -1, 8, 3)[:, -1].mean(1)
        return mounted._kept(q, np.repeat((np.abs(tip[:, 0]) < far) | (tip[:, 2] < high), len(p) // len(tip))[f].all(1))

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
                if self.who == "voiles":                                            # wide clothes: what no light reaches between them
                    hid, edge = hid | self._dark(p, f) | self.clad(p), np.zeros(len(p), bool)
                    edge[hid] = cKDTree(p[~hid]).query(p[hid], distance_upper_bound=0.03)[0] < 0.03
                self.pieces[i] = (*q[:3], f[~(hid[f] & ~edge[f]).all(1)], *q[4:])

    def _dark(self, p, f, rays=48):
        """The points of the suit from which nothing outside is seen, when one stands."""
        from embreex import rtcore_scene
        from embreex.mesh_construction import TriangleMesh
        three = lambda f: f if f.shape[1] == 3 else np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]])
        scene = rtcore_scene.EmbreeScene()
        for q in self.pieces:
            if q[0].split("_")[0] in ("Trousers", "Jacket", "Sleeve", "Sash", "Band", "Boot", "Scarf", "Hand", "Under"):
                TriangleMesh(scene, q[2][three(q[3])].astype(np.float32))
        n, free = NB.V.normals(p, f), np.zeros(len(p), int)
        k = np.arange(2 * rays) + 0.5
        for z, w in zip(1 - k / rays, np.pi * (1 + 5 ** 0.5) * k):
            d = np.array([np.cos(w) * (1 - z * z) ** 0.5, np.sin(w) * (1 - z * z) ** 0.5, z])
            on = n @ d > 0.08
            free[on] += scene.run((p[on] + 0.002 * n[on]).astype(np.float32), np.tile(d, (on.sum(), 1)).astype(np.float32), query="DISTANCE") > 5
        return free <= 0.03 * rays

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

    def _whole(self, i):
        """The middle of a lame: its two sides are two pieces, and go with the same bone."""
        name = self.pieces[i][0]
        j = i - 1 if name.endswith("_Inside") else i + 1
        mate = 0 <= j < len(self.pieces) and self.pieces[j][0] == (name[:-7] if name.endswith("_Inside") else name + "_Inside")
        return np.mean(np.concatenate([self.pieces[k][2] for k in ((i, j) if mate else (i,))]).astype(float), 0)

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

    def _skirt(self, p, W, much=0.85, x=None):
        """Below the hips, what hangs goes with the hips and, lower, more and more with the thigh of its side (x: where that is told from)."""
        hip = self.bones["thigh.L"][1][2]
        low = ramp((hip + 0.06 - p[:, 2]) / 0.30, 0, 1)
        thigh = much * ramp((hip + 0.02 - p[:, 2]) / 0.40, 0, 1)
        left = ramp(p[:, 0] if x is None else x, -0.09, 0.09)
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

    def _spine(self, p):
        """What is worn around the trunk bends with it, evenly from the hips to the shoulders."""
        names = ("hips", "spine1", "spine2", "chest")
        at = [np.mean(self.bones[n][1:], 0)[2] for n in names]
        W = np.zeros((len(p), len(self.names)))
        for i, n in enumerate(names):
            W[:, self._col(n)] = np.interp(p[:, 2], at, np.eye(len(names))[i])
        return W

    def _one(self, p, bone):
        W = np.zeros((len(p), len(self.names)), np.float32)
        W[:, self._col(bone)] = 1
        return W

    def _wound(self, p, spread=22):
        """The scarf of the Voiles: its foot goes with the neckline it hides, all the way round without a jump, its top with the neck and the chin.
        With the nearest bones, one point went with the neck, the next one with the shoulder, and it tore."""
        hem = next(q[2] for q in self.pieces if q[0] == "Jacket").astype(float)
        hem = hem[hem[:, 2] > hem[:, 2].max() - 0.001]
        mid, whole = hem[:, :2].mean(0), 2 * np.pi
        turn = lambda v: np.arctan2(v[:, 0] - mid[0], mid[1] - v[:, 1])
        far = lambda a, b: np.abs((a[:, None] - b[None] + np.pi) % whole - np.pi)
        ring = np.arange(72) * whole / 72 - np.pi
        g = np.exp(-((far(ring, ring) / np.radians(spread)) ** 2) / 2)
        foot = g @ self._skin(hem[far(ring, turn(hem)).argmin(1)]) / g.sum(1)[:, None]
        t = (turn(p) + np.pi) / whole * 72
        i, u = np.floor(t).astype(int), (t % 1)[:, None]
        k, h = ramp(p[:, 2], 1.66, 1.76)[:, None], 0.5 * ramp(p[:, 2], 1.72, 1.80)[:, None]
        return (foot[i % 72] * (1 - u) + foot[(i + 1) % 72] * u) * (1 - k) + self._one(p, "neck") * (k - h) + self._one(p, "head") * h

    def _bind(self, piece, c):
        name, mat, p = piece[0], piece[1], piece[2].astype(float)
        base, who = name.split("_")[0], self.who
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
            rule = dict(Helm=["head"], Glass=["head"], Crest=["head"], Ammonite=[f"pauldron.{s}"], Lance=[f"pauldron.{s}"], Vambrace=[f"forearm.{s}", f"wristtwist.{s}"],
                        Rerebrace=[f"upperarm.{s}"], Elbow=[f"elbow.{s}"], Knee=[f"knee.{s}"], Greave=[f"shin.{s}"], Sole=[f"foot.{s}"], Claw=[f"toe.{s}"], Toe=[f"foot.{s}", f"toe.{s}"],
                        Gauntlet=[f"hand.{s}"], Collar=["neck", "chest"], Buckle=["hips", "spine1"], Finger=[f"finger{i}{k}.{s}" for i in range(1, 6) for k in (1, 2, 3)])
            if base == "Lance" and c[2] > self.bones["head"][1][2] + 0.1 and abs(c[0]) < 0.1:
                W = self._one(p, "head")
            elif base == "Trunk":
                W = np.repeat(self._spine(c[None]), len(p), 0)                      # row after row, a little of the bend each: none of them parts from the next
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
            elif base == "Sash":
                W = self._skirt(p, self._skin(p, arm))
            elif base == "Scarf":
                W = self._wound(p)
            elif base in ("Trousers", "Jacket"):                                   # under the sash, as the sash
                k = self.under(p, base)[:, None]
                W = self._skin(p) * (1 - k) + self._skirt(p, self._skin(p, arm)) * k
        elif who == "muets":
            if base in ("Mirror", "Mane"):
                W = self._one(p, "head")
            elif base == "Hood":                                                   # with the head and its mirror; in the collar, with the neck
                rim = cKDTree(next(q[2] for q in self.pieces if q[0] == "Mirror_Rim"))
                k = np.maximum(ramp(p[:, 2], 1.62, 1.71), 1 - ramp(rim.query(p)[0], 0.01, 0.07))[:, None]
                W = self._one(p, "head") * k + self._one(p, "neck") * (1 - k)
            elif base == "Collar":
                W = self._one(p, "chest")
            elif base == "Sole":
                W = self._one(p, f"foot.{s}")
            elif name == "Coat_Yoke":                                              # each goes with its root: the chest, or half of the way with the arm over the shoulder
                top = p[self._roots(piece)]
                k = 0.8 * ramp(np.abs(top[:, 0]), 0.13, 0.23)[:, None]
                W = self._one(p, "chest") * (1 - k) + np.where(top[:, :1] > 0, self._one(p, "pauldron.L"), self._one(p, "pauldron.R")) * k
            elif base in ("Coat", "Robe"):
                if base == "Coat":                                                 # it hangs around the trunk: with the nearest bones, a tongue went from the chest to the arm and back, and broke
                    top = p[self._roots(piece)]
                    k = 0.8 * ramp(np.abs(top[:, 0]), 0.13, 0.23) * ramp(top[:, 2], 1.25, 1.35) * ramp((p[:, 2] - top[:, 2]) / 0.35 + 1, 0, 1)
                    side = np.where(top[:, :1] > 0, self._one(p, "pauldron.L"), self._one(p, "pauldron.R"))
                    W = self._skirt(p, self._spine(p) * (1 - k[:, None]) + side * k[:, None], 0.75, top[:, 0])
                else:
                    W = self._skirt(p, self._skin(p, arm), 0.45)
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
