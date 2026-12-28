"""La Rafale: four steel skates and a turbine. It does not roll, it is blown over the sand.

5 m long with its fins; nose towards -y, the sand at z = 0. Parts that move: bars, skate_FL .. skate_BR, leg_FL .. leg_BR (what they
hang from), fans, vane_L, vane_M, vane_R and the rods between them (vanes), body. How the legs give way over a bump is in GIVE.
"""
from __future__ import annotations

import math

import numpy as np

import sand_parts as S
from sand_parts import TAU, V, X_, Y_, Z_, Sheet, Stock, blade, cable, canister, cooler, cylinder, fairing, gun, limb, pipe, seam, spring, tube, turned
import swift_mesh as Q
from ray_shape import fan_blade
from swift_mesh import bend, bolts, plate, unit
from swift_shape import mark

BIG, CG = 0.46, 0.0
RIDE = dict(steer=0.0, fan=0.0)
TURN = dict(steer=12.0, fan=0.3)
RIDER = dict(who="bearer", seat=(0, 0.30, 1.00), grip=(0.32, -0.44, 1.19), peg=(0.42, 0.06, 0.32), lean=40, twist=8)
FRONT, BACK = (0.82, -1.55, 1.0), (1.08, 1.12, 1.15)                                  # x, y of a mount, size of the skate
HUB, R = V(0, 1.40, 1.20), 0.65
AXIS = unit(V(0, 1, 0.06))
TRAIL = [(s * x, 0.27 * k, y + 0.05, 0.036, "skate") for x, y, k in (FRONT, BACK) for s in (-1, 1)]

# a bump lifts a skate: how much of it each part follows, from 0 to 1, by the place (x, y, z) of its points
GIVE = {"leg_" + n + s: (n + s, lambda x, y, z, far=m[0]: np.clip((np.abs(x) - 0.17) / (far - 0.26), 0, 1)) for n, m in (("F", FRONT), ("B", BACK)) for s in "LR"}

RIDGE = [(0, -2.42, 0.500), (0, -1.50, 0.865), (0, -0.70, 1.150), (0, -0.12, 1.010)]
SHOULDER = [(0.012, -2.41, 0.494), (0.115, -1.50, 0.800), (0.185, -0.70, 1.075), (0.140, -0.10, 0.975)]
WAIST = [(0.026, -2.34, 0.450), (0.255, -1.50, 0.600), (0.355, -0.70, 0.735), (0.275, 0.0, 0.795)]
KEEL_T = [(0.060, -1.90, 0.420), (0.285, -1.10, 0.520), (0.355, -0.30, 0.560), (0.335, 0.60, 0.620), (0.205, 1.24, 0.640)]
KEEL_B = [(0.050, -1.74, 0.375), (0.235, -1.10, 0.335), (0.300, -0.30, 0.285), (0.290, 0.60, 0.335), (0.170, 1.24, 0.455)]


