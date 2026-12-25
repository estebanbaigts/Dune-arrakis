"""Three Fremen: the sentinel with its hook, the bearer of water, the elder. Who they are, how they stand, what the wind does to their cloaks.

    d = dressed("sentinel")      pieces: [name, matter, points, faces, points at rest, marks], cloth, skin, hairs, joints; feet at the origin, facing -y
"""
from __future__ import annotations

import hashlib
import json
import pickle

import numpy as np
from scipy import ndimage as ndi

import drape as D
import fremen_gear as E
import human as H
import parts as P
import stillsuit as T
import volume as V

WHO = dict(sentinel=dict(gender=1, age=0.60, muscle=0.68, weight=0.36, height=0.60, proportions=0.75, origin=(0.35, 0.20, 0.45)),
           bearer=dict(gender=0, age=0.53, muscle=0.55, weight=0.38, height=0.56, proportions=0.75, origin=(0.40, 0.25, 0.35)),
           elder=dict(gender=1, age=0.86, muscle=0.42, weight=0.30, height=0.50, proportions=0.55, origin=(0.45, 0.15, 0.40)))
FEET = {"foot.L": (0.22, -1, -0.40), "foot.R": (-0.42, -1, -0.40), "toe.L": (0.22, -1, -0.10), "toe.R": (-0.42, -1, -0.10)}
POSE = dict(
    sentinel=dict(aims={"spine2": (0.02, -0.03, 1), "chest": (0.02, -0.02, 1), "head": (0.02, -0.05, 1), "upperarm.L": (0.30, -0.18, -1), "forearm.L": (0.10, -0.75, -0.55), "hand.L": (0.0, -0.9, -0.35), "upperarm.R": (-0.62, -0.42, -0.75), "forearm.R": (-0.06, -0.86, 0.62),
                        "hand.R": (0.12, -0.75, 0.7), "thigh.L": (0.16, -0.16, -1), "shin.L": (0.06, 0.10, -1), "thigh.R": (-0.10, 0.05, -1), "shin.R": (-0.05, 0.09, -1), **FEET}, twists={"head": 18}, fist=dict(L=0.35, R=0.95)),
    bearer=dict(aims={"chest": (0, -0.10, 1), "head": (0, -0.10, 1), "upperarm.L": (0.22, -0.05, -1), "forearm.L": (0.06, -0.30, -1), "upperarm.R": (-0.20, 0.05, -1), "forearm.R": (-0.02, -0.55, -0.8), "thigh.L": (0.08, 0.10, -1), "shin.L": (0.02, 0.22, -1),
                      "thigh.R": (-0.08, -0.24, -1), "shin.R": (-0.02, 0.05, -1), "foot.L": (0.10, -1, -0.42), "foot.R": (-0.12, -1, -0.36), "toe.L": (0.1, -1, -0.1), "toe.R": (-0.12, -1, -0.1)}, twists={"head": -14}, fist=dict(L=0.9, R=0.5)),
    elder=dict(aims={"spine2": (0, -0.16, 1), "chest": (0, -0.24, 1), "neck": (0, -0.62, 1), "head": (0, -0.16, 1), "upperarm.L": (0.30, -0.10, -1), "forearm.L": (-0.10, -0.55, -0.8), "upperarm.R": (-0.36, -0.50, -1), "forearm.R": (0.10, -1.0, 0.10), "hand.R": (0.12, -0.9, 0.25),
                     "thigh.L": (0.10, -0.10, -1), "shin.L": (0.02, 0.14, -1), "thigh.R": (-0.10, -0.06, -1), "shin.R": (-0.04, 0.12, -1), "foot.L": (0.25, -1, -0.4), "foot.R": (-0.30, -1, -0.4), "toe.L": (0.25, -1, -0.1), "toe.R": (-0.3, -1, -0.1)}, twists={"head": 8},
               fist=dict(L=0.4, R=0.95)))
