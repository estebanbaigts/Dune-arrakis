"""Real recordings, and what it takes to make something of them: cut, slow or quicken, pile up, place around the listener, mix.

Everything is free of rights: CC0 (Freesound, through the FSD50K collection) or public domain (US National Park Service).
SOURCES says where each one comes from; `fetch()` brings back those that are missing into cache/sounds. No sound is computed here,
only where it is heard from and the echo the dunes send back."""
from __future__ import annotations

import math
import subprocess
import time
import urllib.error
import urllib.request
import wave
import zlib
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.interpolate import PchipInterpolator
from scipy.ndimage import maximum_filter1d, uniform_filter1d

RATE = 48000
STORE = Path(__file__).resolve().parents[2] / "cache" / "sounds"
FSD = "https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips/%s/%d.wav"
NPS = "https://www.nps.gov/nps-audiovideo/legacy/mp3/%s/avElement/%s.mp3"
CC0, PD = "CC0 1.0", "domaine public (National Park Service)"


def _f(n, who, what, part="dev"):
    return dict(url=FSD % (part, n), page="https://freesound.org/s/%d/" % n, who=who, what=what, rights=CC0)


def _n(where, name, what):
    return dict(url=NPS % (where, name), page="https://www.nps.gov/subjects/sound/", who="National Park Service", what=what, rights=PD)


SOURCES = dict(
    f22=_f(187734, "qubodup", "F-22 au ralenti avant le décollage (armée américaine)"),
    f15=_f(187708, "qubodup", "F-15 lancé sur la piste (armée américaine)"),
    pass1=_f(215447, "laribum", "chasseur qui passe à pleine postcombustion"),
    pass2=_f(397164, "FullMetalJedi", "chasseur au-dessus de Saint-Pétersbourg", "eval"),
    grinder=_f(386084, "ldezem", "meuleuse qui se lance"),
    fire=_f(387924, "Aegersum", "grande flamme continue"),
    air=_f(401609, "1histori", "réservoir d'air comprimé qui lâche"),
    coupler=_f(386182, "ldezem", "raccord d'air comprimé qu'on arrache"),
    boom=_f(182050, "qubodup", "bang supersonique d'un chasseur (armée américaine)"),
    blast=_f(189778, "qubodup", "charges explosives (armée américaine)"),
    mine=_f(162261, "qubodup", "ligne de déminage qui explose dans le sable (armée américaine)"),
    fifty=_f(239138, "qubodup", "mitrailleuse de calibre .50, rafales (armée américaine)"),
    chain=_f(67580, "qubodup", "canon automatique de 25 mm M242 (armée américaine)"),
    rail=_f(162260, "qubodup", "canon électrique, essai (armée américaine)"),
    shells=_f(337235, "Anthousai", "douilles qui tombent une à une"),
    gate=_f(399449, "celadon_noise", "grille de fer d'un cimetière qui se ferme"),
    stomp=_f(388553, "suzenako", "grosse machine qui frappe"),
    stomp2=_f(388552, "suzenako", "grosse machine qui frappe, deux coups"),
    vise=_f(386196, "ldezem", "étau de forge qui claque"),
    sword=_f(394338, "Denys", "lame qu'on tire", "eval"),
    knives=_f(118795, "lmbubec", "deux lames qui glissent et sonnent", "eval"),
    swing=_f(367182, "orangesheepdog", "épée de mousse qui fend l'air", "eval"),
    cloth=_f(389170, "akennedybrewer", "grande toile qui claque", "eval"),
    umbrella=_f(164475, "Adam_N", "envol, au parapluie"),
    gravel=_f(152657, "alexftw123", "roue qui patine dans le gravier"),
    boots=_f(432686, "Vortichez", "bottes qui raclent le gravier"),
    hoist=_f(386172, "ldezem", "palan à chaîne de 750 kg, montée"),
    hoist2=_f(386173, "ldezem", "palan à chaîne de 750 kg, descente"),
    chains=_f(386213, "ldezem", "chaînes jetées dans un coin de la forge"),
    spring=_f(429130, "leonelmail", "lourde porte de métal à ressort"),
    sanding=_f(412253, "varastad", "carrosserie qu'on ponce"),
    wind=_f(422859, "ciaranm758", "vent"),
    ar=_f(427598, "michorvath", "pistolet AR-15"),
    nine=_f(427592, "michorvath", "pistolet 9 mm"),
    m16=_f(162397, "qubodup", "M16, un coup (armée américaine)"),
    sauer=_f(431831, "moosegravy", "fusil de chasse Sauer 404, tout près"),
    pump=_f(159705, "AnthonyChan0", "fusil à pompe Mossberg 500A : le tir, puis la pompe"),
    echo=_f(159706, "AnthonyChan0", "fusil à pompe Mossberg 500A et son écho dans les bois"),
    magnum=_f(49512, "Jon285", "revolver .357 Magnum, six coups"),
    powder=_f(34708, "Jon285", "revolver à poudre noire : le chien qu'on arme"),
    mp5=_f(201667, "Frankie01234", "pistolet-mitrailleur MP5, à blanc"),
    socket=_f(340577, "mickyman5000", "clé à cliquet, trois crans lents"),
    tighten=_f(386203, "ldezem", "clé à cliquet qu'on serre"),
    visearm=_f(386195, "ldezem", "bras d'un étau de forge qui coulisse"),
    stopwatch=_f(353108, "Kinoton", "chronomètre qu'on remonte", "eval"),
    handbrake=_f(126043, "mhtaylor67", "frein à main", "eval"),
    rubbed=_f(14186, "adcbicycle", "main qui glisse sur du tissu"),
    match=_f(423809, "scalywhale", "allumette qu'on gratte"),
    torch=_f(386379, "ldezem", "chalumeau qu'on allume"),
    step=_f(166510, "Yoyodaman234", "pas dans la terre et le gravier"),
    avalanche=_n("nri", "nri-AvalancheDENA", "avalanche, Denali"),
    cannon=_n("nri", "nri-cannon", "canon ancien, fort McHenry"),
    vent=_n("imr", "yell-NorrisBlackGrowler", "évent de vapeur Black Growler, Yellowstone"),
)


