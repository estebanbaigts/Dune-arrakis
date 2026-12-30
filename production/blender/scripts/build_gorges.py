"""The Twin Walls in Blender.

    python build_gorges.py --shot mouth [--res 1600x900] [--samples 48] [--out file.png]

The rock and the sand come from simulate_gorges.py; the stone, the desert and the blocks are built as for the Rampart (build_rampart.py).
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402

import build_rampart as BR  # noqa: E402
import gorges as G  # noqa: E402

CACHE = BR.CACHE = HERE.parent / "cache" / "gorges"
# the low sun the game was drawn in, seen from here: it looks into the crack
SUN = dict(name="arrakis", az=209.2, el=8.9, exposure=-0.55, vis=11000)
# between the walls the sun does not light the dust of the air: far less of it is seen
SHADE, DEEP = dict(SUN, exposure=1.55, vis=42000), dict(SUN, exposure=2.4, vis=42000)
at = lambda u, v, z: (*G.ground(u, v), z)
# eye, at: metres across the crack, along it, up; eye[2] above the sand there when `stand`; ride: the Lame, where it stands and which way it looks
SHOTS = dict(
    far=dict(eye=at(-760, -4400, 95), at=at(60, -1500, 300), lens=30, light=SUN, stand=True),
    mouth=dict(eye=at(-70, -2900, 3), at=at(20, -1500, 330), lens=18, light=SUN, stand=True, ride=(*G.ground(-48, -2868), -24)),
    stuck=dict(eye=at(-14, -740, 2.6), at=at(4, -262, 285), lens=19, light=SHADE, stand=True, ride=(*G.ground(-6, -712), -20)),
    slab=dict(eye=at(-50, 372, 3), at=at(-46, 900, 185), lens=16, light=DEEP, stand=True, ride=(*G.ground(-38, 402), -40)),
    blade=dict(eye=at(12, 1500, 3), at=at(-4, 2260, 230), lens=20, light=DEEP, stand=True),
    fall=dict(eye=at(-150, 520, 2.6), at=at(195, 770, 290), lens=19, light=dict(SHADE, exposure=2.0), stand=True, ride=(*G.ground(-128, 548), -75)),
    near=dict(eye=at(104, 184, 2.2), at=at(152, 240, 15), lens=24, light=dict(DEEP, exposure=4.1), stand=True, ride=(*G.ground(119, 206), -60)),
    air=dict(eye=at(-1500, -4000, 2300), at=at(80, -350, 100), lens=25, light=dict(SUN, vis=16000)),
    flank=dict(eye=at(-2900, -900, 40), at=at(-500, 0, 330), lens=22, light=SUN, stand=True),
)


def falls(col, root):
    """The sand that pours from the lip on the right: thin sheets, seen through where little of it falls."""
    import bpy
    mat = bpy.data.materials.new("MAT_Falling_Sand")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    n = lambda kind, **k: [q := nt.nodes.new("ShaderNode" + kind), [setattr(q, a, v) for a, v in k.items()]][0]
    link = lambda a, i, b, j: nt.links.new(a.outputs[i], b.inputs[j])

    def ranged(a, i, *v):
        q = n("MapRange", interpolation_type="SMOOTHSTEP")
        for k, w in enumerate(v):
            q.inputs[k + 1].default_value = w
        link(a, i, q, 0)
        return q

    def times(a, i, b, j):
        q = n("Math", operation="MULTIPLY")
        link(a, i, q, 0), link(b, j, q, 1)
        return q
    told, sep = n("Attribute", attribute_name="told"), n("SeparateColor")
    link(told, "Color", sep, 0)
    amount = None
    for across, down, lo, hi, least in ((1.4, 30.0, 0.28, 0.54, 0.12), (0.22, 5.0, 0.30, 0.66, 0.6), (6.0, 70.0, 0.28, 0.58, 0.35)):
        at, noise = n("CombineXYZ"), n("TexNoise")
        for k, by in ((0, across), (1, down)):
            q = n("Math", operation="DIVIDE")
            q.inputs[1].default_value = by
            link(sep, k, q, 0), link(q, 0, at, k)
        noise.inputs["Scale"].default_value, noise.inputs["Detail"].default_value = 1.0, 3.0
        link(at, 0, noise, "Vector")
        r = ranged(noise, "Factor", lo, hi, least, 1.0)
        amount = r if amount is None else times(amount, 0, r, 0)
    side = n("Math", operation="ABSOLUTE")
    link(sep, 2, side, 0)
    amount = times(amount, 0, ranged(side, 0, 1.0, 0.25, 0.0, 1.0), 0)
    amount = times(amount, 0, told, "Alpha")
    lit, through, both, clear, mix, out = n("BsdfDiffuse"), n("BsdfTranslucent"), n("MixShader"), n("BsdfTransparent"), n("MixShader"), n("OutputMaterial")
    mat["sietch"], out.name = True, "Output"                 # the dust of the air lies on it too: see build_sietch.haze
    lit.inputs[0].default_value = through.inputs[0].default_value = (0.80, 0.60, 0.40, 1)
    both.inputs[0].default_value = 0.5
    link(lit, 0, both, 1), link(through, 0, both, 2), link(both, 0, out, 0)
    d = np.load(CACHE / "falls.npz")
    for i, name in enumerate(sorted(d.files)):
        co, q, told = G.curtains(d[name], i)
        me = bpy.data.meshes.new(name)
        me.from_pydata(co.tolist(), [], q.tolist())
        me.polygons.foreach_set("use_smooth", np.ones(len(q), bool))
        me.attributes.new("told", "FLOAT_COLOR", "POINT").data.foreach_set("color", told.ravel())
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        ob.parent = root
        col.objects.link(ob)

    def thin():
        """Once the dust of the air lies on the grains: it is only seen where there are some."""
        grains = out.inputs[0].links[0].from_socket
        link(amount, 0, mix, 0), link(clear, 0, mix, 1)
        nt.links.new(grains, mix.inputs[2])
        link(mix, 0, out, 0)
    return thin


def main():
    import bpy
    import render_previews as RP
    import sietch_scene as C
    import thopter_desert as D
    from build_sietch import haze
    C.CACHE = CACHE
    ap = argparse.ArgumentParser()
    ap.add_argument("--shot", default="mouth", choices=list(SHOTS))
    ap.add_argument("--res", default="1600x900")
    ap.add_argument("--samples", type=int, default=48)
    ap.add_argument("--detail", type=float, default=2.5)
    ap.add_argument("--out", type=Path, default=Path("gorges.png"))
    a = ap.parse_args()
    t, shot = time.time(), SHOTS[a.shot]
    sc, col, root = BR.desert()
    mat = BR.stone()
    for n in ("crack", "flanks"):
        C.rock_object(n, col, root, mat)["dust_reach"] = 14.0
    BR.blocks(col, root, mat)
    thin = falls(col, root)
    if "ride" in shot:
        BR.ride(col, root, shot["ride"])
    e = np.array(shot["eye"], float)
    if shot.get("stand"):
        e[2] += BR.height(e[0], e[1])
    o = np.array(root.location)
    cam = D.camera("CAM_Gorges", tuple(o + e), tuple(o + shot["at"]), shot["lens"])
    look = dict(shot["light"])
    D.light(cam, detail=a.detail, **look)
    haze(sc, look["vis"])
    thin()
    BR.settings(sc, a.res, a.samples, RP.BASE_EXPOSURE + look["exposure"], a.out)
    print(f"ready in {time.time() - t:.0f} s, {sum(len(q.data.polygons) for q in col.objects if q.type == 'MESH')} faces", flush=True)
    bpy.ops.render.render(write_still=True)
    print(f"done in {time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
