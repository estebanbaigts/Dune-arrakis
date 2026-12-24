"""The picture halfway between two that Blender has made. The worm's movement is known exactly, so every point of its hide can be followed from one to the
other: nothing is guessed. Plain numpy and numba, no Blender."""
from __future__ import annotations

import math

import numba as nb
import numpy as np
from scipy.ndimage import distance_transform_edt

import worm_motion as K
import worm_plan as W

WHITE = 16.0                                              # light of the scene that the picture shows almost white


def shown(px):
    """0 to 1, about as it will be seen. A glint is a thousand times brighter than what is next to it: moved or enlarged as light, it takes jagged edges and a black rim."""
    return px / (px + WHITE)


def light(q):
    return WHITE * q / np.maximum(1 - q, 1e-3)


def look(eye, at, shake=(0.0, 0.0)):
    """The axes of a camera (right, up, back as columns), as worm_film.camera_at sets them. shake: degrees, across and up."""
    b = np.asarray(eye, float) - np.asarray(at, float)
    b /= np.linalg.norm(b)
    r = np.cross((0, 0, 1), b)
    r /= np.linalg.norm(r)
    M = np.stack([r, np.cross(b, r), b], 1)
    x, y = math.radians(shake[1]), math.radians(shake[0])
    X = np.array([[1, 0, 0], [0, math.cos(x), -math.sin(x)], [0, math.sin(x), math.cos(x)]])
    Y = np.array([[math.cos(y), 0, math.sin(y)], [0, 1, 0], [-math.sin(y), 0, math.cos(y)]])
    return M @ Y @ X


@nb.njit(parallel=True, fastmath=True, cache=True)
def _nearest(p, P, n):
    """For each point: the place of the closest point of a line, in steps, and how far it is."""
    s, d = np.empty(len(p), np.float32), np.empty(len(p), np.float32)
    for q in nb.prange(len(p)):
        best, at = 1e18, 0.0
        for k in range(n - 1):
            a, b, c = P[k + 1, 0] - P[k, 0], P[k + 1, 1] - P[k, 1], P[k + 1, 2] - P[k, 2]
            f = ((p[q, 0] - P[k, 0]) * a + (p[q, 1] - P[k, 1]) * b + (p[q, 2] - P[k, 2]) * c) / (a * a + b * b + c * c)
            f = min(max(f, 0.0), 1.0)
            e = (p[q, 0] - P[k, 0] - f * a) ** 2 + (p[q, 1] - P[k, 1] - f * b) ** 2 + (p[q, 2] - P[k, 2] - f * c) ** 2
            if e < best:
                best, at = e, k + f
        s[q], d[q] = at, np.sqrt(best)
    return s, d


def _yawn(ahead, r, g0, g1):
    """Points of the head, in a cut through it: where they are when the mouth, open by g0, is open by g1. They keep their place on the lips."""
    u = np.linspace(0, 1, 220)
    curve = []
    for g in (g0, g1):
        z, a, wide = W.lips(u, g)
        t = np.gradient(np.stack([z, a], 1), axis=0)
        curve.append((np.stack([z, a], 1), t / np.linalg.norm(t, axis=1, keepdims=True), W.folding(a, wide)))
    (P0, T0, D0), (P1, T1, D1) = curve
    q, _ = _nearest(np.stack([ahead, r, 0 * r], 1), np.concatenate([P0, np.zeros((len(u), 1))], 1), len(u))
    k = np.minimum(q.astype(int), len(u) - 2)
    f = (q - k)[:, None]
    at = lambda A: A[k] * (1 - f) + A[k + 1] * f if A.ndim == 2 else A[k] * (1 - f[:, 0]) + A[k + 1] * f[:, 0]
    e, t0, t1 = np.stack([ahead, r], 1) - at(P0), at(T0), at(T1)
    along, off = (e * t0).sum(1), e[:, 1] * t0[:, 0] - e[:, 0] * t0[:, 1]
    off = np.where((off < -0.5) & (q < W.RIM * len(u)), off * (at(D1) + 0.3) / (at(D0) + 0.3), off)              # the folds outside flatten as it opens
    out = at(P1) + along[:, None] * t1 + off[:, None] * np.stack([-t1[:, 1], t1[:, 0]], 1)
    return out[:, 0], np.maximum(out[:, 1], 0.05)


