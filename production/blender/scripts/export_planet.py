"""What the browser needs of the planet: its relief, its colours, its storms, and the seven regions in the light of their pictures.

    python export_planet.py [globe] [regions] [--only erg,pole]      writes to exports/planet/

globe     relief.bin, relief_light.bin    heights over the six faces of a cube at equal angles (lib/planet.py), 1024 and 512 cells a side: steps of STEP metres, each cell less the
                                          one before it on its row, low bytes then high bytes, gzip
          colour_0..5.webp (and _light)   colour of the ground, sRGB, 2048 and 1024
          dust.webp                       how thick the dust of the storms is: the six faces, three by two
regions   <name>.webp (and _light)        the ground of a region as its sun lights it, shadows drawn, 3072 and 2048; north at the top
          <name>.bin                      its heights, 512 cells a side, written as the relief is
          planet.json                     where everything is, and what must be written on the site
"""
from __future__ import annotations

import argparse
import gzip
import json
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402
from numba import njit, prange  # noqa: E402
from PIL import Image  # noqa: E402
from scipy.ndimage import gaussian_filter, zoom  # noqa: E402

import build_planet as B  # noqa: E402
import planet as G  # noqa: E402
import simulate_region as S  # noqa: E402

OUT, CACHE = HERE.parent / "exports" / "planet", HERE.parent / "cache" / "planet"
STEP, LOW, FULL, DUST = 4.0, -6.0, 8.0, 5.0                # metres in a step; km that a height of zero stands for; how many times too high the globe is; thickest dust
NAMES = dict(
    erg=("Le grand erg", "The great erg", "Dunes géantes en croissants, sol sombre entre elles", "arrivée, ornithoptère"),
    arena=("L'arène du ver", "The worm's arena", "Plaine d'épice de forme irrégulière, bordée de dunes", "ver des sables"),
    spice=("Les champs d'épice", "The spice fields", "Longs cordons de sable, épice retenue dans les couloirs", "moissonneuse, épice"),
    mesa=("La falaise du Sietch", "The cliffs of the sietch", "Plateaux de roche, vallées remplies de sable", "Sietch, Fremen"),
    wall=("Le rempart du nord", "The northern wall", "Barrière de roche creusée de canyons", ""),
    gorges=("Les gorges", "The gorges", "Deux parois face à face, le fond rempli de sable", ""),
    pole=("Le pôle", "The pole", "Glace, dunes posées dessus", ""),
)
CREDIT = ("Produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.")


def srgb(v):
    v = np.clip(v, 0, 1)
    return (np.where(v < 0.0031308, 12.92 * v, 1.055 * np.maximum(v, 1e-9) ** (1 / 2.4) - 0.055) * 255 + 0.5).astype(np.uint8)


