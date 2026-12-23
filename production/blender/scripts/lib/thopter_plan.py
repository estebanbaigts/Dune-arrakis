"""The plan of the ornithopter: every dimension used by the drawings and by the Blender build.

An original war machine, built on four sources: the book (wing-beat flight, jet pods, wings of "delicate metal
interleavings" that tuck back), the dragonfly (leaning thorax, long jointed abdomen, six legs), the hornet and the
scorpion (low head under a hard brow, hunched back, raised tail) and attack helicopters (flat armoured glass, plates
that meet in sharp creases, guns under the jaw). Three pairs of wings beat a third of a stroke apart: like the three
phases of an electric motor, their efforts cancel out at every moment, and the hull does not shake.

s: metres from the nose. x: metres to the left. z: metres above the reference line. g: facet of the hull, a number
that runs from the spine (0) over the brow (2) and the cheekbone (3) to the keel (5).
"""
from __future__ import annotations

import numpy as np
from scipy.interpolate import PchipInterpolator

from skin import Skin, smooth_line

CG = 8.6                      # the craft turns around this station; y = s - CG
GROUND = -2.75                # sand under the feet, wings and legs out: the belly low, the knees high, like a hunter before it leaps

# spine, edge of the spine, brow, cheekbone, jaw, keel
_HULL = [
    # s      T         A             B              C              D              E
    (0.00, (-0.62,), (0.00, -0.62), (0.00, -0.62), (0.00, -0.62), (0.00, -0.62), (-0.62,)),
    (0.10, (-0.37,), (0.07, -0.39), (0.20, -0.43), (0.31, -0.62), (0.20, -0.88), (-0.95,)),
    (0.45, (-0.07,), (0.11, -0.11), (0.48, -0.18), (0.68, -0.55), (0.43, -1.06), (-1.15,)),
    (1.00, (0.29,), (0.17, 0.23), (0.80, 0.10), (1.08, -0.47), (0.68, -1.23), (-1.34,)),
    (1.70, (0.68,), (0.22, 0.60), (1.04, 0.44), (1.39, -0.37), (0.87, -1.34), (-1.46,)),
    (2.45, (1.00,), (0.25, 0.92), (1.14, 0.74), (1.56, -0.26), (0.97, -1.36), (-1.48,)),
    (3.20, (1.20,), (0.28, 1.12), (1.05, 0.91), (1.42, -0.17), (0.90, -1.26), (-1.38,)),
    (3.90, (1.29,), (0.31, 1.22), (0.93, 0.99), (1.20, -0.10), (0.78, -1.10), (-1.22,)),
    (4.55, (1.58,), (0.40, 1.51), (1.25, 1.28), (1.55, 0.02), (0.98, -1.22), (-1.34,)),
    (5.30, (1.94,), (0.52, 1.87), (1.64, 1.63), (1.92, 0.12), (1.14, -1.36), (-1.48,)),
    (6.40, (2.20,), (0.60, 2.13), (1.82, 1.83), (2.06, 0.22), (1.20, -1.42), (-1.54,)),
    (7.70, (2.28,), (0.61, 2.21), (1.80, 1.87), (2.03, 0.30), (1.16, -1.36), (-1.48,)),
    (9.00, (2.15,), (0.55, 2.09), (1.58, 1.74), (1.83, 0.36), (1.00, -1.08), (-1.20,)),
    (10.2, (1.84,), (0.45, 1.79), (1.22, 1.47), (1.44, 0.44), (0.79, -0.60), (-0.72,)),
    (11.3, (1.50,), (0.36, 1.46), (0.88, 1.19), (1.03, 0.50), (0.57, -0.10), (-0.20,)),
    (12.1, (1.30,), (0.29, 1.26), (0.68, 1.03), (0.80, 0.54), (0.45, 0.12), (0.05,)),
]
# how sharp each corner is bent along the hull: 0 a blade .. 1 a curve
_ROUND = {0.00: (1, .5, .4, .3, .4, 1), 0.30: (.12, .3, .12, .10, .25, 1), 3.2: (.12, .3, .12, .08, .2, 1), 5.3: (.3, .3, .12, .08, .2, 1), 9.0: (.3, .3, .14, .10, .2, 1), 12.1: (1, .4, .3, .25, .4, 1)}


