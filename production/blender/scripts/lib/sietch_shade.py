"""What makes the inside of the sietch real: the shade in every hollow, the bites of the pick, floors that feet have polished, stone that the pool keeps wet,
and the light of the sun that the water throws back to the vault.

The hollows come from simulate_sietch_shade.py (`crease`, `nook`, one value a point); what touches the stone, people and machines, is asked when the picture is made."""
from __future__ import annotations

import bpy
import numpy as np
from mathutils import Vector

import sietch as S
from bl_nodes import Tree

BOUNCE = 1.0                                                           # how much of the light goes from wall to wall: the ledges full of pale sand send more of it
SUN = Vector((-0.10, -0.16, 1.0))                                      # up the wells


def clock(t):
    """Seconds, for what moves by itself."""
    n = t.n("ShaderNodeValue", "Seconds")
    n.outputs[0].driver_add("default_value").driver.expression = "frame/24"
    return (n, 0)


def spots():
    """Where the suns' light meets the ground under each well: x, y, radius."""
    return [(x - SUN.x * 60, y - SUN.y * 60, r) for x, y, r in S.WELLS]


def net(t, x, y, size, label, speed=0.35):
    """The bright net that moving water makes of the sun."""
    at = t.n("ShaderNodeCombineXYZ", label + " Place")
    t.l(x, at.inputs[0])
    t.l(y, at.inputs[1])
    now = t.math("MULTIPLY", clock(t), speed)
    bend = t.n("ShaderNodeTexNoise", label + " Bent", noise_dimensions="4D")
    bend.inputs["Scale"].default_value, bend.inputs["Detail"].default_value = 0.55 / size, 1.0
    t.l((at, 0), (bend, "Vector"))
    t.l(now, (bend, "W"))
    bent = t.vmath("ADD", (at, 0), t.vmath("MULTIPLY", (bend, "Color"), (1.5 * size,) * 3))
    lines = []
    for k, (s, w) in enumerate(((1.0, 0.0), (0.62, 7.0))):
        v = t.n("ShaderNodeTexVoronoi", f"{label} {k}", voronoi_dimensions="4D", feature="DISTANCE_TO_EDGE")
        v.inputs["Scale"].default_value = 1.0 / (size * s)
        t.l(bent, (v, "Vector"))
        t.l(t.math("ADD", now, w), (v, "W"))
        lines.append(t.math("POWER", t.map_range((v, "Distance"), 0.0, 0.42, 1.0, 0.0), 2.0))
    return t.math("ADD", t.math("MULTIPLY", lines[0], lines[1]), t.math("MULTIPLY", t.math("ADD", lines[0], lines[1]), 0.22), label=label)


