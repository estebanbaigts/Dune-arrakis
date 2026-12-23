"""The sound of the take-off: every part that starts is heard when it is seen.

The sounds themselves are in thopter_voice.py; here they are placed on the score of the pictures (startup.py). A lamp ticks each time
it catches, a gear knocks while its wing swings out, the turbine climbs as its flame does, and each stroke of the wings has its blow:
slow and wide at first, one by one, then closer and closer, until they melt into a double beat - a flap at 127 Hz, a thud at 35 Hz.

    stems()   name -> stereo sound of the whole film, 48 kHz
    mix()     all of them, heard from where the camera is: distance, side, and the pitch that falls as the craft passes overhead
"""
from __future__ import annotations

import numpy as np
from scipy import signal
from scipy.ndimage import gaussian_filter1d, maximum_filter1d, uniform_filter1d

import flight as F
import startup as S
import thopter_voice as V
from thopter_voice import RATE, band, bed, db, fade, whistle

N = V.count(S.END)
T = np.arange(N) / RATE
AIR = 343.0                                                             # speed of sound, metres per second
SILENCE = (-140,) * 29
STROKES_PER_BLOW = 2                                                    # at full speed: one stroke flaps, the next one thuds


def louder(table, much):
    return tuple(v + much for v in table)


# ------------------------------------------------------------- the two ears ---
def pan(x, side):
    """-1 is the left loudspeaker, 1 the right one; a hair of delay on the far ear."""
    side = np.broadcast_to(np.asarray(side, float), (len(x),))
    a = (side + 1) * np.pi / 4
    k = np.arange(len(x))
    late = np.interp(k - 0.00028 * RATE * np.abs(side), k, x)
    return np.stack([np.where(side > 0, late, x) * np.cos(a), np.where(side < 0, late, x) * np.sin(a)], 1) * np.sqrt(2)


def wide(x, much=0.30, low=900):
    """The low notes stay in the middle; the air above spreads around the head."""
    q = V.count(0.0113)
    side = much * band(np.pad(x, (q, 0))[:len(x)], low, None, 1)
    return np.stack([x + side, x - side], 1)


class Tape:
    """An empty reel as long as the film."""

    def __init__(self):
        self.x = np.zeros((N, 2))

    def put(self, y, at, side=0.0, weight=0.0):
        """A sound at a moment; side: -1 left .. 1 right; weight: dB."""
        y = pan(y, side) if y.ndim == 1 else y
        a = V.count(at)
        y, a = (y[-a:], 0) if a < 0 else (y, a)
        m = min(len(y), N - a)
        if m > 0:
            self.x[a:a + m] += db(weight) * y[:m]
        return self


def beating(x):
    """The same sound, chopped by the wings: nothing before they are at full speed, then the flutter of thopter_voice.purr()."""
    k = np.clip((T - S.FULL + 0.5) / 0.6, 0, 1)
    return x + k * (V.purr(x, T, np.maximum(S.rate(T) / S.HOVER, 0.05)) - x)


# ------------------------------------------------------------ part by part ---
def batteries():
    """The hull asleep: a transformer, two or three grains of metal. Then the big contactor falls, and the circuits hold their note."""
    y = Tape().put(wide(bed(S.END, [(0, V.STANDBY), (S.RELAY, V.STANDBY), (S.RELAY + 0.08, V.AWAKE), (1.05, V.AWAKE), (1.45, SILENCE)], "sleep")), 0)
    y.put(fade(T, 0.0, S.RELAY, 0.05, 0.02) * (whistle(np.full(N, 1608.0), -54, "asleep", 3, 2, 6) + whistle(np.full(N, 161.0), -42, "transformer", 3, 2, 6)), 0)
    for i, (at, side, weight) in enumerate(((0.092, -0.5, 2), (0.101, 0.4, 0), (0.150, 0.6, -5), (0.215, -0.6, -7), (0.243, 0.2, -5), (0.300, 0.5, -7), (0.326, -0.3, -5))):
        y.put(V.snap(f"grain{i}"), at, side, weight)
    y.put(V.clunk("relay"), S.RELAY - 0.006)
    return y.put(fade(T, S.RELAY + 0.04, 1.10, 0.03, 0.15) * whistle(np.full(N, 361.0), -29, "held", 6, 3, 9, 0.2), 0).x