# the cloak: half a disc of cloth of this radius (metres, for 1.88 m); the wind: how strong, where to; the cloth that hangs from the belt: half width, length
CLOAK = dict(sentinel=dict(R=1.95, wind=420, way=(0.9, 0.42, 0.12), frames=66, panel=(0.115, 0.56)), bearer=dict(R=1.28, wind=170, way=(0.8, 0.6, 0.1), frames=60, panel=(0.150, 0.70)), elder=dict(R=1.75, wind=70, way=(0.8, 0.5, 0.0), frames=60, panel=(0.130, 0.78)))
SHEET, PANEL = (121, 76), (13, 36)


def eyes(human, k):
    a, b = np.meshgrid(np.linspace(0, np.pi, 40), np.linspace(0, 2 * np.pi, 49))
    i, j = np.meshgrid(np.arange(48), np.arange(39), indexing="ij")
    o = i * 40 + j
    F = np.stack([o, o + 1, o + 41, o + 40], -1).reshape(-1, 4)
    out = []
    for e in "LR":
        g = np.array([0, -1.0, -0.06])
        g /= np.linalg.norm(g)
        u = P.unit(np.cross(g, [0, 0, 1.0]))
        w = np.cross(u, g)
        r = 0.0146 * k * (1 + 0.075 * np.exp(-(a / 0.40) ** 4))                                  # the cornea stands out
        out.append((self_eye(human, e) + (r * np.cos(a))[..., None] * g + (r * np.sin(a) * np.cos(b))[..., None] * u + (r * np.sin(a) * np.sin(b))[..., None] * w, a))
    return [(p.reshape(-1, 3), F, a.ravel()) for p, a in out]


def self_eye(human, e):
    return human.joint[f"eye.{e}____head"]


def hairs(suit, who):
    """Eyebrows; the beard of the elder. Each hair: 5 points, at rest."""
    h, k, g = suit.human, suit.k, np.random.default_rng(5)
    b = suit.b
    face = (b.head > 0.8) & (b.p[:, 1] < h.joint["head____head"][1] - 0.02)
    p, n = b.p[face], b.n[face]
    from scipy.spatial import cKDTree
    out = []
    t = np.linspace(0, 1, 5)[None, :, None]

    def grow(root, normal, way, long, lift, curl):
        m = len(root)
        way = way - normal * np.sum(way * normal, 1, keepdims=True)
        way = P.unit(way + g.normal(0, curl, (m, 3)))
        long = long[:, None, None]
        out.append(root[:, None] - normal[:, None] * 0.0004 + way[:, None] * t * long + normal[:, None] * long * lift * (t - 0.75 * t ** 2) + np.array([0, 0, -1.0]) * long * 0.22 * t ** 2)
    old = who == "elder"
    flat = cKDTree(p[:, [0, 2]])
    for e in (-1, 1):
        m = 520 if old else 420
        s = g.random(m)
        x = e * (0.013 + 0.040 * s) * k
        z = h.eye[2] + ((0.0165 if old else 0.0150) + 0.0055 * np.sin(np.pi * np.clip(s * 1.05, 0, 1) ** 0.8) - 0.006 * s ** 3) * k + g.normal(0, 0.0019 - 0.0009 * s, m) * k
        _, i = flat.query(np.c_[x, z], 12)
        i = i[np.arange(m), p[i, 1].argmin(1)]
        root = np.c_[x, p[i, 1], z]
        grow(root, n[i], np.c_[e * (0.55 + 0.45 * s), np.zeros(m), 0.50 - 0.85 * s], (0.0125 if old else 0.0085) * k * g.uniform(0.6, 1.1, m), 0.22, 0.16 if old else 0.10)
        # lashes, along the upper lid
        m = 150
        a = np.radians(g.uniform(18, 165, m))
        x, z = e * (0.0315 - 0.0148 * np.cos(a)) * k, h.eye[2] + 0.0062 * np.sin(a) * k
        _, i = flat.query(np.c_[x, z], 12)
        i = i[np.arange(m), p[i, 1].argmin(1)]
        lash = np.c_[-e * 0.45 * np.cos(a), np.full(m, -1.0), np.full(m, 0.30)]
        root, way = p[i], P.unit(lash + g.normal(0, 0.08, (m, 3)))
        long = (0.0062 if old else 0.0088) * k * g.uniform(0.7, 1.1, m)[:, None, None]
        out.append(root[:, None] + way[:, None] * t * long + np.array([0, 0, 1.0]) * long * 0.45 * t ** 2)
    if old:
        mouth = np.array([0, 0, 0.60 * h.chin[2] + 0.40 * h.eye[2]])
        f = b.t[(b.head[b.t] > 0.8).all(1)]
        c = b.p[f].mean(1)
        nn = b.n[f].mean(1)
        x, z = np.abs(c[:, 0]) / k, (c[:, 2] - h.chin[2]) / k
        lip = np.hypot(x / 0.026, (c[:, 2] - mouth[2]) / k / 0.0085) < 1
        top = np.where(x < 0.030, 0.052, 0.040 + 0.30 * (x - 0.030))
        ok = (c[:, 1] < h.joint["head____head"][1]) & (z < top) & (z > -0.028) & ~lip & (nn[:, 1] < 0.45)
        w = np.where(ok, np.linalg.norm(np.cross(b.p[f[:, 1]] - b.p[f[:, 0]], b.p[f[:, 2]] - b.p[f[:, 0]]), axis=1) * np.clip((top - z) / 0.010, 0.05, 1), 0)
        i = g.choice(len(f), 16000, p=w / w.sum())
        u = g.random((16000, 3)) ** 0.8
        u /= u.sum(1, keepdims=True)
        root = (b.p[f[i]] * u[..., None]).sum(1)
        way = np.c_[0.35 * np.sign(root[:, 0]) * np.minimum(np.abs(root[:, 0]) / 0.03, 1), np.full(16000, -0.30), np.full(16000, -1.0)]
        grow(root, nn[i], way, (0.014 + 0.030 * np.exp(-(x[i] / 0.030) ** 2) * (z[i] < 0.030)) * k * g.uniform(0.55, 1.15, 16000), 0.40, 0.16)
    return np.concatenate(out)


