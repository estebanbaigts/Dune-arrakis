"""What the sandworm, the sand, the spice and its pockets, the guns, the arms one carries and the harvester are heard by, made out of real recordings: steps in sand, an avalanche, thunder, a
cannon, the deepest voices there are, iron on iron. Sand slowed down three times is a mass of sand three times larger:
that is most of what this does. Needs numpy and ffmpeg. The recordings are fetched once, into a folder of their own:

    python3 production/web/make_sand_sound.py --from /tmp/recordings [name ...]

Recordings: National Park Service, Sound Gallery (public domain); steps by Peludo, iron by BMacZero, scrapes by
AntumDeluge, opengameart.org (CC0).
"""
import argparse
import subprocess
import urllib.request
from pathlib import Path

import numpy as np

SR = 48000
OUT = Path(__file__).resolve().parents[2] / "src/audio/sand"
NPS = "https://www.nps.gov/nps-audiovideo/legacy/mp3/nri/avElement/nri-"
OGA = "https://opengameart.org/sites/default/files/"
FILES = {
    "steps": OGA + "sand_footsteps_0.mp3",
    "clink": OGA + "clink1_0.wav",
    "clank": OGA + "clink3.wav",
    "scrape": OGA + "scrape-5.ogg",
    "avalanche": NPS + "AvalancheDENA.mp3",
    "thunder": NPS + "Thunder.mp3",
    "cannon": NPS + "cannon.mp3",
    "alligator": NPS + "AlligatorEVER1.mp3",
    "whale": NPS + "HumpbackGLBA.mp3",
    "bison": NPS + "BisonYELL.mp3",
}
# A loop repeats exactly after its length. The file holds a little more: played from 0.2 s on, over that length, its two
# ends, which an MP3 always spoils, are never heard.
TURN = 0.4
rng = np.random.default_rng(11)
sources = {}


def db(level):
    return 10 ** (np.asarray(level, float) / 20)


def rms(x):
    return float(np.sqrt(np.mean(np.square(x)) + 1e-20))


def fetch(folder):
    folder.mkdir(parents=True, exist_ok=True)
    for name, url in FILES.items():
        file = folder / (name + ".mp3")
        if not file.exists():
            asked = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            file.write_bytes(urllib.request.urlopen(asked, timeout=60).read())
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(file), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        x = np.frombuffer(raw, "<f4").astype(float)
        x = x / np.abs(x).max()
        if name in ("cannon", "clink", "clank"):  # it starts with the blow
            x = x[max(int(np.argmax(np.abs(x) > 0.25)) - 24, 0):]
        sources[name] = x


# ---- tools. A sound is an array of samples; for two ears, of pairs

def band(x, low=0.0, high=0.0, steep=4):
    """What is between two notes, Hz. Turns round: the end of a loop runs into its start."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = np.ones(len(f))
    if low:
        g *= 1 / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** (2 * steep))
    if high:
        g *= 1 / np.sqrt(1 + (f / high) ** (2 * steep))
    F = np.fft.rfft(x, axis=0)
    return np.fft.irfft(F * (g if x.ndim == 1 else g[:, None]), len(x), axis=0)


def slow(x, rate):
    """Played that many times faster: below 1, lower and longer."""
    if rate > 1:
        x = band(x, 0, 0.45 * SR / rate)
    return np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)


def path(points, n):
    """A level that goes from each point (second, dB) to the next."""
    t, level = zip(*points)
    return db(np.interp(np.arange(n) / SR, t, level))


def both(x):
    return x if x.ndim == 2 else np.stack([x, x], 1)


def pan(x, side):
    a = (side + 1) * np.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1) * 2 ** 0.5


def put(out, x, at, gain=1.0, turns=False):
    """Adds a sound to another, from that second on."""
    i = int(at * SR)
    x = (both(x) if out.ndim == 2 else x) * gain
    if turns:
        for a in range(0, len(x), len(out)):
            part = x[a:a + len(out)]
            k = (i + a + np.arange(len(part))) % len(out)
            out[k] += part
    else:
        n = min(len(x), len(out) - i)
        if n > 0:
            out[i:i + n] += x[:n]


def rain(seconds, name, rates, each, length, turns=True, wide=0.9, loud=0.0, when=None):
    """Grains cut out of a recording where it is loud, `each` per second, slowed down by `rates`, so many seconds long."""
    src = sources[name]
    hop = 240
    e = np.sqrt(np.convolve(src ** 2, np.ones(hop) / hop, "same")[::hop]) ** 1.5
    e /= e.sum()
    out = np.zeros((int(seconds * SR), 2))
    for _ in range(int(each * seconds)):
        rate = np.exp(rng.uniform(*np.log(rates)))
        n = int(rng.uniform(*length) * SR * rate)
        a = int(np.clip(rng.choice(len(e), p=e) * hop - n * rng.uniform(0.1, 0.6), 0, max(len(src) - n - 1, 0)))
        g = slow(src[a:a + n], rate)
        if len(g) < 64:
            continue
        up = max(int(rng.uniform(0.04, 0.3) * len(g)), 16)
        w = np.minimum(np.arange(len(g)) / up, 1) * np.linspace(1, 0, len(g)) ** 1.3
        at = rng.uniform(0, seconds) if when is None else when(rng.random())
        put(out, pan(g * w / (rms(g) + 1e-6), rng.uniform(-wide, wide)), at, db(rng.uniform(-loud, 0)), turns)
    return out / (rms(out) + 1e-9)


def drift(seconds, hz, much):
    """dB that wander around nothing, about that many times per second; the end meets the start."""
    n = int(seconds * SR)
    F = np.zeros(n // 2 + 1, complex)
    k = np.arange(1, max(int(hz * seconds), 1) + 1)
    F[k] = rng.normal(size=len(k)) + 1j * rng.normal(size=len(k))
    x = np.fft.irfft(F, n)
    return db(much * x / (np.abs(x).max() + 1e-12))


def push(x, drive):
    """Louder and rougher, as anything too strong for one's ears."""
    return np.tanh(x * drive) / np.tanh(drive)


def hold(x, top=-0.6, look=0.004, back=0.09):
    """Nothing goes over that level, dB: the gain comes down just before, and up again slowly."""
    peak = np.abs(x).max(1) if x.ndim == 2 else np.abs(x)
    h = 48
    m = np.array([peak[i:i + h].max() for i in range(0, len(peak), h)])
    want = np.minimum(1, db(top) / np.maximum(m, 1e-9))
    ahead = int(look * SR / h) + 1
    want = np.array([want[max(0, i - 1):i + ahead + 1].min() for i in range(len(want))])
    g, k = 1.0, np.exp(-h / (back * SR))
    for i, w in enumerate(want):
        g = min(w, 1 - (1 - g) * k)
        want[i] = g
    g = np.interp(np.arange(len(peak)), np.arange(len(want)) * h + h / 2, want)
    y = x * (g[:, None] if x.ndim == 2 else g)
    return np.clip(y, -db(top), db(top))


