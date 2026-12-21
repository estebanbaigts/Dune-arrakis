"""Stage 2 of the desert: compose the Arrakis erg heightfield.

    python production/blender/scripts/generate_dunes.py [--quick]

Inputs : production/blender/cache/sim_{transverse,linear,barchan}.npy
         (grown by simulate_dune_fields.py)
Outputs: production/blender/textures/terrain/erg_height.exr-equivalent data:
           erg_hero_height.npy / .png (16-bit) + erg_hero_height.json
           erg_far_height.npy  / .png (16-bit) + erg_far_height.json
           erg_hero_masks.png  (R sand depth, G bare reg, B spice, A star dune)
         production/blender/renders/steps/01_heightfield.png (hillshade preview)

Layers, from large to small:
  1. draa      : kilometre-scale compound mega-ridges (the horizon silhouettes)
  2. families  : simulated transverse / linear / barchan fields, blended by zone
  3. star dune : the landmark, a scripted sculpt of 5 sinuous arms
  4. dunelets  : small dunes superimposed on windward flanks
  5. avalanche : granular relaxation, slip faces settle at the angle of repose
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
from numba import njit, prange
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE / "lib"))
import arrakis_layout as L  # noqa: E402
from terrain_ops import hillshade, slope_deg, thermal_relax  # noqa: E402
from world_noise import fbm, smoothstep  # noqa: E402

ROOT = HERE.parent
CACHE = ROOT / "cache"
OUT = ROOT / "textures" / "terrain"
STEPS = ROOT / "renders" / "steps"
SIM_CELL = 8.0
SIM_N = 512
# small dunes superimposed on stoss slopes; off: in perspective they read as
# lumps on the crests. The sand shader carries that scale instead.
DUNELETS = False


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


# ------------------------------------------------------------------- star dune
@njit(parallel=True, cache=True)
def _arms(x0, y0, step, n, m, arms, counts, widths, out):
    """Sinuous arms with sharp crests and concave aprons, merged by smooth max.

    arms   (A, K, 3): per arm, K skeleton points (x, y, crest height)
    widths (A, 2)   : base half-width on the left / right of the crest, as a
                      multiple of crest height (asymmetric: stoss vs slip face)
    """
    A = arms.shape[0]
    for i in prange(n):
        py = y0 + i * step
        for j in range(m):
            px = x0 + j * step
            acc = out[i, j]
            for a in range(A):
                # coarse-to-fine nearest skeleton point
                best_d = 1e18
                bk = 0
                for k in range(0, counts[a], 8):
                    dx = px - arms[a, k, 0]
                    dy = py - arms[a, k, 1]
                    d = dx * dx + dy * dy
                    if d < best_d:
                        best_d = d
                        bk = k
                lo = max(bk - 8, 0)
                hi = min(bk + 9, counts[a])
                for k in range(lo, hi):
                    dx = px - arms[a, k, 0]
                    dy = py - arms[a, k, 1]
                    d = dx * dx + dy * dy
                    if d < best_d:
                        best_d = d
                        bk = k
                d = math.sqrt(best_d)
                k2 = min(bk + 1, counts[a] - 1)
                k1 = max(bk - 1, 0)
                tx = arms[a, k2, 0] - arms[a, k1, 0]
                ty = arms[a, k2, 1] - arms[a, k1, 1]
                dx = px - arms[a, bk, 0]
                dy = py - arms[a, bk, 1]
                side = tx * dy - ty * dx
                hc = arms[a, bk, 2]
                w = hc * (widths[a, 0] if side > 0 else widths[a, 1])
                if w <= 0.0 or d >= w:
                    continue
                s = d / w
                v = hc * (1.0 - s) ** 1.25
                # smooth max with what is already there (k = 14 m)
                kk = 14.0
                hh = min(max(0.5 + 0.5 * (v - acc) / kk, 0.0), 1.0)
                acc = acc + (v - acc) * hh + kk * hh * (1.0 - hh)
            out[i, j] = acc


def star_dune_arms(seed=5):
    rng = np.random.default_rng(seed)
    cfg = L.STAR_DUNE
    cx, cy = cfg["center"]
    H = cfg["height"]
    K = 260
    arms, widths = [], []
    for ang, length, sinu, side in cfg["arms"]:
        a = math.radians(ang)
        d = np.array([math.cos(a), math.sin(a)])
        nrm = np.array([-d[1], d[0]])
        ph = rng.uniform(0, 2 * math.pi)
        fr = rng.uniform(1.1, 1.8)
        pts = []
        for t in np.linspace(0, length, K):
            u = t / length
            lateral = sinu * math.sin(ph + fr * math.pi * u) * u ** 0.8
            p = np.array([cx, cy]) + d * (t + 70.0) + nrm * lateral
            # the crest descends from the summit with a few saddles and knolls
            hgt = H * (1.0 - u ** 1.6) ** 1.1 * (0.94 + 0.06 * math.cos(11.0 * u + ph))
            pts.append([p[0], p[1], max(hgt, 0.0)])
        arms.append(pts)
        # flank widths: 1 / tan(slope at the crest) * 1.7 for the (1-s)^1.7 profile
        steep, gentle = 1.25 / math.tan(math.radians(32.0)), 1.25 / math.tan(math.radians(21.0))
        widths.append([steep, gentle] if side > 0 else [gentle, steep])
    return np.array(arms), np.full(len(arms), K, np.int64), np.array(widths)


def star_dune(x0, y0, step, n, m, x, y):
    cfg = L.STAR_DUNE
    cx, cy = cfg["center"]
    r = np.hypot(x - cx, y - cy)
    # the massif the star dune is built on: a broad sand dome
    ang = np.arctan2(y - cy, x - cx)
    rr = r / (1700.0 * (1.0 + 0.18 * np.sin(3 * ang + 0.7) + 0.08 * fbm(x, y, 900.0, 3, seed=61)))
    pedestal = cfg["height"] * 0.26 * np.exp(-rr * rr * 1.8)
    arms, counts, widths = star_dune_arms()
    # Sculpt the arms on an 8 m working grid around the dune, soften the
    # skeleton discretisation, then resample at the target resolution.
    reach = max(a[1] for a in cfg["arms"]) + cfg["height"] * 4.0
    ws = 8.0
    wn = int(2 * reach / ws) + 1
    wx0, wy0 = cx - reach, cy - reach
    work = np.zeros((wn, wn), np.float64)
    _arms(wx0, wy0, ws, wn, wn, arms, counts, widths, work)
    work = ndimage.gaussian_filter(work, 0.7)
    rows = (y - wy0) / ws
    cols = (x - wx0) / ws
    sel = (rows >= 0) & (rows <= wn - 1) & (cols >= 0) & (cols <= wn - 1)
    armf = np.zeros(x.shape, np.float32)
    armf[sel] = ndimage.map_coordinates(work.astype(np.float32), [rows[sel], cols[sel]], order=3, mode="nearest")
    out = smax(pedestal.astype(np.float32), armf, 14.0)
    return out.astype(np.float32), pedestal.astype(np.float32)


# ------------------------------------------------------------------- composer
def smax(a, b, k):
    """Polynomial smooth maximum: crests that meet blend over k metres."""
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def compose(x, y, step, sims, detail=True):
    """Evaluate the erg on a regular world-space grid (x, y are 2-D arrays)."""
    t0 = time.time()
    # domain warp shared by zones so frontiers between dune families meander
    wx = fbm(x, y, 2600.0, 4, seed=3) * 700.0
    wy = fbm(x, y, 2600.0, 4, seed=7) * 700.0
    u = (x + wx) / (L.HERO_EXTENT * 0.5)
    v = (y + wy) / (L.HERO_EXTENT * 0.5)

    # ---- zones (art-directed inside the hero square, noise-driven outside)
    zl = fbm(x, y, 9000.0, 3, seed=11)
    zb = fbm(x, y, 9000.0, 3, seed=13)
    inside = smoothstep(1.35, 1.0, np.maximum(np.abs(x), np.abs(y)) / (L.HERO_EXTENT * 0.5))
    lin_bias = inside * (v - 0.35) * 2.2 + (1 - inside) * zl * 3.0
    bar_bias = inside * ((u - 0.25) - (v + 0.1) * 0.9) * 2.0 + (1 - inside) * (zb * 3.0 - 0.4)
    m_lin = smoothstep(0.0, 0.7, lin_bias)
    m_bar = smoothstep(0.0, 0.7, bar_bias) * (1 - m_lin)
    m_tra = np.clip(1.0 - m_lin - m_bar, 0, 1)
    supply = 0.85 + 0.28 * fbm(x, y, 3200.0, 3, seed=17)

    # ---- 1. draa: compound mega-ridges, gentle stoss + steeper lee
    dphase = (x + fbm(x, y, 4200.0, 4, seed=19) * 900.0) / 2150.0
    f = dphase - np.floor(dphase)
    prof = np.where(f < 0.72, 0.5 - 0.5 * np.cos(f / 0.72 * math.pi), 0.5 + 0.5 * np.cos((f - 0.72) / 0.28 * math.pi))
    draa_amp = 34.0 + 18.0 * fbm(x, y, 5000.0, 2, seed=23)
    draa = draa_amp * prof * (0.55 + 0.45 * m_tra)
    reg = fbm(x, y, 1400.0, 5, seed=29) * 9.0 + fbm(x, y, 9000.0, 2, seed=31) * 22.0
    base = draa + reg

    # ---- 2. dune families (periodic sim tiles, offset so repeats never align)
    tra = sample_periodic(sims["transverse"], x, y, offset=(731.0, 1913.0))
    # giant dunes: the same physics at 1.75x scale (slopes are scale invariant)
    big = 1.75
    tra_big = sample_periodic(sims["transverse"], x / big, y / big, offset=(1311.0, 287.0)) * big
    m_big = smoothstep(0.1, 0.55, fbm(x, y, 3800.0, 3, seed=71) + inside * (0.45 - 0.35 * np.hypot(u + 0.35, v + 0.45)))
    tra = smax(tra * (1 - m_big), tra_big * m_big, 6.0)
    lin = sample_periodic(sims["linear"], x, y, offset=(2207.0, 377.0))
    bar = sample_periodic(sims["barchan"], x, y, offset=(1555.0, 2650.0))
    bar2 = sample_periodic(sims["barchan"], x, y, offset=(3100.0, 900.0), rotate_deg=0.0)
    bar = np.maximum(bar, bar2 * 0.8)
    a = tra * m_tra
    b = lin * m_lin * 1.1
    c = bar * m_bar
    sand = smax(a, smax(b, c, 5.0), 5.0) * supply
    sand = np.maximum(sand, 0)
    height = base + sand
    print(f"  families {time.time() - t0:.1f}s")

    # ---- 3. the star dune, rising from the local ground
    sd, pedestal = star_dune(float(x[0, 0]), float(y[0, 0]), step, x.shape[0], x.shape[1], x, y)
    star_mask = smoothstep(3.0, 40.0, sd)
    # the massif swallows the smaller dunes that march into it
    absorb = smoothstep(10.0, 60.0, pedestal)
    height = base + sand * (1 - 0.85 * absorb)
    height = smax(height, base + sd, 10.0)
    print(f"  star dune {time.time() - t0:.1f}s")

    # ---- 4a. re-sharpen: resampling rounds brinks and slip faces; an unsharp
    #          mask restores the crest, the avalanche pass then flattens the lee
    #          face back to a crisp plane at the angle of repose
    sigma = max(10.0 / step, 0.8)
    height = height + 1.1 * (height - ndimage.gaussian_filter(height, sigma))
    print(f"  sharpen {time.time() - t0:.1f}s")

    # ---- 4b. dunelets on windward flanks (only where resolution allows)
    if detail and DUNELETS:
        gy, gx = np.gradient(height, step)
        windward = smoothstep(0.02, 0.10, gx) * smoothstep(0.42, 0.22, np.hypot(gx, gy))
        ph = (x + fbm(x, y, 380.0, 4, seed=37) * 70.0) / 58.0
        f = ph - np.floor(ph)
        saw = np.where(f < 0.72, f / 0.72, (1 - f) / 0.28)
        saw = saw * saw * (3 - 2 * saw)
        amp = 1.4 * windward * smoothstep(4.0, 14.0, sand) * (1 - star_mask) * (0.6 + 0.4 * fbm(x, y, 700.0, 3, seed=41))
        height = height + amp * saw
        print(f"  dunelets {time.time() - t0:.1f}s")

    # ---- 5. avalanche to the angle of repose
    height = thermal_relax(height, step, repose_deg=33.5, iterations=180 if detail else 40, rate=0.45)
    print(f"  avalanche {time.time() - t0:.1f}s")

    bare = smoothstep(2.5, 0.6, sand) * (1 - star_mask)
    spice_n = fbm(x, y, 650.0, 5, seed=53)
    spice = smoothstep(0.18, 0.42, spice_n) * smoothstep(0.2, 0.9, bare + 0.3) * smoothstep(-0.5, 0.3, zl)
    return height.astype(np.float32), dict(sand=sand, bare=bare, spice=spice, star=star_mask)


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


def main():
    quick = "--quick" in sys.argv
    sims = {k: load_sim(k) for k in ("transverse", "linear", "barchan")}

    res = 1024 if quick else L.HERO_RES
    print(f"hero erg {res}^2")
    x, y, step = grid(L.HERO_EXTENT, res)
    h, masks = compose(x, y, step, sims, detail=True)
    save_height("erg_hero_height", h, L.HERO_EXTENT)
    rgba = np.stack(
        [np.clip(masks["sand"] / 60.0, 0, 1), masks["bare"], masks["spice"], masks["star"]], -1
    )
    mask_img = Image.fromarray((rgba[::-1] * 255).astype(np.uint8), "RGBA")
    mask_img.resize((2048, 2048), Image.LANCZOS).save(OUT / "erg_hero_masks.png")
    save_relief(h, step)

    STEPS.mkdir(parents=True, exist_ok=True)
    hs = hillshade(h, step, az=290, alt=18)
    tint = np.stack([0.93 * hs + 0.05, 0.78 * hs + 0.04, 0.58 * hs + 0.03], -1)
    Image.fromarray((np.clip(tint[::-1], 0, 1) * 255).astype(np.uint8)).resize((2048, 2048)).save(
        STEPS / "01_heightfield_hillshade.png"
    )
    s = slope_deg(h, step)
    print(f"  slope p50 {np.percentile(s, 50):.1f}  p99 {np.percentile(s, 99):.1f}  max {s.max():.1f} deg")

    if not quick:
        print(f"far field {L.FAR_RES}^2")
        x, y, step = grid(L.FAR_EXTENT, L.FAR_RES)
        hf, _ = compose(x, y, step, sims, detail=False)
        save_height("erg_far_height", hf, L.FAR_EXTENT)


if __name__ == "__main__":
    main()
