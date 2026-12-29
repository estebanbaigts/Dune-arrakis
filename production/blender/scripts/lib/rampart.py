"""The North Rampart: a barrier of brown rock seven hundred metres high, and the one canyon that goes through it.

Metres, x east, y north, z up; z = 0 is the sand at the foot of the wall. One comes from the south (-y); the barrier stands between y = 0 and y = 3 100.
A field is negative in the rock.

What draws it, in this order:
  old rivers, simulated from above (`rivers`): they give the plan, side canyons, spurs, heads in half circles;
  the beds (`PROFILE`): three great cliffs of hard rock, soft slopes between them. Each cliff follows one contour of what the rivers left;
  the joints: upright columns that have fallen or still stand, blind arches where a slab has come off;
  by hand: the way of the canyon, its bridge, the sail of stone, the slit one rides through, the towers that stand before the wall.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import CubicSpline

from rock import _hash, bed_height, fbm, noise
from sietch import _melt, _slabs, _soft, _step

F = np.float64
HIGH = 700.0
DEEP = 3100.0
# what the plan covers: x from, y from; metres of one cell; cells
AT, CELL, SIZE = (-9216.0, -1536.0), 8.0, (768, 2304)

# the canyon: x, y, half width between its lowest cliffs, how steep above (metres up for one across)
WAY = np.array([(210, -700, 420, 2.0), (150, -330, 235, 2.4), (60, 0, 128, 3.0), (-140, 330, 74, 4.0), (-90, 640, 56, 5.0), (170, 880, 50, 5.0), (330, 1160, 78, 4.0), (190, 1530, 205, 3.4),
                (-110, 1840, 64, 4.5), (-330, 2070, 38, 7.0), (-270, 2380, 27, 9.0), (10, 2600, 54, 5.0), (110, 2900, 120, 3.0), (70, 3250, 240, 2.4), (60, 3600, 420, 2.0)], F)
# a slit of ten metres, from the cirque to the canyon again: for whoever dares to ride there
SLIT = np.array([(40, 1570, 9.0, 40.0), (-170, 1610, 6.5, 40.0), (-420, 1700, 5.5, 40.0), (-560, 1880, 6.0, 40.0), (-500, 2080, 7.0, 40.0), (-340, 2210, 8.5, 40.0)], F)
SLIT_TOP = 190.0
# the bridge: middle, direction of the canyon there, half thickness along it, height under it, over it
BRIDGE = np.array([40.0, 755.0, 0.72, 0.69, 25.0, 205.0, 268.0], F)
# the sail of the cirque (see `_sail`), then the towers before the wall: x, y, radius at the foot, height, lean
TOWERS = np.array([(205, 1500, 46, 305, 0.0), (-640, -470, 74, 372, 0.0), (-790, -610, 34, 171, 0.0), (905, -420, 58, 262, 0.0), (1010, -560, 22, 96, 0.0), (1980, -520, 88, 410, 0.0),
                   (-2150, -600, 80, 335, 0.0), (-3400, -520, 95, 420, 0.0), (3500, -640, 70, 290, 0.0), (330, -1010, 26, 74, 0.0)], F)
# height in the beds, and the contour the cliff follows there (of 0 .. 700). Flat in the second column: a cliff; a jump: a ledge
PROFILE = np.array([(-120, 20), (-10, 95), (38, 146), (60, 150), (322, 163), (346, 235), (372, 322), (384, 330), (548, 341), (556, 372), (571, 376), (578, 404), (592, 409), (600, 452), (606, 456), (690, 464), (760, 480)], F)
LEVELS = np.array([20, 95, 150, 163, 235, 330, 341, 374, 407, 456, 480], F)


# ------------------------------------------------------------------------- the plan ---
def _spline(points, step=6.0):
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(points[:, :2], axis=0).T))]
    s = np.arange(0, d[-1] + step, step).clip(max=d[-1])
    return CubicSpline(d, points, axis=0)(s)


@nb.njit(parallel=True, fastmath=True)
def _along(P, x0, y0, cell, ny, nx):
    """For each cell: metres from the edge of a way (negative in it), and how steep it is there."""
    out, steep = np.empty((ny, nx), np.float32), np.empty((ny, nx), np.float32)
    for j in nb.prange(ny):
        y = y0 + j * cell
        for i in range(nx):
            x = x0 + i * cell
            best, s = 1e9, 1.0
            for k in range(P.shape[0] - 1):
                ux, uy = P[k + 1, 0] - P[k, 0], P[k + 1, 1] - P[k, 1]
                t = min(max(((x - P[k, 0]) * ux + (y - P[k, 1]) * uy) / max(ux * ux + uy * uy, 1e-9), 0.0), 1.0)
                d = np.hypot(x - P[k, 0] - t * ux, y - P[k, 1] - t * uy) - (P[k, 2] + t * (P[k + 1, 2] - P[k, 2]))
                if d < best:
                    best, s = d, P[k, 3] + t * (P[k + 1, 3] - P[k, 3])
            out[j, i], steep[j, i] = best, s
    return out, steep


@nb.njit(fastmath=True)
def _flow(h, base, to, order, stack):
    """Where each cell sends its water, and an order in which each one comes after the one it flows to."""
    ny, nx = h.shape
    n = ny * nx
    many = np.zeros(n, np.int32)
    for j in range(ny):
        for i in range(nx):
            c = j * nx + i
            to[c] = c
            if base[j, i]:
                continue
            best = 0.0
            for dj in range(-1, 2):
                for di in range(-1, 2):
                    a, b = j + dj, i + di
                    if (dj or di) and 0 <= a < ny and 0 <= b < nx:
                        s = (h[j, i] - h[a, b]) / (1.0 if dj == 0 or di == 0 else 1.41421356)
                        if s > best:
                            best = s
                            to[c] = a * nx + b
    for c in range(n):
        if to[c] != c:
            many[to[c]] += 1
    first = np.zeros(n + 1, np.int32)
    for c in range(n):
        first[c + 1] = first[c] + many[c]
    gives, at = np.empty(n, np.int32), first[:-1].copy()
    for c in range(n):
        if to[c] != c:
            gives[at[to[c]]] = c
            at[to[c]] += 1
    m = 0
    for c in range(n):
        if to[c] == c:
            top = 0
            stack[0] = c
            while top >= 0:
                q = stack[top]
                top -= 1
                order[m] = q
                m += 1
                for k in range(first[q], first[q + 1]):
                    top += 1
                    stack[top] = gives[k]
    return m


@nb.njit(fastmath=True)
def _fill(h, base):
    """No water stays on the plateau: pools are raised until they run over."""
    ny, nx = h.shape
    w = np.where(base, h, 1e9)
    for turn in range(400):
        moved = 0
        fw = turn % 2 == 0
        for jj in range(ny):
            j = jj if fw else ny - 1 - jj
            for ii in range(nx):
                i = ii if fw else nx - 1 - ii
                if w[j, i] <= h[j, i]:
                    continue
                low = 1e9
                for dj in range(-1, 2):
                    for di in range(-1, 2):
                        a, b = j + dj, i + di
                        if (dj or di) and 0 <= a < ny and 0 <= b < nx:
                            low = min(low, w[a, b])
                new = max(h[j, i], low + 0.004)
                if new < w[j, i] - 1e-6:
                    w[j, i] = new
                    moved += 1
        if moved == 0:
            break
    return w


@nb.njit(fastmath=True)
def _carve(h, soft, to, order, rain, k, m, dt, cell):
    """The rivers cut (stream power, solved from the mouth up): a step travels up the valley without wearing out."""
    ny, nx = h.shape
    a = rain.copy().ravel()
    for q in range(order.shape[0] - 1, -1, -1):
        c = order[q]
        if to[c] != c:
            a[to[c]] += a[c]
    v = h.ravel()
    for q in range(order.shape[0]):
        c = order[q]
        t = to[c]
        if t == c:
            continue
        far = cell * (1.0 if (c - t) % nx == 0 or abs(c - t) == 1 else 1.41421356)
        f = k * soft.ravel()[c] * (a[c] * cell * cell) ** m * dt / far
        v[c] = (v[c] + f * v[t]) / (1 + f)


@nb.njit(parallel=True, fastmath=True)
def _fall(h, base, steep, cell, times):
    """What is steeper than it can stand comes down."""
    ny, nx = h.shape
    a = h.copy()
    for _ in range(times):
        b = a.copy()
        for j in nb.prange(1, ny - 1):
            for i in range(1, nx - 1):
                if base[j, i]:
                    continue
                low = min(min(a[j - 1, i], a[j + 1, i]), min(a[j, i - 1], a[j, i + 1])) + steep[j, i] * cell
                cor = min(min(a[j - 1, i - 1], a[j + 1, i + 1]), min(a[j + 1, i - 1], a[j - 1, i + 1])) + steep[j, i] * cell * 1.41421356
                b[j, i] = min(a[j, i], min(low, cor))
        a = b
    return a


def _clouds(X, Y, size, seed, octaves=4):
    return _clouds_(X / size, Y / size, seed, octaves)


@nb.njit(parallel=True, fastmath=True)
def _clouds_(X, Y, seed, octaves):
    out = np.empty(X.shape, np.float32)
    for j in nb.prange(X.shape[0]):
        for i in range(X.shape[1]):
            out[j, i] = 2.0 * (fbm(X[j, i], Y[j, i], 3.7, seed, octaves) - 0.5)
    return out


def rivers(say=print, steps=110):
    """The barrier from above, 0 on the sand, 700 where no river has come: a height for each cell (rows from the south)."""
    ny, nx = SIZE
    X, Y = np.meshgrid(AT[0] + np.arange(nx) * CELL, AT[1] + np.arange(ny) * CELL)
    # bays and spurs of its two edges
    south = 330 * _clouds(X, Y * 0.3, 2100, 11, 3) + 210 * _clouds(X, Y * 0.5, 620, 13, 4) - 40
    north = DEEP + 380 * _clouds(X, Y * 0.3, 1900, 17, 3) + 170 * _clouds(X, Y * 0.5, 560, 19, 4)
    inside = np.minimum(Y - south, north - Y)
    way, steep = _along(_spline(WAY), *AT, CELL, ny, nx)
    slope = np.where(way < 700, steep, 3.0).astype(np.float32)
    slope = ndi.gaussian_filter(slope, 6)
    sway = 26 * _clouds(X, Y, 210, 23, 3)
    base = (inside <= 0) | (way + 0.35 * sway < -150 / slope)
    h = np.where(base, 0, HIGH - 30 + 60 * _clouds(X, Y, 900, 29, 5) - 0.02 * np.abs(Y - DEEP / 2)).astype(F)
    soft = np.exp(0.9 * _clouds(X, Y, 330, 31, 4)).astype(F)                       # some rock gives way before the rest
    rain = np.ones_like(h)
    to, order, stack = (np.empty(ny * nx, np.int32) for _ in range(3))
    h = _fill(h, base)
    for s in range(steps):
        m = _flow(h, base, to, order, stack)
        _carve(h, soft, to, order[:m], rain, 5.2e-4, 0.46, 60.0, CELL)
        if s % 10 == 9:
            h = _fall(h, base, slope.astype(F), CELL, 12)
            h = _fill(h, base)
    h = _fall(h, base, slope.astype(F), CELL, 160)
    say(f"rivers: {np.percentile(h[inside > 200], [5, 25, 50, 75])}")
    return h.astype(np.float32), inside.astype(np.float32), way


def contours(h):
    """Signed metres to each contour (negative towards the plateau), twice as fine as the plan."""
    H = ndi.zoom(h, 2, order=1, grid_mode=True, mode="nearest")
    H = ndi.gaussian_filter(H, 1.3)
    out = []
    for level in LEVELS:
        over = H > level
        d = np.where(over, -ndi.distance_transform_edt(over) + 0.5, ndi.distance_transform_edt(~over) - 0.5) * CELL / 2
        out.append(ndi.gaussian_filter(np.clip(d, -400, 400), 1.6).astype(np.float32))
    return np.stack(out)


# ------------------------------------------------------------------------- the rock ---
@nb.njit(fastmath=True)
def _contour(C, x, y, level):
    n, ny, nx = C.shape
    c = CELL / 2
    u, v = min(max((x - AT[0] + CELL / 2) / c - 0.5, 0.0), nx - 1.001), min(max((y - AT[1] + CELL / 2) / c - 0.5, 0.0), ny - 1.001)
    i, j = int(u), int(v)
    u, v = u - i, v - j
    k = 0
    while k < n - 2 and LEVELS[k + 1] < level:
        k += 1
    t = min(max((level - LEVELS[k]) / (LEVELS[k + 1] - LEVELS[k]), 0.0), 1.0)
    a = (C[k, j, i] * (1 - u) + C[k, j, i + 1] * u) * (1 - v) + (C[k, j + 1, i] * (1 - u) + C[k, j + 1, i + 1] * u) * v
    k += 1
    b = (C[k, j, i] * (1 - u) + C[k, j, i + 1] * u) * (1 - v) + (C[k, j + 1, i] * (1 - u) + C[k, j + 1, i + 1] * u) * v
    return a * (1 - t) + b * t


@nb.njit(fastmath=True)
def _level(b):
    n = PROFILE.shape[0]
    if b <= PROFILE[0, 0]:
        return PROFILE[0, 1]
    for k in range(n - 1):
        if b < PROFILE[k + 1, 0]:
            return PROFILE[k, 1] + (PROFILE[k + 1, 1] - PROFILE[k, 1]) * (b - PROFILE[k, 0]) / (PROFILE[k + 1, 0] - PROFILE[k, 0])
    return PROFILE[n - 1, 1]


@nb.njit(fastmath=True)
def _slit(x, y, z, S):
    best = 1e9
    for k in range(S.shape[0] - 1):
        ux, uy = S[k + 1, 0] - S[k, 0], S[k + 1, 1] - S[k, 1]
        t = min(max(((x - S[k, 0]) * ux + (y - S[k, 1]) * uy) / (ux * ux + uy * uy + 1e-9), 0.0), 1.0)
        best = min(best, np.hypot(x - S[k, 0] - t * ux, y - S[k, 1] - t * uy) - (S[k, 2] + t * (S[k + 1, 2] - S[k, 2])))
    # it sways as the water once did, and opens towards the sky
    return best - 2.2 * np.sin(z * 0.045) - 0.012 * z - 0.09 * max(z - 45.0, 0.0) - 0.30 * max(z - SLIT_TOP, 0.0)


@nb.njit(fastmath=True)
def _bank(b, seed):
    """The bank of rock at this height, a number of its own: thin ones and thick ones."""
    at, k = -60.0, 0
    while at < b and k < 120:
        at += 3.0 + 30.0 * _hash(k, 3, seed, 171) ** 2
        k += 1
    return _hash(k, 1, seed, 173)


@nb.njit(fastmath=True)
def _sail(x, y, z, b, tall):
    """All that is left of a wall: a blade of rock fifty metres thick, broken in steps along its joints, with a window through it."""
    u, v = 0.80 * x + 0.60 * y + 0.13 * z, 0.80 * y - 0.60 * x + 9.0 * np.sin(x * 0.03 + 1.0) - 0.05 * z
    t = min(max(z / tall, 0.0), 1.0)
    # upright columns side by side, each with its own height, thickness and set
    at = (u + 82.0 + 3.0 * np.sin(z * 0.05)) / 17.0
    c = int(np.floor(at))
    near = min(at - c, 1.0 - (at - c)) * 17.0
    top = tall * (1.0 - 0.92 * min(max((c - 1.4) / 8.4, 0.0), 1.0) ** 0.88) * (1.0 - 0.16 * _hash(c, 5, 1, 401)) - (70.0 if c < 1 else 0.0)
    part = int(np.floor((b + 40.0 * _hash(c, 6, 1, 403)) / 74.0))
    thick = 29.0 * (1.0 - 0.27 * t) + 20.0 * np.exp(-max(z, 0.0) / 17.0) + 8.0 * (_hash(c, part, 1, 405) - 0.5) + 3.0 * (_bank(b, 189) - 0.5) - 5.0 * np.exp(-((near / 2.2) ** 2))
    d = _soft(_soft(abs(v + 7.0 * (_hash(c, part, 2, 407) - 0.5)) - thick, abs(u) - 86.0 - 20.0 * np.exp(-max(z, 0.0) / 17.0), 5.0), (z - top - 0.5 * v) * 0.9, 3.0)
    gap = (np.sqrt(((u - 12.0) / 16.0) ** 2 + ((z - 48.0) / 31.0) ** 2) - 1.0) * 16.0 + 5.0 * (noise(x * 0.06, y * 0.06, z * 0.06, 409) - 0.5)
    return _soft(d, -gap, 4.0)


@nb.njit(fastmath=True)
def natural(x, y, z, C, S):
    """The barrier as the rivers and the wind have left it."""
    b = bed_height(x, y, z)
    # the walls sway: broad folds, then columns
    wx = 74.0 * (fbm(x * 0.0052, y * 0.0052, 1.7, 31, 3) - 0.47) + 24.0 * (fbm(x * 0.021, y * 0.021, z * 0.0022, 37, 3) - 0.47)
    wy = 74.0 * (fbm(x * 0.0052, y * 0.0052, 9.2, 41, 3) - 0.47) + 24.0 * (fbm(x * 0.021, y * 0.021, z * 0.0022, 47, 3) - 0.47)
    side = _contour(C, x + 0.8 * wx, y + 0.8 * wy, _level(b))
    if side > 95.0:
        side = side - 30.0
        rough = False
    elif side < -110.0:
        side = side + 40.0
        rough = False
    else:
        rough = True
    if rough:
        # each bank of rock stands a little back from the one under it, or over it
        at, k, back = -60.0, 0, 0.0
        while at < b and k < 90:
            thick = 3.0 + 34.0 * _hash(k, 3, 5, 171) ** 2.0
            back = 7.5 * (_hash(k, 1, 2, 173) - 0.45)
            at += thick
            k += 1
        side += back + 0.022 * max(b, 0.0)
        # columns between the joints: some have gone, some stand out
        for size, deep, tall, s in ((118.0, 31.0, 236.0, 5), (46.0, 15.0, 118.0, 6), (17.0, 5.5, 41.0, 7)):
            who, near = _slabs((x + 0.3 * wx) / size, (y + 0.3 * wy) / size)
            floor = int(np.floor((b + 0.6 * tall * _hash(who, 2, s, 107)) / tall))
            side += deep * (_hash(who, floor, s, 109) - 0.45) + 0.50 * deep * np.exp(-((near / (1.9 / size + 0.022)) ** 2))
            # a blind arch: the slab has come off up to a vault, the rock over it hangs
            if s < 7 and _hash(who, 9, s, 211) < 0.34:
                top = (70.0 + 170.0 * _hash(who, 8, s, 213)) if s == 5 else 30.0 + 60.0 * _hash(who, 8, s, 213) + 330.0 * (_hash(who, 7, s, 217) < 0.4)
                low = 0.0 if top < 260.0 else 372.0
                u = 1.0 - near * (1.15 if s == 5 else 1.0)
                r = np.sqrt(max(u, 0.0) ** 2 * 1.7 + max((b - low) / max(top - low, 1.0), 0.0) ** 2)
                side += (17.0 if s == 5 else 7.0) * _step(1.0, 0.86, r) * (b > low - 30.0)
        # chimneys that the rare rains have cut from the top
        g = abs(fbm(x * 0.0105 + 5.0, y * 0.0105, 3.3, 53, 3) - 0.47)
        side += 21.0 * np.exp(-((g / 0.017) ** 2)) * _step(-10.0, 240.0, b)
    roof = 688.0 + 58.0 * (fbm(x * 0.0061, y * 0.0061, 6.1, 59, 4) - 0.47) + 16.0 * (fbm(x * 0.03, y * 0.03, 2.1, 61, 3) - 0.47)
    d = _soft(side, (b - roof) * 0.95, 10.0)
    # ---- the bridge
    ex, ey = x + 0.25 * wx - BRIDGE[0], y + 0.25 * wy - BRIDGE[1]
    along, across = ex * BRIDGE[2] + ey * BRIDGE[3], -ex * BRIDGE[3] + ey * BRIDGE[2]
    if abs(across) < 190.0 and abs(along) < 120.0:
        t = across / 82.0
        under = BRIDGE[5] - 118.0 * t * t + 9.0 * (noise(x * 0.05, y * 0.05, 1.0, 83) - 0.5)
        over = BRIDGE[6] + 16.0 * t * t + 14.0 * (noise(x * 0.04, y * 0.04, 4.0, 87) - 0.5)
        thick = BRIDGE[4] + 13.0 * abs(t) + 5.0 * np.sin(b * 0.13) + 10.0 * (fbm(x * 0.03, y * 0.03, z * 0.03, 89, 3) - 0.5)
        span = _soft(_soft(abs(along) - thick, (z - over) * 0.95, 8.0), (under - z) * 0.8, 10.0)
        d = _melt(d, _soft(span, abs(across) - 165.0, 6.0), 14.0)
    # ---- the slit
    if -900.0 < x < 320.0 and 1240.0 < y < 2540.0:
        gap = _slit(x + 0.22 * wx + 5.0 * (noise(z * 0.03, y * 0.02, 1.0, 97) - 0.5), y + 0.22 * wy, z, S)
        d = _soft(d, -gap, 2.0)
    # ---- what stands apart: a sheaf of broken columns, never round, each one stopping at its own height
    if abs(x - TOWERS[0, 0]) + abs(y - TOWERS[0, 1]) < 260.0 and z < TOWERS[0, 3] + 40.0:
        d = _melt(d, _sail(x + 0.3 * wx - TOWERS[0, 0], y + 0.3 * wy - TOWERS[0, 1], z, b, TOWERS[0, 3]), 4.0)
    for k in range(1, TOWERS.shape[0]):
        px, py, wide, tall, lean = TOWERS[k]
        qx, qy = x + 0.42 * wx - px - lean * z, y + 0.42 * wy - py + 0.4 * lean * z
        if abs(qx) + abs(qy) > wide * 3.2 + 80.0 or z > tall + 60.0:
            continue
        c, s = np.cos(1.9 * k + 0.5), np.sin(1.9 * k + 0.5)
        u, v = abs(qx * c + qy * s), abs(qy * c - qx * s)
        far = max(max(u * 1.32, v * 0.80), (u + v) * 0.78)
        t = min(max(z / tall, 0.0), 1.0)
        size = max(9.0, 0.46 * wide)
        who, near = _slabs((x + 0.3 * wx) / size, (y + 0.3 * wy) / size)
        floor = int(np.floor((b + 0.3 * tall * _hash(who, 2, k, 107)) / (0.34 * tall)))
        whole = min((1.0 - t) / 0.35, 1.0)                    # towards the top nothing bites into it any more: it ends in a point, not in a ball
        r = wide * (1.0 - 0.34 * t - 0.16 * t * t + 0.34 * np.exp(-max(z, 0.0) / (0.09 * tall)) - 0.34 * (1.0 - whole)) + 0.10 * whole * wide * (_bank(b, 190 + k) - 0.5)
        r -= 0.42 * whole * wide * (_hash(who, floor, k, 109) - 0.42) + 0.16 * whole * wide * np.exp(-((near / 0.075) ** 2))
        top = tall * (1.0 - 0.55 * _hash(who, 17, k, 113) * min(far / (0.42 * wide), 1.0))
        d = _melt(d, _soft(far - r, (z - top - 0.35 * wx) * 0.9, 3.0), 4.0)
    return d


@nb.njit(parallel=True, fastmath=True)
def fill(lo, h, nz, ny, nx, C, S):
    out = np.empty((nz, ny, nx), np.float32)
    for j in nb.prange(ny):
        for k in range(nz):
            for i in range(nx):
                out[k, j, i] = natural(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h, C, S)
    return out


def slit():
    return _spline(SLIT, 10.0)
