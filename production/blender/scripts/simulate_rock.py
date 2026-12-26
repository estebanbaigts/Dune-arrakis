"""The six stones of OCRANE, worn by the wind (see lib/rock.py).

    python production/blender/scripts/simulate_rock.py [--only 3] [--voxel 0.25]

Each letter starts as a slab of bedded sandstone cut along the outline of
Ibarra Real Nova Bold, then weathers in a volume. Writes cache/rock/letter_N.npz
(surface, open sky, bedding), read by build_letters.py. The cache is not kept in
the repository: this script rebuilds it.
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as ndi

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import rock  # noqa: E402

ROOT = HERE.parent
FONT = ROOT / "assets" / "fonts" / "IbarraRealNova-Bold-latin.ttf"
CACHE = ROOT / "cache" / "rock"
WORD = "OCRANE"
CAP = 110.0             # metres from foot to top
DEPTH = 26.0            # thickness of the slabs
SWELL = 1.7             # metres added around the thick strokes: what the wind will take back
SAND = 9.7              # mean level of the sand on the stones, metres
ROOTS = 13.5            # metres of rock under the foot: the dunes fall away under some of them
DEEP = 32.0             # the same for the raised letters (RAISED), which the site stands higher on the slope
GATE = 3                # the A under which one walks
# O, C and E end in a thin stroke that lies on the ground: under the sand, the E would read F. They stand on a base of rock, that much higher, metres,
# and are drawn that much shorter: all the tops stay in line
RAISED = {"O": 9.6, "C": 9.6, "E": 8.4}
STRATA = dict(seed=7)
# finer where one comes close: the gate, then its two neighbours
VOXELS = [0.4, 0.36, 0.28, 0.21, 0.28, 0.36]


def roots(ch):
    return DEEP if ch in RAISED else ROOTS


def outline(ch, h, margin=5.0):
    """Signed distance to the outline of a letter in its own plane, metres
    (negative inside), centred across, foot at 0, going on straight down into
    the ground. Returns it with its origin."""
    px = min(h / 2, 0.14)
    probe = ImageFont.truetype(str(FONT), 1000)
    x0, y0, x1, y1 = probe.getbbox("I", anchor="ls")
    font = ImageFont.truetype(str(FONT), CAP / px / ((y1 - y0) / 1000))
    x0, y0, x1, y1 = font.getbbox(ch, anchor="ls")
    pad, low = int(margin / px) + 8, int(roots(ch) / px)
    im = Image.new("L", (x1 - x0 + 2 * pad, y1 - y0 + 2 * pad + low), 0)
    ImageDraw.Draw(im).text((pad - x0, pad - y0), ch, font=font, fill=255, anchor="ls")
    ink = np.array(im)[::-1] > 127              # rows go up
    foot = low + pad + y1                       # row of the base line, from the bottom
    up = RAISED.get(ch, 0.0)
    if up:
        rows = np.arange(ink.shape[0])
        ink = ink[np.clip(np.round(foot + ((rows - foot) * px - up) * CAP / (CAP - up) / px).astype(int), 0, len(rows) - 1)]
    base = foot + int((up + 1.4) / px)
    ink[:base] = ink[base]
    d = (ndi.distance_transform_edt(~ink) - ndi.distance_transform_edt(ink)) * px
    return d.astype(np.float32), px, (-(ink.shape[1] / 2) * px, -foot * px)


def thickness(d2, px):
    """Half width of the stroke at each point (radius of the largest disc holding it)."""
    s = max(1, int(round(0.6 / px)))
    r = np.maximum(-d2[::s, ::s], 0.0)
    out = r.copy()
    ys, xs = np.nonzero((r > 0.3) & (r >= ndi.maximum_filter(r, 3) - 0.15))
    step = px * s
    for y, x in zip(ys, xs):
        a = r[y, x]
        n = int(np.ceil((a + 1.0) / step))
        v, u = np.ogrid[max(y - n, 0):y + n + 1, max(x - n, 0):x + n + 1]
        w = out[max(y - n, 0):y + n + 1, max(x - n, 0):x + n + 1]
        np.maximum(w, np.where((v - y) ** 2 + (u - x) ** 2 <= ((a + 1.0) / step) ** 2, a, 0), out=w)
    return out, step


def slab(index, h):
    d2, px, at = outline(WORD[index], h)
    half, step = thickness(d2, px)
    x0, z0 = at
    w, t = d2.shape[1] * px, d2.shape[0] * px
    ox, oz = x0 + 1.5, -roots(WORD[index]) - 1.0
    nx, nz = int((w - 3.0) / h), int((z0 + t - 1.5 - oz) / h)
    ny = int((DEPTH + 9.0) / h)
    oy = -0.5 * (ny - 1) * h
    z, x = np.meshgrid(oz + np.arange(nz) * h, ox + np.arange(nx) * h, indexing="ij")
    at2 = lambda a, s: ndi.map_coordinates(a, [(z - z0) / s - 0.5, (x - x0) / s - 0.5], order=1, mode="nearest").astype(np.float32)
    # under the foot, a little wider with depth. It has no underside: the wind
    # would hollow it from below
    root = 0.10 * np.maximum(1.4 - z, 0.0)
    stroke = at2(half, step)
    swell = np.clip(0.30 * stroke + 0.2, 0.7, SWELL)
    flat = at2(d2, px) - swell - root
    y = oy + np.arange(ny) * h
    # the slab leans and swells a little: no face is a plane
    bump = lambda s: np.array([[rock.fbm(a * 0.030 + 40.0 * index, b * 0.030, 3.7, s, 3) - 0.5 for a in x[0, ::8]] for b in z[::8, 0]], np.float32)
    big = lambda a: ndi.zoom(a, (nz / a.shape[0], nx / a.shape[1]), order=1)[:nz, :nx]
    front, back = big(bump(61)), big(bump(62))
    grow = 0.5 * DEPTH * (1.07 - 0.16 * np.clip(z / CAP, 0, 1)) + 1.2 + root
    phi = np.empty((nz, ny, nx), np.float32)
    r, room = 1.6, -oy - 1.2                        # a face outside the grid would be a hole in the stone
    front, back = np.minimum(grow + 6.5 * front, room), np.minimum(grow + 6.5 * back, room)
    for j, yy in enumerate(y):
        side = np.where(yy > 0, yy - back, -yy - front)
        a, b = flat + r, side + r
        phi[:, j] = np.hypot(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - r
    return phi, np.array([ox, oy, oz], np.float32), stroke + swell


def stone(index, h, years, quiet=False):
    t0 = time.time()
    say = (lambda *a: None) if quiet else (lambda *a: print(*a, flush=True))
    phi, origin, stroke = slab(index, h)
    strata = rock.Strata(**STRATA)
    half_width = 0.5 * phi.shape[2] * h
    cracks = rock.joints(index + 1, half_width, (max(2, int(half_width / 9)), 2))
    # thin strokes lose less, or the letter falls
    limit = np.clip(0.42 * stroke, 0.8, 7.0).astype(np.float32)
    scars = rock.shells(index + 1, half_width, 0.5 * DEPTH + 1.0, 9)
    phi = rock.broken(phi, origin, h, index + 1, strata.lo, strata.STEP, strata.group, cracks, scars, limit, 0.2, 0.7, 2.6)
    phi = rock.tidy(phi, h, 8)
    tough = rock.toughness(phi, origin, h, 7.5, index + 1, strata.lo, strata.STEP, strata.hard, strata.slant, strata.pits, strata.base, strata.pitch, cracks)
    # flying grains stay low: they undercut the foot, just above the sand
    z = origin[2] + np.arange(phi.shape[0]) * h
    drive = (1.0 + 0.9 * np.exp(-(((z - 13.0) / 5.5) ** 2))).astype(np.float32)
    say(f"{WORD[index]} {index}: {phi.shape} cells, ready in {time.time() - t0:.0f} s")
    phi = rock.weather(phi, tough, limit, drive, h, years, log=say)
    # last breaks, still fresh: thin plates gone from between finer joints
    finer = rock.joints(index + 41, half_width, (max(4, int(half_width / 4)), 5))
    small = rock.shells(index + 41, half_width, 0.5 * DEPTH - 0.6, 14, size=(3.0, 8.0), bite=(0.5, 1.6))
    phi = rock.broken(phi, origin, h, index + 41, strata.lo, strata.STEP, strata.single, finer, small, limit, 0.17, 0.25, 0.75)
    phi = rock.weather(rock.tidy(phi, h, 8), tough, limit, drive, h, 0.13 * years, fine=0.35, wide=1.0, log=say)
    # what the wind has cut off falls and is gone
    lab, n = ndi.label(phi < 0)
    if n > 1:
        size = np.bincount(lab.ravel())
        size[0] = 0
        keep = lab == size.argmax()
        phi = np.where((phi < 0) & ~keep, 0.5 * h, phi)
        say(f"  {n - 1} loose pieces gone, {100 * (1 - size.max() / size.sum()):.2f} % of the rock")
    del lab
    walls = phi[:, [0, -1]], phi[:, :, [0, -1]], phi[-1:]
    if min(w.min() for w in walls) < 0:
        raise SystemExit(f"{WORD[index]} {index}: the stone touches the edge of its grid")
    co, quads = rock.surface(phi, origin, h)
    normal, open_, bed = rock.dress(co, phi, origin, h, rock.sphere(96), 34.0, strata.lo, strata.STEP, strata.hard)
    say(f"  {len(co)} points, {len(quads)} faces, open sky {open_.min():.2f}..{open_.max():.2f}, {time.time() - t0:.0f} s")
    ground = rock.around(phi, origin, h, SAND)
    return dict(co=co, quads=quads, normal=normal, open=open_, bed=bed, voxel=h, ground=ground)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--only", type=int, nargs="*", default=list(range(len(WORD))))
    ap.add_argument("--voxel", type=float, default=0.0, help="same cell size for all, metres (a draft: 0.5)")
    ap.add_argument("--years", type=float, default=1.15, help="metres lost by an ordinary flat face")
    ap.add_argument("--out", type=Path, default=CACHE)
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    for i in a.only:
        s = stone(i, a.voxel or VOXELS[i], a.years)
        np.savez(a.out / f"letter_{i}.npz", **s)
    st = rock.Strata(**STRATA)
    np.savez(a.out / "strata.npz", lo=st.lo, step=st.STEP, hard=st.hard, colour=st.colour, skin=st.skin)


if __name__ == "__main__":
    main()
