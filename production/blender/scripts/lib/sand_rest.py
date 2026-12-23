"""What the wind leaves on a craft at rest, and around its feet.

Everything is worked out on grids seen from above (rows run along the wind, towards +x):

settled()   sand falls on whatever faces the sky, more of it in the lee of what stands proud, then
            slides wherever it is steeper than dry sand can be. What is left lies in the hollows of
            the back, against the frames, between the veins of the wings.
drifted()   the feet have sunk a little; the wind digs in front of them, and behind each one leaves
            a tail that narrows down the wind.
sheet()     a grid of heights as a mesh, only where it is wanted.
"""
from __future__ import annotations

import numba as nb
import numpy as np
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter

NOTHING = -1.0e6
REPOSE = np.tan(np.radians(32.5))      # dry sand slides beyond this


@nb.njit(cache=True)
def from_above(V, F, x0, y0, nx, ny, cell, top=1.0e9):
    """Height of the highest point over each cell (NOTHING where there is none, or above `top`)."""
    Z = np.full((ny, nx), NOTHING, np.float32)
    for k in range(len(F)):
        a, b, c = V[F[k, 0]], V[F[k, 1]], V[F[k, 2]]
        if min(a[2], b[2], c[2]) > top:
            continue
        ax, ay, bx, by, cx, cy = ((a[0] - x0) / cell, (a[1] - y0) / cell, (b[0] - x0) / cell, (b[1] - y0) / cell, (c[0] - x0) / cell, (c[1] - y0) / cell)
        i0, i1 = max(int(np.floor(min(ay, by, cy))), 0), min(int(np.ceil(max(ay, by, cy))), ny - 1)
        j0, j1 = max(int(np.floor(min(ax, bx, cx))), 0), min(int(np.ceil(max(ax, bx, cx))), nx - 1)
        if i0 > i1 or j0 > j1:
            continue
        det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
        hit = False
        if abs(det) > 1e-9:
            for i in range(i0, i1 + 1):
                for j in range(j0, j1 + 1):
                    u = ((j - ax) * (cy - ay) - (cx - ax) * (i - ay)) / det
                    v = ((bx - ax) * (i - ay) - (j - ax) * (by - ay)) / det
                    if u >= -1e-6 and v >= -1e-6 and u + v <= 1 + 1e-6:
                        z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2])
                        hit = True
                        if Z[i, j] < z <= top:
                            Z[i, j] = z
        if not hit:                                     # smaller than a cell: it still counts where it lies
            i, j, z = int(round((ay + by + cy) / 3)), int(round((ax + bx + cx) / 3)), (a[2] + b[2] + c[2]) / 3
            if 0 <= i < ny and 0 <= j < nx and Z[i, j] < z <= top:
                Z[i, j] = z
    return Z


@nb.njit(cache=True)
def in_the_lee(Z, cell, fall=0.25):
    """How far each cell lies below the air that flows over what stands up the wind (it comes down by `fall`)."""
    D = np.zeros_like(Z)
    for i in range(Z.shape[0]):
        s = -1.0e9
        for j in range(Z.shape[1]):
            s = max(Z[i, j], s - cell * fall)
            if Z[i, j] > NOTHING:
                D[i, j] = s - Z[i, j]
    return D


