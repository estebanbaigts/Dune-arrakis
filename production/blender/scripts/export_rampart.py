"""What the browser needs of the rampart, before it is packed. With --place gorges, the same for the Twin Walls (simulate_gorges.py): their files bear that name instead of `rampart`.

    python export_rampart.py rock <dir>      the stone, cut into blocks: rock.bin, rock.json; the blocks that have fallen: fallen.json
    node pack_rampart.mjs lighten <dir>      fewer triangles, for computers and for phones
    python export_rampart.py light <dir>     how much sky and how much sand each point that is left sees
    python export_rampart.py ground <out>    the sand of the place, in the very format of the desert of the game: ground.json and its four sheets, sky_view.png
    python export_rampart.py walk <dir> <out>    where the rock stands: rampart_walk.bin, rampart_walk.json
    python export_rampart.py skins <out>     the pictures of the stone: cliff.webp, rampart_strata.png, rampart_beds.png
    python export_rampart.py falls <out> --place gorges     the sand that pours from the lip: gorges_falls.json
    node pack_rampart.mjs pack <dir> <out> [gorges]

In the game the place is turned by half a turn: its north is the south of the game, so that the sun, which never leaves the north-east there, lights the
face one comes to. x of the game = -x, y (up) = z + LEVEL, z (south) = y.
"""
from __future__ import annotations

import argparse
import json
import multiprocessing as mp
import sys
import time
import zlib
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402
from scipy import ndimage as ndi  # noqa: E402

from export_sietch import normals  # noqa: E402
from rock import fallen  # noqa: E402

CACHES, SKIN = HERE.parent / "cache", HERE.parent / "textures" / "rock"
LEVEL, HALF, LEAN = 34.0, 4096.0, 0.035
# metres across a block; heights where it is cut (each cut keeps all its points: few of them); how far its surface may stray, metres, from below
# cuts: metres to the nearest limit between two parts, along x, along y. around: the sand (y) where the rock hides some of the sky. walk: x from, y from, x to, y to, metres a cell; bent: the beds lean too much for one byte
PLACES = dict(
    rampart=dict(blocks={"pass": (240, (90.0,), 0.75, 1.4), "front": (700, (), 1.6), "wings": (2100, (), 8.0)}, cuts=lambda x, y: (np.minimum(np.abs(np.abs(x) - 961), np.abs(np.abs(x) - 3074)), np.abs(y - 722)),
                 around=(-1900, 4000), out={"pass": 0.35, "front": 0.8, "wings": 2.0}, buried={"wings": 9.0}, bent=False, deep=40.0,
                 walk=(((-3072, -1296, 3072, 3792), 4.0), ((-9216, -1536, 9216, 4608), 16.0)), solid=(((-1200, -960, 1200, 3840), 16.0, 912), ((-9216, -1536, 9216, 4608), 48.0, 912))),
    gorges=dict(blocks={"crack": (300, (120.0, 420.0), 0.7, 1.5, 3.0), "flanks": (900, (), 5.0)}, cuts=lambda x, y: (np.abs(x - 300 * np.round(x / 300)), np.abs(y - 300 * np.round(y / 300))),
                around=(-4000, 4000), out={"crack": 0.8, "flanks": 2.0}, buried={"flanks": 7.0}, bent=True, deep=11.0,
                walk=(((-1296, -2736, 1296, 2736), 4.0), ((-3072, -3840, 3072, 3840), 16.0)), solid=(((-1296, -2736, 1296, 2736), 16.0, 1024), ((-3072, -3840, 3072, 3840), 48.0, 1152))),
)


def sand(x, y):
    """Height of the sand above the foot of the wall, in the axes of the rampart; beyond the near sheet, that of the country."""
    global G, W
    if "G" not in globals():
        G, W = np.load(CACHE / "sand.npy"), np.load(CACHE / "sand_far.npy")
    out = ndi.map_coordinates(W, [(y + 16384) / 16 - 0.5, (x + 16384) / 16 - 0.5], order=1, mode="nearest")
    k = (np.abs(x) < HALF - 2) & (np.abs(y) < HALF - 2)
    out[k] = ndi.map_coordinates(G, [(y[k] + HALF) / 2 - 0.5, (x[k] + HALF) / 2 - 0.5], order=1, mode="nearest")
    return out - LEVEL


