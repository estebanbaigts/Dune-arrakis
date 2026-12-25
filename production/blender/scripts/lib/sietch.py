"""The sietch: a mesa split by a cleft, a hidden court, a front carved along the beds.

Metres, z up. The court's centre is (0, 0, 0); the visitor comes from -y, the
carved front stands on the +y side of the court. A field is negative in the rock.

Two rules draw everything that is cut by hand:
  the beds give the horizontals (galleries, blades, lintels, the ramp's ledge);
  the wind gives the verticals (prows with a sharp edge, thinner as they rise).
"""
from __future__ import annotations

import numba as nb
import numpy as np

from rock import _hash, bed_height, fbm, noise

F = np.float64

TOP = 168.0             # height of the mesa
COURT = 44.0            # radius of the court at the front, metres
# the cleft, from the desert to the court: x, y, half width at the ground
CLEFT = np.array([(-58.0, -260.0, 26.0), (-50.0, -185.0, 13.0), (-34.0, -140.0, 6.5), (-6.0, -104.0, 5.2), (-15.0, -70.0, 5.0), (-2.0, -36.0, 7.5), (0.0, 0.0, 12.0)], F)
# the prows of the front: place along the wall, half width, reach into the court, height
PROWS = np.array([(-18.0, 7.6, 17.0, 134.0), (16.0, 6.6, 14.0, 108.0), (-38.5, 5.6, 11.5, 92.0), (34.5, 5.2, 10.0, 78.0),
                  (-57.0, 4.6, 8.0, 62.0), (51.0, 4.3, 7.0, 52.0)], F)
# the two that hold the mouth of the cleft, on the desert's side: x, half width, reach, height
GATE = np.array([(-83.0, 15.0, 34.0, 126.0), (-22.0, 12.0, 27.0, 92.0)], F)
GATE_WALL = -168.0
BRIDGE = 57.0           # the blade of stone between them
# levels of the galleries: floor, height
LEVELS = np.array([(29.0, 4.8), (38.5, 5.2), (49.0, 5.0), (59.5, 6.2), (72.0, 5.4), (83.5, 5.0)], F)
DOOR = 21.0             # height of the metal doors
LINTEL = 25.0           # top of the gallery that crosses the portal
PORTAL = 66.0
# the wind catchers: x, y, foot, height, chord, turn
CATCHERS = np.array([(-116.0, -84.0, 136.0, 82.0, 27.0, 0.62), (-78.0, -52.0, 146.0, 60.0, 21.0, 0.74), (24.0, -92.0, 134.0, 70.0, 23.0, 0.55), (62.0, -66.0, 138.0, 46.0, 17.0, 0.68),
                     (-30.0, 66.0, 152.0, 56.0, 18.0, 0.60), (40.0, 64.0, 146.0, 40.0, 14.0, 0.70)], F)
# the hall behind the front: centre, half width, half length, height; its trunks: x, y, waist; the wells of light: x, y, radius
HALL = np.array([-1.0, 134.0, 40.0, 47.0, 60.0], F)
TRUNKS = np.array([(-22.0, 112.0, 2.5), (19.0, 110.0, 2.2), (-27.0, 137.0, 2.9), (25.0, 140.0, 2.7), (-15.0, 163.0, 2.3), (15.0, 165.0, 2.5)], F)
WELLS = np.array([(-3.0, 137.0, 6.2), (-19.0, 124.0, 2.6), (17.0, 153.0, 3.3)], F)
POOL = np.array([-2.0, 138.0, 15.0, 19.0], F)
SHELF = np.array([112.0, -150.0, 45.0, 27.0], F)        # where a craft can land: x, y, height, radius
# rocks standing apart: x, y, half length, half width, height, turn
BUTTES = np.array([(292.0, -236.0, 44.0, 25.0, 78.0, 0.5), (-196.0, -300.0, 27.0, 17.0, 34.0, 0.9), (398.0, -96.0, 58.0, 36.0, 112.0, -0.3), (-428.0, 40.0, 50.0, 34.0, 96.0, 0.4),
                   (196.0, -300.0, 16.0, 11.0, 21.0, 0.2), (-300.0, -250.0, 14.0, 10.0, 26.0, -0.4)], F)
