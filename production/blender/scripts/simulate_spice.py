"""
The spice, grain by grain.

Spice is sand: pale quartz worn round by the wind, and among it grains of amber
and copper, angular, that catch the light. Where the wind drops them they gather:
a copper heart, a golden ring, then the pale sand of the desert.

    shapes()    the grains themselves, each one modelled in a small volume
    settle()    grains falling one by one, rolling until they rest in a hollow
    Ground      a place of the desert: its ripples, and where the spice gathers
    flights()   grains torn off the ground, hop after hop

Lengths are millimetres unless said otherwise, z up, wind towards +X.
"""
from __future__ import annotations

import json
from pathlib import Path

import numba as nb
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

from rock import fbm, surface

F = np.float32
TERRAIN = Path(__file__).resolve().parents[1] / "textures" / "terrain"
KINDS = {"quartz": 7, "spice": 8, "flake": 4}      # how many shapes of each
FIRST = {"quartz": 0, "spice": 7, "flake": 15}     # their place in the list
SAND_R, SPICE_R, FLAKE_R = 0.18, 0.21, 0.26        # typical radius, mm


# ------------------------------------------------------------- the shapes ---
def _axes(n=44, reach=1.62):
    a = np.linspace(-reach, reach, n, dtype=F)
    z, y, x = np.meshgrid(a, a, a, indexing="ij")
    return x, y, z, a[1] - a[0], reach


@nb.njit(parallel=True, fastmath=True)
def _rough(x, y, z, scale, seed, octaves):
    out = np.empty(x.shape, np.float32)
    for k in nb.prange(x.shape[0]):
        for j in range(x.shape[1]):
            for i in range(x.shape[2]):
                out[k, j, i] = fbm(x[k, j, i] * scale + 31.0, y[k, j, i] * scale + 7.0, z[k, j, i] * scale, seed, octaves) - 0.5
    return out


def _directions(rng, n):
    """Spread over the sphere, never twice the same way."""
    k = np.arange(n) + 0.5
    z, a = 1 - 2 * k / n, np.pi * (1 + 5 ** 0.5) * k + rng.uniform(0, 6)
    r = np.sqrt(1 - z * z)
    d = np.stack([r * np.cos(a), r * np.sin(a), z], 1) + rng.normal(0, 0.24, (n, 3))
    return d / np.linalg.norm(d, axis=1, keepdims=True)


