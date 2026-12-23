"""The sound of the ornithopter's start-up, computed part by part from the score of the film (lib/startup.py, lib/thopter_sound.py).

    python production/blender/scripts/make_ornithopter_sound.py                 # everything
    python production/blender/scripts/make_ornithopter_sound.py eyes jets       # only these parts, then the mix again
    option: --mix (only the mix, from the parts already on the disk)

cache/sound/parts/NAME.wav   each part alone, as if we stood beside it: the hull that wakes, the eyes, the lamps, the pumps, the locks, the wings that
                             open, the igniters, the jets, the turbines, the wing beat, the legs, the departure, sand and wind
cache/sound/takeoff.wav      all of it, heard from the camera of the film (48 kHz, stereo)
The sounds themselves are in lib/thopter_voice.py; the video that served as their model was measured, none of it is in here: no
sample, no library, no film. The film takes takeoff.wav by itself when it is assembled.
"""
from __future__ import annotations

import argparse
import sys
import time
from concurrent.futures import ProcessPoolExecutor, as_completed
from pathlib import Path

import numpy as np
from scipy.io import wavfile

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]
import thopter_sound as V  # noqa: E402

OUT = HERE.parent / "cache" / "sound"


def write(file, x):
    """16 bits, with the noise that keeps the quiet ends clean."""
    d = np.random.default_rng(1).random((2, *x.shape)).astype(np.float32)
    file.parent.mkdir(parents=True, exist_ok=True)
    wavfile.write(file, V.RATE, np.int16(np.clip(np.round(x * 32766 + d[0] - d[1]), -32768, 32767)))


def file(name):
    return OUT / "parts" / f"{name}.npy"


def make(name):
    x = V.stems([name])[name].astype(np.float32)
    file(name).parent.mkdir(parents=True, exist_ok=True)
    np.save(file(name), x)
    write(file(name).with_suffix(".wav"), x * V.LEVEL[name] / max(1.0, np.abs(x * V.LEVEL[name]).max() / 0.89))
    return name


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("parts", nargs="*", choices=[*V.PARTS, []])
    ap.add_argument("--mix", action="store_true")
    a = ap.parse_args()
    t0 = time.time()
    with ProcessPoolExecutor(4) as pool:                                # the parts do not depend on each other
        for job in as_completed([pool.submit(make, n) for n in (() if a.mix else a.parts or V.PARTS)]):
            print(f"{job.result()}: {time.time() - t0:.0f} s", flush=True)
    y = V.mix({n: np.load(file(n)).astype(float) for n in V.PARTS})
    write(OUT / "takeoff.wav", y)
    print(f"takeoff.wav: {len(y) / V.RATE:.1f} s, peak {20 * np.log10(np.abs(y).max()):.1f} dB, {time.time() - t0:.0f} s")
