"""Stage 2 of the desert: compose the Arrakis erg heightfield.

    python production/blender/scripts/generate_dunes.py [--quick] [--part hero|far]

Inputs : production/blender/cache/real_{sand_dunes,liwa}.npz   (fetch_real_dunes.py)
         production/blender/cache/sim_{transverse,linear,barchan}.npy (simulate_dune_fields.py)
Outputs: production/blender/textures/terrain/
           erg_hero_height.png (16-bit) + .json, erg_far_height.png (16-bit) + .json
           erg_hero_masks.png  (R sand depth, G bare ground, B spice)
           erg_hero_relief.png (R crest, G trough, B slip face)
         production/blender/renders/steps/01_heightfield_hillshade.png

  1. two real deserts, measured from the air and from space
  2. the worm's arena: a flat plain in a ring of great dunes
  3. avalanche: every slope settles at the angle of repose
  4. the first relief of the erg, kept around the title's stones and the craft
Everything is evaluated from world coordinates, so the far field and the hero
terrain agree where they overlap.
"""
from __future__ import annotations

import json
import math
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import arrakis_layout as L  # noqa: E402
import dune_ridges as ridges  # noqa: E402
import real_dunes as real  # noqa: E402
from terrain_ops import hillshade, slope_deg, thermal_relax  # noqa: E402
from world_noise import fbm, smoothstep  # noqa: E402

ROOT = HERE.parent
CACHE = ROOT / "cache"
OUT = ROOT / "textures" / "terrain"
STEPS = ROOT / "renders" / "steps"
SIM_CELL = 8.0
SIM_N = 512
PANS = 12.0                                        # height of the flat ground between the giant chains


# ----------------------------------------------------------------- sim sampling
def load_sim(name: str, sigma_cells: float = 0.8) -> np.ndarray:
    h = np.load(CACHE / f"sim_{name}.npy").astype(np.float32)
    # The slab model is quantised to 2.6 m steps and its crest lines carry
    # cell-scale wiggles. Smooth strongly ALONG the crests (y, across the wind)
    # and lightly across them (x): crest lines become clean sinuous curves while
    # the stoss / brink / slip-face profile keeps its sharpness.
    return ndimage.gaussian_filter(h, (sigma_cells * 3.2, sigma_cells), mode="wrap")


def sample_periodic(tile, x, y, offset=(0.0, 0.0), rotate_deg=0.0):
    """Sample a periodic sim tile at world coordinates (cubic B-spline)."""
    if rotate_deg:
        a = math.radians(rotate_deg)
        x, y = x * math.cos(a) - y * math.sin(a), x * math.sin(a) + y * math.cos(a)
    cols = (x + offset[0]) / SIM_CELL
    rows = (y + offset[1]) / SIM_CELL
    coeffs = ndimage.spline_filter(tile, order=3, mode="grid-wrap")
    out = ndimage.map_coordinates(
        coeffs, [rows.ravel(), cols.ravel()], order=3, mode="grid-wrap", prefilter=False
    )
    return out.reshape(x.shape).astype(np.float32)


# ------------------------------------------------------------------- composer
def smax(a, b, k):
    """Polynomial smooth maximum: crests that meet blend over k metres."""
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def first_erg(x, y, wx, wy, sims):
    """The dunes of the first version of the erg: still there around the arrival (L.KEPT)."""
    u = (x + wx) / (L.HERO_EXTENT * 0.5)
    v = (y + wy) / (L.HERO_EXTENT * 0.5)
    m_lin = smoothstep(0.0, 0.7, (v - 0.35) * 2.2)
    m_bar = smoothstep(0.0, 0.7, ((u - 0.25) - (v + 0.1) * 0.9) * 2.0) * (1 - m_lin)
    m_tra = np.clip(1.0 - m_lin - m_bar, 0, 1)
    tra = sample_periodic(sims["transverse"], x, y, offset=(731.0, 1913.0))
    big = 1.75
    tra_big = sample_periodic(sims["transverse"], x / big, y / big, offset=(1311.0, 287.0)) * big
    m_big = smoothstep(0.1, 0.55, fbm(x, y, 3800.0, 3, seed=71) + 0.45 - 0.35 * np.hypot(u + 0.35, v + 0.45))
    tra = smax(tra * (1 - m_big), tra_big * m_big, 6.0)
    lin = sample_periodic(sims["linear"], x, y, offset=(2207.0, 377.0))
    bar = np.maximum(sample_periodic(sims["barchan"], x, y, offset=(1555.0, 2650.0)),
                     sample_periodic(sims["barchan"], x, y, offset=(3100.0, 900.0)) * 0.8)
    return smax(tra * m_tra, smax(lin * m_lin * 1.1, bar * m_bar, 5.0), 5.0), m_tra


