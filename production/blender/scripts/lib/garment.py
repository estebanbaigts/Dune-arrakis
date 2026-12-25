"""Tailoring on a body: the skin made fine, a chart of every limb, panels cut along lines, quilting that runs like ripples of sand.

    b = Fine(human)                             214,000 faces of about 3 mm, with the weights of the bones
    b.arm["L"].l, .a, .w                        along the arm from the shoulder (metres), around it (0 ahead, + outwards), how much it belongs to it
    s = pad(b.leg["L"], 0.20, 0.0, 0.12, 0.05)  metres inside a rounded shape drawn on the limb
    piece = panel(b, s, thick=0.006)            a sheet of that shape lying on the suit, its edges rolled
"""
from __future__ import annotations

import numpy as np
from scipy.sparse import coo_matrix, diags, identity
from scipy.sparse.linalg import splu
from scipy.spatial import cKDTree

import human as H
import volume as V


def solver(A):
    return splu(A.tocsc(), permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options=dict(SymmetricMode=True))


def subdivide(q, n):
    """Catmull-Clark on a closed skin of quads: the matrix that makes the new points from the old ones, and the new faces."""
    e4 = np.stack([q, np.roll(q, -1, 1)], -1).reshape(-1, 2)
    e, back = np.unique(np.sort(e4, 1), axis=0, return_inverse=True)
    back = back.reshape(-1, 4)
    m, k = len(e), len(q)
    f = coo_matrix((np.full(4 * k, 0.25), (np.repeat(np.arange(k), 4), q.ravel())), (k, n)).tocsr()
    fe = coo_matrix((np.ones(4 * k), (back.ravel(), np.repeat(np.arange(k), 4))), (m, k)).tocsr()          # faces of an edge
    ends = coo_matrix((np.full(2 * m, 0.5), (np.repeat(np.arange(m), 2), e.ravel())), (m, n)).tocsr()
    E = 0.5 * ends + 0.5 * (diags(1 / np.asarray(fe.sum(1)).ravel()) @ fe @ f)
    vf = coo_matrix((np.ones(4 * k), (q.ravel(), np.repeat(np.arange(k), 4))), (n, k)).tocsr()
    ve = coo_matrix((np.ones(2 * m), (e.ravel(), np.repeat(np.arange(m), 2))), (n, m)).tocsr()
    val = np.asarray(ve.sum(1)).ravel()
    P = diags(1 / val) @ (diags(1 / np.asarray(vf.sum(1)).ravel()) @ vf @ f + 2 * diags(1 / val) @ ve @ ends + diags(val - 3) @ identity(n))
    from scipy.sparse import vstack
    S = vstack([P, E, f]).tocsr()
    c, a, b, d = q, n + back, n + m + np.arange(k)[:, None] * np.ones(4, int), n + np.roll(back, 1, 1)
    return S, np.stack([c, a, b, d], -1).reshape(-1, 4)


class Chart:
    def __init__(self, l, a, r, w, length):
        self.l, self.a, self.r, self.w, self.length = l, a, r, w, length