def answer(x, seconds, low, high, near=0.03):
    """What a ring of dunes sends back, from everywhere, dull and long."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    ir = np.stack([band(rng.normal(size=n), low, high, 2) for _ in range(2)], 1) * (np.minimum(t / near, 1) * 10 ** (-3 * t / seconds))[:, None]
    ir /= np.sqrt((ir ** 2).sum(0))
    m = len(x) + n
    y = np.fft.irfft(np.fft.rfft(both(x), m, axis=0) * np.fft.rfft(ir, m, axis=0), m, axis=0)
    return y[:len(x)]


def fall(seconds, notes, points):
    """One low note that falls: (second, Hz), and how loud: (second, dB)."""
    n = int(seconds * SR)
    t, hz = zip(*notes)
    f = np.exp(np.interp(np.arange(n) / SR, t, np.log(hz)))
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * path(points, n)


def end(x, seconds=0.4):
    n = int(seconds * SR)
    w = np.ones(len(x))
    w[-n:] = np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x * (w[:, None] if x.ndim == 2 else w)


# ---- what is heard

def steps():
    """Twelve steps, one every 0.6 s: the heel sinks in, the toes push off. As recorded, with the weight of someone under it."""
    src = sources["steps"]
    heels = [0.92, 1.50, 2.08, 2.70, 3.31, 3.90, 4.52, 5.14, 5.76, 6.30, 6.89, 7.46]
    out = np.zeros(int(0.6 * SR) * len(heels))
    for i, at in enumerate(heels):
        a = int((at - 0.085) * SR)
        x = band(src[a:a + int(0.56 * SR)], 90, 15000, 2)
        n = len(x)
        w = np.minimum(np.arange(n) / (0.012 * SR), 1) * np.minimum((n - np.arange(n)) / (0.12 * SR), 1)
        x = x * w / rms(x[int(0.05 * SR):int(0.2 * SR)]) * db(-20)
        x = push(x * 2.2, 1.0) / 2.2  # a click here and there stood far above the rest
        thud = fall(0.2, [(0, 96), (0.2, 58)], [(0, -60), (0.02, -26), (0.07, -29), (0.2, -70)])
        put(out, x, 0.6 * i)
        put(out, thud, 0.6 * i + 0.055)
    return out / np.abs(out).max() * db(-1)


def slide():
    """Sand that runs down after the foot, on the steep side of a dune."""
    n = 1.7
    x = rain(n, "steps", (0.75, 1.5), 420, (0.02, 0.09), False, 0, 9, lambda u: 0.05 + 1.5 * u ** 2.1)[:, 0]
    x = band(x, 900, 13000, 2) * path([(0, -50), (0.06, -4), (0.3, 0), (0.9, -10), (1.65, -45)], int(n * SR))
    return end(x / np.abs(x).max() * db(-1), 0.2)


def mass():
    """A hill of sand that comes at one: it rolls, it breaks, and its rings strike the ground one after the other. A loop."""
    s = 12
    x = band(rain(s, "thunder", (0.5, 0.95), 7, (0.9, 2.2), loud=9), 26, 170)
    x += band(rain(s, "avalanche", (0.35, 0.9), 7, (0.7, 1.8), loud=9), 45, 2600) * 1.1
    # sand slowed down four times: it breaks like rock, and one hears each piece
    x += band(rain(s, "steps", (0.09, 0.26), 13, (0.2, 0.7), loud=16), 80, 2600) * 1.25
    x += band(rain(s, "steps", (0.28, 0.65), 60, (0.06, 0.25), loud=15), 420, 7500) * 0.8
    x *= drift(s, 2.6, 6)[:, None]
    # the rest of it hisses past
    x += band(rain(s, "steps", (0.7, 1.3), 240, (0.02, 0.09), loud=10), 2200, 15000) * drift(s, 1.6, 5)[:, None] * 0.5
    x *= drift(s, 0.5, 2.5)[:, None]
    # ring after ring
    for k in range(17):
        ring = slow(sources["cannon"][: int(0.16 * SR)], rng.uniform(0.17, 0.23))
        ring = band(np.concatenate([ring * path([(0, 0), (0.2, -4), (0.7, -45)], len(ring)), np.zeros(4000)]), 24, 210, 2)
        put(x, pan(ring / np.abs(ring).max(), rng.uniform(-0.3, 0.3)), k * s / 17 + rng.uniform(-0.04, 0.04) + 0.05, db(rng.uniform(7, 10.5)), True)
    x = push(x / rms(x) * 0.33, 1.2)
    return x / np.abs(x).max() * db(-1)


def song():
    """Dunes that slide do sing: one note near 95 Hz, almost pure, that wanders (measured at Great Sand Dunes); and, this
    deep, the same an octave lower. A loop."""
    s = 9
    n = s * SR
    f = 95.0 * (drift(s, 1.2, 0.18) * drift(s, 7, 0.05))
    turn = np.cumsum(f) / SR
    turn *= round(turn[-1] / 2) * 2 / turn[-1]
    x = np.zeros(n)
    for k, level in ((0.5, -5), (1, 0), (1.5, -17), (2, -12), (3, -19), (4, -25), (5, -30)):
        x += np.sin(2 * np.pi * k * turn + rng.uniform(0, 6)) * db(level) * drift(s, 3, 2.5)
    x *= drift(s, 4.5, 3.5)
    x = push(x / np.abs(x).max(), 1.4)
    return x / np.abs(x).max() * db(-1)


def pour():
    """Sand that pours off it and runs down around it. A loop."""
    s = 9
    x = band(rain(s, "steps", (0.45, 1.0), 240, (0.05, 0.22), loud=8), 350, 9000)
    x += band(rain(s, "steps", (0.9, 1.4), 330, (0.02, 0.08), loud=8), 2500, 14000) * 0.42
    x += band(rain(s, "avalanche", (0.6, 1.1), 9, (0.6, 1.4), loud=4), 80, 900) * 0.8
    x *= (drift(s, 0.8, 2.5) * drift(s, 6, 1.5))[:, None]
    x = push(x / rms(x) * 0.3, 1.0)
    return x / np.abs(x).max() * db(-1)


def blow(seconds, rates, points, low=22, high=9000):
    """The cannon, slowed down until it is a hill that jumps."""
    out = np.zeros((int(seconds * SR), 2))
    for i, r in enumerate(rates):
        c = slow(sources["cannon"], r)
        c = c / np.abs(c).max()
        put(out, pan(c, (-0.25, 0.25, 0, 0.1)[i % 4]), 0.0 if i == 0 else 0.004 * i, db(-3 * i))
    out = band(np.concatenate([out, np.zeros_like(out)]), low, high, 2)[:len(out)]
    return out / np.abs(out).max() * path(points, len(out))[:, None]


def burst():
    """Not a sound; and the desert bursts open."""
    s = 13
    n = s * SR
    x = np.zeros((n, 2))
    # ---- the blow, felt before it is heard
    drop = fall(4, [(0, 92), (0.10, 58), (0.5, 37), (1.4, 28), (4, 22)], [(0, -50), (0.004, 0), (0.5, -1), (1.4, -9), (3.9, -60)])
    put(x, push(drop, 2.6), 0, 1.0)
    # what is left of it where there is no bass, on a phone, on a laptop: so rough that one hears it all the same
    put(x, band(push(drop, 14), 190, 2400, 2) * path([(0, 0), (0.12, -1), (0.4, -10), (1.2, -30), (4, -60)], len(drop)), 0, 1.5)
    put(x, blow(5, (0.36, 0.22, 0.6), [(0, 0), (0.35, 0), (1.3, -12), (4.9, -50)]), 0, 1.5)
    crack = slow(sources["cannon"], 1.0)
    crack = band(np.concatenate([crack, np.zeros(SR)]), 500, 12000, 2)
    put(x, crack / np.abs(crack).max() * path([(0, 0), (0.10, -4), (0.6, -45)], len(crack)), 0, 2.2)
    torn = band(rain(0.7, "steps", (0.35, 1.3), 700, (0.02, 0.12), False, 1, 6, lambda u: 0.32 * u ** 2.6), 900, 16000)
    put(x, torn / np.abs(torn).max() * path([(0, 0), (0.12, -4), (0.6, -30)], len(torn))[:, None], 0, 1.7)
    # ---- once more, as its body comes through
    second = fall(3, [(0, 66), (0.3, 40), (3, 25)], [(0, -50), (0.01, -1), (0.7, -7), (2.9, -60)])
    put(x, push(second, 2.2), 0.55, 0.62)
    put(x, blow(5, (0.27, 0.17), [(0, 0), (0.5, -1), (4.9, -50)], 22, 3000), 0.55, 0.95)
    # ---- all that it throws up
    debris = band(rain(s, "steps", (0.10, 0.36), 60, (0.12, 0.6), False, loud=13, when=lambda u: 7.5 * u ** 2.0), 70, 5200)
    debris += 1.2 * band(rain(s, "avalanche", (0.4, 1.0), 13, (0.6, 1.6), False, loud=7, when=lambda u: 8 * u ** 1.9), 40, 3600)
    debris += 0.8 * band(rain(s, "thunder", (0.6, 1.0), 9, (0.8, 2.0), False, loud=6, when=lambda u: 8 * u ** 1.6), 26, 220)
    put(x, debris * path([(0, -10), (0.35, -8), (0.75, -1), (1.8, -2), (3.2, -7), (5.5, -16), (9, -30), (12.8, -60)], n)[:, None], 0, 0.40)
    # ---- blocks that come down again
    for _ in range(40):
        at = 1.3 + 6.0 * rng.random() ** 1.2
        r = np.exp(rng.uniform(np.log(0.15), np.log(0.5)))
        c = slow(sources["cannon"][: int(0.5 * SR * r)], r)
        c = band(np.concatenate([c, np.zeros(2000)]), 30, 1000 * r / 0.3, 2)
        c *= path([(0, 0), (0.12, -6), (0.5, -45)], len(c))
        put(x, pan(c / np.abs(c).max(), rng.uniform(-0.95, 0.95)), at, db(rng.uniform(-19, -5) - 1.7 * (at - 1.3)))
    # ---- and the sand rains on the sand
    drops = band(rain(s, "steps", (0.6, 1.5), 480, (0.02, 0.09), False, 1.0, 11, lambda u: 0.2 + 11.5 * u ** 1.25), 1100, 15000)
    put(x, drops * path([(0, -12), (0.8, -8), (2.6, -3), (4.5, -3), (8, -12), (12.6, -50)], n)[:, None], 0, 0.15)
    # ---- the dunes send it back
    first = x[: int(1.0 * SR)] * np.linspace(1, 0, int(1.0 * SR))[:, None]
    far = band(np.concatenate([first, np.zeros_like(first)]), 40, 800, 2)
    for at, side, level in ((1.15, -0.8, -10), (1.75, 0.85, -12), (2.6, -0.4, -15), (3.6, 0.5, -19)):
        put(x, pan(far.mean(1), side), at, db(level))
    x += answer(x, 5.5, 45, 1500) * db(-9)
    x = push(x / np.abs(x[: SR // 2]).max() * 1.5, 1.2)
    # two blows that stand out, with a breath between them: what never stops being loud is not loud
    x *= path([(0, 5), (0.15, 5), (0.32, -5), (0.53, -7), (0.55, 3), (0.74, 2), (1.15, -4), (2.2, -3), (s, -3)], n)[:, None]
    return end(hold(x / np.abs(x[SR:]).max() * db(-2), back=0.05), 1.5)


def voice(seconds, layers, low, high, rough):
    """Animals, slowed down until they weigh a million tons: (recording, from, to, how fast, when, dB)."""
    x = np.zeros(int(seconds * SR))
    for name, a, b, rate, at, level in layers:
        g = slow(sources[name][int(a * SR):int(b * SR)], rate)
        k = int(0.12 * len(g))
        w = np.ones(len(g))
        w[:k] = np.linspace(0, 1, k)
        w[-k:] = np.linspace(1, 0, k)
        put(x, g * w / (rms(g) + 1e-9), at, db(level - 12))
    x = band(np.concatenate([x, np.zeros(SR // 2)]), low, high, 3)[: len(x)]
    # its throat closes and opens on it: it growls
    t = np.arange(len(x)) / SR
    throb = 1 - rough * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(23 + 7 * np.sin(0.9 * t) + 4 * np.sin(5.3 * t)) / SR)) ** 2
    return push(x / rms(x) * 0.4 * throb, 1.6)


def roar():
    """It roars, its mouth wide open."""
    s = 5
    x = voice(s, [
        ("bison", 0.93, 2.14, 0.34, 0.0, 0), ("bison", 3.36, 4.06, 0.25, 0.22, -3), ("bison", 5.32, 5.92, 0.20, 0.1, -5),
        ("alligator", 15.8, 17.9, 0.56, 0.0, -3), ("alligator", 3.55, 4.85, 0.44, 0.35, -6),
    ], 30, 4200, 0.28)
    breath = band(rain(s, "steps", (0.25, 0.6), 110, (0.08, 0.3), False, 0.6, 7, lambda u: 3.6 * u), 260, 4200)
    x = both(x * path([(0, -30), (0.14, -2), (0.7, 0), (2.5, -2), (3.8, -18), (4.9, -60)], len(x)))
    x += breath * path([(0, -14), (0.3, 0), (2.2, -3), (3.9, -40), (5, -60)], len(x))[:, None] * 0.09
    x += push(fall(s, [(0, 34), (0.6, 47), (2.4, 38), (5, 26)], [(0, -40), (0.3, -4), (2.4, -7), (4, -60), (5, -60)]), 1.5)[:, None] * 0.33
    x += answer(x, 4.5, 60, 1400) * db(-8)
    return end(hold(x / np.abs(x).max() * db(2)), 0.8)


def call():
    """It calls, from far above the plain."""
    s = 9
    x = voice(s, [
        ("bison", 0.93, 2.14, 0.185, 0.1, 0), ("alligator", 8.7, 10.9, 0.36, 0.3, -2),
        ("whale", 2.68, 3.06, 0.100, 0.8, -4), ("whale", 3.92, 4.36, 0.085, 1.6, -6),
    ], 28, 1500, 0.2)
    x = both(x * path([(0, -40), (0.9, -3), (2.4, 0), (4.6, -4), (7.2, -40), (9, -70)], len(x)))
    x += answer(x, 6, 50, 1000) * db(-6)
    return end(hold(x / np.abs(x).max() * db(1)), 1.5)


def shut():
    """Its mouth comes down on one: a wind that grows, teeth on teeth, and then one is inside. It shuts after 1.5 s."""
    s, at = 6, 1.5
    n = s * SR
    x = np.zeros((n, 2))
    wind = band(rain(s, "steps", (0.2, 0.5), 240, (0.08, 0.3), False, 0.9, 6, lambda u: 1.55 * u ** 0.6), 120, 5000)
    wind += 0.8 * band(rain(s, "thunder", (0.8, 1.3), 24, (0.3, 0.9), False, loud=4, when=lambda u: 1.4 * u ** 0.7), 40, 400)
    put(x, wind * path([(0, -36), (0.7, -19), (1.2, -9), (1.46, -2), (1.5, -60), (6, -80)], n)[:, None], 0, 0.26)
    drop = fall(3.5, [(0, 96), (0.1, 52), (0.6, 33), (3.5, 24)], [(0, -50), (0.005, 0), (0.6, -5), (2, -18), (3.4, -60)])
    put(x, push(drop, 2.4), at, 0.95)
    put(x, blow(4, (0.42, 0.27, 0.8), [(0, 0), (0.25, -2), (1.2, -16), (3.9, -60)]), at, 1.5)
    # each tooth finds its place, a little late: rock on rock
    for i in range(34):
        r = np.exp(rng.uniform(np.log(0.35), np.log(1.3)))
        c = slow(sources["cannon"][: int(0.25 * SR)], r)
        c = band(np.concatenate([c, np.zeros(3000)]), 380 * r, 5200 * r, 3) * path([(0, 0), (0.02, -9), (0.16, -50)], len(c) + 3000)
        put(x, pan(c / np.abs(c).max(), rng.uniform(-1, 1)), at + 0.005 + 0.42 * rng.random() ** 1.7, db(rng.uniform(-9, 2)))
    # inside: dull, close, a heart as large as a house
    for k in range(3):
        put(x, push(fall(0.9, [(0, 52), (0.9, 30)], [(0, -50), (0.03, -4), (0.3, -14), (0.9, -70)]), 1.6), at + 1.5 + 1.1 * k, db(-9 - 5 * k))
    dull = band(x[int(at * SR):], 0, 420, 2)
    x[int(at * SR):] = x[int(at * SR):] * path([(0, 0), (0.5, 0), (1.1, -30), (5, -60)], n - int(at * SR))[:, None] + dull * path([(0, -30), (0.5, -3), (3, -5), (4.5, -30)], n - int(at * SR))[:, None]
    x += answer(x, 2.2, 40, 500, 0.01) * db(-9)
    return end(hold(x / np.abs(x).max() * db(4)), 0.8)


def ring():
    """The edge of a great ring goes by, an arm away: its hide rushes past, louder and louder, and stops short; its weight, what falls off behind it. After 0.6 s."""
    s, at = 2.6, 0.6
    n = int(s * SR)
    x = np.zeros((n, 2))
    # what tells one when: it must be heard out of the smallest loudspeaker, above all the sand around
    rush = rain(s, "scrape", (0.16, 0.34), 150, (0.07, 0.2), False, 0.4, 5, lambda u: at * u ** 0.45) + 0.7 * rain(s, "avalanche", (0.7, 1.6), 120, (0.05, 0.16), False, 0.5, 6, lambda u: at * u ** 0.5)
    put(x, band(rush, 220, 3000) * path([(0, -30), (0.3, -14), (0.5, -4), (0.6, 0), (0.64, -7), (0.72, -30), (s, -80)], n)[:, None], 0, 0.40)
    knock = blow(0.9, (0.95, 0.62), [(0, 0), (0.05, -4), (0.16, -15), (0.5, -34), (0.85, -60)], 160, 2600)
    put(x, knock, at - 0.02, 1.5)
    drop = fall(1.4, [(0, 92), (0.12, 52), (1.4, 28)], [(0, -50), (0.006, 0), (0.25, -7), (1.35, -60)])
    put(x, push(drop, 2.2), at, 0.5)
    falls = band(rain(s, "steps", (0.4, 1.1), 260, (0.04, 0.2), False, 0.7, 9, lambda u: at + 1.7 * u ** 1.7), 300, 9000)
    put(x, falls * path([(0, -60), (at, -60), (at + 0.05, -8), (at + 0.5, -5), (at + 1.2, -18), (s, -60)], n)[:, None], 0, 0.14)
    return end(hold(x / np.abs(x).max() * db(3)), 0.4)


def iron(out, *blows):
    """Iron on iron: (recording, how fast, when, dB)."""
    for i, (name, rate, at, level) in enumerate(blows):
        c = slow(sources[name], rate)
        put(out, pan(c / np.abs(c).max(), (-0.2, 0.25, 0.1, -0.1)[i % 4]), at, db(level))


def hook():
    """An iron hook as long as an arm goes over the edge, and bites: its point in the hide, then the rope that tightens."""
    s = 1.6
    x = np.zeros((int(s * SR), 2))
    iron(x, ("clank", 0.62, 0, -2), ("clink", 0.5, 0.004, -4), ("clank", 0.88, 0.012, -9), ("clink", 0.76, 0.15, -15))
    bite = band(rain(0.6, "avalanche", (0.7, 1.6), 260, (0.02, 0.1), False, 0.3, 6, lambda u: 0.015 + 0.35 * u ** 2), 220, 6500)
    put(x, bite * path([(0, -20), (0.03, 0), (0.2, -10), (0.58, -50)], len(bite))[:, None], 0, 0.28)
    put(x, push(fall(0.5, [(0, 130), (0.08, 70), (0.5, 44)], [(0, -50), (0.004, -2), (0.12, -10), (0.5, -60)]), 1.8), 0, 0.7)
    rope = band(slow(sources["scrape"], 0.38)[: int(0.95 * SR)], 150, 1700)
    put(x, rope / np.abs(rope).max() * path([(0, -40), (0.07, -9), (0.3, -14), (0.94, -50)], len(rope)), 0.1, 0.5)
    x += answer(x, 0.9, 200, 2500, 0.01) * db(-16)
    return end(hold(x / np.abs(x).max() * db(1)), 0.3)


def slip():
    """The hook finds nothing to hold: it scrapes along the hide, comes off, and rings."""
    s = 1.4
    x = np.zeros((int(s * SR), 2))
    scrape = band(slow(sources["scrape"], 0.7)[: int(0.9 * SR)], 260, 9000)
    put(x, pan(scrape / np.abs(scrape).max(), -0.15) * path([(0, -8), (0.03, 0), (0.3, -3), (0.48, -22), (0.9, -60)], len(scrape))[:, None], 0, 0.9)
    iron(x, ("clank", 0.7, 0, -9), ("clink", 0.95, 0.36, -8), ("clank", 1.1, 0.38, -13))
    put(x, push(fall(0.4, [(0, 105), (0.4, 50)], [(0, -50), (0.005, -8), (0.1, -14), (0.4, -60)]), 1.5), 0, 0.8)
    x += answer(x, 0.9, 250, 3000, 0.01) * db(-15)
    return end(hold(x / np.abs(x).max() * db(0)), 0.3)


def shudder():
    """It shakes itself: a growl that rises for a second, then its rings strike one another. The first blow after 1 s."""
    s, at, beats, lasts = 3.6, 1.0, 1.4, 1.5
    n = int(s * SR)
    growl = voice(s, [("bison", 3.36, 4.06, 0.20, 0.0, 0), ("alligator", 3.55, 4.85, 0.38, 0.1, -2), ("bison", 0.93, 2.14, 0.30, 0.2, -3)], 30, 2200, 0.34)
    x = both(growl * path([(0, -34), (0.5, -13), (1.0, -3), (1.9, -5), (2.7, -22), (3.5, -60)], n)) * 0.8
    rattle = band(rain(s, "steps", (0.12, 0.45), 230, (0.06, 0.28), False, loud=9, when=lambda u: at + (lasts + 0.3) * u), 120, 4200)
    rattle += 0.8 * band(rain(s, "avalanche", (0.5, 1.0), 24, (0.3, 0.8), False, loud=6, when=lambda u: at + lasts * u), 60, 1600)
    t = np.arange(n) / SR
    throb = 0.35 + 0.65 * np.abs(np.sin(2 * np.pi * beats * np.maximum(t - at, 0))) ** 0.7
    put(x, rattle * (throb * path([(0, -60), (at, -60), (at + 0.05, -3), (at + lasts, -4), (at + lasts + 0.7, -40), (s, -60)], n))[:, None], 0, 0.26)
    for k in range(5):  # it goes one way, and back
        c = blow(1.3, (0.34, 0.24), [(0, 0), (0.18, -4), (0.8, -30), (1.25, -60)], 26, 1500)
        put(x, pan(c.mean(1), (-0.6, 0.6)[k % 2]), at + k / (2 * beats) - 0.02, db(-2 - 1.3 * k))
    x += answer(x, 2.5, 50, 1200) * db(-13)
    return end(hold(x / np.abs(x).max() * db(3)), 0.6)


def shot():
    """One of the two guns of the ornithopter: a cannon the size of an arm, and the iron that slides back in it. Eight of them a second must stay eight."""
    s = 1.1
    x = np.zeros((int(s * SR), 2))
    crack = band(np.concatenate([slow(sources["cannon"], 1.9), np.zeros(SR)]), 160, 11000, 2)
    put(x, crack / np.abs(crack).max() * path([(0, 0), (0.03, -2), (0.09, -13), (0.3, -40), (1, -70)], len(crack)), 0, 1.5)
    put(x, blow(0.5, (1.15, 0.8), [(0, 0), (0.05, -3), (0.14, -16), (0.45, -60)], 60, 2200), 0, 1.1)
    put(x, push(fall(0.3, [(0, 190), (0.05, 88), (0.3, 52)], [(0, -40), (0.003, 0), (0.06, -6), (0.28, -60)]), 2.2), 0, 0.75)
    iron(x, ("clank", 1.5, 0.028, -17), ("clink", 1.3, 0.05, -23))
    x += answer(x, 1.0, 140, 2400, 0.02) * db(-15)
    return end(hold(x / np.abs(x).max() * db(5)), 0.4)


def thud():
    """A bolt goes into the sand: a dull blow, then what it threw up comes down again."""
    s = 1.7
    x = np.zeros((int(s * SR), 2))
    put(x, blow(0.8, (0.7, 0.45), [(0, 0), (0.06, -3), (0.25, -18), (0.75, -60)], 40, 1300), 0, 1.2)
    put(x, push(fall(0.5, [(0, 120), (0.08, 60), (0.5, 38)], [(0, -40), (0.004, 0), (0.1, -7), (0.48, -60)]), 2), 0, 0.7)
    torn = band(rain(s, "steps", (0.4, 1.3), 420, (0.02, 0.1), False, 0.6, 8, lambda u: 0.005 + 1.4 * u ** 2.4), 500, 12000)
    put(x, torn * path([(0, 0), (0.08, -3), (0.35, -11), (0.7, -10), (1.6, -50)], len(torn))[:, None], 0, 0.2)
    return end(hold(x / np.abs(x).max() * db(3)), 0.3)


def clang():
    """A bolt goes through the hull of an ornithopter."""
    s = 1.3
    x = np.zeros((int(s * SR), 2))
    iron(x, ("clank", 0.5, 0, 0), ("clink", 0.62, 0.003, -3), ("clank", 0.8, 0.014, -6), ("clink", 1.15, 0.09, -14), ("clank", 1.35, 0.17, -19))
    torn = band(slow(sources["scrape"], 1.0)[: int(0.3 * SR)], 600, 9000)
    put(x, torn / np.abs(torn).max() * path([(0, -4), (0.05, -8), (0.3, -40)], len(torn)), 0.008, 0.55)
    put(x, blow(0.6, (1.0, 0.7), [(0, 0), (0.05, -5), (0.2, -20), (0.55, -60)], 70, 2600), 0, 1.0)
    x += answer(x, 0.8, 250, 3500, 0.01) * db(-17)
    return end(hold(x / np.abs(x).max() * db(4)), 0.3)


def wreck():
    """An ornithopter that was hit once too often: something bursts in it, tears, and rattles as it comes down."""
    s = 4.2
    n = int(s * SR)
    x = np.zeros((n, 2))
    put(x, blow(3, (0.6, 0.38), [(0, 0), (0.2, -3), (0.9, -20), (2.9, -60)], 30, 5000), 0, 1.5)
    put(x, push(fall(2, [(0, 110), (0.1, 56), (2, 28)], [(0, -40), (0.005, 0), (0.4, -6), (1.9, -60)]), 2.4), 0, 0.85)
    iron(x, ("clank", 0.34, 0.01, -3), ("clink", 0.4, 0.05, -6), ("clank", 0.45, 0.3, -9), ("clink", 0.52, 0.42, -12))
    torn = band(rain(s, "scrape", (0.35, 0.8), 34, (0.1, 0.4), False, 0.5, 6, lambda u: 0.05 + 3.2 * u ** 1.4), 180, 6000)
    put(x, torn * path([(0, -8), (0.3, -5), (1.5, -12), (4, -55)], n)[:, None], 0, 0.3)
    for i in range(16):
        c = slow(sources["clank" if i % 3 else "clink"], np.exp(rng.uniform(np.log(0.45), np.log(1.0))))
        put(x, pan(c / np.abs(c).max(), rng.uniform(-0.6, 0.6)), 0.45 + 0.17 * i + rng.uniform(-0.05, 0.05), db(-13 - 0.8 * i + rng.uniform(-3, 2)))
    x += answer(x, 3, 60, 1600) * db(-11)
    return end(hold(x / np.abs(x).max() * db(3)), 0.8)


def works():
    """The spice harvester at work: engines the size of a house, six chains of iron shoes that come down one after the
    other, a bucket chain that bites the sand, and the sand that runs through all of it. A loop."""
    s = 12
    n = s * SR
    # the engines: thunder that never ends, and strokes one feels more than one hears
    x = band(rain(s, "thunder", (0.4, 0.7), 9, (1.2, 2.6), loud=7), 28, 210) * 0.9
    strokes = 54
    for k in range(strokes):
        stroke = slow(sources["cannon"][: int(0.12 * SR)], rng.uniform(0.3, 0.34) * (1 if k % 3 else 0.84))
        stroke = band(np.concatenate([stroke * path([(0, 0), (0.1, -5), (0.4, -45)], len(stroke)), np.zeros(4000)]), 32, 260, 2)
        put(x, both(stroke / np.abs(stroke).max()), k * s / strokes + rng.uniform(-0.008, 0.008), db(rng.uniform(1, 3)), True)
    x = x / rms(x) * 0.2
    # the shoes: iron on iron, on sand
    shoes = np.zeros((n, 2))
    for k in range(66):
        c = slow(sources["clank" if k % 4 else "clink"], np.exp(rng.uniform(np.log(0.26), np.log(0.5))))
        c = band(np.concatenate([c, np.zeros(2000)]), 70, 3600, 2)
        put(shoes, pan(c / np.abs(c).max(), rng.uniform(-0.8, 0.8)), k * s / 66 + rng.uniform(-0.05, 0.05) + 0.06, db(rng.uniform(-9, 0)), True)
    x += shoes / rms(shoes) * 0.085
    x += band(rain(s, "scrape", (0.22, 0.6), 26, (0.3, 1.1), loud=9), 110, 3200) * 0.05
    # what it bites off and what falls from it
    x += band(rain(s, "steps", (0.12, 0.34), 22, (0.2, 0.6), loud=12), 90, 2400) * 0.35
    x += band(rain(s, "steps", (0.6, 1.3), 260, (0.02, 0.1), loud=8), 1500, 13000) * drift(s, 1.4, 3)[:, None] * 0.22
    # its breath: the dust that is blown out of six pipes
    x += band(rain(s, "avalanche", (0.8, 1.5), 16, (0.5, 1.5), loud=6), 240, 2600) * drift(s, 2.2, 5)[:, None] * 0.2
    x = push(x / rms(x) * 0.24, 1.25)
    return x / np.abs(x).max() * db(-1)


def horn():
    """The harvester calls: the worm comes. Two notes that do not agree, through a horn as long as a man."""
    s = 4.6
    n = int(s * SR)
    t = np.arange(n) / SR
    x = np.zeros(n)
    bend = 1 - 0.09 * np.exp(-t / 0.11) - 0.05 * np.clip((t - 2.7) / 0.6, 0, 1) ** 2
    for f, level in ((61.0, 0), (72.6, -2), (122.3, -8)):
        turn = 2 * np.pi * np.cumsum(f * bend * (1 + 0.0025 * np.sin(2 * np.pi * 5.1 * t + f))) / SR
        for k in range(1, 34):
            x += np.sin(k * turn + k * k * 0.7) * db(level - 2.4 * np.log2(k)) / (1 + (k * f / 1500) ** 2)
    rasp = band(np.resize(sources["bison"], n), 60, 700)
    x = push(x / np.abs(x).max() * (1 + 0.5 * rasp / np.abs(rasp).max()), 2.6)
    x *= path([(0, -40), (0.09, -5), (0.3, 0), (2.7, -1), (3.2, -18), (3.8, -60), (s, -90)], n)
    x = both(x / np.abs(x).max())
    x += answer(x, 3, 50, 1100) * db(-8)
    return end(hold(x / np.abs(x).max() * db(2)), 0.8)


def rake():
    """Four fingers through the sand, from very close: every grain that rolls against another. A loop."""
    s = 5
    x = band(rain(s, "steps", (0.8, 1.5), 620, (0.012, 0.06), loud=10, wide=0.6), 700, 14000)
    x += band(rain(s, "steps", (0.4, 0.8), 130, (0.03, 0.12), loud=9, wide=0.4), 260, 5000) * 0.7
    x *= (drift(s, 7, 2.5) * drift(s, 1.4, 1.5))[:, None]
    x = push(x / rms(x) * 0.25, 1.0)
    return x / np.abs(x).max() * db(-1)


def amber():
    """The scales of the spice, thin as leaves, that touch one another: iron on iron, played so fast that it is as light as they are. A loop."""
    s = 5
    x = np.zeros((s * SR, 2))
    for _ in range(int(s * 34)):
        rate = np.exp(rng.uniform(np.log(2.6), np.log(5.2)))
        c = slow(sources[("clink", "clank")[rng.integers(2)]][: int(0.5 * SR)], rate)
        c = band(np.concatenate([c, np.zeros(2400)]), 3200, 15000, 2)
        n = int(rng.uniform(0.02, 0.07) * SR)
        c = c[:n] * np.linspace(1, 0, min(n, len(c))) ** 2.2
        put(x, pan(c / np.abs(c).max(), rng.uniform(-0.8, 0.8)), rng.uniform(0, s), db(rng.uniform(-22, 0)), True)
    return x / np.abs(x).max() * db(-1)


def gate():
    """The great door of the sietch: a bolt as thick as a leg, then two leaves of iron, as high as a house, that turn on stone."""
    s = 8.4
    n = int(s * SR)
    x = np.zeros((n, 2))
    turns = path([(0, -60), (0.45, -40), (0.8, -4), (3.2, 0), (6.2, -2), (7.0, -14), (7.4, -60), (s, -90)], n)[:, None]
    x += band(rain(s, "scrape", (0.09, 0.2), 9, (0.9, 2.2), False, 0.5, 6), 45, 900) * turns * 0.5
    x += band(rain(s, "scrape", (0.24, 0.42), 5, (0.5, 1.3), False, 0.7, 9), 160, 2600) * turns * 0.11
    x += band(rain(s, "thunder", (0.35, 0.6), 7, (1.2, 2.4), False, 0.3, 5), 26, 160) * turns * 0.75
    x += band(rain(s, "steps", (0.3, 0.8), 60, (0.05, 0.2), False, 0.8, 9), 300, 6000) * turns * 0.05
    x = x / np.abs(x).max() * 0.6
    iron(x, ("clank", 0.3, 0, -6), ("clink", 0.36, 0.02, -9), ("clank", 0.42, 0.42, -12), ("clank", 0.24, 7.02, -3), ("clink", 0.33, 7.05, -8))
    put(x, push(fall(1.1, [(0, 86), (0.1, 44), (1.1, 28)], [(0, -40), (0.006, 0), (0.25, -8), (1.05, -60)]), 2.0), 7.0, 0.8)
    x += answer(x, 2.6, 60, 1500) * db(-11)
    return end(hold(x / np.abs(x).max() * db(1)), 0.6)


# name: what makes it, kbit/s, whether it is a loop
def spout():
    """A pocket of spice bursts out of the sand: a breath held under the ground, the blow, a long jet, and grains that rain down."""
    s = 9
    n = s * SR
    x = np.zeros((n, 2))
    # ---- the sand swells first
    x += band(rain(s, "avalanche", (0.35, 0.7), 14, (0.4, 1.0), False, loud=5, when=lambda u: 0.9 * u), 40, 700) * path([(0, -22), (0.45, -9), (0.6, -14), (1.6, -60)], n)[:, None] * 0.6
    # ---- the blow, as from a mortar: rounder than the one of the worm
    put(x, push(fall(2.4, [(0, 78), (0.12, 52), (0.6, 36), (2.4, 28)], [(0, -50), (0.012, 0), (0.35, -5), (1.0, -18), (2.3, -60)]), 2.2), 0.5, 0.95)
    put(x, blow(2.6, (0.42, 0.28), [(0, 0), (0.2, -3), (0.8, -18), (2.5, -60)], 30, 1500), 0.5, 1.0)
    # ---- the jet: air and sand through a narrow throat
    when = lambda u: 0.5 + 6.2 * u ** 1.7
    jet = band(rain(s, "avalanche", (0.9, 1.8), 170, (0.12, 0.4), False, 0.7, 6, when), 260, 5200)
    jet += 0.6 * band(rain(s, "scrape", (0.14, 0.3), 160, (0.1, 0.3), False, 0.5, 5, when), 500, 9000)
    x += jet * path([(0, -60), (0.49, -60), (0.56, 0), (1.3, -1), (2.6, -7), (4.5, -17), (7, -34), (9, -60)], n)[:, None] * 0.34
    # ---- and what it threw up comes down, light
    drops = band(rain(s, "steps", (0.9, 1.9), 420, (0.012, 0.06), False, 1.0, 9, lambda u: 1.3 + 7.2 * u ** 1.3), 1500, 15000)
    x += drops * path([(0, -60), (1.3, -14), (2.8, -4), (4.6, -5), (8.9, -50)], n)[:, None] * 0.17
    x += answer(x, 3.5, 60, 1800) * db(-14)
    return end(hold(x / np.abs(x).max() * db(4)), 1.2)


def breaker():
    """An arm in one's hands, three short barrels: dry, a cough out of wood and iron. Fifteen of them a second must stay fifteen."""
    s = 0.9
    x = np.zeros((int(s * SR), 2))
    crack = band(np.concatenate([slow(sources["cannon"], 2.7), np.zeros(SR)]), 260, 13000, 2)
    put(x, crack / np.abs(crack).max() * path([(0, 0), (0.018, -2), (0.055, -15), (0.2, -42), (1, -70)], len(crack)), 0, 1.4)
    put(x, blow(0.4, (1.5, 1.05), [(0, 0), (0.035, -4), (0.1, -18), (0.35, -60)], 90, 3200), 0, 0.9)
    put(x, push(fall(0.22, [(0, 230), (0.035, 118), (0.2, 74)], [(0, -40), (0.002, 0), (0.045, -7), (0.2, -60)]), 2.0), 0, 0.6)
    iron(x, ("clank", 2.1, 0.022, -16), ("clink", 1.9, 0.04, -21))
    x += answer(x, 0.8, 200, 3200, 0.02) * db(-17)
    return end(hold(x / np.abs(x).max() * db(4)), 0.35)


