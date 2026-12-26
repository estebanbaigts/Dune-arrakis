"""Hands the Gouffre over to the website.

    python production/blender/scripts/export_maw.py --out DIR [--small]
    node production/blender/scripts/pack_maw.mjs DIR [where the .glb go]

Written to DIR: maw.json (meshes, bones, movements) and maw.bin, for a computer and for a phone, and the pictures. lib/maw_light.py says how it is made light.
No scene is opened. --small: pictures at a quarter of their size, to try something out.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from scipy.spatial import cKDTree

sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
import maw_ground as G  # noqa: E402
import maw_light as L  # noqa: E402
import maw_motion as K  # noqa: E402

RATE = 12                                                                # moments kept, a second


def srgb(c):
    return np.where(c < 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)


def write(path, *channels):
    Image.fromarray(np.clip(np.dstack(channels) * 255 + 0.5, 0, 255).astype(np.uint8).squeeze()).save(path, compress_level=2)


def pictures(out, name, p):
    """Its colour and how much sand it keeps; its relief; how much open air its hollows see (red) and how rough it is (green)."""
    write(out / (name + "_colour.png"), srgb(np.clip(p.colour * L.TONES, 0, 1)), p.keeps)
    write(out / (name + "_normal.png"), p.normal * 0.5 + 0.5)
    write(out / (name + "_rough.png"), p.open, p.rough, np.zeros_like(p.rough))


def grain(n=512, seed=4):
    """The grain of its matter close to, on a square that starts again on every side: how it leans (red, green), how light it is (blue)."""
    dice = np.random.default_rng(seed)
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(n), np.fft.fftfreq(n))) * n

    def cloud(size, steep):
        a = np.fft.ifft2(np.fft.fft2(dice.normal(size=(n, n))) * np.where(f > 0, (np.maximum(f, 1) + size) ** -steep, 0)).real
        return a / a.std()
    broad, fine = cloud(5, 2.0), cloud(40, 1.6)
    y, x = np.mgrid[:n, :n] / n
    bent = np.stack([x + 0.014 * cloud(7, 2.2), y + 0.014 * cloud(7, 2.2)], -1) % 1.0
    d = cKDTree(dice.random((70, 2)), boxsize=1.0).query(bent, 2)[0]
    split = np.clip(1 - (d[..., 1] - d[..., 0]) / 0.012, 0, 1) * np.clip(0.4 + 0.8 * cloud(3, 2.4), 0, 1)
    pits = np.clip(fine - 1.3, 0, 2)
    high = 1.0 * broad + 0.50 * fine - 1.6 * split - 0.9 * pits                        # texels
    lean = np.stack([np.roll(high, 1, 1) - np.roll(high, -1, 1), np.roll(high, -1, 0) - np.roll(high, 1, 0)], -1) * 0.5
    shade = 0.5 + 0.11 * broad + 0.07 * fine - 0.34 * split - 0.14 * pits
    return np.dstack([0.5 + 0.5 * lean / np.sqrt(1 + (lean ** 2).sum(-1, keepdims=True)), shade])


# --------------------------------------------------- the plain that opens ---
FROM, TO = -1.2, 3.92                                                       # logarithms of the distance that the picture of the whirl holds
FULL = dict(whirl=(0.10, 2.2, 1.6), banks=(1.4, 1.4, 130.0), falls=(18.0, 5.0))                   # what white is worth, in each channel; what can be below zero is told from the middle grey
SOON = 6.5                                                                  # the sand turns that long before Rise starts: seconds

# when it goes back: how far the edge of the funnel is, how steep it is, how fast it turns (the other way), how strong its traces, how much is left of the banks
_back = dict(rim=K.keyed((0, 690), (4.5, 470), (7.5, 560), (13, 600), (18, 420), (22, 300)), slope=K.keyed((0, 0), (4.4, 0), (6.5, 0.10), (9.5, 0.27), (12.5, 0.30), (15, 0.20), (18, 0.05), (21, 0)),
             speed=K.keyed((0, 0), (4.4, 0), (6.5, -0.17), (13, -0.26), (17, -0.12), (21, 0)), trace=K.keyed((0, 0.42), (4.4, 0.45), (7, 1.0), (15, 1.0), (22, 0.0)),
             bank=K.keyed((0, 1), (4.8, 1), (8.5, 0)), arms=K.keyed((0, 1), (2.0, 1), (7.0, 0)))


def whirl(wide, high):
    """What turns, once for all: angle from left to right, logarithm of the distance from top to bottom. How high it is, how it leans away from the middle and round it: for each metre from the middle."""
    a, u = np.meshgrid((np.arange(wide) + 0.5) / wide * 2 * np.pi, FROM + (np.arange(high) + 0.5) / high * (TO - FROM))
    h = G.streaks(a, u)
    da = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (4 * np.pi / wide)
    return np.dstack([h, h + np.gradient(h, (TO - FROM) / high, axis=0), da])


def told(a, full, *signed):
    """0..1, as a picture holds it."""
    return np.dstack([a[..., k] / full[k] + (0.5 if s else 0.0) for k, s in enumerate(signed)])


def banks(plain, size):
    """What is pushed up in the end, seen from above (left to right: x of the file, top to bottom: its z): how it leans both ways, how high it is. The sand round its shell, then round its arms,
    then when each arm falls."""
    v = (np.arange(size) + 0.5) / size * 2 * G.REACH - G.REACH
    left, ahead = np.meshgrid(v, v)
    q = np.stack([ahead, left, 0 * left], -1)
    out, first, much = [], np.full(left.shape, 1e-4), np.full(left.shape, 1e-4)
    each = [plain.bank.at(ahead, left), np.max([b.at(ahead, left) for b in plain.arms.values()], 0)]
    for h in each:
        h = h + 2.2 * (L.fbm(q, 11.0, 5, 931) - 0.5) * L.step(0.5, 6.0, h)
        dz, dx = np.gradient(h, v[1] - v[0])
        out.append(np.dstack([dx, dz, h]))
    first, much = 0 * left, 0 * left
    for i, b in plain.arms.items():
        w = np.exp(-(distance_transform_edt(b.at(ahead, left) < 0.5) * (v[1] - v[0]) / 60.0) ** 2) + 1e-6
        first, much = first + w * K.SLAM[i], much + w
    return out + [first / much]


def moments(plain, rate=4):
    """The numbers of each moment, `rate` a second: of Rise from SOON seconds before it starts, and of Sink."""
    far = np.hypot(plain.X, plain.Y)
    near = far < 1100
    ring = np.round(far[near] / 8).astype(int)
    count = np.maximum(np.bincount(ring), 1)
    out = {}
    t = np.arange(-SOON, 14.0 + 1e-6, 1 / rate)
    collar = []
    for x in t:
        there = plain.settled(x)[0]
        c = np.bincount(ring, (1 - there) * plain.collar(x)[near] if there < 1 and x > 1 else 0 * ring) / count
        k = int(np.argmax(c))
        collar.append((8.0 * k if c[k] > 0.5 else 0.0, c[k]))
    out["Rise"] = dict(start=-SOON, rate=rate, rim=[G.rim(x) for x in t], slope=[G.slope(x) for x in t], phase=[G.phase(x) for x in t], trace=[float(G._trace(x)) for x in t], collar=[c[0] for c in collar], high=[float(c[1]) for c in collar],
                       bank=[plain.settled(x)[0] for x in t])
    t = np.arange(0, 22.0 + 1e-6, 1 / rate)
    turned = np.concatenate([[0], np.cumsum(0.5 * (_back["speed"](t)[1:] + _back["speed"](t)[:-1]) / rate)]) + G.phase(30.0)
    out["Sink"] = dict(start=0.0, rate=rate, phase=turned.tolist(), collar=(0 * t).tolist(), high=(0 * t).tolist(), **{k: f(t).tolist() for k, f in _back.items() if k != "speed"})
    return {k: {n: [round(float(x), 4) for x in v] if isinstance(v, list) else v for n, v in m.items()} for k, m in out.items()}


def lies(now, i, every=10):
    """Where the arm i lies on the sand: places to its left and ahead of it, metres, from its root to its tip."""
    l = now.arms[i]
    s = np.linspace(0, l.long, len(l.p))
    on = (l.p[:, 2] < 1.2 * L.M.girth(s / l.long, L.M.ARMS[i][2]) + 0.5) & (s > 0.3 * l.long)
    p = l.p[int(np.argmax(on)):][::every] if on.any() else l.p[:0]
    return [[round(float(10 * y), 1), round(float(10 * x), 1)] for x, y in p[:, :2]]


def swimming(t, lasts):
    """Only the point of its shell is out, and turns; it leans back as it goes."""
    w = 2 * np.pi * t / lasts
    now = K.shut(0.0)
    now.body = K.stands(-141.0 + 2.6 * np.sin(w + 0.6), w, np.radians(-13.0 + 1.4 * np.sin(w)), 0.0, np.radians(1.2) * np.cos(w))
    rest = np.linalg.inv(K.stands(0.0, 0.0, 0.0))
    for line in now.arms:                                                    # they turn with it
        m = now.body @ rest
        line.p, line.t, line.n, line.b = line.p @ m[:3, :3].T + m[:3, 3], *(a @ m[:3, :3].T for a in (line.t, line.n, line.b))
        line.within = m @ line.within
    return now


def clips(rate=RATE):
    """name -> (seconds, places, turns, sizes; each (moments, bones, ..)), and what the arm in the middle holds."""
    moves = {**K.MOVES, "Swim": lambda t: swimming(t, 9.0)}
    lasts = {**K.LASTS, "Swim": 9.0}
    out = {}
    for name, move in moves.items():
        t = np.linspace(0, lasts[name], int(round(lasts[name] * rate)) + 1)
        P, Q, S, H = [], [], [], []
        for v in t:
            now = move(v)
            p, q, s = L.nodes(L.matrices(now))
            if Q:
                q = np.where((q * Q[-1]).sum(1, keepdims=True) < 0, -q, q)                  # the short way round
            P.append(p), Q.append(q), S.append(s), H.append(L.site(now.held if hasattr(now, "held") else K.held(0.0)))
        out[name] = t, np.array(P), np.array(Q), np.array(S), np.array(H)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    ap.add_argument("--small", action="store_true")
    args, t0 = ap.parse_args(), time.time()
    out, big = Path(args.out), 0.25 if args.small else 1
    out.mkdir(parents=True, exist_ok=True)
    tell = lambda what: print("%s, %.0f s" % (what, time.time() - t0), flush=True)
    shell = L.Shell(int(4096 * big), int(2048 * big))
    pictures(out, "shell", shell)
    tell("shell drawn")
    arms = L.Arm(int(2048 * big), int(2048 * big))
    pictures(out, "arms", arms)
    tell("arms drawn")
    sheets, p = L.sheets(big)
    for name, s in sheets.items():
        pictures(out, name, s)
    light, eyes = L.glass(big)
    write(out / "glass_light.png", srgb(light))
    write(out / "grain.png", grain())
    sand = G.Plain(0.2)
    write(out / "whirl.png", told(whirl(1024, 1024), FULL["whirl"], True, True, True))
    a, b, falls = banks(sand, 512)
    write(out / "banks.png", np.concatenate([told(a, FULL["banks"], True, True, False), told(b, FULL["banks"], True, True, False), np.repeat(((falls - FULL["falls"][0]) / FULL["falls"][1])[..., None], 3, -1)]))
    tell("sand drawn")
    tell("sheets drawn")

    file, at = open(out / "maw.bin", "wb"), 0
    meta = dict(kinds={}, clips={}, bones=[], names=L.NAMES, parents=[-1 if q is None else q for q in L.PARENT], pivots=L.site(L.pivots()).tolist())

    def put(a, kind=np.float32):
        nonlocal at
        a = np.ascontiguousarray(a, kind)
        file.write(a.tobytes())
        at += a.nbytes
        return [at - a.nbytes, a.size]

    for kind in L.MADE_FOR:
        every = L.open_air(L.meshes(kind, shell, arms, p, eyes))
        meta["kinds"][kind] = {}
        for name, m in every.items():
            assert m["index"].max() < len(m["position"]) and all(np.isfinite(a).all() for a in m.values())
            meta["kinds"][kind][name] = dict(points=len(m["position"]), triangles=len(m["index"]), index=put(m["index"].reshape(-1), np.uint32), joints=put(m["joints"], np.uint8), weights=put(m["weights"]),
                                             position=put(L.site(m["position"])), normal=put(L.turned(m["normal"])), tangent=put(np.concatenate([L.turned(m["tangent"][:, :3]), m["tangent"][:, 3:]], 1)), uv=put(m["uv"]),
                                             colour=put(np.concatenate([np.clip(m["shade"] / L.TONES, 0, 1), m["open"][:, None]], 1)))
        n = [sum(m[k] for m in meta["kinds"][kind].values()) for k in ("triangles", "points")]
        tell("%s: %s, together %d triangles, %d points" % (kind, {k: m["triangles"] for k, m in meta["kinds"][kind].items()}, *n))
    place, turn, size = L.nodes(L.matrices(K.watch(0.0)))
    meta["bones"] = dict(place=place.tolist(), turn=turn.tolist(), size=size.tolist(), held=L.site(K.held(0.0)).tolist())
    for name, (t, P, Q, S, H) in clips().items():
        meta["clips"][name] = dict(time=put(t), place=put(P.transpose(1, 0, 2)), turn=put(Q.transpose(1, 0, 2)), size=put(S.T), held=put(H))
    tell("movements")
    # what the page wants to know
    meta["facts"] = dict(axis_lean_degrees=11.0, apex=L.site(L.M.APEX).tolist(), door=L.site(L.M.DOOR[0]).tolist(), ahead=L.turned(L.M.DOOR[3]).tolist(), mouth=L.site(L.M.out_of(L.M.MOUTH)).tolist(),
                         eyes=[L.site(L.M.out_of(L.M.EYES[k][0])).tolist() for k in "lr"], slams={str(i): round(v, 2) for i, v in K.SLAM.items()}, comes_out={str(i): round(v, 2) for i, v in K.OUTS.items()}, falls=K.FALLS, lies={str(i): lies(K.rise(26.0), i) for i in K.SLAM}, strikes=lies(K.strike(K.FALLS + 0.4), 7),
                         sand=dict(moments(sand), reach=G.REACH, edge=G.EDGE, kappa=G.KAPPA, logs=[FROM, TO], full=FULL))
    file.close()
    (out / "maw.json").write_text(json.dumps(meta))
    tell("written to %s" % out)


if __name__ == "__main__":
    main()
