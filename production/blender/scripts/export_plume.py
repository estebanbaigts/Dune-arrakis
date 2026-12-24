"""Hands the sand that the harvester throws in the air over to the website: the same grains as in the film, counted.

    python production/blender/scripts/export_plume.py --from plume_0427.pickle --out DIR

lib/harvester_dust.py goes on from a plume that the film has kept (film_harvester.py dust), with a machine that never stops. Six times a second, how thick the
dust is in each cell of four boxes that go along with the machine is written down: the plume behind it, the dust that lies low all around it, and, in cells as fine
as those of the film, the breath of the six pipes and the place where the chains bite. The last second melts into the first one: it can be shown again and again.
A fifth box holds what does not change: how fast the air goes, how long ago the dust there left the machine, the coarse sand that rains down, how much of all this
is spice, how fast the air tears what it carries.

  plume.bin    one line of JSON (sizes, places, scales), then the cells, a byte each: x left, y up, z ahead, x first; all of it packed (gzip)

What is finer than a cell is not lost: these are the folds of lib/sand_dust.py, that the browser draws with the same numbers (exports/harvester/plume.js).
"""
from __future__ import annotations

import argparse
import gzip
import json
import pickle
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import numpy as np  # noqa: E402

import harvester_dust as H  # noqa: E402
import harvester_motion as K  # noqa: E402
import sand_dust as SD  # noqa: E402

S = H.S
# along each side of a box: from, to (metres), cells; and where the cells are finest: around c, over b metres each way (none: all the same; "ground": finer and finer towards the sand).
# soft: how many cells wide it is made softer, against the grain
BIG = dict(left=(-46.0, 185.0, 76, (2.0, 30.0)), up=(0.0, 95.0, 40, (30.0, 25.0)), ahead=(-157.0, 112.0, 82, (-42.0, 30.0)), soft=0.5)
LOW = dict(left=(-46.0, 62.0, 60, None), up=(0.0, 16.0, 14, "ground"), ahead=(-66.0, 110.0, 98, None), soft=0.5)
JETS = dict(left=(-22.0, 27.0, 80, None), up=(23.0, 48.0, 41, None), ahead=(-60.0, -30.0, 49, None), soft=0.8)
SPRAY = dict(left=(-20.0, 22.0, 65, None), up=(0.0, 9.0, 12, "ground"), ahead=(54.0, 98.0, 68, None), soft=0.7)
AIR = dict(left=(-46.0, 185.0, 64, (2.0, 30.0)), up=(0.0, 95.0, 32, (12.0, 20.0)), ahead=(-157.0, 112.0, 72, (-25.0, 40.0)), soft=0.6)
RATE, FRAMES, MELT = 4, 36, 6                                           # one picture in four of the film; how many; how many of them melt into the first ones
MOST, ROOT = 3.0, 3.0                                                   # thickest dust written (for an eighth of a metre), and the root that is written
FAST, OLD, SHEAR = 32.0, 30.0, 12.0                                     # metres a second; seconds; times a second
NEAR, FAR = 4.0, 48.0                                                   # metres: the cells that tell how far the nearest dust is, and the most they tell
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
byte = lambda x: np.round(255 * np.clip(x, 0, 1)).astype(np.uint8)
first = lambda x: np.moveaxis(x, (0, 1, 2), (2, 1, 0))                  # x first, then y, then z