def needle():
    """One round, very fast: a whip, the weight behind it, and the dunes that give it back a long time."""
    s = 4.2
    x = np.zeros((int(s * SR), 2))
    crack = band(np.concatenate([slow(sources["cannon"], 2.2), np.zeros(SR)]), 180, 15000, 2)
    put(x, crack / np.abs(crack).max() * path([(0, 0), (0.02, -1), (0.09, -12), (0.4, -36), (1, -70)], len(crack)), 0, 1.6)
    put(x, blow(1.4, (0.95, 0.62), [(0, 0), (0.07, -3), (0.35, -17), (1.3, -60)], 40, 1900), 0, 1.2)
    put(x, push(fall(0.6, [(0, 165), (0.07, 70), (0.6, 40)], [(0, -40), (0.003, 0), (0.12, -7), (0.58, -60)]), 2.3), 0, 0.95)
    # ---- the air it went through closes behind it
    n = int(0.12 * SR)
    whip = band(rng.standard_normal(n), 2600, 15000)
    put(x, whip / np.abs(whip).max() * path([(0, -50), (0.004, 0), (0.02, -14), (0.12, -60)], n), 0.004, 0.55)
    x += answer(x, 3.6, 90, 1500, 0.12) * db(-9)
    return end(hold(x / np.abs(x).max() * db(4)), 1.2)


