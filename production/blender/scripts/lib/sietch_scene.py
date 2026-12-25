"""The sietch in the desert of Arrakis: its place, the sand around it, the stone it is made of.

Everything of the sietch keeps its own axes (lib/sietch.py: metres, the court at
the centre, the visitor from -y) under one empty, SIETCH, standing at PLACE.
"""
from __future__ import annotations

import json
from pathlib import Path

import bpy
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates, minimum_filter

import arrakis_layout as L
from bl_nodes import Tree

ROOT = Path(__file__).resolve().parents[2]
CACHE, TERRAIN, SKIN = ROOT / "cache" / "sietch", ROOT / "textures" / "terrain", ROOT / "textures" / "rock"
PLACE = (720.0, 1620.0)                 # the middle of the court, on the erg: east of the arena
SAND = (0.53, 0.33, 0.175, 1)


# ------------------------------------------------------------------------- the sand ---
def _smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def shaped(H):
    """The erg around the rock: heights (rows from south to north) and the level of the court. The dunes die down in front of the cleft, pile
    against the side the wind comes from, and leave a hollow along the foot of the cliffs."""
    n, px = H.shape[0], L.HERO_EXTENT / H.shape[0]
    x = (np.arange(n) + 0.5) * px - L.HERO_EXTENT / 2
    X, Y = np.meshgrid(x - PLACE[0], x - PLACE[1])
    i = np.clip([(PLACE[k] + L.HERO_EXTENT / 2) / px for k in (1, 0)], 0, n - 1).astype(int)
    level = float(np.percentile(H[i[0] - 220:i[0] + 160, i[1] - 220:i[1] + 220], 22))
    broad = gaussian_filter(H, 60 / px)
    fine = H - gaussian_filter(H, 26 / px)
    # how far from the rock's plan
    r = (np.abs((X - 34) / 330) ** 2.6 + np.abs((Y - 40) / 235) ** 2.6) ** (1 / 2.6)
    out = (r - 1) * 235
    way = np.hypot(X * 0.8 + 45 * 0.8, np.minimum(Y + 170, 0) * 0.42)                     # the way in stays open towards the south
    way = np.hypot(way, np.maximum(Y - 40, 0))                                             # and only there: behind the rock, the desert is itself again
    b = way - 70
    near = np.minimum(out, b) - 0.25 * np.maximum(110 - np.abs(out - b), 0) ** 2 / 110           # no crease between the two
    keep = _smooth(-10, 330, near)
    bank = 15.0 * np.exp(-((out - 30) / 60) ** 2) * _smooth(0.15, 0.9, -(X - 34) / np.hypot(X - 34, Y - 40).clip(1)) * (1 - np.exp(-((Y + 250) / 60) ** 2))
    foot = -1.6 * np.exp(-((out + 5) / 16) ** 2)
    rolls = 0.55 * np.sin(X * 0.021 + 1.1 * np.sin(Y * 0.013)) + 0.30 * np.sin(X * 0.055 - Y * 0.012 + 1.3)
    calm = level + (0.10 * fine + rolls * _smooth(60, 190, np.hypot(X, Y))) + bank + foot * _smooth(60, 150, np.hypot(X, Y))
    G = calm * (1 - keep) + (level + (broad - level) * keep + H - broad) * keep
    G = np.where(np.hypot(X, Y) < 46, level + 0.25 * np.sin(X * 0.09 + 0.6) * np.sin(Y * 0.07), G)
    # under the floors cut in the rock, nothing shows
    below = _smooth(4, 0, np.maximum(np.abs(X + 1) - 58, np.abs(Y - 134) - 62)) * _smooth(56, 66, Y)
    return (G - 9.0 * below).astype(np.float32), level


def _map(H, name, file):
    from PIL import Image
    m = json.loads((TERRAIN / f"{name}.json").read_text())
    lo, hi = m["height_min_m"], m["height_max_m"]
    Image.fromarray((np.clip((H[::-1] - lo) / (hi - lo), 0, 1) * 65535 + 0.5).astype(np.uint16)).save(CACHE / file)