class Side:
    """From metres to cells, and back."""

    def __init__(self, a, b, n, fine):
        self.a, self.b, self.n, self.fine = a, b, n, fine
        self.f = {None: lambda x: x, "ground": lambda x: np.sqrt(np.maximum(x - a, 0))}.get(fine) or (lambda x: np.arcsinh((x - fine[0]) / fine[1]))
        self.g = {None: lambda t: t, "ground": lambda t: a + t * t}.get(fine) or (lambda t: fine[0] + fine[1] * np.sinh(t))
        self.lo, self.hi = float(self.f(np.float64(a))), float(self.f(np.float64(b)))

    def cell(self, x):
        return (self.f(x) - self.lo) / (self.hi - self.lo) * (self.n - 1)

    def at(self, i):
        return self.g(self.lo + np.asarray(i, float) / (self.n - 1) * (self.hi - self.lo))

    def wide(self):
        """Metres that each cell takes, as it shares what lies between it and the next ones."""
        i = (np.arange(64 * (self.n - 1)) + 0.5) / 64
        w, k = np.diff(self.at(np.arange(64 * (self.n - 1) + 1) / 64)), i.astype(int)
        return np.bincount(k, w * (1 - i + k), self.n) + np.bincount(k + 1, w * (i - k), self.n)

    def told(self):
        kind = 0 if self.fine is None else 1 if self.fine == "ground" else 2
        c, b = (self.fine if kind == 2 else (self.a if kind else 0.0, 1.0))
        return dict(a=self.a, b=self.b, lo=self.lo, hi=self.hi, n=self.n, kind=kind, middle=c, over=b)


class Box:
    def __init__(self, left, up, ahead, soft):
        self.sides, self.soft = [Side(*left), Side(*up), Side(*ahead)], SD._bell(soft)
        self.shape = tuple(s.n for s in self.sides)
        w = [s.wide() for s in self.sides]
        self.room = (w[0][:, None, None] * w[1][None, :, None] * w[2][None, None, :]).astype(np.float32)

    def count(self, m, area):
        """Square metres of dust for each cubic metre. m: metres left, up, ahead."""
        g = np.stack([s.cell(m[:, e]) for e, s in enumerate(self.sides)], 1).astype(np.float32)
        return SD._spread(g, area.astype(np.float32), np.zeros(0, np.float32), np.arange(len(g)), np.zeros(3), 1.0, tuple(n + 1 for n in self.shape))[:-1, :-1, :-1] / self.room

    def middle(self):
        return np.stack(np.meshgrid(*(s.at(np.arange(s.n)) for s in self.sides), indexing="ij"), -1)

    def blur(self, x):
        return SD._soft(x.astype(np.float32), self.soft)

    def read(self, d, m):
        """d at the places m; nothing outside of the box."""
        g = np.stack([s.cell(m[:, e]) for e, s in enumerate(self.sides)], 1)
        inside = np.all([(m[:, e] >= s.a) & (m[:, e] <= s.b) for e, s in enumerate(self.sides)], 0)
        return np.where(inside, _read(d, np.clip(g, 0, np.array(self.shape) - 1.001)), 0)


