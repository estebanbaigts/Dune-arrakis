"""Arrakis, the whole planet, in Blender.

    python build_planet.py --shot space [--res 1920x1080] [--map] [--out file.png] [--tall 8]

The relief comes from simulate_planet.py. One unit is 1,000 km. --map: with the lines of height, as on a topographic map."""
from __future__ import annotations

import argparse
import functools
import sys
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE / "lib")]

import numpy as np  # noqa: E402

import planet as G  # noqa: E402
import planet_air as A  # noqa: E402
import planet_paint as K  # noqa: E402
from planet_storm import STORM, storms  # noqa: E402
from simulate_planet import BASINS, CACHE, at  # noqa: E402
import simulate_region as S  # noqa: E402

ROOT = HERE.parent
R = 6.0
smooth = K.smooth
# from: latitude, longitude, distance (radii); to: latitude, longitude, height; lens; sun: latitude, longitude; stops
SHOTS = dict(
    space=dict(eye=(16, 24, 4.6), to=None, lens=41, sun=(24, -40), stops=1.15),
    limb=dict(eye=(30, 40, 1.62), to=(45, 12, 0.0), lens=34, sun=(22, 96), stops=1.05),
    crescent=dict(eye=(6, 78, 4.6), to=None, lens=41, sun=(12, 172), stops=1.4),
    back=dict(eye=(0, 150, 4.6), to=None, lens=41, sun=(14, 88), stops=1.15),
    other=dict(eye=(-20, -105, 4.6), to=None, lens=41, sun=(14, -165), stops=1.15),
)
# the regions, seen from above their edge: from which side (degrees, 0: from the south), how far over the ground and back (of their width); sun: side, height
VIEWS = dict(erg=(12, 0.24, 0.27, 112, 19), spice=(-18, 0.25, 0.27, -118, 21), arena=(5, 0.33, 0.30, -115, 18), mesa=(25, 0.24, 0.27, 125, 24), wall=(-28, 0.24, 0.30, 100, 22),
             gorges=(-62, 0.24, 0.28, 60, 26), pole=(10, 0.28, 0.34, 100, 22))
turned = lambda p: np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)                          # north is up in Blender


def known():
    """The relief, and its colours, painted once."""
    m = dict(np.load(CACHE / "relief.npz"))
    n, f = int(m["n"]), CACHE / "paint.npz"
    P = G.ways(n)
    if not f.exists() or f.stat().st_mtime < max((CACHE / "relief.npz").stat().st_mtime, (HERE / "lib" / "planet_paint.py").stat().st_mtime):
        t = time.time()
        c, fine, trail = K.paint(m, P, G.around(n), [(b[0], b[1]) for b in (BASINS[0], BASINS[1], BASINS[4])])
        np.savez(f, colour=c.astype(np.float16), fine=fine.astype(np.float16), trail=trail.astype(np.float16))
        print("painted", f"{time.time() - t:.0f} s", flush=True)
    q = np.load(f)
    return m, P, q["colour"].astype(np.float32), q["fine"].astype(np.float32)


def seen_from(name):
    """The shot that shows a region."""
    c, e, u = S.frame(name)
    side, up, off, sun, high = VIEWS[name]
    wide, a, b, l = S.REGIONS[name]["wide"] / 6000, *np.radians((side, sun, high))
    back = -np.cos(a) * u + np.sin(a) * e
    ahead = c + back * 0.02 * wide
    return dict(eye=c * (1 + up * wide) + back * off * wide, to=ahead, lens=34, stops=1.55, tall=1.9, thin=0.40, region=name,
                sun=np.cos(l) * (np.cos(b) * u + np.sin(b) * e) + np.sin(l) * c)


@functools.lru_cache(1)
def dust():
    """The dust in the air, on a coarser cube."""
    f, n = CACHE / "storms.npz", 1024
    if not f.exists() or f.stat().st_mtime < (HERE / "lib" / "planet_storm.py").stat().st_mtime:
        np.savez(f, n=n, thick=storms(G.ways(n)))
    return np.load(f)["thick"], n


def towards(sun):
    return np.asarray(sun, float) if len(sun) == 3 else at(*sun).astype(float)


