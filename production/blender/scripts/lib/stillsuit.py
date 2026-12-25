"""The suit of the Fremen: it keeps the water of the body. Our own drawing, made to be looked at closely.

Its skin is quilted, and the quilting runs around the body as ripples run over a dune: it tightens at the joints, it forks, it slants towards the pockets where
the water gathers. Over it: a yoke of hide, bladders on the thighs and the calves, lames of dark metal on the knees and the elbows, a spine that cools what is
breathed out, a collar where the tubes meet, soft boots with a wide sole, a mask with baleens.

    suit = Suit(human)          .pieces: garment.Piece (points at rest, faces, weights, matter)          .b: garment.Fine
"""
from __future__ import annotations

import hashlib
import json
from pathlib import Path

import numpy as np

import garment as G
import human as H
import parts as P
import volume as V

CACHE = Path(__file__).resolve().parents[2] / "cache/fremen"


def kept(name, key, make):
    """What takes long is done once: dict of arrays."""
    f = CACHE / f"{name}_{hashlib.sha1(json.dumps(key, sort_keys=True).encode()).hexdigest()[:12]}.npz"
    if f.exists():
        with np.load(f, allow_pickle=False) as z:
            return dict(z)
    out = make()
    f.parent.mkdir(parents=True, exist_ok=True)
    np.savez(f, **out)
    return out