def shell(st):
    side = Sheet(SHOULDER, WAIST, (1, 0, 0.25), 0.045)
    fairing(st, Sheet(RIDGE, SHOULDER, (0.2, 0, 1), 0.012), (0, 0.40, 0.72, 1), edge=None)
    fairing(st, side, (0, 0.40, 0.72, 1), gills=1)
    seam(st, side, 0.05, 0.38, 0.54, 0.018)
    fairing(st, Sheet(KEEL_T, KEEL_B, (1, 0, 0), 0.035), (0, 0.26, 0.52, 0.78, 1), gills=2)
    fairing(st, Sheet(KEEL_B, [(0, y, z - 0.03) for _, y, z in KEEL_B], (0.1, 0, -1), 0.0), (0, 0.33, 0.66, 1), second=False, edge=None, nails=False)
    tube(st, "body", "steel", bend(np.array(RIDGE[1:], float) + (0, 0, 0.013), 40), 0.0055, 8)
    # under the seat
    fairing(st, Sheet([(0.105, -0.06, 0.915), (0.140, 0.28, 0.850), (0.145, 0.64, 0.945)], [(0.225, -0.10, 0.715), (0.225, 0.28, 0.675), (0.225, 0.52, 0.715)], (1, 0, 0.4), 0.012), (0, 0.5, 1), "mech", gills=1, second=False)
    # behind the rider: a deck, its sides, the ribs that carry the engine
    fairing(st, Sheet([(0.190, 0.42, 0.880), (0.215, 0.80, 0.865), (0.185, 1.22, 0.800)], [(0.300, 0.36, 0.735), (0.315, 0.80, 0.710), (0.235, 1.24, 0.665)], (1, 0, 0.6), 0.022), (0, 0.5, 1), gills=0)
    fairing(st, Sheet([(0, 0.62, 0.930), (0, 0.80, 0.880)], [(0.190, 0.62, 0.900), (0.205, 0.80, 0.865)], (0, 0, 1), 0.010), (0, 1), second=False, edge=None)


def frame(st):
    tube(st, "body", "mech", bend([V(0.07, -1.70, 0.56), V(0.15, -1.0, 0.66), V(0.19, -0.3, 0.64), V(0.20, 0.4, 0.66), V(0.20, 1.24, 0.62), V(0.24, 1.40, 0.64)], 60), 0.024, 14)
    tube(st, "body", "mech", bend([V(0.06, -1.60, 0.46), V(0.16, -0.9, 0.40), V(0.20, 0.0, 0.33), V(0.20, 0.7, 0.38), V(0.17, 1.2, 0.52)], 60), 0.022, 14)
    zig = [(0.10, -1.34, 0.61), (0.13, -1.12, 0.43), (0.165, -0.86, 0.66), (0.175, -0.62, 0.37), (0.187, -0.38, 0.645), (0.197, -0.02, 0.33), (0.197, 0.20, 0.65), (0.20, 0.52, 0.355), (0.20, 0.78, 0.655), (0.185, 1.02, 0.45)]
    for a, b in zip(zig, zig[1:]):
        tube(st, "body", "mech", [V(*a), V(*b)], 0.0125, 12)
        turned(st, "body", "steel", V(*a), V(*b) - V(*a), [(0.0140, 0.018), (0.020, 0.022), (0.020, 0.038), (0.0140, 0.042)], 18)
    S.step(st, 0.44, 0.04, 0.285, 0.29)
    canister(st, (0.335, 0.52, 0.790), (0.330, 0.94, 0.775), 0.056)
    for y in (0.60, 0.86):
        limb(st, (0.26, y, 0.70), (0.33, y, 0.735), 0.014, 0.014, 0.8, "mech", rib=False)
    gun(st, (0.235, -1.02, 0.900), 0.78, 0.023)
    limb(st, (0.17, -0.90, 0.86), (0.235, -0.88, 0.90), 0.022, 0.022, 0.8, "mech", rib=False)
    cable(st, [(0.05, -0.80, 1.02), (0.30, -1.02, 0.86), (0.52, -1.24, 0.66), (0.76, -1.50, 0.36)], 0.0065, clips=4)
    cable(st, [(0.22, 0.30, 0.70), (0.46, 0.74, 0.76), (0.78, 1.04, 0.52), (0.98, 1.10, 0.36)], 0.0065, clips=4)