def cut(n, d):
    """The three cloths, laid on the figure before they fall: sheets for drape.fall, and their flat pattern."""
    K = CLOAK[n]
    nu, nv = SHEET
    sk, q0 = d["cage"]
    J = d["joints"]
    hd = J["head"]
    top = d["skin"][0][:, 2].max()
    k = d["k_now"] = top / 1.88
    R = K["R"] * k
    u, v = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(0, 1, nv))
    u = np.sign(u) * np.abs(u) ** 1.15
    x, y = R * u * np.sqrt(1 - v * v / 2), R * v * np.sqrt(1 - u * u / 2)
    f = hd[2] @ np.array([0, -1.0, 0])
    f[2] = 0
    f /= np.linalg.norm(f)
    side = np.array([-f[1], f[0], 0])
    C = np.array([*(hd[0] * 0.4 + hd[1] * 0.6)[:2], 0])
    brow = ((sk[sk[:, 2] > top - 0.13 * k] - C) @ f).max()
    chest = sk[(np.abs((sk - C) @ side) < 0.12) & (np.abs(sk[:, 2] - (top - 0.42 * k)) < 0.05)]
    bust = ((chest - C) @ f).max()
    sh = max(J["upperarm.L"][0][2], J["upperarm.R"][0][2])
    # the way of the cloth from the crown to the shoulder and down
    r = 0.118 * k
    a = np.linspace(0, np.pi / 2, 12)
    px = np.r_[r * np.sin(a), r + 0.004, 0.135 * k, 0.20 * k, 0.29 * k, 0.60 * k, 1.6 * k]
    pz = np.r_[top + 0.030 - r * (1 - np.cos(a)), top - 0.20 * k, sh + 0.125 * k, sh + 0.090 * k, sh + 0.045 * k, sh - 0.42 * k, sh - 1.35 * k]
    L = np.r_[0, np.cumsum(np.hypot(np.diff(px), np.diff(pz)))]
    s = np.abs(x)
    X, Z = np.sign(x) * (np.interp(s, L, px) + np.maximum(s - L[-1], 0) * 0.6), np.interp(s, L, pz) - np.maximum(s - L[-1], 0) * 0.8
    ahead = np.interp(s, np.array([0, 0.10, 0.24, 0.40, 0.60]) * k, [brow + 0.060 * k, brow + 0.040 * k, brow - 0.010 * k, bust + 0.030 * k, bust + 0.030 * k])
    p = C + side * X[..., None] + f * (ahead - y)[..., None]
    p[..., 2] = np.maximum(Z, 0.05)
    pin = np.where(((s < 0.115 * k) & (y < 0.13 * k)) | ((np.abs(s - 0.385 * k) < 0.018) & (y < 0.05 * k)), 1.0, 0.0)
    sheets = [dict(p=p.reshape(-1, 3), f=D.grid(nu, nv), pin=pin.ravel(), mass=0.30, bend=0.8, stiff=22)]
    flat = [np.stack([x, y], -1).reshape(-1, 2)]
    # two panels that hang from the belt, before and behind
    a, b = PANEL
    wide, long = (q * k for q in K["panel"])
    skin = d["skin"][0]
    for e in (-1, 1):
        i, j = np.meshgrid(np.linspace(-1, 1, a), np.linspace(0, 1, b))
        w = d["waist"]
        near = skin[np.abs(skin[:, 2] - w) < 0.02]
        out = near[np.abs(near[:, 0] - near[:, 0].mean()) < 0.05, 1]
        edge = (out.min() if e < 0 else out.max()) + e * 0.024
        xx = i * wide * (1 + 0.12 * j)
        sheets.append(dict(p=np.stack([near[:, 0].mean() + xx, edge - e * 0.35 * xx ** 2 / wide + e * 0.05 * np.sin(np.pi * np.minimum(j * 1.3, 1) / 2), w - j * long], -1).reshape(-1, 3), f=D.grid(a, b), pin=np.where(j < 0.02, 1.0, 0.0).ravel(), mass=0.25, bend=0.5, stiff=18))
        flat.append(np.stack([xx, j * long], -1).reshape(-1, 2))
    return sheets, flat