def stone(t, cut):
    """On top of the sandstone of the sietch. cut: 1 on a dressed face."""
    N = t.nodes
    bsdf, coord, xyz, up = N["Stone"], N["Coords"], N["XYZ"], N["Facing Up"]

    def noise(label, scale, detail=3.0):
        n = t.n("ShaderNodeTexNoise", label)
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = scale, detail
        t.l((coord, "Object"), (n, "Vector"))
        return (n, "Factor")

    # the bites of the pick: long, leaning, each one hollow, none like its neighbour
    way = np.array((0.36, 0.30, 0.883))
    along = t.n("ShaderNodeVectorMath", "Along The Blow", operation="DOT_PRODUCT")
    t.l((coord, "Object"), (along, 0))
    along.inputs[1].default_value = way
    short = t.n("ShaderNodeVectorMath", "Shortened", operation="SCALE")
    short.inputs[0].default_value = way
    t.l(t.math("MULTIPLY", (along, "Value"), -0.76), (short, "Scale"))
    unsteady = t.n("ShaderNodeTexNoise", "Unsteady Blows")
    unsteady.inputs["Scale"].default_value, unsteady.inputs["Detail"].default_value = 1.1, 2.0
    t.l((coord, "Object"), (unsteady, "Vector"))
    at = t.vmath("ADD", t.vmath("ADD", (coord, "Object"), (short, 0)), t.vmath("MULTIPLY", (unsteady, "Color"), (0.34, 0.34, 0.34)))
    bite = t.n("ShaderNodeTexVoronoi", "Bites Of The Pick")
    bite.inputs["Scale"].default_value = 3.9
    t.l(at, (bite, "Vector"))
    hollow = t.math("POWER", t.map_range((bite, "Distance"), 0.0, 0.75, 0.0, 1.0, interp="LINEAR"), 1.6, label="Hollow Of A Blow")
    # soft beds stand back, hard ones stand out, even on a wall that was once flat
    thin = t.n("ShaderNodeTexNoise", "Thin Beds", noise_dimensions="1D")
    thin.inputs["Scale"].default_value, thin.inputs["Detail"].default_value, thin.inputs["Roughness"].default_value = 2.3, 5.0, 0.62
    t.l((N["Height in the Bedding"], "Fac"), (thin, "W"))
    grain = noise("Grain Of The Stone", 26.0, 6.0)
    last = bsdf.inputs["Normal"].links[0].from_socket
    for label, high, deep, much in (("Beds Worn Back", (thin, "Factor"), 0.13, 0.60), ("Bites", hollow, 0.045, t.math("MULTIPLY", cut, t.map_range((up, "Z"), 0.6, 0.95, 0.70, 0.12))), ("Grain", grain, 0.012, 0.55)):
        b = t.n("ShaderNodeBump", label)
        b.inputs["Distance"].default_value = deep
        t._feed(b.inputs["Strength"], much)
        t.l(high, (b, "Height"))
        t.l(last, (b, "Normal"))
        last = (b, "Normal")
    t.l(last, (bsdf, "Normal"))

    col = bsdf.inputs["Base Color"].links[0].from_socket
    one = t.n("ShaderNodeSeparateColor", "Each Blow")
    t.l((bite, "Color"), (one, 0))
    tone = t.math("MULTIPLY", t.map_range((one, "Red"), 0.0, 1.0, 0.86, 1.12, interp="LINEAR"), t.map_range(hollow, 0.0, 0.8, 0.80, 1.10, interp="LINEAR"))
    tone = t.math("MULTIPLY", t.map_range(cut, 0.0, 1.0, 1.0, tone, interp="LINEAR"), t.map_range((thin, "Factor"), 0.32, 0.66, 0.80, 1.10, interp="LINEAR"))
    own = t.vmath("SCALE", col, None, label="Worked Stone")
    t.l(tone, N["Worked Stone"].inputs["Scale"])
    col = own

    # hands and shoulders along the walls, feet on the floors
    place = noise("Where They Pass", 0.45, 3.0)
    hands = t.math("MULTIPLY", t.math("MULTIPLY", t.map_range((xyz, "Z"), 0.5, 1.0), t.map_range((xyz, "Z"), 1.9, 1.4)), cut)
    flat = t.map_range((up, "Z"), 0.86, 0.97)
    feet = t.math("MULTIPLY", t.math("MULTIPLY", flat, cut), t.map_range(place, 0.42, 0.62), label="Polished By Feet")
    worn = t.math("MAXIMUM", t.math("MULTIPLY", hands, 0.7), feet, label="Worn")
    col = t.mix_color(t.math("MULTIPLY", worn, 0.62), col, (0.36, 0.225, 0.130, 1), label="Polished")
    # the pool keeps the stone wet around it
    px, py, pw, pl = S.POOL
    e = t.math("SQRT", t.math("ADD", t.math("POWER", t.math("DIVIDE", t.math("SUBTRACT", (xyz, "X"), px), pw), 2.0), t.math("POWER", t.math("DIVIDE", t.math("SUBTRACT", (xyz, "Y"), py), pl), 2.0)))
    far = t.math("MULTIPLY_ADD", t.math("SUBTRACT", e, 1.0), 17.0, t.math("MULTIPLY", t.math("SUBTRACT", noise("Edge Of The Damp", 0.8, 5.0), 0.5), 5.0), label="Metres From The Water")
    wet = t.math("MULTIPLY", t.map_range(far, 3.6, 1.2), t.map_range((xyz, "Z"), 3.0, 1.0), label="Wet")
    dark = t.vmath("MULTIPLY", col, (0.36, 0.33, 0.31))
    col = t.mix_color(wet, col, dark, label="Wet Stone")

    # the shade of the hollows: dust and smoke stay there, light does not reach them
    crease, nook = (t.n("ShaderNodeAttribute", k.title(), attribute_name=k) for k in ("crease", "nook"))
    touch = t.n("ShaderNodeAmbientOcclusion", "What Touches The Stone", samples=3, only_local=False)
    touch.inputs["Distance"].default_value = 1.1
    shade = t.math("MULTIPLY", t.map_range((crease, "Fac"), 0.015, 0.34, 1.0, 0.36), t.map_range((nook, "Fac"), 0.22, 0.85, 1.0, 0.60), label="Open")
    shade = t.math("MULTIPLY", shade, t.map_range((touch, "AO"), 0.25, 0.95, 0.42, 1.0))
    col = t.mix_color(shade, t.vmath("MULTIPLY", col, (0.30, 0.22, 0.17)), col, label="Shade Of The Hollows")
    t.l(col, (bsdf, "Base Color"))
    rough = t.math("SUBTRACT", t.math("MULTIPLY_ADD", worn, -0.40, 0.88), t.math("MULTIPLY", wet, 0.66))
    t.l(t.math("MAXIMUM", rough, t.map_range(grain, 0.3, 0.7, 0.10, 0.20)), (bsdf, "Roughness"))
    t.l(t.math("ADD", 0.22, t.math("MULTIPLY", t.math("MAXIMUM", worn, wet), 0.30)), (bsdf, "Specular IOR Level"))

    # what the water throws back: along the suns' way, turned upwards, wider as it climbs
    bright = None
    for i, (x, y, r) in enumerate(spots()[:2]):
        gone = t.math("SQRT", t.math("ADD", t.math("POWER", t.math("SUBTRACT", (xyz, "X"), t.math("MULTIPLY_ADD", (xyz, "Z"), -SUN.x, x)), 2.0),
                                     t.math("POWER", t.math("SUBTRACT", (xyz, "Y"), t.math("MULTIPLY_ADD", (xyz, "Z"), -SUN.y, y)), 2.0)))
        a = t.math("MULTIPLY", t.map_range(gone, r * 3.4, r * 0.3), min(1.0, r / 5.0), label=f"Thrown Back {i}")
        bright = a if bright is None else t.math("MAXIMUM", bright, a)
    under = t.map_range((up, "Z"), 0.25, -0.6)
    high = t.math("MULTIPLY", t.map_range((xyz, "Z"), 1.0, 6.0), t.map_range((xyz, "Y"), 80.0, 92.0))
    lit = t.math("MULTIPLY", t.math("MULTIPLY", bright, net(t, (xyz, "X"), (xyz, "Y"), 2.1, "Light Off The Water")), t.math("MULTIPLY", under, high))
    t.l(t.vmath("MULTIPLY", col, (1.0, 0.93, 0.80)), (bsdf, "Emission Color"))
    t.l(t.math("MULTIPLY", lit, 2.1), (bsdf, "Emission Strength"))
    # light that goes from wall to wall does not see the bites of the pick: a plain stone of the same colour, five times faster
    plain, seen, both = t.n("ShaderNodeBsdfDiffuse", "Stone For The Light"), t.n("ShaderNodeLightPath", "Who Asks"), t.n("ShaderNodeMixShader", "Seen Or Lit")
    soft = t.map_range((nook, "Fac"), 0.18, 0.85, 0.86 * BOUNCE, 0.55 * BOUNCE)
    own = t.vmath("SCALE", N["Linear Colour"].outputs[0], None, label="Mean Colour")
    t.l(soft, N["Mean Colour"].inputs["Scale"])
    t.l(own, (plain, "Color"))
    t.l((seen, "Is Camera Ray"), both.inputs[0])
    t.l((plain, 0), both.inputs[1])
    t.l((bsdf, 0), both.inputs[2])
    t.l((both, 0), (N["Output"], "Surface"))