def leg(st, x, y, k):
    """What a skate hangs from: a pack of leaves, two arms, a damper; behind, the hooks of the brakes too."""
    s, z = (1 if y < 0 else -1), 0.245 * k
    leaves(st, [(0.10, y + s * 0.44, 0.665), (0.42, y + s * 0.28, 0.640), (0.74, y + s * 0.06, 0.48), (x, y, z + 0.055)])
    limb(st, (0.17, y + s * 0.76, 0.45), (x - 0.09, y + 0.07, z + 0.01), 0.038, 0.030, 0.75)
    limb(st, (0.15, y + s * 0.08, 0.50), (x - 0.09, y - 0.07, z + 0.01), 0.036, 0.030, 0.75)
    a, b = V(0.16, y + s * 0.42, 0.475), V(x - 0.26, y, z + 0.10)
    tube(st, "body", "mech", [a, b], 0.0115, 10)
    spring(st, (x - 0.12, y, z + 0.09), (0.225, y + s * 0.50, 0.925 if y < 0 else 0.90), 0.054, 10, 0.0110)
    turned(st, "body", "mech", V(x - 0.13 * k, y, z), X_, [(0, 0), (0.058, 0), (0.066, 0.008), (0.066, 0.040), (0.050, 0.046), (0, 0.046)], 36)
    turned(st, "body", "ember", V(x - 0.13 * k, y, z), -X_, [(0.050, 0.0), (0.046, 0.006), (0.030, 0.007)], 36)
    if y < 0:
        return
    # the brakes: two hooks that bite the sand behind
    for d in (-0.055, 0.055):
        blade(st, (x + d, y + 0.40, 0.330), (x + d * 1.3, y + 0.70, 0.075), (0, 1, 0.6), 0.075, 0.016, 0.16, "steel")
    limb(st, (x - 0.06, y + 0.40, 0.330), (x + 0.06, y + 0.40, 0.330), 0.024, 0.024, 0.8, "mech", rib=False)
    limb(st, (x, y + 0.24, 0.292), (x, y + 0.42, 0.330), 0.022, 0.020, 0.8, "mech", rib=False)
    Q.ram(st, "body", V(x, y + 0.04, 0.35), V(x, y + 0.43, 0.385), 0.016, 0.5)


def leaves(st, points, n=5, wide=0.10, thick=0.012):
    """A pack of spring leaves along a curve, each shorter than the one above, and its clamps."""
    X = bend(np.array(points, float), 80)
    d = unit(np.gradient(X, axis=0))
    s = unit(Y_ - d * (d @ Y_)[:, None])
    u = np.cross(d, s)
    u *= np.sign(u[40, 2])
    for k in range(n):
        a = 5 * k
        e = slice(a, 80 - a)
        P = np.stack([X[e] + s[e] * wide * 0.5 * j - u[e] * thick * 1.25 * k for j in np.linspace(-1, 1, 5)], 1)
        plate(st, "body", "steel" if k % 2 == 0 else "mech", P, np.broadcast_to(u[e][:, None], P.shape), thick, 0.003, tone=0.3 + 0.12 * k)
    for f in (0.24, 0.5, 0.76):
        i = int(80 * f)
        turned(st, "body", "mech", X[i] - d[i] * 0.018 - u[i] * thick * n * 0.5, d[i], [(0, 0), (wide * 0.60, 0), (wide * 0.64, 0.006), (wide * 0.64, 0.030), (wide * 0.60, 0.036), (0, 0.036)], 32)
        for j in (-1, 1):
            turned(st, "body", "steel", X[i] + s[i] * j * wide * 0.32 + u[i] * (wide * 0.55 - thick * n * 0.5), u[i], [(0.012, 0), (0.011, 0.010), (0, 0.010)], 6)


