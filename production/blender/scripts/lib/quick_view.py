"""A quick picture of a mesh, without Blender: the sun and its shadows, the open sky, the haze. To judge a shape or a movement in a second or two; never a finished picture."""
from __future__ import annotations

import math

import numba as nb
import numpy as np


@nb.njit(parallel=True, fastmath=True, cache=True)
def _raster(x, y, z, F, W, H, flat):
    """Nearest triangle in each pixel: how far (1/z, or -z when flat), which one, and where in it."""
    far, tri = np.full((H, W), -1e30, np.float32), np.full((H, W), -1, np.int32)
    u, v = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    bands = 16
    for b in nb.prange(bands):
        lo, hi = H * b // bands, H * (b + 1) // bands
        for i in range(len(F)):
            for half in range(2):
                p, q, r = F[i, 0], F[i, 1 + half], F[i, 2 + half]
                if q == r or (not flat and (z[p] < 0.02 or z[q] < 0.02 or z[r] < 0.02)):
                    continue
                y0, y1 = min(y[p], y[q], y[r]), max(y[p], y[q], y[r])
                if y1 < lo or y0 >= hi:
                    continue
                x0, x1 = min(x[p], x[q], x[r]), max(x[p], x[q], x[r])
                if x1 < 0 or x0 >= W:
                    continue
                area = (x[q] - x[p]) * (y[r] - y[p]) - (x[r] - x[p]) * (y[q] - y[p])
                if abs(area) < 1e-12:
                    continue
                dp, dq, dr = (-z[p], -z[q], -z[r]) if flat else (1 / z[p], 1 / z[q], 1 / z[r])
                for j in range(max(int(math.ceil(y0 - 0.5)), lo), min(int(math.floor(y1 - 0.5)) + 1, hi)):
                    for k in range(max(int(math.ceil(x0 - 0.5)), 0), min(int(math.floor(x1 - 0.5)) + 1, W)):
                        X, Y = k + 0.5, j + 0.5
                        b1 = ((X - x[p]) * (y[r] - y[p]) - (x[r] - x[p]) * (Y - y[p])) / area
                        b2 = ((x[q] - x[p]) * (Y - y[p]) - (X - x[p]) * (y[q] - y[p])) / area
                        if b1 < -1e-5 or b2 < -1e-5 or b1 + b2 > 1.00001:
                            continue
                        d = dp + b1 * (dq - dp) + b2 * (dr - dp)
                        if d > far[j, k]:
                            far[j, k], tri[j, k], u[j, k], v[j, k] = d, 2 * i + half, b1, b2
    return far, tri, u, v


@nb.njit(parallel=True, fastmath=True, cache=True)
def _shade(far, tri, u, v, z, F, P, N, C, G, sun, eye, S, frame, cell, bias, light, sky, ground, haze, vis, back, glow):
    H, W = tri.shape
    out = np.empty((H, W, 3), np.float32)
    n_ = S.shape[0]
    for j in nb.prange(H):
        for k in range(W):
            if tri[j, k] < 0:
                for e in range(3):
                    out[j, k, e] = back[j, k, e]
                continue
            i, half = tri[j, k] // 2, tri[j, k] % 2
            p, q, r = F[i, 0], F[i, 1 + half], F[i, 2 + half]
            b1, b2 = u[j, k], v[j, k]
            w = np.array([(1 - b1 - b2) / z[p], b1 / z[q], b2 / z[r]])
            w /= w.sum()
            pos, n, c = np.empty(3), np.empty(3), np.empty(3)
            for e in range(3):
                pos[e] = w[0] * P[p, e] + w[1] * P[q, e] + w[2] * P[r, e]
                n[e] = w[0] * N[p, e] + w[1] * N[q, e] + w[2] * N[r, e]
                c[e] = w[0] * C[p, e] + w[1] * C[q, e] + w[2] * C[r, e]
            gl = w[0] * G[p] + w[1] * G[q] + w[2] * G[r]
            n /= np.sqrt((n * n).sum()) + 1e-9
            to = eye - pos
            dist = np.sqrt((to * to).sum())
            to /= dist
            if (to * n).sum() < 0:
                n = -n
            nl = (n * sun).sum()
            open_ = 0.0
            if nl > 0 and gl < 2:
                a = pos + n * bias * 1.5
                sx, sy, sz = (a * frame[0]).sum() / cell + n_ / 2, (a * frame[1]).sum() / cell + n_ / 2, (a * frame[2]).sum()
                for dj in range(-1, 2):
                    for dk in range(-1, 2):
                        jj, kk = int(sy + dj * 0.8), int(sx + dk * 0.8)
                        open_ += 1.0 if not (0 <= jj < n_ and 0 <= kk < n_) or -S[jj, kk] > -sz - bias else 0.0
                open_ /= 9
            # how much of the sky it sees, from the picture itself
            occ, m = 0.0, 0
            for ring in range(1, 4):
                for a_ in range(8):
                    th = a_ * 0.785 + ring * 0.4 + ((j * 7 + k * 13) % 16) * 0.05
                    rr = ring * ring * 2.2 * (W / 960)
                    jj, kk = int(j + rr * math.sin(th)), int(k + rr * math.cos(th))
                    if 0 <= jj < H and 0 <= kk < W:
                        m += 1
                        if tri[jj, kk] >= 0:
                            gap = (1 / far[j, k] - 1 / far[jj, kk]) / (dist * rr / W * 2.2 + 1e-6)
                            if gap > 0.12:
                                occ += min(gap, 1.0) * max(0.0, 1.0 - 0.05 * gap)
            ao = 1 - 0.85 * occ / max(m, 1)
            h = np.empty(3)
            for e in range(3):
                h[e] = sun[e] + to[e]
            h /= np.sqrt((h * h).sum())
            spec = max((h * n).sum(), 0.0) ** (8 + 60 * gl) * (0.05 + 0.8 * gl * gl)
            up = 0.5 + 0.5 * n[2]
            fog = math.exp(-dist / vis)
            for e in range(3):
                if gl >= 2:                                        # it burns by itself
                    val = c[e]
                else:
                    val = c[e] * (light[e] * max(nl, 0.0) * open_ + ao * (sky[e] * up + ground[e] * (1 - up))) + spec * light[e] * open_ * 0.30 * (nl > 0)
                out[j, k, e] = val * fog + haze[e] * (1 - fog)
    return out