def desert(collection="SIETCH"):
    """The erg of Arrakis with the sand of this place. Returns the scene, a collection, the empty that carries the sietch, the heights."""
    import thopter_desert as D
    f, g = CACHE / "sand.npy", CACHE / "sand.json"
    if not f.exists():
        H, level = shaped(np.load(ROOT / "cache" / "erg_hero_height.npy"))
        np.save(f, H)
        g.write_text(json.dumps(dict(level=level)))
        _map(H, "erg_hero_height", "sand.png")
        # the far dunes run on under this ground, six metres lower: here they must follow it down
        far, k = np.load(ROOT / "cache" / "erg_far_height.npy").astype(np.float32), L.FAR_EXTENT / L.FAR_RES
        n = int(L.HERO_EXTENT / k)
        q = H[: n * 8, : n * 8].reshape(n, 8, n, 8).min((1, 3))
        a = (L.FAR_RES - n) // 2
        mine = far[a:a + n, a:a + n]
        x = (np.arange(n) + 0.5) * k - L.HERO_EXTENT / 2
        here = np.hypot(x[None] - PLACE[0], x[:, None] - PLACE[1]) < 1100
        mine[here] = np.minimum(mine, minimum_filter(q, 5) - 8.0)[here]
        _map(far, "erg_far_height", "sand_far.png")
    H, level = np.load(f), json.loads(g.read_text())["level"]
    scene, col = D.open_desert(collection)
    for name, file in (("erg_hero_height", "sand.png"), ("erg_far_height", "sand_far.png")):
        im = bpy.data.images[name]
        im.filepath = str(CACHE / file)
        im.reload()
    root = bpy.data.objects.new("SIETCH", None)
    root.location = (*PLACE, level)
    col.objects.link(root)
    bpy.context.view_layer.update()
    return scene, col, root, H


def height(H, x, y):
    """Sand at a place of the sietch's own axes, above its court."""
    px = L.HERO_EXTENT / H.shape[0]
    level = json.loads((CACHE / "sand.json").read_text())["level"]
    q = [(np.asarray(v, float) + PLACE[k] + L.HERO_EXTENT / 2) / px - 0.5 for v, k in ((y, 1), (x, 0))]
    return map_coordinates(H, [np.atleast_1d(a) for a in q], order=1, mode="nearest") - level


# ------------------------------------------------------------------------- the stone ---
def strips(n=4096):
    from PIL import Image
    d = np.load(CACHE / "strata.npz")
    lo, step, colour, skin = float(d["lo"]), float(d["step"]), d["colour"], d["skin"]
    hi = lo + step * (len(colour) - 1)
    at = lo + step * np.arange(len(colour))
    x = lo + (np.arange(n) + 0.5) / n * (hi - lo)
    rgb = np.stack([np.interp(x, at, colour[:, c]) for c in range(3)], 1)
    beds = skin[np.clip(np.round((x - lo) / step).astype(int), 0, len(skin) - 1)] / (1.0, 1.0, 1.5)
    for name, v in (("sietch_strata", np.sqrt(np.clip(rgb, 0, 1))), ("sietch_beds", beds)):
        Image.fromarray((np.clip(v, 0, 1) * 255 + 0.5).astype(np.uint8)[None]).save(SKIN / f"{name}.png")
    return lo, hi


