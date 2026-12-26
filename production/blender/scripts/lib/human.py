"""A human body of any adult age and build, its bones, and its poses. Metres; z up; it faces -y; its left is +x.

    h = Human(gender=1, age=0.62, muscle=0.6, weight=0.3, height=0.6, face={"nose/nose-hump-incr": 0.5})
    h.points, h.quads                       the body as it stands at rest, arms a little away
    h.bones[name]                           (parent, head, tail)
    posed = h.pose({"upperarm.L": (0.2, -0.3, -1)}, points, weights)

Mesh and shapes: MakeHuman, CC0 (see prepare_human.py). Bones and weights are worked out here."""
from functools import lru_cache
from pathlib import Path

import numpy as np

DATA = Path(__file__).resolve().parents[2] / "assets/human/human.npz"
SIDES = ("L", "R")


@lru_cache(maxsize=1)
def data():
    return dict(np.load(DATA, allow_pickle=False))


def _axes(v):
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1) * 0.1                     # decimetres, y up, facing z -> metres, z up, facing -y


class Human:
    def __init__(self, gender=1.0, age=0.55, muscle=0.5, weight=0.5, height=0.5, proportions=0.6, origin=(0.4, 0.25, 0.35), face=None):
        d = data()
        v = d["points"].astype(np.float64).copy()
        names = {n: i for i, n in enumerate(d["shapes"])}

        def add(name, w):
            if abs(w) < 1e-4:
                return
            i = names[name]
            a, b = d["shape_at"][i], d["shape_at"][i + 1]
            np.add.at(v, d["shape_index"][a:b], d["shape_vector"][a:b] * (0.001 * w))
        old = max(0.0, age * 2 - 1)
        G, A = {"male": gender, "female": 1 - gender}, {"old": old, "young": 1 - old}

        def three(x, low, mid, high):
            r = {high: max(0.0, 2 * x - 1), low: max(0.0, 1 - 2 * x)}
            r[mid] = 1 - r[high] - r[low]
            return r
        M, W = three(muscle, "minmuscle", "averagemuscle", "maxmuscle"), three(weight, "minweight", "averageweight", "maxweight")
        H, P = three(height, "minheight", None, "maxheight"), three(proportions, "uncommonproportions", None, "idealproportions")
        for g, wg in G.items():
            for a, wa in A.items():
                for e, we in zip(("african", "asian", "caucasian"), origin):
                    add(f"macrodetails/{e}-{g}-{a}", wg * wa * we)
                for m, wm in M.items():
                    for w, ww in W.items():
                        k = wg * wa * wm * ww
                        add(f"macrodetails/universal-{g}-{a}-{m}-{w}", k)
                        for h, wh in H.items():
                            if h:
                                add(f"macrodetails/height/{g}-{a}-{m}-{w}-{h}", k * wh)
                        for p, wp in P.items():
                            if p:
                                add(f"macrodetails/proportions/{g}-{a}-{m}-{w}-{p}", k * wp)
        for n, w in (face or {}).items():
            if n.split("/")[-1][:2] == "l-" and n.replace("/l-", "/r-") not in (face or {}):   # both sides alike, unless told otherwise
                add(n.replace("/l-", "/r-"), w)
            add(n, w)
        self.all = _axes(v)
        self.all[:, 2] -= self.all[np.unique(d["quads"][d["part"] == 0]), 2].min()             # feet on the ground
        body = d["quads"][d["part"] == 0].astype(np.int64)
        used, back = np.unique(body, return_inverse=True)
        self.points, self.quads, self.used = self.all[used], back.reshape(body.shape), used
        self.uv, self.corner = d["uv"], d["corner"][d["part"] == 0]
        self.joint = {n: self.all[d["joint_of"][d["joint_at"][i]:d["joint_at"][i + 1]]].mean(0) for i, n in enumerate(d["joints"])}
        eye, mid = (self.joint["eye.L____head"] + self.joint["eye.R____head"]) / 2, self.points[(np.abs(self.points[:, 0]) < 0.008) & (self.points[:, 1] < self.joint["head____head"][1])]
        lip = mid[(mid[:, 2] < eye[2] - 0.060) & (mid[:, 2] > eye[2] - 0.095), 1].min()
        jaw = mid[(mid[:, 2] < eye[2] - 0.085) & (mid[:, 2] > eye[2] - 0.165) & (mid[:, 1] < lip + 0.022)]
        self.eye, self.chin = eye, jaw[jaw[:, 2].argmin()]                                 # between the eyes; under the chin
        self.bones = self._bones()

    def part(self, name):
        """The points and faces of a piece that is not skin: eyes, lashes, teeth…"""
        d = data()
        f = d["quads"][d["part"] == list(d["parts"]).index(name)].astype(np.int64)
        used, back = np.unique(f, return_inverse=True)
        return self.all[used], back.reshape(f.shape)

    def _bones(self):
        J = lambda n, e="head": self.joint[f"{n}____{e}"]
        b = {}
        b["hips"] = (None, J("root"), J("spine05"))
        b["spine1"] = ("hips", J("spine05"), J("spine03"))
        b["spine2"] = ("spine1", J("spine03"), J("spine01"))
        b["chest"] = ("spine2", J("spine01"), J("neck01"))
        b["neck"] = ("chest", J("neck01"), J("head"))
        b["head"] = ("neck", J("head"), J("head", "tail"))
        for s in SIDES:
            b[f"clavicle.{s}"] = ("chest", J(f"clavicle.{s}"), J(f"upperarm01.{s}"))
            b[f"upperarm.{s}"] = (f"clavicle.{s}", J(f"upperarm01.{s}"), J(f"lowerarm01.{s}"))
            b[f"forearm.{s}"] = (f"upperarm.{s}", J(f"lowerarm01.{s}"), J(f"wrist.{s}"))
            b[f"hand.{s}"] = (f"forearm.{s}", J(f"wrist.{s}"), J(f"finger3-1.{s}"))
            for f in range(1, 6):
                last = f"hand.{s}"
                for k in range(1, 4):
                    n = f"finger{f}{k}.{s}"
                    b[n] = (last, J(f"finger{f}-{k}.{s}"), J(f"finger{f}-{k + 1}.{s}") if k < 3 else J(f"finger{f}-3.{s}", "tail"))
                    last = n
            b[f"thigh.{s}"] = ("hips", J(f"upperleg01.{s}"), J(f"lowerleg01.{s}"))
            b[f"shin.{s}"] = (f"thigh.{s}", J(f"lowerleg01.{s}"), J(f"foot.{s}"))
            b[f"foot.{s}"] = (f"shin.{s}", J(f"foot.{s}"), J(f"toe2-1.{s}"))
            b[f"toe.{s}"] = (f"foot.{s}", J(f"toe2-1.{s}"), J(f"toe2-3.{s}", "tail"))
        return b

    @property
    def size(self):
        return float(self.points[:, 2].max())