def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Suit:
    def __init__(self, key, face=None):
        """key: the arguments of human.Human."""
        self.key = dict(key, face=face or {})
        self.brow = 0.046 if key.get("age", 0) > 0.8 else 0.037                               # how far above the eyes the cap begins
        self.human = H.Human(**key, face=face)
        self.b = b = G.Fine(self.human)
        self.k = b.size / 1.80                                                            # everything is drawn for somebody of 1.80 m
        J = b.bones
        self.shoulder, self.waist, self.neck = J["upperarm.L"][1][2], J["spine1"][1][2] + 0.075 * self.k, J["neck"][1]
        self.pieces, self.anchors = [], {}
        self.skin()
        for part in (self.quilt, self.yoke, self.collar, self.belts, self.pockets, self.lames, self.bracers, self.spine, self.regulator, self.gloves, self.boots, self.cap):
            part()

    # ------------------------------------------------------------- tools ---
    def add(self, piece, name=None):
        if piece is not None:
            piece.name = name or piece.mat
            self.pieces.append(piece)
            if getattr(piece, "seam", None) is not None:
                self.add(G.stitches(piece), piece.name + "_Thread")
        return piece

    def rigid(self, part, at, name, weights=None):
        """A hard object: it follows the point of the suit where it is fixed."""
        w = self.b.near(np.asarray(at, float)[None])[0] if weights is None else weights
        for m in dict.fromkeys(m for m, _, _ in part.faces):
            f = np.concatenate([np.concatenate([t, V.triangles(q) if len(q) else np.zeros((0, 3), int)]) for mm, t, q in part.faces if mm == m])
            used, back = np.unique(f, return_inverse=True)
            self.add(G.Piece(part.v[used], back.reshape(-1, 3), np.tile(w, (len(used), 1)), m, edge=part.marks["edge"][used], tone=part.marks["tone"][used]), name)

    def soft(self, part, name):
        """A hose, a strap: it follows whatever it lies on."""
        for m in dict.fromkeys(m for m, _, _ in part.faces):
            f = np.concatenate([np.concatenate([t, V.triangles(q) if len(q) else np.zeros((0, 3), int)]) for mm, t, q in part.faces if mm == m])
            used, back = np.unique(f, return_inverse=True)
            q = part.v[used]
            W = self.b.near(q, 12)
            if m == "bronze":                                                             # its ends are hard: each moves as one piece
                a = np.linalg.norm(q - q[0], axis=1) < 0.04 * self.k
                for one in (a, ~a):
                    if one.any():
                        W[one] = self.b.near(q[one].mean(0)[None], 12)
            self.add(G.Piece(q, back.reshape(-1, 3), W, m, edge=0.01, tone=part.marks["tone"][used]), name)

    def spot(self, near, lift=0.0, among=None):
        """The point of the suit nearest to a place, the way out of it."""
        d = np.linalg.norm(self.p - near, axis=1) + (0 if among is None else np.where(among, 0, 9.0))
        i = np.argsort(d)[:24]
        w = np.exp(-(d[i] / max(d[i[-1]], 1e-4)) ** 2 * 2)
        n = (self.n[i] * w[:, None]).sum(0)
        n /= np.linalg.norm(n)
        return (self.p[i] * w[:, None]).sum(0) / w.sum() + n * (self.high + lift), n

    def limb(self, chart, l, a, lift=0.0):
        d = (chart.l - l) ** 2 + (np.maximum(chart.r, 0.03) * G._wrap(chart.a - np.radians(a))) ** 2 + np.where(chart.w > 0.5, 0, 9.0)
        i = np.argsort(d)[:16]
        n = self.n[i].mean(0)
        return self.p[i].mean(0) + n / np.linalg.norm(n) * (self.high + lift), n / np.linalg.norm(n)

    # ------------------------------------------------------------- the skin ---
    def skin(self):
        b, k = self.b, self.k

        def make():
            much = np.clip(b.trunk * (1 - b.head) * 1.2, 0, 1)
            for s in H.SIDES:
                much = np.maximum(much, b.leg[s].w * (1 - smooth(b.leg[s].l, 0.10, 0.22)))
            p = b.drawn(much)
            # between the legs: one plain piece of cloth
            low = b.p[(b.trunk > 0.3) & (np.abs(b.p[:, 0]) < 0.03), 2].min()
            m = np.array([0, b.bones["hips"][1][1] - 0.02, low + 0.05 * k])
            d = np.linalg.norm((p - m) / (0.075 * k, 0.17 * k, 0.085 * k), axis=1)
            free = np.flatnonzero(d < 1)
            A = V.ring_mean(len(p), b.q)
            from scipy.sparse import identity
            L = (identity(len(p)) - A).tocsr()
            B = (L @ L).tocsr()[free]
            hold = np.ones(len(p), bool)
            hold[free] = False
            f = G.splu(B[:, free].tocsc())
            p[free] = np.stack([f.solve(-(B[:, hold] @ p[hold, i])) for i in range(3)], 1)
            # the lines of the quilting
            toward = b.trunk[:, None] * np.stack([-0.50 * np.tanh(p[:, 0] / 0.05), np.zeros(len(p)), -np.ones(len(p))], 1)
            lam = 0.021 * k * b.trunk
            for s in H.SIDES:
                for ch, two, wide, tight in ((b.arm[s], ("upperarm", "forearm"), 0.016, 0.0105), (b.leg[s], ("thigh", "shin"), 0.020, 0.0125)):
                    d = [b.bones[f"{x}.{s}"][2] - b.bones[f"{x}.{s}"][1] for x in two]
                    d = [x / np.linalg.norm(x) for x in d]
                    L0 = ch.length[0]
                    u = 1 - smooth(ch.l, L0 - 0.04, L0 + 0.04)
                    side = np.stack([np.zeros(len(p)), np.zeros(len(p)), -0.30 * np.sin(ch.a)], 1)
                    toward += ch.w[:, None] * (u[:, None] * d[0] + (1 - u)[:, None] * d[1] + side)
                    lam += ch.w * k * (wide - (wide - tight) * np.exp(-((ch.l - L0) / 0.055) ** 2))
            neck = smooth(p[:, 2], self.neck[2] - 0.03, self.neck[2] + 0.02) * (b.trunk + b.head > 0.5)
            lam = lam * (1 - neck) + 0.011 * k * neck
            ph, am = G.ripples(b, toward, np.maximum(lam, 0.008))
            return dict(p=p, ph=ph, am=am, lam=lam)
        d = kept("skin", dict(self.key, v=5), make)
        self.p, self.ph, self.am, self.lam = d["p"], d["ph"], d["am"], d["lam"]
        self.n = V.normals(self.p, b.q)
        self.high = 0.0065                                                                # the crest of the quilting

    def quilt(self):
        b = self.b
        cover = np.minimum(1 - 2 * sum(b.hand[s] for s in H.SIDES), 1 - 2 * sum(b.foot[s] for s in H.SIDES)) * 0.05
        cover = np.minimum(cover, self.neck[2] + 0.050 * self.k + 0.55 * (self.p[:, 1] - self.neck[1]) - self.p[:, 2])      # up to the top of the neck
        t = b.t[(cover[b.t] > -0.004).any(1)]
        from scipy.sparse import coo_matrix, identity, vstack
        n = len(b.p)
        C, c, s = identity(n, format="csr"), np.cos(self.ph), np.sin(self.ph)
        for which, at in (("s", 0.0), ("c", -0.86)):                                      # the mesh is cut along the crests and the seams: they stay clean lines
            v = s if which == "s" else c
            t, pair, share = G.split(t, v, at, len(v))
            m = len(pair)
            if which == "s":                                                              # a face that goes round the back of the circle is a fork: it is left alone
                pass
            add = coo_matrix((np.r_[1 - share, share], (np.r_[np.arange(m), np.arange(m)], np.r_[pair[:, 0], pair[:, 1]])), (m, len(v))).tocsr()
            C = vstack([C, add @ C]).tocsr()
            c, s = np.r_[c, add @ c], np.r_[s, add @ s]
            r = np.maximum(np.hypot(c, s), 1e-6)
            c, s = c / r, s / r
        used, back = np.unique(t, return_inverse=True)
        C, c, s = C[used], c[used], s[used]
        ph = np.arctan2(s, c)
        p, N, lam = C @ self.p, C @ self.n, C @ self.lam
        N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
        h = G.pillow(ph, 0.62)
        deep = np.clip(lam * 0.26, 0.0022, 0.0052)
        self.add(G.Piece(p + N * (self.high - deep * (1 - h))[:, None], back.reshape(-1, 3), C @ b.W, "quilt", crest=h, tone=0.5), "Suit_Quilt")

    # ------------------------------------------------------------- hide ---
    def yoke(self):
        b, k, p = self.b, self.k, self.p
        a = b.around
        front = 0.105 + 0.120 * np.exp(-(a / 0.50) ** 2)
        rear = 0.125 + 0.150 * np.exp(-((np.abs(a) - np.pi) / 0.42) ** 2)
        low = self.shoulder - k * np.where(np.abs(a) < np.pi / 2, front, rear)
        s = (p[:, 2] - low) * 0.9
        arm = b.arm["L"].w + b.arm["R"].w
        cuff = sum(b.arm[i].w * (0.135 * k + 0.018 * np.sin(b.arm[i].a) - b.arm[i].l) for i in H.SIDES)
        s = s * (1 - arm) + cuff
        s = np.where(b.head > 0.5, -1, np.minimum(s, self.neck[2] + 0.02 * k - p[:, 2] + 0.35 * np.hypot(p[:, 0], p[:, 1] - self.neck[1])))
        self.s_yoke = s
        self.add(G.panel(b, s, 0.0045, self.high - 0.001, "hide", stitch=0.010, on=self.p, tone=0.55), "Suit_Yoke")
        # a second one, shorter, over it: its edge follows the first
        s2 = np.minimum(s - 0.046 * k, 0.075 * k - np.abs(G._wrap(a)) * 0)                    # the inner sheet
        self.add(G.panel(b, s2, 0.0035, self.high + 0.0032, "hide", stitch=0.008, on=self.p, tone=0.42), "Suit_Yoke_Over")

    def collar(self):
        b, k = self.b, self.k
        _, o, e = b.bones["neck"]
        d = (e - o) / np.linalg.norm(e - o)
        x = (self.p - o) @ d - 0.10 * (self.p[:, 1] - o[1])
        s = np.where(b.trunk + b.head > 0.6, np.minimum(x + 0.012 * k, 0.040 * k - x), -1)
        groove = lambda s, c: -0.0030 * np.exp(-((c(x) - 0.014 * k) / 0.0022) ** 2)
        self.add(G.panel(b, s, 0.013 * k, self.high, "rubber", edge=0.008, relief=groove, levels=(), on=self.p, tone=0.35), "Suit_Collar")
        for a in (38, -38, 142, -142):
            r = np.radians(a)
            q, n = self.spot(o + d * 0.014 * k + np.array([np.sin(r), -np.cos(r), 0]) * 0.09, 0.011 * k)
            up = d - n * (d @ n)
            self.rigid(P.box((0.020 * k, 0.026 * k, 0.008 * k), 0.003, "steel").move(q, z=n, y=up), q, "Suit_Collar_Clip")
            self.anchors[f"collar{a}"] = (q, n)

    # ------------------------------------------------------------- belts ---
    def belts(self):
        b, k, p = self.b, self.k, self.p
        a = b.around
        z = p[:, 2] - self.waist + 0.012 * np.cos(a)
        s = np.where(b.arm["L"].w + b.arm["R"].w < 0.5, 0.027 * k - np.abs(z), -1)
        self.add(G.panel(b, s, 0.0060, self.high, "strap", stitch=0.006, on=self.p, tone=0.5), "Suit_Belt")
        low = p[:, 2] - (self.waist - 0.075 * k - 0.035 * k * np.sin(a + 0.35) + 0.010 * np.cos(a))
        s = np.where(b.arm["L"].w + b.arm["R"].w < 0.5, 0.018 * k - np.abs(low), -1)
        self.add(G.panel(b, s, 0.0050, self.high, "strap", stitch=0.005, on=self.p, tone=0.38), "Suit_Low_Belt")
        # the strap across the chest, over the left shoulder
        n = np.array([0.72, 0.10, 0.69])
        m = np.array([0.0, 0.0, self.shoulder - 0.17 * k])
        t = n - self.n * (self.n @ n)[:, None]
        d = ((p - m) @ n) / np.maximum(np.linalg.norm(t, axis=1), 0.35)
        s = np.where((b.arm["L"].w + b.arm["R"].w < 0.6) & (p[:, 2] > self.waist + 0.01) & (b.head < 0.3), 0.021 * k - np.abs(d), -1)
        self.add(G.panel(b, s, 0.0045, self.high + 0.0070, "strap", stitch=0.0045, on=self.p, tone=0.6), "Suit_Strap")
        # the buckle, the pouches
        q, n = self.spot(np.array([0, -0.3, self.waist - 0.012]), 0.006)
        plate = P.Part.join([P.box((0.066 * k, 0.058 * k, 0.007), 0.002, "steel"), P.box((0.040 * k, 0.034 * k, 0.012), 0.002, "metal"), *[P.box((0.034 * k, 0.0035, 0.016), 0.001, "steel").move((0, i * 0.009 * k, 0)) for i in (-1, 0, 1)]])
        self.rigid(plate.move(q, z=n, y=(0, 0, 1)), q, "Suit_Buckle")
        for ang, wide, high in ((58, 0.072, 0.082), (-62, 0.085, 0.070), (-104, 0.060, 0.095)):
            x, y = G._wrap(a - np.radians(ang)) * np.hypot(p[:, 0], p[:, 1] - b.yc), low + 0.020 * k
            s = np.where(b.trunk + b.leg["L"].w + b.leg["R"].w > 0.5, G.rounded(x, y, wide / 2 * k, high / 2 * k, 0.014), -1)
            s = np.where(np.abs(x) < 0.12, s, -1)
            flap = y
            relief = lambda s, c, flap=flap, high=high: 0.022 * k * smooth(s, 0.0, 0.020) + 0.0035 * smooth(c(flap), 0.004, 0.0065) - 0.002 * np.exp(-((c(flap) - 0.012) / 0.0016) ** 2)
            self.add(G.panel(b, s, 0.010, self.high + 0.003, "hide", edge=0.008, relief=relief, levels=(0.012, 0.016, 0.020), on=self.p, tone=0.5 + 0.1 * np.sign(ang)), "Suit_Pouch")
            r = np.radians(ang)
            q, n = self.spot(np.array([np.sin(r) * 0.3, b.yc[np.argmin(abs(p[:, 2] - self.waist))] - np.cos(r) * 0.3, self.waist - 0.095 * k]), 0.036 * k)
            self.rigid(P.lathe([(0.0075, -0.004), (0.0075, 0.002), (0.005, 0.0045), (0, 0.0045)], 16, 0.0008, "steel").move(q, z=n), q, "Suit_Stud")

    # ------------------------------------------------------------- where the water gathers ---
    def bladder(self, chart, l, a, long, wide, lean, high, cells, name):
        b, k = self.b, self.k
        s = G.pad(chart, l, a, long, wide, 0.42 * wide, lean)
        self.add(G.panel(b, s + 0.010, 0.0035, self.high, "hide", stitch=0.005, on=self.p, tone=0.35), name + "_Seat")
        x = chart.l - l

        def relief(s, c):
            u = c(x)
            h = high * np.sqrt(smooth(s, 0, 0.42 * wide))
            for i in range(1, cells):
                h -= 0.42 * high * np.exp(-((u + long / 2 - i * long / cells) / 0.0050) ** 2)
            return h
        self.add(G.panel(b, s, 0.005, self.high + 0.0028, "bladder", edge=0.004, relief=relief, levels=(0.008, 0.013, 0.02), on=self.p, tone=0.5), name)
        q, n = self.limb(chart, l - long / 2 + 0.018 * k, a, 0.0028 + 0.6 * high)
        out = P.lathe([(0.0125, -0.006), (0.0125, 0.004), (0.0095, 0.006), (0.0095, 0.012), (0.0065, 0.0135), (0.0065, 0.018), (0, 0.018)], 20, 0.0008, "steel")
        self.rigid(out.move(q, z=n), q, name + "_Valve")
        return q + n * 0.010, n

    def pockets(self):
        b, k = self.b, self.k
        for s in H.SIDES:
            t, c = b.leg[s], (1 if s == "L" else -1)
            L0 = t.length[0]
            q, n = self.bladder(t, 0.50 * L0, 62, 0.200 * k, 0.108 * k, 0.05, 0.021 * k, 3, f"Suit_Thigh_{s}")
            up, m = self.limb(t, 0.50 * L0 - 0.16 * k, 40, 0.008)
            top, _ = self.spot(np.array([c * 0.17, -0.05, self.waist]), 0.010)
            self.soft(P.hose([q, q + n * 0.012 + (0, 0, 0.028), up, top], 0.0048 * k, "rubber", 30), f"Suit_Thigh_Hose_{s}")
            q, n = self.bladder(t, L0 + 0.36 * t.length[1], 118, 0.165 * k, 0.074 * k, 0.0, 0.015 * k, 3, f"Suit_Calf_{s}")
            up, m = self.limb(t, L0 + 0.02 * k, 128, 0.010)
            top, _ = self.limb(t, 0.50 * L0 + 0.125 * k, 95, 0.006)
            self.soft(P.hose([q, q + n * 0.010 + (0, 0, 0.022), up, top], 0.0042 * k, "rubber", 30), f"Suit_Calf_Hose_{s}")

    # ------------------------------------------------------------- dark metal ---
    def lames(self):
        b, k = self.b, self.k
        for s in H.SIDES:
            t, m = b.leg[s], b.arm[s]
            L0, E0 = t.length[0], m.length[0]
            for i, (l, long, wide, up) in enumerate(((0.052, 0.062, 0.094, 0.0), (-0.058, 0.066, 0.104, 0.0), (-0.004, 0.074, 0.112, 0.0042))):
                y = G._wrap(t.a) * np.maximum(t.r, 0.02)
                keel = lambda s, c, y=y: 0.0050 * k * np.exp(-(c(y) / (0.010 * k)) ** 2)
                self.add(G.panel(b, G.pad(t, L0 + l * k, 0, long * k, wide * k, 0.022 * k, taper=0.10 if l > 0 else -0.08), 0.0042, self.high + 0.002 + up, "metal", edge=0.003, relief=keel, on=self.p, tone=0.40 + 0.1 * i), f"Suit_Knee_{s}")
            y = G._wrap(t.a) * np.maximum(t.r, 0.02)
            self.add(G.panel(b, G.pad(t, L0 + 0.150 * k, 0, 0.130 * k, 0.078 * k, 0.026 * k, taper=0.16), 0.0040, self.high + 0.0015, "metal", edge=0.003,
                             relief=lambda s, c, y=y: 0.0060 * k * np.exp(-(c(y) / (0.009 * k)) ** 2), on=self.p, tone=0.45), f"Suit_Shin_{s}")
            for i, (l, long, wide, up) in enumerate(((0.040, 0.052, 0.062, 0.0), (-0.012, 0.060, 0.070, 0.0040))):
                y = G._wrap(m.a - np.pi) * np.maximum(m.r, 0.02)
                self.add(G.panel(b, G.pad(m, E0 + l * k, 180, long * k, wide * k, 0.018 * k), 0.0038, self.high + 0.0015 + up, "metal", edge=0.0028,
                                 relief=lambda s, c, y=y: 0.0040 * k * np.exp(-(c(y) / (0.008 * k)) ** 2), on=self.p, tone=0.5), f"Suit_Elbow_{s}")

    def bracers(self):
        b, k = self.b, self.k
        for s in H.SIDES:
            m = b.arm[s]
            E0, W0 = m.length[0], sum(m.length)
            self.add(G.panel(b, G.band(m, E0 + 0.075 * k, W0 - 0.004, 0.012, 180), 0.0042, self.high - 0.001, "hide", stitch=0.007, on=self.p, tone=0.5), f"Suit_Bracer_{s}")
            for l in (E0 + 0.105 * k, E0 + 0.165 * k, W0 - 0.028 * k):
                self.add(G.panel(b, G.band(m, l - 0.0075, l + 0.0075, 0.012, 180), 0.0034, self.high + 0.0030, "strap", edge=0.002, on=self.p, tone=0.3), f"Suit_Bracer_Strap_{s}")
                q, n = self.limb(m, l, 60, 0.0066)
                way = b.bones[f"forearm.{s}"][2] - b.bones[f"forearm.{s}"][1]
                self.rigid(P.box((0.020 * k, 0.020 * k, 0.005), 0.0012, "steel").move(q, z=n, y=way), q, f"Suit_Bracer_Buckle_{s}")

    def spine(self):
        """What is breathed out runs down the back, cools, and falls as water."""
        b, k = self.b, self.k
        lo, hi = self.waist + 0.035 * k, self.neck[2] - 0.035 * k
        n = 12
        line = []
        for i, z in enumerate(np.linspace(hi, lo, n)):
            m = (np.abs(self.p[:, 0]) < 0.03) & (np.abs(b.around) > 2.0) & (b.trunk > 0.4)
            y = self.p[m & (np.abs(self.p[:, 2] - z) < 0.02), 1].max()
            q, d = self.spot(np.array([0, y, z]), 0.004, m)
            q[0], d[0] = 0, 0
            d /= np.linalg.norm(d)
            line.append((q, d))
        w = np.interp(np.arange(n), [0, 2, 5, 11], [0.030, 0.040, 0.043, 0.030]) * k
        from shapely.geometry import Polygon
        for i, (q, d) in enumerate(line):
            u, h = w[i], 0.0135 * k
            shape = Polygon([(-u, 0.35 * h), (-0.55 * u, h), (0.55 * u, h), (u, 0.35 * h), (u, -0.7 * h), (0.45 * u, -h), (-0.45 * u, -h), (-u, -0.7 * h)])
            crest = Polygon([(-0.0050 * k, h * 0.9), (0.0050 * k, h * 0.9), (0.0032 * k, -h * 1.25), (-0.0032 * k, -h * 1.25)])
            v = P.Part.join([P.plate(shape, 0.013 * k, 0.0022, "metal"), P.plate(crest, 0.020 * k, 0.0016, "steel").move((0, 0, 0.010 * k)),
                             *[P.lathe([(0.0058 * k, 0), (0.0058 * k, 0.006 * k), (0.0035 * k, 0.008 * k), (0, 0.008 * k)], 12, 0.0006, "steel").move((e * 0.70 * u, 0, 0.004 * k)) for e in (-1, 1)]])
            self.rigid(v.move(q + d * 0.006 * k, z=d, x=(1, 0, 0)), q, "Suit_Spine")
        for e in (-1, 1):
            path = [q + d * 0.004 * k + np.array([e * 0.50 * w[i], 0, 0]) for i, (q, d) in enumerate(line)]
            self.soft(P.tube(P.spline(path, 90), 0.0062 * k, 10, "rubber", 0.4), "Suit_Spine_Hose")
        # it feeds the collar and the pockets
        for e, s in ((1, "L"), (-1, "R")):
            q, d = line[-1]
            hip, m = self.spot(np.array([e * 0.17, 0.05, self.waist + 0.012]), 0.010)
            mid, m = self.spot(np.array([e * 0.10, 0.3, self.waist + 0.030 * k]), 0.010)
            self.soft(P.hose([q + (e * 0.020 * k, 0, -0.006), mid, hip], 0.0055 * k, "rubber", 24), f"Suit_Back_Hose_{s}")
        self.anchors["spine"] = line

    def regulator(self):
        """A small pump on the chest, moved by the breath, with its gauge; its hoses go to the collar and under the arm."""
        k = self.k
        q, n = self.spot(np.array([0.062 * k, -0.3, self.shoulder - 0.118 * k]), 0.010)
        n = n * (1, 1, 0.5)
        n /= np.linalg.norm(n)
        c = P.Part.join([P.box((0.064, 0.090, 0.022), 0.005, "metal"), P.box((0.050, 0.030, 0.034), 0.003, "steel").move((0, -0.022, 0.004)),
                         *[P.box((0.056, 0.0030, 0.034), 0.0010, "metal").move((0, 0.004 + i * 0.0078, 0.005)) for i in range(5)],
                         P.lathe([(0.0135, 0), (0.0135, 0.010), (0.0115, 0.012), (0.0110, 0.0095), (0, 0.0095)], 28, 0.0008, "brass").move((0.0, -0.022, 0.020)),
                         *[P.lathe([(0.0085, -0.002), (0.0085, 0.006), (0.0062, 0.0075), (0.0062, 0.013), (0, 0.013)], 16, 0.0007, "brass").move((e * 0.018, 0.045, 0.002), z=(0, 1, 0)) for e in (-1, 1)],
                         *[P.bolt(0.0028, 0.0022, "steel").move((e * 0.026, f * 0.038, 0.011)) for e in (-1, 1) for f in (-1, 1)]]).scale(k)
        up = np.array([0, 0, 1.0])
        up -= n * (up @ n)
        up /= np.linalg.norm(up)
        x = np.cross(up, n)
        self.rigid(c.move(q + n * 0.006, z=n, y=up), q, "Suit_Regulator")
        for e, a in ((-1, -38), (1, 38)):
            o = q + n * 0.008 + up * 0.056 * k + x * e * 0.018 * k
            end, m = self.anchors[f"collar{a}"]
            mid = (o + end) / 2 + n * 0.022 * k + up * 0.012 * k
            self.soft(P.hose([o, o + up * 0.022 * k + n * 0.004, mid, end + m * 0.012 + up * -0.018, end + m * 0.004], 0.0052 * k, "rubber", 34), "Suit_Regulator_Hose")

    # ------------------------------------------------------------- hands and feet ---
    def gloves(self):
        b = self.b
        s = sum(b.hand[i] for i in H.SIDES)
        self.add(G.panel(b, (s - 0.35) * 0.06, 0.0012, 0.0022, "glove", edge=0.002, on=self.p, tone=0.4), "Suit_Gloves")

    def boots(self):
        b, k = self.b, self.k
        for s in H.SIDES:
            t = b.leg[s]
            _, ankle, ball = b.bones[f"foot.{s}"]
            mine = b.p[(b.leg[s].w > 0.5) & (b.p[:, 2] < 0.36 * k)]
            lo, hi = mine.min(0) - 0.045, mine.max(0) + 0.045
            lo[2] = -0.012

            def make():
                v = V.Volume(lo, hi, 0.0026)
                x, y, z = v.axes()
                d = v.of(b.p, b.q)
                sock = v.closed(d, 0.016, 1.0) - 0.0075 * k                                       # the toes become one
                # the sole: what the foot covers, wider, cut flat
                cx, cy = np.meshgrid(x.ravel(), y.ravel())
                foot = (sock[(z.ravel() > 0.010) & (z.ravel() < 0.040)] < 0).any(0)
                from scipy import ndimage as ndi
                plan = (ndi.distance_transform_edt(~foot) - ndi.distance_transform_edt(foot)) * v.h
                plan = ndi.gaussian_filter(plan, 3.0)
                arch = 0.004 * np.cos((cy - ankle[1]) / 0.05)
                flare = 0.011 * k + 0.004 * np.exp(-((cy - ball[1]) / 0.06) ** 2)
                walls = np.maximum(plan[None] - flare + 0.10 * np.abs(z - 0.010), np.maximum(z - 0.026 * k - 0.004 * np.exp(-((cy[None] - ankle[1] - 0.03) / 0.04) ** 2), 0.0008 - z)).astype(np.float32)
                tread = np.where((np.abs((y + 0.12 * np.abs(x - ankle[0])) / 0.017 % 1 - 0.5) < 0.17) & (z < 0.0075), 0.004, 0.0)
                walls = np.maximum(walls, np.where(tread > 0, 0.0075 - z, -1.0)).astype(np.float32)
                up = np.maximum(sock, z - 0.30 * k)
                P1, Q1 = v.skin(up)
                P2, Q2 = v.skin(ndi.gaussian_filter(walls, 0.7), 1)
                return dict(p1=P1, q1=Q1, p2=P2, q2=Q2)
            d = kept("boot", dict(self.key, side=s, v=5), make)
            W = b.near(d["p1"], 8)
            p = d["p1"]
            # wound with bands of cloth from the ankle up
            axis = b.bones[f"shin.{s}"]
            z = p[:, 2]
            a = np.arctan2(p[:, 0] - axis[2][0], -(p[:, 1] - axis[2][1]))
            u = (z + 0.012 * (1 if s == "L" else -1) * a / np.pi * 1.0) / 0.027
            lap = u % 1
            wound = smooth(z, 0.105 * k, 0.125 * k)
            n = V.normals(p, d["q1"])
            h = wound * (0.0030 + 0.0040 * smooth(lap, 0.0, 0.16) * (1 - 0.55 * lap))
            self.add(G.Piece(p + n * h[:, None], d["q1"], W, "wrap", tone=0.5 + 0.12 * np.sin(np.floor(u) * 2.4), wound=wound), f"Boot_{s}")
            self.add(G.Piece(d["p2"], d["q2"], b.near(d["p2"], 8), "sole", tone=0.4), f"Boot_Sole_{s}")

    # ------------------------------------------------------------- the head ---
    def cap(self):
        b, k = self.b, self.k
        eye = self.human.eye
        nose = b.p[(np.abs(b.p[:, 0]) < 0.01) & (b.p[:, 2] < eye[2]) & (b.p[:, 2] > eye[2] - 0.06)]
        tip = nose[nose[:, 1].argmin()]
        chin = self.human.chin
        self.face = dict(eye=eye, tip=tip, chin=chin)
        lo, hi = np.array([-0.13, tip[1] - 0.05, self.neck[2] - 0.05]), np.array([0.13, b.p[b.head > 0.5, 1].max() + 0.04, b.size + 0.04])

        def make():
            v = V.Volume(lo, hi, 0.0024)
            x, y, z = v.axes()
            d = v.of(b.p, b.q)
            tight = v.closed(d, 0.035, 1.2)
            # the opening of the face: an egg, seen from the front
            cz = (eye[2] + self.brow + chin[2] - 0.004) / 2
            half = (eye[2] + self.brow - chin[2] + 0.004) / 2
            wide = 0.0580 * k
            r = (np.abs(x / wide) ** 2.5 + np.abs((z - cz) / half) ** 2.5) ** (1 / 2.5)
            hole = (1 - r) * 0.055
            ahead = tip[1] + 0.082 - y                                                      # in front of the ears only
            s = np.minimum(hole, ahead)
            skin = tight - 0.0055 * k
            shell = np.maximum(np.maximum(skin, -(tight + 0.0080)), s)
            rim = np.sqrt(np.maximum(s, -s) ** 2 + (tight - 0.0030) ** 2) - 0.0062 * k             # a padded hem around the face
            rim = np.where(ahead > 0.004, rim, 1.0)
            cap = np.minimum(shell, rim)
            cap = np.maximum(cap, self.neck[2] + 0.045 * k + 0.35 * (y - self.neck[1]) - z)
            P1, Q1 = v.skin(cap.astype(np.float32), 2)
            # the mask: over the nose and the mouth
            near = v.closed(d, 0.014, 1.0)
            hug = np.minimum(near - 0.0125 * k, tight - 0.0102 * k)
            bridge, low = eye[2] - 0.016 * k, chin[2] - 0.014 * k
            side = np.abs(x)
            top = bridge - 0.62 * np.maximum(side - 0.006, 0) + 0.004
            m = np.maximum(z - top, low + 0.10 * side - z)
            m = np.maximum(m, side - 0.062 * k)
            m = np.maximum(m, y - (tip[1] + 0.088 * k))
            keel = 0.012 * k * np.exp(-(side / 0.013) ** 2) * np.clip(1 - np.abs(z - tip[2] + 0.018) / 0.05, 0, 1)
            half_mask = np.maximum(np.maximum(hug - keel, m), -(near + 0.0060))
            fan = z - 0.55 * side - chin[2]                                                # baleens: they slant up from the middle
            where = np.clip((side - 0.010) / 0.004, 0, 1) * np.clip((0.040 * k - side) / 0.006, 0, 1) * np.clip((fan - 0.014) / 0.004, 0, 1) * np.clip((0.062 * k - fan) / 0.006, 0, 1)
            half_mask = half_mask + (0.0034 * where * np.clip(1.4 * np.cos(2 * np.pi * fan / 0.0105) + 0.2, 0, 1)).astype(np.float32)
            P2, Q2 = v.skin(half_mask.astype(np.float32), 1)
            return dict(p1=P1, q1=Q1, p2=P2, q2=Q2)
        d = kept("cap", dict(self.key, v=13), make)
        self.add(G.Piece(d["p1"], d["q1"], b.near(d["p1"], 8), "hide", tone=0.35), "Suit_Cap")
        self.mask = G.Piece(d["p2"], d["q2"], b.near(d["p2"], 8), "mask", tone=0.4)
        self.add(self.mask, "Mask")
        self.filters()

    def filters(self):
        """Two cartridges on the cheeks of the mask, and the tubes that carry the breath to the collar."""
        k, m = self.k, self.mask
        head = (np.arange(len(self.b.names)) == self.b.names.index("head")).astype(float)
        n = V.normals(m.p, m.f)
        tip, chin = self.face["tip"], self.face["chin"]
        for e, a in ((1, 38), (-1, -38)):
            want = np.array([e * 0.046 * k, tip[1] + 0.045 * k, chin[2] + 0.040 * k])
            i = np.argsort(np.linalg.norm(m.p - want, axis=1) + np.where(n[:, 1] < 0.2, 0, 1))[:40]
            q, d = m.p[i].mean(0), n[i].mean(0) * (1, 1, 0.3)
            d /= np.linalg.norm(d)
            can = P.Part.join([P.lathe([(0.0165, -0.006), (0.0165, 0.004), (0.0150, 0.0055), (0.0150, 0.0105), (0.0162, 0.012), (0.0162, 0.0155), (0.0140, 0.0170), (0.0126, 0.0150), (0, 0.0150)], 32, 0.0007, "metal"),
                               *[P.box((0.0235 - 0.0045 * abs(j), 0.0014, 0.003), 0.0004, "steel").move((0, j * 0.0046, 0.0158)) for j in range(-2, 3)]]).scale(k)
            self.rigid(can.move(q, z=d, y=(0, 0.2, 1)), q, "Mask_Filter", head)
            low = q + np.array([e * 0.006, 0.012, -0.012]) * k
            end, o = self.anchors[f"collar{a}"]
            path = P.spline([low, low + (e * 0.014 * k, 0.004, -0.018 * k), (low + end) / 2 + o * 0.020 * k, end + o * 0.010 + (0, 0, 0.016 * k), end + o * 0.003], 40)
            tube = P.Part.join([P.tube(path, 0.0046 * k + 0.0007 * np.cos(np.arange(40) * np.pi), 10, "rubber", 0.3)])
            w = self.b.near(tube.v, 12)
            u = np.clip((tube.v[:, 2] - end[2]) / max(low[2] - end[2], 1e-3), 0, 1)[:, None]
            f = np.concatenate([np.concatenate([t, V.triangles(s) if len(s) else np.zeros((0, 3), int)]) for _, t, s in tube.faces])
            self.add(G.Piece(tube.v, f, w * (1 - u) + head * u, "rubber", edge=0.01, tone=0.3), "Mask_Hose")