def turbine(st):
    """The great ring: its plates, the slits of fire, a cage before it so that nothing is drawn in, petals behind."""
    x, y = X_, np.cross(AXIS, X_)
    a = np.linspace(0, TAU, 145)
    e = np.cos(a)[:, None] * x + np.sin(a)[:, None] * y
    prof = [(R + 0.012, -0.165), (R + 0.030, -0.200), (R + 0.075, -0.205), (R + 0.120, -0.170), (R + 0.148, -0.09), (R + 0.150, 0.02), (R + 0.118, 0.13), (R + 0.075, 0.185), (R + 0.015, 0.190)]
    turned(st, "body", "mech", HUB, AXIS, prof + [(R, 0.10), (R, -0.10), prof[0]], 144)
    n = 18
    for i in range(n):                                                                 # three rows of plates round it
        for j, (p, q) in enumerate(((1, 3), (3, 5), (5, 8))):
            w = np.linspace((i + 0.03 + 0.5 * (j % 2)) * TAU / n, (i + 0.97 + 0.5 * (j % 2)) * TAU / n, 9)
            f = np.linspace(p + 0.10, q - 0.10, 6)
            r = np.interp(f, range(len(prof)), [t[0] for t in prof])
            h = np.interp(f, range(len(prof)), [t[1] for t in prof])
            E = np.cos(w)[:, None] * x + np.sin(w)[:, None] * y
            P = HUB + E[:, None] * r[None, :, None] + AXIS * h[None, :, None]
            N = np.cross(np.gradient(P, axis=0), np.gradient(P, axis=1))
            N = unit(N)
            N *= np.sign((N * E[:, None]).sum(-1).mean()) if j else -np.sign((N @ AXIS).mean())
            plate(st, "body", "shell", P + N * 0.004, N, 0.012, 0.004, tone=0.25 + 0.25 * ((i + j) % 3))
            bolts(st, "body", *S.row(P + N * 0.004, N, 0.085, 0.016), r=0.0055, stuff="steel")
    for h in (-0.125, 0.135):
        turned(st, "body", "ember", HUB + AXIS * h, AXIS, [(R - 0.002, -0.007), (R - 0.008, 0), (R - 0.002, 0.007)], 144)
    turned(st, "body", "liner", HUB, AXIS, [(R + 0.004, -0.11), (R - 0.010, -0.05), (R - 0.010, 0.05), (R + 0.004, 0.12)], 144)
    turned(st, "body", "steel", HUB - AXIS * 0.200, AXIS, [(R + 0.018, 0), (R + 0.030, -0.014), (R + 0.055, -0.014), (R + 0.068, 0)], 144)
    # the cage
    dome = lambda r: -0.205 - 0.10 * (1 - (r / R) ** 2)
    for r in (0.20, 0.31, 0.42, 0.53):
        tube(st, "body", "mech", HUB + e * r + AXIS * dome(r), 0.0050, 6, ends=False)
    for k in range(20):
        c = math.cos(k * TAU / 20) * x + math.sin(k * TAU / 20) * y
        r = np.linspace(0.12, R + 0.03, 12)
        tube(st, "body", "mech" if k % 5 else "steel", HUB + c * r[:, None] + AXIS * dome(r)[:, None], 0.0055 if k % 5 else 0.0095, 8)
    turned(st, "body", "shell", HUB - AXIS * 0.30, -AXIS, [(0.130, -0.02), (0.130, 0.006), (0.105, 0.030), (0.050, 0.046), (0, 0.050)], 48)
    # what holds the axle behind the blades
    for k in range(7):
        q = np.linspace(0, 1, 18)
        w = k * TAU / 7 + 0.3 + 0.36 * q ** 1.4
        r = 0.10 + (R - 0.09) * q
        c = np.cos(w)[:, None] * x + np.sin(w)[:, None] * y
        tube(st, "body", "shell", HUB + AXIS * 0.115 + c * r[:, None], 0.022 + 0.010 * q, 14, flat=2.2, up=AXIS)
        tube(st, "body", "steel", HUB + AXIS * 0.150 + c * r[:, None], 0.0055, 8)
    turned(st, "body", "mech", HUB + AXIS * 0.05, AXIS, [(0, 0), (0.115, 0), (0.125, 0.02), (0.125, 0.09), (0.100, 0.13), (0.055, 0.16), (0.045, 0.20), (0, 0.21)], 56)
    turned(st, "body", "coal", HUB + AXIS * 0.142, AXIS, [(0.126, 0), (0.127, 0.004), (0.122, 0.010)], 56)
    for i in range(20):                                                                # the petals of the mouth
        w = np.linspace((i + 0.04) * TAU / 20, (i + 0.96) * TAU / 20, 6)
        E = np.cos(w)[:, None] * x + np.sin(w)[:, None] * y
        h = np.linspace(0, 0.17, 6)
        t = np.linspace(-1, 1, 6)
        r = (R + 0.055 - 0.42 * h)[None, :]
        h = h[None, :] - 0.035 * (np.abs(t)[:, None] ** 2.0) * (h[None, :] / 0.17)
        P = HUB + E[:, None] * r[..., None] + AXIS * (0.185 + h)[..., None]
        N = np.broadcast_to(unit(E + AXIS * 0.3)[:, None], P.shape)
        plate(st, "body", "burnt", P, N, 0.010, 0.003, tone=0.3 + 0.3 * (i % 2))
        c = E[3]
        Q.ram(st, "body", HUB + c * (R + 0.105) + AXIS * 0.14, HUB + c * (R + 0.025) + AXIS * 0.305, 0.0085, 0.5)