def eyes():
    """The bars of light behind the panes: a tick each time one catches; under them the first motor climbs."""
    y = Tape()
    for side, where in (("L", 0.45), ("R", -0.45)):
        for i, at in enumerate(S.strikes(side)):
            y.put(V.tick(f"bar{side}{i}", (1.0, -4.0, 3.0)[i % 3]), at, where)
    return y.put(V.spin_up(1.10, "first"), S.EYES["L"] - 0.05).x


def lamps():
    """The landing lights: a contactor each. The beacons: a dry little tick, twice, every 1.1 second."""
    y = Tape()
    for side, where in (("L", 0.40), ("R", -0.40)):
        y.put(V.clunk("beam" + side, -11.0), S.BEAM[side] - 0.006, where).put(V.tick("lamp" + side, 3.0), S.BEAM[side] + 0.03, where)
    at = S.NAV
    while at < S.CRANK:
        y.put(V.tick(f"nav{at:.1f}", -9.0), at).put(V.tick(f"nav{at:.1f}b", -12.0), at + 0.16)
        at += 1.1
    return y.x


def pumps():
    """The hydraulics: a second motor, larger, that climbs through the note where the hull answers, and the grain of the work it does."""
    a, b = S.PUMP, S.JET["L"] + 0.05
    y = Tape().put(wide(bed(S.END, [(1.05, SILENCE), (1.35, louder(V.MOTOR, 1)), (a, louder(V.MOTOR, 1)), (a + 0.45, louder(V.MOTOR, 1)), (3.75, V.MOTOR), (3.95, V.MOTORS), (b - 0.4, V.MOTORS), (b, SILENCE)], "work")), 0)
    y.put(V.spin_up(1.1, "second", 330, 560, 0.70, -4.5, 0.75), a - 0.03)
    for i, at in enumerate(np.arange(1.50, S.LOCK["fore"], 0.362)):      # the pump turns over
        y.put(V.cog(f"pump{i}", (-6.0, -4.0)[i % 2]), at, 0.12 * (-1) ** i)
    y.put(V.motors(b - 1.30, "hinges", a - 1.30, 3.85 - 1.30), 1.30, 0.0, -1.5)
    return y.put(fade(T, a + 0.62, b, 0.25, 0.10) * (whistle(np.full(N, 566.0), -31, "pump1", 4, 3, 9, 0.2) + whistle(np.full(N, 299.0), -31, "pump2", 8, 3, 9, 0.25)), 0).x


def locks():
    """The wings are let go: a bolt that slams on each side, pair after pair."""
    y = Tape()
    for i, (w, at) in enumerate(S.LOCK.items()):
        y.put(V.clunk("bolt" + w, -6.5 - i), at - 0.006, 0.45).put(V.clunk("bolt" + w + "r", -9.5 - i), at + 0.012, -0.45)
    return y.x


def unfolding():
    """The wings swing out: teeth of the big gears, the song of the motors, the weight that seats itself; then the leaves are tried."""
    y = Tape()
    start, end = S.OPEN["fore"][0], S.OPEN["hind"][1]
    light = fade(T, start, end - 0.42, 0.12, 0.20)
    for i, (f, level) in enumerate(((449.5, -31), (899, -38), (710, -36), (1800, -51), (2249, -51))):
        y.put(light * whistle(f * np.exp(-np.maximum(T - end + 0.60, 0) / 0.55), level, f"light{i}", 4, 2.6, 8, 0.18), 0, 0.15 * (-1) ** i)
    y.put(wide(V.servo(end - start + 0.55, "swing", 2.0), 0.4), start - 0.05)
    for i, w in enumerate(S.OPEN):
        a, b = S.OPEN[w]
        at, k = a + 0.16, 0
        while at < b - 0.22:
            y.put(V.cog(f"cog{w}{k}", (0.0, -4.0)[k % 2] - 1.5 * i), at - 0.014, 0.35 * (-1) ** k)
            at, k = at + 0.181, k + 1
        y.put(V.clank("seat" + w, -1.5, 0.55), b - 0.13, 0.30 * (-1) ** i)
        y.put(wide(V.ratchet("leaves" + w, 0.42, (0.0, -3.0, -2.0)[i])), S.RIPPLE[w] + 0.02)
    return y.x


def igniters():
    """Sparks in the pipes, each one a breath; the right-hand side goes on trying until its jet catches."""
    y = Tape()
    for i, at in enumerate(S.SPARK):
        y.put(V.igniter(f"spark{i}", -1.0), at - 0.004, 0.30 * (-1) ** i)
    at = S.SPARK[-1] + 0.084
    while at < S.JET["R"] - 0.03:
        y.put(V.igniter(f"try{at:.2f}", -4.0), at - 0.004, -0.35)
        at += 0.084
    return y.x