def stone_material():
    """The sandstone of the title, with the beds of this rock, and what the hand leaves: dressed faces, rows of the pick, soot, hands' height worn."""
    import build_letters as B
    lo, hi = strips()
    mat = B.sandstone_material(lo, hi)
    t = Tree(mat.node_tree)
    N = t.nodes
    for node, name in (("strata", "sietch_strata"), ("beds", "sietch_beds")):
        N[node].image = bpy.data.images.load(str(SKIN / f"{name}.png"), check_existing=True)
        N[node].image.colorspace_settings.name = "Non-Color"
    hand = t.n("ShaderNodeAttribute", "Cut By Hand", attribute_name="hand")
    cut = t.map_range((hand, "Fac"), 0.3, 0.9, label="Dressed")
    # a dressed face: the etched relief is almost gone, rows of the pick instead, leaning, a hand apart
    for n in ("Relief", "Broad Relief"):
        s = N[n].inputs["Strength"]
        t.l(t.map_range(cut, 0.0, 1.0, 1.0, 0.30 if n == "Relief" else 0.12, interp="LINEAR"), s)
    coord = N["Coords"]
    geo = N["Geometry"]
    xyz = N["XYZ"]
    along = t.math("ADD", (xyz, "X"), t.math("MULTIPLY", (xyz, "Y"), 0.83), label="Along The Wall")
    lean = t.math("MULTIPLY_ADD", along, 0.55, t.math("MULTIPLY", (xyz, "Z"), 1.0), label="Leaning Rows")
    wob = t.n("ShaderNodeTexNoise", "Unsteady Hand")
    wob.inputs["Scale"].default_value, wob.inputs["Detail"].default_value = 1.4, 3.0
    t.l((coord, "Object"), (wob, "Vector"))
    rows = t.math("SINE", t.math("MULTIPLY", t.math("ADD", lean, t.math("MULTIPLY", (wob, "Factor"), 0.42)), 46.0), label="Rows Of The Pick")
    blows = t.n("ShaderNodeTexNoise", "Blows")
    blows.inputs["Scale"].default_value, blows.inputs["Detail"].default_value = 9.0, 2.0
    t.l((coord, "Object"), (blows, "Vector"))
    high = t.math("MULTIPLY_ADD", rows, 0.32, t.math("MULTIPLY", (blows, "Factor"), 1.5), label="Dressed Height")
    pick = t.n("ShaderNodeBump", "Marks Of The Pick")
    t.l(t.math("MULTIPLY", cut, 0.22), pick.inputs["Strength"])
    pick.inputs["Distance"].default_value = 0.013
    t.l(high, (pick, "Height"))
    bsdf = N["Stone"]
    t.l(bsdf.inputs["Normal"].links[0].from_socket, (pick, "Normal"))
    t.l((pick, "Normal"), (bsdf, "Normal"))
    # fresh stone is a little lighter and even; the smoke of the lamps climbs over some openings
    col = bsdf.inputs["Base Color"].links[0].from_socket
    even = t.mix_color(t.math("MULTIPLY", cut, 0.34), col, (0.40, 0.245, 0.135, 1), label="Fresh Stone")
    t.l(even, (bsdf, "Base Color"))
    # feet keep the floors clear of the sand
    lies = N["Sand"].inputs["Factor"]
    t.l(t.math("MULTIPLY", lies.links[0].from_socket, t.map_range(cut, 0.0, 1.0, 1.0, 0.45, interp="LINEAR"), label="Swept"), lies)
    import sietch_shade
    sietch_shade.stone(t, cut)
    mat.cycles.emission_sampling = "NONE"
    return mat


def rock_object(name, col, root, mat):
    d = np.load(CACHE / f"{name}.npz")
    co, quads = d["co"], d["quads"]
    me = bpy.data.meshes.new("Rock_" + name)
    me.vertices.add(len(co))
    me.vertices.foreach_set("co", co.ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", quads.ravel())
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", np.arange(len(quads), dtype=np.int32) * 4)
    me.polygons.foreach_set("use_smooth", np.ones(len(quads), bool))
    me.update(calc_edges=False)
    for k in [k for k in ("bed", "hand", "crease", "nook") if k in d]:
        me.attributes.new(k, "FLOAT", "POINT").data.foreach_set("value", d[k])
    me.materials.append(mat)
    ob = bpy.data.objects.new("Rock_" + name, me)
    ob["sand_level"], ob["dust_reach"] = -1.0, 7.0
    ob.parent = root
    col.objects.link(ob)
    return ob