def _smax(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.maximum(a, b) + 0.25 * h * h * k


def quartz(rng):
    """Rolled by the wind for thousands of years: round, frosted, dented by the shocks."""
    x, y, z, h, reach = _axes()
    b, c = rng.uniform(0.66, 0.97), rng.uniform(0.52, 0.82)
    phi = (np.sqrt(x * x + (y / b) ** 2 + (z / c) ** 2) - 1.0) * c
    phi += 0.80 * _rough(x, y, z, 1.05, int(rng.integers(1e6)), 2)
    for d in _directions(rng, 10)[: rng.integers(4, 9)]:                  # what is left of old faces
        phi = _smax(phi, x * d[0] + y * d[1] + z * d[2] - rng.uniform(0.54, 0.80), 0.10)
    phi += 0.10 * _rough(x, y, z, 4.2, int(rng.integers(1e6)), 2)
    return phi, h, reach


def crystal(rng):
    """Spice: broken resin, flat faces and shell-shaped chips with crisp edges."""
    x, y, z, h, reach = _axes()
    phi = np.full(x.shape, -9.0, F)
    stretch = rng.uniform((0.95, 0.72, 0.62), (1.12, 0.95, 0.85))
    for d in _directions(rng, int(rng.integers(9, 14))):
        far = np.linalg.norm(d * stretch) * rng.uniform(0.80, 1.05)
        plane = x * d[0] + y * d[1] + z * d[2] - far
        if rng.random() < 0.45:                                           # a hollow chip in place of a flat face
            R = rng.uniform(1.5, 3.2)
            away = far + R - rng.uniform(0.06, 0.18)
            plane = np.maximum(plane, R - np.sqrt((x - d[0] * away) ** 2 + (y - d[1] * away) ** 2 + (z - d[2] * away) ** 2))
        phi = _smax(phi, plane, 0.045)
    phi += 0.035 * _rough(x, y, z, 2.6, int(rng.integers(1e6)), 2)
    return phi, h, reach


def flake(rng):
    """A scale of spice, thin enough to shine like a mirror."""
    x, y, z, h, reach = _axes(60)
    bent = z - rng.uniform(-0.05, 0.05) * x * x - rng.uniform(-0.05, 0.05) * y * y          # flat enough to flash in one go
    phi = np.abs(bent) - 0.09 - 0.05 * x * rng.uniform(-1, 1)                # thicker on one side
    edge = 0.55 * _rough(x, y, 0 * z, 2.1, int(rng.integers(1e6)), 3)          # a torn outline, not a cut one
    n = int(rng.integers(4, 7))
    for k in range(n):
        a = 2 * np.pi * (k + rng.uniform(-0.38, 0.38)) / n
        phi = _smax(phi, x * np.cos(a) + y * np.sin(a) - rng.uniform(0.60, 1.25) + edge, 0.05)
    return phi, h, reach


def shapes(seed=5):
    """[(name, co, quads)], each of mean radius 1, in the order of FIRST."""
    out = []
    for kind, make in (("quartz", quartz), ("spice", crystal), ("flake", flake)):
        for k in range(KINDS[kind]):
            phi, h, reach = make(np.random.default_rng((seed, len(kind), k)))
            phi = np.ascontiguousarray(phi, dtype=F)
            co, quads = surface(phi, (-reach,) * 3, h)
            co = co - co.mean(0)
            size = np.linalg.norm(co, axis=1).mean()
            out.append((f"{kind.capitalize()}_{k + 1}", (co / size).astype(F), quads))
    return out


# ------------------------------------------------------------ the falling ---
@nb.njit(fastmath=True)
def _ground(base, x, y, x0, y0, step):
    u, v = (x - x0) / step, (y - y0) / step
    i = min(max(int(u), 0), base.shape[1] - 2)
    j = min(max(int(v), 0), base.shape[0] - 2)
    a, b = min(max(u - i, 0.0), 1.0), min(max(v - j, 0.0), 1.0)
    return (base[j, i] * (1 - a) + base[j, i + 1] * a) * (1 - b) + (base[j + 1, i] * (1 - a) + base[j + 1, i + 1] * a) * b


@nb.njit(fastmath=True)
def _rest(x, y, r, floor, co, rad, cell, count, x0, y0, c, room):
    """Height at which a grain dropped at (x, y) first touches something."""
    z = floor + 0.85 * r
    i, j = int((x - x0) / c), int((y - y0) / c)
    ny, nx = count.shape
    for b in range(max(j - 1, 0), min(j + 2, ny)):
        for a in range(max(i - 1, 0), min(i + 2, nx)):
            for q in range(min(count[b, a], room)):
                k = cell[b, a, q]
                dx, dy = co[k, 0] - x, co[k, 1] - y
                s = rad[k] + r
                d = s * s - dx * dx - dy * dy
                if d > 0.0:
                    up = co[k, 2] + np.sqrt(d)
                    if up > z:
                        z = up
    return z


@nb.njit(fastmath=True)
def _settle(base, x0, y0, step, px, py, rad, stuck, travel, seed):
    np.random.seed(seed)
    n = px.size
    co = np.empty((n, 3), np.float32)
    c = 2.05 * rad.max()
    room = 14
    ny = int(base.shape[0] * step / c) + 2
    nx = int(base.shape[1] * step / c) + 2
    cell = np.zeros((ny, nx, room), np.int32)
    count = np.zeros((ny, nx), np.int32)
    for k in range(n):
        x, y, r = px[k], py[k], rad[k]
        if stuck[k]:
            z = _ground(base, x, y, x0, y0, step) + 0.2 * r
        else:
            z = _rest(x, y, r, _ground(base, x, y, x0, y0, step), co, rad, cell, count, x0, y0, c, room)
            s, sx, sy = 0.6 * r, x, y
            for _ in range(40):
                turn = np.random.random() * 6.2831853
                bx, by, bz = x, y, z
                for q in range(6):
                    a = turn + q * 1.04719755
                    tx, ty = x + s * np.cos(a), y + s * np.sin(a)
                    tz = _rest(tx, ty, r, _ground(base, tx, ty, x0, y0, step), co, rad, cell, count, x0, y0, c, room)
                    if tz < bz:
                        bx, by, bz = tx, ty, tz
                if bz < z - 1e-3 * r and (bx - sx) ** 2 + (by - sy) ** 2 < travel * travel:
                    x, y, z = bx, by, bz
                else:
                    s *= 0.5
                    if s < 0.05 * r:
                        break
        co[k, 0], co[k, 1], co[k, 2] = x, y, z
        i, j = min(max(int((x - x0) / c), 0), nx - 1), min(max(int((y - y0) / c), 0), ny - 1)
        cell[j, i, count[j, i] % room] = k          # the oldest ones are buried: forgotten
        count[j, i] += 1
    return co, count


@nb.njit(fastmath=True)
def _in_sight(co, rad, x0, y0, c, shape, depth):
    """False for the grains that lie under several others."""
    top = np.full(shape, -1e9, np.float32)
    for k in range(co.shape[0]):
        i, j = int((co[k, 0] - x0) / c), int((co[k, 1] - y0) / c)
        if 0 <= i < shape[1] and 0 <= j < shape[0]:
            top[j, i] = max(top[j, i], co[k, 2])
    keep = np.zeros(co.shape[0], np.bool_)
    for k in range(co.shape[0]):
        i, j = int((co[k, 0] - x0) / c), int((co[k, 1] - y0) / c)
        if 0 <= i < shape[1] and 0 <= j < shape[0]:
            keep[k] = co[k, 2] > top[j, i] - depth
    return keep


def settle(base, x0, y0, step, where, share, seed=1, layers=2.6, travel=2.4, sizes=None):
    """Covers a relief with grains that rest on one another.

    base          heights (mm), rows along y, one every `step` mm from (x0, y0)
    where(x, y)   which points are wanted (bool)
    share(x, y)   concentration of spice, 0..1
    Returns co, radius, shape (index in shapes()), tone (random 0..1), all culled
    to what can be seen."""
    rng = np.random.default_rng(seed)
    w, d = base.shape[1] * step, base.shape[0] * step
    area = np.pi * SAND_R ** 2
    n = int(w * d / area * (0.62 + 0.80 * layers))
    x, y = x0 + rng.random(n) * w, y0 + rng.random(n) * d
    ok = where(x, y)
    x, y = x[ok], y[ok]
    n = x.size
    c = np.clip(share(x, y), 0, 1)
    u = rng.random(n)
    spice = u < c
    thin = spice & (rng.random(n) < 0.21) | (rng.random(n) < 0.007)
    r = np.where(thin, FLAKE_R, np.where(spice, SPICE_R, SAND_R)) * np.exp(rng.normal(0, 0.24, n))
    r = np.clip(r, 0.09, 0.38)
    stuck = np.arange(n) < n * 0.62 / (0.62 + 0.80 * layers)
    co, _ = _settle(base.astype(F), x0, y0, step, x, y, r, stuck, travel, seed)
    cell = 2.0 * SAND_R * 1.6
    keep = _in_sight(co, r.astype(F), x0, y0, cell, (int(d / cell) + 1, int(w / cell) + 1), 2.5 * SAND_R * 1.7)
    shape = np.where(thin, FIRST["flake"] + rng.integers(0, KINDS["flake"], n),
                     np.where(spice, FIRST["spice"] + rng.integers(0, KINDS["spice"], n), rng.integers(0, KINDS["quartz"], n)))
    return dict(co=co[keep], radius=r[keep].astype(F), shape=shape[keep].astype(np.int32), tone=rng.random(n)[keep].astype(F))


# ------------------------------------------------------------- the ground ---
@nb.njit(parallel=True, fastmath=True)
def _fbm2(x, y, seed, octaves):
    out = np.empty(x.size, np.float32)
    for k in nb.prange(x.size):
        out[k] = fbm(x[k], y[k], 3.7, seed, octaves)
    return out


def _step(v, a, b):
    t = np.clip((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


class Ground:
    """The simulated ripples of the desert around one spot, and the spice on them.

    The wind drops the spice where it slackens: over the brink of the ripples and
    down their sheltered side. Seen from further away it runs in veins, a few
    metres long, and the richest of them starts at the spot itself."""

    def __init__(self, spot=(706, 548), seed=4):
        m = json.loads((TERRAIN / "ripples_height.json").read_text())
        tile = np.asarray(Image.open(TERRAIN / "ripples_height.png")).astype(F) / 65535 * m["range_m"] * 1000
        self.px = m["tile_m"] * 1000 / tile.shape[0]
        self.spot, self.seed = spot, seed
        self.tile = tile - gaussian_filter(tile, 14, mode="wrap")
        lee = np.roll(self.tile, 3, 1) - np.roll(self.tile, -3, 1)          # falls away downwind
        self.lee = gaussian_filter(lee, 1.0, mode="wrap") / 3.0
        self.mean = float(tile.mean())

    def _read(self, grid, x, y):
        u = self.spot[0] + np.asarray(x) / self.px
        v = self.spot[1] - np.asarray(y) / self.px                            # row 0 is north
        return map_coordinates(grid, [np.ravel(v), np.ravel(u)], order=3, mode="grid-wrap").reshape(np.shape(x)).astype(F)

    def height(self, x, y):
        return self._read(self.tile, x, y)

    def share(self, x, y):
        """Concentration of spice, 0..1."""
        shape = np.shape(x)
        x, y = np.ravel(x).astype(F), np.ravel(y).astype(F)
        bend = 420 * (_fbm2(x / 700, y / 700, self.seed + 7, 3) - 0.5)
        warp = 60 * (_fbm2(x / 110, y / 110, self.seed + 9, 3) - 0.5)
        ridge = np.abs(2 * _fbm2((x + bend + warp) / 1500, (y - bend - warp) / 760, self.seed, 2) - 1)      # 0 along a winding line
        vein = _step(ridge, 0.42, 0.04) * _step(_fbm2(x / 900, y / 900, self.seed + 3, 2), 0.30, 0.55)
        line = 20 + 150 * (_fbm2(y / 420, 0 * y, self.seed + 5, 2) - _fbm2(0 * y[:1], 0 * y[:1], self.seed + 5, 2)[0]) + 0.05 * y
        wide = np.where(y > 0, 40 + 0.13 * y, 40)
        own = np.exp(-((x - line + 0.9 * warp) / wide) ** 2) * _step(y + 1.4 * warp, -95, -25) * _step(y, 6000, 2500)
        vein = np.maximum(vein * _step(np.hypot(x, y), 200, 900), own)
        thread = _fbm2((x + 0.4 * warp) / 42, (y + 0.6 * warp) / 15, self.seed + 1, 4)     # drawn out along the wind
        fine = _fbm2(x / 5.0, y / 3.2, self.seed + 2, 2)
        lee = _step(self._read(self.lee, x, y), -0.05, 0.85)
        top = _step(self._read(self.tile, x, y), 0.2, 2.6)
        rest = np.clip(0.24 + 0.66 * lee + 0.26 * top, 0, 1)                          # sheltered side, then the brink
        s = vein * rest * (0.42 + 1.15 * (thread - 0.12)) * (0.72 + 0.56 * fine)
        return np.clip(0.025 + 0.95 * s, 0, 0.86).reshape(shape).astype(F)


# --------------------------------------------------------------- the wind ---
def flights(ground, where, n, seed=2, wind=4.2, slack=0.30, floor=0.0):
    """Hops of grains lifted by the wind, near a place.

    Every grain leaves the ground at `start`, with `speed` (m/s), and flies
    `life` seconds before it lands; `period` is the time between two hops of the
    same grain. Drag pulls it towards the speed of the wind, which weakens near
    the ground. Between those moments its position has a closed form (see
    `flown`), so that Blender and the web page can compute it at any instant."""
    rng = np.random.default_rng(seed)
    x, y = where(rng, n)
    z = ground.height(x, y) + floor
    up = np.minimum(rng.gamma(2.6, 0.16, n), 1.25)                                  # m/s, most hops are low
    on = np.clip(up * rng.normal(0.75, 0.30, n), 0.05, 1.2)
    speed = np.stack([on, rng.normal(0, 0.10, n), up], 1)
    share = np.clip(ground.share(x, y) * 1.5 + 0.18, 0, 0.85)
    spice = rng.random(n) < share
    thin = spice & (rng.random(n) < 0.34)
    r = np.where(thin, FLAKE_R, np.where(spice, SPICE_R, SAND_R)) * np.exp(rng.normal(-0.10, 0.22, n))
    drag = np.where(thin, 0.12, 0.26) * (r / 0.22)                               # seconds to follow the wind
    breeze = wind * np.clip(0.30 + 0.16 * up / 0.4, 0.2, 0.75)                      # felt during the hop
    t = np.linspace(0, 0.6, 1201)
    life = np.empty(n)
    for a in range(0, n, 2000):                                                       # until it meets the ground again
        b = slice(a, a + 2000)
        p = flown(np.stack([x, y, z], 1)[b, None], speed[b, None], breeze[b, None], drag[b, None], t[None])
        g = ground.height(p[..., 0], p[..., 1]) + floor
        below = (p[..., 2] < g) & (t > 0.004)
        life[b] = np.where(below.any(1), t[below.argmax(1)], t[-1])
    return dict(start=np.stack([x, y, z], 1).astype(F), speed=speed.astype(F), breeze=breeze.astype(F), drag=drag.astype(F),
                life=life.astype(F), period=(life + slack * rng.random(n)).astype(F), phase=rng.random(n).astype(F),
                radius=r.astype(F), tone=rng.random(n).astype(F),
                shape=np.where(thin, FIRST["flake"] + rng.integers(0, KINDS["flake"], n),
                               np.where(spice, FIRST["spice"] + rng.integers(0, KINDS["spice"], n), rng.integers(0, KINDS["quartz"], n))).astype(np.int32))


def flown(start, speed, breeze, drag, t):
    """Where the grains are t seconds after they left the ground (mm)."""
    k = 1000 * drag * (1 - np.exp(-t / drag))
    fall = 9.81 * drag
    x = start[..., 0] + 1000 * breeze * t + (speed[..., 0] - breeze) * k
    y = start[..., 1] + speed[..., 1] * k
    z = start[..., 2] - 1000 * fall * t + (speed[..., 2] + fall) * k
    return np.stack(np.broadcast_arrays(x, y, z), -1)
