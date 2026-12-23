"""Two real deserts, laid on Arrakis.

Dunes invented one by one look invented: their crests cross without reason. In a
real sand sea the crests follow one another, bend together and end where another
one takes over. So the relief is measured, not drawn (see fetch_real_dunes.py):

- `near_dunes`: Great Sand Dunes, Colorado, one height a metre. It fills the
  country the visitor walks and flies over.
- `far_dunes`: the giant chains of Liwa, in the Empty Quarter, with flat pans
  between them, out to the horizon.

Both keep their true slopes. The wind blows towards +X in both, as in the rest of the desert.
"""
from __future__ import annotations

import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

from world_noise import fbm, smoothstep

CACHE = Path(__file__).resolve().parents[2] / "cache"

# Great Sand Dunes: half as large again as in life, in every direction (so the slopes stay true): the field then
# covers all the land the visitor sees up close, with fewer and grander dunes, as Arrakis asks
SCALE = 1.55
CENTRE = (451650.0, 4180900.0)                    # what stands at (0, 0) of Arrakis: metres, UTM 13 north
TILT = 0.30                                       # share of the slow rise of the whole field that is kept
# the outline of the sand, kilometres
FIELD = [(448.3, 4185.6), (449.5, 4186.3), (451.0, 4186.0), (452.0, 4185.4), (452.6, 4184.8), (454.2, 4184.4),
         (454.95, 4183.2), (455.15, 4181.5), (455.15, 4180.2), (454.9, 4179.0), (454.2, 4178.0), (453.0, 4177.3),
         (452.2, 4176.8), (451.0, 4175.9), (450.0, 4175.6), (449.1, 4176.6), (448.2, 4177.4), (448.0, 4179.0),
         (448.5, 4180.5), (448.8, 4182.0), (448.3, 4184.0)]
EDGE = 1100.0                                     # metres over which it gives way to the other desert

# Liwa: turned so that its wind blows like ours
PLACE, TURN = (22.45, 54.25), 80.0                # latitude and longitude at (0, 0); degrees


def _read(field, rows, cols, order):
    out = ndimage.map_coordinates(field, [rows.ravel(), cols.ravel()], order=order, mode="nearest", output=np.float32)
    return out.reshape(rows.shape)


def _calm(h, s, much=0.8):
    """Lowers the small dunes that crowd the hollows, so that the great crests read at a glance; leaves those crests as they are."""
    k = 4
    n, m = h.shape[0] // k, h.shape[1] // k
    low = h[:n * k, :m * k].reshape(n, k, m, k).mean(axis=(1, 3))
    size = k * s
    broad = ndimage.gaussian_filter(low, 38.0 / size)
    around = int(330.0 / size)
    floor = ndimage.gaussian_filter(ndimage.minimum_filter(broad, around), 80.0 / size)
    top = ndimage.gaussian_filter(ndimage.maximum_filter(broad, around), 80.0 / size)
    where = np.maximum((low - floor) / np.maximum(top - floor, 14.0), 0.0)
    where = ndimage.gaussian_filter(ndimage.maximum_filter(where, 5), 14.0 / size)
    less = much * smoothstep(0.80, 0.42, where).astype(np.float32)
    rows, cols = np.meshgrid((np.arange(h.shape[0], dtype=np.float32) + 0.5) / k - 0.5, (np.arange(h.shape[1], dtype=np.float32) + 0.5) / k - 0.5, indexing="ij")
    return h - (h - _read(broad, rows, cols, 1)) * _read(less, rows, cols, 1)


def _whole(small, shape):
    """A picture kept at one point in four, back at its full size."""
    rows, cols = np.meshgrid(np.arange(shape[0], dtype=np.float32) / 4, np.arange(shape[1], dtype=np.float32) / 4, indexing="ij")
    return _read(small, rows, cols, 1)