def rattle():
    """The small one: a light tick of a shot, its wheel of teeth goes on by one. Sixteen a second."""
    s = 0.6
    x = np.zeros((int(s * SR), 2))
    crack = band(np.concatenate([slow(sources["cannon"], 3.6), np.zeros(SR)]), 420, 14000, 2)
    put(x, crack / np.abs(crack).max() * path([(0, 0), (0.012, -3), (0.036, -17), (0.14, -44), (1, -70)], len(crack)), 0, 1.3)
    put(x, blow(0.24, (2.0, 1.5), [(0, 0), (0.02, -5), (0.06, -19), (0.2, -60)], 140, 4200), 0, 0.7)
    put(x, push(fall(0.14, [(0, 310), (0.022, 165), (0.13, 110)], [(0, -40), (0.002, 0), (0.03, -8), (0.12, -60)]), 1.8), 0, 0.42)
    iron(x, ("clink", 2.6, 0.016, -11), ("clink", 3.3, 0.034, -15), ("clank", 3.0, 0.03, -18))
    x += answer(x, 0.5, 260, 3600, 0.012) * db(-19)
    return end(hold(x / np.abs(x).max() * db(3)), 0.2)


def latch():
    """What one does to an arm with one's hands: a piece of iron slides, and holds."""
    s = 0.7
    x = np.zeros((int(s * SR), 2))
    slid = band(slow(sources["scrape"], 1.5)[: int(0.13 * SR)], 900, 9000)
    put(x, slid / np.abs(slid).max() * path([(0, -40), (0.05, -13), (0.11, -8), (0.13, -40)], len(slid)), 0, 0.5)
    iron(x, ("clank", 2.3, 0.1, -2), ("clink", 1.7, 0.106, -7), ("clink", 2.4, 0.15, -17))
    put(x, blow(0.2, (1.8, 1.4), [(0, 0), (0.02, -6), (0.07, -22), (0.18, -60)], 120, 1800), 0.1, 0.6)
    return end(hold(x / np.abs(x).max() * db(-1)), 0.25)