@nb.njit(cache=True)
def slide(Z, t, cell, slope, rounds, eps=2.0e-5):
    """Sand of thickness t on the ground Z: whatever is too steep moves down, and off the edge."""
    ny, nx = Z.shape
    di, dj = np.array([-1, -1, -1, 0, 0, 1, 1, 1]), np.array([-1, 0, 1, -1, 1, -1, 0, 1])
    run = np.array([2 ** 0.5, 1, 2 ** 0.5, 1, 1, 2 ** 0.5, 1, 2 ** 0.5]) * cell
    for n in range(rounds):
        moved = 0.0
        for a in range(1, ny - 1):
            i = a if n % 2 == 0 else ny - 1 - a
            for b in range(1, nx - 1):
                j = b if (n // 2) % 2 == 0 else nx - 1 - b
                h = t[i, j]
                if h <= 0:
                    continue
                z = Z[i, j] + h
                best, to = 0.0, -1
                for k in range(8):
                    p, q = i + di[k], j + dj[k]
                    over = z - (Z[p, q] + t[p, q]) - slope * run[k]
                    if over / run[k] > best:
                        best, to = over / run[k], k
                if to < 0:
                    continue
                m = min(h, 0.5 * best * run[to])
                if m < eps:
                    continue
                p, q = i + di[to], j + dj[to]
                t[i, j] -= m
                if Z[p, q] > NOTHING:
                    t[p, q] += m
                moved = max(moved, m)
        if moved < 10 * eps:
            break
    return n


def cloudy(shape, cell, size, seed, stretch=1.0):
    """Smooth random field, 0..1, with patches `size` metres wide, `stretch` times longer along the wind."""
    f = gaussian_filter(np.random.default_rng(seed).standard_normal(shape), (size / cell / 2.4, stretch * size / cell / 2.4))
    f = (f - f.mean()) / f.std()
    return 0.5 + 0.5 * np.tanh(0.9 * f)


def settled(Z, cell, much=1.0, seed=4):
    """Thickness of the sand that stays on the craft Z (seen from above)."""
    on = Z > NOTHING
    sky = np.where(on, Z, np.nan)
    gy, gx = np.gradient(sky, cell)
    steep = np.nan_to_num(np.hypot(gx, gy), nan=9.0)
    lee = in_the_lee(Z, cell)
    a, b = cloudy(Z.shape, cell, 0.42, seed, 3.0), cloudy(Z.shape, cell, 0.07, seed + 1, 2.0)
    windward = np.nan_to_num(gaussian_filter(np.where(on, gx, 0), 0.05 / cell))   # what faces the wind is swept
    film = 0.021 * np.clip((0.68 * a + 0.32 * b - 0.34) / 0.66, 0, 1) ** 1.3 * np.clip(1.15 - 1.5 * windward, 0.05, 1) * np.clip(1.35 - 1.6 * steep, 0, 1)
    t = film + np.minimum(0.80 * lee, 0.085) * (0.55 + 0.6 * a)
    t = np.where(on & (steep < 1.1), much * t, 0.0).astype(np.float32)
    slide(Z, t, cell, REPOSE, 700)
    for _ in range(2):                                                          # the wind smooths what is left
        level = np.where(t > 0.0008, Z + t, 0)
        w = gaussian_filter((t > 0.0008).astype(np.float32), 1.1)
        t = np.where(t > 0.0008, np.maximum(gaussian_filter(level, 1.1) / np.maximum(w, 1e-3) - Z, 0), t).astype(np.float32)
        slide(Z, t, cell, REPOSE, 80)
    return np.minimum(t, 0.14)                                                  # wells of the machinery do not fill up


def lying(name, Z, t, x0, y0, cell, origin, thin=0.0006, **attributes):
    """Mesh of the sand t on Z: it dives into the metal where it ends, and never hangs over a drop."""
    there = t > thin
    z = np.where(there, Z + t, Z - 0.0020)
    keep = (Z > NOTHING) & (maximum_filter(there.astype(np.uint8), 3) > 0)
    return sheet(name, z, keep, x0, y0, cell, origin, drop=2.4 * cell, sand_thick=t, sand_calm=1.0, **attributes)


def drifted(G, legs, cell, sunk=0.045, seed=9):
    """Ground G, once the feet have stood in it for days. legs: heights of the legs seen from above."""
    foot = legs > G - 0.05
    H = np.where(foot, np.clip(legs - G, 0, 0.6), 0)
    inside = distance_transform_edt(foot) * cell
    away = distance_transform_edt(~foot) * cell
    wide = maximum_filter(inside, int(0.16 / cell) | 1)
    H = np.minimum(H + 0.015, 1.7 * wide + 0.015) * foot                          # a thin shin holds back little sand
    a, b, c = cloudy(G.shape, cell, 0.55, seed, 2.5), cloudy(G.shape, cell, 0.13, seed + 1, 1.5), cloudy(G.shape, cell, 1.6, seed + 2, 1.5)
    tail = _cones(H.astype(np.float32), cell, 0.085, 0.42)                          # long and low, down the wind
    i, j = np.mgrid[: G.shape[0], : G.shape[1]].astype(np.float32)                  # no two tails alike: the wind wavers
    way = [(cloudy(G.shape, cell, q, seed + k, 1.5) - 0.5) * 2 * m / cell for k, (q, m) in enumerate(((0.8, 0.10), (0.22, 0.030), (0.7, 0.22), (0.2, 0.05)), 5)]
    tail = map_coordinates(tail, [i + way[0] + way[1], j + way[2] + way[3]], order=1, mode="nearest")
    tail = tail * tail / (tail + 0.030) * 1.10                                       # it dies out softly
    tail = gaussian_filter(tail * (0.55 + 0.60 * a), (0.026 / cell, 0.050 / cell))
    heap = gaussian_filter(foot.astype(np.float32), 0.17 / cell)
    heap = 0.075 * np.clip(heap / 0.42, 0, 1) ** 0.8 * (0.55 + 0.75 * c)            # sand gathers around every foot
    k = int(0.20 / cell)
    ahead = np.zeros_like(tail)
    ahead[:, :-k] = gaussian_filter(foot.astype(np.float32), 0.11 / cell)[:, k:]   # just up the wind of a foot
    dug = 0.055 * np.clip(2.4 * ahead, 0, 1) * np.exp(-((away - 0.10) / 0.10) ** 2)
    rim = sunk * 0.55 * np.exp(-((away - 0.085) / 0.060) ** 2) * (0.2 + 1.1 * b)
    new = tail + heap
    smooth = gaussian_filter(G, 0.09 / cell)
    calm = gaussian_filter(np.clip(new / 0.035, 0, 1) * (0.55 + 0.6 * b), 0.05 / cell).clip(0, 1)      # new sand is hardly rippled yet
    out = G + 0.85 * (smooth - G) * calm + new + rim - dug
    floor = (out - 0.5).astype(np.float32)
    t = (out - floor).astype(np.float32)
    slide(floor, t, cell, REPOSE, 60)
    out = floor + t
    soft = np.clip(new / 0.03, 0, 1)
    return out + soft * (gaussian_filter(out, 0.024 / cell) - out)


@nb.njit(cache=True)
def _cones(H, cell, down, side):
    """Sand held back by H: it slopes down along the wind by `down`, across by `side`."""
    ny, nx = H.shape
    D = H.copy()
    for j in range(nx):
        if j:
            for i in range(ny):
                D[i, j] = max(D[i, j], D[i, j - 1] - down * cell)
        for i in range(1, ny):
            D[i, j] = max(D[i, j], D[i - 1, j] - side * cell)
        for i in range(ny - 2, -1, -1):
            D[i, j] = max(D[i, j], D[i + 1, j] - side * cell)
    return D


def sheet(name, z, keep, x0, y0, cell, origin=(0, 0, 0), drop=None, **attributes):
    """Mesh of a grid of heights, where `keep` holds; no face falls by more than `drop`. Every vertex can carry numbers."""
    import bpy
    quad = keep[:-1, :-1] & keep[:-1, 1:] & keep[1:, 1:] & keep[1:, :-1]
    if drop is not None:
        q = np.stack([z[:-1, :-1], z[:-1, 1:], z[1:, 1:], z[1:, :-1]])
        quad &= q.max(0) - q.min(0) < drop
    used = np.zeros_like(keep)
    for a in (slice(None, -1), slice(1, None)):
        for b in (slice(None, -1), slice(1, None)):
            used[a, b] |= quad
    num = np.full(keep.shape, -1, np.int32)
    i, j = np.where(used)
    num[i, j] = np.arange(len(i))
    co = np.stack([x0 + j * cell - origin[0], y0 + i * cell - origin[1], z[i, j] - origin[2]], 1).astype(np.float32)
    a, b = np.where(quad)
    f = np.stack([num[a, b], num[a, b + 1], num[a + 1, b + 1], num[a + 1, b]], 1).astype(np.int32)
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", co.ravel())
    me.loops.add(f.size)
    me.loops.foreach_set("vertex_index", f.ravel())
    me.polygons.add(len(f))
    me.polygons.foreach_set("loop_start", np.arange(0, f.size, 4, dtype=np.int32))
    for k, v in attributes.items():
        me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", np.broadcast_to(v, keep.shape)[i, j].astype(np.float32))
    me.update()
    me.shade_smooth()
    ob = bpy.data.objects.new(name, me)
    ob.location = origin
    return ob


def material():
    """The sand of the desert, grain by grain where it gets thin (`sand_thick`, metres)."""
    import bpy
    from bl_nodes import Tree
    import sand_shader
    name = "MAT_Sand_At_Rest"
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = sand_shader.build_erg_sand().copy()
    mat.name = name
    t = Tree(mat.node_tree)
    out = t.nodes["Output"]
    surface = out.inputs["Surface"].links[0].from_socket
    thick = t.n("ShaderNodeAttribute", "Thickness", attribute_name="sand_thick", attribute_type="GEOMETRY")
    geo = t.n("ShaderNodeNewGeometry", "Where")
    fine, broad = t.n("ShaderNodeTexNoise", "Single Grains"), t.n("ShaderNodeTexNoise", "Small Heaps")
    for n, scale, detail in ((fine, 340.0, 2.0), (broad, 34.0, 4.0)):
        t.l((geo, "Position"), (n, "Vector"))
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
    need = t.math("ADD", t.math("MULTIPLY", fine.outputs[0], 0.0046), t.math("MULTIPLY", t.math("SUBTRACT", broad.outputs[0], 0.5), 0.0050), label="Enough To Hide The Metal")
    there = t.map_range(t.math("SUBTRACT", (thick, "Fac"), need), -0.0002, 0.0002, label="A Grain Lies Here")
    clear, mix = t.n("ShaderNodeBsdfTransparent", "Metal"), t.n("ShaderNodeMixShader", "Grains")
    t.l(there, mix.inputs[0])
    t.l((clear, 0), mix.inputs[1])
    t.l(surface, mix.inputs[2])
    t.l((mix, 0), (out, "Surface"))
    return mat


def sample(Z, x0, y0, cell, x, y):
    """Heights of the grid at any point."""
    return map_coordinates(Z, [(np.asarray(y) - y0) / cell, (np.asarray(x) - x0) / cell], order=1, mode="nearest")
