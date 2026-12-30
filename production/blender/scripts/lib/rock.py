"""Weathering of sandstone, simulated in a volume.

A rock is a signed distance on a grid (negative inside). Its surface retreats
at a speed that depends on two things, as on a real cliff:

- how hard the rock is there: beds laid one on the other, thin soft partings
  between them, slanted laminae inside a bed, upright joints, honeycombed zones;
- how exposed it is: an edge is attacked from several sides and wears round, a
  hollow is sheltered (spheroidal weathering, after Beardall et al., 2007).

Ledges, notches, clefts and rounded blocks come out of this by themselves.
Lengths are metres; arrays are indexed [z, y, x], z up.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy import ndimage as ndi

F = np.float32


# ----------------------------------------------------------------- noises ---
@nb.njit(fastmath=True, inline="always")
def _hash(i, j, k, s):
    n = (i * 374761393 + j * 668265263 + k * 1440662683 + s * 974634777) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    n = ((n ^ (n >> 15)) * 2246822519) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFFFF) / 16777216.0


@nb.njit(fastmath=True)
def noise(x, y, z, s):
    """Smooth value noise, 0..1, one cell per unit."""
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    u, v, w = x - i, y - j, z - k
    u = u * u * u * (u * (u * 6.0 - 15.0) + 10.0)
    v = v * v * v * (v * (v * 6.0 - 15.0) + 10.0)
    w = w * w * w * (w * (w * 6.0 - 15.0) + 10.0)
    a = _hash(i, j, k, s) * (1 - u) + _hash(i + 1, j, k, s) * u
    b = _hash(i, j + 1, k, s) * (1 - u) + _hash(i + 1, j + 1, k, s) * u
    c = _hash(i, j, k + 1, s) * (1 - u) + _hash(i + 1, j, k + 1, s) * u
    d = _hash(i, j + 1, k + 1, s) * (1 - u) + _hash(i + 1, j + 1, k + 1, s) * u
    return (a * (1 - v) + b * v) * (1 - w) + (c * (1 - v) + d * v) * w


@nb.njit(fastmath=True)
def fbm(x, y, z, s, octaves):
    a, t, r = 0.5, 0.0, 0.0
    for o in range(octaves):
        r += a * noise(x, y, z, s + o)
        t += a
        x, y, z = x * 2.03 + 17.1, y * 2.03 + 5.3, z * 2.03 + 9.7
        a *= 0.5
    return r / t


@nb.njit(fastmath=True)
def cells(x, y, z, s):
    """Distance to the nearest of scattered points (one per unit cell)."""
    i, j, k = int(np.floor(x)), int(np.floor(y)), int(np.floor(z))
    best = 9.0
    for c in range(k - 1, k + 2):
        for b in range(j - 1, j + 2):
            for a in range(i - 1, i + 2):
                dx = a + 0.15 + 0.7 * _hash(a, b, c, s) - x
                dy = b + 0.15 + 0.7 * _hash(a, b, c, s + 1) - y
                dz = c + 0.15 + 0.7 * _hash(a, b, c, s + 2) - z
                d = dx * dx + dy * dy + dz * dz
                if d < best:
                    best = d
    return np.sqrt(best)


# --------------------------------------------------------------- the rock ---
class Strata:
    """Beds laid one on the other: hardness, slant of the laminae, colour."""

    STEP = 0.05

    # linear colours, from the pale dune sandstone to the iron-rich beds
    PALE = np.array([0.42, 0.265, 0.145])
    OCHRE = np.array([0.315, 0.165, 0.078])
    RUST = np.array([0.205, 0.088, 0.041])
    DARK = np.array([0.105, 0.052, 0.030])

    def __init__(self, seed=7, lo=-20.0, hi=140.0):
        r = np.random.default_rng(seed)
        self.lo, self.hi = lo, hi
        n = int(round((hi - lo) / self.STEP)) + 1
        z = lo + np.arange(n) * self.STEP
        self.hard = np.ones(n, F)
        self.slant = np.zeros((n, 2), F)
        self.pits = np.zeros(n, F)
        self.base = np.zeros(n, F)
        self.colour = np.zeros((n, 3), F)
        self.pitch = np.ones(n, F)
        self.group = np.zeros(n, np.int32)      # beds that break off together
        self.single = np.zeros(n, np.int32)     # beds one by one
        b, soft_before, group = lo, False, 0
        while b < hi:
            soft = (not soft_before) and r.random() < 0.42
            thick = r.uniform(0.7, 2.0) if soft else float(np.clip(r.lognormal(1.35, 0.55), 1.4, 9.5))
            hard = r.uniform(0.30, 0.52) if soft else r.uniform(0.95, 2.4)
            dip = 0.0 if soft or r.random() < 0.35 else np.tan(np.radians(r.uniform(9, 24)))
            az = r.uniform(0, 2 * np.pi)
            k = (z >= b) & (z < b + thick)
            self.hard[k] = hard
            self.slant[k] = dip * np.cos(az), dip * np.sin(az)
            self.pits[k] = float((not soft) and thick > 2.6 and r.random() < 0.4)
            self.base[k] = b
            self.pitch[k] = r.uniform(0.8, 1.5)
            group += int(soft or r.random() < 0.35)
            self.group[z >= b] = group
            self.single[z >= b] = self.single[z >= b] + 1
            t = r.random()
            c = self.PALE * (1 - t) + self.OCHRE * t if r.random() < 0.55 else self.OCHRE * (1 - t) + self.RUST * t
            if soft:
                c = c * 0.45 + 0.55 * (self.DARK if r.random() < 0.45 else self.RUST)
            self.colour[k] = c * r.uniform(0.88, 1.1)
            b += thick
            # the parting: a thin soft seam between two beds
            k = np.abs(z - b) < r.uniform(0.10, 0.26)
            self.hard[k] = np.minimum(self.hard[k], r.uniform(0.25, 0.42))
            soft_before = soft
        # thin laminae, seen as colour more than as relief
        lam = np.interp(z, np.arange(lo, hi + 1, 0.11), r.random(int((hi - lo) / 0.11) + 11)[: len(np.arange(lo, hi + 1, 0.11))])
        self.colour *= (0.86 + 0.28 * lam)[:, None]
        g = np.exp(-0.5 * (np.arange(-6, 7) / 2.0) ** 2)
        self.hard = np.convolve(np.pad(self.hard, 6, mode="edge"), g / g.sum(), mode="valid").astype(F)
        for c in range(3):
            self.colour[:, c] = np.convolve(np.pad(self.colour[:, c], 6, mode="edge"), g / g.sum(), mode="valid")
        # the skin of each bed: where it is read in the tile of bare rock, and
        # how deep the wind etched it (massive beds stay smooth)
        r = np.random.default_rng(seed + 5000)
        self.skin = np.zeros((n, 3), F)
        for q in range(self.single.max() + 1):
            k = self.single == q
            if k.any():
                laminated = np.abs(self.slant[k]).max() > 0
                self.skin[k] = r.random(), r.random(), r.uniform(0.85, 1.25) if laminated else r.uniform(0.25, 0.7)


@nb.njit(fastmath=True)
def bed_height(x, y, z):
    """Position in the bedding: gently tilted and wavy, the same through the whole word."""
    return z + 7.0 * (fbm(x * 0.018, y * 0.018, z * 0.018, 501, 3) - 0.5) + 0.035 * x


def joints(seed, half_width, count=(3, 3)):
    """Upright fractures: direction, position, waviness, first and last height, width."""
    r = np.random.default_rng(seed + 900)
    out = []
    for k, (az, n) in enumerate(((14.0, count[0]), (83.0, count[1]))):
        span = half_width if k == 0 else 13.0
        at = np.linspace(-span, span, n + 2)[1:-1] + r.uniform(-0.28, 0.28, n) * 2 * span / (n + 1)
        for p in at:
            a = np.radians(az + r.uniform(-11, 11))
            lo = r.uniform(-20, 45)
            out.append((np.cos(a), np.sin(a), p, r.uniform(0.6, 1.5), lo, lo + r.uniform(35, 95), r.choice([0.14, 0.2, 0.3, 0.55])))
    return np.array(out, F).reshape(-1, 7)


@nb.njit(parallel=True, fastmath=True)
def broken(phi, origin, h, seed, s_lo, s_step, group, cracks, scars, limit, share, least, more):
    """Blocks fallen from between two joints, `least` to `least + more` metres
    thick, and shells split off the faces. Both leave sharp edges, which the
    wind then dulls."""
    nz, ny, nx = phi.shape
    out = phi.copy()
    top = group.shape[0] - 1
    for k in nb.prange(nz):
        z = origin[2] + k * h
        for j in range(ny):
            y = origin[1] + j * h
            for i in range(nx):
                p = phi[k, j, i]
                if p > 2.0 or p < -9.0:
                    continue
                x = origin[0] + i * h
                b = bed_height(x, y, z)
                q = min(max(int((b - s_lo) / s_step + 0.5), 0), top)
                block = 0
                for c in range(cracks.shape[0]):
                    d = cracks[c, 0] * x + cracks[c, 1] * y - cracks[c, 2] + cracks[c, 3] * 2.2 * (fbm(x * 0.09 + c * 5.0, y * 0.09, z * 0.09, 601 + c, 3) - 0.5)
                    if d > 0:
                        block += 1 << c
                most = 0.5 * limit[k, i]
                back = 0.0
                if _hash(block, group[q], seed, 823) < share:
                    back = min(least + more * _hash(block, group[q], seed, 829), most)
                r = p + back
                for c in range(scars.shape[0]):
                    dx, dy, dz = x - scars[c, 0], y - scars[c, 1], z - scars[c, 2]
                    d = scars[c, 3] - np.sqrt(dx * dx + dy * dy + dz * dz * 0.62) + 0.7 * (fbm(x * 0.16, y * 0.16, z * 0.16, 641 + c, 3) - 0.5)
                    r = max(r, min(d, p + most))
                out[k, j, i] = r
    return out


def shells(seed, half_width, half_depth, n, top=110.0, size=(6.0, 15.0), bite=(0.8, 2.6)):
    """Hollows left by shells of rock: spheres that bite into the two faces."""
    r = np.random.default_rng(seed + 300)
    out = np.zeros((n, 4), F)
    for k in range(n):
        s, b = r.uniform(*size), r.uniform(*bite)
        side = -1.0 if k % 2 == 0 else 1.0
        out[k] = r.uniform(-half_width, half_width), side * (half_depth - b + s), r.uniform(12.0, top), s
    return out


@nb.njit(parallel=True, fastmath=True)
def toughness(phi, origin, h, deep, seed, s_lo, s_step, hard, slant, pits, base, pitch, cracks):
    """How long each point resists (1: ordinary rock), wherever the surface may come."""
    nz, ny, nx = phi.shape
    out = np.ones(phi.shape, np.float32)
    top = hard.shape[0] - 1
    for k in nb.prange(nz):
        z = origin[2] + k * h
        for j in range(ny):
            y = origin[1] + j * h
            for i in range(nx):
                p = phi[k, j, i]
                if p > 2.5 * h or p < -deep:
                    continue
                x = origin[0] + i * h
                b = bed_height(x, y, z) + 0.5 * (noise(x * 0.21, y * 0.21, z * 0.21, 77) - 0.5)
                q = min(max(int((b - s_lo) / s_step + 0.5), 0), top)
                t = hard[q]
                # slanted laminae inside the bed
                m = (b - base[q]) + slant[q, 0] * x + slant[q, 1] * y
                m += 1.1 * noise(0.5, 0.5, m * 0.31, 19) + 0.25 * noise(x * 0.35, y * 0.35, z * 0.35, 23)
                own = 31 + int(base[q] * 10)
                line = 0.65 * noise(0.5, 0.5, m / pitch[q], own) + 0.35 * noise(0.5, 0.5, 2.3 * m / pitch[q], own + 1) - 0.5
                t *= max(1.0 + line * (0.7 + 2.2 * noise(x * 0.09, y * 0.09, z * 0.13, own + 2)), 0.3)
                # softer and harder zones of the same bed
                t *= 0.55 + 0.9 * fbm(x * 0.075 + seed * 13.7, y * 0.075, z * 0.075, 211, 3)
                t *= 0.70 + 0.60 * fbm(x * 0.42, y * 0.42, z * 0.55, 223, 3)
                # rain has been running down the faces
                t *= 0.84 + 0.32 * noise(x * 0.62 + seed * 7.0, y * 0.62, z * 0.035, 401)
                block = 0
                for c in range(cracks.shape[0]):
                    ca, sa, at, wave = cracks[c, 0], cracks[c, 1], cracks[c, 2], cracks[c, 3]
                    lo, hi, wide = cracks[c, 4], cracks[c, 5], cracks[c, 6]
                    d = ca * x + sa * y - at + wave * 2.2 * (fbm(x * 0.09 + c * 5.0, y * 0.09, z * 0.09, 601 + c, 3) - 0.5)
                    if d > 0:
                        block += 1 << c
                    if lo < b < hi:
                        ends = min(1.0, (b - lo) / 5.0, (hi - b) / 5.0)
                        t *= 1.0 - 0.86 * ends * np.exp(-((d / (wide + 0.6 * h)) ** 2))
                # two blocks on either side of a joint do not wear alike
                t *= 0.72 + 0.62 * _hash(block, int(base[q] * 0.22), seed, 811)
                if pits[q] > 0:
                    zone = fbm(x * 0.05 + seed * 3.1, y * 0.05, z * 0.05, 307, 2)
                    if zone > 0.50:
                        w = min(1.0, (zone - 0.50) / 0.07)
                        d = cells(x * 0.50, y * 0.50, z * 0.66, 331)
                        s = min(max((d - 0.22) / 0.34, 0.0), 1.0)
                        t *= 1.0 + w * (0.30 + 1.6 * s * s * (3 - 2 * s) - 1.0)
                out[k, j, i] = max(t, 0.12)
    return out


# ------------------------------------------------------------ the weather ---
@nb.njit(parallel=True, fastmath=True)
def _blur(a, w):
    """Separable blur; w: half kernel, w[0] the centre."""
    nz, ny, nx = a.shape
    r = len(w) - 1
    b = np.empty_like(a)
    c = np.empty_like(a)
    for k in nb.prange(nz):
        for j in range(ny):
            for i in range(nx):
                s = w[0] * a[k, j, i]
                for q in range(1, r + 1):
                    s += w[q] * (a[k, j, max(i - q, 0)] + a[k, j, min(i + q, nx - 1)])
                b[k, j, i] = s
        for j in range(ny):
            c[k, j, :] = w[0] * b[k, j, :]
            for q in range(1, r + 1):
                u, v = max(j - q, 0), min(j + q, ny - 1)
                for i in range(nx):
                    c[k, j, i] += w[q] * (b[k, u, i] + b[k, v, i])
    for k in nb.prange(nz):
        for j in range(ny):
            for i in range(nx):
                b[k, j, i] = w[0] * c[k, j, i]
            for q in range(1, r + 1):
                u, v = max(k - q, 0), min(k + q, nz - 1)
                for i in range(nx):
                    b[k, j, i] += w[q] * (c[u, j, i] + c[v, j, i])
    return b


def kernel(sigma):
    r = max(1, int(np.ceil(2.4 * sigma)))
    w = np.exp(-0.5 * (np.arange(r + 1) / sigma) ** 2)
    return (w / (w[0] + 2 * w[1:].sum())).astype(F)


@nb.njit(parallel=True, fastmath=True)
def _air(phi, h):
    out = np.empty_like(phi)
    for k in nb.prange(phi.shape[0]):
        for j in range(phi.shape[1]):
            for i in range(phi.shape[2]):
                out[k, j, i] = min(max(0.5 + 0.5 * phi[k, j, i] / h, 0.0), 1.0)
    return out


@nb.njit(parallel=True, fastmath=True)
def _shrink(a, m):
    nz, ny, nx = a.shape[0] // m, a.shape[1] // m, a.shape[2] // m
    out = np.empty((nz, ny, nx), np.float32)
    for k in nb.prange(nz):
        for j in range(ny):
            for i in range(nx):
                s = 0.0
                for c in range(m):
                    for b in range(m):
                        for d in range(m):
                            s += a[k * m + c, j * m + b, i * m + d]
                out[k, j, i] = s / (m * m * m)
    return out


@nb.njit(fastmath=True, inline="always")
def _at(a, z, y, x):
    nz, ny, nx = a.shape
    z, y, x = min(max(z, 0.0), nz - 1.001), min(max(y, 0.0), ny - 1.001), min(max(x, 0.0), nx - 1.001)
    k, j, i = int(z), int(y), int(x)
    w, v, u = z - k, y - j, x - i
    return ((a[k, j, i] * (1 - u) + a[k, j, i + 1] * u) * (1 - v) + (a[k, j + 1, i] * (1 - u) + a[k, j + 1, i + 1] * u) * v) * (1 - w) + (
        (a[k + 1, j, i] * (1 - u) + a[k + 1, j, i + 1] * u) * (1 - v) + (a[k + 1, j + 1, i] * (1 - u) + a[k + 1, j + 1, i + 1] * u) * v) * w


@nb.njit(parallel=True, fastmath=True)
def _retreat(phi, out, tough, near, broad, m, limit, first, drive, h, dt):
    """One step: the surface moves inwards at the speed of the weather."""
    nz, ny, nx = phi.shape
    fastest = 0.0
    for k in nb.prange(nz):
        for j in range(ny):
            for i in range(nx):
                p = phi[k, j, i]
                out[k, j, i] = p
                if abs(p) > 3.0 * h or k == 0 or j == 0 or i == 0 or k == nz - 1 or j == ny - 1 or i == nx - 1:
                    continue
                gx = max(min(p - phi[k, j, i - 1], 0.0) ** 2, max(phi[k, j, i + 1] - p, 0.0) ** 2)
                gy = max(min(p - phi[k, j - 1, i], 0.0) ** 2, max(phi[k, j + 1, i] - p, 0.0) ** 2)
                gz = max(min(p - phi[k - 1, j, i], 0.0) ** 2, max(phi[k + 1, j, i] - p, 0.0) ** 2)
                g = np.sqrt(gx + gy + gz) / h
                # the weather acts on the surface, not on the point of the grid
                # next to it: read everything at the closest point of the
                # surface, or a gentle slope ends up terraced like a map
                nx_, ny_, nz_ = phi[k, j, i + 1] - phi[k, j, i - 1], phi[k, j + 1, i] - phi[k, j - 1, i], phi[k + 1, j, i] - phi[k - 1, j, i]
                q = p / h / max(np.sqrt(nx_ * nx_ + ny_ * ny_ + nz_ * nz_), 1e-6)
                x, y, z = i - q * nx_, j - q * ny_, k - q * nz_
                a = _at(near, z, y, x) * 2.0
                b = _at(broad, (z + 0.5) / m - 0.5, (y + 0.5) / m - 0.5, (x + 0.5) / m - 0.5) * 2.0
                v = (a * b) ** 1.45 * drive[k] / _at(tough, z, y, x)
                # thin parts must stand: the deeper into them, the slower
                left = 1.0 + _at(first, z, y, x) / limit[k, i]
                v *= min(max(left * 2.0, 0.0), 1.0)
                v = min(v, 6.0)
                fastest = max(fastest, v)
                out[k, j, i] = p + dt * v * g
    return fastest


@nb.njit(parallel=True, fastmath=True)
def _near_surface(phi, h):
    """Distance to the surface in the cells it crosses, from the slope there.
    Without it (Russo and Smereka, 2000) the surface sticks to the grid and a
    smooth face ends up terraced like a map. 1e9 elsewhere."""
    nz, ny, nx = phi.shape
    out = np.full(phi.shape, np.float32(1e9))
    for k in nb.prange(1, nz - 1):
        for j in range(1, ny - 1):
            for i in range(1, nx - 1):
                p = phi[k, j, i]
                if abs(p) > 3.0 * h:
                    continue
                x0, x1, y0, y1, z0, z1 = phi[k, j, i - 1], phi[k, j, i + 1], phi[k, j - 1, i], phi[k, j + 1, i], phi[k - 1, j, i], phi[k + 1, j, i]
                s = p < 0
                if (x0 < 0) == s and (x1 < 0) == s and (y0 < 0) == s and (y1 < 0) == s and (z0 < 0) == s and (z1 < 0) == s:
                    continue
                g = 0.5 * np.sqrt((x1 - x0) ** 2 + (y1 - y0) ** 2 + (z1 - z0) ** 2)
                g = max(g, abs(x1 - p), abs(p - x0), abs(y1 - p), abs(p - y0), abs(z1 - p), abs(p - z0), 1e-3 * h)
                out[k, j, i] = h * p / g
    return out


@nb.njit(parallel=True, fastmath=True)
def _tidy(phi, fixed, out, h):
    """Bring the field back towards a distance on both sides of the surface."""
    nz, ny, nx = phi.shape
    for k in nb.prange(nz):
        for j in range(ny):
            for i in range(nx):
                p = phi[k, j, i]
                out[k, j, i] = p
                if k == 0 or j == 0 or i == 0 or k == nz - 1 or j == ny - 1 or i == nx - 1:
                    continue
                # a point is due as soon as the surface comes near one of its
                # neighbours: left with its old depth, it would stop the surface
                if min(abs(p), abs(phi[k, j, i - 1]), abs(phi[k, j, i + 1]), abs(phi[k, j - 1, i]), abs(phi[k, j + 1, i]), abs(phi[k - 1, j, i]), abs(phi[k + 1, j, i])) > 4.0 * h:
                    continue
                if fixed[k, j, i] < 1e8:
                    out[k, j, i] = fixed[k, j, i]
                    continue
                g = 0.0
                for axis in range(3):
                    if axis == 0:
                        a, b = p - phi[k, j, i - 1], phi[k, j, i + 1] - p
                    elif axis == 1:
                        a, b = p - phi[k, j - 1, i], phi[k, j + 1, i] - p
                    else:
                        a, b = p - phi[k - 1, j, i], phi[k + 1, j, i] - p
                    if p > 0:
                        g += max(max(a, 0.0) ** 2, min(b, 0.0) ** 2)
                    else:
                        g += max(min(a, 0.0) ** 2, max(b, 0.0) ** 2)
                out[k, j, i] = p - 0.45 * h * (1.0 if p > 0 else -1.0) * (np.sqrt(g) / h - 1.0)


def tidy(phi, h, times):
    fixed, other = _near_surface(phi, h), phi.copy()
    for _ in range(times):
        _tidy(phi, fixed, other, h)
        phi, other = other, phi
    return phi


def weather(phi, tough, limit, drive, h, years, fine=0.45, wide=1.5, log=None):
    """Let the rock wear until an ordinary flat face has lost `years` metres."""
    first = phi.copy()
    other = phi.copy()
    m = max(1, int(round(wide / 2.4 / h)))
    kf, kw = kernel(fine / h), kernel(wide / (m * h))
    done, step = 0.0, 0
    near = broad = None
    dt = 0.0
    while done < years:
        if step % 3 == 0:
            air = _air(phi, h)
            near = _blur(air, kf)
            broad = _blur(_shrink(air, m), kw)
        dt = min(0.52 * h / 6.0, years - done)
        fastest = _retreat(phi, other, tough, near, broad, m, limit, first, drive, h, dt)
        phi, other = other, phi
        done += dt
        step += 1
        if step % 5 == 0:
            phi = tidy(phi, h, 4)
        if log and step % 20 == 0:
            log(f"  {done:.2f}/{years:.2f} m, fastest {fastest:.1f}")
    return tidy(phi, h, 6)


# ------------------------------------------------------------ the surface ---
@nb.njit
def _nets_vertices(phi, index):
    nz, ny, nx = phi.shape
    n = 0
    for k in range(nz - 1):
        for j in range(ny - 1):
            for i in range(nx - 1):
                c = 0
                for a in range(8):
                    if phi[k + (a >> 2 & 1), j + (a >> 1 & 1), i + (a & 1)] < 0:
                        c += 1
                if 0 < c < 8:
                    index[k, j, i] = n
                    n += 1
    return n


EDGES = np.array([(0, 1), (2, 3), (4, 5), (6, 7), (0, 2), (1, 3), (4, 6), (5, 7), (0, 4), (1, 5), (2, 6), (3, 7)], np.int32)


@nb.njit(parallel=True, fastmath=True)
def _nets_place(phi, index, co, ends):
    nz, ny, nx = phi.shape
    for k in nb.prange(nz - 1):
        for j in range(ny - 1):
            for i in range(nx - 1):
                q = index[k, j, i]
                if q < 0:
                    continue
                x = y = z = 0.0
                n = 0
                for e in range(12):
                    a, b = ends[e, 0], ends[e, 1]
                    pa = phi[k + (a >> 2 & 1), j + (a >> 1 & 1), i + (a & 1)]
                    pb = phi[k + (b >> 2 & 1), j + (b >> 1 & 1), i + (b & 1)]
                    if (pa < 0) != (pb < 0):
                        t = pa / (pa - pb)
                        x += (a & 1) + t * ((b & 1) - (a & 1))
                        y += (a >> 1 & 1) + t * ((b >> 1 & 1) - (a >> 1 & 1))
                        z += (a >> 2 & 1) + t * ((b >> 2 & 1) - (a >> 2 & 1))
                        n += 1
                co[q, 0], co[q, 1], co[q, 2] = i + x / n, j + y / n, k + z / n


@nb.njit
def _nets_faces(phi, index, quads):
    nz, ny, nx = phi.shape
    n = 0
    for k in range(1, nz - 1):
        for j in range(1, ny - 1):
            for i in range(1, nx - 1):
                here = phi[k, j, i] < 0
                for axis in range(3):
                    if axis == 0:
                        there = phi[k, j, i + 1] < 0
                        q = (index[k - 1, j - 1, i], index[k - 1, j, i], index[k, j, i], index[k, j - 1, i])
                    elif axis == 1:
                        there = phi[k, j + 1, i] < 0
                        q = (index[k - 1, j, i - 1], index[k, j, i - 1], index[k, j, i], index[k - 1, j, i])
                    else:
                        there = phi[k + 1, j, i] < 0
                        q = (index[k, j - 1, i - 1], index[k, j - 1, i], index[k, j, i], index[k, j, i - 1])
                    if here == there:
                        continue
                    if n < quads.shape[0]:
                        if here:
                            quads[n, 0], quads[n, 1], quads[n, 2], quads[n, 3] = q
                        else:
                            quads[n, 3], quads[n, 2], quads[n, 1], quads[n, 0] = q
                    n += 1
    return n


def surface(phi, origin, h):
    """Quads on the zero of the field (naive surface nets)."""
    index = np.full(phi.shape, -1, np.int32)
    n = _nets_vertices(phi, index)
    co = np.empty((n, 3), F)
    _nets_place(phi, index, co, EDGES)
    quads = np.empty((int(n * 1.2) + 16, 4), np.int32)
    q = _nets_faces(phi, index, quads)
    return co * F(h) + np.asarray(origin, F), quads[:q]


@nb.njit(parallel=True, fastmath=True)
def dress(co, phi, origin, h, rays, reach, s_lo, s_step, hard):
    """Normal, open sky, bedding of each point of the surface."""
    n = co.shape[0]
    normal = np.empty((n, 3), np.float32)
    open_ = np.empty(n, np.float32)
    bed = np.empty(n, np.float32)
    for q in nb.prange(n):
        x, y, z = (co[q, 0] - origin[0]) / h, (co[q, 1] - origin[1]) / h, (co[q, 2] - origin[2]) / h
        gx = _at(phi, z, y, x + 0.8) - _at(phi, z, y, x - 0.8)
        gy = _at(phi, z, y + 0.8, x) - _at(phi, z, y - 0.8, x)
        gz = _at(phi, z + 0.8, y, x) - _at(phi, z - 0.8, y, x)
        g = 1.0 / max(np.sqrt(gx * gx + gy * gy + gz * gz), 1e-9)
        gx, gy, gz = gx * g, gy * g, gz * g
        normal[q, 0], normal[q, 1], normal[q, 2] = gx, gy, gz
        bed[q] = bed_height(co[q, 0], co[q, 1], co[q, 2])
        # rays around the normal, weighted by their slant
        got = total = 0.0
        for r in range(rays.shape[0]):
            dx, dy, dz = rays[r, 0], rays[r, 1], rays[r, 2]
            c = dx * gx + dy * gy + dz * gz
            if c <= 0.03:
                continue
            total += c
            t, seen = 1.6, 1.0
            while t < reach / h:
                d = _at(phi, z + gz * 0.7 + dz * t, y + gy * 0.7 + dy * t, x + gx * 0.7 + dx * t) / h
                if d < 0.0:
                    seen = 0.0
                    break
                t += max(d * 0.9, 0.9)
            got += c * seen
        open_[q] = got / max(total, 1e-6)
    return normal, open_, bed


def sphere(n):
    """Directions spread evenly over a sphere."""
    k = np.arange(n) + 0.5
    z = 1 - 2 * k / n
    a = np.pi * (1 + 5 ** 0.5) * k
    r = np.sqrt(1 - z * z)
    return np.stack([r * np.cos(a), r * np.sin(a), z], 1).astype(F)


@nb.njit(parallel=True, fastmath=True)
def _sky_left(solid, x0, y0, z0, h, xs, ys, level, rays, reach):
    out = np.empty((ys.size, xs.size), np.float32)
    steps = int(reach / h)
    for j in nb.prange(ys.size):
        for i in range(xs.size):
            seen = 0
            for r in range(rays.shape[0]):
                free = 1
                for t in range(1, steps):
                    z = int((level + rays[r, 2] * t * h - z0) / h)
                    if z >= solid.shape[0]:
                        break
                    y = int((ys[j] + rays[r, 1] * t * h - y0) / h)
                    x = int((xs[i] + rays[r, 0] * t * h - x0) / h)
                    if 0 <= y < solid.shape[1] and 0 <= x < solid.shape[2] and z >= 0 and solid[z, y, x]:
                        free = 0
                        break
                seen += free
            out[j, i] = seen / rays.shape[0]
    return out


def around(phi, origin, h, level, size=(128, 96), step=1.5, rays=224):
    """Share of the sky left to the sand around a stone (flat ground at `level`),
    rows along y. Fades to 1 at the edges; under the stone, the value beside it."""
    s = max(1, int(round(0.8 / h)))
    solid = ndi.minimum_filter(phi, s)[::s, ::s, ::s] < 0.0
    k = np.arange(rays) + 0.5
    r, a = np.sqrt(k / rays), np.pi * (1 + 5 ** 0.5) * k
    sky = np.stack([r * np.cos(a), r * np.sin(a), np.sqrt(1 - r * r)], 1).astype(F)
    xs, ys = ((np.arange(n) - 0.5 * (n - 1)) * step for n in size)
    left = _sky_left(solid, *map(float, origin), s * h, xs, ys, float(level), sky, 170.0)
    at = [(level - origin[2]) / h, (ys - origin[1]) / h, (xs - origin[0]) / h]
    y, x = np.meshgrid(at[1], at[2], indexing="ij")
    under = ndi.map_coordinates(phi, [np.full_like(x, at[0]), y, x], order=1, mode="constant", cval=9.0) < 0.3
    left = np.maximum(left[tuple(ndi.distance_transform_edt(under, return_distances=False, return_indices=True))], 0.1)
    u, v = np.abs(xs) / xs[-1], np.abs(ys)[:, None] / ys[-1]
    fade = lambda q: 1 - np.clip((q - 0.62) / 0.38, 0, 1) ** 2 * (3 - 2 * np.clip((q - 0.62) / 0.38, 0, 1))
    return (1 - (1 - left) * fade(u) * fade(v)).astype(F)


def fallen(cache, k):
    """The k-th block that lies at the foot of a wall: the place's own (cache), or one of those of the title."""
    from pathlib import Path
    own = Path(cache) / f"boulder_{k}.npz"
    return np.load(own if own.exists() else Path(cache).parent / "rock" / own.name)
