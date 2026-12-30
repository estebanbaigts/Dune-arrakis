"""The Twin Walls: a mountain split in two by one blow, and the sand that has filled the crack up to the knees of its walls.

Metres, x east, y north, z up; z = 0 is the sand at the foot of the rock. One comes from the south. A field is negative in the rock.
The crack runs towards AZ (degrees from north, clockwise), so that the low sun the game was drawn in looks straight into it.
u: metres across the crack, to the right of whoever comes; v: metres along it.

What draws it, in this order:
  the crack: one torn line. Both walls are displaced by the same noise, the same blocks (`_torn`): what stands out on one is missing in the other;
  the beds: they were bent upwards before the rock gave way, so they fall outwards on both sides, steeper and steeper (`bed_height`);
  rain, simulated from above on the two outer flanks (`rain`): hard beds stay as great plates leaning on the mountain, soft ones go;
  by hand: the stone stuck between the walls, the slab that has fallen against one of them, the blade at the far end, two arms of the crack.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy import ndimage as ndi
from scipy.interpolate import CubicSpline, PchipInterpolator

from rampart import _bank, _carve, _clouds, _fall, _fill, _flow, _slit, _spline
from rock import _hash, fbm, noise
from sietch import _melt, _slabs, _soft, _step

F = np.float64
AZ = 20.0
SA, CA = float(np.sin(np.radians(AZ))), float(np.cos(np.radians(AZ)))

# along the crack: v, where its middle is, half its width at the sand, height of the lips
LINE = np.array([(-3600, -60, 420, 860), (-2700, -30, 330, 930), (-2250, 10, 236, 985), (-1850, 34, 190, 930), (-1350, 4, 168, 800), (-900, -34, 128, 770), (-520, -10, 84, 850), (-250, 12, 57, 905), (40, 22, 74, 850),
                 (420, -4, 178, 730), (820, -42, 236, 690), (1220, -10, 152, 800), (1620, 30, 118, 870), (2050, 26, 196, 800), (2500, 0, 300, 700), (3600, -20, 420, 640)], F)
STEP, FROM = 4.0, -3600.0
_V = np.arange(FROM, 3600.0 + STEP, STEP)
MID, HALF, LIP = (PchipInterpolator(LINE[:, 0], LINE[:, k])(_V) for k in (1, 2, 3))
# where the mountain ends: south and north, for the wall on the left (u < 0) and on the right
ENDS = np.array([(-2360.0, 2330.0), (-2130.0, 2470.0)], F)
# the plan of the rain: u from, v from, cell, cells
AT, CELL, SIZE = (-2048.0, -3200.0), 8.0, (800, 512)
# the arms of the crack: u, v, half width, (free). One goes through the right wall, ten metres wide; the other dies in the left one
THROUGH = np.array([(120, 330, 15.0, 0), (330, 470, 9.0, 0), (560, 690, 6.5, 0), (790, 860, 6.0, 0), (1010, 1120, 8.0, 0), (1330, 1390, 22.0, 0)], F)
BLIND = np.array([(-90, -1180, 62.0, 0), (-250, -960, 44.0, 0), (-420, -720, 27.0, 0), (-560, -450, 13.0, 0), (-650, -240, 3.0, 0)], F)
# the stone stuck in the narrows, and those that came with it: u, v, z, half sizes, turned about z, y, x (degrees)
STUCK = np.array([(10, -262, 388, 60, 66, 78, 16, 34, -9), (-12, -128, 566, 62, 40, 47, -24, -27, 16), (34, -356, 262, 33, 26, 38, 20, 41, 22)], F)
# the slab: it stood in the left wall, over the place it leans on now
SLAB = np.array([-136.0, 800.0, 170.0, 24.0, 128.0, 236.0, 5.0, 33.0, 3.0], F)
SCAR = np.array([800.0, 150.0, 330.0, 690.0], F)                                 # v, half length, from, to
# the blade at the far end: u, v, half length, half thickness, height, which way it lies
BLADE = np.array([-6.0, 2260.0, 178.0, 30.0, 540.0, 0.848, 0.530], F)

# where sand pours over the lip the wind comes from, the one on the right: v, how high its heap stands
FALLS = np.array([(-1690, 128), (-1395, 84), (-1010, 62), (610, 76), (770, 160), (1040, 92), (1890, 122), (2140, 70)], F)


def _giants(many=17, seed=12):
    """What has come off the walls in one piece and lies at their feet, half under the sand; the same columns as `STUCK`."""
    g, out = np.random.default_rng(seed), []
    while len(out) < many:
        v, left, s = g.uniform(-2280, 2280), g.random() < 0.5, 8.0 + 21.0 * g.random() ** 2.2
        half = np.interp(v, _V, HALF)
        if half < 110 or abs(v - SLAB[1]) < 190 and left or (not left and 200 < v < 440) or any(abs(v - o[1]) < 95 for o in out):
            continue
        off = half - s * g.uniform(0.9, 2.6)
        out.append((np.interp(v, _V, MID) + (-off if left else off), v, s * g.uniform(-0.25, 0.35), s * g.uniform(0.8, 1.3), s * g.uniform(0.6, 1.0), s * g.uniform(0.6, 1.1), g.uniform(0, 90), g.uniform(-34, 34), g.uniform(-30, 30)))
    return np.array(out, F)


GIANTS = _giants()


def ground(u, v):
    """From the axes of the crack to those of the place."""
    return u * CA + v * SA, v * CA - u * SA


# ------------------------------------------------------------------------- the beds ---
@nb.njit(fastmath=True)
def _of(table, v):
    t = min(max((v - FROM) / STEP, 0.0), table.shape[0] - 1.001)
    i = int(t)
    return table[i] * (1 - t + i) + table[i + 1] * (t - i)


@nb.njit(fastmath=True)
def _down(r):
    """How far a bed has come down, that many metres from the middle of the crack."""
    return 0.36 * r + 0.00036 * r * r


@nb.njit(fastmath=True)
def bed_height(x, y, z):
    """Position in the bedding: bent upwards along the crack, sinking a little towards the south."""
    u, v = x * CA - y * SA, x * SA + y * CA
    r = u - _of(MID, v)
    return z + _down(np.sqrt(r * r + 8100.0)) - 0.062 * v + 60.0 * (fbm(v * 0.0010, u * 0.0006, 3.1, 509, 2) - 0.5) + 7.0 * (fbm(x * 0.018, y * 0.018, z * 0.018, 501, 3) - 0.5)


# ------------------------------------------------------------------------- the rain ---
def rain(say=print, steps=120):
    """The two flanks from above: a height for each cell (rows along v). Nothing flows into the crack: its lips are the top of the mountain."""
    nv, nu = SIZE
    U, V = np.meshgrid(AT[0] + np.arange(nu) * CELL, AT[1] + np.arange(nv) * CELL)
    mid, half, lip = (np.interp(V, _V, t) for t in (MID, HALF, LIP))
    r = np.abs(U - mid)
    gap = r < half
    side = np.where(U > mid, 1.0, 0.0)
    h = lip + 46 * _clouds(U * 0.25 + 3000 * side, V, 520, 11, 3) - (_down(r) - _down(half))
    h = np.where(gap, 1e4, h)
    edge = 1180 + 210 * _clouds(U * 0.3 + 3000 * side, V, 760, 13, 4)              # the foot of the flanks
    base = (~gap) & ((r > edge) | (h < 0))
    h = np.where(base, 0.0, np.maximum(h, 2.0)).astype(F)
    # how fast each bed goes: plates of hard rock, soft beds between them
    g = np.random.default_rng(8)
    table, at = np.empty(2400), 0
    while at < 2400:
        n = int(g.uniform(34, 74))
        table[at:at + n] = g.uniform(0.10, 0.34)
        at += n
        n = int(g.uniform(16, 46))
        table[at:at + n] = g.uniform(1.8, 4.2)
        at += n
    lay = _down(np.sqrt((U - mid) ** 2 + 8100.0)) - 0.062 * V
    some = np.exp(0.8 * _clouds(U, V, 260, 31, 4))
    wet = np.where(gap, 0.0, 1.0)
    to, order, stack = (np.empty(nv * nu, np.int32) for _ in range(3))
    for s in range(steps):
        h[gap] = 1e4
        if s % 10 == 0:
            h = _fill(h, base)
        soft = table[np.clip(h + lay + 200, 0, 2399).astype(int)]
        m = _flow(h, base, to, order, stack)
        _carve(h, (soft * some).astype(F), to, order[:m], wet, 6.0e-4, 0.46, 60.0, CELL)
        if s % 6 == 5:
            h[gap] = 1e4
            h = np.where(gap, h, _fall(np.where(gap, 1e4, h), base, np.where(soft < 1, 2.6, 0.85).astype(F), CELL, 8))
    # the crack takes the height of its lips: whoever reads near them finds rock
    i = ndi.distance_transform_edt(gap | (h > 5000), return_distances=False, return_indices=True)
    h = h[tuple(i)] - 60.0 * np.clip(ndi.distance_transform_edt(h > 4) < 1, 0, 1)
    say(f"rain: {np.percentile(h[~base & ~gap], [5, 25, 50, 75, 99]).round()}")
    return h.astype(np.float32)


# ------------------------------------------------------------------------- the rock ---
@nb.njit(fastmath=True)
def _read(H, u, v):
    """The height the rain has left there, and how steep it is."""
    a, b = min(max((u - AT[0]) / CELL, 0.0), H.shape[1] - 1.001), min(max((v - AT[1]) / CELL, 0.0), H.shape[0] - 1.001)
    i, j = int(a), int(b)
    a, b = a - i, b - j
    p, q, s, t = H[j, i], H[j, i + 1], H[j + 1, i], H[j + 1, i + 1]
    gu, gv = ((q - p) * (1 - b) + (t - s) * b) / CELL, ((s - p) * (1 - a) + (t - q) * a) / CELL
    return (p * (1 - a) + q * a) * (1 - b) + (s * (1 - a) + t * a) * b, np.sqrt(1 + gu * gu + gv * gv)


@nb.njit(fastmath=True)
def _joint(v, size, seed):
    """Upright blocks along the crack, none as wide as the next: which one, metres to its nearest edge, which edge that is."""
    q = v / size
    i = int(np.floor(q))
    t = q - i
    lo, hi = 0.34 * (_hash(i, 1, seed, 611) - 0.5), 1.0 + 0.34 * (_hash(i + 1, 1, seed, 611) - 0.5)
    if t < lo:
        i, t = i - 1, t + 1.0
        lo, hi = 0.34 * (_hash(i, 1, seed, 611) - 0.5), 1.0 + lo
    elif t > hi:
        i, t = i + 1, t - 1.0
        lo, hi = hi - 1.0, 1.0 + 0.34 * (_hash(i + 1, 1, seed, 611) - 0.5)
    return i, min(t - lo, hi - t) * size, i if t - lo < hi - t else i + 1


@nb.njit(fastmath=True)
def _torn(v, z, b):
    """How far the tear has gone aside there, the same for both walls; what is missing along its joints; metres."""
    out = 74.0 * (fbm(v * 0.0036, z * 0.0007, 4.4, 31, 3) - 0.48) + 20.0 * (fbm(v * 0.017, z * 0.0045, 8.8, 37, 3) - 0.48)
    gone = 0.0
    w = v + 0.075 * z + 16.0 * (fbm(v * 0.012, z * 0.006, 2.2, 41, 2) - 0.5)
    i, near, edge = _joint(w, 172.0, 1)
    part = int(np.floor((b + 460.0 * _hash(i, 2, 1, 613)) / 460.0))
    out += 58.0 * (_hash(i, part, 1, 615) - 0.5)
    gone += 9.0 * np.exp(-((near / 4.0) ** 2))
    if _hash(edge, 4, 1, 617) < 0.42:                          # some joints have opened: a cleft from top to bottom, black at any hour
        wide = 5.0 + 9.0 * _hash(edge, 5, 1, 619)
        gone += (34.0 + 74.0 * _hash(edge, 6, 1, 621)) * _step(1.25 * wide, 0.55 * wide, near)
    w = v - 0.05 * z + 7.0 * (fbm(v * 0.03, z * 0.012, 6.2, 43, 2) - 0.5)
    i, near, edge = _joint(w, 57.0, 2)
    part = int(np.floor((b + 190.0 * _hash(i, 2, 2, 613)) / 190.0))
    out += 23.0 * (_hash(i, part, 2, 615) - 0.5)
    gone += 5.0 * np.exp(-((near / 2.6) ** 2))
    return out, gone


@nb.njit(fastmath=True)
def _block(u, v, z, S):
    """A stone with flat faces and its corners gone."""
    a, b, c = np.radians(S[6]), np.radians(S[7]), np.radians(S[8])
    x, y, w = u - S[0], v - S[1], z - S[2]
    x, y = x * np.cos(a) + y * np.sin(a), y * np.cos(a) - x * np.sin(a)
    x, w = x * np.cos(b) - w * np.sin(b), w * np.cos(b) + x * np.sin(b)
    y, w = y * np.cos(c) + w * np.sin(c), w * np.cos(c) - y * np.sin(c)
    n = 0.10 * min(S[3], min(S[4], S[5]))
    rough = n * (fbm(x * 0.05, y * 0.05, w * 0.05, 71, 3) - 0.5) * 2.0
    d = max(max(abs(x) - S[3], abs(y) - S[4]), abs(w) - S[5])
    k = (S[3] + S[4] + S[5]) / 3.0
    d = max(d, (abs(x) / S[3] + abs(y) / S[4] + abs(w) / S[5] - 2.36 + 0.3 * _hash(int(x > 0), int(y > 0), int(w > 0), 73)) * k * 0.55)
    return d + rough


@nb.njit(fastmath=True)
def _blade(u, v, z, b):
    """What is left between the two walls at the far end: a blade of rock along the crack, its columns broken in steps."""
    p, q = (v - BLADE[1]) * BLADE[5] + (u - BLADE[0]) * BLADE[6], (u - BLADE[0]) * BLADE[5] - (v - BLADE[1]) * BLADE[6]
    q += 7.0 * np.sin(p * 0.021) + 0.05 * z
    t = min(max(z / BLADE[4], 0.0), 1.0)
    i, near, _ = _joint(p + 0.10 * z + 500.0, 33.0, 5)
    k = min(max((p + BLADE[2]) / (2.0 * BLADE[2]), 0.0), 1.0)                     # 0 at the end one sees first
    top = BLADE[4] * (1.0 - 0.80 * abs(k - 0.36) ** 0.9 / 0.62) * (1.0 - 0.20 * _hash(i, 3, 5, 631))
    part = int(np.floor((b + 90.0 * _hash(i, 4, 5, 633)) / 92.0))
    thick = BLADE[3] * (1.15 - 0.55 * t) + 9.0 * (_hash(i, part, 5, 635) - 0.5) - 4.0 * np.exp(-((near / 2.4) ** 2)) + 16.0 * np.exp(-max(z, 0.0) / 16.0)
    return _soft(_soft(abs(q + 6.0 * (_hash(i, part, 6, 637) - 0.5)) - thick, abs(p) - BLADE[2] + 0.06 * z, 4.0), (z - top - 0.7 * q) * 0.85, 3.0)


@nb.njit(fastmath=True)
def natural(x, y, z, H, T, B):
    """The mountain as the blow, the rain and the wind have left it. H: the flanks (`rain`); T, B: the two arms."""
    u, v = x * CA - y * SA, x * SA + y * CA
    b = bed_height(x, y, z)
    torn, gone = _torn(v, z, b)
    across = u - _of(MID, v) - torn
    left = 0 if across < 0 else 1
    r = abs(across)
    half = _of(HALF, v)
    # the slab has left its place in the wall
    if left == 0:
        s = max(abs(v - SCAR[0]) / SCAR[1], abs(z - 0.5 * (SCAR[2] + SCAR[3])) / (0.5 * (SCAR[3] - SCAR[2])))
        gone += 27.0 * _step(1.06, 0.95, s + 0.10 * (fbm(v * 0.02, z * 0.02, 1.0, 77, 3) - 0.5))
    # the chutes that the sand has worn in the wall on the right
    chute = 0.0
    if left == 1:
        for k in range(FALLS.shape[0]):
            e = abs(v - FALLS[k, 0] + 9.0 * np.sin(z * 0.011 + k))
            if e < 90.0:
                chute = max(chute, np.exp(-((e / 13.0) ** 2)) + 0.25 * np.exp(-((e / 34.0) ** 2)))
    gone += 15.0 * chute
    side = half + 0.028 * z + gone - r
    wx, wy = 22.0 * (fbm(x * 0.013, y * 0.013, z * 0.002, 47, 3) - 0.47), 22.0 * (fbm(x * 0.013, y * 0.013, z * 0.002, 53, 3) - 0.47)
    # its two ends: the lips go first, the flanks draw back like the two sides of an axe
    fold = 120.0 * (fbm(u * 0.0044, z * 0.0009, 7.7 + 5.0 * left, 59, 3) - 0.48)
    south = (ENDS[left, 0] + 0.62 * max(r - half, 0.0) + fold + 0.05 * z - v) * 0.85
    north = (v - ENDS[left, 1] + 0.80 * max(r - half, 0.0) + fold + 0.10 * z) * 0.78
    face = _soft(side, max(south, north), 5.0)
    if -95.0 < face < 70.0:
        face += 5.5 * (_bank(b, 173) - 0.45)
        for size, deep, tall, s in ((121.0, 17.0, 330.0, 5), (44.0, 11.0, 150.0, 6), (16.0, 5.0, 47.0, 7)):
            if s == 5 and side > max(south, north):
                continue                                        # the great blocks of the crack are those of `_torn`
            who, near = _slabs((x + wx) / size, (y + wy) / size)
            floor = int(np.floor((b + 0.6 * tall * _hash(who, 2, s, 107)) / tall))
            face += (2.0 if s == 5 else 1.0) * deep * (_hash(who, floor, s, 109) - 0.45) + 0.45 * deep * np.exp(-((near / (1.9 / size + 0.02)) ** 2))
            if s == 6 and _hash(who, 9, s, 211) < 0.30:        # a blind arch: the shell has come off up to a vault
                top = 60.0 + 420.0 * _hash(who, 8, s, 213)
                e = np.sqrt(max(1.0 - near, 0.0) ** 2 * 1.7 + max((z - top + 130.0) / 130.0, 0.0) ** 2)
                face += 8.0 * _step(1.0, 0.86, e) * (z > top - 150.0)
    elif face <= -95.0:
        face += 25.0
    # the flanks
    high, steep = _read(H, u - torn, v)
    i, near, _ = _joint(v + 0.10 * r, 172.0, 1)
    k, _, _ = _joint(v - 0.06 * r, 57.0, 2)
    high -= (150.0 * _hash(i, 8, 1, 623) ** 1.7 + 46.0 * _hash(k, 8, 2, 625) ** 1.5) * np.exp(-max(r - half, 0.0) / 210.0) * _step(250.0, 600.0, high)
    high -= 85.0 * chute * np.exp(-max(r - half, 0.0) / 160.0)
    high += 15.0 * (fbm(x * 0.012, y * 0.012, 6.1, 61, 4) - 0.47) + 8.0 * (_bank(b, 175) - 0.5)
    d = _soft(face, (z - high) / steep, 7.0)
    # the arms of the crack
    if -760.0 < across < 0.0 and -1420.0 < v < -120.0:
        d = _soft(d, -(_slit(u + 0.5 * torn, v + wy, 0.3 * z, B) - 0.02 * z), 3.0)
    if 60.0 < across < 1500.0 and 180.0 < v < 1560.0:
        d = _soft(d, -_slit(u + 1.2 * wx + 5.0 * (noise(z * 0.022, v * 0.02, 1.0, 97) - 0.5), v + 1.2 * wy, min(z, 80.0), T), 2.0)
    # what has come down
    if -640.0 < v < 160.0 and r < half + 160.0:
        for k in range(STUCK.shape[0]):
            d = min(d, _block(u, v, z, STUCK[k]))
    if 560.0 < v < 1060.0 and left == 0:
        d = min(d, _block(u, v, z, SLAB))
    if z < 60.0 and r < half + 60.0:
        for k in range(GIANTS.shape[0]):
            if abs(u - GIANTS[k, 0]) + abs(v - GIANTS[k, 1]) < 110.0:
                d = min(d, _block(u, v, z, GIANTS[k]))
    if abs(v - BLADE[1]) < BLADE[2] + 60.0 and abs(u - BLADE[0]) < 185.0:
        d = _melt(d, _blade(u, v, z, b), 5.0)
    return d


@nb.njit(parallel=True, fastmath=True)
def fill(lo, h, nz, ny, nx, H, T, B):
    out = np.empty((nz, ny, nx), np.float32)
    for j in nb.prange(ny):
        for k in range(nz):
            for i in range(nx):
                out[k, j, i] = natural(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h, H, T, B)
    return out


def arms():
    return _spline(THROUGH, 12.0), _spline(BLIND, 14.0)


def curtains(path, seed, step=2, columns=7):
    """Sand that falls along `path` (u, v, z every four metres): three thin sheets that cross one another, wider and thinner the further it falls, and a wide veil that the wind carries off.
    -> points (x, y, z), four corners for each face, (metres across, metres fallen, -1..1 across, how much sand: 0..1) for each point."""
    r = np.random.default_rng(seed)
    p = np.concatenate([path[:-1:step], path[-1:]])
    fallen = path[0, 2] - p[:, 2]
    co, quads, told, at = [], [], [], 0
    for sheet in range(4):
        veil = sheet == 3
        turn = r.uniform(-0.5, 0.5) + (0.0, 1.05, -1.05, 0.0)[sheet]
        wide = (4.5 + 11.0 * (1 - np.exp(-fallen / 190.0))) * (r.uniform(0.8, 1.1) if not veil else 1.0) + (4.0 + 0.055 * fallen if veil else 0.0)
        s = np.linspace(-1, 1, columns)
        cu, cv = np.sin(turn), np.cos(turn)
        # each sheet bends a little, so that none is ever seen as a line
        a, b = s[None] * wide[:, None], (0.35 * (1 - s[None] ** 2)) * wide[:, None]
        off = (0.0 if not veil else -1.0) * (0.0 + 0.030 * fallen)[:, None]
        u = p[:, None, 0] + a * cu - b * cv - 0.5 * wide[:, None] + off
        v = p[:, None, 1] + a * cv + b * cu
        x, y = ground(u, v)
        z = np.repeat(p[:, 2:], len(s), 1)
        co.append(np.stack([x, y, z], -1).reshape(-1, 3))
        thin = np.clip(1.15 - fallen / 900.0, 0.45, 1.0) * (1.0 if not veil else 0.42) * np.clip(fallen / 6.0 + 0.4, 0, 1)
        told.append(np.stack([a + 37.0 * sheet + 211.0 * seed, np.repeat(fallen[:, None], len(s), 1), np.repeat(s[None], len(p), 0), np.repeat(thin[:, None], len(s), 1)], -1).reshape(-1, 4))
        k = at + np.arange(len(p) * len(s)).reshape(len(p), -1)
        quads.append(np.stack([k[:-1, :-1], k[1:, :-1], k[1:, 1:], k[:-1, 1:]], -1).reshape(-1, 4))
        at += k.size
    return np.concatenate(co).astype(np.float32), np.concatenate(quads), np.concatenate(told).astype(np.float32)