def half(v):
    """Two by two cells in one."""
    return v.reshape(v.shape[0], v.shape[1] // 2, 2, v.shape[2] // 2, 2, -1).mean((2, 4)).squeeze(-1) if v.ndim == 3 else v.reshape(v.shape[0], v.shape[1] // 2, 2, v.shape[2] // 2, 2, v.shape[3]).mean((2, 4))


def heights(file, h):
    """Rows of heights (km), packed."""
    q = np.round((h - LOW) * 1000 / STEP).astype(np.int32)
    assert q.min() >= 0 and q.max() < 32768
    d = np.diff(q, axis=-1, prepend=0).astype(np.int16).astype("<u2").ravel()
    raw = (d & 255).astype(np.uint8).tobytes() + (d >> 8).astype(np.uint8).tobytes()
    file.write_bytes(gzip.compress(raw, 9, mtime=0))
    print(file.name, f"{file.stat().st_size / 1e6:.2f} MB", flush=True)


def picture(file, v, quality):
    Image.fromarray(v).save(file, quality=quality, method=6)
    print(file.name, f"{file.stat().st_size / 1e6:.2f} MB", flush=True)


def globe():
    m, q = np.load(CACHE / "relief.npz"), np.load(CACHE / "paint.npz")
    n = int(m["n"])
    h = (m["level"] + 0.022 * q["fine"].astype(np.float32) * np.clip(m["sand"] / 0.6, 0, 1)).reshape(6, n, n)      # as shape() of build_planet.py
    a = half(h)
    heights(OUT / "relief.bin", a)
    heights(OUT / "relief_light.bin", half(a))
    col = q["colour"].astype(np.float32).reshape(6, n, n, 3)
    # what the heights of the browser are too coarse to show: hollows a little darker, crests a little lighter
    for f in range(6):
        fine = h[f] - gaussian_filter(h[f], 2.2)
        c = col[f] * np.clip(1 + 1.6 * fine, 0.72, 1.22)[..., None]
        picture(OUT / f"colour_{f}.webp", srgb(c), 93)
        picture(OUT / f"colour_{f}_light.webp", srgb(half(c[None])[0]), 90)
    T = np.load(CACHE / "storms.npz")
    d = half(T["thick"].reshape(6, int(T["n"]), int(T["n"])))
    d = (np.sqrt(np.clip(d / DUST, 0, 1)) * 255 + 0.5).astype(np.uint8)
    picture(OUT / "dust.webp", np.concatenate([np.concatenate(d[:3], 1), np.concatenate(d[3:], 1)]), 90)


@njit(cache=True, parallel=True)
def sunlit(h, cell, E, N, U, soft):
    """How much of the sun every cell sees. h: heights, as high as they are drawn (km); E, N, U: the sun, along the east, the north and straight up of each cell."""
    n = h.shape[0]
    out, top = np.ones((n, n), np.float32), h.max()
    for i in prange(n):
        for j in range(n):
            u, flat = U[i, j], np.sqrt(E[i, j] ** 2 + N[i, j] ** 2)
            up, de, dn = u / flat, E[i, j] / flat, N[i, j] / flat
            s, k = 1.2, 1.0
            while True:
                y, x = i - dn * s, j + de * s
                z = h[i, j] + s * cell * up
                if z > top or x < 0 or y < 0 or x >= n - 1 or y >= n - 1:
                    break
                a, b = int(y), int(x)
                p, q = y - a, x - b
                g = (h[a, b] * (1 - q) + h[a, b + 1] * q) * (1 - p) + (h[a + 1, b] * (1 - q) + h[a + 1, b + 1] * q) * p
                k = min(k, 0.5 + (z - g) / (s * cell * soft))
                if k <= 0:
                    k = 0.0
                    break
                s += 1.0 if s < 40 else 1.0 + (s - 40) * 0.03
            out[i, j] = k
    return out


def region(name):
    t, z = time.time(), np.load(CACHE / f"region_{name}.npz")
    n, wide, shot = int(z["n"]), float(z["wide"]), B.seen_from(name)
    h, cell = z["level"] * shot["tall"], wide / n
    P = S.grid(name, n).astype(np.float64)
    c, e, u = S.frame(name)
    sun = shot["sun"]
    E = e - P * (P @ e)[:, None]                                                              # the rows of a region follow e and u, not the parallels
    E /= np.linalg.norm(E, axis=1, keepdims=True)
    N = np.cross(P, E)
    se, sn, su = ((v @ sun).reshape(n, n).astype(np.float32) for v in (E, N, P))
    gy, gx = np.gradient(h, cell)
    face = np.clip((se * -gx + sn * gy + su) / np.sqrt(1 + gx ** 2 + gy ** 2), 0, None)
    seen = sunlit(h.astype(np.float32), cell, se, sn, su, 0.0093 * 2)
    open_ = np.clip(1 - 1.4 * (gaussian_filter(h, 2.0 / cell) - h), 0.35, 1.1)
    light = (face * seen)[..., None] + np.float32([0.075, 0.062, 0.050]) * open_[..., None]
    v = z["colour"].astype(np.float32) * light
    picture(OUT / f"{name}.webp", srgb(v), 82)
    picture(OUT / f"{name}_light.webp", srgb(zoom(v, (2 / 3, 2 / 3, 1), order=1, grid_mode=True, mode='nearest')), 84)
    heights(OUT / f"{name}.bin", z["level"].reshape(512, n // 512, 512, n // 512).mean((1, 3)))
    print(name, f"{time.time() - t:.0f} s", flush=True)


def table():
    out = dict(radius=6000, step=STEP, low=LOW, tall=FULL, dust=DUST, storm=dict(at=B.STORM[0], reach=B.STORM[1]), credits=[CREDIT], regions={})
    for k, (fr, en, what, holds) in NAMES.items():
        s, r = B.seen_from(k), S.REGIONS[k]
        c, e, u = S.frame(k)
        out["regions"][k] = dict(fr=fr, en=en, about=what, holds=holds, lat=r["at"][0], lon=r["at"][1], wide=r["wide"], tall=s["tall"], thin=s["thin"], stops=s["stops"], lens=s["lens"],
                                 **{a: [round(float(x), 6) for x in v] for a, v in dict(middle=c, east=e, north=u, eye=s["eye"], to=s["to"], sun=s["sun"]).items()})
    (OUT / "planet.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("what", nargs="*", default=["globe", "regions"])
    p.add_argument("--only", default=",".join(NAMES))
    a = p.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    table()
    if "globe" in a.what:
        globe()
    if "regions" in a.what:
        for k in a.only.split(","):
            region(k)