def camera(shot):
    if "region" in shot:
        eye = shot["eye"]
        f = (shot["to"] - eye) / np.linalg.norm(shot["to"] - eye)
        r = np.cross(f, eye)
        r /= np.linalg.norm(r)
        return eye, f, r, np.cross(r, f)
    eye = at(*shot["eye"][:2]).astype(float) * shot["eye"][2]
    to = np.zeros(3) if shot["to"] is None else at(*shot["to"][:2]).astype(float) * (1 + shot["to"][2])
    f = (to - eye) / np.linalg.norm(to - eye)
    up = np.array([0, 1.0, 0]) if shot["to"] is None else eye / np.linalg.norm(eye)
    r = np.cross(f, up)
    r /= np.linalg.norm(r)
    return eye, f, r, np.cross(r, f)


def shape(m, P, fine, tall, looks, half, hole=None):
    """The triangles that a camera sees from one of its places (eye, ahead, right, up), as Blender will draw them."""
    n = int(m["n"])
    h = 1 + (m["level"] + 0.022 * fine * np.clip(m["sand"] / 0.6, 0, 1)) * tall / 6000        # with its long dunes
    V = P * h[:, None]
    ok = np.zeros(len(V), bool)
    for eye, f, r, u in looks:
        d = V - eye.astype(np.float32)
        z = d @ f.astype(np.float32)
        ok |= ((np.einsum("ij,ij->i", -d / np.linalg.norm(d, axis=1)[:, None], P) > -0.12) & (z > 0) & (np.abs(d @ r.astype(np.float32)) < 1.15 * half[0] * z + 0.06)
               & (np.abs(d @ u.astype(np.float32)) < 1.15 * half[1] * z + 0.06))
    k = np.arange(6 * n * n, dtype=np.int32).reshape(6, n, n)
    quads = [np.stack([k[:, :-1, :-1], k[:, 1:, :-1], k[:, 1:, 1:], k[:, :-1, 1:]], -1).reshape(-1, 4)]
    # between the faces of the cube
    for g in range(6):
        for side in range(4):
            e = np.arange(n)
            i, j, di, dj = ((np.zeros(n, int), e, -1, 0), (np.full(n, n - 1), e, 1, 0), (e, np.zeros(n, int), 0, -1), (e, np.full(n, n - 1), 0, 1))[side]
            o = np.array([G.cell(n, g, int(a) + di, int(b) + dj) for a, b in zip(i, j)], np.int32)
            a = k[g, i, j]
            new = o // (n * n) > g                                                            # each seam once
            quads.append(np.stack([a[:-1], a[1:], o[1:], o[:-1]], -1)[new[:-1] & new[1:]])
    q = np.concatenate(quads)
    if hole:                                                                                # where a region lies in its place
        c, e, s = (v.astype(np.float32) for v in S.frame(hole))
        inside = (np.maximum(np.abs(P @ e), np.abs(P @ s)) * 6000 < 0.496 * S.REGIONS[hole]["wide"]) & (P @ c > 0.9)
        q = q[~inside[q].all(1)]
    q = q[ok[q].all(1)]
    # all of them turned outwards
    c = np.einsum("ij,ij->i", np.cross(P[q[:, 1]] - P[q[:, 0]], P[q[:, 3]] - P[q[:, 0]]), P[q[:, 0]])
    q[c < 0] = q[c < 0][:, ::-1]
    used = np.zeros(len(V), bool)
    used[q.ravel()] = True
    new = np.cumsum(used) - 1
    return V[used] * R, new[q].astype(np.int32), used


def put(bpy, sc, mat, name, V, F, C):
    """Points, faces and colours as an object of Blender."""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(V)), me.loops.add(4 * len(F)), me.polygons.add(len(F))
    me.vertices.foreach_set("co", turned(V).astype(np.float32).ravel())
    me.loops.foreach_set("vertex_index", F.ravel())
    me.polygons.foreach_set("loop_start", np.arange(0, 4 * len(F), 4, dtype=np.int32))
    me.polygons.foreach_set("use_smooth", np.ones(len(F), bool))
    c = me.color_attributes.new("Colour", "FLOAT_COLOR", "POINT")
    c.data.foreach_set("color", np.concatenate([C, np.ones((len(V), 1), np.float32)], 1).ravel())
    me.update()
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    me.materials.append(mat)


def aim(cam, eye, f, r, u):
    from mathutils import Matrix
    M = np.eye(4)
    M[:3, 0], M[:3, 1], M[:3, 2], M[:3, 3] = turned(r), turned(u), turned(-f), turned(eye * R)
    cam.matrix_world = Matrix(M)