class Fine:
    def __init__(self, human, levels=2):
        self.human, self.bones = human, human.bones
        self.names, W = H.weigh(human.points, human.quads, human.bones)
        # a skull does not bend: all that is above the jaw follows the head
        z, chin = human.points[:, 2], human.chin
        up = np.clip((z - chin[2] + 0.030) / 0.035, 0, 1)
        up = (up * up * (3 - 2 * up))[:, None]
        W = W * (1 - up) + up * (np.arange(W.shape[1]) == self.names.index("head"))
        p, q, self.S = human.points, human.quads, []
        for _ in range(levels):
            S, q2 = subdivide(q, len(p))
            self.S.append((S, q))
            p, q, W = S @ p, q2, S @ W
        self.p, self.q, self.W = p, q, W / W.sum(1, keepdims=True)
        self.t = V.triangles(q)
        self.n = V.normals(p, q)
        self.coarse = self.S[0][0] @ human.points if levels > 1 else human.points               # the skin one level above
        self.size = human.size
        k = {n: i for i, n in enumerate(self.names)}
        self.arm = {s: self._limb((f"upperarm.{s}", f"forearm.{s}"), s, [i for n, i in k.items() if n.endswith("." + s) and n.startswith(("upperarm", "forearm", "hand", "finger"))]) for s in H.SIDES}
        self.leg = {s: self._limb((f"thigh.{s}", f"shin.{s}"), s, [i for n, i in k.items() if n.endswith("." + s) and n.startswith(("thigh", "shin", "foot", "toe"))]) for s in H.SIDES}
        self.hand = {s: self.W[:, [i for n, i in k.items() if n.endswith("." + s) and n.startswith(("hand", "finger"))]].sum(1) for s in H.SIDES}
        self.foot = {s: self.W[:, [i for n, i in k.items() if n.endswith("." + s) and n.startswith(("foot", "toe"))]].sum(1) for s in H.SIDES}
        self.head = self.W[:, k["head"]]
        self.trunk = 1 - sum(self.arm[s].w + self.leg[s].w for s in H.SIDES)
        mid = np.abs(p[:, 0]) < 0.02
        z = np.linspace(0.85 * self.bones["hips"][1][2], self.bones["head"][1][2], 30)
        front = np.array([p[mid & (abs(p[:, 2] - u) < 0.03), 1].min() for u in z])
        rear = np.array([p[mid & (abs(p[:, 2] - u) < 0.03), 1].max() for u in z])
        self.yc = np.interp(p[:, 2], z, (front + rear) / 2)
        self.around = np.arctan2(p[:, 0], -(p[:, 1] - self.yc))                              # 0 ahead, + to its left

    def _limb(self, two, side, mine):
        (_, a, b), (_, _, c) = self.bones[two[0]], self.bones[two[1]]
        p, i, j = self.p, self.names.index(two[0]), self.names.index(two[1])
        w = self.W[:, mine].sum(1)
        u, v = self.W[:, i], np.maximum(w - self.W[:, i], 0)
        s = np.maximum(u + v, 1e-6)
        u = np.where(u + v > 1e-6, u / s, 1.0)
        out = []
        L = 0.0
        for o, e in ((a, b), (b, c)):
            d = (e - o) / np.linalg.norm(e - o)
            f = np.array([0, -1.0, 0]) - d * -d[1]                                           # straight ahead, seen across the limb
            f /= np.linalg.norm(f)
            g = np.cross(d, f) * (1 if np.cross(d, f)[0] * (1 if side == "L" else -1) > 0 else -1)      # outwards
            q = p - o
            x, y = q @ f, q @ g
            r = np.hypot(x, y)
            out.append((L + q @ d, x / np.maximum(r, 1e-6), y / np.maximum(r, 1e-6), r))
            L += np.linalg.norm(e - o)
        (l0, x0, y0, r0), (l1, x1, y1, r1) = out
        return Chart(u * l0 + (1 - u) * l1, np.arctan2(u * y0 + (1 - u) * y1, u * x0 + (1 - u) * x1), u * r0 + (1 - u) * r1, w, (np.linalg.norm(b - a), np.linalg.norm(c - b)))

    def near(self, points, k=6):
        """The weights that something lying on the suit takes from it."""
        if not hasattr(self, "tree"):
            self.tree = cKDTree(self.p)
        d, i = self.tree.query(points, k)
        w = 1 / np.maximum(d, 1e-4) ** 2
        return np.einsum("ij,ijk->ik", w / w.sum(1, keepdims=True), self.W[i])

    def drawn(self, much, reach=0.05, h=0.004):
        """The skin of a cloth drawn tight: it bridges the hollows that a ball of `reach` metres cannot enter. much: 0..1, one per fine point."""
        lo, hi = self.p.min(0) - 0.09, self.p.max(0) + 0.09
        lo[2], hi[2] = 0.42 * self.size, self.bones["head"][1][2] + 0.08                     # the trunk, the arms beside it
        v = V.Volume(lo, hi, h)
        d = v.closed(v.of(self.p, self.q), reach, 1.6)
        p = self.p.copy()
        for _ in range(6):
            n = V.normals(p, self.q)
            p = p - n * (np.minimum(v.at(d, p), 0) * 0.7 * much)[:, None]
            p = p + 0.6 * much[:, None] * (V.relax(p, self.q, 3, 0.6, -0.61) - p)
        return p