# ------------------------------------------------------------------- tools ---
def rng(name):
    return np.random.default_rng(zlib.crc32(name.encode()))


def clock(seconds):
    return np.arange(int(round(seconds * RATE))) / RATE


def curve(t, *points):
    T, V = zip(*points)
    return PchipInterpolator(T, V)(np.clip(t, T[0], T[-1]))


def band(x, lo=None, hi=None, order=2):
    hi = min(hi, 0.46 * RATE) if hi else None
    kind, f = ("bandpass", (lo, hi)) if lo and hi else (("highpass", lo) if lo else ("lowpass", hi))
    return signal.sosfilt(signal.butter(order, f, kind, fs=RATE, output="sos"), x, axis=0)


def peak(x, top=1.0):
    x = np.array(x, float)
    n = min(240, len(x) // 4)
    x[-n:] *= np.linspace(1, 0, n) if x.ndim == 1 else np.linspace(1, 0, n)[:, None]
    return x * top / max(float(np.abs(x).max()), 1e-9)


def lay(out, x, at, gain=1.0):
    i = int(round(at * RATE))
    if i < 0:
        x, i = x[-i:], 0
    n = min(len(x), len(out) - i)
    if n > 0:
        out[i:i + n] += gain * x[:n]


def wander(r, n, pace, low=-1.0, high=1.0):
    """A value that strolls between two bounds, `pace` times a second."""
    m = int(n / RATE * pace) + 3
    return np.interp(np.arange(n) / RATE * pace, np.arange(m), r.uniform(low, high, m))


def fetch(keys=None):
    STORE.mkdir(parents=True, exist_ok=True)
    for k in keys or SOURCES:
        out = STORE / (k + ".wav")
        if out.exists():
            continue
        raw = STORE / (k + ".raw")
        for again in range(5):
            try:
                with urllib.request.urlopen(urllib.request.Request(SOURCES[k]["url"], headers={"User-Agent": "Mozilla/5.0"}), timeout=60) as r:
                    raw.write_bytes(r.read())
                break
            except urllib.error.HTTPError as e:                                           # the library asks to go slower
                if e.code != 429 or again == 4:
                    raise
                time.sleep(int(e.headers.get("Retry-After") or 30 * (again + 1)))
        time.sleep(1)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(raw), "-ac", "1", "-ar", str(RATE), "-c:a", "pcm_f32le", str(out)], check=True)
        raw.unlink()


@lru_cache(64)
def load(key):
    from scipy.io import wavfile
    fetch([key])
    return wavfile.read(STORE / (key + ".wav"))[1].astype(float)