# ------------------------------------------------------------------ poses ---
def _between(a, b):
    """The smallest turn that brings one direction onto another."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(a @ b)
    if c < -0.9999:
        o = np.cross(a, [1, 0, 0] if abs(a[0]) < 0.9 else [0, 1, 0])
        return about(o, np.pi)
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


def about(axis, angle):
    a = np.asarray(axis, float) / np.linalg.norm(axis)
    k = np.array([[0, -a[2], a[1]], [a[2], 0, -a[0]], [-a[1], a[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def turns(bones, aims, twists=None, root=None, spins=None):
    """For each bone, a turn and a shift that carry the body from rest to the pose.
    aims: {bone: direction it points to}, in the frame of the root; a bone that is not named follows its parent. twists: {bone: degrees about itself}.
    root: (turn 3x3, position of the hips). spins: {bone: (axis at rest, degrees)}, a turn in the frame of its parent (fingers that close)."""
    out, twists, spins = {}, twists or {}, spins or {}
    R0, at = root if root else (np.eye(3), bones["hips"][1])
    for n, (parent, head, tail) in bones.items():
        if parent is None:
            R, p = R0, np.asarray(at, float)
        else:
            Rp, tp = out[parent]
            R, p = Rp, Rp @ head + tp
        if n in spins:                                                                 # (axis, degrees), or the turn itself
            R = R @ (spins[n] if isinstance(spins[n], np.ndarray) else about(spins[n][0], np.radians(spins[n][1])))
        if n in aims:
            d = tail - head
            want = R0 @ np.asarray(aims[n], float)
            R = _between(R @ d, want) @ R
        if n in twists:
            R = about(R @ (tail - head), np.radians(twists[n])) @ R
        out[n] = (R, p - R @ head)
    return out


def fist(bones, side, much):
    """How the fingers close: much 0 (flat) to 1 (around a stick)."""
    across = bones[f"finger51.{side}"][1] - bones[f"finger21.{side}"][1]
    palm = np.cross(bones[f"hand.{side}"][2] - bones[f"hand.{side}"][1], across)
    out = {}
    for f in range(2, 6):
        for k, d in ((1, 62), (2, 78), (3, 48)):
            out[f"finger{f}{k}.{side}"] = (across, (1 if side == "L" else 1) * -d * much)
    for k, d in ((1, 24), (2, 34), (3, 30)):
        out[f"finger1{k}.{side}"] = (palm, (-1 if side == "L" else 1) * d * much)
    return out


def bend(points, weights, names, moves):
    """Skin the points. weights: (n, bones) or a list of (index, weight) of four."""
    T = np.stack([np.concatenate([moves[n][0], moves[n][1][:, None]], 1) for n in names])       # (b, 3, 4)
    M = np.tensordot(weights, T, 1)
    return (M[..., :3] @ points[..., None])[..., 0] + M[..., 3]


# ---------------------------------------------------------------- weights ---
def weigh(points, quads, bones, reach=3.2):
    """How much each bone carries each point: nearness to the bone, seen through the body, then evened out over the skin."""
    from scipy.sparse import coo_matrix, diags
    from scipy.sparse.linalg import splu
    names = list(bones)
    n = len(points)
    D = np.empty((n, len(names)))
    for i, k in enumerate(names):
        _, a, b = bones[k]
        ab = b - a
        t = np.clip(((points - a) @ ab) / (ab @ ab), 0, 1)
        D[:, i] = np.linalg.norm(points - (a + t[:, None] * ab), axis=1)
    # a limb does not carry the other side, nor the trunk a hand
    side = np.array([0 if "." not in k else (1 if k.endswith("L") else -1) for k in names])
    x = points[:, 0:1]
    D += 1.0 * np.maximum(0, -side[None] * x - 0.012) * 40
    e = np.concatenate([quads[:, [0, 1]], quads[:, [1, 2]], quads[:, [2, 3]], quads[:, [3, 0]]])
    e = np.unique(np.sort(e, 1), axis=0)
    L = np.linalg.norm(points[e[:, 0]] - points[e[:, 1]], axis=1)
    w = 1 / np.maximum(L, 1e-4)
    W = coo_matrix((np.r_[w, w], (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    Lap = diags(np.asarray(W.sum(1)).ravel()) - W
    near = D.min(1)
    mine = D < near[:, None] * 1.0001 + 1e-9
    heat = 1.0 / np.maximum(near, 0.004) ** 2                                              # the heat that the nearest bone gives (after Baran and Popovic)
    area = np.asarray(W.sum(1)).ravel()
    scale = 0.22 * np.median(area) * np.median(near) ** 2
    H = diags(heat * scale)
    A = splu((Lap + H).tocsc(), permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options=dict(SymmetricMode=True))
    out = A.solve((H @ (mine / mine.sum(1, keepdims=True))))
    out = np.clip(out, 0, None)
    keep = np.sort(out, 1)[:, -4][:, None]
    out = np.where(out >= keep, out, 0)
    return names, out / out.sum(1, keepdims=True)
