"""Volumes: what lies inside a closed skin, how far every cell is from it, and back to a skin. Metres; arrays are [z, y, x]; negative inside.

    v = Volume(lo, hi, 0.0025)
    d = v.of(points, tris)              signed distance to a closed mesh
    d = v.closed(d, 0.02)               its hollows filled as by a ball of 2 cm (fingers of a mitten, toes of a boot)
    points, quads = v.skin(d)
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy import ndimage as ndi

import rock


@nb.njit(cache=True)
def _crossings(P, T, out):
    """Every triangle marks the cells of the rows (along x) where it is crossed."""
    nz, ny, nx = out.shape
    for t in range(T.shape[0]):
        a, b, c = P[T[t, 0]], P[T[t, 1]], P[T[t, 2]]
        y0, y1 = max(int(np.ceil(min(a[1], b[1], c[1]))), 0), min(int(np.floor(max(a[1], b[1], c[1]))), ny - 1)
        z0, z1 = max(int(np.ceil(min(a[2], b[2], c[2]))), 0), min(int(np.floor(max(a[2], b[2], c[2]))), nz - 1)
        area = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])
        if area == 0:
            continue
        for k in range(z0, z1 + 1):
            for j in range(y0, y1 + 1):
                u = ((b[1] - j) * (c[2] - k) - (b[2] - k) * (c[1] - j)) / area
                v = ((c[1] - j) * (a[2] - k) - (c[2] - k) * (a[1] - j)) / area
                w = 1 - u - v
                if u < 0 or v < 0 or w < 0:
                    continue
                i = int(np.ceil(u * a[0] + v * b[0] + w * c[0]))
                if i < nx:
                    out[k, j, max(i, 0)] ^= 1
    for k in range(nz):
        for j in range(ny):
            s = 0
            for i in range(nx):
                s ^= out[k, j, i]
                out[k, j, i] = s


def triangles(f):
    f = np.asarray(f)
    return np.concatenate([f[:, [0, 1, 2]], f[:, [0, 2, 3]]]) if f.shape[1] == 4 else f


class Volume:
    def __init__(self, lo, hi, h):
        self.lo, self.h = np.asarray(lo, float), h
        self.shape = tuple(int(np.ceil((b - a) / h)) + 1 for a, b in zip(lo, hi))[::-1]

    def axes(self):
        """x, y, z of the cells, ready to be combined."""
        nz, ny, nx = self.shape
        return (self.lo[0] + np.arange(nx)[None, None] * self.h).astype(np.float32), (self.lo[1] + np.arange(ny)[None, :, None] * self.h).astype(np.float32), (self.lo[2] + np.arange(nz)[:, None, None] * self.h).astype(np.float32)

    def of(self, points, faces, soft=0.8):
        P = (np.asarray(points, float) - self.lo) / self.h + (1.3e-4, 2.1e-4, 3.7e-4)      # never exactly on an edge
        m = np.zeros(self.shape, np.uint8)
        _crossings(P, triangles(faces).astype(np.int64), m)
        return self.far(m > 0, soft)

    def far(self, inside, soft=0.0):
        d = np.where(inside, 0.5 - ndi.distance_transform_edt(inside), ndi.distance_transform_edt(~inside) - 0.5).astype(np.float32) * self.h
        return ndi.gaussian_filter(d, soft) if soft else d

    def closed(self, d, r, soft=0.8):
        return ndi.gaussian_filter(self.far(d < r) + np.float32(r), soft)

    def opened(self, d, r, soft=0.8):
        return ndi.gaussian_filter(self.far(d < -r) - np.float32(r), soft)

    def skin(self, d, smooth=2):
        d = np.asarray(d, np.float32)
        p, q = rock.surface(d, self.lo, self.h)
        p = p.astype(np.float64)
        q = q[:, ::-1] if _inward(p, q) else q
        return relax(p, q, smooth), q.astype(np.int64)

    def at(self, d, points):
        q = (np.asarray(points, float) - self.lo) / self.h
        return ndi.map_coordinates(d, q[:, ::-1].T, order=1, mode="nearest")


def _inward(p, q):
    t = triangles(q)
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    return np.einsum("ij,ij->", a, np.cross(b, c)) < 0


def edges(q):
    e = np.concatenate([q[:, [i, (i + 1) % q.shape[1]]] for i in range(q.shape[1])])
    return np.unique(np.sort(e, 1), axis=0)


def ring_mean(n, q):
    """The matrix that gives, for each point, the mean of its neighbours."""
    from scipy.sparse import coo_matrix, diags
    e = edges(q)
    A = coo_matrix((np.ones(2 * len(e)), (np.r_[e[:, 0], e[:, 1]], np.r_[e[:, 1], e[:, 0]])), (n, n)).tocsr()
    return diags(1 / np.maximum(np.asarray(A.sum(1)).ravel(), 1)) @ A


def relax(p, q, times=2, k=0.55, back=-0.57):
    """Evens the skin without shrinking it (Taubin)."""
    if times:
        A = ring_mean(len(p), q)
        for _ in range(times):
            p = p + k * (A @ p - p)
            p = p + back * (A @ p - p)
    return p


def normals(p, f):
    t = triangles(f)
    n = np.zeros_like(p)
    k = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    for i in range(3):
        np.add.at(n, t[:, i], k)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