# ----------------------------------------------------------------------- arena
def ring_dunes(seed=17):
    """The ring: long dunes that overlap like the plates of a shell, each with its own height and its own bend."""
    rng = np.random.default_rng(seed)
    cx, cy = L.ARENA["center"]
    K = 260
    arms, widths = [], []
    steep, gentle = 1.25 / math.tan(math.radians(32.0)), 1.25 / math.tan(math.radians(17.0))
    # start (degrees from +X, anticlockwise), degrees it covers, metres from the edge of the plain, height
    for start, wide, out, top in RING:
        ph = rng.uniform(0, 2 * math.pi, 3)
        pts = []
        for t in np.linspace(0, 1, K):
            a = math.radians(start + wide * t)
            r = L.ARENA["flat"] + out + 120.0 * (2 * t - 1) ** 2 * 0.8
            r += 46.0 * math.sin(2 * math.pi * 1.3 * t + ph[0]) + 19.0 * math.sin(2 * math.pi * 3.1 * t + ph[1])
            ends = min(t / 0.34, (1 - t) / 0.42, 1.0)
            h = top * (ends * ends * (3 - 2 * ends)) ** 0.8 * (0.90 + 0.10 * math.cos(2 * math.pi * 2.2 * t + ph[2]))
            pts.append([cx + r * math.cos(a), cy + r * math.sin(a), max(h, 0.0)])
        arms.append(pts)
        widths.append([gentle, steep])           # it turns its steep side to the plain
    return [(np.array(a), *w) for a, w in zip(arms, widths)]


RING = [
    (-8.0, 74.0, 300.0, 158.0), (48.0, 58.0, 400.0, 214.0), (92.0, 66.0, 285.0, 142.0), (143.0, 60.0, 420.0, 236.0),
    (188.0, 52.0, 290.0, 150.0), (226.0, 46.0, 365.0, 192.0), (292.0, 62.0, 320.0, 172.0),
    # a second row behind, lower and broken
    (18.0, 40.0, 820.0, 108.0), (118.0, 44.0, 800.0, 122.0), (172.0, 38.0, 860.0, 96.0), (318.0, 34.0, 780.0, 88.0),
]


def on_grid(crests, x, y, centre, reach, ws=8.0, blend=14.0, soften=0):
    """Sculpts ridges on a working grid and reads them at the points asked for."""
    c = np.arange(int(2 * reach / ws) + 1) * ws - reach
    wx, wy = np.meshgrid(c + centre[0], c + centre[1])
    work = ndimage.gaussian_filter(ridges.carve(crests, wx, wy, ws, blend), 0.7)
    for _ in range(soften):
        # sand settles in the gullies where two windward sides meet; crests, slip faces and their feet stay crisp
        gy, gx = np.gradient(ndimage.gaussian_filter(work, 2.0), ws)
        gentle = ndimage.minimum_filter(smoothstep(0.50, 0.36, np.hypot(gx, gy)), 19)
        fill = np.maximum(ndimage.gaussian_filter(work, 40.0 / ws) - work, 0.0)
        work = work + fill * smoothstep(12.0, 50.0, work) * ndimage.gaussian_filter(gentle, 5.0)
    rows, cols = (y - wy[0, 0]) / ws, (x - wx[0, 0]) / ws
    sel = (rows >= 0) & (rows <= len(c) - 1) & (cols >= 0) & (cols <= len(c) - 1)
    out = np.zeros(x.shape, np.float32)
    out[sel] = ndimage.map_coordinates(work, [rows[sel], cols[sel]], order=3, mode="nearest")
    return np.maximum(out, 0.0)


def arena(x, y):
    """(ridges of the ring, 0..1 share of the plain, distance to its centre in radii)"""
    cx, cy = L.ARENA["center"]
    r = np.hypot(x - cx, y - cy)
    # its edge wanders: a round drawn by sand, not by a compass
    edge = L.ARENA["flat"] * (1.0 + 0.075 * fbm(x, y, 760.0, 3, seed=131))
    wx = x + fbm(x, y, 520.0, 3, seed=137) * 60.0
    wy = y + fbm(x, y, 520.0, 3, seed=139) * 60.0
    ring = on_grid(ring_dunes(), wx, wy, (cx, cy), L.ARENA["flat"] * 2 + 700.0, blend=30.0, soften=8)
    return ring, smoothstep(1.22, 0.96, r / edge), r / edge