def normals(V, F):
    a = np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]])
    N = np.stack([sum(np.bincount(F[:, j], a[:, e], len(V)) for j in range(4)) for e in range(3)], 1)
    return (N / np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12)).astype(np.float32)


def picture(V, F, C, G, eye, at, lens=24, size=(960, 540), sun=(66, 20), light=3.4, vis=2600.0, shadow=2048, reach=None, N=None, exposure=1.0, haze=(0.74, 0.60, 0.46)):
    """V, F, C, G: points, quads, colour and polish of each point (a polish of 2 or more: it burns by itself). sun: bearing and height, degrees."""
    V, F, C, G = np.asarray(V, np.float32), np.asarray(F, np.int32), np.asarray(C, np.float32), np.asarray(G, np.float32)
    N = normals(V, F) if N is None else N
    eye, at = np.asarray(eye, float), np.asarray(at, float)
    W, H = size
    b = (eye - at) / np.linalg.norm(eye - at)
    r = np.cross((0, 0, 1.0), b)
    r /= np.linalg.norm(r)
    up = np.cross(b, r)
    q = V - eye
    z = -(q @ b)
    f = lens / 36 * W
    zz = np.where(np.abs(z) < 1e-6, 1e-6, z)
    x, y = W / 2 + f * (q @ r) / zz, H / 2 - f * (q @ up) / zz
    far, tri, u, v = _raster(x.astype(np.float64), y.astype(np.float64), z.astype(np.float64), F, W, H, False)
    a, e = (math.radians(k) for k in sun)
    s = np.array([math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e)])
    s1 = np.cross((0, 0, 1.0), s)
    s1 /= np.linalg.norm(s1)
    s2 = np.cross(s, s1)
    mid = V[tri[tri >= 0] // 2 % len(V)].mean(0) * 0 + at
    reach = reach or 190.0
    cell = 2 * reach / shadow
    d = V - mid
    S = _raster((d @ s1 / cell + shadow / 2).astype(np.float64), (d @ s2 / cell + shadow / 2).astype(np.float64), -(d @ s).astype(np.float64), F, shadow, shadow, True)[0]
    # the sky: one smooth fade
    jj, kk = np.mgrid[0:H, 0:W]
    ray = (kk + 0.5 - W / 2)[..., None] / f * r - (jj + 0.5 - H / 2)[..., None] / f * up - b
    ray /= np.linalg.norm(ray, axis=-1, keepdims=True)
    k = np.clip(ray[..., 2], 0, 1) ** 0.55
    near = np.clip(ray @ s, 0, 1)
    haze = np.array(haze)
    back = haze * (1 - k)[..., None] + np.array([0.26, 0.33, 0.42]) * k[..., None] + (0.5 * near ** 6 + 2.0 * near ** 160)[..., None] * np.array([1.0, 0.82, 0.60])
    # shadows are measured from the middle of the picture
    P = V - mid
    px = _shade(far, tri, u, v, z.astype(np.float64), F, P.astype(np.float64), N.astype(np.float64), C.astype(np.float64), G.astype(np.float64), s, eye - mid, S, np.stack([s1, s2, s]), cell, 2.2 * cell,
                np.array([1.0, 0.80, 0.58]) * light, np.array([0.55, 0.62, 0.72]) * 0.9, np.array([0.62, 0.45, 0.30]) * 0.55, haze * 0.95, vis, back, 1.0)
    px = px * exposure
    px = px * (2.51 * px + 0.03) / (px * (2.43 * px + 0.59) + 0.14)
    return (np.clip(px, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)


def gather(pieces):
    """One mesh out of many: (V, F, C, G) each."""
    n, F = 0, []
    for V, f, _, _ in pieces:
        F.append(f + n)
        n += len(V)
    return np.concatenate([p[0] for p in pieces]), np.concatenate(F), np.concatenate([p[2] for p in pieces]), np.concatenate([p[3] for p in pieces])