# --------------------------------------------------------------- quilting ---
def ripples(b, toward, spacing, seed=0):
    """Evenly spaced waves over the whole skin, that fork where they must, as the ripples of the dunes do (after Knoeppel et al., 2015).
    toward: (fine points, 3), the direction that crosses the waves; spacing: metres, one per point. Returns their phase, -pi..pi, pi in the seams."""
    S, q = b.S[-1]
    c = b.coarse
    nc = V.normals(c, q)
    take = lambda x: (S.T @ x) / (S.T @ np.ones(len(b.p)))[(slice(None),) + (None,) * (np.ndim(x) - 1)]

    def field(d, lam, n):
        d = d - n * np.sum(d * n, 1, keepdims=True)
        return d / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9) * (2 * np.pi / lam)[:, None]
    X = field(take(toward), take(spacing), nc)
    t = V.triangles(q)
    i, j, w = [], [], []
    for k in range(3):                                                                    # cotangent of the angle that faces each edge
        o, u, v = t[:, k], t[:, (k + 1) % 3], t[:, (k + 2) % 3]
        x, y = c[u] - c[o], c[v] - c[o]
        cot = np.sum(x * y, 1) / np.maximum(np.linalg.norm(np.cross(x, y), axis=1), 1e-12)
        i.append(u), j.append(v), w.append(np.clip(0.5 * cot, 0.02, 5))
    i, j, w = map(np.concatenate, (i, j, w))
    turn = np.exp(1j * np.sum(0.5 * (X[i] + X[j]) * (c[j] - c[i]), 1))
    n = len(c)
    A = coo_matrix((np.r_[-w * turn, -w * turn.conj()], (np.r_[j, i], np.r_[i, j])), (n, n)).tocsc()
    A = A + diags(np.bincount(np.r_[i, j], np.r_[w, w], n)).tocsc()
    f = solver(A + 1e-4 * identity(n, format="csc"))
    psi = np.exp(2j * np.pi * np.random.default_rng(seed).random(n))
    for k in range(18):
        psi = f.solve(psi)
        psi /= np.sqrt(np.mean(np.abs(psi) ** 2)) if k < 10 else np.maximum(np.abs(psi), 1e-30)      # at last, as strong everywhere: only the forks stay weak
    M = S.tocoo()
    Y = field(toward, spacing, b.n)
    carry = np.exp(1j * np.sum(0.5 * (X[M.col] + Y[M.row]) * (b.p[M.row] - c[M.col]), 1))
    fine = np.bincount(M.row, (M.data * carry * psi[M.col]).real, len(b.p)) + 1j * np.bincount(M.row, (M.data * carry * psi[M.col]).imag, len(b.p))
    return np.angle(fine), np.abs(fine)


def pillow(phase, sharp=0.65):
    """Height of the quilting, 0 in the seam, 1 on the crest."""
    return np.abs(np.cos(phase / 2)) ** sharp


# ------------------------------------------------------- shapes on a chart ---
def rounded(x, y, half_x, half_y, corner):
    """Metres inside a rounded rectangle."""
    u, v = np.abs(x) - half_x + corner, np.abs(y) - half_y + corner
    return corner - np.hypot(np.maximum(u, 0), np.maximum(v, 0)) - np.minimum(np.maximum(u, v), 0)


def pad(chart, l, a, long, wide, corner=0.03, lean=0.0, belongs=0.5, taper=0.0):
    """A rounded shape on a limb. l, a: its middle (metres along, degrees around); long, wide: metres; lean: how much it slants; taper: narrower downwards."""
    x = chart.l - l
    y = _wrap(chart.a - np.radians(a)) * np.maximum(chart.r, 0.02) - lean * x
    s = rounded(x, y * (1 + taper * x / long), long / 2, wide / 2, corner)
    return np.where(chart.w > belongs, s, -1.0)


def _wrap(a):
    return (a + np.pi) % (2 * np.pi) - np.pi


