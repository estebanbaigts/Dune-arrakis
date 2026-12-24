"""The frames that Blender has not made, for a film where things go slowly. Plain numpy and numba, no Blender.

Each is put together from several of those that it has made, before and after: every one of their pixels is taken where it goes, the ground and the sky by the camera
alone, the machine and the people by what Blender says of them (film_harvester, `ways`). Those that Blender has made go through it too: what is left of
the noise of one is lost among the others, and nothing flickers."""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter, maximum_filter, minimum_filter

SKY = 60000.0                                                          # metres: farther than this there is only sky


@nb.njit(parallel=True, cache=True)
def _whose(far, near, N, P, high, w, h):
    """The machine and the people as the picture shows them: how far, where their pixels are a frame later and earlier, 1 where they fill the pixel. Then what is seen
    where they do not: 1 where that is known, and one over its distance (0 for the sky).
    The two do not know the same thing: `near` was asked at the very middle of each pixel, without the ground, which may hide what it met; `far` was asked a little
    to the side. And a pixel beside something nearer holds a little of it: it goes along with it, or every outline would leave a thread of itself behind.
    high: what is seen there stands too high, too close to be sand."""
    z, n, p = near.copy(), N.copy(), P.copy()
    fill, known, behind = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
    for i_ in nb.prange(h):
        i = np.int64(i_)
        for j in range(w):
            own, seen = near[i, j], far[i, j]
            shown = own < SKY and seen > own - max(0.3, 0.01 * own)
            first, i1, j1, gap, i2, j2 = 1e30, -1, -1, 1e30, -1, -1                                 # the nearest around; the one that is most like what is seen
            for y in range(-2, 3):
                for x in range(-2, 3):
                    if x * x + y * y > 5 or not (0 <= i + y < h and 0 <= j + x < w) or near[i + y, j + x] >= SKY:
                        continue
                    q = near[i + y, j + x]
                    if q < first:
                        first, i1, j1 = q, i + y, j + x
                    if abs(q - seen) < gap:
                        gap, i2, j2 = abs(q - seen), i + y, j + x
            like = gap < max(0.3, 0.01 * seen) or high[i, j]
            a, b = -1, -1
            if shown:
                a, b = i, j
                if first < 0.97 * own:
                    a, b = i1, j1
            elif own >= SKY and first < 1.03 * seen:
                a, b = i1, j1
            elif like and i2 >= 0:                                                                   # something hides it, or it was missed: another part of the machine. If not, the sand
                a, b = i2, j2
            fill[i, j] = 1.0 if shown or (own < SKY and like) else 0.0
            if a >= 0:
                z[i, j] = near[a, b]
                for e in range(2):
                    n[i, j, e], p[i, j, e] = N[a, b, e], P[a, b, e]
            elif high[i, j] and seen < SKY:                                                          # a cable, thinner than a pixel: it goes ahead like the rest
                z[i, j], fill[i, j] = seen, 1.0
                for e in range(2):
                    n[i, j, e] = p[i, j, e] = np.nan
            else:
                z[i, j] = 1e10
            if fill[i, j] == 0 and seen > 1.03 * first or first > SKY and z[i, j] > SKY:
                known[i, j], behind[i, j] = 1.0, 1.0 / seen if seen < SKY else 0.0
    return z, n, p, fill, known, behind


