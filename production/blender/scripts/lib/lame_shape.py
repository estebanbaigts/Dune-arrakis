"""La Lame: the motorbike of the dunes. A steel skate in front, a paddle wheel behind, the engine bare between them.

3.9 m long; nose towards -y, the sand at z = 0. Parts that move: bars (with the fork), skate, wheel, swing (the arm of the wheel, its chain, its brake),
stay (the two rods that hold the claw), body. How they give way over a bump is in GIVE.
"""
from __future__ import annotations

import sand_parts as S
from sand_parts import V, X_, Sheet, Stock, blade, cable, caliper, canister, chain, claw, cooler, cylinder, fairing, gun, limb, pipe, seam, spring, tube, turned
import swift_mesh as Q
from swift_mesh import bend, bolts
from swift_shape import mark

BIG, CG = 0.42, 0.0
RIDE = dict(steer=0.0)
TURN = dict(steer=13.0)
WHEEL, HEAD = V(0, 1.12, 0.55), V(0, -0.71, 1.04)
RIDER = dict(who="sentinel", seat=(0, 0.30, 1.00), grip=(0.32, -0.48, 1.17), peg=(0.275, 0.12, 0.31), lean=48, twist=-10)
# what each thing leaves in the sand: x, width, where it begins, how deep, and what it is
TRAIL = [(0.0, 0.26, -1.15, 0.030, "skate"), (0.0, 0.31, 1.15, 0.050, "wheel")]

# a bump lifts a skate or a wheel: how much of it each part follows, from 0 to 1, by the place (x, y, z) of its points
GIVE = dict(bars=("front", lambda x, y, z: S.np.clip((0.86 - z) / 0.56, 0, 1)), swing=("rear", lambda x, y, z: S.np.clip((y - 0.40) / 0.72, 0, 1.6)),
            stay=("rear", lambda x, y, z: S.np.clip((1.165 - z) / 0.565, 0, 1)))

RIDGE = [(0, -1.46, 0.835), (0, -0.96, 1.035), (0, -0.52, 1.165), (0, -0.16, 1.085), (0, 0.02, 0.955)]
SHOULDER = [(0.014, -1.46, 0.828), (0.125, -0.96, 0.960), (0.196, -0.52, 1.045), (0.170, -0.14, 0.995), (0.115, 0.04, 0.930)]
WAIST = [(0.024, -1.42, 0.800), (0.180, -0.96, 0.838), (0.268, -0.52, 0.862), (0.232, -0.10, 0.845), (0.150, 0.10, 0.850)]
BELLY = [(0.010, -1.34, 0.770), (0.075, -0.94, 0.735), (0.135, -0.52, 0.700), (0.140, -0.10, 0.690), (0.115, 0.10, 0.750)]
CREST = [(0, 0.60, 1.000), (0, 1.12, 1.150), (0, 1.80, 1.300)]
RAIL = [(0.105, 0.58, 0.970), (0.118, 1.10, 1.105), (0.014, 1.80, 1.285)]
FOOT = [(0.150, 0.46, 0.860), (0.165, 1.06, 0.990), (0.020, 1.84, 1.245)]


def shell(st):
    """The tank and its beak, the tail: what one sees first."""
    side = Sheet(SHOULDER, WAIST, (1, 0, 0.45), 0.020)
    fairing(st, Sheet(RIDGE, SHOULDER, (0.25, 0, 1), 0.010), (0, 0.40, 0.74, 1), edge=None, second=True)
    fairing(st, side, (0, 0.44, 0.76, 1), gills=1)
    seam(st, side, 0.05, 0.42, 0.52)
    fairing(st, Sheet(WAIST, BELLY, (1, 0, -0.8), 0.012), (0, 0.38, 0.72, 1), second=False, edge="mech")
    tube(st, "body", "steel", bend(S.np.array(RIDGE[1:], float) + (0, 0, 0.012), 40), 0.0055, 8)
    fairing(st, Sheet(CREST, RAIL, (0.2, 0, 1), 0.012), (0, 0.46, 1), edge=None, second=False)
    fairing(st, Sheet(RAIL, FOOT, (1, 0, 0.1), 0.014), (0, 0.46, 1), gills=0)
    under = [(x * 0.35, y, z - 0.05) for x, y, z in FOOT]
    fairing(st, Sheet(FOOT, under, (0.2, 0, -1), 0.0), (0, 0.5, 1), second=False, edge=None, nails=False)
    # the wedge below: it opens the sand before the engine
    fairing(st, Sheet([(0.150, -0.66, 0.430), (0.236, -0.22, 0.360), (0.226, 0.40, 0.350)], [(0.060, -0.62, 0.235), (0.150, -0.22, 0.165), (0.130, 0.40, 0.205)], (1, 0, -0.5), 0.018), (0, 0.5, 1), gills=1)
    # the light at the end of the tail
    tube(st, "body", "ember", bend([V(0.045, 1.70, 1.236), V(0.028, 1.80, 1.250), V(0, 1.838, 1.256)], 14), 0.0070, 8)