def sling():
    """An arm comes off one's back: cloth, a strap, and the iron that knocks once."""
    s = 0.8
    x = np.zeros((int(s * SR), 2))
    cloth = band(rain(s, "steps", (0.7, 1.4), 90, (0.05, 0.18), False, 0.5, 6, lambda u: 0.02 + 0.5 * u), 300, 6000)
    put(x, cloth * path([(0, -30), (0.12, -4), (0.32, -2), (0.7, -45)], len(cloth))[:, None], 0, 0.5)
    iron(x, ("clank", 1.7, 0.36, -13), ("clink", 1.5, 0.4, -20))
    return end(hold(x / np.abs(x).max() * db(-2)), 0.25)


def home():
    """What holds the rounds is struck home: something heavy, stopped dead by iron."""
    s = 0.8
    x = np.zeros((int(s * SR), 2))
    put(x, push(fall(0.16, [(0, 190), (0.03, 96), (0.15, 62)], [(0, -40), (0.002, 0), (0.04, -8), (0.15, -60)]), 2.4), 0.012, 0.8)
    put(x, blow(0.25, (1.5, 1.1), [(0, 0), (0.02, -5), (0.08, -22), (0.22, -60)], 90, 2600), 0.01, 0.9)
    iron(x, ("clank", 1.35, 0.01, -3), ("clank", 1.9, 0.016, -8), ("clink", 1.25, 0.024, -12), ("clink", 2.2, 0.07, -21))
    x += answer(x, 0.4, 200, 3000, 0.01) * db(-20)
    return end(hold(x / np.abs(x).max() * db(3)), 0.3)