def jets():
    """The turbine: the bright line of its current dives, turns and climbs; its breath fills the top; each side seats itself with a clank."""
    l, r = S.JET["L"], S.JET["R"]
    sheets = [(l - 0.14, SILENCE), (l + 0.02, louder(V.FIRE, -1.5)), (r - 0.05, louder(V.FIRE, -1)), (r + 0.10, V.CLOSE), (S.CRANK + 0.1, V.CLOSE), (9.3, SILENCE), (S.DASH - 0.1, SILENCE), (S.DASH + 0.7, louder(V.ROAR, -2)), (S.END, louder(V.ROAR, -2))]
    y = Tape().put(wide(beating(bed(S.END, sheets, "breath")), 0.45), 0)
    line = [(4.55, 9900, -50), (5.0, 9300, -44), (5.5, 8700, -34), (5.92, 8440, -31), (l, 8780, -30), (l + 0.24, 9100, -25), (l + 0.6, 9600, -28), (l + 0.85, 9940, -33), (S.CUTS["away"] + 0.2, 11300, -37)]
    y.put(wide(V.chopper(T, line, "current"), 0.5), 0)
    y.put(wide(V.swarm(T, 4.3, S.CRANK + 1.6, "swarm", 3.0, many=26), 0.6), 0)
    y.put(V.clank("left", -5.0), l + 0.02, 0.25).put(V.clank("right", 1.5), r, -0.15)
    return y.put(V.sweep("catch", 0.26, -7.0), r + 0.02).x


def turbines():
    """The rotors: thin notes that climb together, low rank then high rank; a voice under them that is never quite still."""
    l, go = S.JET["L"], S.DASH
    y = Tape()
    y.put(wide(V.choir(T, [(l - 0.05, 0.92), (l + 0.25, 1.0), (l + 0.85, 1.28), (7.70, 1.62)], V.KINDLE, "kindle"), 0.5), 0)
    y.put(wide(V.choir(T, [(7.50, 1.0), (9.95, 1.15)], V.FIRST, "first"), 0.5), 0)
    bow = db(V.path([(S.FULL - 0.3, 0), (S.FULL + 0.5, -8), (S.END, -8)], T, log=False))            # once the wings are at full speed, they reign alone
    y.put(wide(bow * V.choir(T, [(10.05, 1.0), (12.0, 1.10), (go, 1.12), (go + 1.6, 1.34), (S.END, 1.42)], V.SECOND, "second"), 0.5), 0)
    y.put(V.murmur(T, [(6.55, 700, -31), (6.95, 720, -32), (7.4, 765, -32), (8.0, 790, -30), (8.8, 795, -32), (9.8, 805, -34)], "voice"), 0, 0.10)
    y.put(V.murmur(T, [(10.0, 1560, -36), (10.6, 1575, -33), (11.6, 1600, -35), (12.2, 1610, -42)], "voice high", 30), 0, -0.10)
    return y.put(V.murmur(T, [(9.5, 416, -34), (9.8, 469, -30), (10.1, 501, -30), (10.6, 519, -29), (11.3, 540, -33)], "voice low", 10), 0).x


def strokes():
    """Every stroke down of the leading pair of wings: its moment, and how many there are in a second at that moment."""
    middle = int(np.argmin(F._V)) / 360                                 # where in the turn of the crank the wing goes fastest
    turn = S.turns(T)
    at = T[np.minimum(np.searchsorted(turn, np.arange(int(turn[-1] - middle) + 1) + middle), N - 1)]
    at = at[at > S.CRANK]
    return at, S.rate(at)


