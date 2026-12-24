"""Hands the sandworm over to the website.

    python production/blender/scripts/export_sandworm.py --out DIR
    node production/blender/scripts/pack_sandworm.mjs DIR [where the .glb go]

Written to DIR: worm.json (meshes, skeleton, movements) and worm.bin, for a computer and for a phone, and the pictures of the hide
(rings_*.png, head_*.png). lib/worm_light.py says how the worm is made light. No scene is opened,
but the `bpy` module is needed: the volumes are those of lib/worm_body.
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent / "lib"))
import worm_light as L  # noqa: E402
import worm_plan as W  # noqa: E402

# how many points round the body and along a ring, near the head and near the tail; the head; the teeth
KINDS = {
    "computer": dict(columns=lambda s: (126, 7) if s < 235 else (63, 5), head=(12, 36), teeth=dict()),
    "phone": dict(columns=lambda s: (60, 5) if s < 235 else (30, 4), head=(4, 15), teeth=dict(great=(0, 0.33, 0.68, 1.0), middle=(0, 0.5, 1.0), sides=4, rows_=8)),
}
PARTS = {"Worm_Front": (0.0, 120.0), "Worm_Middle": (120.0, 240.0), "Worm_Tail": (240.0, W.LENGTH)}
PICTURE = 2048


def srgb(c):
    return np.where(c < 0.0031308, 12.92 * c, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)


def write(path, *channels):
    Image.fromarray(np.clip(np.dstack(channels) * 255 + 0.5, 0, 255).astype(np.uint8).squeeze()).save(path, compress_level=3)


def sand_kept(keeps):
    """-0.5 .. 1.0 as 0 .. 1, for the fourth channel of the colours."""
    return np.clip((keeps + 0.5) / 1.5, 0, 1)


def pictures(out):
    high = PICTURE // L.STRIPS
    strips = []
    for j in range(L.STRIPS):
        strips.append(L.Strip(j, PICTURE, high))
        print("ring %d of %d drawn" % (j + 1, L.STRIPS), flush=True)
    fill = lambda a: np.concatenate([a, np.repeat(a[-1:], PICTURE - len(a), 0)])                      # the few rows left under the last strip
    of = lambda k: fill(np.concatenate([getattr(s, k) for s in strips]))
    write(out / "rings_colour.png", srgb(of("colour")), sand_kept(of("keeps")))
    write(out / "rings_normal.png", of("normal") * 0.5 + 0.5)
    write(out / "rings_rough.png", of("open"), of("rough"), of("front"))
    h = L.head_picture(PICTURE, PICTURE)
    write(out / "head_colour.png", srgb(h["colour"]), sand_kept(h["keeps"]))
    write(out / "head_normal.png", h["normal"] * 0.5 + 0.5)
    write(out / "head_rough.png", h["open"], h["rough"], np.zeros_like(h["rough"]))
    write(out / "head_embers.png", np.repeat(srgb(h["embers"])[..., None], 3, 2))
    print("head drawn", flush=True)
    return strips


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--out", required=True)
    out, t0 = Path(ap.parse_args().out), time.time()
    out.mkdir(parents=True, exist_ok=True)
    strips = pictures(out)
    share = (PICTURE // L.STRIPS) * L.STRIPS / PICTURE
    file, at, meta = open(out / "worm.bin", "wb"), 0, dict(kinds={}, bones=(-L.BONES * W.SCALE).tolist(), clips={})

    def put(a, kind=np.float32):
        nonlocal at
        a = np.ascontiguousarray(a, kind)
        file.write(a.tobytes())
        at += a.nbytes
        return [at - a.nbytes, a.size]

    for name, k in KINDS.items():
        meshes = {}
        for part, (a, b) in PARTS.items():
            m = L.body(strips, k["columns"], a, b)
            m["uv"][:, 1] *= share
            meshes[part] = m
        meshes["Worm_Head"], meshes["Worm_Teeth"] = L.head(*k["head"]), L.teeth(**k["teeth"])
        meta["kinds"][name] = {}
        for part, m in meshes.items():
            assert m["index"].max() < len(m["position"]) and np.isfinite(m["position"]).all()
            meta["kinds"][name][part] = dict(points=len(m["position"]), triangles=len(m["index"]) // 3, index=put(m["index"], np.uint32), joints=put(m["joints"], np.uint8), weights=put(m["weights"]),
                                             **{q: put(m[q]) for q in ("position", "normal", "tangent", "uv", "colour") if q in m}, shapes=[{q: put(v) for q, v in s.items()} for s in m.get("shapes", [])])
        print(name, {p: m["triangles"] for p, m in meta["kinds"][name].items()}, "together %d triangles" % sum(m["triangles"] for m in meta["kinds"][name].values()), flush=True)
    for name, (t, p, q, m) in L.clips().items():
        meta["clips"][name] = dict(time=put(t), place=put(p.transpose(1, 0, 2)), turn=put(q.transpose(1, 0, 2)), mouth=put(m))
    file.close()
    (out / "worm.json").write_text(json.dumps(meta))
    print("written to %s in %.0f s" % (out, time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
