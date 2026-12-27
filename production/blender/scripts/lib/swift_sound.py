"""The sounds of the martinet, from real recordings only (lib/recordings.py): engines, metal, sand, air. No beast in it: a machine.

    film(shots, tail)     stereo samples at RATE for the shots of swift_film, one after the other, then `tail` seconds of black
    singles(*names)       the sounds one by one, for the game: {name: samples}"""
from __future__ import annotations

import math
from functools import lru_cache

import numpy as np
from scipy import signal
from scipy.ndimage import uniform_filter1d

from recordings import RATE, Tape, band, clock, curve, endless, heard, load, loop, master, peak, pile, press, rng, summit, take, warp


# ------------------------------------------------------------- the machine ---
def turbine(speed, fire, seed=0.0):
    """A real F-22 whose turbines are quickened, a real F-15 and a real flame for the fire. speed: 1 = as recorded; fire: 0..1."""
    n = len(speed)
    whine = warp(endless("f22", int(np.sum(speed)) + RATE, 0.5, 19.0, begin=seed), speed)[:n]
    roar, flame = endless("f15", n, 3.0, 11.0, begin=seed), endless("fire", n, 1.0, 19.0, begin=seed)
    rms = lambda x: x / np.sqrt(np.mean(x ** 2) + 1e-12)
    return 0.80 * rms(whine) * np.clip(speed / 0.7, 0, 1.2) + fire * (0.38 * rms(roar) + 0.16 * rms(band(flame, 60)))


def spool(seconds=5.0):
    """It wakes: the fire takes, the shaft climbs."""
    t = clock(seconds)
    x = turbine(curve(t, (0, 0.60), (0.8, 0.66), (2.4, 0.86), (seconds, 1.10)), curve(t, (0, 0.0), (0.25, 0.20), (2.0, 0.35), (seconds, 1.0)))
    x *= curve(t, (0, 0.0), (0.35, 0.30), (seconds * 0.5, 0.65), (seconds - 0.7, 1.0), (seconds, 0.0))
    return peak(pile((0, peak(x), 1.0), (0.0, whump(), 0.35)))


def howl(seconds=2.2):
    """It dives: a real F-22 whose turbines are pushed far beyond, a real fighter that comes closer. No beast in it, a machine."""
    t = clock(seconds)
    rise = lambda a, b: a * (b / a) ** ((t / seconds) ** 1.3)
    loud = curve(t, (0, 0.10), (0.45 * seconds, 0.40), (0.85 * seconds, 1.0), (seconds, 0.9))
    whine = peak(band(warp(endless("f22", int(2.6 * len(t)), 0.5, 19.0), rise(0.95, 2.05)), 350, 11000)[:len(t)])
    second = peak(band(warp(endless("f22", int(2.6 * len(t)), 0.5, 19.0, begin=6.0), rise(0.70, 1.52)), 200, 7000)[:len(t)])
    near = peak(warp(load("pass2")[int(3.2 * RATE):], rise(0.85, 1.15))[:len(t)])
    m = min(len(whine), len(second), len(near), len(t))
    return press((whine[:m] + 0.7 * second[:m] + 0.8 * near[:m]) * loud[:m], 1.4)


def whump():
    return peak(pile((0, take("air", 0.02, 1.0, 0.42, 30, 2600, end=0.8), 1.0), (0.01, take("fire", 1.0, 2.2, 0.8, 40, end=0.9), 0.5)))


# --------------------------------------------------------- the wings, the air ---
def beat(weight=1.0):
    """One stroke of a wing of ten metres."""
    a = take("swing", 0.08, 0.50, 0.46 / weight, 24, 2500, 0.10, 0.3)
    c = take("cloth", 0.10, 0.60, 0.42 / weight, 30, 7000, 0.08, 0.4)
    u = take("umbrella", 0.90, 1.60, 0.55, 90, 9000, 0.10, 0.6)
    return press(pile((0.0, a, 1.0), (0.05, c, 0.35), (0.28, u, 0.22)), 1.4)


def feathers(seconds=1.3, seed="open", many=6):
    """The blades of the wing, let out one after the other by a hoist: only the last one rings."""
    r = rng(seed)
    parts = [(seconds * i / many + r.uniform(0, 0.03), take(("hoist", "hoist2")[i % 3 == 2], 0.0, 0.62, r.uniform(0.72, 1.0), 90, 12000, 0.002, 0.2), r.uniform(0.6, 1.0)) for i in range(many)]
    parts += [(seconds * (i + 0.5) / many, take("sword", 0.03, 0.60, r.uniform(0.6, 0.9), 200, 9000, 0.05, 0.12), 0.22) for i in range(many)]
    return peak(pile(*parts, (seconds, take("sword", 0.35, 1.5, 0.80, 200, 9000, 0.05, 0.6), 0.35)))