def frame(st):
    """Tubes between the tank and the engine."""
    top = [(0.120, -0.66, 0.80), (0.150, -0.30, 0.72), (0.165, 0.10, 0.74), (0.120, 0.62, 0.88), (0.070, 1.30, 1.07)]
    low = [(0.105, -0.64, 0.72), (0.175, -0.50, 0.40), (0.190, -0.10, 0.235), (0.185, 0.36, 0.300), (0.165, 0.46, 0.560), (0.120, 0.62, 0.850)]
    tube(st, "body", "mech", bend(top, 50), 0.022, 14)
    tube(st, "body", "mech", bend(low, 60), 0.022, 14)
    for a, b in (((0.13, -0.56, 0.77), (0.183, -0.42, 0.335)), ((0.15, -0.30, 0.72), (0.183, -0.42, 0.335)), ((0.15, -0.30, 0.72), (0.19, 0.02, 0.60)), ((0.165, 0.10, 0.74), (0.19, 0.02, 0.60)), ((0.19, 0.02, 0.60), (0.178, 0.40, 0.42))):
        tube(st, "body", "mech", [V(*a), V(*b)], 0.0130, 12)
        turned(st, "body", "steel", V(*a), V(*b) - V(*a), [(0.0145, 0.02), (0.020, 0.024), (0.020, 0.040), (0.0145, 0.044)], 20)
    spring(st, (0.150, 0.46, 0.60), (0.170, 0.84, 1.00), 0.043, 9, 0.0085)
    S.step(st, 0.285, 0.10, 0.285, 0.18)


def swing(st):
    """The arm of the wheel and what it carries."""
    limb(st, (0.175, 0.38, 0.41), (0.262, 1.12, 0.55), 0.066, 0.052, 0.62)
    limb(st, (0.150, 0.56, 0.70), (0.250, 1.02, 0.585), 0.030, 0.026, 0.8, "mech")
    limb(st, (0.196, 0.60, 0.455), (0.165, 0.58, 0.70), 0.026, 0.024, 0.8, "mech")
    turned(st, "body", "mech", V(0.19, 1.12, 0.55), X_, [(0, 0), (0.052, 0), (0.060, 0.008), (0.060, 0.10), (0.045, 0.108), (0.040, 0.128), (0, 0.128)], 36)
    turned(st, "body", "steel", V(0.318, 1.12, 0.55), X_, [(0.030, 0), (0.028, 0.012), (0, 0.012)], 6)
    claw(st, WHEEL, 0.635, 0.20, 68, 150, 0.0, hook=0.16)
    cable(st, [(0.12, -0.55, 0.78), (0.19, -0.10, 0.66), (0.20, 0.36, 0.52), (0.235, 0.90, 0.60), (0.215, 1.02, 0.66)], 0.0055, clips=4)


def stay(st):
    limb(st, (0.20, 1.12, 0.60), (0.085, 1.02, 1.165), 0.018, 0.016, 0.8, "mech", rib=False)


def engine(st):
    """Two drums across the frame, the belt that joins them, a snail, the cooler, the pipes."""
    for c, r, long in (((0, -0.20, 0.47), 0.155, 0.34), ((0, 0.16, 0.41), 0.130, 0.38)):
        cylinder(st, c, r, long, X_)
    block = Sheet([(0.150, -0.34, 0.60), (0.165, 0.0, 0.625), (0.150, 0.34, 0.58)], [(0.150, -0.30, 0.30), (0.165, 0.0, 0.24), (0.150, 0.34, 0.28)], (1, 0, 0), 0.012)
    for s in (1, -1):
        half = Stock()
        fairing(half, block, (0, 0.5, 1), "mech", second=False, edge=None)
        limb(half, (0.10, -0.03, 0.69), (0.10, -0.03, 0.58), 0.05, 0.045, 0.9, "mech", rib=False)
        S.turbo(half, (0.215, -0.40, 0.60), 0.066)
        tube(half, "body", "burnt", bend([V(0.17, -0.27, 0.62), V(0.20, -0.32, 0.665), V(0.21, -0.40, 0.668)], 20), 0.026, 16)
        cable(half, [(0.20, -0.16, 0.62), (0.235, -0.06, 0.68), (0.18, 0.06, 0.72)], 0.009, clips=3)
        cable(half, [(0.20, -0.24, 0.62), (0.25, -0.14, 0.65), (0.21, 0.12, 0.545)], 0.006)
        cable(half, [(0.225, 0.13, 0.50), (0.25, 0.28, 0.56), (0.16, 0.40, 0.70)], 0.010, "chrome", clips=2)
        pipe(half, [(0.13, -0.28, 0.40), (0.285, -0.12, 0.315), (0.315, 0.48, 0.43), (0.305, 1.04, 0.87), (0.235, 1.52, 1.045)], 0.040)
        pipe(half, [(0.13, 0.14, 0.33), (0.275, 0.24, 0.265), (0.330, 0.66, 0.385), (0.345, 1.10, 0.76), (0.290, 1.46, 0.925)], 0.034)
        st.take(half, mirror=s < 0)
    cooler(st, (0, -0.565, 0.560), 0.30, 0.34, 0.045, -14)