def fan(turn=0.0, n=13):
    st = Stock()
    x, y = X_, np.cross(AXIS, X_)
    turned(st, "fans", "mech", HUB, AXIS, [(0, -0.16), (0.05, -0.150), (0.09, -0.115), (0.115, -0.06), (0.125, 0.0), (0.125, 0.04), (0, 0.045)], 56)
    turned(st, "fans", "ember", HUB, AXIS, [(0.120, -0.052), (0.126, -0.046), (0.123, -0.040)], 56)
    for i in range(n):
        fan_blade(st, "fans", HUB - AXIS * 0.01, x, y, AXIS, turn + TAU * i / n, 0.115, R - 0.018, 0.115, pitch=(34, 66), sweep=0.42, thick=0.006)
    return st


def fins(st):
    """Three sabres on each side steer the wind; their rams, their ribs."""
    for T, B, k in (([(0.775, 1.28, 1.500), (0.880, 1.72, 1.615), (0.830, 2.40, 1.930)], [(0.800, 1.28, 1.285), (0.915, 1.80, 1.330), (0.838, 2.41, 1.905)], 0),
                    ([(0.805, 1.28, 1.265), (0.925, 1.85, 1.300), (0.900, 2.66, 1.345)], [(0.805, 1.28, 1.065), (0.925, 1.85, 1.050), (0.902, 2.67, 1.318)], 1),
                    ([(0.800, 1.28, 1.045), (0.905, 1.75, 1.010), (0.850, 2.38, 0.800)], [(0.770, 1.28, 0.850), (0.855, 1.70, 0.770), (0.848, 2.38, 0.774)], 2)):
        blade_ = Sheet(T, B, (1, 0, 0), 0.022)
        fairing(st, blade_, (0, 0.45, 1), gills=0 if k == 1 else None)
        tube(st, "body", "steel", blade_.at(np.linspace(0.02, 0.98, 40), np.zeros(40)), 0.0065, 8)
        inner = Sheet([(x - 0.030, y, z) for x, y, z in T], [(x - 0.030, y, z) for x, y, z in B], (-1, 0, 0), 0.006)
        fairing(st, inner, (0, 0.45, 1), "mech", second=False, edge=None)
    for z0, z1 in ((1.42, 1.44), (1.17, 1.17), (0.95, 0.93)):
        Q.ram(st, "body", V(0.785, 1.42, z0), V(0.862, 1.86, z1), 0.016, 0.5)
    for y, x in ((1.62, 0.848), (1.96, 0.880)):
        tube(st, "body", "mech", bend([V(x, y, 0.84 if y < 1.8 else 0.93), V(x + 0.012, y, 1.16), V(x - 0.010, y, 1.52 if y < 1.8 else 1.66)], 20), 0.013, 12)
    limb(st, (0.150, 1.10, 0.560), (0.420, 1.42, 0.600), 0.044, 0.038, 0.8)
    limb(st, (0.200, 0.90, 0.640), (0.640, 1.36, 0.830), 0.044, 0.038, 0.8)
    limb(st, (0.110, 0.64, 0.920), (0.300, 1.22, 1.800), 0.026, 0.024, 0.8, "mech", rib=False)