FIN = np.array([-236.0, -88.0, -372.0, -178.0], F)      # the wall of rock that holds the arch


@nb.njit(fastmath=True, inline="always")
def _soft(a, b, k):
    """The larger of two, rounded over k."""
    h = max(k - abs(a - b), 0.0) / k
    return max(a, b) + 0.25 * h * h * k


@nb.njit(fastmath=True, inline="always")
def _melt(a, b, k):
    return -_soft(-a, -b, k)


@nb.njit(fastmath=True, inline="always")
def _step(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


@nb.njit(fastmath=True)
def _setback(b, z):
    """How far each great bank of rock stands back from the one under it."""
    out, at, k = 0.0, -14.0, 0
    while at < b and k < 24:
        thick = 4.0 + 44.0 * _hash(k, 3, 5, 71) ** 1.6
        out = 9.0 * (_hash(k, 1, 2, 73) - 0.35)
        at += thick
        k += 1
    slope = 0.05 * z + 13.0 * _step(88.0, 96.0, z) + 17.0 * _step(132.0, 141.0, z)
    return out + slope - 26.0 * np.exp(-max(z + 3.0, 0.0) / 9.0)


@nb.njit(fastmath=True)
def _slabs(x, y):
    """Upright slabs between the joints of the rock: which one, how near its edge."""
    i, j = int(np.floor(x)), int(np.floor(y))
    one, two, who = 9.0, 9.0, 0
    for q in range(-1, 2):
        for p in range(-1, 2):
            a, b = i + p, j + q
            dx, dy = a + 0.1 + 0.8 * _hash(a, b, 7, 101) - x, b + 0.1 + 0.8 * _hash(a, b, 8, 103) - y
            d = np.sqrt(dx * dx + dy * dy)
            if d < one:
                one, two, who = d, one, (a * 7919 + b * 104729) & 0xFFFFF
            elif d < two:
                two = d
    return who, two - one


@nb.njit(fastmath=True)
def _cleft(x, y, z, b):
    """How far from the walls of the cleft (negative inside it): an old river sawed it, winding as it sank."""
    sway = 7.0 * (noise(z * 0.022, y * 0.012, 2.2, 61) - 0.5) + 3.4 * (noise(z * 0.06, y * 0.03, 5.2, 67) - 0.5)
    best = 1e9
    for k in range(CLEFT.shape[0] - 1):
        ax, ay, aw = CLEFT[k]
        bx, by, bw = CLEFT[k + 1]
        ux, uy = bx - ax, by - ay
        t = min(max(((x + sway - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), 0.0), 1.0)
        best = min(best, np.hypot(x + sway - ax - t * ux, y - ay - t * uy) - (aw + (bw - aw) * t))
    wide = 3.6 * np.exp(-(((z - 30.0) / 22.0) ** 2)) - 1.8 * np.exp(-(((z - 92.0) / 30.0) ** 2)) + 0.16 * max(z - 118.0, 0.0)
    return best - wide - 2.6 * (noise(x * 0.07, y * 0.07, b * 0.16, 71) - 0.5)


@nb.njit(fastmath=True)
def natural(x, y, z, cleft):
    """The mesa as the wind and an old river left it."""
    b = bed_height(x, y, z)
    wx = 46.0 * (fbm(x * 0.0085, y * 0.0085, 1.7, 31, 3) - 0.44) + 19.0 * (fbm(x * 0.031, y * 0.031, z * 0.004, 37, 3) - 0.44)
    wy = 46.0 * (fbm(x * 0.0085, y * 0.0085, 9.2, 41, 3) - 0.44) + 19.0 * (fbm(x * 0.031, y * 0.031, z * 0.004, 47, 3) - 0.44)
    back = _setback(b, z)
    # the mesa
    u, v = (x + wx - 34.0) / 300.0, (y + wy - 58.0) / 208.0
    r = (abs(u) ** 2.6 + abs(v) ** 2.6) ** (1 / 2.6)
    side = (r - 1.0) * 208.0 + back
    # wide gullies cut its sides
    g = abs(fbm(x * 0.013 + 5.0, y * 0.013, 3.3, 53, 3) - 0.44)
    side += 15.0 * np.exp(-((g / 0.022) ** 2)) * _step(-10.0, 60.0, z)
    # the cliff breaks along its joints: some slabs have gone, some stand out
    for size, deep, tall, s in ((37.0, 13.0, 74.0, 5), (14.0, 5.0, 31.0, 6)):
        who, near = _slabs((x + 0.25 * wx) / size, (y + 0.25 * wy) / size)
        floor = int(np.floor((b + 40.0 * _hash(who, 2, s, 107)) / tall))
        side += deep * (_hash(who, floor, s, 109) - 0.45) + 0.42 * deep * np.exp(-((near / (1.6 / size + 0.02)) ** 2))
    roof = TOP + 26.0 * (fbm(x * 0.011, y * 0.011, 6.1, 59, 4) - 0.44) - 0.055 * x * (x > 0) - 0.0011 * (y - 60.0) ** 2 * (y > 60.0)
    d = _soft(side, (z - roof) * 0.95, 9.0)
    # the wall that holds the arch
    ax, ay, bx, by = FIN
    ux, uy = bx - ax, by - ay
    t = min(max(((x - ax) * ux + (y - ay) * uy) / (ux * ux + uy * uy), -0.2), 1.0)
    far = np.hypot(x + 0.5 * wx - ax - t * ux, y + 0.5 * wy - ay - t * uy)
    wall = _soft(far - 19.0 + 7.0 * t + 0.35 * back, (z - (104.0 - 40.0 * t + 0.4 * wx)) * 0.9, 7.0)
    along, high = (t - 0.60) * 163.0, z - 8.0
    hole = (np.sqrt((along / 33.0) ** 2 + (max(high, 0.0) / (41.0 + 0.10 * along)) ** 2 + (min(high, 0.0) / 60.0) ** 2) - 1.0) * 30.0
    wall = _soft(wall, -hole, 5.0)
    d = _melt(d, wall, 14.0)
    for k in range(BUTTES.shape[0]):
        px, py, lo, wi, hi, turn = BUTTES[k]
        c, s = np.cos(turn), np.sin(turn)
        p, q = x + 0.45 * wx - px, y + 0.45 * wy - py
        p, q = c * p + s * q, -s * p + c * q
        e = (np.sqrt((p / lo) ** 2 + (q / wi) ** 2) - 1.0) * wi + 0.35 * back * hi / 110.0
        d = min(d, _soft(e, (z - hi - 0.25 * wy) * 0.9, 6.0))
    if not cleft:
        return d
    gap = _cleft(x, y, z, b)
    # the court: a jar, its neck narrower than its belly on the visitor's side
    rho = np.hypot(x, y * (1.0 if y > 0 else 1.12))
    belly = COURT + 0.045 * z if y > 0 else COURT + 7.0 * np.exp(-(((z - 34.0) / 26.0) ** 2)) - 0.085 * z
    mix = _step(-16.0, 16.0, y)
    belly = (COURT + 7.0 * np.exp(-(((z - 34.0) / 26.0) ** 2)) - 0.085 * z) * (1 - mix) + (COURT + 0.045 * z) * mix
    jar = rho - belly - (1 - mix) * 5.0 * (fbm(x * 0.04, y * 0.04, z * 0.03, 73, 3) - 0.44) * 2.0
    void = _melt(gap, jar, 8.0)
    return _soft(d, -void, 1.5)


@nb.njit(fastmath=True, inline="always")
def _prow(u, r, z, half, reach, high):
    """A hull of stone: u across, r how far out of the wall. Two flutes run up each side, closing as it thins."""
    t = max(z, 0.0) / high
    if t > 1.0:                                            # above its point, only the wall
        return max(max(r, 0.0) + 0.5 * (z - high), abs(u) - 0.58 * half)
    left = max(1.0 - t ** 2.3, 0.0)
    out = max(reach * left * (1.0 + 0.16 * np.sin(3.14159 * t)), 0.05)
    wide = half * (1.0 - 0.42 * t)
    v = abs(u) / wide
    edge = out * (1.0 - v ** 1.42)
    slope = out * 1.42 * v ** 0.42 / wide
    skin = (r - edge) / np.sqrt(1.0 + slope * slope)
    if 0.045 < t < 0.90 and v < 0.95:
        side = np.sqrt(1.0 + slope * slope)
        for w, wider, deep in ((0.40, 0.055, 0.60), (0.62, 0.030, 0.42)):
            ends = min(1.0, (t - 0.045) / 0.03, (0.90 - t) / 0.05)
            width = max(wider * half * (1.0 - 0.55 * t), 0.17)
            across = abs(v - w) * wide * side / width
            if across < 1.0:
                skin = max(skin, min(skin + deep * ends * (1.0 - across ** 4), 0.8))
    return max(skin, abs(u) - wide)


@nb.njit(fastmath=True)
def carved(x, y, z, d):
    """What people cut and left standing, on top of the natural field d."""
    b = z + (bed_height(x, y, z) - bed_height(0.0, 40.0, z)) * 0.55       # the beds, taken as level by the masons but for their tilt
    # ---- the front, on the curve of the court
    if y > -34.0 and np.hypot(x, y) < 96.0 and z < 160.0:
        rho, phi = np.hypot(x, y), np.arctan2(x, y)
        u = COURT * phi
        r = COURT + 0.045 * z - rho                       # out of the wall, towards the court
        reach = 1.0 - _step(64.0, 78.0, abs(u))
        if reach > 0:
            # blades of stone between the galleries
            blade = 1e3
            cut = -1e3
            for k in range(LEVELS.shape[0]):
                lo, hi = LEVELS[k, 0], LEVELS[k, 0] + LEVELS[k, 1]
                roof = 101.0 - 0.62 * abs(u + 4.0)
                if lo > roof:
                    continue
                mid, th = 0.5 * (lo + hi), 0.5 * (hi - lo)
                # the slot: open to the court, its floor behind a parapet
                sill = 1.15 if r > -1.3 else 0.0
                q = max(abs(b - mid - 0.5 * sill) - th + 0.5 * sill, -(r + 7.5 + 1.5 * _hash(k, 1, 1, 91)))
                cell = int(np.floor((u + 200.0) / 9.0))
                if _hash(cell, k, 4, 93) < 0.13:
                    q = 1.0
                # pillars left in it, thin at the waist
                s = u / 3.4 + 0.37 * k
                i = np.floor(s)
                at = (i + 0.5 + 0.34 * (_hash(int(i) + 60, k, 2, 97) - 0.5)) * 3.4 - 0.37 * k * 3.4
                w = abs(b - mid) / th
                pil = np.hypot(u - at, (r + 1.6) * 0.8) - (0.36 + 0.55 * w ** 3)
                q = max(q, -pil)
                cut = max(cut, -q)
                # the lip above and under
                for e in (lo - 0.9, hi + 0.9):
                    jut = 2.1 + 1.6 * noise(u * 0.06, e * 0.3, 0.5, 99)
                    m = min(abs(b - e) / 1.25, 1.0)
                    blade = min(blade, max((r - jut * (1.0 - m * m)) * 0.62, abs(b - e) - 1.25))
            if blade < 900:
                d = min(d, max(blade, (abs(u) - 66.0) * 0.7))
            if cut > -900:
                d = max(d, min(cut, 66.0 - abs(u)))
            for k in range(PROWS.shape[0]):
                p = _prow(u - PROWS[k, 0] * (1.0 - 0.05 * z / PROWS[k, 3]), r, z, PROWS[k, 1], PROWS[k, 2], PROWS[k, 3])
                d = _melt(d, max(p, -r - 9.0), 0.9)
        # ---- the portal, between the two great prows
        ux = x + 0.9
        e = y - 43.5                                       # how deep behind the wall
        if abs(ux) < 16.0 and z < 74.0 and e < 46.0 and y > 20.0:
            steps = min(max(np.floor(e / 2.6), 0.0), 3.0)
            wide = 9.4 - 0.052 * z - 1.05 * steps
            high = PORTAL - 3.2 * steps - 0.055 * ux * ux
            way = max(abs(ux) - wide, (z - high) * 0.95)
            if 8.6 < e < 11.4 and z > LINTEL - 1.0:       # tall slits in a screen of stone
                near = ux / 1.72
                gap = abs(near - np.round(near)) * 1.72
                way = max(way, max(gap - 0.52 - 0.004 * (z - LINTEL), LINTEL + 2.2 - z))
            d = max(d, -way)
        # the gallery that crosses it, from prow to prow
        if abs(u + 1.0) < 20.0:
            v = (u + 1.0) / 17.0
            under = LINTEL - 2.0 - 1.7 * v * v - 0.05 * max(8.0 - r, 0.0)
            span = max(max((r - 6.5 - 5.0 * v * v), -(r + 9.0)), max(b - LINTEL, under - b))
            d = min(d, span)
            rail = max(max(abs(r - 5.7 - 5.0 * v * v) - 0.28, abs(b - LINTEL - 0.55) - 0.6), abs(u + 1.0) - 17.0)
            d = min(d, rail)
        # ---- the ledge that climbs the court's side to the first gallery
        turn = phi if phi > 0 else phi + 6.2831853
        if 1.12 < turn < 2.75:
            t = (2.72 - turn) / 1.55
            floor = 29.0 * min(max(t, 0.0), 1.0) + 0.4
            wall = rho - COURT
            d = max(d, -max(max(floor - z, z - floor - 4.6 + 0.10 * wall * wall), wall - 4.2))
            d = min(d, max(max(z - floor, floor - 2.4 - z + 0.5 * max(-wall, 0.0)), max(-wall - 2.6, wall - 6.0)))
    # ---- the hall
    if y > 74.0 and z < 178.0:
        cx, cy, hw, hl, hh = HALL
        p, q = x - cx, y - cy
        lean = 1.0 - 0.30 * _step(0.0, 1.0, z / hh) - 0.10 * noise(x * 0.05, y * 0.05, b * 0.09, 113)
        rho = (abs(p / hw) ** 2.3 + abs(q / hl) ** 2.3) ** (1 / 2.3)
        room = max((rho - lean) * hw * 0.9, (z - hh * np.sqrt(max(1.0 - 0.62 * rho * rho, 0.0))) * 0.8)
        # terraces: the beds left standing as balconies
        for k in range(3):
            at = 9.5 + 12.5 * k
            room = max(room, -max(abs(b - at) - 0.8, -(rho - lean + 0.105) * hw))
            room = min(room, max(abs(b - at - 3.6) - 2.6, (rho - lean - 0.10) * hw))
        px, py, pw, pl = POOL
        e = np.sqrt(((x - px) / pw) ** 2 + ((y - py) / pl) ** 2)
        floor = 0.0 if e > 1.0 else -min((1.0 - e) * 9.0, 3.4)
        if 1.0 <= e < 1.09:
            floor = 0.55
        room = max(room, floor - z)
        for k in range(TRUNKS.shape[0]):
            tx, ty, tw = TRUNKS[k]
            t = min(max(z / hh, 0.0), 1.0)
            wide = tw * (1.0 + 0.9 * max(0.35 - t, 0.0) ** 2 * 8.0 + 9.0 * max(t - 0.42, 0.0) ** 2.4) + 0.35 * (noise(x * 0.3, y * 0.3, b * 0.7, 117) - 0.5)
            room = _soft(room, -(np.hypot(x - tx - 5.0 * (t - 0.4) * np.sign(tx), y - ty) - wide), 1.5)
        for k in range(WELLS.shape[0]):
            tx, ty, tw = WELLS[k]
            if z > 30.0:
                room = _melt(room, max(np.hypot(x - tx + 0.10 * (z - 60.0), y - ty + 0.16 * (z - 60.0)) - tw - 0.03 * max(z - 60.0, 0.0), 40.0 - z), 3.0)
        d = max(d, -room)
        if abs(x + 0.9) < 9.0 and y < 100.0:                # the way in
            d = max(d, -max(max(abs(x + 0.9) - 6.2 + 0.03 * z, z - 34.0), -z))
    # ---- the mouth of the cleft
    b0 = bed_height(x, y, z)
    if -230.0 < y < -120.0 and z < 150.0 and -130.0 < x < 30.0:
        r = GATE_WALL - y + 0.10 * z
        for k in range(GATE.shape[0]):
            p = _prow(x - GATE[k, 0] - (0.10 * z if k == 0 else -0.06 * z), r + 12.0, z, GATE[k, 1], GATE[k, 2] + 12.0, GATE[k, 3])
            d = _melt(d, max(p, -r - 60.0), 2.0)
        # behind the wall their roots leave the way free
        d = max(d, -(_cleft(x, y, z, b0) + 14.0 * _step(-170.0, -186.0, y)))
        v = (x + 50.0) / 30.0
        if abs(v) < 1.0:
            over = max(max(abs(r - 4.0) - 4.2 - 4.0 * v * v, b - BRIDGE + 1.2 * v), BRIDGE - 3.4 - 8.0 * v ** 4 - b)
            d = min(d, over)
    # ---- the shelf for the craft, and the cave behind it
    sx, sy, sz, sr = SHELF
    if np.hypot(x - sx, y - sy) < 80.0 and abs(z - sz) < 40.0:
        p, q = x - sx, y - sy
        rho = np.hypot(p, q * 0.94)
        below = sz - z
        disc = max(rho - sr + 0.045 * max(below, 0.0) ** 2, -below)
        disc = max(disc, below - 3.0 - 0.34 * max(q + sr, 0.0))
        room = max((np.sqrt((p / 23.0) ** 2 + (max(z - sz, 0.0) / 13.5) ** 2) - 1.0) * 11.0, max(sz - z, q - 46.0))
        clear = max(max(rho - sr - 1.5, sz - z), z - sz - 17.0)
        d = max(d, -min(room if q > -20.0 else 1e3, clear))
        d = min(d, disc)
    # ---- the blades that catch the wind
    if z > 120.0:
        for k in range(CATCHERS.shape[0]):
            px, py, foot, high, chord, turn = CATCHERS[k]
            t = (z - foot) / high
            if t > 1.05 or np.hypot(x - px, y - py) > 40.0:
                continue
            t0 = max(t, 0.0)
            c, s = np.cos(turn), np.sin(turn)
            p, q = c * (x - px) + s * (y - py), -s * (x - px) + c * (y - py)
            p += 0.15 * high * t0 ** 1.8                   # it leans into the wind, which comes from -p
            half = 0.5 * chord * (1.0 - 0.34 * t0 ** 1.5) + 3.0 * max(-t, 0.0)
            thick = 0.20 * chord * (1.0 - 0.38 * t0) + 3.0 * max(-t, 0.0)
            w = min(max(p / half, -1.0), 1.0)
            body = thick * (1.0 - max(w, 0.0) ** 1.7) * (1.0 - 0.30 * max(-w, 0.0) ** 3)     # blunt to the wind, sharp behind
            hull = max((abs(q) - body) * 0.85, abs(p) - half)
            tip = (t - 1.0 + 0.16 * p / half) * high * 0.9
            hull = max(hull, tip)
            mouth = max(max(abs(q) - 0.70 * body, abs(t - 0.66) * high - 0.27 * high + 0.1 * abs(q)), p + 0.10 * half)
            floor = abs(t * 11.0 - np.floor(t * 11.0) - 0.5) * high / 11.0 - 0.35                # sills across the mouth
            mouth = max(mouth, -max(floor, -(p + 0.93 * half)))
            d = min(d, max(hull, -mouth))
    return d


@nb.njit(parallel=True, fastmath=True)
def fill(lo, h, nz, ny, nx, people, cleft):
    out = np.empty((nz, ny, nx), np.float32)
    for k in nb.prange(nz):
        z = lo[2] + k * h
        for j in range(ny):
            y = lo[1] + j * h
            for i in range(nx):
                x = lo[0] + i * h
                d = natural(x, y, z, cleft)
                out[k, j, i] = carved(x, y, z, d) if people else d
    return out


@nb.njit(parallel=True, fastmath=True)
def cut(phi, lo, h):
    """The hand of people over a rock already worn."""
    nz, ny, nx = phi.shape
    out = np.empty_like(phi)
    for k in nb.prange(nz):
        z = lo[2] + k * h
        for j in range(ny):
            for i in range(nx):
                out[k, j, i] = carved(lo[0] + i * h, lo[1] + j * h, z, phi[k, j, i])
    return out


@nb.njit(parallel=True, fastmath=True)
def refined(phi, lo, h, cleft):
    """A field read from a coarser one, computed again near the surface."""
    nz, ny, nx = phi.shape
    out = phi.copy()
    for k in nb.prange(nz):
        z = lo[2] + k * h
        for j in range(ny):
            for i in range(nx):
                if abs(phi[k, j, i]) < 4.5:
                    out[k, j, i] = natural(lo[0] + i * h, lo[1] + j * h, z, cleft)
    return out


@nb.njit(parallel=True, fastmath=True)
def chipped(phi, lo, h, size, tall, share, most, seed):
    """Blocks gone from between the joints: upright cells about `size` metres wide, `tall` metres of beds high. Sharp edges."""
    nz, ny, nx = phi.shape
    out = phi.copy()
    for k in nb.prange(nz):
        z = lo[2] + k * h
        for j in range(ny):
            y = lo[1] + j * h
            for i in range(nx):
                p = phi[k, j, i]
                if p > 2.5 * h or p < -most - 2.5 * h:
                    continue
                x = lo[0] + i * h
                b = bed_height(x, y, z)
                wx = 0.5 * size * (fbm(x * 0.5 / size, y * 0.5 / size, b * 0.2 / size, seed, 2) - 0.5)
                who, near = _slabs((x + wx) / size + 31.7 * seed, (y - wx) / size)
                floor = int(np.floor((b + tall * _hash(who, 1, seed, 131)) / tall))
                back = 0.0
                if _hash(who, floor, seed, 137) < share:
                    back = most * (0.15 + 0.85 * _hash(who, floor, seed, 139))
                out[k, j, i] = p + back + 0.30 * most * np.exp(-((near * size / (1.3 * h)) ** 2))
    return out


@nb.njit(parallel=True)
def beds(co):
    out = np.empty(len(co))
    for i in nb.prange(len(co)):
        out[i] = bed_height(co[i, 0], co[i, 1], co[i, 2])
    return out


@nb.njit(fastmath=True)
def solid(x, y, z):
    return carved(x, y, z, natural(x, y, z, True))


@nb.njit(parallel=True, fastmath=True)
def probe(o, d, far):
    """How far from each point, along its direction, the rock begins (`far` if it does not)."""
    out = np.full(len(o), far)
    for i in nb.prange(len(o)):
        t = 0.0
        while t < far:
            q = solid(o[i, 0] + d[i, 0] * t, o[i, 1] + d[i, 1] * t, o[i, 2] + d[i, 2] * t)
            if q < 0.0:
                out[i] = t
                break
            t += min(max(0.45 * q, 0.03), 1.0)
    return out


def floor(x, y, z, far=12.0):
    """Height of the floor under points of the air."""
    p = np.stack(np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float), np.asarray(z, float)), -1).reshape(-1, 3)
    return p[:, 2] - probe(p, np.tile([0.0, 0.0, -1.0], (len(p), 1)), far)