def unfold():
    """The bolts let go, the hinges complain, the blades come out, everything locks."""
    return peak(pile((0.0, lock(), 1.0), (0.10, take("coupler", 0.0, 0.7, 0.6, 80), 0.35), (0.25, take("spring", 2.75, 4.75, 0.95, 50, 6000, 0.05, 0.3), 0.45), (0.30, feathers(1.45), 0.60), (1.95, take("chains", 0.02, 0.8, 0.7, 60, 8000, 0.002, 0.4), 0.25), (1.98, lock(True), 1.0)))


def lock(second=False):
    a = take("gate", 0.34, 1.10, 0.72, 35, 9000, 0.002, 0.5)
    b = take("stomp2" if second else "stomp", 0.21 if second else 0.0, 1.0, 0.80, 35, 9000, 0.002, 0.5)
    return press(pile((0.0, a, 0.7), (0.0, b, 0.9)), 1.4)


def legs():
    return peak(pile((0.0, take("coupler", 0.0, 0.7, 0.75, 100), 0.4), (0.06, take("hoist", 0.0, 0.62, 0.66, 90, 9000, 0.002, 0.2), 0.7), (0.52, take("hoist2", 0.0, 0.60, 0.80, 90, 9000, 0.002, 0.2), 0.6), (1.02, lock(True), 1.0)))


def talons():
    parts = []
    for i, s in enumerate((0.95, 0.82, 1.04, 0.74)):
        parts += [(0.085 * i, take("vise", 0.17, 0.60, s, 200, 13000, 0.001, 0.2), 0.8), (0.085 * i, take("knives", 0.30, 1.0, 0.7 * s, 300, 12000, 0.004, 0.4), 0.45)]
    return peak(pile(*parts))


# -------------------------------------------------------------------- the sand ---
def gust():
    """What the first stroke throws up: a line of charges in the sand, an avalanche, a wheel in the gravel."""
    a = take("avalanche", 0.55, 5.0, 1.0, 28, 9000, 0.03, 2.2)
    g = take("gravel", 1.0, 3.2, 0.85, 200, 14000, 0.06, 1.6)
    k = take("boots", 14.0, 17.0, 0.9, 900, 14000, 0.3, 2.0)
    s = take("mine", 0.0, 1.2, 0.60, 26, 900, 0.004, 1.2)
    return press(pile((0.0, s, 0.8), (0.04, a, 0.5), (0.03, g, 0.9), (0.5, k, 0.40)), 1.3)


def dragged(seconds=2.4):
    """The tip of a wing writes in the sand."""
    g = take("gravel", 1.05, 2.75, 0.72, 160, 13000, 0.4, 0.5)
    k = take("boots", 13.8, 13.8 + seconds * 1.3, 1.3, 300, 14000, 0.3, 0.4)
    h = take("sanding", 0.4, 0.4 + seconds * 0.6, 0.6, 500, 9000, 0.3, 0.4)
    return peak(pile((0.0, g, 0.7), (0.0, k, 0.8), (0.0, h, 0.35)))


# -------------------------------------------------------------------- the guns ---
@lru_cache(4)
def rounds():
    """The single shots of the real bursts: where each one begins."""
    x = load("fifty")
    e = np.abs(band(x, 2500))
    e = uniform_filter1d(e, int(0.003 * RATE))
    p, _ = signal.find_peaks(e, height=0.30 * e.max(), distance=int(0.07 * RATE))
    return p / RATE


def gun(i=0):
    """One round: a .50 for the crack, a 25 mm for the body, a railgun for the weight."""
    at = rounds()
    a = at[i % len(at)] - 0.008
    c = take("fifty", max(a, 0), a + 0.095, 0.92, 60, None, 0.001, 0.03)
    m = take("chain", 0.292 + 0.305 * (i % 3), 0.292 + 0.305 * (i % 3) + 0.28, 0.80, 45, None, 0.002, 0.16)
    w = take("rail", 0.0, 0.9, 0.80, 28, 5000, 0.001, 0.8)
    return press(pile((0.0, c, 1.0), (0.0, m, 0.75), (0.0, w, 0.55)), 1.5)