def scene(a, shot, looks=None, more=2):
    """looks: the places where the camera will go; more: pixels drawn for one that is kept, in both directions."""
    import bpy
    w, h = (int(v) * more for v in a.res.split("x"))
    m, P, colour, fine = known()
    eye, f, r, u = camera(shot)
    half = (18 / shot["lens"], 18 / shot["lens"] * h / w)
    t = time.time()
    region = shot.get("region")
    tall = shot.get("tall", a.tall)
    V, F, used = shape(m, P, fine, tall, looks or [(eye, f, r, u)], half, region)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    mat = bpy.data.materials.new("Arrakis_Planet")
    put(bpy, sc, mat, "Planet", V, F, colour[used])
    if region:
        z = np.load(CACHE / f"region_{region}.npz")
        n = int(z["n"])
        k = np.arange(n * n, dtype=np.int32).reshape(n, n)
        q = np.stack([k[:-1, :-1], k[1:, :-1], k[1:, 1:], k[:-1, 1:]], -1).reshape(-1, 4)
        put(bpy, sc, mat, "Region", S.grid(region, n) * (1 + z["level"].ravel() * tall / 6000)[:, None] * R, q, z["colour"].astype(np.float32).reshape(-1, 3))
    print(len(V), "points", len(F), "faces", f"{time.time() - t:.0f} s", flush=True)
    mat.use_nodes = True
    t_ = mat.node_tree
    b = next(q for q in t_.nodes if q.type == "BSDF_PRINCIPLED")
    v = t_.nodes.new("ShaderNodeVertexColor")
    v.layer_name = "Colour"
    b.inputs["Roughness"].default_value = 1.0
    b.inputs["Specular IOR Level"].default_value = 0.0
    b.inputs["Diffuse Roughness"].default_value = 0.6
    t_.links.new(v.outputs["Color"], b.inputs["Base Color"])
    from mathutils import Vector
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    cam.data.lens, cam.data.clip_start, cam.data.clip_end = shot["lens"], 0.01, 1000
    aim(cam, eye, f, r, u)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sun = towards(shot["sun"])
    lamp = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    lamp.data.energy, lamp.data.angle = np.pi, 0.0093
    lamp.rotation_euler = Vector(turned(sun)).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(lamp)
    sc.world = bpy.data.worlds.new("Space")
    sc.world.use_nodes = True
    next(q for q in sc.world.node_tree.nodes if q.type == "BACKGROUND").inputs[0].default_value = (0.075, 0.062, 0.050, 1) if region else (0, 0, 0, 1)      # the light of the dust in the sky
    sc.render.engine, sc.cycles.samples = "CYCLES", a.samples
    sc.cycles.use_denoising, sc.cycles.max_bounces, sc.cycles.diffuse_bounces, sc.render.film_transparent = False, 1, 1, True
    sc.cycles.pixel_filter_type, sc.cycles.filter_width = "BOX", 1.0
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = w, h, 100
    sc.view_layers[0].use_pass_z = True
    return sc, m, colour, (eye, f, r, u, half, sun, w, h)


def draw(sc, to):
    import bpy
    sc.render.image_settings.media_type = "MULTI_LAYER_IMAGE"
    sc.render.image_settings.file_format = "OPEN_EXR_MULTILAYER"
    sc.render.image_settings.color_depth = "32"
    sc.render.filepath = str(to)
    bpy.ops.render.render(write_still=True)


def read(exr):
    import OpenEXR
    e = {k: v.pixels for q in OpenEXR.File(str(exr), separate_channels=True).parts for k, v in q.channels.items()}
    rgb = np.stack([next(v for k, v in e.items() if k.endswith("Combined." + c)) for c in "RGB"], -1).astype(np.float32)
    return rgb, next(v for k, v in e.items() if "Depth" in k).astype(np.float64).ravel()     # along the axis of the camera


