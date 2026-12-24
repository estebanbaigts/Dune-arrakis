"""From light to film: the tone curve of the Blender scenes read as a table, a halo round what is bright, hot air that trembles far away, grain."""
from __future__ import annotations

import subprocess
from pathlib import Path

import numba as nb
import numpy as np
from scipy.ndimage import gaussian_filter, zoom

N, LOW, HIGH = 113, -6.0, 8.0                         # points of the table on each side, and the stops it covers


def table(look, file):
    """What Blender's view makes of every colour, once and for all."""
    if Path(file).exists():
        return np.load(file)
    import bpy
    s = bpy.context.scene
    v = s.view_settings
    v.view_transform, v.look, v.exposure, v.gamma = look["view"], look["look"], look["exposure"], look["gamma"]
    q = 2.0 ** np.linspace(LOW, HIGH, N)
    r, g, b = np.meshgrid(q, q, q, indexing="ij")
    px = np.stack([r, g, b, np.ones_like(r)], -1).reshape(N, N * N, 4).astype(np.float32)
    im = bpy.data.images.new("Every Colour", N * N, N, alpha=True, float_buffer=True)
    im.pixels.foreach_set(px.ravel())
    im.update()
    o = s.render.image_settings
    o.file_format, o.color_mode, o.color_depth = "PNG", "RGB", "16"
    tmp = str(file) + ".png"
    im.save_render(tmp, scene=s)
    back = bpy.data.images.load(tmp)
    back.colorspace_settings.name = "Non-Color"
    out = np.empty(N * N * N * 4, np.float32)
    back.pixels.foreach_get(out)
    out = out.reshape(N, N, N, 4)[..., :3].copy()
    np.save(file, out)
    Path(tmp).unlink()
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _toned(px, T):
    h, w, _ = px.shape
    out = np.empty((h, w, 3), np.float32)
    k = (N - 1) / (HIGH - LOW)
    for i in nb.prange(h):
        for j in range(w):
            q = [0, 0, 0]
            f = [0.0, 0.0, 0.0]
            for c in range(3):
                v = min(max((np.log2(max(px[i, j, c], 1e-6)) - LOW) * k, 0.0), N - 1.001)
                q[c] = int(v)
                f[c] = v - q[c]
            for c in range(3):
                s = 0.0
                for b in range(8):
                    s += T[q[0] + (b & 1), q[1] + ((b >> 1) & 1), q[2] + (b >> 2), c] * (f[0] if b & 1 else 1 - f[0]) * (f[1] if b & 2 else 1 - f[1]) * (f[2] if b & 4 else 1 - f[2])
                out[i, j, c] = s
    return out


@nb.njit(parallel=True, fastmath=True, cache=True)
def _shifted(px, dx, dy):
    h, w, _ = px.shape
    out = np.empty_like(px)
    for i in nb.prange(h):
        for j in range(w):
            y, x = min(max(i + dy[i, j], 0.0), h - 1.001), min(max(j + dx[i, j], 0.0), w - 1.001)
            a, b = int(y), int(x)
            f, g = y - a, x - b
            for c in range(3):
                out[i, j, c] = (px[a, b, c] * (1 - g) + px[a, b + 1, c] * g) * (1 - f) + (px[a + 1, b, c] * (1 - g) + px[a + 1, b + 1, c] * g) * f
    return out


def heat(px, far, up, t, seed=3):
    """The air near the ground trembles. far: metres; up: how high above the plain is what each pixel shows."""
    h, w = far.shape
    k = 1080 / h
    amount = 1.05 / k * np.clip((np.minimum(far, 5200) - 700) / 2600, 0, 1) * np.exp(-np.clip(up, 0, None) / 95.0)
    amount = gaussian_filter(amount, 3 / k)
    g = np.random.default_rng(seed)
    y, x = np.meshgrid(np.arange(h) * k, np.arange(w) * k, indexing="ij")
    dx, dy = np.zeros((h, w)), np.zeros((h, w))
    for _ in range(9):                                                                 # flat ripples that climb
        a, b, c, p = g.normal(0, 0.030), g.uniform(0.10, 0.42), g.uniform(5, 13), g.uniform(0, 6.3)
        s = np.sin(a * x + b * y + c * t + p + 1.4 * np.sin(0.013 * x * g.uniform(0.6, 1.6) + p))
        dy += s
        dx += 0.6 * np.roll(s, 7, 1)
    return _shifted(px, (dx * amount / 3).astype(np.float32), (dy * amount / 3).astype(np.float32))


def halo(px, much=0.075):
    """Light that spreads in the lens: three sizes."""
    h, w, _ = px.shape
    small = px[: h // 4 * 4, : w // 4 * 4].reshape(h // 4, 4, w // 4, 4, 3).mean((1, 3))
    small = np.minimum(small, 60.0)
    glow = sum(k * gaussian_filter(small, (s * h / 1080, s * h / 1080, 0), mode="nearest") for k, s in ((0.5, 3.0), (0.3, 11.0), (0.2, 42.0)))
    return px * (1 - much) + much * zoom(glow, (h / glow.shape[0], w / glow.shape[1], 1), order=1, mode="nearest", grid_mode=True)


def print_(px, T, frame, grain=0.0055, contrast=0.22):
    """Scene light to 8 bits."""
    h, w, _ = px.shape
    out = _toned(halo(np.nan_to_num(px, nan=0.0, posinf=1e4)).astype(np.float32), T)
    s = out * out * (3 - 2 * out)
    out = out * (1 - contrast) + s * contrast
    y, x = np.meshgrid(np.linspace(-1, 1, h), np.linspace(-1, 1, w), indexing="ij")
    out = out * (1 - 0.13 * np.clip(0.55 * x * x + 0.45 * y * y - 0.15, 0, 1) ** 1.3)[..., None]
    g = np.random.default_rng(1000 + frame)
    n = gaussian_filter(g.normal(0, 1, (h, w)), 0.62) / 0.45
    out = out + (grain * n * (0.35 + 0.65 * np.sqrt(np.clip(1 - np.abs(2 * out.mean(-1) - 0.9), 0, 1))))[..., None]
    return np.clip(np.round(out * 255 + g.random((h, w, 3)) - 0.5), 0, 255).astype(np.uint8)


class Reel:
    """Frames, one after the other, into a film that plays everywhere."""

    def __init__(self, file, size, fps=24, crf=16):
        self.file = Path(file)
        self.p = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", "%dx%d" % size, "-r", str(fps), "-i", "-", "-vf",
                                   "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709",
                                   "-c:v", "libx264", "-preset", "slow", "-tune", "grain", "-crf", str(crf), "-movflags", "+faststart", str(file)], stdin=subprocess.PIPE)

    def add(self, px):
        self.p.stdin.write(px.tobytes())

    def close(self, sound=None):
        """sound: a .wav file that goes with it."""
        self.p.stdin.close()
        code = self.p.wait()
        if sound and not code:
            mute = self.file.with_name("_mute_" + self.file.name)
            self.file.rename(mute)
            code = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(mute), "-i", str(sound), "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", str(self.file)]).returncode
            mute.unlink()
        return code