def shares(m):
    """Of the dust at m, how much is counted in each box: the finer one first, what it leaves in the next."""
    def within(box, soft):
        out = np.ones(len(m))
        for e, k in enumerate(("left", "up", "ahead")):
            a, b = box[k][0] + 0.4, box[k][1] - 0.4
            out *= (1 if box[k][0] == 0 else smooth(a, a + soft[e], m[:, e])) * (1 - smooth(b - soft[e], b, m[:, e]))
        return out
    jets, spray, low = within(JETS, (5, 4, 6)), within(SPRAY, (4, 3, 5)), within(LOW, (7, 6, 9))
    return (1 - jets) * (1 - low), low * (1 - spray), jets, low * spray


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--from", dest="start", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--frames", type=int, default=FRAMES)
    ap.add_argument("--still", action="store_true", help="only this moment and the next one: to compare the browser with the film, picture against picture")
    a = ap.parse_args()
    melt = 0 if a.still else MELT
    if a.still:
        a.frames = 2
    t0, out = time.time(), Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    plume = pickle.loads(Path(a.start).read_bytes())
    plume.stops = None
    boxes, air, n = [Box(**b) for b in (BIG, LOW, JETS, SPRAY)], Box(**AIR), a.frames + melt
    ages, shift = plume.clock - np.array(plume.laid), [(np.array([K.run(t, None) * S + H.BACK * S, -H.SIDE * S, 0]) + q).tolist() for t, q in zip(plume.laid, plume.shift)]
    seen, speed, (one, old, red, rain, rain_red) = [[] for _ in boxes], np.zeros((*air.shape, 3)), (np.zeros(air.shape) for _ in range(5))
    for k in range(n * RATE - RATE + 1):
        if k % RATE == 0:
            q = np.flatnonzero((plume.vt[:plume.n] > 0) & (plume.area[:plume.n] > 0))
            here = np.array([plume.run + H.BACK * S, -H.SIDE * S, 0])
            m = ((plume.x[q] - here.astype(np.float32)) / S)[:, (1, 2, 0)]                                    # from ahead, left, up to left, up, ahead
            fine, area = plume.vt[q] < 14, plume.area[q] / S ** 2
            dust, grain = np.flatnonzero(fine), np.flatnonzero(~fine)
            for b, w, frames in zip(boxes, shares(m[dust]), seen):
                on = np.flatnonzero(w > 0)
                frames.append((b.blur(b.count(m[dust[on]], area[dust[on]] * w[on])) / S).astype(np.float32))     # for an eighth of a metre, as lib/sand_dust.py counts
            one += air.count(m[dust], area[dust])
            old += air.count(m[dust], area[dust] * np.maximum((plume.size[q[dust]] - 1.8) / 0.8, 0))
            red += air.count(m[dust], area[dust] * plume.tint[q[dust]])
            rain += air.count(m[grain], area[grain])
            rain_red += air.count(m[grain], area[grain] * plume.tint[q[grain]])
            p = np.clip(((air.middle()[..., (2, 0, 1)] * S + here - plume.x0) / plume.cell).reshape(-1, 3), 0, np.array(plume.shape) - 1.001)
            speed += np.stack([_read(u, p) for u in plume.u], -1).reshape(*air.shape, 3) / S
        if k < n * RATE - RATE:
            plume.step(1 / 24)
        if k % (6 * RATE) == 0:
            print("%d of %d, %.1f M grains, %.0f s" % (k // RATE, n, plume.n / 1e6, time.time() - t0), flush=True)
    blob, told, most = bytearray(), [], []
    for b, frames in zip(boxes, seen):
        d = np.stack(frames)
        if melt:
            w = np.arange(melt)[:, None, None, None] / melt
            d[:melt] = d[a.frames:] * (1 - w) + d[:melt] * w
            d = d[:a.frames]
        q = byte(np.clip(d / MOST, 0, 1) ** (1 / ROOT))
        told.append(dict(sides=[s.told() for s in b.sides], at=len(blob), most=float(d.max())))
        most.append(d.max(0))
        blob += b"".join(first(f).tobytes() for f in q)
        print("box %s: thickest %.2f, %.0f %% of its bytes are 0" % (b.shape, d.max(), 100 * (q == 0).mean()), flush=True)
        np.save(out / ("box%d.npy" % len(told)), d.astype(np.float16))
    v = (speed / n - np.array([K.PACE, 0, 0]))[..., (1, 2, 0)]                                               # the machine goes ahead: the air goes back
    turn = np.stack([np.stack(np.gradient(v[..., e], *(s.at(np.arange(s.n)) for s in air.sides)), -1) for e in range(3)], -2)
    fall = air.blur(rain / n / S)
    cells = [byte(0.5 + 0.5 * v[..., e] / FAST) for e in range(3)] + [byte(air.blur(old) / np.maximum(air.blur(one), 1e-9) / OLD), byte(np.clip(fall / MOST, 0, 1) ** (1 / ROOT)),
                                                                      byte(air.blur(red + rain_red) / np.maximum(air.blur(one + rain), 1e-9)), byte(np.linalg.norm(turn, 2, axis=(-2, -1)) / SHEAR)]
    air_ = dict(sides=[s.told() for s in air.sides], at=len(blob))
    blob += first(np.stack(cells[:4], -1)).tobytes() + first(np.stack([*cells[4:], 0 * cells[0]], -1)).tobytes()
    np.savez_compressed(out / "air.npz", v=v.astype(np.float32), age=cells[3], fall=fall.astype(np.float32), spice=cells[5], shear=cells[6])
    # how far the nearest dust is, for the rays to go through nothing in one step
    from scipy.ndimage import distance_transform_edt
    lo, size = np.array([air.sides[e].a for e in range(3)]) - NEAR, tuple(int(np.ceil((s.b - s.a) / NEAR)) + 2 for s in air.sides)
    some = np.zeros(size, bool)
    for off in np.stack(np.meshgrid(*[(np.arange(4) + 0.5) / 4] * 3, indexing="ij"), -1).reshape(-1, 3):
        m = lo + (np.stack(np.meshgrid(*(np.arange(s) for s in size), indexing="ij"), -1).reshape(-1, 3) + off) * NEAR
        thick = sum(b.read(d, m) for b, d in zip(boxes, most))
        some |= ((thick > 3e-5) | (air.read(fall, m) > 1e-4)).reshape(size)
    gap = np.maximum(distance_transform_edt(~some) - 1.0, 0) * NEAR                                          # metres that are free of it all around each place of a cell (less one cell)
    near = dict(lo=lo.tolist(), cell=NEAR, n=list(size), far=FAR, at=len(blob))
    blob += first(byte(gap / FAR)).tobytes()
    print("%.0f %% of the cells hold some" % (100 * some.mean()), flush=True)
    # the room that the machine takes, one cell every two metres: 255 in the open, 0 a metre inside
    far, corner = H.body()
    lo, size = np.array([-54.0, -30.0, 0.0]), (71, 31, 24)                                                   # ahead, left, up
    g = np.stack(np.meshgrid(*(lo[e] + 2.0 * np.arange(size[e]) for e in range(3)), indexing="ij"), -1).reshape(-1, 3) - corner
    r = np.clip(_read(far, np.clip(g, 0, np.array(far.shape) - 1.001)).reshape(size) * 0.5 + 0.5, 0, 1)
    body = dict(lo=[float(lo[1]), float(lo[2]), float(lo[0])], cell=2.0, n=[size[1], size[2], size[0]], at=len(blob))
    blob += np.round(255 * r.transpose(0, 2, 1)).astype(np.uint8).tobytes()                                  # ahead slowest, then up, then left
    kept = [[round(float(q), 5) for q in SD.both(np.array([1 - q, q]), 0.60)[:20]] for q in np.linspace(0, 1, 9)]
    whole, last = 0.52 * SD._bumps(SD.TILE, 4, 1) + 0.30 * SD._bumps(SD.TILE, 9, 11), 0.18 * SD._bumps(SD.TILE, 21, 21)
    lo_, hi_ = np.percentile(whole + last, (0.4, 99.7))
    head = dict(boxes=told, air=air_, near=near, body=body, frames=a.frames, rate=24 / RATE, most=MOST, root=ROOT, fast=FAST, old=OLD, shear=SHEAR, unit=S, look=[float(q) for q in SD.LOOK], kept=kept, cut=0.60,
                folds=[float(lo_), float(hi_), float(last.mean())], turn=SD.TURN.tolist(), wide=SD.WIDE / S, life=H.LIFE, wind=list(H.Plume.wind()), **(dict(still=True, ages=ages.tolist(), shift=shift) if a.still else {}))
    raw = json.dumps(head).encode() + b"\n" + bytes(blob)
    (out / "plume.bin").write_bytes(gzip.compress(raw, 9))
    print("%.1f MB, packed %.2f MB, %.0f s" % (len(raw) / 1e6, (out / "plume.bin").stat().st_size / 1e6, time.time() - t0), flush=True)


def _read(A, p):
    from scipy.ndimage import map_coordinates
    return map_coordinates(np.asarray(A), np.asarray(p).T, order=1, mode="nearest")


if __name__ == "__main__":
    main()