def followed(p, t0, t1, plain):
    """Points (metres, the worm's axes) at the moment t0: where they are at t1. The hide moves, and the ground round it (plain: worm_ground.Plain)."""
    a, b = K.Line(t0), K.Line(t1)
    s = np.arange(-14.0, max(K.out(t0) + 12, -8.0), 0.5)
    q, d = _nearest(p / W.SCALE, a.at(s)[0], len(s))
    q = s[0] + 0.5 * q
    ground = plain.lifted(p[:, 0], p[:, 1], t0)
    on = (d < K.girth(q, K.gape(t0)) + np.where(q < 15, 5.0, 3.6)) & (p[:, 2] > ground + 4)               # with its proudest rings and the tips of its lips
    out = p.copy()
    out[:, 2] += np.where(~on & (p[:, 2] < ground + 9), plain.lifted(p[:, 0], p[:, 1], t1) - ground, 0)
    if not on.any():
        return out, on
    s0, A = q[on].astype(float), a.at(q[on])
    e = p[on] / W.SCALE - A[0]
    x, y, z = ((e * A[k]).sum(1) for k in (1, 2, 3))
    r, s1 = np.maximum(np.hypot(y, z), 1e-3), s0.copy()
    grown = (1 + K.swell(s0, t1)) / (1 + K.swell(s0, t0))
    head = (s0 < 15) | (r < 0.88 * K.girth(s0, K.gape(t0)))                              # its lips, and all that is within them
    if head.any() and abs(K.gape(t0) - K.gape(t1)) > 1e-5:
        ahead, wide = _yawn(-s0[head], r[head], K.gape(t0), K.gape(t1))
        s1[head], grown[head] = -ahead, wide / r[head]
    B = b.at(s1)
    out[on] = W.SCALE * (B[0] + x[:, None] * B[1] + (y * grown)[:, None] * B[2] + (z * grown)[:, None] * B[3])
    return out, on