def cloak(n, d):
    K = CLOAK[n]
    sheets, flat = cut(n, d)
    k = d["k_now"]
    sk, q0 = d["cage"]
    got = D.fall(sheets, (sk + V.normals(sk, q0) * 0.015, q0), frames=K["frames"], wind=(K["way"], K["wind"]), quality=6, gap=0.008, hold={1: 0.0, 22: 0.0, 34: 1.0})
    d["clasps"] = [got[0][np.argmin(np.hypot(flat[0][:, 0] - e * 0.385 * k, flat[0][:, 1]))] for e in (-1, 1)]
    return [(g, q, z) for g, q, z in zip(got, flat, (SHEET, PANEL, PANEL))]


def fine(p, flat, shape, times=4):
    """The sheet as it is drawn: smooth, with the distance of each point to its border."""
    nu, nv = shape

    def up(x, soft):
        g = x.reshape(nv, nu, -1)
        return np.stack([ndi.zoom(ndi.gaussian_filter(g[..., i], 0.7 if soft else 0.0, mode="nearest"), (((nv - 1) * times + 1) / nv, ((nu - 1) * times + 1) / nu), order=3 if soft else 1, mode="nearest") for i in range(g.shape[-1])], -1)
    q, uv = up(p, True), up(flat, False)
    m, n = q.shape[:2]
    e = np.minimum.reduce([np.minimum(np.arange(n), n - 1 - np.arange(n))[None] * np.linalg.norm(uv[:, 1] - uv[:, 0], axis=-1)[:, None].clip(0.002), np.minimum(np.arange(m), m - 1 - np.arange(m))[:, None] * np.linalg.norm(uv[1] - uv[0], axis=-1)[None].clip(0.002)])
    return q.reshape(-1, 3), D.grid(n, m), uv.reshape(-1, 2), e.ravel()


