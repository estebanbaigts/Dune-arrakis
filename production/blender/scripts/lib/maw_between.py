"""The pictures of the Gouffre that Blender has not made, and the trails of what moves. Plain numpy and numba, no Blender.

Its shape is known at every moment (maw_body, maw_motion, maw_ground), so nothing is guessed: a coarser mesh of all that moves is drawn as the camera saw it, each
pixel is told on which point of it it lies, and this point is found again at the other moment. How a picture is carried and smeared: lib/worm_between.
"""
from __future__ import annotations

import math

import numba as nb
import numpy as np

import maw_body as M
import maw_ground as G
import maw_motion as K
import maw_shots as S
import quick_view as Q
import worm_between as W


@nb.njit(parallel=True, fastmath=True, cache=True)
def _moved(tri, u, v, z, F, D, mesh, far, out, reach=3):
    """How far (metres, x y z) what each pixel shows goes. mesh: how far the coarse mesh is there, far: how far the picture says it is. Along the edges both do not
    agree: the nearest pixel where they do speaks for it."""
    h, w = tri.shape
    for i in nb.prange(h):
        for j in range(w):
            if far[i, j] > 9000:
                continue
            best, a, b = 1e9, -1, -1
            for r in range(reach + 1):
                for y in range(max(i - r, 0), min(i + r + 1, h)):
                    for x in range(max(j - r, 0), min(j + r + 1, w)):
                        if max(abs(y - i), abs(x - j)) != r or tri[y, x] < 0:
                            continue
                        e = abs(mesh[y, x] - far[i, j]) / far[i, j] + 0.004 * r
                        if e < best:
                            best, a, b = e, y, x
                if best < 0.012 + 0.004 * r:
                    break
            if a < 0 or best > 0.10:
                continue
            k, half = tri[a, b] // 2, tri[a, b] % 2
            p, q, s = F[k, 0], F[k, 1 + half], F[k, 2 + half]
            b1, b2 = u[a, b], v[a, b]
            w0, w1, w2 = (1 - b1 - b2) / z[p], b1 / z[q], b2 / z[s]
            t = w0 + w1 + w2
            for e in range(3):
                out[i, j, e] = (w0 * D[p, e] + w1 * D[q, e] + w2 * D[s, e]) / t


def axes(cam, turn):
    """A camera in the axes of the Gouffre: where it is, its axes as rows (right, up, back)."""
    return turn(np.array(cam["eye"])), np.stack([turn(r, True) for r in np.array(cam["axes"]).T])


class Shape:
    """All that moves in a shot, as one mesh, at any moment (metres, axes of the Gouffre)."""

    def __init__(self, name, plain, terrain, fine=0.34):
        self.shot, self.plain, self.name = S.SHOTS[name], plain, name
        self.rise = self.shot["clip"] == "Rise"
        self.rigid, self.arms, F, n = [], [], [], 0
        if not (self.rise and self.shot["end"] < 1.0):
            for key, p in M.body(fine).items():
                V, f = p.all()[:2]
                self.rigid.append((key[0], V.astype(np.float32)))
                F.append(f + n)
                n += len(V)
            for i in range(len(M.ARMS)):
                p, at = M.arm(i, fine)
                V, f = p.all()[:2]
                self.arms.append((V, at))
                F.append(f + n)
                n += len(V)
        x = np.arange(-1400.0, 1401.0, 9.0)
        self.X, self.Y = (v.astype(np.float32) for v in np.meshgrid(x, x))
        self.level = (terrain.round_it(self.X, self.Y) + S.hump(name, self.X, self.Y)).astype(np.float32)
        self.level_at = lambda x, y: (terrain.round_it(x, y) + S.hump(name, x, y)).astype(np.float32)
        a, b = self.X.shape
        i = np.arange(a - 1)[:, None] * b + np.arange(b - 1)[None]
        F.append(np.stack([i, i + 1, i + b + 1, i + b], -1).reshape(-1, 4) + n)
        self.F, self.last = np.concatenate(F).astype(np.int32), {}

    def ground(self, t0, t1):
        """The plain's points of the moment t0, where they are at t1."""
        a, b = (t0, t1) if self.rise else (30.0, 30.0)
        if t0 == t1:
            x, y, level = self.X, self.Y, self.level
        else:
            q = G.carried(np.stack([self.X, self.Y], -1), a, b).astype(np.float32)
            x, y = q[..., 0], q[..., 1]
            level = self.level_at(x, y)
        return np.stack([x, y, level + self.plain.height(x, y, b)], -1).reshape(-1, 3)

    def at(self, t0, t1):
        """Every point of the moment t0, as it is at t1."""
        k = (round(t0, 5), round(t1, 5))
        if k not in self.last:
            if len(self.last) > 5:
                self.last.pop(next(iter(self.last)))
            now, V = K.MOVES[self.shot["clip"]](t1), []
            V += [K.moved(v, now.body @ now.bones[b]) * 10 for b, v in self.rigid]
            V += [M.lay_arm(v, a, now.arms[i]) * 10 for i, (v, a) in enumerate(self.arms)]
            self.last[k] = np.concatenate([*V, self.ground(t0, t1)]).astype(np.float32)
        return self.last[k]

    def drawn(self, t, cam, turn, size):
        """What of it each pixel shows."""
        w, h = size
        V, (eye, A), f = self.at(t, t), axes(cam, turn), cam["lens"] / 36.0 * w
        c = (V - eye) @ A.T
        z = -c[:, 2]
        zz = np.where(np.abs(z) < 1e-4, 1e-4, z)
        x, y = w / 2 + f * c[:, 0] / zz, h / 2 - f * c[:, 1] / zz
        # in units of ten metres: quick_view leaves out what is closer than 0.02
        near, tri, u, v = Q._raster(x.astype(np.float64), y.astype(np.float64), (z / 10).astype(np.float64), self.F, w, h, False)
        return tri, u, v, (z / 10).astype(np.float64), np.where(tri >= 0, 10 / np.maximum(near, 1e-9), 1e9).astype(np.float32)

    def moves(self, t, times, cam, turn, far):
        """How far what each pixel shows goes, from the moment t to each of these."""
        h, w = far.shape
        tri, u, v, z, mesh = self.drawn(t, cam, turn, (w, h))
        V, out = self.at(t, t), []
        for t1 in times:
            d = np.zeros((h, w, 3), np.float32)
            _moved(tri, u, v, z, self.F, (self.at(t, t1) - V).astype(np.float32), mesh, far, d)
            out.append(d)
        return out