def warp(x, speed):
    """Plays x at a speed (one number, or one for each sample wanted)."""
    x4 = signal.resample_poly(x, 4, 1)
    if np.ndim(speed) == 0:
        at = np.arange(0, len(x) - 2, speed)
    else:
        at = np.cumsum(speed)
        at = at[at < len(x) - 2]
    if np.max(speed) > 1.02:
        x4 = signal.sosfiltfilt(signal.butter(6, 0.46 * RATE / np.max(speed), "lowpass", fs=4 * RATE, output="sos"), x4)
    return np.interp(at * 4, np.arange(len(x4)), x4)


def take(key, a=0.0, b=None, speed=1.0, lo=None, hi=None, begin=0.004, end=0.05):
    """A piece of a recording, from a to b seconds."""
    x = load(key)
    x = x[int(a * RATE): int(b * RATE) if b else None]
    x = warp(x, speed) if np.ndim(speed) or speed != 1 else x.copy()
    if lo or hi:
        x = band(x, lo, hi)
    i, j = min(int(begin * RATE), len(x) // 2), min(int(end * RATE), len(x) // 2)
    x[:i] *= np.sin(np.linspace(0, np.pi / 2, i)) ** 2
    x[len(x) - j:] *= np.cos(np.linspace(0, np.pi / 2, j)) ** 2
    return peak(x)


def pile(*parts):
    """(at, samples, gain) one over the other."""
    out = np.zeros(max(int(a * RATE) + len(x) for a, x, _ in parts) + 1)
    for a, x, g in parts:
        lay(out, x, a, g)
    return out


def press(x, drive=1.6):
    """Holds the peaks, like a tape pushed a little."""
    return np.tanh(drive * peak(x)) / np.tanh(drive)


def endless(key, n, a=0.0, b=None, over=0.5, begin=0.0):
    """n samples of a recording, its end melted into its beginning as often as needed; begin: how far in it starts (s)."""
    x = load(key)[int(a * RATE): int(b * RATE) if b else None].copy()
    k, skip = int(over * RATE), int(begin * RATE)
    x[:k] *= np.sqrt(np.linspace(0, 1, k))
    x[-k:] *= np.sqrt(np.linspace(1, 0, k))
    out, at = np.zeros(skip + k + n + len(x)), 0
    while at < skip + k + n:
        out[at:at + len(x)] += x
        at += len(x) - k
    return out[skip + k: skip + k + n]


def loop(x, over=0.6):
    """Its end melts into its beginning: it can be played for ever."""
    k = int(over * RATE)
    up = np.sqrt(np.linspace(0, 1, k))
    y = x[:-k].copy()
    y[:k] = x[:k] * up + x[-k:] * up[::-1]
    return y


def summit(x):
    """When a sound is at its strongest (s)."""
    return float(np.argmax(uniform_filter1d(x ** 2, int(0.05 * RATE)))) / RATE


# ------------------------------------------------------------ the place, the mix ---
def dunes(name="dunes", seconds=2.8):
    """The answer of the desert: a few dunes that send the sound back, late and dull, and a long soft tail."""
    r = rng(name)
    t = clock(seconds)
    out = np.zeros((len(t), 2))
    for side in (0, 1):
        tail = band(r.normal(0, 1, len(t)), 120, 2200) * np.exp(-t / 0.55) * np.clip((t - 0.03) / 0.09, 0, 1)
        tail += 0.6 * band(r.normal(0, 1, len(t)), 90, 700) * np.exp(-t / 1.0) * np.clip(t / 0.2, 0, 1)
        x = 0.028 * tail
        for at, g, hi in ((0.147, 0.30, 2600), (0.263, 0.24, 1900), (0.418, 0.22, 1500), (0.655, 0.15, 1100), (0.93, 0.10, 800)):
            k = np.zeros(len(t))
            m = int((at + r.uniform(-0.02, 0.02)) * RATE)
            w = int(0.012 * RATE)
            k[m:m + w] = r.normal(0, 1, w) * np.hanning(w)
            k = band(k, 100, hi)
            x += g * k / max(math.sqrt((k ** 2).sum()), 1e-9) * r.uniform(0.7, 1.0)
        out[:, side] = x
    return out


def heard(x, X, where, ref=14.0, soften=1.0):
    """A sound carried by something that moves, heard from the camera. X: times; where: (to the right, ahead, up) in metres at these times."""
    t = np.arange(len(x)) / RATE
    P = np.stack([np.interp(t, X, where[:, k]) for k in range(3)], 1)
    d = np.sqrt((P ** 2).sum(1) + 1.5)
    late = (d - d.min()) / 343.0
    y = np.interp(t - late, t, x, left=0.0)                                              # the pitch bends by itself
    g = (ref / np.maximum(d, 2.5)) ** 0.85
    dull = [y, band(y, None, 6500), band(y, None, 2600), band(y, None, 1100)]
    k = np.clip(np.log2(np.maximum(d * soften, 1) / 9), 0, 2.999)
    i = k.astype(int)
    y = np.choose(i, dull) * (1 - (k - i)) + np.choose(np.minimum(i + 1, 3), dull) * (k - i)
    pan = np.clip(1.25 * P[:, 0] / d, -0.92, 0.92)
    a = (pan + 1) * math.pi / 4
    lag = 0.00032 * pan                                                                   # one ear, then the other
    L, R = np.interp(t - np.maximum(lag, 0), t, y), np.interp(t - np.maximum(-lag, 0), t, y)
    return np.stack([L * np.cos(a) * g, R * np.sin(a) * g], 1) * 1.414


class Tape:
    """dry: what is near; wet: what goes to the dunes."""

    def __init__(self, seconds):
        n = int(seconds * RATE)
        self.dry, self.wet, self.bed = np.zeros((n, 2)), np.zeros((n, 2)), np.zeros((n, 2))

    def lay(self, x, at, gain=1.0, side=0.0, wet=0.25, bed=False):
        if x.ndim == 1:
            a = (side + 1) * math.pi / 4
            x = np.stack([x * math.cos(a), x * math.sin(a)], 1) * 1.414
        lay(self.bed if bed else self.dry, x, at, gain)
        if wet:
            lay(self.wet, x, at, gain * wet)

    def mixed(self):
        ir = dunes()
        w = np.stack([signal.fftconvolve(self.wet[:, k], ir[:, k])[: len(self.wet)] for k in (0, 1)], 1)
        loud = np.abs(self.dry).max(1)
        loud = maximum_filter1d(loud, int(0.05 * RATE), origin=-int(0.02 * RATE))
        loud = uniform_filter1d(loud, int(0.09 * RATE))
        bow = 1 / (1 + (loud / 0.16) ** 1.2)                                               # down to a quarter under the great blows
        return self.dry + 1.6 * w + self.bed * np.maximum(bow, 0.22)[:, None]


def master(x, loud=-15.5):
    """Each third of the picture held on its own, then one limiter that sees the peaks coming."""
    x = band(x, 22)
    parts = [band(x, None, 160, 2), band(x, 160, 2600, 1), band(x, 2600, None, 2)]
    out = np.zeros_like(x)
    for p, thr, ratio in zip(parts, (0.22, 0.20, 0.10), (2.0, 1.5, 1.6)):
        e = np.sqrt(signal.sosfiltfilt(signal.butter(1, 7, "lowpass", fs=RATE, output="sos"), (p ** 2).mean(1)).clip(1e-12))
        out += p * np.minimum(1.0, (e / thr) ** (1 / ratio - 1))[:, None]
    n = int(0.4 * RATE)
    rms = np.sqrt(uniform_filter1d((out ** 2).mean(1), n).clip(1e-12))
    gate = rms > 0.1 * rms.max()
    out *= 10 ** (loud / 20) / math.sqrt(float((rms[gate] ** 2).mean()))
    out = np.where(np.abs(out) > 0.5, np.sign(out) * (0.5 + 0.6 * np.tanh((np.abs(out) - 0.5) / 0.6)), out)
    top = np.abs(out).max(1)
    w = int(0.004 * RATE)
    g = np.minimum(1.0, 0.89 / np.maximum(maximum_filter1d(top, 2 * w + 1), 1e-9))
    return out * uniform_filter1d(g, w)[:, None]


def credits(used=None):
    """Who recorded what, for the recordings named."""
    return "\n".join("- `%s` : %s. %s, %s, %s" % (k, s["what"], s["who"], s["rights"], s["page"]) for k, s in SOURCES.items() if used is None or k in used)


def write(path, x):
    x = x if x.ndim == 2 else x[:, None]
    with wave.open(str(path), "wb") as w:
        w.setnchannels(x.shape[1])
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes((np.clip(x, -1, 1) * 32767).astype("<i2").tobytes())