@nb.njit(parallel=True, cache=True)
def _follow(far, near, N, P, A, B, C, go, steps, lens, w, h):
    """Where each pixel goes (dx, dy) and how far it is then. A: the camera of this picture, B and C: one frame later and earlier, each (eye, right, up, back) as rows;
    the last camera is that of the picture that is wanted, `steps` frames away. near: how far the machine is, where it is. N, P: where its pixels are a frame later and earlier."""
    out = np.empty((h, w, 3), np.float32)
    to = steps[1]
    for i in nb.prange(h):
        X = np.empty(3)
        for j in range(w):
            z = far[i, j]
            a, b = (j + 0.5 - w / 2) / lens, (h / 2 - i - 0.5) / lens
            it = near[i, j] < SKY
            if it:
                z = near[i, j]
            sky = z > SKY
            for e in range(3):
                X[e] = a * A[1, e] + b * A[2, e] - A[3, e]
                if not sky:
                    X[e] = A[0, e] + z * X[e]
            if it:                                                                         # what it does besides going ahead: seen in the plane of the picture
                n0, n1, p0, p1 = N[i, j, 0], N[i, j, 1], P[i, j, 0], P[i, j, 1]
                r = np.zeros((2, 2))
                for k in range(2):
                    Q, s = (B, 1.0) if k == 0 else (C, -1.0)
                    y0, y1, y2 = X[0] + s * go[0] - Q[0, 0], X[1] + s * go[1] - Q[0, 1], X[2] + s * go[2] - Q[0, 2]
                    d = -(y0 * Q[3, 0] + y1 * Q[3, 1] + y2 * Q[3, 2])
                    x_, y_ = w / 2 - 0.5 + lens * (y0 * Q[1, 0] + y1 * Q[1, 1] + y2 * Q[1, 2]) / d, h / 2 - 0.5 - lens * (y0 * Q[2, 0] + y1 * Q[2, 1] + y2 * Q[2, 2]) / d
                    r[k, 0], r[k, 1] = s * (j + (n0 if k == 0 else p0) - x_), s * (i + (n1 if k == 0 else p1) - y_)
                if n0 != n0:
                    r[:] = 0.0
                k = 0 if r[0, 0] ** 2 + r[0, 1] ** 2 <= r[1, 0] ** 2 + r[1, 1] ** 2 else 1        # belts and chains jump back by one link now and then: the smaller of the two is right
                q0, q1 = r[k, 0], r[k, 1]
                if (r[0, 0] - r[1, 0]) ** 2 + (r[0, 1] - r[1, 1]) ** 2 < 0.25 * (q0 * q0 + q1 * q1) + 0.25:
                    q0, q1 = 0.5 * (r[0, 0] + r[1, 0]), 0.5 * (r[0, 1] + r[1, 1])
                l = z / lens * to
                for e in range(3):
                    X[e] += to * go[e] + l * (q0 * A[1, e] - q1 * A[2, e])
            D = C if steps[0] < 0 else B
            y0, y1, y2 = (X[0], X[1], X[2]) if sky else (X[0] - D[4, 0], X[1] - D[4, 1], X[2] - D[4, 2])
            d = -(y0 * D[7, 0] + y1 * D[7, 1] + y2 * D[7, 2])
            if d < 0.05:
                out[i, j, 0], out[i, j, 1], out[i, j, 2] = 1e6, 1e6, z
                continue
            out[i, j, 0] = w / 2 - 0.5 + lens * (y0 * D[5, 0] + y1 * D[5, 1] + y2 * D[5, 2]) / d - j
            out[i, j, 1] = h / 2 - 0.5 - lens * (y0 * D[6, 0] + y1 * D[6, 1] + y2 * D[6, 2]) / d - i
            out[i, j, 2] = 1e8 if sky else d                                                        # below what stands for "nothing" in _push
    return out


@nb.njit(fastmath=True, cache=True)
def _push(m, w, h):
    """What lands on each pixel of the new picture: the way it has come and how far it is; the nearest wins. 1e9: nothing."""
    out = np.full((h, w, 3), 1e9, np.float32)
    for i in range(h):
        for j in range(w):
            x, y, z = j + m[i, j, 0], i + m[i, j, 1], m[i, j, 2]
            if not (-1 < x < w and -1 < y < h):
                continue
            x0, y0 = int(np.floor(x)), int(np.floor(y))
            for k in range(4):
                a, b = x0 + (k & 1), y0 + (k >> 1)
                if abs(a - x) > 0.72 or abs(b - y) > 0.72 or a < 0 or b < 0 or a >= w or b >= h:
                    continue
                if z < out[b, a, 2] * 0.995 or (z < out[b, a, 2] * 1.005 and abs(a - x) + abs(b - y) < 0.5):
                    out[b, a, 0], out[b, a, 1], out[b, a, 2] = m[i, j, 0], m[i, j, 1], z
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _fill(m, w, h, reach=6):
    """Where nothing has landed: the way of the farthest thing near by. Returns the ways, and 1 where something had landed."""
    out, sure = m.copy(), np.ones((h, w), np.float32)
    for i in nb.prange(h):
        for j in range(w):
            if m[i, j, 2] < 1e9:
                continue
            sure[i, j], best = 0.0, -1.0
            for r in range(1, reach + 1):
                for k in range(8):
                    a, b = j + r * ((k in (0, 1, 2)) - (k in (4, 5, 6))), i + r * ((k in (2, 3, 4)) - (k in (6, 7, 0)))
                    if 0 <= a < w and 0 <= b < h and best < m[b, a, 2] < 1e9:
                        best = m[b, a, 2]
                        out[i, j, 0], out[i, j, 1], out[i, j, 2] = m[b, a, 0], m[b, a, 1], best
                if best > 0:
                    break
            if best < 0:
                out[i, j, 0] = out[i, j, 1] = 0.0
                out[i, j, 2] = 1e8
    return out, sure