def hull():
    ks = sorted(_ROUND)
    rnd = np.array([_ROUND[k] for k in ks], float)
    st = []
    for s, t, a, b, c, d, e in _HULL:
        st.append((s, [(0, t[0]), a, b, c, d, (0, e[0])], [np.interp(s, ks, rnd[:, i]) for i in range(6)]))
    return Skin(st, y0=-CG, soft=0.018)


# ---------------------------------------------------------------- eyes, brow, door, shoulders, frames
# lines on the hull are given as (s, g)
EYE = ((0.26, 2.88), (2.78, 2.93), (3.42, 2.12), (0.19, 2.30))         # front low, rear low, rear high, front high
CHEEK = ((0.98, 3.13), (2.36, 3.11), (1.98, 3.62), (1.06, 3.58))       # the low windows, that look at the ground
EYE_RIBS = (0.285, 0.520, 0.755)                                       # shares of the way from front to rear
LEAN = 0.75                                                            # frames lean like the flank of a dragonfly
NECK, REAR = 3.72, 12.06                                               # frame between head and thorax; last frame
SHIELDS = ((4.70, 5.62, 0.30), (6.36, 7.18, 0.26), (7.92, 8.72, 0.24), (9.46, 10.62, 0.17))      # plates over the shoulders: from, to, how high they stand
INTAKE = dict(s=(4.42, 7.05), low=(-0.52, 0.00), high=(1.26, 1.06), out=0.70, lean=0.36)
DOOR = ((7.52, 3.10), (8.50, 3.10), (8.50, 3.93), (7.52, 3.93))


# ---------------------------------------------------------------- tail: jointed like the tail of a scorpion
TAIL_FROM, TAIL_LENGTHS = 12.0, (1.34, 1.44, 1.46, 1.40, 1.28, 1.14, 0.96)
_K = [11.8, 13.2, 14.8, 16.4, 18.0, 19.6, 21.2]
tail_axis = smooth_line(_K, [0.72, 0.74, 0.66, 0.62, 0.72, 0.98, 1.34])
tail_half = smooth_line(_K, [0.66, 0.50, 0.42, 0.40, 0.42, 0.40, 0.24])


def tail_section(s, grow=0.0):
    """Control polygon of the tail's half section: a roof, two flat flanks, a narrow belly."""
    w, z = tail_half(s) + grow, tail_axis(s)
    return [(0, z + 1.12 * w), (0.24 * w, z + 1.05 * w), (1.00 * w, z + 0.34 * w), (0.98 * w, z - 0.20 * w),
            (0.40 * w, z - 0.98 * w), (0, z - 1.10 * w)]


def tail_segment(i, overlap=0.10):
    """Skin of one ring: it flares towards its end, and the next one slides under it."""
    a = TAIL_FROM + sum(TAIL_LENGTHS[:i])
    b = a + TAIL_LENGTHS[i]
    s = np.linspace(a - overlap, b, 7)
    st = [(k, [(x, z) for x, z in tail_section(k, 0.075 * (k - a) / (b - a) - 0.030)], (1, 0.4, 0.22, 0.22, 0.4, 1)) for k in s]
    return Skin(st, y0=-CG, blunt=False, nr=120, nt=241, soft=0.012), a, b


# ---------------------------------------------------------------- wings: six blades
# hinge (s, x, z), length, sweep (+ forward) and rise at rest, in degrees; phase: share of a beat behind the first pair
WINGS = {"fore": dict(hinge=(6.00, 1.80, 1.84), length=12.0, sweep=15.0, rise=9.0, phase=0.0),
         "mid": dict(hinge=(7.55, 1.82, 1.90), length=12.8, sweep=1.0, rise=6.0, phase=1 / 3),
         "hind": dict(hinge=(9.10, 1.60, 1.76), length=11.6, sweep=-13.0, rise=3.0, phase=2 / 3)}