def dressed(n):
    s_key = dict(who=WHO[n], pose=POSE[n], cloak=CLOAK[n], v=7)
    f = T.CACHE / f"{n}_{hashlib.sha1(json.dumps(s_key, sort_keys=True).encode()).hexdigest()[:10]}.pickle"
    if f.exists():
        return pickle.loads(f.read_bytes())
    s = T.Suit(WHO[n])
    b, pose = s.b, POSE[n]
    spins = {}
    for e, m in pose["fist"].items():
        spins.update(H.fist(b.bones, e, m))
    mv = H.turns(b.bones, pose["aims"], pose.get("twists"), None, spins)
    low = min(H.bend(p.p, p.W, b.names, mv)[:, 2].min() for p in s.pieces if "Sole" in p.name)
    go = lambda p, W: H.bend(p, W, b.names, mv) - (0, 0, low)
    Rh, th = mv["head"]
    stiff = lambda p: p @ Rh.T + th - (0, 0, low)
    d = dict(pieces=[], joints={q: (mv[q][0] @ b.bones[q][1] + mv[q][1] - (0, 0, low), mv[q][0] @ b.bones[q][2] + mv[q][1] - (0, 0, low), mv[q][0]) for q in b.names}, k=s.k, chin=s.human.chin, eye=s.human.eye)
    bare = n == "elder"
    for p in s.pieces:
        if not (bare and p.name.startswith("Mask")):
            d["pieces"].append((p.name, p.mat, go(p.p, p.W).astype(np.float32), p.f, p.p.astype(np.float32), {q: v.astype(np.float32) for q, v in p.marks.items()}))
    d["skin"] = (go(s.p, b.W), b.q)
    N = len(s.human.points)
    d["cage"] = (d["skin"][0][:N], s.human.quads)
    d["waist"] = float((mv["spine1"][0] @ np.array([0, 0, s.waist]) + mv["spine1"][1])[2] - low - 0.02)
    face = b.q[(b.p[b.q][..., 2] > s.neck[2] + 0.01).all(1)]
    used, back = np.unique(face, return_inverse=True)
    d["face"] = (go(b.p[used], b.W[used]), back.reshape(-1, 4), b.p[used])
    d["eyes"] = [(stiff(p), q, a) for p, q, a in eyes(s.human, s.k)]
    h = hairs(s, n)
    d["hairs"] = stiff(h.reshape(-1, 3)).reshape(h.shape).astype(np.float32)
    grip = lambda e: np.mean([d["joints"][f"finger{i}{q}.{e}"][z] for i in (2, 3, 4) for q in (1, 2, 3) for z in (0, 1)], 0)
    c = T.CACHE / f"{n}_cloth_{hashlib.sha1(json.dumps(dict(who=WHO[n], pose=POSE[n], cloak=CLOAK[n], v=2), sort_keys=True).encode()).hexdigest()[:10]}.pickle"
    if not c.exists():
        got = cloak(n, d)
        c.write_bytes(pickle.dumps((got, d["clasps"]), 5))
    d["cloth"], d["clasps"] = pickle.loads(c.read_bytes())
    gear = []
    if n == "sentinel":
        g = grip("R")
        gear.append(E.hook_staff(2.30).move((g[0], g[1], 0), x=(0.75, -0.6, 0), z=(0, 0, 1)))
    if n == "elder":
        g = grip("R")
        gear.append(E.staff().move((g[0], g[1], 0), z=(0, 0, 1), x=(1, 0, 0)))
    if n == "bearer":
        g = grip("L")
        gear.append(E.jar().move((g[0], g[1], g[2] - 0.225), z=(0, 0, 1), x=(0, 1, 0)))
    gear += [E.brooch().move(c + (0, -0.006, 0), z=(0, -1, 0.35), y=(0, 0, 1)) for c in d["clasps"]]
    for g in gear:
        for m, t, q in g.faces:
            d["pieces"].append(("Gear", m, g.v.astype(np.float32), np.concatenate([t] + ([V.triangles(q)] if len(q) else [])), g.v.astype(np.float32), dict(edge=g.marks["edge"].astype(np.float32), tone=g.marks["tone"].astype(np.float32))))
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_bytes(pickle.dumps(d, 5))
    return d