def within(at, into, most):
    """How far one can go into the rock from these points and stay well inside it: thin blades are soon crossed. Every part of the place is there."""
    global SOLID
    if "SOLID" not in globals():
        from embreex import rtcore_scene
        from embreex.mesh_construction import TriangleMesh
        SOLID = rtcore_scene.EmbreeScene()
        for part in PLACE["blocks"]:
            d = np.load(CACHE / f"{part}.npz")
            TriangleMesh(SOLID, d["co"], np.concatenate([d["quads"][:, [0, 1, 2]], d["quads"][:, [0, 2, 3]]]).astype(np.int32))
    far = np.full(len(at), most, np.float32)
    for off in (0.6, 5.0):                                                     # past the lips of the joint
        t = SOLID.run((at - into * off).astype(np.float32), (-into).astype(np.float32), query="DISTANCE")
        far = np.minimum(far, np.where(t < 1e5, (t + off) * 0.45, most))
    return far


def hems(co, q, bed, n, still, lone):
    """The three parts were carved one by one, and their surfaces do not quite meet: from the edge of each, along the cut, a strip goes down into the rock, so that nobody sees through."""
    a, b = lone // len(co), lone % len(co)
    mid = (co[a] + co[b]) / 2
    x, y = PLACE["cuts"](mid[:, 0], mid[:, 1])
    x, y = (x < 12) & (x <= y if PLACE["bent"] else True), (y < 12)
    y &= ~x
    ok = (x | y) & (mid[:, 2] > sand(mid[:, 0], mid[:, 1]))
    a, b, x = a[ok], b[ok], x[ok]
    k = len(a)
    if not k:
        return co, q, bed, n, still
    i = np.concatenate([a, b])
    cut = np.where(np.tile(x, 2)[:, None], [[1.0, 0, 0]], [[0, 1.0, 0]])
    into = n[i] - cut * (n[i] * cut).sum(1, keepdims=True)
    size = np.linalg.norm(into, axis=1, keepdims=True)
    into = np.where(size > 0.1, into / np.maximum(size, 1e-6), [[0, 0, 1.0]])
    deep = PLACE["deep"]
    low = co[i] - into * (deep if deep > 20 else within(co[i], into, deep)[:, None])
    c = low.astype(co.dtype) - co[i]
    at = len(co) + np.arange(4 * k).reshape(4, k)
    return (np.concatenate([co, co[i], low.astype(co.dtype)]), np.concatenate([q, np.stack([at[0], at[1], at[3], at[2]], 1).astype(q.dtype)]), np.concatenate([bed, bed[i], bed[i] + c[:, 2] + LEAN * c[:, 0]]),
            np.concatenate([n, np.tile(cut, (2, 1)).astype(n.dtype)]), np.concatenate([still, np.ones(4 * k, np.uint8)]))


def packed(q):
    """Whole numbers -> bytes, as export_light.py writes the ground: next to nothing is left of what is smooth."""
    q = q.astype(np.int64)
    d = q.copy()
    d[1:, 1:] = q[1:, 1:] - q[1:, :-1] - q[:-1, 1:] + q[:-1, :-1]
    d[0, 1:], d[1:, 0] = np.diff(q[0]), np.diff(q[:, 0])
    d = ((d + 32768) & 0xFFFF) - 32768
    d = ((d << 1) ^ (d >> 63)) & 0xFFFF
    return zlib.compress((d & 0xFF).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes(), 7)