# the membrane starts at ROOT, beyond the hinges: leading edge (forward of the spar axis) and chord, curved like a sabre
ROOT = 0.088
_LEAD = ([ROOT, .12, .25, .40, .55, .70, .84, .93, 1], [.06, .10, .17, .22, .21, .12, -.10, -.34, -.62])
_CHORD = {"fore": ([ROOT, .11, .16, .24, .36, .50, .66, .80, .90, .96, 1], [.18, .28, .54, .80, .95, .99, .93, .78, .56, .32, 0]),
          "mid": ([ROOT, .11, .16, .24, .36, .50, .66, .80, .90, .96, 1], [.18, .28, .56, .84, 1.00, 1.03, .96, .80, .57, .33, 0]),
          "hind": ([ROOT, .10, .15, .22, .33, .48, .64, .79, .90, .96, 1], [.18, .32, .66, .96, 1.10, 1.09, .99, .81, .57, .33, 0])}
NODUS = 0.47                  # the joint in the middle of the leading edge
STIGMA = (0.845, 0.90)        # the weighted pod near the tip


def wing_outline(which, n=260):
    """(u, v) metres in the wing's plane: u along the span, v towards the trailing edge."""
    L = WINGS[which]["length"]
    x = ROOT + (1 - ROOT) * (0.5 - 0.5 * np.cos(np.linspace(0, np.pi, n)))
    lead = -PchipInterpolator(*_LEAD)(x)
    trail = lead + PchipInterpolator(*_CHORD[which])(x)
    return x * L, lead, trail


# ---------------------------------------------------------------- legs: six, as on the insect
# s, f: foot of the hip on the hull. az: where the leg points, 0 outwards, + backwards. femur, toes:
# (length, degrees above the horizon) of each part at rest; the shin reaches for the ground.
LEG_SCALE = 1.80              # every section of the legs is drawn for a lighter craft, then grown
LEGS = {"fore": dict(s=4.22, f=0.790, az=-40.0, femur=(1.72, 58.0), shin=-66.0, toes=((0.58, -54.0), (0.48, -8.0), (0.42, 0.0))),
        "mid": dict(s=7.02, f=0.780, az=4.0, femur=(1.88, 58.0), shin=-66.0, toes=((0.64, -54.0), (0.54, -8.0), (0.47, 0.0))),
        "hind": dict(s=9.42, f=0.790, az=44.0, femur=(1.96, 15.0), shin=-46.0, toes=((0.70, -44.0), (0.60, -8.0), (0.52, 0.0)))}
# folded: turn of the hip about its turret, of the thigh about its pin (degrees), and when the thigh lifts. The three
# legs of a side lie one behind the other along the flank; checked against hull, guns, intakes and jets along the whole way
FOLD = {"fore": (-88.0, 18.0, 0.40, 0.95), "mid": (-98.0, 13.0, 0.40, 0.95), "hind": (-48.0, 31.0, 0.40, 0.95)}
CLOSE = 174.0                 # angle between thigh and shin when folded
TUCK = (172.0, 2.0, 0.0)      # toes when folded: the first one turns back over the shin, the others follow in line
HIP = 0.27 * LEG_SCALE        # the pin of the thigh stands this far from the hull
SOLE = 0.075 * LEG_SCALE      # sole of the last toe under its axis