@nb.njit(parallel=True, fastmath=True, cache=True)
def _fetch(px, m, w, h):
    """The picture px, each of its pixels gone its way. Read along smooth curves, never beyond the four pixels around."""
    c = px.shape[2]
    out = np.empty((h, w, c), np.float32)
    for i in nb.prange(h):
        u, v = np.empty(4), np.empty(4)
        for j in range(w):
            x, y = min(max(j - m[i, j, 0], 0.0), w - 1.0), min(max(i - m[i, j, 1], 0.0), h - 1.0)
            a, b = min(int(x), w - 2), min(int(y), h - 2)
            f, g = x - a, y - b
            for k, t in ((0, f), (1, g)):
                q = u if k == 0 else v
                q[0], q[1], q[2], q[3] = -0.5 * t + t * t - 0.5 * t ** 3, 1 - 2.5 * t * t + 1.5 * t ** 3, 0.5 * t + 2 * t * t - 1.5 * t ** 3, -0.5 * t * t + 0.5 * t ** 3
            for e in range(c):
                s, lo, hi = 0.0, 1e9, -1e9
                for p in range(4):
                    r = min(max(b + p - 1, 0), h - 1)
                    for q_ in range(4):
                        l = px[r, min(max(a + q_ - 1, 0), w - 1), e]
                        s += v[p] * u[q_] * l
                        if 0 < p < 3 and 0 < q_ < 3:
                            lo, hi = min(lo, l), max(hi, l)
                out[i, j, e] = min(max(s, lo), hi)
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _join(px, m, sure, weight, w, h):
    """The pictures that agree, together. Where they do not see the same thing, the one that saw it for certain, from the closest moment, is right."""
    n, c = px.shape[0], px.shape[3]
    out, far = np.empty((h, w, c), np.float32), np.empty((h, w), np.float32)
    for i in nb.prange(h):
        for j in range(w):
            lead, top = 0, -1.0
            for k in range(n):
                s = weight[k] * (0.02 + sure[k, i, j])
                if s > top:
                    lead, top = k, s
            z = m[lead, i, j, 2]
            total = 0.0
            for e in range(c):
                out[i, j, e] = 0.0
            for k in range(n):
                near = abs(m[k, i, j, 2] / z - 1)
                s = weight[k] * (1e-4 + sure[k, i, j] * max(1 - near / 0.06, 0.0) + (1.0 if k == lead else 0.0) * 1e-3)
                total += s
                for e in range(c):
                    out[i, j, e] += s * px[k, i, j, e]
            for e in range(c):
                out[i, j, e] /= total
            far[i, j] = z
    return out, far


def between(pictures, wanted, camera, go, reach, level=0.0):
    """The picture of frame `wanted`, how far everything is, how much of each pixel the machine and the people fill, and how far what is beside them is (it was
    told to go along with them there, and to be as near). pictures: frame -> (picture (h, w, channels), how far, how far the machine is, its pixels a frame
    later, a frame earlier); camera(frame): (eye, right, up, back, pixels for a distance of 1); go: metres that the machine goes in a frame, in the desert;
    reach: frames that are still heard; level: height of the ground under the machine."""
    end, some = camera(wanted), []
    for f, (px, far, near, N, P) in pictures.items():
        much = 1 - abs(f - wanted) / reach
        if much <= 0:
            continue
        h, w = far.shape
        to, lens = wanted - f, end[4]
        eye, right, up, back, _ = camera(f)
        y, x = (h / 2 - np.arange(h)[:, None] - 0.5) / lens, (np.arange(w)[None] + 0.5 - w / 2) / lens
        high = (far < 450) & (eye[2] - level + far * (x * right[2] + y * up[2] - back[2]) > 3.0)
        near, N, P, *more = _whose(far, near, N, P, high, w, h)
        px = np.dstack([px, *more])
        rows = lambda q: np.stack(q[:4]).astype(float)
        A, B, C, E = rows(camera(f)), rows(camera(f + 1)), rows(camera(f - 1)), rows(end)
        m = _follow(far, near, N, P, A, np.concatenate([B, E]), np.concatenate([C, E]), np.asarray(go, float), np.array([float(to), float(to)]), float(lens), w, h)
        m, sure = _fill(_push(m, w, h), w, h)
        some.append((_fetch(px, m, w, h), m, sure, much))
    if len(some) == 1:
        px, far = some[0][0], some[0][1][..., 2]
    else:
        px, far = _join(np.stack([q[0] for q in some]), np.stack([q[1] for q in some]), np.stack([q[2] for q in some]), np.array([q[3] for q in some]), w, h)
    filled, known, behind = px[..., -3], px[..., -2], px[..., -1]
    behind = np.where(known > 0.05, np.where(behind * SKY > known, known / np.maximum(behind, 1e-9), 1e10), np.where(far > SKY, 1e10, far)).astype(np.float32)
    return px[..., :-3], far, filled, behind