def salvo(when=(0.0, 0.11, 0.22, 0.33, 0.44), tail=True):
    parts = [(x, gun(i), 0.9) for i, x in enumerate(when)]
    if tail:
        parts += [(when[-1] + 0.02, take("blast", 4.15, 7.8, 1.0, 40, 6000, 0.01, 2.0), 0.45), (when[1] + 0.35, take("shells", 0.6, 3.6, 0.9, 400, None, 0.01, 0.8), 0.10)]
    return press(pile(*parts), 1.3)


def blow():
    """The end: a cannon, a door of iron, a sonic boom."""
    return press(pile((0.0, take("cannon", 0.12, 2.6, 0.70, 24, None, 0.001, 1.6), 1.0), (0.0, take("stomp", 0.0, 2.6, 0.52, 26, 7000, 0.002, 2.0), 0.8), (0.0, take("boom", 0.95, 5.5, 0.85, 26, 5000, 0.01, 3.0), 0.55)), 1.6)


# --------------------------------------------------------------------- passing ---
def flyby(which=1):
    if which == 1:
        return peak(pile((0.0, take("pass1", 1.55, 8.5, 0.94, 35, None, 0.25, 3.0), 1.0), (0.35, take("boom", 1.0, 4.5, 0.9, 28, 400, 0.05, 2.5), 0.35)))
    return take("pass2", 3.2, 9.8, 0.92, 35, None, 1.2, 2.5)


def measured(shots, name):
    """From the film itself: where the craft is for the ear, and how its left wing goes. One value every 1/60 s."""
    play, seconds = shots[name][:2]
    X = np.arange(0, seconds + 1e-6, 1 / 60)
    C = [play(x) for x in X]
    at = np.array([c["at"] for c in C]) + (0, 0, 3.2)
    eye = np.array([c["eye"] for c in C])
    P = -eye if C[0].get("with_us") else at - eye
    P = P.astype(float)
    if C[0].get("with_us"):
        P[:, 2] = 2.0
    else:
        P[:, 2] = at[:, 2] - eye[:, 2]
    lift = np.array([c["L"]["arm"][1] + 0.6 * c["L"]["hand"][1] for c in C])
    v = np.gradient(lift, X)
    go = np.linalg.norm(np.gradient(at, X, axis=0), axis=1)
    return X, P, v, np.hypot(go, np.abs(np.radians(v)) * 6.0), C


# ------------------------------------------------------------------ the film ---


