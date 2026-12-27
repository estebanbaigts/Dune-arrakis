"""Real recordings, and what it takes to make something of them: cut, slow or quicken, pile up, place around the listener, mix.

Everything is free of rights: CC0 (Freesound, through the FSD50K collection) or public domain (US National Park Service).
SOURCES says where each one comes from; `fetch()` brings back those that are missing into cache/sounds. No sound is computed here,
only where it is heard from and the echo the dunes send back."""
from __future__ import annotations

import json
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
BIG = "https://datasets-server.huggingface.co/rows?dataset=benjamin-paine%%2Ffreesound-laion-640k&config=default&split=%s&offset=%d&length=1"
CC0, PD = "CC0 1.0", "domaine public (National Park Service)"


def _f(n, who, what, part="dev"):
    return dict(url=FSD % (part, n), page="https://freesound.org/s/%d/" % n, who=who, what=what, rights=CC0)


def _n(where, name, what):
    return dict(url=NPS % (where, name), page="https://www.nps.gov/subjects/sound/", who="National Park Service", what=what, rights=PD)


def _b(n, part, row, who, what):
    return dict(row=(part, row, n), page="https://freesound.org/s/%d/" % n, who=who, what=what, rights=CC0)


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
    viper=_b(322178, "train", 104134, "ikbenraar", "F-16 belge : démarrage, ralenti, arrêt"),
    takeoff=_f(276291, "Sandermotions", "F-16 qui décolle de la base de Leeuwarden"),
    hovercraft=_b(162251, "train", 15984, "qubodup", "aéroglisseur de débarquement LCAC (marine américaine)"),
    low=_b(187298, "test", 119, "qubodup", "gros avion qui passe au ras du sol"),
    hornet=_b(203546, "train", 142837, "Pack489", "F-18 Super Hornet au-dessus de la foule, Dayton 2009"),
    equalizer=_b(67558, "test", 41079, "qubodup", "canon d'avion GAU-12 de 25 mm, une rafale (armée américaine)"),
    volts=_b(499690, "train", 42765, "Kinoton", "arcs à haute tension dans une grande halle"),
    strike=_b(242048, "train", 410399, "Turrus", "la foudre qui tombe tout près"),
    abrams=_b(542582, "train", 192082, "adr1911", "turbine à gaz d'un char M1A1 Abrams qui démarre"),
    antonov=_b(436573, "train", 126379, "Sonicwave32", "Antonov An-124 qui décolle, tout près"),
    b52=_b(437931, "train", 348993, "craigsmith", "bombardier B-52 qui passe très près (sonothèque de l'USC)"),
    lightning=_f(162439, "qubodup", "F-35B qui se pose à la verticale (armée américaine)"),
    bench=_b(534856, "train", 42416, "m_cel", "réacteur au banc d'essai"),
    waterjet=_b(477132, "train", 162529, "mycompasstv", "propulsion à réaction d'un ferry, 5600 chevaux"),
    gear=_b(425273, "train", 349370, "77Pacer", "train d'atterrissage d'un avion"),
    forklift=_b(221925, "train", 152882, "peridactyloptrix", "vérins hydrauliques d'un chariot élévateur industriel"),
    slide=_b(525023, "train", 127534, "bruno.auzet", "énorme porte coulissante en métal"),
    bunker=_b(452780, "train", 129858, "ALEFF-ATMOS", "porte blindée d'un bunker de la défense civile"),
    cranerun=_f(340633, "mickyman5000", "pont roulant d'usine qui avance"),
    cranestop=_f(340632, "mickyman5000", "pont roulant d'usine qui bute"),
    buzzer=_b(450130, "train", 446801, "kyles", "alarme d'un atelier industriel"),
    ships=_b(353435, "test", 33122, "ckater", "cornes de grands navires, port de Hambourg"),
    phalanx=_b(163119, "train", 163388, "qubodup", "canon antiaérien Phalanx de 20 mm (marine américaine)"),
    tankgun=_b(67526, "train", 46585, "qubodup", "canon de char XM360 de 120 mm (armée américaine)"),
    submarine=_b(438726, "train", 94241, "craigsmith", "salle des machines d'un sous-marin (sonothèque de l'USC)"),
    container=_b(569409, "train", 104903, "Sheyvan", "conteneur de métal qu'on frappe"),
    harley=_b(436532, "test", 7470, "KVProds", "Harley-Davidson qui démarre"),
    panigale=_b(584116, "train", 307497, "rsn267", "Ducati Panigale V4 : ralenti et coups de gaz"),
    greenlight=_b(566586, "test", 46352, "TRP", "moto qui bondit quand le feu passe au vert, Toronto"),
    onboard=_b(450020, "train", 259431, "kyles", "moto de cross lancée, le micro sur le pilote"),
    ramp=_b(450039, "train", 208605, "kyles", "moto de cross qui passe et saute une bosse de terre"),
    motocross=_b(450025, "train", 403079, "kyles", "moto de cross qui passe à fond"),
    m60=_b(538302, "train", 142099, "FranklinRook1984", "mitrailleuse M60, une longue rafale"),
    honda=_b(202809, "train", 414072, "bone666138", "Honda XL250S de 1981 : coups de gaz, ralenti, puis on coupe"),
    oldprop=_b(479523, "train", 136738, "craigsmith", "vieil avion à hélice qui tousse et démarre (sonothèque de l'USC)"),
    lightplane=_b(437751, "test", 22818, "craigsmith", "avion léger qui décolle (sonothèque de l'USC)"),
    steady=_b(437753, "train", 119773, "craigsmith", "avion léger en vol régulier (sonothèque de l'USC)"),
    overhead=_b(251971, "train", 111180, "cliftonmcarlson", "avion à hélice qui passe au-dessus"),
    dash8=_b(450147, "train", 73707, "kyles", "avion à hélices Dash 8 qui arrive et coupe ses moteurs"),
    sled=_b(450847, "train", 382275, "kyles", "traîneau inuit tiré sur la neige"),
    iceskates=_b(593623, "train", 430901, "Rehanjo", "patins à glace, coup après coup"),
    turret=_b(183656, "train", 166115, "qubodup", "mitrailleuse de calibre .50 montée sur un véhicule, rafales (armée américaine)"),
    rally=_b(385934, "train", 268816, "Pól", "voiture de rallye qui freine sur les graviers"),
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