def rack():
    """Iron pulled along iron, against a spring, to where it stops."""
    s = 0.6
    x = np.zeros((int(s * SR), 2))
    slid = band(slow(sources["scrape"], 1.15)[: int(0.17 * SR)], 500, 8000)
    put(x, slid / np.abs(slid).max() * path([(0, -36), (0.02, -14), (0.13, -4), (0.17, -40)], len(slid)), 0, 0.75)
    for i in range(7):
        iron(x, ("clink", 2.9 + 0.12 * i, 0.012 + 0.018 * i, -24 + 1.2 * i))
    iron(x, ("clank", 1.75, 0.145, -4), ("clink", 1.6, 0.15, -10))
    return end(hold(x / np.abs(x).max() * db(1)), 0.2)


def wakes():
    """The ember in it takes: a breath drawn in, a low note that climbs, and holds."""
    s = 1.1
    n = int(s * SR)
    x = np.zeros((n, 2))
    put(x, push(fall(1.0, [(0, 62), (0.28, 148), (1.0, 156)], [(0, -50), (0.2, -8), (0.3, 0), (0.6, -14), (0.98, -60)]), 1.8), 0, 0.5)
    put(x, push(fall(0.9, [(0, 124), (0.26, 447), (0.9, 466)], [(0, -60), (0.2, -20), (0.28, -12), (0.5, -26), (0.88, -60)]), 1.2), 0, 0.4)
    air = band(rain(s, "steps", (1.6, 2.6), 300, (0.01, 0.05), False, 0.9, 7, lambda u: 0.42 * u ** 0.6), 1200, 12000)
    put(x, air * path([(0, -34), (0.26, -6), (0.34, -9), (0.8, -50)], len(air))[:, None], 0, 0.35)
    return end(hold(x / np.abs(x).max() * db(-1)), 0.35)


