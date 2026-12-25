"""What the browser needs of the sietch, before it is packed.

    python export_sietch.py rock  <dir>      the stone, cut into blocks: rock.bin, rock.json
    node pack_sietch.mjs lighten <dir>       fewer triangles, for computers and for phones
    python export_sietch.py ground <dir>     the sand of the desert around it, where it stands on the site
    python export_sietch.py things <dir>     metal, stairs, cloths, lamps, water, fallen blocks: things.bin, things.json
    python export_sietch.py floor <dir>      where one walks: floor.bin
    python export_sietch.py walk <dir>       all that for the browser, with the light on whoever stands there (after floor and light)
    python export_sietch.py light <dir>      the light on every point that is left
    ...                                      see pack_sietch.mjs for the rest
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402

CACHE = HERE.parent / "cache" / "sietch"
# metres across a block; how far its surface may stray, metres: where people walk (under 9 m), above them, high up
BLOCKS = dict(hall=(45, 0.028, 0.055, 0.09), court=(48, 0.035, 0.075, 0.15), mouth=(50, 0.045, 0.10, 0.20), shelf=(60, 0.10, 0.10, 0.12), south=(110, 0.12, 0.26, 0.42), rest=(220, 0.45, 0.60, 0.80))
BANDS = (9.0, 42.0)
BURIED = -2.2                    # metres under the court: the sand hides what is lower


def normals(co, quads):
    n = np.cross(co[quads[:, 2]] - co[quads[:, 0]], co[quads[:, 3]] - co[quads[:, 1]]).astype(np.float64)
    out = np.stack([np.bincount(quads.ravel(), np.repeat(n[:, k], 4), len(co)) for k in range(3)], 1)
    return (out / np.maximum(np.linalg.norm(out, axis=1), 1e-12)[:, None]).astype(np.float32)


def rock(a):
    out, blocks, at = open(a.dir / "rock.bin", "wb"), [], 0

    def write(x):
        nonlocal at
        b = np.ascontiguousarray(x).tobytes()
        out.write(b)
        at += len(b)
        return at - len(b)
    for part, (wide, *stray) in BLOCKS.items():
        d = np.load(CACHE / f"{part}.npz")
        co, q = d["co"], d["quads"]
        n = normals(co, q)
        mid = co[q].mean(1)
        # the hall has a floor of its own; everywhere else the sand lies
        ok = mid[:, 2] > (BURIED if part != "hall" else -1.2)
        if part == "court":                       # the foot of the mesa's slopes lies under dunes, the way in does not
            ok |= mid[:, 2] > BURIED
        q, mid = q[ok], mid[ok]
        g = np.floor(mid[:, :2] / wide).astype(int)
        key = (g[:, 0] + 50) * 1000 + (g[:, 1] + 50) * 10 + np.digitize(mid[:, 2], BANDS)
        for k in np.unique(key):
            f = q[key == k]
            used, f = np.unique(f, return_inverse=True)
            f = f.reshape(-1, 4)
            tri = np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]).astype(np.uint32)
            c = co[used]
            tell = lambda name: d[name][used].astype(np.float32) if name in d else np.zeros(len(used), np.float32)
            extra = np.stack([d["bed"][used], tell("hand"), tell("crease"), tell("nook")], 1).astype(np.float32)
            blocks.append(dict(part=part, band=int(k % 10), stray=stray[int(k % 10)], points=len(used), triangles=len(tri), low=c.min(0).round(3).tolist(), high=c.max(0).round(3).tolist(),
                               position=write(c.astype(np.float32)), normal=write(n[used]), extra=write(extra), index=write(tri)))
        print(part, len(blocks), "blocks,", at // 1000000, "MB", flush=True)
    (a.dir / "rock.json").write_text(json.dumps(dict(blocks=blocks)))


# On the site the sun is low in the north-east. The sietch is turned where it stands, so that it lights the mouth as in the pictures of Blender (EVENING of
# build_sietch.py): its -y, where one comes in, looks to the north-west, towards the arena.
SUN_SITE, SUN_HERE, SUN_HIGH = 29.2, 246.0, 8.9         # degrees: from the north, clockwise, on the site and in the axes of the sietch; above the ground
TURN = np.radians(SUN_HERE - SUN_SITE)                  # from its axes to those of the desert, counterclockwise


def out_of(x, y):
    """From the axes of the desert, metres from PLACE, to those of the sietch."""
    c, s = np.cos(TURN), np.sin(TURN)
    return c * x + s * y, -s * x + c * y


def ground(a):
    import sietch_scene as C
    # the same shape of the sand as in Blender, only turned
    grid = np.meshgrid
    H = np.load(HERE.parent / "cache" / "erg_hero_height.npy")

    class Turned:
        def __getattr__(self, k):
            return getattr(np, k)

        @staticmethod
        def meshgrid(x, y):
            return out_of(*grid(x, y))
    C.np, G = Turned(), None
    try:
        G, level = C.shaped(H)
    finally:
        C.np = np
    np.save(a.dir / "ground.npy", G)
    (a.dir / "ground.json").write_text(json.dumps(dict(level=level, turn=float(TURN), place=C.PLACE)))
    print("level", level, "moved", np.percentile(np.abs(G - H), (50, 99, 100)).round(2), G.shape)


def things(a):
    """Everything that is not the rock, one object after the other: points with their normal and marks, triangles by material; what is there many times, once, and its places."""
    import bpy
    import parts
    import sietch_life as V
    import sietch_metal as M
    import sietch_scene as C
    bpy.ops.wm.read_factory_settings(use_empty=True)
    C.height = lambda H, x, y: heights(a, np.atleast_1d(np.asarray(x, float)), np.atleast_1d(np.asarray(y, float)))
    col = bpy.data.collections.new("THINGS")
    bpy.context.scene.collection.children.link(col)
    root = bpy.data.objects.new("SIETCH", None)
    col.objects.link(root)
    V.furnish(col, root, None, bpy.data.materials.new("STONE"), folk=False)
    bpy.context.view_layer.update()
    out, at, meshes, objects = open(a.dir / "things.bin", "wb"), 0, {}, []

    def write(x):
        nonlocal at
        b = np.ascontiguousarray(x).tobytes()
        out.write(b)
        at += len(b)
        return at - len(b)
    for ob in col.objects:
        if ob.type != "MESH":
            continue
        me = ob.data
        if me.name not in meshes:
            n = len(me.vertices)
            co, no, lv = np.empty(3 * n, np.float32), np.empty(3 * len(me.loops), np.float32), np.empty(len(me.loops), np.int32)
            me.vertices.foreach_get("co", co)
            me.corner_normals.foreach_get("vector", no)
            me.loops.foreach_get("vertex_index", lv)
            me.calc_loop_triangles()
            t, m = np.empty(3 * len(me.loop_triangles), np.int32), np.empty(len(me.loop_triangles), np.int32)
            me.loop_triangles.foreach_get("loops", t)
            me.loop_triangles.foreach_get("material_index", m)
            co, no = co.reshape(-1, 3), no.reshape(-1, 3)
            mark = np.zeros((n, len(parts.MARKS)), np.float32)
            for k, name in enumerate(parts.MARKS):
                if name in me.attributes:
                    v = np.empty(n, np.float32)
                    me.attributes[name].data.foreach_get("value", v)
                    mark[:, k] = v
            bed = np.zeros(n, np.float32)
            if "bed" in me.attributes:
                me.attributes["bed"].data.foreach_get("value", bed)
            uv = np.zeros((len(lv), 2), np.float32)
            if me.uv_layers:
                w = np.empty(2 * len(lv), np.float32)
                me.uv_layers[0].data.foreach_get("uv", w)
                uv = w.reshape(-1, 2)
            # one point for each place and normal
            slot = np.repeat(m, 3)
            key = np.c_[lv[t], np.round(no[t] * 60).astype(np.int32), slot]
            _, one, to = np.unique(key, axis=0, return_index=True, return_inverse=True)
            c = t[one]
            meshes[me.name] = dict(points=len(one), triangles=len(m), materials=[x.name if x else "" for x in me.materials], position=write(co[lv[c]]), normal=write(no[c]), uv=write(uv[c]), marks=write(mark[lv[c]]), bed=write(bed[lv[c]]),
                                   slot=write(slot[one].astype(np.uint32)), index=write(to.ravel().astype(np.uint32)))
        w = np.array(ob.matrix_world)
        objects.append(dict(name=ob.name, mesh=me.name, matrix=w.round(5).tolist()))
    parts_, turn = M.door()
    folk = V.crowd()
    (a.dir / "things.json").write_text(json.dumps(dict(marks=list(parts.MARKS), meshes=meshes, objects=objects, doors={k: [list(map(float, p)), float(d)] for k, (p, d) in turn.items()}, crowd=folk, globes=M.globes().round(3).tolist()), default=float))
    from collections import Counter
    c = Counter()
    for m in meshes.values():
        c.update({x: 0 for x in m["materials"]})
    print({k: (v["points"], v["triangles"]) for k, v in meshes.items()})
    print(sorted(c))


def sun():
    e, z = np.radians((SUN_HIGH, SUN_HERE))
    return np.array([np.sin(z) * np.cos(e), np.cos(z) * np.cos(e), np.sin(e)])


WELL_SUN = np.array([-0.10, -0.16, 1.0]) / np.sqrt(0.10 ** 2 + 0.16 ** 2 + 1)      # the one that shines down the wells of the hall
WELL_LIGHT, SUN_LIGHT, SKY_LIGHT = 165.0, 75.0, 7.7                                   # what they bring, in the light of the site
# the court has a sun of its own too, that of its pictures: high, from the south. The game's own is so low that nothing of it would come down there
COURT_SUN, COURT_LIGHT = np.array([np.sin(np.radians(194)) * np.cos(np.radians(70)), np.cos(np.radians(194)) * np.cos(np.radians(70)), np.sin(np.radians(70))]), 118.0
RAYS, PIECE = 192, 6000


def courtly(p):
    """1 in the court, 0 outside."""
    t = np.clip((74 - np.hypot(p[:, 0], p[:, 1] - 5)) / 12, 0, 1)
    return t * t * (3 - 2 * t)


def heights(a, x, y):
    """The sand in the axes of the sietch."""
    from scipy.ndimage import map_coordinates
    import arrakis_layout as L
    G, g = np.load(a.dir / "ground.npy", mmap_mode="r"), json.loads((a.dir / "ground.json").read_text())
    c, s, px = np.cos(TURN), np.sin(TURN), L.HERO_EXTENT / G.shape[0]
    X, Y = c * x - s * y + g["place"][0], s * x + c * y + g["place"][1]
    lo = [int(((v.min()) + L.HERO_EXTENT / 2) / px) - 2 for v in (Y, X)]
    hi = [int(((v.max()) + L.HERO_EXTENT / 2) / px) + 3 for v in (Y, X)]
    q = np.array(G[lo[0]:hi[0], lo[1]:hi[1]])
    return map_coordinates(q, [(Y + L.HERO_EXTENT / 2) / px - 0.5 - lo[0], (X + L.HERO_EXTENT / 2) / px - 0.5 - lo[1]], order=1, mode="nearest") - g["level"]


def kept(a):
    """Every point of the stone that some version still holds, once: places, normals, colour in the bedding; and where each point of rock.bin has gone."""
    R, L_ = json.loads((a.dir / "rock.json").read_text())["blocks"], json.loads((a.dir / "light.json").read_text())
    rock_, light_ = np.memmap(a.dir / "rock.bin", np.uint8, "r"), np.memmap(a.dir / "light.bin", np.uint8, "r")
    take = lambda m, at, n, t: np.frombuffer(m[at:at + n * 4].tobytes(), t)
    P, N, X, I, ids, inside, tri, base = [], [], [], [], [], [], [], 0
    for k, (b, l) in enumerate(zip(R, L_["parts"])):
        lists = [take(light_, q["at"], q["n"], np.uint32) for size in ("computer", "phone") for q in l[size]]
        used = np.unique(np.concatenate(lists))
        p, n, x = (take(rock_, b[key], b["points"] * w, np.float32).reshape(-1, w)[used] for key, w in (("position", 3), ("normal", 3), ("extra", 4)))
        P.append(p), N.append(n), X.append(x), ids.append(used), inside.append(np.full(len(used), b["part"] == "hall"))
        tri.append(np.searchsorted(used, lists[0]).reshape(-1, 3) + base)
        I.append(np.stack([np.full(len(used), k), used], 1))
        base += len(used)
    P, N, X, I, inside, tri = (np.concatenate(v) for v in (P, N, X, I, inside, tri))
    _, one, to = np.unique(np.round(P * 500).astype(np.int64), axis=0, return_index=True, return_inverse=True)
    return P[one], N[one], X[one], inside[one], to.ravel()[tri], I, to.ravel()


def floor(a):
    """What walks there needs, every half metre: height of the floor, distance to the nearest wall at chest height (metres; less than 0: in the rock). floor.bin: two sheets of half floats, rows from the south of the sietch."""
    import sietch as S
    x, y = np.arange(-76, 76.1, 0.5), np.arange(-240, 186.1, 0.5)
    gx, gy = (v.ravel() for v in np.meshgrid(x, y))
    ground_ = heights(a, gx, gy)
    base = np.where(gy > 57, 0.0, ground_)
    print('sand in the passage of the door', np.round([heights(a, np.array([-1.0]), np.array([float(q)]))[0] for q in range(56, 94, 4)], 2))
    top = np.array([S.solid(*q) for q in zip(gx, gy, base + 1.9)])
    z = np.where(top > 0.05, np.where((gy > 57) & (gy < 91), np.maximum(ground_, -0.1), np.fmax(S.floor(gx, gy, base + 1.9, 5.0), np.where(gy > 57, -9.0, ground_))), base)
    side = np.array([S.solid(*q) for q in zip(gx, gy, z + 1.1)])
    np.stack([z, np.clip(side, -4, 8)]).astype(np.float16).tofile(a.dir / "floor.bin")
    print(len(y), len(x), np.percentile(z, (0, 50, 100)).round(2), (side > 0.3).mean().round(3))


def walk(a):
    """Everything that whoever walks there needs, in one file for the browser: sietch_walk.bin, and what lies where in it, sietch_walk.json."""
    g = json.loads((a.dir / "ground.json").read_text())
    f, out, told = np.load(a.dir / "floor.npz"), [], {}

    def add(name, v, **more):
        told[name] = dict(at=sum(map(len, out)), rows=v.shape[0], columns=v.shape[1], **more)
        b = v.tobytes()
        out.append(b + bytes(-len(b) % 4))
    byte = lambda v: (np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)
    lit = lambda v: byte(np.stack([v[..., 0], np.sqrt(np.clip(v[..., 1], 0, 1)), np.sqrt(np.clip(v[..., 2], 0, 240) / 240), v[..., 3]], -1))
    both = np.fromfile(a.dir / "floor.bin", np.float16).reshape(2, 853, 305)
    add("floor", both[0], kind="float16", step=0.5, from_=[-76, -240])
    add("wall", both[1], kind="float16", step=0.5, from_=[-76, -240])
    which = np.full(len(f["spots"]), -1, np.int16)
    which[f["good"]] = np.arange(len(f["good"]))
    add("cell", which.reshape(tuple(f["grid"])), kind="int16", step=FLOOR["step"], from_=[FLOOR["x"][0], FLOOR["y"][0]])
    add("light", lit(f["light"]).reshape(-1, 24), kind="uint8")
    k = 0
    for name, step, far, up in (("court", 2.5, 110, 110), ("around", 9.0, 540, 0)):
        n = int(2 * far / step) + 1
        add(name, lit(f["sand_light"][k:k + n * n]).reshape(n, 4 * n), kind="uint8", step=step, from_=[-far, -far - up])
        k += n * n
    # the sand that the rock has shaped: what is to be added to the heights of the site, every two metres, rows from the south
    new, old = np.load(a.dir / "ground.npy"), np.load(HERE.parent / "cache" / "erg_hero_height.npy")
    d = (new - old)[::1]
    i, j = np.nonzero(np.abs(d) > 0.02)
    lo, hi = np.array([i.min(), j.min()]) - 1, np.array([i.max(), j.max()]) + 2
    px = 8192 / len(new)
    add("sand", d[lo[0]:hi[0], lo[1]:hi[1]].astype(np.float16), kind="float16", step=px, from_=[float((lo[1] + 0.5) * px - 4096), float((lo[0] + 0.5) * px - 4096)])
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "sietch_walk.bin").write_bytes(b"".join(out))
    (a.out / "sietch_walk.json").write_text(json.dumps(dict(place=g["place"], turn=g["turn"], level=g["level"], sheets=told)))
    print({k: (v["rows"], v["columns"], v.get("from_")) for k, v in told.items()}, sum(map(len, out)))


MOVES = ("door_L", "door_R", "door_ram")                       # what turns: it takes light, and hides none
MANY = ("Boulder", "globe", "Dew", "Pool")                       # one light for the whole piece, or none


def stand(a):
    """Everything else, where it stands: points, normals, which move; triangles; [name, first point, how many] by object; the point of the mesh each comes from."""
    A, l = json.loads((a.dir / "things.json").read_text()), json.loads((a.dir / "light.json").read_text())["things"]
    b, q = np.memmap(a.dir / "things.bin", np.uint8, "r"), np.memmap(a.dir / "light.bin", np.uint8, "r")
    take = lambda m, at, n, t: np.frombuffer(m[at:at + n * 4].tobytes(), t)
    P, N, T, own, who, base = [], [], [], [], [], 0
    for o in A["objects"]:
        m, W = A["meshes"][o["mesh"]], np.array(o["matrix"])
        if o["mesh"].startswith(MANY):
            c = W[:3, 3]
            P.append(c[None] + (0, 0, 1.0)), N.append(np.array([[0, 0, 1.0]])), own.append(np.array([-1])), who.append((o["name"], base, 1))
            base += 1
            continue
        lists = [take(q, l[o["mesh"]][s]["at"], l[o["mesh"]][s]["n"], np.uint32) for s in ("computer", "phone")]
        used = np.unique(np.concatenate(lists))
        p, n = (take(b, m[k], 3 * m["points"], np.float32).reshape(-1, 3)[used] for k in ("position", "normal"))
        n = n @ np.linalg.inv(W[:3, :3])
        P.append(p @ W[:3, :3].T + W[:3, 3]), N.append(n / np.linalg.norm(n, axis=1, keepdims=True)), own.append(used), who.append((o["name"], base, len(used)))
        if not o["mesh"].startswith(MOVES + ("Cloth",)):
            T.append(np.searchsorted(used, lists[0]).reshape(-1, 3) + base)
        base += len(used)
    return np.concatenate(P).astype(np.float32), np.concatenate(N).astype(np.float32), np.concatenate(T), np.concatenate(own), who


FLOOR = dict(x=(-76, 76), y=(-206, 186), step=2.0)               # where one walks, metres: the light that falls there on whoever stands
SIX = np.concatenate([np.eye(3), -np.eye(3)])


def walked():
    """Height of the floor on a grid (NaN where nobody can stand), rows along y."""
    import sietch as S
    x, y = (np.arange(FLOOR[k][0], FLOOR[k][1] + 0.1, FLOOR["step"]) for k in "xy")
    gx, gy = (v.ravel() for v in np.meshgrid(x, y))
    air = np.where(gy > 60, 2.2, 2.0)
    free = np.array([S.solid(*q) for q in zip(gx, gy, air)]) > 0.35
    z = np.where(free, S.floor(gx, gy, air, 6.0), np.nan)
    return np.stack([gx, gy, z], 1), (len(y), len(x))


def _gather(i):
    """Light that falls on some points: of the sky; and, on what they see, B, what it sends back."""
    p, n = P[i:i + PIECE], N[i:i + PIECE]
    h = (np.abs(np.round(p * 500).astype(np.int64)) * (73856093, 19349663, 83492791)).sum(1)
    turn, up = (h % 9973) / 9973.0, (h % 7919) / 7919.0
    side = np.where(np.abs(n[:, 2:]) < 0.9, np.array([[0, 0, 1.0]]), np.array([[1.0, 0, 0]]))
    u = np.cross(side, n)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    v, o = np.cross(n, u), (p + 0.05 * n).astype(np.float32)
    got = np.zeros((len(p), 1 + B.shape[1]))
    for k in range(RAYS):
        s, w = (k + up) / RAYS, 2 * np.pi * ((k * 0.61803399 + turn) % 1.0)
        f, c = np.sqrt(s), np.sqrt(1 - s)
        d = (u * (f * np.cos(w))[:, None] + v * (f * np.sin(w))[:, None] + n * c[:, None]).astype(np.float32)
        hit = scene.run(o, d)
        there = hit >= 0
        got[:, 0] += ~there & (d[:, 2] > 0)
        t = hit[there]
        front = (FACE[t] * d[there]).sum(1) < 0
        got[there, 1:] += np.where(front[:, None], B[TRI[t]].mean(1), 0)
    return i, got / RAYS


def _direct(i):
    """What the suns and the lamps send straight to some points."""
    p, n = P[i:i + PIECE], N[i:i + PIECE]
    o = (p + 0.05 * n).astype(np.float32)
    out = np.zeros((len(p), 2))
    within, court = IN[i:i + PIECE], courtly(p)
    for to, much in ((WELL_SUN, 1.0 * within), (sun(), (1 - court) * ~within), (COURT_SUN, np.where(within, (p[:, 1] < 84) * COURT_LIGHT / WELL_LIGHT, court * COURT_LIGHT / SUN_LIGHT))):
        to = to.astype(np.float32)
        c = (n @ to) * much
        q = np.nonzero(c > 0)[0]
        if len(q):
            free = scene.run(o[q], np.repeat(to[None], len(q), 0)) < 0
            out[q, 0] += c[q] * free
    o = (p + 0.4 * n).astype(np.float32)                         # well off the stone: its bumps must not shade it where the light only brushes it
    for x, y, z, w, *_ in LAMPS:
        d = np.array([x, y, z]) - o
        r = np.linalg.norm(d, axis=1)
        c = ((n * d).sum(1) / np.maximum(r, 1e-6) + 0.25) / 1.25      # a lamp is a ball in a dusty air: its light goes a little around what it brushes
        q = np.nonzero((r < 60) & (c > 0))[0]
        if len(q):
            far = scene.run(o[q], (d[q] / r[q][:, None]).astype(np.float32), query="DISTANCE")
            out[q, 1] += np.where((far > r[q] - 0.25) | (far < 0.6), w * LAMP * c[q] / (4 * np.pi * np.maximum(r[q], 0.4) ** 2), 0)
    return i, out


LAMP = 190.0 * 12.5


def light(a):
    global scene, P, N, IN, B, TRI, FACE, LAMPS
    import multiprocessing as mp
    from embreex import rtcore_scene
    from embreex.mesh_construction import TriangleMesh
    import sietch_metal as M
    t0 = time.time()
    P, N, X, IN, TRI, back, to = kept(a)
    n = len(P)
    Pt, Nt, Tt, own, who = stand(a)
    # the sand lies around it, and takes light too
    S_, T_ = [P, Pt], [TRI, Tt + n]
    for step, far, hole in ((2.5, 110, None), (9.0, 540, 100)):
        x = np.arange(-far, far + step / 2, step)
        gx, gy = np.meshgrid(x, x - (110 if hole is None else 0))
        if hole is None:
            gy = gy * 1.0
        gz = heights(a, gx.ravel(), gy.ravel())
        q = np.arange(len(x) ** 2).reshape(len(x), -1)
        f = np.concatenate([np.stack([q[:-1, :-1], q[:-1, 1:], q[1:, 1:]], -1).reshape(-1, 3), np.stack([q[:-1, :-1], q[1:, 1:], q[1:, :-1]], -1).reshape(-1, 3)])
        g = np.stack([gx.ravel(), gy.ravel(), gz], 1)
        m = g[f].mean(1)
        if hole is not None:
            f = f[(np.abs(m[:, 0]) > hole) | (np.abs(m[:, 1] + 110) > hole)]
        S_.append(g), T_.append(f + sum(map(len, S_[:-1])))
    spots, grid = walked()
    spots[:, 2] = np.where(np.isnan(spots[:, 2]), np.nan, np.fmax(spots[:, 2], heights(a, spots[:, 0], spots[:, 1])))
    good = np.nonzero(np.isfinite(spots[:, 2]))[0]
    stand_ = np.repeat(spots[good] + (0, 0, 1.15), 6, 0)
    sand = sum(map(len, S_))
    S_.append(stand_)
    P = np.concatenate(S_).astype(np.float32)
    TRI = np.concatenate(T_)
    e = n + len(Pt)
    more = np.zeros((len(P) - e, 3), np.float32)
    more[:, 2] = 1
    more[sand - e:] = np.tile(SIX, (len(good), 1))
    N, IN = np.concatenate([N, Nt, more]), np.concatenate([IN, Pt[:, 1] > 61, P[e:, 1] > 61])
    FACE = np.cross(P[TRI[:, 1]] - P[TRI[:, 0]], P[TRI[:, 2]] - P[TRI[:, 0]])
    d = np.load(CACHE / "strata.npz")
    at = float(d["lo"]) + float(d["step"]) * np.arange(len(d["colour"]))
    rho = np.stack([np.interp(X[:, 0], at, d["colour"][:, k]) for k in range(3)], 1).mean(1) * 0.85
    shade = np.interp(X[:, 2], (0.015, 0.34), (1, 0.6))
    flat = np.clip((N[:n, 2] - 0.6) / 0.3, 0, 1) * (X[:, 1] < 0.5)                       # ledges full of pale sand
    rho = np.concatenate([(rho * (1 - flat) + 0.34 * flat) * shade, np.full(len(Pt), 0.13), np.full(len(P) - e, 0.345)])
    LAMPS = M.globes()
    scene = rtcore_scene.EmbreeScene()
    TriangleMesh(scene, P, TRI.astype(np.int32))
    print(len(P), "points", len(TRI), "triangles", len(LAMPS), "lamps", f"{time.time() - t0:.0f} s", flush=True)
    todo = range(0, len(P), PIECE)
    ctx = mp.get_context("fork")

    def run(what):
        out = None
        with ctx.Pool(a.hands) as pool:
            for i, v in pool.imap_unordered(what, todo):
                out = np.zeros((len(P), v.shape[1]), np.float32) if out is None else out
                out[i:i + PIECE] = v
        return out
    direct = run(_direct)
    print("direct", f"{time.time() - t0:.0f} s", flush=True)
    # a lamp is a ball in a dusty hall: where one stops and the next begins, no sharp line
    from scipy.spatial import cKDTree
    q = np.nonzero(IN[:n])[0]
    far = cKDTree(np.array([v[:3] for v in LAMPS])).query(P[q])[0]
    d_, j = cKDTree(P[q]).query(P[q], k=64, workers=a.hands)
    w = np.exp(-(d_ / np.clip(0.3 * far, 0.05, 1.8)[:, None]) ** 2) * np.clip(np.einsum("ij,ikj->ik", N[q], N[q[j]]), 0, 1) ** 2
    direct[q, 1] = (w * direct[q[j], 1]).sum(1) / np.maximum(w.sum(1), 1e-6)
    ed = np.concatenate([np.sort(TRI[:, q], 1) for q in ([0, 1], [1, 2], [2, 0])])
    from scipy.sparse import coo_matrix, diags
    A = coo_matrix((np.ones(len(ed) * 2), (np.r_[ed[:, 0], ed[:, 1]], np.r_[ed[:, 1], ed[:, 0]])), shape=(len(P),) * 2).tocsr()
    A = diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A
    calm = lambda v: 0.5 * v + 0.5 * (A @ v)
    sky, around = None, np.zeros((len(P), 2), np.float32)
    for k in range(a.bounces):
        # sent back by every point, for a sun and for the lamps: the share of what falls on it
        B = rho[:, None] * (direct + around)
        if sky is not None:                                      # and the light of the sky, that goes from wall to wall too, beside that of the sun
            B[:, 0] += rho * sky * np.where(IN, SKY_LIGHT / WELL_LIGHT, SKY_LIGHT / SUN_LIGHT)
        got = run(_gather)
        sky, around = calm(got[:, 0]), calm(got[:, 1:])
        print("bounce", k + 1, "sky", np.percentile(sky, (5, 50, 95)).round(2), "around", np.percentile(around, (50, 95, 99.5), axis=0).round(3).tolist(), f"{time.time() - t0:.0f} s", flush=True)
    out = np.stack([sky, around[:, 0], direct[:, 1] + around[:, 1], direct[:, 0]], 1).astype(np.float32)
    # for the browser: one line for each point of each block that is kept, in their order; then those of the things
    got = np.concatenate([out[to], out[n:e]])
    (a.dir / "lit.bin").write_bytes(got.tobytes() + back.astype(np.uint32).tobytes() + own.astype(np.int32).tobytes())
    np.savez(a.dir / "floor.npz", spots=spots, grid=grid, good=good, light=out[sand:].reshape(-1, 6, 4), sand=P[e:sand], sand_light=out[e:sand])
    (a.dir / "lit.json").write_text(json.dumps(dict(rock=len(to), things=len(own), who=who)))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("mode", choices=["rock", "ground", "things", "light", "floor", "walk"])
    p.add_argument("dir", type=Path)
    p.add_argument("--out", type=Path, default=HERE.parent / "exports" / "sietch")
    p.add_argument("--hands", type=int, default=4)
    p.add_argument("--bounces", type=int, default=4)
    a = p.parse_args()
    a.dir.mkdir(parents=True, exist_ok=True)
    t = time.time()
    globals()[a.mode](a)
    print(f"{a.mode}: {time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
