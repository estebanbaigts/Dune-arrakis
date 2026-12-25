"""How shut in every point of the sietch's rock is: rays sent from it in all directions, and how far they go.

    python simulate_sietch_shade.py [--only hall court mouth]

Adds two values a point to cache/sietch/<part>.npz: `crease` (within 1.6 m: the corner of a step, the back of a groove) and `nook` (within 16 m: a gallery, the
foot of a pillar). 0: open, 1: shut in. The shader of the stone reads them, and the light version for the site will too: there, nothing else can tell."""
from __future__ import annotations

import argparse
import multiprocessing as mp
import sys
import time
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
CACHE = Path(__file__).resolve().parents[1] / "cache" / "sietch"
NEAR, FAR, RAYS, PIECE = 1.6, 16.0, 40, 40000
scene = P = N = None


def normals(co, quads):
    a, b, c, d = (co[quads[:, i]] for i in range(4))
    n = np.cross(c - a, d - b)
    out = np.zeros_like(co)
    for i in range(4):
        for k in range(3):
            out[:, k] += np.bincount(quads[:, i], n[:, k], len(co)).astype(np.float32)
    return out / np.linalg.norm(out, axis=1, keepdims=True).clip(1e-9)


def piece(i):
    p, n = P[i:i + PIECE], N[i:i + PIECE]
    r = np.random.default_rng(i)
    side = np.where(np.abs(n[:, 2:]) < 0.9, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]]))
    u = np.cross(side, n)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    v = np.cross(n, u)
    near, far, turn, up = np.zeros(len(p)), np.zeros(len(p)), r.random(len(p)), r.random(len(p))
    o = (p + 0.07 * n).astype(np.float32)
    for k in range(RAYS):                                       # as the light falls: more rays straight ahead than along the wall
        a = 2 * np.pi * ((k * 0.61803399 + turn) % 1.0)
        s = (k + up) / RAYS
        flat, high = np.sqrt(s), np.sqrt(1 - s)
        d = (u * (flat * np.cos(a))[:, None] + v * (flat * np.sin(a))[:, None] + n * high[:, None]).astype(np.float32)
        t = scene.run(o, d, query="DISTANCE")
        t = np.where(t > 1e6, 1e6, t)
        near += np.maximum(1 - t / NEAR, 0) ** 0.7
        far += np.maximum(1 - t / FAR, 0)
    return i, near / RAYS, far / RAYS


def calm(v, quads, times):
    """The noise of the rays, evened out with the neighbours."""
    for _ in range(times):
        m = v[quads].mean(1)
        s, c = np.zeros(len(v)), np.zeros(len(v))
        for i in range(4):
            s += np.bincount(quads[:, i], m, len(v))
            c += np.bincount(quads[:, i], minlength=len(v))
        v = np.where(c > 0, s / np.maximum(c, 1), v)
    return v


def main():
    global scene, P, N
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", nargs="*", default=["hall", "court", "mouth"])
    a = ap.parse_args()
    t = time.time()
    scene = rtcore_scene.EmbreeScene()
    for f in ("hall", "court", "mouth", "south", "rest"):
        d = np.load(CACHE / f"{f}.npz")
        q = d["quads"]
        TriangleMesh(scene, d["co"].astype(np.float32), np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.int32))
    g = np.array([(-600, -600, -0.15), (600, -600, -0.15), (600, 600, -0.15), (-600, 600, -0.15)], np.float32)      # the sand
    TriangleMesh(scene, g, np.array([(0, 1, 2), (0, 2, 3)], np.int32))
    for name in a.only:
        d = dict(np.load(CACHE / f"{name}.npz"))
        P, N = d["co"].astype(np.float32), normals(d["co"], d["quads"])
        near, far = np.zeros(len(P)), np.zeros(len(P))
        with mp.get_context("fork").Pool(4) as pool:
            for i, x, y in pool.imap_unordered(piece, range(0, len(P), PIECE)):
                near[i:i + PIECE], far[i:i + PIECE] = x, y
        d["crease"], d["nook"] = calm(near, d["quads"], 1).astype(np.float32), calm(far, d["quads"], 3).astype(np.float32)
        np.savez(CACHE / f"_{name}.npz", **d)
        (CACHE / f"_{name}.npz").rename(CACHE / f"{name}.npz")
        print(name, len(P), "crease", np.percentile(d["crease"], (5, 50, 95)).round(2), "nook", np.percentile(d["nook"], (5, 50, 95)).round(2), f"{time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