def whirl():
    """A wheel of teeth set spinning by hand: a tick for each, closer and closer, then slower."""
    s = 0.95
    x = np.zeros((int(s * SR), 2))
    at = 0.0
    for i in range(22):
        k = i / 21
        level = -4 - 9 * k
        iron(x, ("clink", 2.5 + 0.5 * np.sin(1.7 * i), at, level), ("clank", 3.1, at + 0.003, level - 6))
        at += 0.019 + 0.045 * k ** 2.2
    return end(hold(x / np.abs(x).max() * db(1)), 0.25)


SOUNDS = {
    "steps": (steps, 96, False), "slide": (slide, 80, False), "song": (song, 64, True), "mass": (mass, 160, True), "burst": (burst, 192, False),
    "roar": (roar, 128, False), "call": (call, 112, False), "shut": (shut, 160, False), "pour": (pour, 144, True),
    "ring": (ring, 128, False), "hook": (hook, 112, False), "slip": (slip, 112, False), "shudder": (shudder, 128, False),
    "shot": (shot, 112, False), "thud": (thud, 96, False), "clang": (clang, 112, False), "wreck": (wreck, 128, False),
    "works": (works, 128, True), "horn": (horn, 96, False), "rake": (rake, 112, True), "amber": (amber, 96, True),
    "spout": (spout, 128, False),
    "gate": (gate, 96, False),
    "breaker": (breaker, 112, False), "needle": (needle, 112, False), "rattle": (rattle, 96, False), "latch": (latch, 96, False), "sling": (sling, 96, False),
    "home": (home, 96, False), "rack": (rack, 96, False), "wakes": (wakes, 96, False), "whirl": (whirl, 96, False),
}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--from", dest="folder", type=Path, required=True, help="where the recordings are, or will be")
    p.add_argument("--wav", type=Path, help="keeps them uncompressed there too")
    p.add_argument("names", nargs="*", help="only these: " + ", ".join(SOUNDS))
    a = p.parse_args()
    fetch(a.folder)
    OUT.mkdir(parents=True, exist_ok=True)
    global rng
    for name, (make, rate, turns) in SOUNDS.items():
        if a.names and name not in a.names:
            continue
        rng = np.random.default_rng(sum(name.encode()))
        x = make()
        if turns:
            x = np.concatenate([x, x[: int(TURN * SR)]])
        raw = x.astype("<f4").tobytes()
        given = ["-f", "f32le", "-ar", str(SR), "-ac", str(1 if x.ndim == 1 else 2), "-i", "-"]
        subprocess.run(["ffmpeg", "-v", "error", "-y", *given, "-map_metadata", "-1", "-c:a", "libmp3lame", "-b:a", f"{rate}k", str(OUT / f"{name}.mp3")], input=raw, check=True)
        if a.wav:
            a.wav.mkdir(parents=True, exist_ok=True)
            subprocess.run(["ffmpeg", "-v", "error", "-y", *given, str(a.wav / f"{name}.wav")], input=raw, check=True)
        print(f"{name}: {len(x) / SR:.1f} s, {(OUT / f'{name}.mp3').stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