def ground(a):
    from export_light import CREDITS, sky_view
    near, around = np.load(CACHE / "sand.npy")[::-1, ::-1], np.load(CACHE / "sand_far.npy")[::-1, ::-1]
    sheets = {}
    for name, h, k, extent, step in (("fine", near, 1, 8192.0, 0.0), ("light", near, 2, 8192.0, 0.0), ("far", around, 1, 32768.0, 0.03), ("far_light", around, 2, 32768.0, 0.05)):
        n = h.shape[0] // k
        v = h.reshape(n, k, n, k).mean((1, 3))
        lo, step = float(v.min()), max(step, float(v.max() - v.min()) / 65535)
        z = packed(np.round((v - lo) / step))
        (a.dir / f"ground_{name}.bin").write_bytes(z)
        sheets[name] = dict(file=f"ground_{name}.bin", resolution=n, extent_m=extent, min_m=lo, step_m=step)
        print(f"ground {name}: {n} points a side, {len(z) / 1e6:.2f} MB", flush=True)
    (a.dir / "ground.json").write_text(json.dumps(dict(
        planet_radius_m=6.0e6, sheets=sheets, credits=CREDITS,
        encoding="zlib; uint16, distance to the plane through the three neighbours before it, zigzag, low bytes then high bytes; row 0 = south, column 0 = west")))
    v = sky_view(near.reshape(1024, 4, 1024, 4).mean((1, 3)), 8.0)
    if (CACHE / "sky_rock.npy").exists():                                      # what the walls hide, from `light`
        v = np.minimum(v, np.load(CACHE / "sky_rock.npy")[::-1, ::-1])
    Image.fromarray(np.clip(np.round(v[::-1] * 255), 0, 255).astype(np.uint8), "L").save(a.dir / "sky_view.png", optimize=True)