def drive(st):
    """What is not the same on both sides: the chain on the left, the brake on the right."""
    chain(st, 0.196, [(0.36, 0.41, 0.060), (1.12, 0.55, 0.150)])
    S.disc(st, V(-0.186, 1.12, 0.55), -X_, 0.085, 0.165, "wheel")
    caliper(st, (-0.190, 1.01, 0.655), (0, -1, 0.95))
    limb(st, (-0.215, 1.02, 0.63), (-0.215, 0.74, 0.50), 0.018, 0.018, 0.8, "mech", rib=False)
    Q.ram(st, "body", V(-0.23, 0.42, 0.53), V(-0.225, 0.86, 0.60), 0.018, 0.5)


def baggage(st):
    """What its rider takes along: two flasks of ember, a blanket."""
    canister(st, (0.205, 0.72, 0.985), (0.225, 1.10, 1.085), 0.052)
    for y, z in ((0.80, 0.98), (1.00, 1.03)):
        limb(st, (0.11, y, z - 0.01), (0.19, y, z + 0.02), 0.014, 0.014, 0.8, "mech", rib=False)


def fork(st):
    """The girder that holds the skate: two rams, two arms, a great spring; it turns with the bars."""
    limb(st, (0.078, -1.00, 0.285), (0.112, -0.56, 0.745), 0.030, 0.034, 0.8)
    Q.ram(st, "bars", V(0.088, -1.27, 0.275), V(0.092, -0.76, 1.075), 0.030, 0.54)
    limb(st, (0.080, -1.15, 0.50), (0.090, -0.86, 0.46), 0.018, 0.018, 0.8, "mech", rib=False)
    for z, y in ((1.055, -0.745), (0.860, -0.870)):
        limb(st, (0.112, y, z), (0.0, y - 0.03, z + 0.012), 0.034, 0.030, 0.6, "mech", rib=False)
        bolts(st, "body", [V(0.092, y - 0.045, z)], [V(0, -1, 0)], r=0.012)
    blade(st, (0.112, -1.24, 0.40), (0.255, -0.36, 0.60), (0, -0.4, 1), 0.155, 0.012, 0.06, "shell")
    blade(st, (0.118, -1.25, 0.375), (0.268, -0.32, 0.565), (0, -0.4, 1), 0.050, 0.013, 0.06, "steel")
    cable(st, [(0.07, -0.72, 1.08), (0.125, -0.98, 0.86), (0.112, -1.12, 0.58), (0.075, -1.10, 0.33)], 0.0065, clips=4)


def build(pose=RIDE, right=None):
    st, middle = Stock(), Stock()
    for make in (shell, frame, baggage):
        st.take(S.half(make))
    st.take(S.half(swing), rename=lambda p: "swing" if p == "body" else p)
    st.take(S.half(stay), rename=lambda p: "stay")
    moving = Stock()
    drive(moving)
    st.take(moving, rename=lambda p: "swing" if p == "body" else p)
    engine(middle)
    S.roll(middle, (-0.19, 0.675, 1.062), (0.19, 0.675, 1.062), 0.060)
    S.seat(middle, -0.02, 0.60, 0.925, 0.985, 0.155)
    st.take(middle)
    S.wheel(st, WHEEL, 0.55, 0.30, 18, 7)
    front = S.half(fork)
    spring(front, (0, -1.10, 0.34), (0, -0.80, 0.97), 0.052, 10, 0.0105)
    tube(front, "bars", "mech", [V(0, -0.62, 0.72), V(0, -0.70, 1.10)], 0.034, 20)
    S.bars(front, (0, -0.64, 1.165))
    limb(front, (0.09, -0.72, 1.09), (-0.09, -0.72, 1.09), 0.030, 0.030, 0.8, "mech", rib=False)
    for s in (-1, 1):
        gun(front, (s * 0.165, -0.88, 0.745), 0.62, 0.021)
        limb(front, (s * 0.10, -0.80, 0.80), (s * 0.16, -0.78, 0.755), 0.018, 0.020, 0.8, "mech", rib=False)
    S.skate(front, 0, -1.12)
    M = S.spin((0, -0.10, 1.0), pose["steer"], HEAD)
    st.take(front, M=M, rename=lambda p: "skate" if p == "skate" else "bars")
    paint = Stock()
    skin = Sheet(SHOULDER, WAIST, (1, 0, 0.45), 0.020).skin()
    mark(paint, "body", "07", skin, 0.865, 0.46, 0.090, lift=0.0095, side=1)
    st.take(paint)
    other = Stock()
    mark(other, "body", "07", skin, 0.865, 0.46, 0.090, lift=0.0095, side=-1)
    st.take(other, mirror=True)
    return st