def water(t, bsdf):
    """Rings around the drops that fall, and the sun on the bottom."""
    co = t.n("ShaderNodeTexCoord", "Where")
    xyz = t.n("ShaderNodeSeparateXYZ", "Place In The Pool")
    t.l((co, "Object"), (xyz, 0))
    now, r, high = clock(t), np.random.default_rng(4), None
    px, py, _, _ = S.POOL
    for i in range(7):
        a, d = r.uniform(0, 6.283), r.uniform(3.2, 9.5) if i else 0.0
        gone = t.math("SQRT", t.math("ADD", t.math("POWER", t.math("SUBTRACT", (xyz, "X"), px + d * np.cos(a)), 2.0), t.math("POWER", t.math("SUBTRACT", (xyz, "Y"), py + d * np.sin(a)), 2.0)))
        age = t.math("MULTIPLY", t.math("FRACT", t.math("MULTIPLY_ADD", now, 0.21, r.random())), 4.8)              # seconds since the drop
        front = t.math("SUBTRACT", gone, t.math("MULTIPLY", age, 1.15))
        ring = t.math("MULTIPLY", t.math("SINE", t.math("MULTIPLY", front, 17.0)), t.map_range(t.math("ABSOLUTE", front), 0.85, 0.0))
        ring = t.math("MULTIPLY", ring, t.map_range(age, 4.6, 0.6))
        high = ring if high is None else t.math("ADD", high, ring)
    b = t.n("ShaderNodeBump", "Rings Of The Drops")
    b.inputs["Distance"].default_value, b.inputs["Strength"].default_value = 0.013, 0.8
    t.l(high, (b, "Height"))
    t.l(bsdf.inputs["Normal"].links[0].from_socket, (b, "Normal"))
    t.l((b, "Normal"), (bsdf, "Normal"))
    seen = t.math("MULTIPLY", net(t, (xyz, "X"), (xyz, "Y"), 0.95, "Sun On The Bottom", 0.5), t.map_range((xyz, "Z"), 0.6, 0.3))
    t.l(t.mix_color(seen, (0.0035, 0.0062, 0.0052, 1), (0.030, 0.040, 0.026, 1), label="Depth"), (bsdf, "Base Color"))