def near_dunes(x, y, step):
    """(height of the dunes above the ground between them, slow rise of the ground, 0..1 share of this desert)."""
    src = np.load(CACHE / "real_sand_dunes.npz")
    s, west, north = float(src["step"]), float(src["west"]), float(src["north"])
    h = src["height_cm"].astype(np.float32) / 100.0 + float(src["low"])
    # nothing finer than the grid asked for; the laser also saw footprints and tufts of grass
    h = ndimage.gaussian_filter(h, max(step / SCALE / s * 0.45, 0.75))
    k = round(24.0 / s)
    n, m = h.shape[0] // k, h.shape[1] // k
    small = h[:n * k, :m * k].reshape(n, k, m, k).min(axis=(1, 3))
    size = k * s
    ground = ndimage.gaussian_filter(ndimage.minimum_filter(small, int(620 / size)), 420 / size)
    e, r = CENTRE[0] + x / SCALE, CENTRE[1] + y / SCALE
    rows, cols = (north - r) / s - 0.5, (e - west) / s - 0.5
    gr, gc = (rows + 0.5) / k - 0.5, (cols + 0.5) / k - 0.5
    slow = _read(ground, gr, gc, 1)
    h = _calm(h, s)
    dunes = np.maximum(_read(h, rows, cols, 3 if step < 4 else 1) - slow, 0.0) * SCALE
    mask = Image.new("L", (m, n))
    ImageDraw.Draw(mask).polygon([((a * 1000 - west) / size, (north - b * 1000) / size) for a, b in FIELD], fill=255)
    edge = ndimage.distance_transform_edt(np.asarray(mask) > 0) - ndimage.distance_transform_edt(np.asarray(mask) == 0)
    edge = _read(ndimage.gaussian_filter(edge.astype(np.float32), 5.0), gr, gc, 1) * size * SCALE + 900.0 * fbm(x, y, 2100.0, 4, seed=211)
    return dunes, (slow - 2370.0) * SCALE * TILT, smoothstep(-0.35 * EDGE, 0.65 * EDGE, edge)


def far_dunes(x, y, step):
    """Height above the pans that lie between the giant chains."""
    src = np.load(CACHE / "real_liwa.npz")
    h, per, lat, lon = src["height"], float(src["per_degree"]), float(src["north"]), float(src["west"])
    a = math.radians(TURN)
    east, up = x * math.cos(a) + y * math.sin(a), -x * math.sin(a) + y * math.cos(a)
    rows = (lat - PLACE[0] - up / 110740.0) * per - 0.5
    cols = (PLACE[1] + east / (111320.0 * math.cos(math.radians(PLACE[0]))) - lon) * per - 0.5
    # the backs of the giants are crowded with small dunes that a height every 30 m only shows as lumps: three quarters
    # of them go; the great slip faces and their brinks stay
    broad = ndimage.gaussian_filter(h, 2.0)
    gy, gx = np.gradient(broad, 30.0)
    great = ndimage.gaussian_filter(smoothstep(0.13, 0.27, np.hypot(gx, gy)).astype(np.float32), 0.8)
    h = broad + (h - broad) * (0.25 + 0.75 * great)
    pans = ndimage.gaussian_filter(ndimage.percentile_filter(h[::4, ::4], 8, 25), 12)
    # people live there: a road or a bank of earth across a pan is thinner than any dune
    flat = smoothstep(16.0, 6.0, broad - _whole(pans, h.shape)).astype(np.float32)
    h = h + (ndimage.median_filter(broad, 9) - h) * flat
    out = _read(h, rows, cols, 3) - _read(pans, rows / 4, cols / 4, 1)
    # seen from space a crest is a little blunt: give it back its edge (the avalanche then sets the slip faces)
    # only what stands out is raised, or a trench would open at the foot of the dunes
    out = out + 0.9 * np.maximum(out - ndimage.gaussian_filter(out, 34.0 / step), 0.0)
    return np.maximum(out, -2.0)