def compose(x, y, step, sims, detail=True):
    """Evaluate the erg on a regular world-space grid (x, y are 2-D arrays)."""
    t0 = time.time()
    # ---- 1. two real deserts (lib/real_dunes.py): the near one, then the giant chains out to the horizon
    dunes, rise, here = real.near_dunes(x, y, step)
    chains = real.far_dunes(x, y, step)
    sand = chains + (dunes - chains) * here
    land = PANS + chains + (rise + dunes - chains) * here
    print(f"  real dunes {time.time() - t0:.1f}s")

    # ---- 2. the arena: the dunes sink towards it, then the ring, then the plain
    ring, plain, near = arena(x, y)
    around = smoothstep(2.15, 1.30, near)
    level = L.ARENA["level"] + 2.2 * fbm(x, y, 420.0, 4, seed=151)
    land = land + (level - land) * around
    land = smax(land, level + ring, 9.0) - 2.25 * plain
    sand = np.maximum(sand * (1 - around), ring)
    print(f"  arena {time.time() - t0:.1f}s")

    # ---- 3. avalanche to the angle of repose
    #         (high faces first on a coarser grid: at 2 m the sand would need thousands of steps to reach their foot)
    if step < 8.0:
        k = int(round(8.0 / step))
        n, m = land.shape[0] // k, land.shape[1] // k
        coarse = land.reshape(n, k, m, k).mean(axis=(1, 3)).astype(np.float32)
        moved = thermal_relax(coarse, step * k, repose_deg=33.0, iterations=400, rate=0.45) - coarse
        at = (np.arange(land.shape[0]) + 0.5) / k - 0.5
        rows, cols = np.meshgrid(at, at, indexing="ij")
        land = land + ndimage.map_coordinates(moved, [rows, cols], order=1, mode="nearest")

    # ---- 4. around the arrival, the relief of the first erg
    kept = smoothstep(L.KEPT_FADE, 0.0, np.min([np.hypot(x - a, y - b) - r for a, b, r in L.KEPT], axis=0))
    if kept.max() > 0:
        old, old_sand = first_relief(x, y, step, sims)
        land, sand = land + (old - land) * kept, sand + (old_sand - sand) * kept
    height = thermal_relax(land, step, repose_deg=33.5, iterations=420 if detail else 60, rate=0.45)
    print(f"  avalanche {time.time() - t0:.1f}s")

    # the hard ground shows on the pans between the dunes; it fades in, it has no outline
    thin = ndimage.gaussian_filter(sand, 12.0 / step)
    bare = 0.42 * smoothstep(3.0, 0.4, thin + 1.6 * fbm(x, y, 520.0, 4, seed=157)) * (1 - 0.8 * plain) * (1 - 0.7 * around)
    # around the arrival the sand is pure, as it was approved; elsewhere, traces of spice
    spice = 0.35 * smoothstep(0.18, 0.42, fbm(x, y, 650.0, 5, seed=53)) * smoothstep(0.1, 0.4, bare)
    bare, spice = bare * (1 - kept), spice * (1 - kept)
    spice = np.maximum(spice * (1 - plain), spice_bed(x, y) * smoothstep(1.12, 0.86, near))
    return height.astype(np.float32), dict(sand=sand, bare=bare, spice=spice)


def first_relief(x, y, step, sims):
    """(relief, depth of sand) of the first version of the erg, which stays around the arrival (L.KEPT)."""
    wx = fbm(x, y, 2600.0, 4, seed=3) * 700.0
    wy = fbm(x, y, 2600.0, 4, seed=7) * 700.0
    supply = 0.85 + 0.28 * fbm(x, y, 3200.0, 3, seed=17)
    dphase = (x + fbm(x, y, 4200.0, 4, seed=19) * 900.0) / 2150.0
    f = dphase - np.floor(dphase)
    prof = np.where(f < 0.72, 0.5 - 0.5 * np.cos(f / 0.72 * math.pi), 0.5 + 0.5 * np.cos((f - 0.72) / 0.28 * math.pi))
    draa_amp = 34.0 + 18.0 * fbm(x, y, 5000.0, 2, seed=23)
    old, m_tra = first_erg(x, y, wx, wy, sims)
    sand = np.maximum(old * supply, 0)
    base = draa_amp * prof * (0.55 + 0.45 * m_tra) + fbm(x, y, 1400.0, 5, seed=29) * 9.0 + fbm(x, y, 9000.0, 2, seed=31) * 22.0
    height = smax(base + sand, base + 3.5, 10.0)                     # a bed of sand everywhere, even between the dunes
    # resampling rounded the brinks and the slip faces: an unsharp mask gives the crest back
    return height + 1.1 * (height - ndimage.gaussian_filter(height, max(10.0 / step, 0.8))), sand