def band(chart, l0, l1, lean=0.0, at=0.0, belongs=0.5):
    """A sleeve between two heights of a limb, its rims slanted by `lean` metres towards the angle `at`."""
    x = chart.l - lean * np.cos(chart.a - np.radians(at))
    return np.where(chart.w > belongs, np.minimum(x - l0, l1 - x), -1.0)


# ------------------------------------------------------------------ cutting ---
def split(t, values, at, n):
    """Cuts the triangles along values == at. Returns the new triangles, and the points added as (i, j, share of j)."""
    v = values - at
    v = np.where(np.abs(v) < 1e-7, 1e-7, v)
    up = v[t] > 0
    k = up.sum(1)
    whole = (k == 0) | (k == 3)
    out, c = [t[whole]], t[~whole]
    if len(c) == 0:
        return t, np.zeros((0, 2), int), np.zeros(0)
    one = up[~whole]
    odd = np.where((one.sum(1) == 1)[:, None], one, ~one).argmax(1)                          # the corner that is alone on its side
    r = np.arange(len(c))
    a, b, d = c[r, odd], c[r, (odd + 1) % 3], c[r, (odd + 2) % 3]
    e = np.concatenate([np.stack([a, b], 1), np.stack([a, d], 1)])
    es = np.sort(e, 1)
    u, back = np.unique(es, axis=0, return_inverse=True)
    back = back.ravel() + n
    x, y = back[:len(c)], back[len(c):]
    out += [np.stack([a, x, y], 1), np.stack([x, b, d], 1), np.stack([x, d, y], 1)]
    return np.concatenate(out), u, v[u[:, 0]] / (v[u[:, 0]] - v[u[:, 1]])


class Cut:
    """A piece of a skin between lines drawn on it: which mix of the skin's points each of its points is."""

    def __init__(self, tris, s, levels, keep=0.0, margin=0.004):
        n = len(s)
        t = tris[(s[tris] > keep - margin).any(1)]
        C, s = identity(n, format="csr"), s.astype(float).copy()
        for at in sorted(levels):
            t, pair, share = split(t, s, at, len(s))
            if len(pair):
                from scipy.sparse import vstack
                m = len(pair)
                add = coo_matrix((np.r_[1 - share, share], (np.r_[np.arange(m), np.arange(m)], np.r_[pair[:, 0], pair[:, 1]])), (m, len(s))).tocsr()
                C = vstack([C, add @ C]).tocsr()
                s = np.r_[s, np.full(m, float(at))]
        t = t[(s[t].mean(1) > keep) & (s[t].min(1) > keep - 1e-6)]
        used, back = np.unique(t, return_inverse=True)
        self.C, self.t, self.s = C[used], back.reshape(-1, 3), s[used]

    def __call__(self, x):
        return self.C @ x


class Piece:
    """points at rest, triangles or quads, weights of the bones, what it is made of, and marks for its material."""

    def __init__(self, p, f, W, mat, **marks):
        self.p, self.f, self.W, self.mat, self.marks = p, f, W, mat, {k: np.broadcast_to(np.asarray(v, float), (len(p),)).copy() for k, v in marks.items()}
        self.uv = None


def roll(s, r):
    """The rounded border of a sheet: 0 at its edge, 1 from r metres inside."""
    q = np.clip(s / r, 0, 1)
    return np.sqrt(np.maximum(1 - (1 - q) ** 2, 0))