def vanes(turn=0.0):
    """Three rudders in the wind, tied together."""
    st = Stock()
    for x in (-0.30, 0.0, 0.30):
        one, h = Stock(), math.sqrt(0.54 ** 2 - x * x)
        z0, z1 = 1.21 - h, 1.21 + h
        s, t = np.meshgrid(np.linspace(0, 1, 16), np.linspace(0, 1, 13), indexing="ij")
        foil = 0.020 * np.sqrt(s) * (1 - s) * 2.6 + 0.003
        y = 1.79 + s * (0.20 + 0.10 * np.sin(t * math.pi))
        for k in (-1, 1):
            P = np.stack([x + k * foil, y, z0 + (z1 - z0) * t], -1)
            plate(one, "vanes", "shell", P, np.broadcast_to(X_ * k, P.shape), 0.006, 0.003, tone=0.6)
            for f in (0.2, 0.4, 0.6, 0.8):                                              # its ribs
                j = int(f * 12)
                tube(one, "vanes", "steel", P[1:-1, j] + X_ * k * 0.002, 0.0055, 8)
            bolts(one, "vanes", *S.row(P, np.broadcast_to(X_ * k, P.shape), 0.10, 0.02), r=0.005)
        tube(one, "vanes", "steel", [V(x, 1.79, z0 - 0.05), V(x, 1.79, z1 + 0.05)], 0.0135, 14)
        for z in (z0 - 0.03, z1 + 0.03):
            turned(one, "vanes", "mech", V(x, 1.79, z - 0.016), Z_, [(0, 0), (0.026, 0), (0.030, 0.005), (0.030, 0.027), (0.026, 0.032), (0, 0.032)], 24)
        st.take(one, M=S.spin(Z_, turn, (x, 1.79, 0)), rename=lambda p, q="vane_" + "RML"[round(x / 0.30) + 1]: q)
    for z in (0.98, 1.44):
        tube(st, "vanes", "steel", [V(-0.33, 1.93, z), V(0.33, 1.93, z)], 0.0085, 10)
        for x in (-0.30, 0.0, 0.30):
            turned(st, "vanes", "mech", V(x - 0.024, 1.93, z), X_, [(0, 0), (0.017, 0), (0.019, 0.004), (0.019, 0.044), (0.017, 0.048), (0, 0.048)], 20)
    return st


def cradle(st):
    """What carries the rudders, drawn on one side."""
    for z in (0.70, 1.72):
        s = 1 if z > 1 else -1
        tube(st, "body", "mech", bend([V(0.56, 1.54, 1.21 + s * 0.42), V(0.42, 1.72, 1.21 + s * 0.50), V(0.16, 1.79, 1.21 + s * 0.565), V(0, 1.79, 1.21 + s * 0.575)], 30), 0.016, 12)