def aired(shot, m, look, exr, drawn=0.0, clear=False, tall=8.0, turned=0.0, steps=40):
    """What Blender has drawn, with the air, the dust, the stars and, on the map, the lines of height. Linear light.
    drawn: how far the lines have come, 0..1; turned: by how much the great storm has turned."""
    eye, f, r, u, half, sun, w, h = look
    rgb, deep = read(exr)
    s, t = (np.arange(w) + 0.5) / w * 2 - 1, 1 - (np.arange(h) + 0.5) / h * 2
    D = f + s[None, :, None] * half[0] * r + t[:, None, None] * half[1] * u
    D = (D / np.linalg.norm(D, axis=-1, keepdims=True)).reshape(-1, 3)
    seen = deep < 1e4
    hit = np.where(seen, deep / R / (D @ f), np.inf)
    p = eye + D * np.where(seen, hit, 0)[:, None]
    add, left, lit = A.air(eye, D, hit, sun, steps, shot.get("thin", 1.0))
    v = rgb.reshape(-1, 3)
    n, q = int(m["n"]), p[seen] / np.linalg.norm(p[seen], axis=1, keepdims=True)
    if not clear:
        v[seen] = covered(q, v[seen], sun, shot.get("tall", tall) if "region" in shot else TALL_DUST, turned)
    if drawn > 0:
        front = smooth(-0.10, 0.10, drawn * 1.2 - 0.1 - (0.5 + 0.5 * (q @ r)))                # they come from one side
        v[seen] = v[seen] + (lines(m, n, q, v[seen].copy(), hit[seen], half[0] * 2 / w, sun) - v[seen]) * front[:, None]
    v = v * lit * left + add * np.pi * 1.0
    v += (stars(D) * (1 - drawn))[:, None] * (~seen)[:, None] * left
    return v.reshape(h, w, 3)


def printed(v, stops, seed=1):
    """Linear light to a picture: the glow of the lens, the tone, a trace of grain."""
    from scipy.ndimage import gaussian_filter
    w = v.shape[1]
    glow = sum(np.stack([gaussian_filter(v[..., k], s_ * w / 1920) for k in range(3)], -1) for s_ in (2, 7, 25)) / 3
    out = A.tone(v * 0.955 + glow * 0.045, stops)
    out += np.random.default_rng(seed).normal(0, 0.004, out.shape[:2])[..., None] * (out.mean(-1, keepdims=True) > 0.01)
    return (np.clip(out, 0, 1) * 255 + 0.5).astype(np.uint8)