def motes(col, root, many=5200, seed=8):
    """Dust that turns in the sun under the wells."""
    r = np.random.default_rng(seed)
    q = np.array([(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)], np.float32)
    f = np.array([(0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5)])
    V, F = [], []
    where = spots()
    share = np.array([w[2] ** 2 for w in where]) / sum(w[2] ** 2 for w in where)
    for i in range(many):
        x, y, w = where[r.choice(3, p=share)]
        z, a, d = 0.4 + 48 * r.random() ** 1.5, r.uniform(0, 6.283), w * 0.95 * np.sqrt(r.random())
        c = np.array((x + SUN.x * z + d * np.cos(a), y + SUN.y * z + d * np.sin(a), z))
        V.append(c + q * min(0.006 * (1 - r.random()) ** -0.45, 0.024))
        F.append(f + 6 * i)
    me = bpy.data.meshes.new("Motes")
    me.from_pydata(np.concatenate(V).tolist(), [], np.concatenate(F).tolist())
    mat = bpy.data.materials.new("MAT_Sietch_Mote")
    t = Tree(mat.node_tree)
    t.nodes.clear()
    e = t.n("ShaderNodeEmission", "In The Sun")
    e.inputs["Color"].default_value, e.inputs["Strength"].default_value = (1.0, 0.86, 0.66, 1), 5.0
    t.l((e, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    mat.cycles.emission_sampling = "NONE"
    me.materials.append(mat)
    ob = bpy.data.objects.new("Motes", me)
    ob.parent = root
    for k in ("visible_shadow", "visible_diffuse", "visible_volume_scatter"):
        setattr(ob, k, False)
    col.objects.link(ob)