def film(shots, tail=2.8):
    """The shots of swift_film one after the other, then `tail` seconds of black. Gives the samples, when each shot begins, when the last one ends."""
    start, at = {}, 0.0
    for name, s in shots.items():
        start[name] = at
        at += round(s[1] * 24) / 24
    end, whole = at, at + tail
    T = Tape(whole)
    w0, l0, s0, k0 = (start[k] for k in ("wake", "leave", "skim", "strike"))
    M = {k: measured(shots, k) for k in shots}
    t = clock(whole)
    n = len(t)

    # --- the desert: a real wind, the breath of a steam vent
    for side in (-1, 1):
        g = curve(t, (0, 1.0), (1.4, 0.7), (l0, 0.35), (s0, 0.6), (k0, 0.35), (end, 0.2), (end + 0.6, 0.9), (whole, 0.0))
        T.lay(g * peak(endless("wind", n, 0.5, 9.8, 1.5, 0.0 if side > 0 else 4.0)), 0, 0.30, 0.85 * side, 0, True)
        T.lay(g * peak(band(endless("vent", n, 4.0, 27.0, 1.5, 0.0 if side > 0 else 9.0), 160, 5000)), 0, 0.055, 0.8 * side, 0, True)

    # --- the turbines, made once for the whole film, then heard from each camera
    fire = w0 + 0.62
    speed = curve(t, (0, 0.58), (fire, 0.60), (fire + 0.6, 0.68), (fire + 1.6, 0.84), (l0, 0.95), (l0 + 0.7, 1.08), (s0, 1.10), (s0 + 1.0, 1.02), (k0, 1.06), (k0 + 0.9, 1.22), (end, 1.36), (end + 0.6, 1.12), (whole, 0.90))
    burn = curve(t, (0, 0), (fire, 0), (fire + 0.15, 0.5), (fire + 0.6, 0.30), (l0, 0.55), (l0 + 0.6, 1.0), (l0 + 2.0, 0.7), (s0, 0.65), (k0, 0.7), (k0 + 0.8, 1.0), (end, 1.0), (whole, 0.5))
    turns = curve(t, (0, 0), (fire, 0), (fire + 0.5, 0.35), (fire + 1.5, 0.8), (l0, 1.0), (whole, 1.0))
    engines = [turns * turbine(speed * d, burn, s) for s, d in ((0.0, 1.0), (3.7, 1.013))]
    scale = 0.115 / math.sqrt(np.mean(engines[0][int(s0 * RATE):int(k0 * RATE)] ** 2))
    for name, much in (("wake", 2.0), ("leave", 2.3), ("skim", 2.2), ("strike", 1.6)):
        X, P, v, go, C = M[name]
        i, j = int(start[name] * RATE), int((start[name] + X[-1]) * RATE)
        for e, off in zip(engines, (0.9, -0.9)):
            y = heard(e[i:j] * scale, X, P + (off, 0, 0))
            k = np.clip(np.arange(len(y)) / (0.012 * RATE), 0, 1) * np.clip((len(y) - np.arange(len(y))) / (0.02 * RATE), 0, 1)
            T.lay(y * k[:, None], start[name], 0.62 * much, wet=0.05, bed=True)

    # --- it wakes
    for x, g in ((0.30, 0.5), (0.44, 0.7), (0.62, 1.0)):                                     # the eye stutters: the pawl of a hoist
        T.lay(take("hoist", 0.055, 0.110, 0.8 + 0.2 * g, 300, 12000, 0.001, 0.03), w0 + x, 0.16 * g, 0.12, 0.35)
    T.lay(whump(), fire, 0.40, -0.45, 0.4)
    T.lay(whump(), fire + 0.19, 0.40, 0.5, 0.4)
    T.lay(take("grinder", 0.0, 1.35, 0.44, 130, 6000, 0.05, 0.9), fire + 0.05, 0.085, 0.0, 0.2)
    T.lay(lock(), w0 + 1.66, 0.42, -0.6, 0.4)
    T.lay(lock(), w0 + 1.78, 0.50, 0.6, 0.4)
    T.lay(take("coupler", 0.0, 0.7, 0.6, 80), w0 + 1.84, 0.16, 0.5, 0.3)
    T.lay(take("spring", 2.75, 4.75, 1.10, 50, 6000, 0.05, 0.3), w0 + 1.95, 0.24, 0.3, 0.3)
    T.lay(feathers(1.25, "left"), w0 + 1.95, 0.46, 0.65, 0.35)
    T.lay(feathers(1.15, "right"), w0 + 2.08, 0.38, -0.65, 0.35)
    T.lay(take("swing", 0.08, 0.50, 0.42, 30, 3000, 0.4, 0.05), l0 + 0.02, 0.18, 0.1, 0.3)       # a breath held, just before the first stroke

    # --- the wings, where they really beat
    for name, much in (("leave", 1.0), ("skim", 0.75), ("strike", 0.9)):
        X, P, v, go, C = M[name]
        z = clock(X[-1])
        push, back = (np.clip(s * np.interp(z, X, v) / 400, 0, 1.25) for s in (-1, 1))
        for s, high, what, g0 in ((push, 0.40, beat(), 0.55), (back, 0.30, take("umbrella", 0.88, 1.9, 0.75, 110, 10000, 0.08, 0.7), 0.45)):
            for p in signal.find_peaks(s, height=high, distance=int(0.45 * RATE))[0]:
                q = P[int(np.searchsorted(X, p / RATE))]
                g, side = min(1.2, (15 / max(np.linalg.norm(q), 5)) ** 0.8), float(np.clip(q[0] / 14, -0.6, 0.6))
                T.lay(what, start[name] + p / RATE - summit(what), g0 * much * g, side, 0.35)

    # --- it leaves: the ground gives way
    b = gust()
    T.lay(b, l0 + 0.68, 0.50, -0.45, 0.25)
    T.lay(warp(b, 0.93), l0 + 0.71, 0.50, 0.45, 0.25)
    T.lay(take("gravel", 1.0, 3.2, 1.0, 400, 14000, 0.05, 1.6), l0 + 1.94, 0.16, 0.2, 0.3)
    T.lay(legs(), l0 + 1.20, 0.36, -0.2, 0.3)

    # --- low over the dunes: we are beside it
    d = clock(M["skim"][0][-1])
    k = np.clip(d / 0.010, 0, 1) * np.clip((d[-1] - d) / 0.015, 0, 1)
    for side in (-1, 1):
        T.lay(k * peak(endless("fire", len(d), 2.0, 19.0, begin=0.0 if side > 0 else 7.0)), s0, 0.085, 0.85 * side, 0, True)      # the air torn along the hull
    T.lay(dragged(2.3), s0 + 1.05, 0.42, 0.72, 0.10)
    T.lay(take("cloth", 0.10, 0.60, 0.40, 40, 5000, 0.2, 0.4), s0 + 1.0, 0.16, 0.3, 0.2)

    # --- it falls on us
    X, P, v, go, C = M["strike"]
    dive = howl(end - k0 + 0.02) * curve(clock(end - k0 + 0.02), (0, 1.0), (0.95, 1.0), (1.12, 0.62), (end - k0, 0.75))      # it makes room for the guns
    T.lay(dive, k0, 0.55, 0.10, 0.3)
    T.lay(take("umbrella", 0.88, 2.4, 0.85, 90, 9000, 0.2, 0.6), k0 + 0.42, 0.26, 0.1, 0.25)      # all its feathers against the wind
    T.lay(legs(), k0 - 0.04, 0.34, 0.1, 0.3)
    fired = C[0]["shots"]
    for i, s in enumerate(fired):
        side = (-1) ** i
        T.lay(gun(i), k0 + s, 0.95, 0.28 * side, 0.45)
        T.lay(take("mine", 0.0, 0.5, 1.1, 60, 9000, 0.002, 0.35), k0 + s + 0.045, 0.30, -0.55 * side, 0.2)
    T.lay(take("shells", 0.6, 3.6, 0.9, 500, None, 0.01, 0.8), k0 + fired[0] + 0.32, 0.07, 0.4, 0.2)
    T.lay(talons(), k0 + 1.52, 0.42, 0.0, 0.3)
    inward = blow()[: int(1.0 * RATE)][::-1]                                                  # the blow, backwards, draws the ear in
    T.lay(inward[-int(0.8 * RATE):] * np.linspace(0, 1, int(0.8 * RATE)) ** 2.5, end - 0.8, 0.30, 0.0, 0.0)
    T.lay(blow(), end - 0.015, 1.15, 0.0, 0.4)

    # --- black: it has gone over our heads
    over = take("pass1", 2.02, 2.02 + tail, 1.0, 40, None, 0.02, 1.4)
    m = np.arange(len(over)) / len(over)
    T.lay(np.stack([over * np.sqrt(0.15 + 0.7 * m), over * np.sqrt(0.85 - 0.7 * m)], 1) * 1.2, end + 0.10, 1.0, wet=0.2)
    T.lay(take("gravel", 1.3, 3.2, 0.9, 500, 14000, 0.05, 1.5), end + 0.10, 0.14, -0.2, 0.2)

    x = T.mixed()
    x = x * curve(t[:len(x)], (0, 1.5), (0.6, 1.1), (2.0, 1.2), (l0 - 0.1, 1.4), (l0 + 0.3, 1.3), (s0 - 0.05, 1.5), (s0 + 0.05, 1.8), (k0 - 0.02, 1.9), (k0 + 0.05, 1.4), (k0 + 1.0, 0.95), (end, 0.95), (end + 0.8, 1.0), (whole, 1.3))[:, None]
    x = master(x)
    m = int(0.6 * RATE)
    x[-m:] *= (np.linspace(1, 0, m) ** 1.5)[:, None]
    return x, start, end


# ------------------------------------------------------------------ for the game ---
def steady(speed, fire, seconds=4.0):
    """The engines at one speed, to be played in a loop."""
    n = int((seconds + 0.6) * RATE)
    return peak(loop(sum(turbine(np.full(n, speed * d), np.full(n, float(fire)), s) for s, d in ((0.0, 1.0), (3.7, 1.013)))))


ALL = dict(turbine_idle=lambda: steady(0.75, 0.2), turbine_flight=lambda: steady(1.05, 0.8), turbine_start=spool, wing_open=unfold, wing_beat=beat, takeoff=gust, legs=legs, talons=talons, dive=howl, guns=salvo, gun=gun, sand_drag=dragged, blow=blow, flyby=flyby, flyby_far=lambda: flyby(2))


def singles(*names):
    return {k: ALL[k]() for k in names or ALL}