def panel(b, s, thick, under, mat, edge=None, stitch=None, relief=None, on=None, levels=(), sink=0.0015, **marks):
    """A sheet of the shape s > 0 (metres inside it), lying `under` metres above the skin `on`. stitch: metres from the edge where a seam pulls it down.
    relief(s, cut): what is added to its height."""
    r = edge or min(thick, 0.006)
    lv = [0.0, 0.10 * r, 0.35 * r, 0.7 * r, r] + ([stitch - 0.0022, stitch, stitch + 0.0022] if stitch else []) + list(levels)
    c = Cut(b.t, s, lv)
    if len(c.t) == 0:
        return None
    p, n = c(b.p if on is None else on), c(b.n if on is None else V.normals(on, b.q))
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    h = (thick + sink) * roll(c.s, r) - sink
    if stitch:
        h -= 0.35 * thick * np.exp(-((c.s - stitch) / 0.0016) ** 2)
    if relief is not None:
        h += relief(c.s, c) * roll(c.s, r)
    u = c(np.broadcast_to(np.asarray(under, float), (len(b.p),)))
    out = Piece(p + n * (u + h)[:, None], c.t, c(b.W), mat, edge=c.s, **{k: (c(v) if np.ndim(v) else v) for k, v in marks.items()})
    if stitch:
        out.seam = (np.flatnonzero(np.abs(c.s - stitch) < 1e-6), n)
    return out


def chains(points, faces, line):
    """The points of a line drawn on a mesh, put in order: a list of runs of indices."""
    on = np.zeros(len(points), bool)
    on[line] = True
    e = np.concatenate([faces[:, [0, 1]], faces[:, [1, 2]], faces[:, [2, 0]]])
    e = np.unique(np.sort(e[on[e].all(1)], 1), axis=0)
    near = {}
    for a, b in e.tolist():
        near.setdefault(a, []).append(b)
        near.setdefault(b, []).append(a)
    left, out = set(near), []
    for start in sorted(near, key=lambda k: len(near[k]) != 1):                           # open ends first
        if start not in left:
            continue
        run = [start]
        left.discard(start)
        while True:
            q = [k for k in near[run[-1]] if k in left]
            if not q:
                break
            run.append(q[0])
            left.discard(q[0])
        if len(run) > 6:
            out.append(run + [start] if start in near[run[-1]] and len(run) > 8 else run)
    return out


def stitches(piece, step=0.0058, long=0.0040, thick=0.00065, lift=0.0008):
    """The thread itself, stitch after stitch, along the seam of a sheet."""
    line, n = piece.seam
    ring = np.radians([0, 60, 120, 180, 240, 300])
    t = np.array([-1.0, -0.72, 0.0, 0.72, 1.0]) * long / 2
    r = np.array([0.35, 0.95, 1.0, 0.95, 0.35]) * thick
    drop = np.array([-1.6, -0.4, 0.0, -0.4, -1.6]) * thick
    P, W, F, k = [], [], [], 0
    i, j = np.meshgrid(np.arange(4), np.arange(6), indexing="ij")
    f = np.stack([i * 6 + j, i * 6 + (j + 1) % 6, (i + 1) * 6 + (j + 1) % 6, (i + 1) * 6 + j], -1).reshape(-1, 4)
    for run in chains(piece.p, piece.f, line):
        q = piece.p[run]
        for _ in range(3):
            q[1:-1] = 0.25 * q[:-2] + 0.5 * q[1:-1] + 0.25 * q[2:]
        L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(q, axis=0), axis=1))]
        m = int(L[-1] / step)
        if m < 2:
            continue
        s = (np.arange(m) + 0.5) * L[-1] / m
        at = np.stack([np.interp(s, L, q[:, c]) for c in range(3)], 1)
        way = np.stack([np.interp(s + 0.002, L, q[:, c]) - np.interp(s - 0.002, L, q[:, c]) for c in range(3)], 1)
        way /= np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-9)
        idx = np.array(run)[np.clip(np.searchsorted(L, s), 0, len(run) - 1)]
        up = n[idx]
        side = np.cross(way, up)
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
        v = at[:, None, None] + way[:, None, None] * t[None, :, None, None] + (side[:, None, None] * np.cos(ring)[None, None, :, None] + up[:, None, None] * np.sin(ring)[None, None, :, None]) * r[None, :, None, None] + up[:, None, None] * (lift + drop)[None, :, None, None]
        P.append(v.reshape(-1, 3))
        W.append(np.repeat(piece.W[idx], 30, 0))
        F.append((f[None] + 30 * np.arange(m)[:, None, None]).reshape(-1, 4) + k)
        k += 30 * m
    if P:
        f = np.concatenate(F)
        return Piece(np.concatenate(P), np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]), np.concatenate(W), "thread", tone=0.5)