def spice_bed(x, y):
    """Spice of the plain: beds the wind pulls into tongues and streaks, clean sand between them, richest in the middle."""
    cx, cy = L.ARENA["center"]
    qx, qy = x + 120.0 * fbm(x, y, 340.0, 4, seed=161), y + 120.0 * fbm(x, y, 340.0, 4, seed=163)
    beds = fbm(qx * 0.42, qy, 300.0, 5, seed=167, gain=0.55)                  # longer along the wind (x) than across
    streaks = fbm(qx * 0.13, qy + 0.10 * qx, 62.0, 4, seed=173, gain=0.6)
    grain = fbm(qx * 0.35, qy, 24.0, 3, seed=179)
    heart = np.exp(-((x - cx) ** 2 + (y - cy) ** 2) / (2 * 420.0**2))
    v = beds + 0.55 * streaks + 0.22 * grain + 0.34 * heart - 0.10
    return np.clip(smoothstep(-0.02, 0.16, v) * (0.72 + 0.28 * smoothstep(0.1, 0.5, v)) + 0.25 * smoothstep(-0.25, 0.0, v), 0, 1)


def relief_maps(h, step):
    """Crest convexity, trough concavity and slip-face masks for the sand shader.

    Computed from the heightfield, not from mesh normals, so they stay stable
    whatever level of detail the chunk is rendered at.
    """
    s1 = ndimage.gaussian_filter(h, 3.0 / step * 2)
    s2 = ndimage.gaussian_filter(h, 24.0 / step)
    curv = s1 - s2
    crest = smoothstep(0.4, 2.5, curv)
    trough = smoothstep(-0.5, -3.5, curv)
    gy, gx = np.gradient(s1, step)
    slope = np.degrees(np.arctan(np.hypot(gx, gy)))
    lee = smoothstep(0.0, 0.5, -gx / np.maximum(np.hypot(gx, gy), 1e-4))  # faces downwind (+X)
    slip = smoothstep(22.0, 30.0, slope) * lee
    return np.stack([crest, trough, slip], -1).astype(np.float32)


def save_relief(h, step):
    rgb = relief_maps(h, step)
    Image.fromarray((rgb[::-1] * 255).astype(np.uint8), "RGB").save(OUT / "erg_hero_relief.png")
    print("  saved erg_hero_relief")


def grid(extent, res):
    step = extent / res
    c = (np.arange(res, dtype=np.float64) + 0.5) * step - extent * 0.5
    x, y = np.meshgrid(c, c)
    return x, y, step


def save_height(name, h, extent):
    OUT.mkdir(parents=True, exist_ok=True)
    np.save(CACHE / f"{name}.npy", h)
    lo, hi = float(h.min()), float(h.max())
    q = np.round((h - lo) / (hi - lo) * 65535).astype(np.uint16)
    # row 0 of the array is the south edge; images store north at the top
    Image.fromarray(q[::-1]).save(OUT / f"{name}.png")
    meta = dict(
        extent_m=extent,
        resolution=h.shape[0],
        metres_per_pixel=extent / h.shape[0],
        height_min_m=lo,
        height_max_m=hi,
        encoding="uint16 PNG, value = min + v/65535*(max-min), north at top",
    )
    (OUT / f"{name}.json").write_text(json.dumps(meta, indent=2))
    print(f"  saved {name}: {h.shape} {lo:.1f}..{hi:.1f} m")


def hero(sims, res):
    print(f"hero erg {res}^2")
    x, y, step = grid(L.HERO_EXTENT, res)
    h, masks = compose(x, y, step, sims, detail=True)
    save_height("erg_hero_height", h, L.HERO_EXTENT)
    rgb = np.stack([np.clip(masks["sand"] / 60.0, 0, 1), masks["bare"], masks["spice"]], -1)
    Image.fromarray((rgb[::-1] * 255).astype(np.uint8), "RGB").resize((2048, 2048), Image.LANCZOS).save(OUT / "erg_hero_masks.png")
    save_relief(h, step)

    STEPS.mkdir(parents=True, exist_ok=True)
    hs = hillshade(h, step, az=290, alt=18)
    tint = np.stack([0.93 * hs + 0.05, 0.78 * hs + 0.04, 0.58 * hs + 0.03], -1)
    Image.fromarray((np.clip(tint[::-1], 0, 1) * 255).astype(np.uint8)).resize((2048, 2048)).save(
        STEPS / "01_heightfield_hillshade.png"
    )
    s = slope_deg(h, step)
    print(f"  slope p50 {np.percentile(s, 50):.1f}  p99 {np.percentile(s, 99):.1f}  max {s.max():.1f} deg")


def main():
    quick = "--quick" in sys.argv
    part = sys.argv[sys.argv.index("--part") + 1] if "--part" in sys.argv else ""      # hero or far: the two can run side by side
    sims = {k: load_sim(k) for k in ("transverse", "linear", "barchan")}

    if part != "far":
        hero(sims, 1024 if quick else L.HERO_RES)
    if part != "hero" and not quick:
        print(f"far field {L.FAR_RES}^2")
        x, y, step = grid(L.FAR_EXTENT, L.FAR_RES)
        hf, _ = compose(x, y, step, sims, detail=False)
        save_height("erg_far_height", hf, L.FAR_EXTENT)


if __name__ == "__main__":
    main()
