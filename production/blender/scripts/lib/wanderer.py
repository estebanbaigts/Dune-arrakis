"""Somebody in a desert cloak, hood up, seen from behind or from afar: 1.80 m, to know how large everything else is. The wind lifts the cloth."""
from __future__ import annotations

import math

import bpy
import numpy as np

import worm_body as B
from worm_plan import smooth

ROWS, ROUND, LONG, HIGH = 72, 72, 26, 34
# height (metres), half its width from shoulder to shoulder, half its depth, how far it leans ahead
CUT = np.array([(0.00, 0.300, 0.270, 0.00), (0.22, 0.262, 0.235, 0.00), (0.55, 0.222, 0.198, 0.005), (0.92, 0.205, 0.176, 0.01), (1.14, 0.214, 0.166, 0.015), (1.33, 0.238, 0.158, 0.015), (1.43, 0.232, 0.146, 0.015),
                (1.495, 0.185, 0.134, 0.02), (1.545, 0.126, 0.126, 0.03), (1.60, 0.114, 0.130, 0.045), (1.68, 0.116, 0.137, 0.055), (1.745, 0.104, 0.124, 0.05), (1.79, 0.072, 0.086, 0.03), (1.815, 0.030, 0.036, 0.01), (1.82, 0.002, 0.002, 0.0)])


class Wanderer:
    """at: feet, in the desert. facing: angle from the east. wind(t): how strong (1: a breeze), and where to (angle)."""

    def __init__(self, at, facing, collection, wind, seed=0):
        self.at, self.facing, self.wind, self.seed = np.asarray(at, float), facing, wind, seed
        mat = bpy.data.materials.get("MAT_Desert_Cloak") or bpy.data.materials.new("MAT_Desert_Cloak")
        if not mat.node_tree:
            mat.use_nodes = True
        b = mat.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value = (0.060, 0.043, 0.031, 1), 0.92
        a, c = self.body(0.0), self.cape(0.0)
        i = np.arange(HIGH - 1)[:, None] * LONG + np.arange(LONG - 1)[None] + ROWS * ROUND
        F = np.concatenate([B.grid(ROWS, ROUND), np.stack([i, i + 1, i + LONG + 1, i + LONG], -1).reshape(-1, 4)])
        self.ob = B.mesh("Somebody", np.concatenate([a.reshape(-1, 3), c.reshape(-1, 3)]), F, mat, collection)

    def body(self, t):
        z = np.linspace(0, 1, ROWS) ** 0.9 * 1.82
        w, d, lean = (np.interp(z, CUT[:, 0], CUT[:, k]) for k in (1, 2, 3))
        a = np.linspace(0, 2 * np.pi, ROUND, endpoint=False)
        free = np.clip(1 - z / 1.35, 0, 1)[:, None]                                        # the cloth hangs from the shoulders
        strong, to = self.wind(t)
        fold = 1 + 0.075 * free ** 0.7 * np.sin(6 * a + 1.3 * self.seed + 1.4 * np.sin(2.2 * z)[:, None] - 1.1 * t) + 0.040 * free * np.sin(13 * a + 4 * z[:, None] + 2.0 * t)
        x, y = lean[:, None] + d[:, None] * np.cos(a) * fold, w[:, None] * np.sin(a) * fold
        ahead, left = math.cos(to - self.facing), math.sin(to - self.facing)
        push = 0.13 * min(strong, 3.0) * free ** 1.6 * (1 + 0.35 * np.sin(5.2 * t - 3.0 * z)[:, None])
        return self.stand(x + push * ahead, y + push * left, z[:, None] + 0.018 * free ** 4 * np.sin(5 * a + 2.0 * t))

    def cape(self, t):
        """A long tail of cloth, held at the shoulder, that streams in the wind."""
        v, u = np.meshgrid(np.linspace(0, 1, HIGH), np.linspace(0, 1, LONG), indexing="ij")
        strong, to = self.wind(t)
        ahead, left = math.cos(to - self.facing), math.sin(to - self.facing)
        z = 1.42 - 0.86 * v
        half, deep = np.interp(z, CUT[:, 0], CUT[:, 1]), np.interp(z, CUT[:, 0], CUT[:, 2])
        x, y = 0.86 * deep * ahead, 0.86 * half * left                                    # where it leaves the body, down the wind
        long = (0.30 + 0.42 * min(strong, 2.2)) * (0.62 + 0.55 * v) * (1 + 0.10 * np.sin(9 * v + self.seed))
        wave = u ** 1.2 * (0.085 * np.sin(6.5 * u - 6.0 * t * min(strong, 2.0) + 2.6 * v) + 0.04 * np.sin(13 * u - 10.0 * t + 5 * v))
        drop = 0.34 * u ** 1.7 / min(strong, 2.6) + 0.05 * u * np.sin(4 * u - 4.4 * t + 2 * v)
        return self.stand(x + long * u * ahead - wave * left, y + long * u * left + wave * ahead, z - drop)

    def stand(self, x, y, z):
        c, s = math.cos(self.facing), math.sin(self.facing)
        x, y, z = np.broadcast_arrays(x, y, z)
        return np.stack([self.at[0] + x * c - y * s, self.at[1] + x * s + y * c, self.at[2] - 0.03 + z], -1)

    def pose(self, t):
        me = self.ob.data
        me.vertices.foreach_set("co", np.concatenate([self.body(t).reshape(-1, 3), self.cape(t).reshape(-1, 3)]).astype(np.float32).ravel())
        me.update()


def breeze(t, blast=None):
    """A light wind towards `to`, until the blow comes: then it is violent, straight away from the hole. blast: (second, angle)."""
    to = math.radians(214.0)
    if blast is None:
        return 1.0 + 0.25 * math.sin(1.7 * t), to
    k = float(smooth(blast[0] - 0.12, blast[0] + 0.22, t))
    turn = (blast[1] - to + math.pi) % (2 * math.pi) - math.pi
    return (1.0 + 0.25 * math.sin(1.7 * t)) * (1 - k) + 3.0 * k, to + k * turn