def places(far, cam, turn):
    """What each pixel shows: where it is."""
    h, w = far.shape
    f = cam["lens"] / 36.0 * w
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    ray = np.stack([(x + 0.5 - w / 2) / f, (h / 2 - y - 0.5) / f, -np.ones((h, w))], -1)
    eye, A = axes(cam, turn)
    return eye + (ray * np.minimum(far, 60000.0)[..., None]) @ A


def seen_from(p, cam, turn, w, h):
    """Where these places are in the picture of a camera (pixels), and how far."""
    f, (eye, A) = cam["lens"] / 36.0 * w, axes(cam, turn)
    c = (p - eye) @ A.T
    z = np.maximum(-c[..., 2], 1.0)
    return np.stack([w / 2 - 0.5 + f * c[..., 0] / z, h / 2 - 0.5 - f * c[..., 1] / z], -1), z


def carried(picture, far, seen, there, turn, shape, t0, t1):
    """A picture taken at t0 as the camera `there` sees it at t1."""
    h, w = far.shape
    p = places(far, seen, turn) + shape.moves(t0, (t1,), seen, turn, far)[0]
    at, z = seen_from(p, there, turn, w, h)
    y, x = np.meshgrid(np.arange(h), np.arange(w), indexing="ij")
    F = (at - np.stack([x, y], -1)).astype(np.float32)
    own = np.where(far > 60000, 1e8, z).astype(np.float32)
    return W._pull(picture.astype(np.float32), *W._with_nearest(F, own), own, h, w)


def between(a, b, there, turn, shape, ta, tb, t):
    """a, b: (picture, far, seen) before and after. The picture and the distances at the moment t."""
    A, Da, sa = carried(W.shown(a[0]), *a[1:], there, turn, shape, ta, t)
    B, Db, sb = carried(W.shown(b[0]), *b[1:], there, turn, shape, tb, t)
    k = min(max((t - ta) / max(tb - ta, 1e-6), 0.0), 1.0)
    k = k * k * (3 - 2 * k)
    wa, wb = (1 - k) * sa, k * sb
    hidden = np.abs(Da - Db) > 0.03 * np.minimum(Da, Db)                              # they disagree: the nearest is what is seen, if it is sure
    wa, wb = np.where(hidden & (Da > Db) & (sb > 0.5), wa * 0.02, wa), np.where(hidden & (Db > Da) & (sa > 0.5), wb * 0.02, wb)
    s = wa + wb
    return W.light((A * wa[..., None] + B * wb[..., None]) / s[..., None]), np.where(wa > wb, Da, Db)


def blurred(px, far, seen, first, last, turn, shape, t, shutter):
    """The picture as a film camera takes it: what moves leaves a trail. first, last: the camera when the shutter opens and when it closes."""
    h, w = far.shape
    p, at = places(far, seen, turn), []
    before, after = shape.moves(t, (t - shutter / 2, t + shutter / 2), seen, turn, far)
    for d, cam in ((before, first), (after, last)):
        at.append(seen_from(p + d, cam, turn, w, h)[0])
    F = np.clip(at[1] - at[0], -250, 250).astype(np.float32)
    far = far.astype(np.float32)
    if np.abs(F).max() < 0.7:
        return px
    d = np.minimum(far, 60000.0).astype(np.float32)
    return W._smear(px.astype(np.float32), W._behind(px.astype(np.float32), far), far, W._agreed(F), W._passing(d[::4, ::4].copy(), F[::4, ::4].copy(), 4), 4)


def camera(name, f, seen, stand):
    """The camera of a frame that Blender has not made (or of a moment between two); seen: one of the same shot. stand(x, y, t): how high the sand is there."""
    t = S.when(name, f)
    eye, at = S.camera(name, t, lambda x, y: stand(x, y, t))
    eye, at = S.desert(eye, seen["ground"]), S.desert(at, seen["ground"])
    return dict(seen, eye=[float(v) for v in eye], axes=W.look(eye, at, S.shake(name, t)).tolist())
