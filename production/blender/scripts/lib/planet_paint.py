"""The colours of the planet, cell by cell, from its relief, its sand and its winds. All colours are linear."""
from __future__ import annotations

import numpy as np

import planet as G

smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (np.asarray(b, np.float32) - a) * t[:, None]


def steep(h, P, nb):
    """Metres of climb per metre."""
    e = np.abs(h[nb[:, 0]] - h[nb[:, 1]]), np.abs(h[nb[:, 2]] - h[nb[:, 3]])
    d = G.R * np.linalg.norm(P[nb[:, 0]] - P[nb[:, 1]], axis=1)
    return np.hypot(*e) / np.maximum(d, 1e-3)


def sand_colour(age, tint):
    """Ivory where the wind sorts it, redder the older it is."""
    c = np.tile(np.float32([0.66, 0.445, 0.262]), (len(age), 1))
    c = mix(c, [0.56, 0.315, 0.142], smooth(-0.35, 0.65, age + 0.25 * tint))
    return mix(c, [0.74, 0.56, 0.39], 0.75 * smooth(0.1, 0.8, -age + 0.3 * tint))


def rock_colour(P, tint):
    """Brown, nearly black where lava ran, pale on the old plateaus."""
    r = np.tile(np.float32([0.195, 0.105, 0.058]), (len(P), 1))
    r = mix(r, [0.33, 0.20, 0.118], smooth(-0.2, 0.6, G.clouds(P, 3.4, 6, 551)))
    return mix(r, [0.055, 0.034, 0.025], 0.85 * smooth(0.25, 0.62, G.clouds(P, 2.7, 6, 561)))


def ice_on(P, tint, ice=(77, 81)):
    lat = np.degrees(np.arcsin(P[:, 1]))
    return smooth(*ice, np.abs(lat) + 2.6 * tint - 3.0 * (lat < 0))


def paint(m, P, nb, wells):
    """m: what simulate_planet has written; wells: the basins (place, radius) whose floor is of salt, and the one of the spice first."""
    n, sand, level, rock, W = int(m["n"]), m["sand"], m["level"], m["rock"], m["wind"]
    coarse = min(n, 1024)
    small = lambda v: v.reshape(6, coarse, n // coarse, coarse, n // coarse).mean((2, 4)).ravel().astype(np.float32) if n > coarse else v.astype(np.float32)
    w = [small(W[:, k]) for k in range(3)]
    Q = G.ways(coarse)
    line = lambda v, steps, km: G.read(G.streaks(small(v) if len(v) == len(P) else v, coarse, Q, w, steps, km / G.R), coarse, P)
    fine = G.streaks(G.clouds(Q, 420.0, 2, 501), coarse, P, w, 10, 12.0 / G.R)                                          # lanes of dunes
    wide = line(G.clouds(Q, 90.0, 4, 511, 0.6), 18, 22.0)                                     # long trails of dust
    fine, wide = fine / fine.std(), wide / wide.std()
    age, tint = G.clouds(P, 1.6, 5, 521), G.clouds(P, 5.0, 5, 531)
    c = sand_colour(age, tint)
    c *= (1 + 0.030 * np.clip(fine, -2.5, 2.5) + 0.032 * np.clip(wide, -2.5, 2.5))[:, None]
    # spice: long rust-coloured trails in the great erg
    x = G.R * np.arccos(np.clip(P @ wells[0][0], -1, 1)) / wells[0][1]
    trail = smooth(-0.1, 2.3, line(G.clouds(Q, 26.0, 4, 541, 0.55), 26, 24.0) / 0.13 + 0.4 * wide) * (1 - smooth(0.25, 0.95, x))
    c = mix(c, [0.36, 0.135, 0.045], 0.80 * trail)
    r = rock_colour(P, tint)                                                                 # its beds show on the slopes
    s = steep(rock, P, nb)
    beds = np.sin(2 * np.pi * (rock + 0.25 * tint) / 0.75) * 0.5 + np.sin(2 * np.pi * rock / 0.31 + 2) * 0.3
    r *= (1 + 0.16 * beds * smooth(0.004, 0.03, s))[:, None]
    r *= (1 - 0.30 * smooth(0.03, 0.12, s))[:, None]
    high = level - G.read(G.calm(small(level), G.around(coarse), 60), coarse, P)               # over or under what is around
    r *= (1 + 0.55 * np.clip(high / 0.8, -0.5, 0.6))[:, None]
    r = mix(r, [0.52, 0.35, 0.21], 0.42 * smooth(3.4, 5.4, m["water"]) * (1 - smooth(0.02, 0.06, s)))   # the dry beds of the rivers
    # dust over the rock, in trails behind what stops the wind
    r = mix(r, [0.55, 0.345, 0.19], (0.06 + 0.42 * smooth(-0.6, 1.4, 0.22 * wide + 0.10 * fine + 0.9 * tint)) * (1 - smooth(0.012, 0.05, s)))
    c = r + (c - r) * smooth(0.0, 0.55, sand + 0.10 * tint)[:, None]
    # salt, at the bottom of two old seas
    for c0, r0 in wells[1:]:
        q = G.R * np.arccos(np.clip(P @ c0, -1, 1)) / r0
        low = np.percentile(level[q < 0.8], 22)
        c = mix(c, [0.80, 0.735, 0.64], 0.9 * smooth(0.10, -0.12, level - low + 0.10 * tint) * (1 - smooth(0.6, 0.9, q)))
    c = mix(c, [0.86, 0.85, 0.83], 0.95 * ice_on(P, tint) * (1 - 0.7 * smooth(0.03, 0.09, s)))
    return np.clip(c, 0.01, 0.95), fine, trail