def rock(a):
    out, blocks, at = open(a.dir / "rock.bin", "wb"), [], 0

    def write(x):
        nonlocal at
        b = np.ascontiguousarray(x).tobytes()
        out.write(b)
        at += len(b)
        return at - len(b)
    for part, (wide, bands, *stray) in PLACE["blocks"].items():
        d = np.load(CACHE / f"{part}.npz")
        co, q, bed = d["co"], d["quads"], d["bed"]
        n = normals(co, q)
        # what must not move when it is lightened: where two parts meet, and further down where two blocks do; the line where the sand hides the rock may
        e = np.sort(np.concatenate([q[:, [0, 1]], q[:, [1, 2]], q[:, [2, 3]], q[:, [3, 0]]]), 1)
        e, m = np.unique(e[:, 0].astype(np.int64) * len(co) + e[:, 1], return_counts=True)
        still = np.zeros(len(co), np.uint8)
        still[np.concatenate([e[m == 1] // len(co), e[m == 1] % len(co)])] = 1
        co, q, bed, n, still = hems(co, q, bed, n, still, e[m == 1])
        mid = co[q].mean(1)
        ok = mid[:, 2] > sand(mid[:, 0], mid[:, 1]) - PLACE["buried"].get(part, 4.0)            # what the sand hides
        q, mid = q[ok], mid[ok]
        g = np.floor(mid[:, :2] / wide).astype(int)
        key = (g[:, 0] + 100) * 10000 + (g[:, 1] + 100) * 10 + np.digitize(mid[:, 2], bands).astype(int)
        order = np.argsort(key, kind="stable")
        q, key = q[order], key[order]
        who, m = np.unique(np.unique(q.ravel().astype(np.int64) * 2000 + np.repeat(np.unique(key, return_inverse=True)[1], 4)) // 2000, return_counts=True)
        still[who[m > 1]] = 1
        for k, i, m in zip(*np.unique(key, return_index=True, return_counts=True)):
            used, f = np.unique(q[i:i + m], return_inverse=True)
            f = f.reshape(-1, 4)
            tri = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]).astype(np.uint32)
            c = co[used]
            blocks.append(dict(part=part, band=int(k % 10), stray=stray[int(k % 10)], points=len(used), triangles=len(tri), low=c.min(0).round(2).tolist(), high=c.max(0).round(2).tolist(),
                               position=write(c.astype(np.float32)), normal=write(n[used]), bed=write(bed[used].astype(np.float32)), index=write(tri), still=write(still[used])))
            write(np.zeros(-at % 4, np.uint8))
        print(part, len(blocks), "blocks,", at // 1000000, "MB", flush=True)
    d, stones, scale = np.load(CACHE / "fallen.npz"), [], []
    for k in range(6):
        b = fallen(CACHE, k)
        q = b["quads"]
        stones.append(dict(points=len(b["co"]), triangles=2 * len(q), position=write(b["co"].astype(np.float32)), normal=write(normals(b["co"], q)), bed=write(b["bed"].astype(np.float32)),
                           index=write(np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.uint32))))
        scale.append([float(np.abs(b["co"][:, :2]).max()), float(np.ptp(b["co"][:, 2]))])
    (a.dir / "rock.json").write_text(json.dumps(dict(blocks=blocks, stones=stones, scale=scale, bent=PLACE["bent"])))
    (a.dir / "fallen.json").write_text(json.dumps({k: np.round(d[k].astype(float), 3).tolist() for k in d}))


RAYS, PIECE = 96, 20000


def _seen(i):
    """Share of the light around a point that comes from the sky, and from the sand."""
    r = np.random.default_rng(i)
    p, n = P[i:i + PIECE], N[i:i + PIECE]
    m = len(p)
    u, v = (np.arange(RAYS) + r.random((m, RAYS))) / RAYS, r.random((m, RAYS))
    s, t = np.sqrt(u), 2 * np.pi * v
    x = np.where(np.abs(n[:, :1]) > 0.9, [[0.0, 1.0, 0.0]], [[1.0, 0.0, 0.0]])
    e = np.cross(n, x)
    e /= np.linalg.norm(e, axis=1, keepdims=True)
    f = np.cross(n, e)
    d = (s * np.cos(t))[..., None] * e[:, None] + (s * np.sin(t))[..., None] * f[:, None] + np.sqrt(1 - u)[..., None] * n[:, None]
    d = d.reshape(-1, 3).astype(np.float32)
    o = np.repeat(p + n * OUT[i:i + PIECE, None], RAYS, 0).astype(np.float32)
    hit = scene.run(o, d)
    sky = (hit < 0) & (d[:, 2] > 0)
    floor = (hit >= ROCK) | ((hit < 0) & ~sky)
    return i, np.stack([sky.reshape(m, RAYS).mean(1), floor.reshape(m, RAYS).mean(1)], 1)


def light(a):
    global P, N, OUT, ROCK, scene
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    t0 = time.time()
    told, lighter = json.loads((a.dir / "rock.json").read_text()), json.loads((a.dir / "light.json").read_text())
    raw, small = np.memmap(a.dir / "rock.bin", np.uint8, "r"), np.memmap(a.dir / "light.bin", np.uint8, "r")
    get = lambda m, at, kind, n: np.frombuffer(m[at:at + n * np.dtype(kind).itemsize].tobytes(), kind)
    V, Q, M, line, count, stops = [], [], [], [], 0, []
    for b, q in zip(told["blocks"], lighter["parts"]):
        co, no = get(raw, b["position"], np.float32, 3 * b["points"]).reshape(-1, 3), get(raw, b["normal"], np.float32, 3 * b["points"]).reshape(-1, 3)
        used = np.unique(np.concatenate([get(small, l["at"], np.uint32, l["n"]) for size in q.values() for l in size]))
        to = np.full(b["points"], -1, np.int64)
        to[used] = np.arange(len(used)) + count
        Q.append(to[get(small, q["computer"][0]["at"], np.uint32, q["computer"][0]["n"])].reshape(-1, 3))
        V.append(co[used]), M.append(no[used]), line.append(used)
        stops.append(np.full(len(used), PLACE["out"][b["part"]], np.float32))
        count += len(used)
    d = np.load(CACHE / "fallen.npz")
    P, N, OUT = np.concatenate(V), np.concatenate(M), np.concatenate(stops)
    own = len(P)
    # the sand under it, with a point every 16 metres; the points where the light on the sand and on the fallen blocks is asked for
    x = np.arange(-HALF, HALF + 1, 16.0)
    X, Y = np.meshgrid(x, x)
    S = np.stack([X.ravel(), Y.ravel(), sand(X.ravel(), Y.ravel())], 1).astype(np.float32)
    k = np.arange(len(x) ** 2).reshape(len(x), -1)
    F = np.concatenate([np.stack([k[:-1, :-1], k[:-1, 1:], k[1:, 1:]], -1).reshape(-1, 3), np.stack([k[:-1, :-1], k[1:, 1:], k[1:, :-1]], -1).reshape(-1, 3)])
    T = np.concatenate(Q)
    ROCK = len(T)
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, np.concatenate([P, S]), np.concatenate([T, F + own]).astype(np.int32))
    c = (np.arange(1024) + 0.5) * 8 - HALF
    X, Y = np.meshgrid(c, c)
    spots = np.stack([X.ravel(), Y.ravel(), sand(X.ravel(), Y.ravel()) + 0.4], 1)
    around = np.nonzero((spots[:, 1] > PLACE["around"][0]) & (spots[:, 1] < PLACE["around"][1]))[0]
    more = np.concatenate([spots[around], d["at"] + np.c_[np.zeros((len(d["at"]), 2)), 0.6 * d["size"] + 0.5]]).astype(np.float32)
    P = np.concatenate([P, more])
    N = np.concatenate([N, np.tile(np.float32([[0, 0, 1]]), (len(more), 1))])
    OUT = np.concatenate([OUT, np.full(len(more), 0.5, np.float32)])
    print(own, "points of rock,", ROCK, "triangles", f"{time.time() - t0:.0f} s", flush=True)
    got = np.zeros((len(P), 2), np.float32)
    with mp.get_context("fork").Pool(4) as pool:
        for i, v in pool.imap_unordered(_seen, range(0, len(P), PIECE)):
            got[i:i + PIECE] = v
    over = P[:own, 2] - sand(P[:own, 0].astype(float), P[:own, 1].astype(float))              # metres above the sand: dust lies there
    (a.dir / "lit.bin").write_bytes(np.c_[got[:own], over].astype(np.float32).tobytes() + np.concatenate(line).astype(np.uint32).tobytes())
    (a.dir / "lit.json").write_text(json.dumps(dict(points=own, blocks=[len(q) for q in line], fallen=got[own + len(around):].round(3).tolist())))
    v = np.ones(1024 ** 2, np.float32)
    v[around] = got[own:own + len(around), 0]
    # under the rock: what the nearest sand sees, or its foot goes black
    face = np.concatenate([np.concatenate(V), S])
    turned = np.cross(face[(q := np.concatenate([T, F + own]))[:, 1]] - face[q[:, 0]], face[q[:, 2]] - face[q[:, 0]])[:, 2]
    over = scene.run(spots[around].astype(np.float32), np.tile(np.float32([[0, 0, 1]]), (len(around), 1)))
    under = np.zeros(1024 ** 2, bool)
    under[around] = (over >= 0) & (turned[np.maximum(over, 0)] > 0)
    print("under the rock:", f"{under[around].mean():.1%} of the sand around")
    v = v.reshape(1024, 1024)[tuple(ndi.distance_transform_edt(under.reshape(1024, 1024), return_distances=False, return_indices=True))]
    v = ndi.gaussian_filter(v, 0.7)
    np.save(CACHE / "sky_rock.npy", v)
    print("light:", f"{time.time() - t0:.0f} s, sky on the rock", got[:own, 0].mean().round(2), "on the sand near it", got[own:own + len(around), 0].min())


def _down(i):
    """Straight down from above, then straight up from the sand: the highest rock, and whether one stands inside."""
    p = P[i:i + PIECE]
    top = np.full(len(p), -1e4, np.float32)
    o = np.c_[p[:, :2], np.full(len(p), 1500.0)].astype(np.float32)
    t = scene.run(o, np.tile(np.float32([[0, 0, -1]]), (len(p), 1)), query="DISTANCE")
    top[t < 1e5] = (1500 - t)[t < 1e5]
    r = scene.run(p.astype(np.float32), np.tile(np.float32([[0, 0, 1]]), (len(p), 1)))
    return i, np.stack([top, np.where((r >= 0) & (UP[np.maximum(r, 0)] > 0), 1.0, 0.0)], 1)


def walk(a):
    """Two sheets (how far the rock is from whoever stands on the sand; its highest point) and a volume (how far it is from anything that flies)."""
    global P, UP, scene
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    from scipy.spatial import cKDTree
    t0 = time.time()
    V, Q, at = [], [], 0
    for part in PLACE["blocks"]:
        d = np.load(CACHE / f"{part}.npz")
        V.append(d["co"]), Q.append(d["quads"] + at)
        at += len(d["co"])
    V, Q = np.concatenate(V), np.concatenate(Q)
    T = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]).astype(np.int32)
    UP = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])[:, 2]
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, V, T)
    low = V[:, 2] - sand(V[:, 0], V[:, 1])
    out, sheets, at = [], {}, 0

    def put(name, v, kind, **told):
        nonlocal at
        z = packed(v) if kind == "uint16" else zlib.compress(v.tobytes(), 9)
        out.append(z)
        sheets[name] = dict(at=at, bytes=len(z), kind=kind, **told)
        at += len(z)
        print(f"{name}: {v.shape}, {len(z) / 1e6:.2f} MB, {time.time() - t0:.0f} s", flush=True)
    for name, ((x0, y0, x1, y1), h) in zip(("near", "far"), PLACE["walk"]):
        X, Y = np.meshgrid(np.arange(x0, x1 + 1, h), np.arange(y0, y1 + 1, h))
        X, Y = X[::-1, ::-1], Y[::-1, ::-1]                                    # as the game reads it: from its west, from its south
        X, Y = X[::-1], Y[::-1]                                                # rows go south
        z = sand(X.ravel(), Y.ravel())
        P = np.stack([X.ravel(), Y.ravel(), z + 1.2], 1)
        got = np.zeros((len(P), 2), np.float32)
        with mp.get_context("fork").Pool(4) as pool:
            for i, v in pool.imap_unordered(_down, range(0, len(P), PIECE)):
                got[i:i + PIECE] = v
        foot = V[(low > 0.2) & (low < 2.6 if h < 8 else low < 14)]
        far = cKDTree(foot[:, :2]).query(P[:, :2], distance_upper_bound=60, workers=4)[0]
        d = np.where(got[:, 1] > 0, -1, 1) * np.minimum(far, 60)
        told = dict(rows=X.shape[0], columns=X.shape[1], from_=[-float(x1), float(y0)], step=h)
        put(f"wall_{name}", np.clip(np.round(d.reshape(X.shape) * 2) + 128, 0, 255).astype(np.uint8), "uint8", metres=0.5, zero=128, **told)
        top = np.where(got[:, 0] < z, z, got[:, 0]).reshape(X.shape)
        put(f"top_{name}", np.round((top + 40) * 16), "uint16", metres=1 / 16, zero=640, **told)
    tree = cKDTree(V[::3])
    for name, ((x0, y0, x1, y1), h, high) in zip(("near", "far"), PLACE["solid"]):
        x, y, z = np.arange(x0, x1 + 1, h)[::-1], np.arange(y0, y1 + 1, h), np.arange(-16, high + 1, h)
        Z, Y, X = np.meshgrid(z, y, x, indexing="ij")
        P = np.stack([X.ravel(), Y.ravel(), Z.ravel()], 1)
        got = np.zeros((len(P), 2), np.float32)
        with mp.get_context("fork").Pool(4) as pool:
            for i, v in pool.imap_unordered(_down, range(0, len(P), PIECE)):
                got[i:i + PIECE] = v
        most = 100.0 if h < 20 else 250.0
        d = np.where(got[:, 1] > 0, -1, 1) * np.minimum(tree.query(P, distance_upper_bound=most, workers=4)[0], most)
        m = most / 125
        put(f"solid_{name}", np.clip(np.round(d.reshape(X.shape) / m) + 128, 0, 255).astype(np.uint8), "uint8", metres=m, zero=128, layers=len(z), rows=len(y), columns=len(x),
            from_=[-float(x1), float(y0)], low=-16.0, step=h)
    (a.out / f"{NAME}_walk.bin").write_bytes(b"".join(out))
    (a.out / f"{NAME}_walk.json").write_text(json.dumps(dict(level=LEVEL, sheets=sheets, encoding="zlib; uint16 as in ground.json; row 0 = north of the game, column 0 = west; layers from below")))


