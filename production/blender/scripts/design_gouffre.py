"""The Gouffre, the creature of Ocrane: three shapes in the desert, to choose one.

    python design_gouffre.py solid --shape voute --folder out [--res 1920x1080 --samples 48]     the creature and the desert (Cycles): the sun, the rest, how far
    python design_gouffre.py sand  --shape voute --folder out                                    the sand that pours from it, computed grain by grain, and its light
    python design_gouffre.py print --shape voute --folder out --out picture.png                  from light to film
    python design_gouffre.py look  --shape voute --out picture.png                               a quick picture, without the sand in the air

The shapes: lib/gouffre_shapes. The sand: lib/gouffre_sand. Nothing here comes from a worm, nor from anybody else's film.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent / "lib")]
import numpy as np  # noqa: E402

import gouffre_shapes as G  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CREST = math.radians(-64), 162.5                                # a crest at the edge of the plain: where the picture is taken from, in the axes of the place
PEOPLE = ((36.6, 12.8), (39.4, 14.4), (42.6, 21.0))             # three of them on that crest: degrees to the right of what the camera looks at, metres from it

# turn: where it looks, degrees from the axis of the place (the camera stands at -64); shift, scale: where and how large it stands. sun: its bearing in the same axes, and how high.
# at: what the camera looks at (units, axes of the place); near: how much closer than the crest the camera stands (1: on the crest)
SHOTS = {
    "voute": dict(slides=0.22, turn=-40, shift=(-24, 46), scale=1.0, sun=(72, 19), at=(0, 0, 75), lens=17, vis=20000.0, ember=30.0, air=dict(exposure=-0.75)),
    "herse": dict(turn=-52, shift=(-12, 16), scale=1.0, sun=(66, 22), at=(0, 0, 68), lens=17, vis=20000.0, air=dict(exposure=-0.75)),
    "spire": dict(slides=0.45, turn=-45, shift=(8, 4), scale=1.0, sun=(66, 20), at=(0, 0, 66), lens=17, vis=20000.0, air=dict(exposure=-0.75)),
}


def placed(V, shot):
    """From the axes of the creature to those of the place (units)."""
    a = math.radians(shot["turn"])
    V = np.asarray(V, float) * shot["scale"]
    return np.stack([V[..., 0] * math.cos(a) - V[..., 1] * math.sin(a) + shot["shift"][0], V[..., 0] * math.sin(a) + V[..., 1] * math.cos(a) + shot["shift"][1], V[..., 2]], -1)


def bank(points, cell=0.35, reach=108.0, seed=0):
    """How high it has pushed the sand up (metres), on a square of the plain: higher round what is thick. points: units, axes of the place."""
    from scipy import ndimage as ndi
    n = int(2 * reach / cell)
    near = points[np.abs(points[:, 2]) < 2.0]
    foot = np.zeros((n, n), bool)
    i = ((near[:, :2] + reach) / cell).astype(int)
    i = i[((i >= 0) & (i < n)).all(1)]
    foot[i[:, 1], i[:, 0]] = True
    foot = ndi.binary_fill_holes(ndi.binary_closing(np.pad(foot, 12), iterations=9)[12:-12, 12:-12])
    if not foot.any():
        return np.zeros((n, n), np.float32)
    x = (-reach + np.arange(n) * cell) * 10
    X, Y = np.meshgrid(x, x)
    q = np.stack([X, Y, 0 * X], -1)
    lobes, slope, rough, fine = G.fbm(q, 260.0, 4, 801), G.fbm(q, 130.0, 3, 802), G.fbm(q, 60.0, 6, 804), G.fbm(q, 17.0, 5, 806)
    thick = ndi.distance_transform_edt(foot) * cell * 10
    out, which = ndi.distance_transform_edt(~foot, return_indices=True)
    size = ndi.maximum_filter(thick, int(90 / (cell * 10)))[which[0], which[1]]
    top = np.clip(16 + 0.85 * size, 18, 74) * (0.45 + 1.1 * lobes)
    top = ndi.gaussian_filter(top, 14 / (cell * 10) * 2)
    h = top - 0.50 * out * cell * 10 * (0.65 + 0.7 * slope)
    h = 0.5 * (h + np.sqrt(h * h + 50))
    h = np.maximum(h - 0.8, 0) + (7.0 * (rough - 0.5) + 2.6 * (fine - 0.5)) * G.step(1.0, 16.0, h)
    e = G.step(0, 14, reach - np.maximum(np.abs(X), np.abs(Y)) / 10)
    return (np.maximum(h, 0) * e).astype(np.float32)


# ------------------------------------------------------------------- matter ---
def matter(name, kind, sand):
    import bpy
    from bl_nodes import Tree
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.node_tree.nodes.clear()
    t = Tree(mat.node_tree)
    tint = t.n("ShaderNodeAttribute", "Tint", attribute_name="tint").outputs["Vector"]
    gloss = t.n("ShaderNodeAttribute", "Gloss", attribute_name="gloss").outputs["Fac"]
    rest = t.n("ShaderNodeTexCoord", "Where").outputs["Object"]

    def noise(size, detail, rough=0.6):
        n = t.n("ShaderNodeTexNoise", "Noise %g" % size)
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1 / size, detail, rough
        t.l(rest, (n, "Vector"))
        return n.outputs[0]
    b = t.n("ShaderNodeBsdfPrincipled", "BSDF")
    out = t.n("ShaderNodeOutputMaterial", "Output")
    if kind == "glass":
        t.l(tint, (b, "Base Color"))
        b.inputs["Roughness"].default_value, b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.10, 1.0, 0.03
        t.l(t.vmath("MULTIPLY", tint, (1.0, 0.8, 0.6)), (b, "Emission Color"))
        b.inputs["Emission Strength"].default_value = 30.0
        t.l((b, 0), (out, "Surface"))
        return mat
    broad, fine = noise(130, 9), noise(16, 10, 0.68)
    geo = t.n("ShaderNodeNewGeometry", "Geometry")
    up = t.n("ShaderNodeSeparateXYZ", "Up")
    t.l((geo, "Normal"), (up, 0))
    # cracks, large and small, that wander
    bent = t.vmath("ADD", rest, t.vmath("SCALE", t.vmath("SUBTRACT", t.nodes["Noise 16"].outputs["Color"], (0.5, 0.5, 0.5)), None, label="Wander"))
    t.nodes["Wander"].inputs["Scale"].default_value = 22.0

    def cracks(size, wide):
        n = t.n("ShaderNodeTexVoronoi", "Cracks %g" % size, feature="DISTANCE_TO_EDGE")
        n.inputs["Scale"].default_value = 1 / size
        t.l(bent, (n, "Vector"))
        return t.map_range(n.outputs[0], 0.0, wide, 1.0, 0.0)
    split = t.math("MAXIMUM", t.math("MULTIPLY", cracks(38, 0.10), t.map_range(broad, 0.42, 0.58)), t.math("MULTIPLY", cracks(12, 0.13), 0.55))
    # what the sand and the years have run down its sides
    long = t.vmath("MULTIPLY", rest, (1.0, 1.0, 0.11))
    n = t.n("ShaderNodeTexNoise", "Runs")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1 / 9.0, 7, 0.62
    t.l(long, (n, "Vector"))
    runs = t.map_range(n.outputs[0], 0.36, 0.64, 0.62, 1.35)
    # hollows are dark, edges are worn
    worn = t.map_range(geo.outputs["Pointiness"], 0.505, 0.560, 0.0, 1.0)
    deep = t.map_range(geo.outputs["Pointiness"], 0.440, 0.497, 0.30, 1.0)
    # sand lies on what looks up, in the hollows first
    lies = t.math("ADD", up.outputs["Z"], t.math("ADD", t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 1.4), t.math("MULTIPLY", t.math("SUBTRACT", broad, 0.5), 1.8)))
    dust = t.math("MULTIPLY", t.map_range(lies, 0.55, 1.05), sand, label="Sand")
    shade = t.map_range(t.math("ADD", t.math("MULTIPLY", broad, 0.45), t.math("MULTIPLY", fine, 0.55)), 0.32, 0.68, 0.35, 1.6)
    shade = t.math("MULTIPLY", t.math("MULTIPLY", shade, runs), t.math("MULTIPLY", deep, t.math("SUBTRACT", 1.0, t.math("MULTIPLY", split, 0.78))))
    col = t.vmath("SCALE", tint, None, label="Shaded")
    t.l(shade, t.nodes["Shaded"].inputs["Scale"])
    if kind != "skin":
        col = t.mix_color(t.math("MULTIPLY", worn, 0.55), col, (0.60, 0.54, 0.43, 1), label="Worn")
    col = t.mix_color(dust, col, (0.50, 0.335, 0.19, 1), label="Colour")
    t.l(col, (b, "Base Color"))
    t.l(t.mix_float(dust, t.math("ADD", t.math("SUBTRACT", 0.88, t.math("MULTIPLY", gloss, 0.85)), t.math("MULTIPLY", t.math("SUBTRACT", fine, 0.5), 0.55)), 0.95), (b, "Roughness"))
    b.inputs["Specular IOR Level"].default_value = 0.6
    relief = t.n("ShaderNodeBump", "Relief")
    relief.inputs["Distance"].default_value, relief.inputs["Strength"].default_value = 9.0, 1.0
    t.l(t.math("SUBTRACT", t.math("ADD", fine, t.math("MULTIPLY", noise(4, 8, 0.66), 0.35)), t.math("MULTIPLY", split, 0.45)), (relief, "Height"))
    t.l((relief, 0), (b, "Normal"))
    if kind in ("dark", "flesh"):                                # it is wet, or polished by the sand
        b.inputs["Coat Weight"].default_value, b.inputs["Coat Roughness"].default_value = 0.35, 0.22
    shader = (b, 0)
    if kind == "skin":                                            # the light goes through it
        thin, mix = t.n("ShaderNodeBsdfTranslucent", "Through"), t.n("ShaderNodeMixShader", "Thin")
        lit = t.vmath("SCALE", t.vmath("MULTIPLY", tint, (3.6, 4.2, 3.0)), None, label="Lit")
        t.l(shade, t.nodes["Lit"].inputs["Scale"])
        t.l(lit, (thin, "Color"))
        mix.inputs[0].default_value = 0.62
        t.l((b, 0), mix.inputs[1])
        t.l((thin, 0), mix.inputs[2])
        shader = (mix, 0)
    t.l(shader, (out, "Surface"))
    return mat


def stage(args):
    """The desert, the creature in it, the camera and the light. Returns what the sand needs to know."""
    import bpy
    from mathutils import Vector

    import build_sandworm as Stage
    import sand_shader
    import thopter_desert as D
    import wind_fx
    import worm_ground
    from worm_body import mesh
    shot = dict(SHOTS[args.shape], **json.loads(args.shot))
    scene, col = D.open_desert("GOUFFRE")
    terrain = wind_fx.Terrain(ROOT / "cache" / "erg_hero_height.npy")
    ground = float(terrain.height(*Stage.HOLE))
    parts, more = G.SHAPES[args.shape]()
    mats, points = [], []
    for kind, p in parts.items():
        V, F, C, g = p.all()
        P = placed(V, shot)
        points.append(P)
        mats.append(matter("MAT_Gouffre_" + kind, kind, more["sand"]))
        ob = mesh("Gouffre_" + kind, Stage.world(P, ground) - [*Stage.HOLE, ground], F, mats[-1], col, tint=C, gloss=g)
        ob.location = (*Stage.HOLE, ground)
    points = np.concatenate(points)
    B = bank(points)
    n, reach = len(B), 108.0
    x = -reach + np.arange(n) * 0.35
    q = Stage.world(np.stack([*np.meshgrid(x, x), np.zeros((n, n))], -1), 0.0)
    e = G.step(0, 6, reach - np.maximum(np.abs(x)[:, None], np.abs(x)[None]))
    F = G._quads(n, n, False)[:, ::-1]
    heap = mesh("Sand_Pushed_Up", np.stack([q[..., 0], q[..., 1], terrain.height(q[..., 0], q[..., 1]) + B + 0.45 * e - 0.15], -1).reshape(-1, 3), F, sand_shader.build_erg_sand(), col)
    D._uv(heap)
    away = shot.get("near", 1.0) * CREST[1] * 10
    eye = np.array([*worm_ground.desert(math.cos(CREST[0]) * away, math.sin(CREST[0]) * away), 0.0])
    eye[2] = float(terrain.height(eye[0], eye[1])) + shot.get("up", 1.7)
    at = Stage.world(np.array(shot["at"], float), ground)
    cam = D.camera("CAM_Gouffre", Vector(eye), Vector(at), shot["lens"])
    look = Vector(at - eye).normalized()
    ahead = math.atan2(look.y, look.x)
    for i, (right, away) in enumerate(shot.get("people", PEOPLE)):
        px, py = (float(eye[e] + away * f(ahead - math.radians(right))) for e, f in enumerate((math.cos, math.sin)))
        Stage.person((px, py, float(terrain.height(px, py))), ahead + (0.10, -0.12, 0.2)[i % 3], col, None, i)
    p, power = D.light(cam, "arrakis", az=(236 - shot["sun"][0]) % 360, el=shot["sun"][1], vis=shot["vis"], **shot.get("air", {}))
    haze = scene.world.node_tree.nodes["Dust Radiance"].outputs[0].default_value[:]
    for m in mats:
        D.hazy(m)
        m.node_tree.nodes["Haze Color"].outputs[0].default_value, m.node_tree.nodes["Visibility m"].outputs[0].default_value = haze, p["vis"]
    for (lx, w) in more["lamps"]:                                  # a little light of its own, deep inside
        lamp = bpy.data.objects.new("LAMP_Gouffre", bpy.data.lights.new("LAMP_Gouffre", "POINT"))
        lamp.data.energy, lamp.data.color, lamp.data.shadow_soft_size = w * shot.get("ember", 1.0) * 3.0e6, (1.0, 0.40, 0.10), 14.0
        lamp.location = Stage.world(placed(lx, shot), ground)
        lamp.visible_camera = False
        col.objects.link(lamp)
    r, c = scene.render, scene.cycles
    r.resolution_x, r.resolution_y = (int(v) for v in args.res.split("x"))
    r.resolution_percentage, c.samples, c.use_denoising = 100, args.samples, True
    return scene, cam, dict(shot=shot, points=points, bank=B, ground=ground, haze=list(haze)[:3], vis=p["vis"])


def look(args):
    import bpy

    import render_previews as RP
    t0 = time.time()
    scene, cam, _ = stage(args)
    scene.render.filepath = str(Path(args.out).resolve())
    RP.use_16bit_png(scene)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    bpy.ops.render.render(write_still=True)
    RP.dither_to_8bit(scene.render.filepath)
    print("RENDERED %s in %.0f s" % (args.out, time.time() - t0), flush=True)


def solid(args):
    """The creature and the desert, as light: the sun alone, everything, how far; and all that the sand needs to know."""
    import bpy
    from mathutils import Vector

    import worm_film as F
    t0, folder = time.time(), Path(args.folder).resolve()
    folder.mkdir(parents=True, exist_ok=True)
    scene, cam, told = stage(args)
    scene.cycles.transmission_bounces, scene.cycles.max_bounces = 3, 5
    F.passes(scene, folder)
    v, sun, m = scene.view_settings, bpy.data.objects["SUN_Arrakis"], cam.matrix_world
    (folder / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma)))
    file = folder / (args.shape + ".exr")
    file.unlink(missing_ok=True)
    print("ready %.0f s" % (time.time() - t0), flush=True)
    F.render(scene, file)
    m = cam.matrix_world
    (folder / (args.shape + ".json")).write_text(json.dumps(dict(eye=list(m.translation), axes=[list(q) for q in m.to_3x3()], lens=told["shot"]["lens"], ground=told["ground"], haze=told["haze"], vis=told["vis"],
                                                                 to_sun=list(sun.matrix_world.to_3x3() @ Vector((0, 0, 1))), power=sun.data.energy, colour=list(sun.data.color), shot=told["shot"])))
    print("SOLID %s %.0f s" % (args.shape, time.time() - t0), flush=True)


def fallen(args):
    """The sand of this shape, some seconds after it stood up. Kept in the folder: the light can be changed without computing it again."""
    import pickle

    import gouffre_sand as S
    shot, t0 = dict(SHOTS[args.shape], **json.loads(args.shot)), time.time()
    parts, more = G.SHAPES[args.shape]()
    P, N, A = [], [], []
    for p in parts.values():
        V, F, _, _ = p.all()
        a = np.cross(V[F[:, 2]] - V[F[:, 0]], V[F[:, 3]] - V[F[:, 1]]) * 0.5
        n = np.stack([sum(np.bincount(F[:, j], a[:, e], len(V)) for j in range(4)) for e in range(3)], 1) / 4
        size = np.linalg.norm(n, axis=1)
        n = n / np.maximum(size, 1e-9)[:, None]
        c = math.radians(shot["turn"])
        P.append(placed(V, shot) * 10)
        N.append(np.stack([n[:, 0] * math.cos(c) - n[:, 1] * math.sin(c), n[:, 0] * math.sin(c) + n[:, 1] * math.cos(c), np.abs(n[:, 2])], 1))        # sand lies on the upper side of a sheet, whichever it is
        A.append(size * 100)
    P, N, A = map(np.concatenate, (P, N, A))
    for o, R in more.get("clear", ()):                                                       # nothing falls in front of its eyes
        o = placed(np.asarray(o, float), shot) * 10
        A[(np.hypot(*(P - o)[:, :2].T) < 26 * R) & (P[:, 2] > o[2] - 6 * R)] = 0
    pours = [(placed(q, shot) * 10, much, wide) for q, much, wide in more.get("pours", ())]
    c = S.Cascade(P, N, A, bank(P / 10), -1080.0, 3.5, pours, shot.get("wind", (-7.0, 7.0)), many=args.grains, strength=shot.get("sand", 0.2), slides=shot.get("slides", 0.50), mist=shot.get("mist", 300.0))
    print("ready %.0f s" % (time.time() - t0), flush=True)
    for dt, until in ((1 / 6, args.seconds - 3.0), (1 / 12, args.seconds)):                  # long steps first, then what the picture will show
        while c.t - c.begun < until:
            c.step(dt)
        print("%.1f s: %.2f M grains, %d slabs, %.0f s of work" % (c.t - c.begun, (c.vt[:c.n] > 0).sum() / 1e6, c.blocks.alive.sum(), time.time() - t0), flush=True)
    c.D = c.D - 9.0                                                                         # its own shade is that of its thickness, not of its skin
    c.pack()
    (Path(args.folder) / (args.shape + ".sand")).write_bytes(pickle.dumps(c, 5))
    return c


def sand(args):
    import pickle

    import film_sandworm as Film
    import OpenEXR

    import sand_dust
    import sand_light
    folder, t0 = Path(args.folder).resolve(), time.time()
    sand_dust.LOOK[[0, 10]] = 5.0, 0.0                                                       # no explosion here: thin dust, soft on its edges
    kept = folder / (args.shape + ".sand")
    c = pickle.loads(kept.read_bytes()) if kept.exists() and not args.again else fallen(args)
    seen = json.loads((folder / (args.shape + ".json")).read_text())
    shot = dict(SHOTS[args.shape], **json.loads(args.shot))
    c.area *= shot.get("thin", 0.6)
    sun, sky, far = Film.picture_of(folder / (args.shape + ".exr"))
    told = {}
    px = sand_light.picture(c, seen, Film.to_worm(seen["ground"]), sun, sky, far, far.shape[::-1], close=60.0, shutter=shot.get("shutter", 0.30), cut_dust=0.30, told=told)      # from so far a fall of sand is a veil: long exposure, no dots
    OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION}, {"RGB": np.minimum(px, 60000).astype(np.float16), "far": np.minimum(far, 60000).astype(np.float16)}).write(str(folder / ("mix_" + args.shape + ".exr")))
    print("SAND %s %.0f s" % (args.shape, time.time() - t0), told, flush=True)


def print_(args):
    """From light to film."""
    import film_tone
    import OpenEXR
    from PIL import Image
    folder = Path(args.folder).resolve()
    p = {k: v.pixels for part in OpenEXR.File(str(folder / ("mix_" + args.shape + ".exr"))).parts for k, v in part.channels.items()}
    px, far, seen = p["RGB"].astype(np.float32), p["far"].astype(np.float32), json.loads((folder / (args.shape + ".json")).read_text())
    T = film_tone.table(json.loads((folder / "look.json").read_text()), folder / "tone.npy")
    grade = seen["shot"].get("grade", {})
    out = film_tone.print_(px * grade.get("light", 1.0), T, 1, grain=0.006, contrast=grade.get("contrast", 0.5))
    Image.fromarray(out).save(args.out)
    print("PRINTED", args.out, flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("stage", choices=("look", "solid", "sand", "print"))
    ap.add_argument("--shape", required=True, choices=G.SHAPES)
    ap.add_argument("--folder", default=".")
    ap.add_argument("--out", default="gouffre.png")
    ap.add_argument("--res", default="960x540")
    ap.add_argument("--samples", type=int, default=20)
    ap.add_argument("--shot", default="{}", help="changes to SHOTS, as JSON")
    ap.add_argument("--grains", type=int, default=5_000_000)
    ap.add_argument("--seconds", type=float, default=16.0, help="how long the sand has been falling")
    ap.add_argument("--again", action="store_true", help="compute the sand again even if it is kept in the folder")
    globals()[(args := ap.parse_args()).stage + ("_" if args.stage == "print" else "")](args)


if __name__ == "__main__":
    main()