def developed(a, shot, m, look, exr):
    from PIL import Image
    v = aired(shot, m, look, exr, float(a.map), a.clear, a.tall)
    h, w = v.shape[:2]
    Image.fromarray(printed(v.reshape(h // 2, 2, w // 2, 2, 3).mean((1, 3)), shot["stops"] + a.stops)).save(a.out)


TALL_DUST = 5.0


def spun(x, angle):
    """Where the dust that is now at x was before the great storm turned, faster in its middle."""
    c = at(*STORM[0]).astype(np.float32)
    x = x.astype(np.float32)
    far = G.R * np.arccos(np.clip(x @ c, -1, 1)) / STORM[1]
    k = -angle * (1 - smooth(0.9, 1.7, far)) / (0.55 + far)
    s, o = np.sin(k)[:, None].astype(np.float32), np.cos(k)[:, None].astype(np.float32)
    return x * o + np.cross(c[None], x) * s + c * (x @ c)[:, None] * (1 - o)


def covered(q, v, sun, tall, angle=0.0):
    """The dust that stands over the ground: it hides it, has its own relief in the light, and throws its shadow."""
    T, n = dust()
    look = (lambda x: G.read(T, n, x.astype(np.float32))) if angle == 0 else (lambda x: G.read(T, n, spun(x, angle)))
    unit = lambda x: (x / np.linalg.norm(x, axis=1, keepdims=True)).astype(np.float32)
    mu = q @ sun
    side = sun[None] - q * mu[:, None]
    slant = np.linalg.norm(side, axis=1) / np.maximum(mu, 0.12)
    side = side / np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-6)
    high = 6.5 * tall / 6000                                                                # of thick dust
    t = look(q)
    shade = np.zeros(len(q))
    for s in (0.35, 0.7, 1.0):
        far = look(unit(q + side * (high * s * np.minimum(slant, 5))[:, None]))
        shade = np.maximum(shade, np.clip(far - t - 0.1, 0, None) * smooth(0.02, 0.2, mu))
    v = v * np.exp(-0.75 * shade)[:, None]
    # its own light: the side that looks at the sun
    a = np.cross(q, [0, 1, 0])
    a /= np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-6)
    b, e = np.cross(q, a), 3.2e-3
    top = lambda x: high * np.sqrt(np.minimum(look(unit(x)), 3.5) / 2 + 0.02)
    N = q - a * ((top(q + e * a) - top(q - e * a)) / (2 * e))[:, None] - b * ((top(q + e * b) - top(q - e * b)) / (2 * e))[:, None]
    lit = np.clip(unit(N) @ sun, 0, None) * 0.85 + 0.15 * np.clip(mu, 0, None)
    own = np.float32([0.74, 0.505, 0.305]) * lit[:, None] * np.exp(-0.5 * shade)[:, None]
    hide = 1 - np.exp(-np.clip(t - 0.05, 0, None) * 1.25)
    return v + (own - v) * hide[:, None]


def stars(D):
    """A few small stars: where a cell of the sky holds one, a point."""
    k = 260.0
    c = np.floor(D * k).astype(np.int64)
    x = (c[:, 0] * 374761393 + c[:, 1] * 668265263 + c[:, 2] * 1274126177) & 0xFFFFFFFF
    x = ((x ^ (x >> 13)) * 1274126177) & 0xFFFFFFFF
    x = (x ^ (x >> 16)) / 4294967295.0
    o = (c + 0.5) / k
    d = np.linalg.norm(np.cross(D, o / np.linalg.norm(o, axis=1, keepdims=True)), axis=1)
    return ((x > 0.985) * (0.05 + 1.4 * ((x - 0.985) / 0.015) ** 10) * np.exp(-(d / 2.6e-4) ** 2)).astype(np.float32)


def lines(m, n, q, v, far, pixel, sun):
    """A map: the ground calmed down, a line every 500 m, a bolder one every 2,500."""
    h = G.read(m["level"], n, q)
    e = 1.4e-3
    t = np.cross(q, [0, 1, 0]).astype(np.float32)
    t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6)
    b = np.cross(q, t)
    unit = lambda x: (x / np.linalg.norm(x, axis=1, keepdims=True)).astype(np.float32)
    g = np.hypot(G.read(m["level"], n, unit(q + e * t)) - G.read(m["level"], n, unit(q - e * t)), G.read(m["level"], n, unit(q + e * b)) - G.read(m["level"], n, unit(q - e * b))) / (2 * e)
    wide = pixel * far                                                                       # of a pixel on the ground, in radii
    ink = np.zeros(len(h), np.float32)
    for step, thick, much in ((0.5, 1.1, 0.42), (2.5, 2.0, 0.85)):
        x = np.abs((h / step + 0.5) % 1 - 0.5) * step / np.maximum(g, 1e-3) / wide           # how many pixels away the line is
        dense = np.clip((step / np.maximum(g, 1e-3) / wide - 3) / 6, 0, 1)
        ink = np.maximum(ink, much * dense * np.clip(thick - x + 0.5, 0, 1))
    y = v @ np.float32([0.2126, 0.7152, 0.0722])
    v = (0.55 * v + 0.45 * y[:, None] * np.float32([1.16, 0.98, 0.76]))
    return v * (1 - 0.35 * ink[:, None]) + ink[:, None] * np.float32([0.95, 0.52, 0.20]) * (0.10 + 0.55 * np.clip(q @ sun, 0, 1))[:, None]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--shot", default="space", choices=[*SHOTS, *VIEWS])
    p.add_argument("--res", default="1920x1080")
    p.add_argument("--samples", type=int, default=8)
    p.add_argument("--tall", type=float, default=8.0, help="how many times too high the relief is")
    p.add_argument("--stops", type=float, default=0.0)
    p.add_argument("--map", action="store_true")
    p.add_argument("--clear", action="store_true", help="without the storms")
    p.add_argument("--again", action="store_true", help="develop again what Blender has already drawn")
    p.add_argument("--out", type=Path, default=None)
    a = p.parse_args()
    a.out = a.out or ROOT / "renders" / f"planet_{a.shot}{'_map' if a.map else ''}.png"
    a.out.parent.mkdir(parents=True, exist_ok=True)
    t, shot = time.time(), SHOTS[a.shot] if a.shot in SHOTS else seen_from(a.shot)
    exr = CACHE / f"{a.shot}_{a.res}.exr"
    if a.again and exr.exists():
        w, h = (int(v) * 2 for v in a.res.split("x"))
        m = dict(np.load(CACHE / "relief.npz"))
        look = (*camera(shot), (18 / shot["lens"], 18 / shot["lens"] * h / w), towards(shot["sun"]), w, h)
    else:
        sc, m, _, look = scene(a, shot)
        print("scene", f"{time.time() - t:.0f} s", flush=True)
        draw(sc, exr)
        print("drawn", f"{time.time() - t:.0f} s", flush=True)
    developed(a, shot, m, look, exr)
    print(a.out, f"{time.time() - t:.0f} s", flush=True)


if __name__ == "__main__":
    main()