def skins(a):
    """The face of the cliff for the web: slopes (128 is flat, 3 at both ends) and height."""
    told = json.loads((SKIN / "cliff_height.json").read_text())
    v = np.asarray(Image.open(SKIN / "cliff_height.png")).astype(np.float64) / 65535
    n = len(v)
    gy, gx = (ndi.gaussian_filter(v, 0.6, order=o, mode="wrap") * told["range_m"] / (told["tile_m"] / n) for o in ((1, 0), (0, 1)))
    print("steepest", np.percentile(np.abs(gx), 99.9), np.percentile(np.abs(gy), 99.9))
    rgb = np.stack([0.5 + gx / 6, 0.5 - gy / 6, v], -1)
    Image.fromarray((np.clip(rgb, 0, 1) * 255 + 0.5).astype(np.uint8)).save(a.dir / "cliff.webp", quality=88, method=6)
    for f in (f"{NAME}_strata.png", f"{NAME}_beds.png"):
        (a.dir / f).write_bytes((SKIN / f).read_bytes())
    print("cliff.webp", (a.dir / "cliff.webp").stat().st_size)


def falls(a):
    """The sand that pours over the lip of the Twin Walls, for the page: its sheets (gorges.curtains, coarser), in the axes of the game, and where each lands."""
    import gorges
    d, at, P, Q, T, foot = np.load(CACHE / "falls.npz"), 0, [], [], [], []
    turned = lambda p: np.stack([-p[:, 0], p[:, 2] + LEVEL, p[:, 1]], 1)
    for i, name in enumerate(sorted(d.files)):
        co, q, told = gorges.curtains(d[name], i, 4, 5)
        P.append(turned(co)), Q.append(q + at), T.append(told)
        at += len(co)
        u, v, z = d[name][-1]
        foot.append(turned(np.array([[*gorges.ground(u, v), z]]))[0].round(1).tolist())
    P, Q, T = np.concatenate(P), np.concatenate(Q), np.concatenate(T)
    f = a.dir / f"{NAME}_falls.json"
    f.write_text(json.dumps(dict(points=[round(float(v), 1) for v in P.ravel()], told=[round(float(v), 2) for v in T.ravel()], index=np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]]).ravel().tolist(), foot=foot), separators=(",", ":")))
    print("falls:", len(P), "points,", 2 * len(Q), "triangles,", f.stat().st_size // 1000, "kB")


def main():
    global CACHE, NAME, PLACE
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=("ground", "rock", "light", "walk", "skins", "falls"))
    ap.add_argument("--place", choices=list(PLACES), default="rampart")
    ap.add_argument("dir", type=Path)
    ap.add_argument("out", type=Path, nargs="?")
    a = ap.parse_args()
    CACHE, NAME, PLACE = CACHES / a.place, a.place, PLACES[a.place]
    for d in (a.dir, a.out):
        if d:
            d.mkdir(parents=True, exist_ok=True)
    globals()[a.what](a)


if __name__ == "__main__":
    main()