def wings():
    """Slow, a stroke is a gust that bites, pushes and flutters. Faster, they pair up: one flaps, the next one thuds, never quite on time."""
    y = Tape()
    at, pace = strokes()
    r = V.rng("late")
    for n, (a, f) in enumerate(zip(at, pace)):
        first = n % STROKES_PER_BLOW == 0
        if f < 4.4 or (f < 14.6 and first):
            s = float(np.interp(f, (0.4, 3.0, 7.0, 15.0), (0.30, 0.22, 0.165, 0.12)))
            y.put(V.sweep(f"sweep{n}", s, float(np.interp(f, (0.4, 3.0, 9.0, 14.6), (-9.0, -2.0, -3.5, -8.0)))), a - 0.42 * s, 0.12 * (-1) ** (n // 2))
        if f > 9.0:
            grow = float(np.interp(f, (9.0, 12.0, 14.8), (-13.0, -5.0, 0.0)))
            k = a - 0.05 + r.normal(0, 0.0085)
            if first:
                y.put(V.flap(f"flap{n}", grow + float(r.normal(0, 2.2))), k, 0.08 * (-1) ** (n // 2))
            else:
                y.put(V.thud(f"thud{n}", grow + float(r.normal(0, 2.6))), k + 0.010)
    air = bed(S.END, [(S.CRANK - 0.5, SILENCE), (S.CRANK + 0.6, louder(V.SPEED, -3)), (9.7, V.SPEED), (S.FULL - 0.15, V.SPEED), (S.FULL + 0.10, V.BEAT), (S.END, V.BEAT)], "air of the wings")
    rate = np.maximum(S.rate(T) / S.HOVER, 0.05)
    climb = V.path([(9.90, 0.60), (10.30, 0.72), (S.FULL - 0.10, 0.97), (S.FULL + 0.30, 1.0), (S.END, 1.0)], T) * np.maximum(rate, 1.0) ** 0.55
    for i, (f, harmonics) in enumerate(V.PAIR):                          # the two engines that drive them climb together
        air = air + fade(T, 10.0 + 0.15 * i, S.END, 0.9, 0.01) * V.engine(f * climb, f"engine{i}", harmonics)
    y.put(wide(beating(air), 0.22), 0)
    y.put(wide(np.clip((T - S.FULL + 0.5) / 0.6, 0, 1) * V.puffs(S.turns(T) * 10.22 / S.HOVER, "cut air"), 0.5), 0)
    return y.x


def legs():
    """The feet leave the sand; then pair after pair the legs fold, a small motor each, and seat themselves."""
    y = Tape().put(V.clank("feet", -9.0), S.LIFT + 0.02)
    for i, (l, a) in enumerate(S.TUCK.items()):
        y.put(wide(V.servo(S.FOLDED, "fold" + l, -4.0), 0.4), a, 0.0)
        for k in range(5):
            y.put(V.cog(f"knee{l}{k}", -7.0), a + 0.22 + 0.27 * k, 0.4 * (-1) ** (k + i))
        y.put(V.clank("tuck" + l, -4.0, 0.6), a + S.FOLDED - 0.08, 0.35 * (-1) ** i)
    return y.x


def leaving():
    """The push when it leans on its jets, and the air it drags over our heads."""
    y = Tape().put(V.sweep("push", 0.50, -1.0), S.DASH - 0.10)
    e = np.exp(-0.5 * ((T - S.DASH - 2.72) / np.where(T < S.DASH + 2.72, 0.30, 0.42)) ** 2)
    return y.put(wide(V.tint(V.white("drag", N), louder(V.SPEED, 4)) * e, 0.5), 0).x


def sand():
    """What the wings blow away, grain against grain; and the wind of the desert, always, far off."""
    import render_ornithopter as RO
    dust = RO.in_the_air()                                               # one value for each picture of the film
    dust = np.interp(T, np.arange(len(dust)) / S.FPS, gaussian_filter1d(dust, 0.15 * S.FPS)) * np.clip(1 + 0.35 * V.drift("gust", N, 5.0), 0.2, None)
    grains = [-140] * 17 + [-56, -53, -50, -48, -46, -45, -45, -46, -48, -52, -58, -66]
    far = [-70, -66, -62, -58, -56, -54, -52, -51, -50, -50, -51, -52, -54, -56, -59, -62, -65, -68, -72, -76, -80] + [-90] * 8
    breath = np.clip(1 + 0.45 * V.drift("breath", N, 0.35), 0.3, None)
    return np.stack([V.tint(V.white("grains" + s, N), grains) * dust + V.tint(V.white("far" + s, N), far) * breath for s in "LR"], 1)


PARTS = dict(batteries=batteries, eyes=eyes, lamps=lamps, pumps=pumps, locks=locks, unfolding=unfolding, igniters=igniters, jets=jets, turbines=turbines, wings=wings,
             legs=legs, leaving=leaving, sand=sand)
LEVEL = dict.fromkeys(PARTS, 1.0)                                       # each part comes with its true weight
FIXED = ("sand",)                                                       # not part of the craft: it stays where it is


def stems(only=None):
    return {n: f() for n, f in PARTS.items() if only is None or n in only}


# ------------------------------------------------------- heard from the camera ---
def listening():
    """Distance of the craft to the camera of the last shot, and its side (-1 left .. 1 right), at each sample. In the close shots we are
    beside it: nothing moves."""
    import render_ornithopter as RO
    eye = np.array(RO.VIEWS["away"]["eye"])
    x, y, z = (S._read(i, T) for i in (2, 3, 4))
    q = np.stack([y, -x, z], 1) - eye                                    # axes of the craft as it stood: left, back, up
    r = np.linalg.norm(q, axis=1)
    look = -eye[:2] / np.hypot(*eye[:2])
    right = np.array([-look[1], look[0]])
    side = (q[:, :2] @ -right) / np.maximum(r, 1.0)
    front = (q[:, :2] @ look) / np.maximum(r, 1.0)
    return r, side, front


def overhead(x):
    """The craft on its way: the sound takes its time to come, so its pitch rises as it nears and falls as it goes."""
    r, side, front = listening()
    late = (r - r[0]) / AIR
    near = np.where(r < r[0], np.clip((r[0] / r) ** 0.45, 0, 1.75), (r[0] / r) ** 1.3)
    y = np.stack([np.interp(np.arange(N) - late * RATE, np.arange(N), x[:, c]) for c in (0, 1)], 1) * near[:, None]
    behind = S.step(-front, -0.15, 0.75) * S.step(T, S.DASH + 1.0, S.DASH + 2.0)       # once behind us, and far: dull, not all at once
    behind = uniform_filter1d(uniform_filter1d(behind, V.count(0.30), mode="nearest"), V.count(0.30), mode="nearest")
    y = y + (band(y, None, 1800, 1) - y) * (0.72 * behind)[:, None]
    lean = np.clip(1.1 * side * S.step(T, S.DASH + 0.8, S.DASH + 2.2), -1, 1)
    w = (0.75 * S.step(T, S.DASH + 0.8, S.DASH + 2.0))[:, None]
    a = (lean + 1) * np.pi / 4
    return y * (1 - w) + (y.mean(1)[:, None] * np.stack([np.cos(a), np.sin(a)], 1) * np.sqrt(2)) * w


def space(x, much=0.05):
    """The place: two dunes that send a little of it back."""
    n = V.count(1.6)
    t = np.arange(n) / RATE
    out = np.zeros_like(x)
    for c in (0, 1):
        tail = band(V.white(f"space{c}", n), 120, 2600) * np.exp(-t / 0.30) * np.clip(t / 0.05, 0, 1)
        tail /= np.sqrt((tail ** 2).sum())
        out[:, c] = signal.fftconvolve(x[:, c], tail)[:N]
    return x + much * band(out, 90, 5000)


def mix(parts=None, balance=None):
    """All of it: placed, in the desert, held together, as loud as the model."""
    parts = parts or stems()
    level = {n: LEVEL[n] * db((balance or {}).get(n, 0.0)) for n in parts}
    y = overhead(sum(level[n] * x for n, x in parts.items() if n not in FIXED))
    y = space(y) + sum(level[n] * x for n, x in parts.items() if n in FIXED)
    y = band(y, 16, None)
    loud = np.sqrt(uniform_filter1d((y ** 2).mean(1), V.count(0.30), mode="nearest"))[::48] + 1e-6  # a gentle hand on the fader:
    down = gaussian_filter1d(np.maximum(20 * np.log10(loud / 0.24), 0) * 0.6, 80)                   # it moves a thousand times a second
    y = y * db(-np.interp(np.arange(N), np.arange(len(down)) * 48, down))[:, None]
    ends = np.clip(T / 0.06, 0, 1) * np.clip((S.END - T) / 0.70, 0, 1) ** 1.5
    return limit(y * ends[:, None])


def limit(y, top=0.89):
    """Peaks are rounded first, as a tape would; then never above `top`: the gain comes down a little before the peak."""
    knee = 0.70
    a = np.abs(y)
    y = np.where(a > knee, np.sign(y) * (knee + 0.45 * np.tanh((a - knee) / 0.45)), y)
    k = V.count(0.004)
    need = np.minimum(1.0, top / np.maximum(maximum_filter1d(np.abs(y).max(1), 2 * k + 1), 1e-9))
    return y * uniform_filter1d(need, k, mode="nearest")[:, None]