def _ask(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=60)


def _where(source):
    """The address of a recording; in the great collection it changes every day and has to be asked for."""
    if "url" in source:
        return source["url"]
    part, row, n = source["row"]
    with _ask(BIG % (part, row)) as r:
        found = json.load(r)["rows"][0]["row"]
    if found["freesound_id"] != n or found["license"] not in (0, "CC0-1.0"):
        raise LookupError("recording %d is no longer at row %d" % (n, row))
    return found["audio"][0]["src"]


def fetch(keys=None):
    STORE.mkdir(parents=True, exist_ok=True)
    for k in keys or SOURCES:
        out = STORE / (k + ".wav")
        if out.exists():
            continue
        raw = STORE / (k + ".raw")
        for again in range(5):
            try:
                with _ask(_where(SOURCES[k])) as r:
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
        loud = uniform_filter1d(loud, int(0.09 * RATE)).clip(0)                              # the running mean can round to just under zero
        bow = 1 / (1 + (loud / 0.16) ** 1.2)                                               # down to a quarter under the great blows
        return self.dry + 1.6 * w + self.bed * np.maximum(bow, 0.22)[:, None]


def master(x, loud=-15.5, hold=1.0):
    """Each third of the picture held on its own (hold: how firmly, 0 = left as it was), then one limiter that sees the peaks coming."""
    x = band(x, 22)
    parts = [band(x, None, 160, 2), band(x, 160, 2600, 1), band(x, 2600, None, 2)]
    out = np.zeros_like(x)
    for p, thr, ratio in zip(parts, (0.22, 0.20, 0.10), (1 + hold, 1 + 0.5 * hold, 1 + 0.6 * hold)):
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


def across(x, wide=0.75, pace=1.2):
    """It goes from the left to the right, and is in front of you when it is loudest."""
    p = wide * np.tanh((np.arange(len(x)) / RATE - summit(x)) / pace)
    a = (p + 1) * math.pi / 4
    return np.stack([x * np.cos(a), x * np.sin(a)], 1) * 1.414


def reel(story, gap=0.45):
    """One sound after the other, to judge them: story = [(samples, loudness in dB, what it does, what was recorded)]. Gives the samples and [(seconds, what it does, what was recorded)]."""
    out, said, at = [], [], 0.0
    for x, loud, does, was in story:
        x = x if x.ndim == 2 else np.stack([x, x], 1)
        T = Tape(len(x) / RATE + 0.9)
        T.lay(x, 0, 1.0, wet=0.10)
        y = band(T.dry + 1.6 * np.stack([signal.fftconvolve(T.wet[:, k], dunes()[:, k])[: len(T.wet)] for k in (0, 1)], 1), 26)
        p = np.sort(uniform_filter1d((y ** 2).mean(1), int(0.3 * RATE)).clip(0))[-max(int(0.25 * len(x)), RATE // 4):]
        y *= 10 ** (loud / 20) / math.sqrt(float(p.mean()))
        said.append((at, does, was))
        out += [y, np.zeros((int(gap * RATE), 2))]
        at += len(y) / RATE + gap
    x = np.concatenate(out)
    x = np.where(np.abs(x) > 0.5, np.sign(x) * (0.5 + 0.6 * np.tanh((np.abs(x) - 0.5) / 0.6)), x)
    w = int(0.004 * RATE)
    g = np.minimum(1.0, 0.89 / np.maximum(maximum_filter1d(np.abs(x).max(1), 2 * w + 1), 1e-9))
    return x * uniform_filter1d(g, w)[:, None], said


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