def engine(st):
    S.vee(st, (0, 0.98, 0.720), 2, 0.25, 0.088, 0.22, 44)
    for c, r, long in (((0, -0.22, 0.480), 0.150, 0.46), ((0, 0.20, 0.425), 0.125, 0.46)):
        cylinder(st, c, r, long, X_)
    S.belt(st, 1.275, [(0, 0.720, 0.075), (0, 1.190, 0.150), (0.115, 0.930, 0.030)], 0.052)
    tube(st, "body", "mech", [V(0, 1.20, 0.72), V(0, 1.30, 0.72)], 0.05, 20)
    tube(st, "body", "steel", [V(0, 1.24, 1.19), V(0, 1.38, 1.20)], 0.032, 18)
    limb(st, (0.115, 1.22, 0.93), (0.02, 1.22, 0.80), 0.022, 0.024, 0.8, "mech", rib=False)
    cooler(st, (0, -0.66, 0.520), 0.32, 0.27, 0.045, -16)
    for s in (1, -1):
        one = Stock()
        S.turbo(one, (0.275, -0.46, 0.655), 0.066)
        cable(one, [(0.24, -0.20, 0.63), (0.29, -0.06, 0.70), (0.20, 0.10, 0.72)], 0.009, clips=3)
        cable(one, [(0.26, 0.18, 0.55), (0.30, 0.42, 0.62), (0.15, 0.80, 0.66)], 0.011, "chrome", clips=3)
        pipe(one, [(0.22, -0.22, 0.42), (0.385, -0.02, 0.325), (0.425, 0.50, 0.405), (0.450, 0.95, 0.540), (0.640, 1.62, 0.590)], 0.040)
        pipe(one, [(0.18, 0.86, 0.800), (0.40, 0.98, 0.800), (0.52, 1.16, 0.760), (0.700, 1.70, 0.700)], 0.034)
        st.take(one, mirror=s < 0)


def build(pose=RIDE, right=None):
    st = Stock()
    for make in (shell, frame, fins, cradle):
        st.take(S.half(make))
    for name, mount in (("F", FRONT), ("B", BACK)):
        for side, mirror in (("L", False), ("R", True)):
            one = Stock()
            leg(one, *mount)
            st.take(one, mirror=mirror, rename=lambda p, q="leg_" + name + side: q)
    engine(st)
    turbine(st)
    st.take(fan(pose["fan"]))
    st.take(vanes(-pose["steer"] * 1.4))
    S.seat(st, 0.0, 0.60, 0.925, 0.995, 0.165)
    S.roll(st, (-0.20, 0.70, 0.965), (0.20, 0.70, 0.965), 0.060)
    front = Stock()
    S.bars(front, (0, -0.60, 1.180), 0.36, 0.18)
    tube(front, "bars", "mech", [V(0, -0.60, 1.19), V(0, -0.72, 1.06)], 0.028, 18)
    st.take(front, M=S.spin((0, -0.4, 1.0), pose["steer"], (0, -0.62, 1.15)))
    for name, (x, y, k), turn in (("F", FRONT, pose["steer"]), ("B", BACK, 0.0)):
        for side, s in (("L", 1), ("R", -1)):
            one = Stock()
            S.skate(one, s * x, y, k)
            st.take(one, M=S.spin(Z_, turn, (s * x, y, 0)), rename=lambda p, q=f"skate_{name}{side}": q)
    skin = Sheet(SHOULDER, WAIST, (1, 0, 0.25), 0.045).skin()
    for s in (1, -1):
        paint = Stock()
        mark(paint, "body", "12", skin, 0.845, 0.40, 0.105, lift=0.0095, side=s)
        st.take(paint, mirror=s < 0)
    return st


def sink(p, by=0.022):
    """Lightened a lot, the drum under the plates of the ring would come through them: it steps back, where nobody sees it."""
    d = p.P - HUB
    along = d @ AXIS
    out = d - along[:, None] * AXIS
    r = np.linalg.norm(out, axis=1)
    mech = np.zeros(len(p.P), bool)
    mech[p.F[p.mat == p.stuffs.index("mech")]] = True
    drum = np.array([len(np.unique((np.arctan2(*(out[p.piece[:, 0] == k][:, [0, 2]].T)) * 8 / np.pi).astype(int))) > 12 for k in np.unique(p.piece[:, 0])])
    drum = mech & drum[np.unique(p.piece[:, 0], return_inverse=True)[1]] & (r > R + 0.006) & (np.abs(along) < 0.35)
    p.P = p.P - np.where(drum[:, None], out / np.maximum(r, 1e-9)[:, None] * np.minimum(by, r - R - 0.004)[:, None], 0)
    return p