def leg_frame(which, skin=None):
    """Joints and axes of a left leg at rest, in craft axes. The whole leg lies in one upright plane,
    which turns with the hip about `turret`; every other joint turns about `pin`."""
    d = LEGS[which]
    skin = skin or hull()
    a = d["f"] * float(skin.girth(d["s"]))
    base, n = skin.point(d["s"], a), skin.normal(d["s"], a)
    az = np.radians(d["az"])
    out = np.array([np.cos(az), np.sin(az), 0.0])                       # outwards, level
    pin = np.cross(out, (0, 0, 1.0))
    turret = n - pin * np.dot(n, pin)
    turret /= np.linalg.norm(turret)
    way = lambda deg: out * np.cos(np.radians(deg)) + np.array([0, 0, 1.0]) * np.sin(np.radians(deg))
    hip = base + turret * HIP
    knee = hip + way(d["femur"][1]) * d["femur"][0]
    drop = [L * way(g) for L, g in d["toes"]]
    need = knee[2] + sum(drop)[2] - (GROUND + SOLE)
    shin = need / -np.sin(np.radians(d["shin"]))
    j = [hip, knee, knee + way(d["shin"]) * shin]
    for k in drop:
        j.append(j[-1] + k)
    return dict(base=base, n=n, turret=turret, pin=pin, out=out, joints=np.array(j), shin=shin,
                angles=np.array([d["femur"][1], d["shin"], *(g for _, g in d["toes"])]),
                lengths=np.array([d["femur"][0], shin, *(L for L, _ in d["toes"])]))


# ---------------------------------------------------------------- jet pods, guns, spines
JET = dict(s=9.30, x=2.16, z=0.46, r=0.34, scale=1.52)                  # front of the pod, its axis; r: radius before it is grown
GUN = dict(rear=(3.35, 0.93, -1.40), front=(0.80, 0.93, -1.33), muzzle=(-1.05, 0.87, -1.22))      # (s, x, z)
SPINES = ((4.78, .60), (5.44, .85), (6.22, 1.10), (7.15, 1.25), (8.14, 1.20), (9.08, 1.02), (9.93, .84), (10.68, .68), (11.36, .54))    # where, how large


# ---------------------------------------------------------------- tail fins (s, x, z) of the corners
FINS = {"upper": [(19.35, 0.16, 1.10), (20.90, 0.14, 1.36), (23.00, 2.10, 2.82), (22.62, 2.18, 2.88), (21.45, 1.66, 2.36)],
        "lower": [(19.20, 0.00, 0.60), (20.60, 0.00, 0.92), (22.00, 0.00, -0.80), (21.58, 0.00, -0.86)]}

# ---------------------------------------------------------------- wing drive, one per wing (front view, metres)
GEAR = 1.30                                                             # hinges and cranks are drawn for a lighter craft, then grown
ARM, CRANK, ROD, SHAFT = 0.40 * GEAR, 0.150 * GEAR, 0.90 * GEAR, (-0.34 * GEAR, -0.94 * GEAR)      # inner arm, crank throw, rod, crank centre from the hinge
FOLD_AT, PITCH_AT = 0.265 * GEAR, 0.60 * GEAR                           # along the span: the hinge that folds the wing back, the bearing where it turns on itself


def flap(turn, arm=ARM, crank=CRANK, rod=ROD, shaft=SHAFT):
    """Rise of the wing, in degrees, when the crank stands at `turn` degrees (0: pin outboard)."""
    t = np.radians(turn)
    dx, dz = -shaft[0] - crank * np.cos(t), -shaft[1] - crank * np.sin(t)
    d2 = dx * dx + dz * dz
    return np.degrees(np.arctan2(dz, dx) - np.arccos((d2 + arm * arm - rod * rod) / (2 * arm * np.sqrt(d2))))


def place(which, uv, side=1, rise=None, sweep=None, twist=0.0):
    """Points of a wing's plane, on the craft: (s, x, z)."""
    w = WINGS[which]
    rise, sweep = np.radians(w["rise"] if rise is None else rise), np.radians(w["sweep"] if sweep is None else sweep)
    uv = np.asarray(uv, float)
    u, v = uv[..., 0], uv[..., 1]
    s0, x0, z0 = w["hinge"]
    tw = np.radians(twist)
    v, up = v * np.cos(tw), -v * np.sin(tw)
    x, z = u * np.cos(rise) - up * np.sin(rise), u * np.sin(rise) + up * np.cos(rise)
    x, s = x * np.cos(sweep) + v * np.sin(sweep), -x * np.sin(sweep) + v * np.cos(sweep)
    return np.stack([s0 + s, side * (x0 + x), z0 + z], -1)