@nb.njit(fastmath=True, inline="always")
def _w(f):
    return ((-0.5 * f + 1.0) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1.0, ((-1.5 * f + 2.0) * f + 0.5) * f, (0.5 * f - 0.5) * f * f


@nb.njit(parallel=True, fastmath=True, cache=True)
def _with_nearest(F, D, reach=2):
    """Next to an edge, a pixel holds a little of what is in front: it goes with it, or it would leave a line where it was."""
    h, w = D.shape
    F1, D1 = F.copy(), D.copy()
    for i in nb.prange(h):
        for j in range(w):
            best = 0.97 * D[i, j]
            for y in range(max(i - reach, 0), min(i + reach + 1, h)):
                for x in range(max(j - reach, 0), min(j + reach + 1, w)):
                    if D[y, x] < best:
                        best = D1[i, j] = D[y, x]
                        F1[i, j] = F[y, x]
    return F1, D1


@nb.njit(parallel=True, fastmath=True, cache=True)
def _pull(C, F, D, own, h, w):
    """C (h, w, n) carried by the movement F of its pixels; D: how far what they go with will be; own: how far they will be themselves. Also how sure we are of each new pixel."""
    n = C.shape[2]
    out, dist, sure = np.zeros((h, w, n), np.float32), np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
    for i in nb.prange(h):
        for j in range(w):
            best = 1e9
            by = bx = 0.0
            for sy, sx in ((0, 0), (-7, 0), (7, 0), (0, -7), (0, 7)):                      # the nearest thing that comes here wins
                y, x = i + sy * 1.0, j + sx * 1.0
                e = 9.0
                for _ in range(6):
                    a, b = min(max(int(y + 0.5), 0), h - 1), min(max(int(x + 0.5), 0), w - 1)
                    ny, nx = i - F[a, b, 1], j - F[a, b, 0]
                    e = abs(ny - y) + abs(nx - x)
                    y, x = ny, nx
                a, b = min(max(int(y + 0.5), 0), h - 1), min(max(int(x + 0.5), 0), w - 1)
                e = abs(i - F[a, b, 1] - y) + abs(j - F[a, b, 0] - x)
                if e < 0.6 and D[a, b] < best * 0.98:
                    best, by, bx = D[a, b], y, x
            if best > 9e8 and best < 1e9 or best == 1e9:
                by, bx = i - F[i, j, 1], j - F[i, j, 0]
                sure[i, j] = 0.00001                                                        # nothing comes here: anything else is a better guess
            elif by < -0.5 or bx < -0.5 or by > h - 0.5 or bx > w - 0.5:
                sure[i, j] = 0.01                                                            # from outside the picture: its edge is a fair guess
            else:
                sure[i, j] = 1.0
            by, bx = min(max(by, 0.0), h - 1.0), min(max(bx, 0.0), w - 1.0)
            y0, x0 = int(by), int(bx)
            wy, wx = _w(by - y0), _w(bx - x0)
            for c in range(n):
                s, lo, hi = 0.0, 1e9, -1e9
                for a in range(4):
                    for b in range(4):
                        v = C[min(max(y0 + a - 1, 0), h - 1), min(max(x0 + b - 1, 0), w - 1), c]
                        s += wy[a] * wx[b] * v
                        if 0 < a < 3 and 0 < b < 3:
                            lo, hi = min(lo, v), max(hi, v)
                out[i, j, c] = min(max(s, lo), hi)
            dist[i, j] = own[min(int(by + 0.5), h - 1), min(int(bx + 0.5), w - 1)]
    return out, dist, sure


def carried(picture, far, seen, there, turn, t0, t1, plain):
    """A picture (h, w, n) taken at t0 as the camera `there` sees it at t1. turn(points, vectors?): from the desert to the worm's axes."""
    h, w = far.shape
    f = seen["lens"] / 36.0 * w
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    ray = np.stack([(x + 0.5 - w / 2) / f, (h / 2 - y - 0.5) / f, -np.ones((h, w))], -1)
    d = np.minimum(far, 60000.0)
    eye0, M0 = turn(np.array(seen["eye"])), np.stack([turn(r, True) for r in np.array(seen["axes"]).T])
    eye1, M1 = turn(np.array(there["eye"])), np.stack([turn(r, True) for r in np.array(there["axes"]).T])
    p = eye0 + (ray * d[..., None]) @ M0
    near = far < 9000
    p[near] = followed(p[near], t0, t1, plain)[0]
    c = (p - eye1) @ M1.T
    z = np.maximum(-c[..., 2], 1.0)
    F = np.stack([w / 2 - 0.5 + f * c[..., 0] / z - x, h / 2 - 0.5 - f * c[..., 1] / z - y], -1).astype(np.float32)
    own = np.where(far > 60000, 1e8, z).astype(np.float32)
    return _pull(picture.astype(np.float32), *_with_nearest(F, own), own, h, w)


def between(a, b, there, turn, ta, tb, t, plain):
    """a, b: (picture, far, seen) before and after. Returns the picture and the distances at the moment t."""
    A, Da, sa = carried(shown(a[0]), *a[1:], there, turn, ta, t, plain)
    B, Db, sb = carried(shown(b[0]), *b[1:], there, turn, tb, t, plain)
    k = min(max((t - ta) / max(tb - ta, 1e-6), 0.0), 1.0)
    wa, wb = (1 - k) * sa, k * sb
    hidden = np.abs(Da - Db) > 0.03 * np.minimum(Da, Db)                              # they disagree: the nearest is what is seen, if it is sure
    wa, wb = np.where(hidden & (Da > Db) & (sb > 0.5), wa * 0.02, wa), np.where(hidden & (Db > Da) & (sa > 0.5), wb * 0.02, wb)
    s = wa + wb
    return light((A * wa[..., None] + B * wb[..., None]) / s[..., None]), np.where(wa > wb, Da, Db)


@nb.njit(parallel=True, fastmath=True, cache=True)
def _passing(D, F, step, reach=30):
    """On a coarse grid: how far what is there goes while the shutter is open, or what passes in front of it if that goes further. D: how far, F: motion in pixels."""
    h, w = D.shape
    V = F.copy()
    for i in nb.prange(h):
        for j in range(w):
            most = 1.15 * np.sqrt(F[i, j, 0] ** 2 + F[i, j, 1] ** 2) + 1.0
            for a in range(max(i - reach, 0), min(i + reach + 1, h)):
                for b in range(max(j - reach, 0), min(j + reach + 1, w)):
                    if D[a, b] < 0.96 * D[i, j]:
                        fx, fy = F[a, b, 0], F[a, b, 1]
                        long = np.sqrt(fx * fx + fy * fy)
                        if long > most:
                            x, y = (j - b) * step, (i - a) * step
                            if abs(x * fx + y * fy) < long * (0.5 * long + step) and abs(x * fy - y * fx) < long * step:       # its trail goes over this place
                                most, V[i, j, 0], V[i, j, 1] = long, fx, fy
    return V


@nb.njit(parallel=True, fastmath=True, cache=True)
def _own(far, D, F, step):
    """The motion of every pixel, from the coarse grid: taken from the points that are as far as it is, so that an edge stays an edge. A pixel that is half on
    one thing and half on another goes with the nearest."""
    h, w = far.shape
    H, W_ = D.shape
    out = np.empty((h, w, 2), np.float32)
    for i in nb.prange(h):
        for j in range(w):
            y, x, z = min(i / step, H - 1.001), min(j / step, W_ - 1.001), min(far[i, j], 60000.0)
            a, b = int(y), int(x)
            s = u = v = 0.0
            first, c, e = 1e9, a, b
            for da in range(max(a - 1, 0), min(a + 3, H)):
                for db in range(max(b - 1, 0), min(b + 3, W_)):
                    g = max(1.6 - abs(y - da), 0.0) * max(1.6 - abs(x - db), 0.0) * np.exp(-60.0 * abs(D[da, db] - z) / min(D[da, db], z))
                    s, u, v = s + g, u + g * F[da, db, 0], v + g * F[da, db, 1]
                    if D[da, db] < first:
                        first, c, e = D[da, db], da, db
            if s > 0.05:
                out[i, j, 0], out[i, j, 1] = u / s, v / s
            else:
                out[i, j] = F[c, e]
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _agreed(F):
    """Motion of every pixel, less the few that go like none of their neighbours: they take the motion most of these agree on."""
    h, w, _ = F.shape
    out = F.copy()
    for i in nb.prange(h):
        for j in range(w):
            alike = 0
            for a in range(max(i - 2, 0), min(i + 3, h)):
                for b in range(max(j - 2, 0), min(j + 3, w)):
                    alike += abs(F[a, b, 0] - F[i, j, 0]) + abs(F[a, b, 1] - F[i, j, 1]) < 1.0 + 0.1 * (abs(F[i, j, 0]) + abs(F[i, j, 1]))
            if alike < 9:
                least = 1e30
                for a in range(max(i - 2, 0), min(i + 3, h)):
                    for b in range(max(j - 2, 0), min(j + 3, w)):
                        s = 0.0
                        for c in range(max(i - 2, 0), min(i + 3, h)):
                            for d in range(max(j - 2, 0), min(j + 3, w)):
                                s += abs(F[a, b, 0] - F[c, d, 0]) + abs(F[a, b, 1] - F[c, d, 1])
                        if s < least:
                            least, out[i, j, 0], out[i, j, 1] = s, F[a, b, 0], F[a, b, 1]
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _behind(px, far):
    """The picture where a nearer thing touches it, without the colour that thing leaves on the pixels along its edge."""
    h, w, n = px.shape
    touched = np.zeros((h, w), nb.boolean)
    for i in nb.prange(h):
        for j in range(w):
            for a in range(max(i - 1, 0), min(i + 2, h)):
                for b in range(max(j - 1, 0), min(j + 2, w)):
                    touched[i, j] |= far[a, b] < 0.96 * far[i, j]
    out = px.copy()
    for i in nb.prange(h):
        for j in range(w):
            if touched[i, j]:
                s = 0.0
                for a in range(max(i - 3, 0), min(i + 4, h)):
                    for b in range(max(j - 3, 0), min(j + 4, w)):
                        if not touched[a, b] and abs(far[a, b] - far[i, j]) < 0.05 * far[i, j]:
                            t = 1.0 / ((a - i) ** 2 + (b - j) ** 2)
                            if s == 0.0:
                                out[i, j] = 0.0
                            s += t
                            for e in range(n):
                                out[i, j, e] += t * px[a, b, e]
                if s > 0:
                    for e in range(n):
                        out[i, j, e] /= s
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _smear(px, back, far, F, V, step, most=260):
    """Each pixel is the mean of what goes by it while the shutter is open. F: how far each pixel goes. V: the same for what passes in front, coarse grid.
    What is behind (back) shows for the rest of the time, so an edge that moves is soft on both sides."""
    h, w, n = px.shape
    out = np.empty_like(px)
    for i in nb.prange(h):
        quick, slow, mine = np.empty(n, np.float32), np.empty(n, np.float32), np.empty(n, np.float32)
        for j in range(w):
            fx, fy = F[i, j, 0], F[i, j, 1]
            own = np.sqrt(fx * fx + fy * fy)
            r = np.sin(i * 12.9898 + j * 78.233) * 43758.5453                                  # the coarse grid is read a little beside, at random: its squares do not show
            r -= np.floor(r)
            u = r * 57.0 - np.floor(r * 57.0)
            vx, vy = V[min(int(i / step + r), V.shape[0] - 1), min(int(j / step + u), V.shape[1] - 1)]
            long = np.sqrt(vx * vx + vy * vy)
            passes = long > 1.15 * own + 2.0                                                   # something quicker passes in front of this pixel
            for turn in range(2 if passes else 1):                                             # its own trail, then the one of what passes in front of it
                gx, gy, way = (vx, vy, long) if turn else (fx, fy, own)
                source = back if passes and not turn else px                                   # nothing of what passes in front may stay on what is behind
                m = min(max(int(way) + 1, 1), most)
                quick[:], slow[:] = 0.0, 0.0
                nq, rest, ns = 0.0, 0.0, 0.0
                for q in range(m):
                    k = (q + 0.5) / m - 0.5
                    y, x = min(max(i + k * gy, 0.0), h - 1.001), min(max(j + k * gx, 0.0), w - 1.001)
                    a, b = int(y), int(x)
                    f, g = y - a, x - b
                    c, d = a + (f > 0.5), b + (g > 0.5)
                    if passes and (far[c, d] < 0.96 * far[i, j]) != (turn == 1):
                        t = 0.0                                                                 # what passes in front is counted once, in its own trail
                    elif turn:
                        t = min(max(1.0 + 0.25 * (0.5 * np.sqrt(F[c, d, 0] ** 2 + F[c, d, 1] ** 2) - abs(k) * way), 0.0), 1.0)          # 1: goes far enough to come here
                    elif way > 2.0:
                        t = min(max(1.4 - 4.0 * ((F[c, d, 0] - gx) ** 2 + (F[c, d, 1] - gy) ** 2) / (way * way), 0.0), 1.0)              # 1: goes the same way
                    else:
                        t = 1.0
                    if t > 0:
                        nq += t
                        for e in range(n):
                            quick[e] += t * ((source[a, b, e] * (1 - g) + source[a, b + 1, e] * g) * (1 - f) + (source[a + 1, b, e] * (1 - g) + source[a + 1, b + 1, e] * g) * f)
                    if t < 1 and not turn and far[c, d] > 0.96 * far[i, j]:
                        rest += 1.0 - t
                        t = (1.0 - t) / (0.1 + abs(k))                                          # what is behind, hidden just now: like what shows nearest to it
                        ns += t
                        for e in range(n):
                            slow[e] += t * back[c, d, e]
                if turn:
                    for e in range(n):
                        mine[e] = quick[e] / m + mine[e] * (1.0 - nq / m)
                else:
                    for e in range(n):
                        mine[e] = (quick[e] + (slow[e] / ns * rest if ns > 0 else 0.0)) / (nq + rest)
            for e in range(n):
                out[i, j, e] = mine[e]
    return out


def _alone(px, share, far, own):
    """One of two things that share pixels, without the other: its colour and how far it is. Where it does not come, those of the nearest pixel where it does."""
    sure = share[..., 0] > 0.01
    if not sure.any() or not own.any():
        return px, far
    where = lambda no: tuple(distance_transform_edt(no, return_distances=False, return_indices=True))
    return (px / np.maximum(share, 0.01))[where(~sure)], far[where(~own)]


def blurred(px, far, seen, first, last, turn, t, shutter, plain, split):
    """The picture as a film camera takes it: what moves leaves a trail. first, last: the camera when the shutter opens and when it closes.
    Then, for the sand that lies between them: the share of each pixel that what is nearer than `split` takes, this alone, and what is behind it alone."""
    h, w = far.shape
    f = seen["lens"] / 36.0 * w
    y, x = np.meshgrid(np.arange(0, h, 4), np.arange(0, w, 4), indexing="ij")                          # one point out of sixteen is enough
    ray = np.stack([(x + 0.5 - w / 2) / f, (h / 2 - y - 0.5) / f, -np.ones(x.shape)], -1)
    d = np.minimum(far[::4, ::4], 60000.0)
    eye, M = turn(np.array(seen["eye"])), np.stack([turn(r, True) for r in np.array(seen["axes"]).T])
    p, at = eye + (ray * d[..., None]) @ M, []
    near = d < 9000
    for when, cam in ((t - shutter / 2, first), (t + shutter / 2, last)):
        q = p.copy()
        q[near] = followed(p[near], t, when, plain)[0]
        e, A = turn(np.array(cam["eye"])), np.stack([turn(r, True) for r in np.array(cam["axes"]).T])
        c = (q - e) @ A.T
        z = np.maximum(-c[..., 2], 1.0)
        at.append(np.stack([f * c[..., 0] / z, -f * c[..., 1] / z], -1))
    F = (at[1] - at[0]).astype(np.float32)
    d, far, before = d.astype(np.float32), far.astype(np.float32), far < split
    n, both = px.shape[2], np.dstack([px * before[..., None], px * ~before[..., None], before]).astype(np.float32)
    both = _smear(both, _behind(both, far), far, _agreed(_own(far, d, F, 4)), _passing(d, F, 4), 4)
    one, two, share = both[..., :n], both[..., n:-1], both[..., -1:]
    return one + two, (share, *_alone(one, share, far, before), *_alone(two, 1 - share, far, ~before))
