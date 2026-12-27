"""What is heard of the film of the opening (make_film.mjs), out of the sounds the Gouffre already has on the site
(make_sand_sound.py): sound.mp3 follows the picture, shot after shot, and falls silent with it; out.mp3 is its mouth that
opens again. Needs numpy and ffmpeg:

    python3 production/web/make_film_sound.py
"""
import subprocess
from pathlib import Path

import numpy as np

SR = 48000
ROOT = Path(__file__).resolve().parents[2]
SAND = ROOT / "src/audio/sand"
FILM = ROOT / "src/assets/film"
# seconds of each shot, as in film/shots.js, up to its last whole picture; a little of the echo follows the last one
SHOTS = [np.ceil(long * 24 - 1e-6) / 24 for long in (2.9, 1.9, 1.4, 3.4, 2.1)]
ECHO = 0.6


def db(level):
    return 10 ** (np.asarray(level, float) / 20)


def norm(x):
    return x / np.abs(x).max()


def load(name):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(SAND / f"{name}.mp3"), "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, "<f4").astype(float)


def loop(name, turn, n):
    """A sound that repeats itself exactly, for as long as needed."""
    x = load(name)[int(0.2 * SR):int((0.2 + turn) * SR)]
    return np.tile(x, n // len(x) + 1)[:n]


def speed(x, rate):
    return np.interp(np.arange(0, len(x) - 1, rate), np.arange(len(x)), x)


def band(x, low=0, high=1e9):
    f = np.fft.rfftfreq(len(x), 1 / SR)
    g = 1 / np.sqrt(1 + (f / high) ** 4)
    if low:
        g *= 1 / np.sqrt(1 + (low / np.maximum(f, 1e-3)) ** 4)
    return np.fft.irfft(np.fft.rfft(x) * g, len(x))


def thud(seconds, low, falls, over, dies):
    """A blow under the ground: it starts higher than it ends."""
    u = np.arange(int(seconds * SR)) / SR
    return np.sin(2 * np.pi * (low * u + falls * (1 - np.exp(-u / over)))) * np.exp(-u / dies)


class Track:
    def __init__(self, seconds, seed):
        self.n = int(seconds * SR)
        self.t = np.arange(self.n) / SR
        self.two = np.zeros((2, self.n))
        self.rng = np.random.default_rng(seed)

    def noise(self, n=None):
        return self.rng.standard_normal(n or self.n)

    def level(self, *points):
        """Decibels, moment after moment."""
        return np.interp(self.t, [a for a, _ in points], [db(b) for _, b in points])

    def put(self, x, at=0.0, level=0.0, side=0.0, fade=0.004):
        i = int(at * SR)
        x = x[: max(0, self.n - i)].copy()
        k = min(int(fade * SR), len(x))
        x[:k] *= np.linspace(0, 1, k)
        for c, g in enumerate((np.cos((side + 1) * np.pi / 4), np.sin((side + 1) * np.pi / 4))):
            self.two[c, i:i + len(x)] += x * g * db(level) * 1.414

    def save(self, name, ends):
        out = np.tanh(self.two * 1.25)
        out *= 0.88 / np.abs(out).max() * np.clip((self.n / SR - self.t) / ends, 0, 1)
        FILM.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-b:a", "128k", str(FILM / name)], input=out.T.astype("<f4").tobytes(), check=True)
        print(name, f"{self.n / SR:.2f} s, {20 * np.log10(np.sqrt(np.mean(out ** 2))):.1f} dB")


def film():
    feet, face, bursts, takes, dark = np.cumsum(SHOTS)
    end = dark + ECHO
    a = Track(end, 5)
    t = a.t
    hush = feet + 1.15  # everything stops
    burst = bursts + 0.1
    # the wind
    gust = lambda f, p: 0.6 + 0.4 * np.sin(2 * np.pi * f * t + p)
    wind = band(a.noise(), 260, 900) * gust(0.23, 0) + 0.5 * band(a.noise(), 1500, 4200) * gust(0.37, 2)
    a.put(norm(wind) * a.level((0, -60), (0.8, -15), (hush, -15), (hush + 0.1, -21), (face, -19), (bursts, -17), (burst, -60)), side=-0.2)
    # a hill of sand that comes, then nothing at all
    stops = np.where(t < hush, 1.0, np.exp(-np.maximum(t - hush, 0) / 0.05))
    mass = norm(loop("mass", 12, a.n))
    a.put(band(mass, 0, 260) * a.level((0, -34), (1, -20), (feet - 0.01, -9), (feet, -5), (hush, -1)) * stops)
    a.put(band(mass, 0, 5200) * a.level((0, -60), (1, -34), (feet - 0.01, -19), (feet, -10), (hush, -4)) * stops, side=0.15)
    # the sand that jumps at one's feet
    grains = norm(band(loop("pour", 9, a.n), 1800, 11000)) * (0.55 + 0.45 * np.sign(np.sin(2 * np.pi * 11 * t)))
    a.put(grains * a.level((0, -80), (feet - 0.02, -80), (feet, -17), (hush, -6)) * stops, side=-0.1)
    # something beats under it, faster and faster
    for at, level in [(0.55, -13), (1.6, -11), (2.45, -9), (feet + 0.03, -6), (feet + 0.62, -4), (feet + 1.0, -3)]:
        a.put(thud(0.9, 31, 1.44, 0.06, 0.22), at, level)
    # nothing left but a cloak in the wind, and the breath of whoever looks up
    cloth = band(a.noise(), 180, 1300) * np.clip(np.sin(2 * np.pi * 2.3 * t + 1.1 * np.sin(2 * np.pi * 0.9 * t)), 0, 1) ** 3
    a.put(norm(cloth) * a.level((0, -80), (face - 0.05, -80), (face + 0.05, -21), (bursts - 0.02, -21), (burst, -80)), side=-0.25)
    breath = band(a.noise(), 500, 1900) * np.exp(-((t - face - 0.85) / 0.24) ** 2)
    a.put(norm(breath), level=-23)
    # the desert opens
    a.put(load("burst"), burst, -1)
    a.put(thud(1.8, 26, 2.6, 0.1, 0.55), burst, -2)
    # it screws itself out of it: a hill that grinds, a blow at each turn, sand that runs off its edges
    turning = np.clip((t - burst) / 0.5, 0, 1) * (0.62 + 0.38 * np.sin(2 * np.pi * 1.9 * (t - burst)))
    a.put(band(mass, 40, 1500) * turning * a.level((0, -80), (burst, -80), (burst + 0.3, -9), (takes - 0.3, -7), (takes, -11), (takes + 0.6, -30)), side=-0.1)
    a.put(norm(band(loop("pour", 9, a.n), 900, 9000)) * a.level((0, -80), (burst + 0.3, -80), (burst + 0.9, -15), (takes, -13), (takes + 0.7, -40)), side=0.25)
    for k in range(5):
        a.put(thud(0.7, 29, 1.2, 0.05, 0.17), burst + 0.62 + 0.53 * k, -9 + 0.6 * k, (-1) ** k * 0.2)
    # its voice, far under it at first; then its mouth, for us
    roar, call, shut = norm(load("roar")), norm(load("call")), norm(load("shut"))
    a.put(speed(call, 0.72), bursts + 1.25, -8, -0.15, 0.25)
    a.put(speed(roar, 0.62), bursts + 1.9, -8, 0.1, 0.3)
    a.put(speed(roar, 0.8), takes - 0.02, -2, 0.05, 0.05)
    a.put(speed(roar, 1.05), takes + 0.75, -6, -0.1, 0.1)
    # its beak that opens, one leaf after the other
    for k in range(4):
        a.put(norm(speed(load("slip"), 0.55 + 0.05 * k)), takes + 0.3 + 0.17 * k, -12, (-1) ** k * 0.4)
    a.put(norm(band(a.noise(), 300, 2600)) * a.level((0, -80), (takes + 0.6, -50), (dark - 0.08, -9), (dark, -7), (dark + 0.12, -60)))
    # it shuts its mouth on us
    a.put(shut, dark - 0.25, -5)
    a.put(thud(1.6, 34, 0, 1, 0.3), dark - 0.02, -4)
    # some room around it, less of it in the silence
    long = int(1.7 * SR)
    room = a.rng.standard_normal((2, long)) * np.exp(-np.arange(long) / SR / 0.42)
    size = 2 ** int(np.ceil(np.log2(a.n + long)))
    wet = np.stack([np.fft.irfft(np.fft.rfft(band(a.two[c], 90, 3500), size) * np.fft.rfft(room[c], size), size)[:a.n] for c in (0, 1)])
    a.two += wet * 0.16 * np.abs(a.two).max() / np.abs(wet).max() * np.where((t > hush) & (t < burst), 0.35, 1.0)
    a.save("sound.mp3", 0.5)


def out():
    a = Track(3.4, 9)
    opens = 0.12
    a.put(norm(thud(1.4, 33, 3.2, 0.08, 0.38)), opens, -3)
    burst = speed(load("burst"), 1.28)[: int(1.9 * SR)]
    a.put(norm(burst * np.exp(-np.arange(len(burst)) / SR / 0.6)), opens, -4)
    a.put(norm(speed(load("shut"), 1.15)[int(0.9 * SR):]), opens - 0.02, -8, 0.1)
    a.put(norm(speed(load("roar"), 1.12)), opens + 0.05, -4, -0.1, 0.03)
    # the air one is thrown through, and what stands around its mouth that goes by, on one side and on the other
    a.put(norm(band(a.noise(), 380, 3800)) * a.level((0, -80), (opens, -40), (0.9, -10), (1.38, -4), (1.6, -11), (2.4, -28), (3.4, -60)))
    n = int(0.16 * SR)
    for k in range(9):
        a.put(norm(band(a.noise(n), 700, 5200)) * np.sin(np.pi * np.arange(n) / n) ** 2, 0.92 + 0.062 * k, -13 + 0.6 * k, (-1) ** k * 0.85)
    a.save("out.mp3", 1.2)


film()
out()
