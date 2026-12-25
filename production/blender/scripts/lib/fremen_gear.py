"""What they carry: the hook that opens the rings of the worm, a walking staff, jars of water, all in worn metal, wood and cord."""
from __future__ import annotations

import numpy as np

import parts as P


def hook_staff(high=2.25):
    """z up, its foot at the origin. A long rod, a grip of cord, a barbed hook that slips under a ring of the worm."""
    a = np.radians(np.linspace(0, 205, 46))
    r = 0.105 - 0.030 * a / a[-1]
    curl = np.stack([r[0] - r * np.cos(a), 0 * a, high - 0.20 + r * np.sin(a)], 1)
    line = np.vstack([[0, 0, high - 0.42], [0, 0, high - 0.30], curl])
    thick = np.r_[0.0105, 0.0110, np.interp(a, [0, 1.6, a[-1]], [0.0115, 0.0100, 0.0012])]
    out = [P.lathe([(0, 0), (0.006, 0.0), (0.0125, 0.07), (0.0125, high - 0.42), (0.0105, high - 0.40), (0, high - 0.40)], 18, 0.002, "metal"), P.tube(line, thick, 14, "steel", up=(0, 1, 0), flat=0.62)]
    for z, l in ((1.05, 0.34), (high - 0.52, 0.10)):
        n = int(l / 0.0062)
        t = np.linspace(0, 2 * np.pi * n, n * 14)
        out.append(P.tube(np.stack([0.0142 * np.cos(t), 0.0142 * np.sin(t), z + l * t / t[-1]], 1), 0.0032, 6, "wrap"))
    for z in (0.09, 1.02, 1.42, high - 0.43):
        out.append(P.lathe([(0.012, -0.012), (0.0165, -0.010), (0.0165, 0.010), (0.012, 0.012)], 20, 0.002, "steel").move((0, 0, z)))
    out.append(P.tube(P.spline([(curl[27][0], 0, curl[27][2]), (curl[27][0] - 0.012, 0, curl[27][2] - 0.026), (curl[27][0] - 0.038, 0, curl[27][2] - 0.040)], 12), np.linspace(0.006, 0.001, 12), 8, "steel"))
    return P.Part.join(out)


def staff(high=1.62, seed=3):
    """The staff of the elder: a root, polished by the hand, its head bound in bronze."""
    g = np.random.default_rng(seed)
    z = np.linspace(0, high, 120)
    w = sum(g.normal(0, 0.010 / k) * np.sin(k * np.pi * z / high + g.random() * 6) for k in range(1, 6))
    v = sum(g.normal(0, 0.010 / k) * np.sin(k * np.pi * z / high + g.random() * 6) for k in range(1, 6))
    r = 0.0145 + 0.0030 * np.sin(23 * z) ** 6 + 0.010 * np.clip((z - high + 0.16) / 0.16, 0, 1) ** 1.5
    out = [P.tube(np.stack([w - np.interp(1.0, z, w), v - np.interp(1.0, z, v), z], 1), r, 16, "wood")]
    top = np.array([w[-1] - np.interp(1.0, z, w), v[-1] - np.interp(1.0, z, v), high])
    out.append(P.lathe([(0.024, -0.05), (0.028, -0.045), (0.030, 0.0), (0.022, 0.014), (0, 0.018)], 24, 0.002, "bronze").move(top))
    for i in range(4):                                                                     # his rings of water: what the tribe owes him
        a = np.linspace(0, 2 * np.pi, 40)
        out.append(P.tube(np.stack([0.024 * np.cos(a), 0.004 * np.sin(2 * a) + 0.006 * i, 0.024 * np.sin(a)], 1), 0.0022, 8, "steel").move(top + (0.028, -0.01, -0.09 - 0.006 * i)))
    return P.Part.join(out)


def jar(r=0.082, high=0.30):
    """A jar of water: ribbed metal, shoulders of rubber, a stopper that seals. z up, its middle at the origin."""
    h = high / 2
    rib = []
    for i in range(7):
        z = -h + 0.045 + i * (high - 0.13) / 6
        rib += [(r * 0.955, z - 0.0075), (r, z - 0.0045), (r, z + 0.0045), (r * 0.955, z + 0.0075)]
    body = P.lathe([(0, -h), (r * 0.80, -h), (r * 0.955, -h + 0.018)] + rib + [(r * 0.955, h - 0.055), (r * 0.72, h - 0.018), (r * 0.42, h - 0.004)], 56, 0.002, "metal")
    neck = P.lathe([(r * 0.44, h - 0.010), (r * 0.44, h + 0.012), (r * 0.34, h + 0.014), (r * 0.34, h + 0.020), (r * 0.50, h + 0.022), (r * 0.50, h + 0.046), (r * 0.40, h + 0.050), (0, h + 0.050)], 40, 0.0015, "bronze")
    foot = P.lathe([(r * 0.70, -h - 0.004), (r * 0.99, -h - 0.004), (r * 1.02, -h + 0.004), (r * 1.02, -h + 0.024), (r * 0.95, -h + 0.028)], 48, 0.002, "rubber")
    shoulder = P.lathe([(r * 0.97, h - 0.075), (r * 1.03, h - 0.072), (r * 1.03, h - 0.052), (r * 0.80, h - 0.016), (r * 0.70, h - 0.018)], 48, 0.002, "rubber")
    a = np.radians(np.linspace(-90, 90, 24))
    grip = P.tube(np.stack([0.80 * r * np.sin(a), 0 * a, h + 0.010 + 0.075 * np.cos(a)], 1), 0.0060, 10, "steel")
    return P.Part.join([body, neck, foot, shoulder, grip])


def brooch(r=0.021):
    """What holds the cloak: a ring of old bronze, three teeth of crystal."""
    ring = P.lathe([(r * 0.62, -0.003), (r, -0.003), (r, 0.0035), (r * 0.80, 0.0060), (r * 0.62, 0.0030), (r * 0.62, -0.003)], 36, 0.0008, "bronze")
    teeth = [P.lathe([(0, 0), (0.0036, 0.001), (0.0030, 0.010), (0, 0.021)], 10, 0.0005, "crystal").move((np.sin(a) * r * 0.55, -np.cos(a) * r * 0.55, 0.004), z=(np.sin(a), -np.cos(a), 0.35)) for a in np.radians((-32, 0, 32))]
    return P.Part.join([ring, P.lathe([(0, 0), (r * 0.62, 0), (r * 0.60, 0.0020), (0, 0.0035)], 28, 0.0005, "metal"), *teeth])