def outlines(px, far, filled, behind):
    """The pixels that the machine fills in part, taken apart: its own light, that of what is behind it, and the share of each. What floats between the two can then
    be laid between them. Returns the picture and the distances with whole pixels only, and what lib/sand_light wants to know (`soft`)."""
    inside, clear = minimum_filter(filled, 3) > 0.97, maximum_filter(filled, 3) < 0.03
    part = ~inside & ~clear
    deep = lambda q: np.where(q > SKY, 4 * SKY, q)[..., None]

    def around(a, how, *wide):
        """The mean of what is near by, on the first of these scales where there is enough of it. how: how much each pixel counts."""
        out, sure = np.zeros_like(a), np.zeros(far.shape, bool)
        for e in wide:
            k = gaussian_filter(how, e)
            now = part & ~sure & (k > 0.02)
            if now.any():
                some = np.stack([gaussian_filter(a[..., c] * how, e) for c in range(a.shape[2])], -1)
                out[now], sure[now] = some[now] / k[now][:, None], True
        return out, sure
    of = lambda q: q[..., :3] + q[..., 3:6]
    B, b_ = around(np.dstack([px, deep(behind)]).astype(np.float32), clear.astype(np.float32), 1.0, 2.4, 6.0, 15.0)
    # the machine's own light: from the pixels that hold nothing else, or the least of what is behind
    a, b = of(px), of(B)
    pure = (np.linalg.norm(a - b, axis=-1) / (np.linalg.norm(a, axis=-1) + np.linalg.norm(b, axis=-1) + 1e-6)) ** 4
    own = np.where(inside & (far < SKY), 1, np.where(part & b_ & (filled > 0.5) & (far < SKY), pure, 0)).astype(np.float32)
    near = np.where(far < SKY, far, 0)[..., None]
    F, f_ = around(np.dstack([px, near]).astype(np.float32), own, 1.0, 2.4, 6.0)
    met = (filled > 0.5) & (far < SKY)
    some, s_ = around(np.dstack([px, near]).astype(np.float32), met.astype(np.float32), 1.0, 2.4)
    usual = px[inside].mean(0) if inside.any() else np.zeros(px.shape[2], np.float32)
    lost = part & ~f_ & s_                                                                         # a cable, an aerial: never alone in its pixels. As dark as the rest of the machine, if that can be
    back = b[lost].sum(-1)
    darker = (of(some)[lost].sum(-1) - back) * np.sign((usual[:3] + usual[3:6]).sum() - back) > -0.1 * back
    F[lost] = some[lost]
    F[np.nonzero(lost)[0][darker], np.nonzero(lost)[1][darker], :-1] = usual
    F[part & s_, -1] = some[part & s_, -1]
    F[part & met, -1] = far[part & met]
    part &= b_ & (f_ | s_)
    a = px[part]
    f, b = F[part][:, :-1], B[part][:, :-1]
    seen, one, two = (q[:, :3] + q[:, 3:] for q in (a, f, b))
    way = one - two
    size = (way ** 2).sum(1)
    e = 0.02 * (one ** 2 + two ** 2).sum(1) + 1e-6
    k = np.clip((((seen - two) * way).sum(1) + e * gaussian_filter(filled, 0.8)[part]) / (size + e), 0, 1)[:, None]       # where their lights are alike: what the rays around have met
    rest = a - k * f - (1 - k) * b                                                                  # what the two do not explain goes to both: together they still make the picture
    f, b = np.maximum(f + rest, 0), np.maximum(b + rest, 0)
    share, near, beyond = np.zeros(far.shape, np.float32), far.copy(), far.copy()
    first, second = px.copy(), px.copy()
    share[part], first[part], second[part], near[part] = k[:, 0], f, b, F[part][:, -1]
    beyond[part] = np.where(B[part][:, -1] > SKY, 1e10, B[part][:, -1])
    whole = part & (share >= 0.99)
    far = np.where(whole, near, np.where(part, beyond, np.where(clear, behind, far))).astype(np.float32)
    return px, far, (share[..., None], first, near, second, beyond)
