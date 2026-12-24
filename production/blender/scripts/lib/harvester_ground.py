"""What the harvester does to the sand: the prints of its twelve belts, and between them the pale scar where the crust of spice was taken.

The marks are one picture of heights, laid along the way of the machine (380 by 64 metres, five centimetres a point), and the sand of the desert
(lib/sand_shader) reads it: near the camera its triangles really move. The prints are fixed to the ground; `Harvester Run`, in metres, tells how
far the machine has come: ahead of each belt the sand is still whole. Older marks are half filled by the wind."""
from __future__ import annotations

from pathlib import Path

import numpy as np
from scipy.ndimage import gaussian_filter, gaussian_filter1d, zoom

import harvester_plan as P
import harvester_tracks as T

ROOT = Path(__file__).resolve().parents[2]
FILE = ROOT / "cache" / "harvester" / "traces.exr"
CELL, BACK, AHEAD, SIDE = 0.05, 270.0, 110.0, 32.0
CUT, INNER = 15.5, 17.6       # half width of what the mandibles take; from here on it is the belts' ground
SUNK = 0.12                   # the shoes press the sand down by this much; the machine stands so much lower
UNITS = ("fore", "mid", "hind")
PASS = [float(-P.UNIT * T.unit_at(w)[1]) for w in UNITS]               # where each pair stands along the way, from the middle of the machine


def _noise(shape, size, seed):
    """Smooth noise around 0, about 1 high; size: width of its lumps in points."""
    k = max(size / 4.0, 1.0)
    small = np.random.default_rng(seed).standard_normal((int(np.ceil(shape[0] / k)) + 8, int(np.ceil(shape[1] / k)) + 8)).astype(np.float32)
    small = gaussian_filter(small, size / k / 2.2)
    big = zoom(small, k, order=1)[:shape[0], :shape[1]] if k > 1 else small[:shape[0], :shape[1]]
    return big / big.std()


def _line(n, size, seed):
    q = gaussian_filter1d(np.random.default_rng(seed).standard_normal(n).astype(np.float32), size)
    return q / q.std()


def _shoes(l, s, phase):
    """What the shoes of one belt leave: l across the belt, s along the way, in metres from the middle of the belt."""
    w, p = P.UNIT * P.TRACK["belt"], P.UNIT * P.PITCH
    y = ((s / p + phase) % 1.0 - 0.5) * p                              # from the middle of a shoe
    h = np.where(np.abs(y) > 0.455 * p, 0.065, 0.0)                    # the ridge left between two shoes
    a = np.abs(l)
    h = np.where((np.abs(-y - 0.20 * (a - 0.245 * w)) < 0.11) & (a < 0.49 * w), -0.19, h)
    return np.where((np.abs(a - 0.475 * w) < 0.12) & (np.abs(y) < 0.36 * p), -0.085, h)


def traces():
    """Heights after the first, second and third pair of belts, and how much spice is left (1 everywhere it did not go). Rows: from right to left."""
    n, m = int((BACK + AHEAD) / CELL), int(2 * SIDE / CELL)
    s = ((np.arange(n) + 0.5) * CELL - BACK).astype(np.float32)
    l = ((np.arange(m) + 0.5) * CELL - SIDE).astype(np.float32)
    rough, lumps, broad = _noise((m, n), 5, 1), _noise((m, n), 16, 2), _noise((m, n), 60, 3)
    h, left, states = np.zeros((m, n), np.float32), np.ones((m, n), np.float32), []
    wide = P.UNIT * P.TRACK["belt"] / 2
    for k, w in enumerate(UNITS):
        x = P.UNIT * T.unit_at(w)[0]
        gap = np.full(m, 99.0, np.float32)                             # to the nearest edge of a belt of this pair: < 0 inside
        for side in (1, -1):
            for b in (-1, 1):
                c = side * x + b * P.UNIT * T.BELT
                rows = np.where(np.abs(l - c) < wide + 0.6)[0]
                q = l[rows] - c
                gap[rows] = np.minimum(gap[rows], np.abs(q) - wide)
                under = np.clip(0.5 - (np.abs(q) - wide) / 0.10, 0, 1)[:, None]
                mark = gaussian_filter(_shoes(q[:, None], s[None], 0.37 * k + 0.21 * side + 0.13 * b).astype(np.float32), 1.3)
                h[rows] = h[rows] * (1 - under) + (mark * (0.92 + 0.10 * broad[rows]) - SUNK - 0.03 * k) * under
        near = np.where((gap > 0) & (gap < 1.2))[0]                    # the sand they push aside
        d = gap[near][:, None]
        h[near] += 0.105 * np.exp(-((d - 0.16) / 0.20) ** 2) * np.clip(1 + 0.45 * lumps[near] + 0.25 * rough[near], 0.1, 2.2)
        left = np.minimum(left, np.clip(0.70 + 0.55 * (gap[:, None] - 0.05), 0.70, 1.0))
        states.append(h + (0.012 * rough + 0.018 * lumps) * np.clip(1.2 - gap / 0.6, 0, 1)[:, None])
    # between them: what the mandibles and the crown leave behind the funnel
    a = np.abs(l)[:, None]
    edge = a - CUT - 0.55 * _line(n, 70, 5)[None] * np.where(l > 0, 1, 0)[:, None] - 0.55 * _line(n, 70, 6)[None] * np.where(l > 0, 0, 1)[:, None]
    ring = P.UNIT * 1.90
    arc = np.sqrt(np.clip(ring ** 2 - a ** 2, 0, None))
    way = np.where(a < ring, s[None] + arc, 0.42 * s[None] + 1.05 * (a - ring) + 40.0)
    fine, wide_, stripe = (_line(12000, q, i) for q, i in ((3.2, 7), (13.0, 8), (22.0, 9)))
    at = (way + BACK + 60.0) / CELL
    pick = lambda q: np.interp(at.ravel(), np.arange(12000), q).reshape(at.shape).astype(np.float32)
    inside = np.clip(0.5 - edge / 0.9, 0, 1) ** 1.3
    floor = -0.34 + 0.030 * pick(fine) + 0.055 * pick(wide_) + 0.035 * lumps + 0.010 * rough + 0.10 * np.exp(-((a - ring) / 0.55) ** 2)
    bank = 0.30 * np.exp(-((edge - 0.55) / 0.62) ** 2) * np.clip(1 + 0.30 * broad + 0.22 * lumps, 0.25, 2)
    cut = floor * inside + bank * np.clip(1 - inside * 0.8, 0, 1)
    some = np.clip(0.05 + 0.20 * np.clip(pick(stripe) - 0.35, 0, 1.2) + 0.07 * np.clip(broad, 0, 2), 0.03, 0.55)
    scar = 1 - inside * (1 - some)
    middle = (a < INNER)
    # the wind fills what is old
    soft = np.clip((s + 215.0) / 130.0, 0, 1) ** 1.2
    old = np.clip((s + 265.0) / 110.0, 0, 1) ** 0.8
    out = [np.where(middle, cut, q) for q in states]
    out = [(gaussian_filter(q, 5) * (1 - soft) + q * soft) * old for q in out]
    left = np.where(middle, scar, left)
    left = 1 - (1 - left) * np.clip((s + 262.0) / 150.0, 0, 1)
    fade = np.clip((SIDE - 0.4 - a) / 1.0, 0, 1)
    return np.stack([q * fade for q in out] + [left], -1).astype(np.float32)


def picture():
    """The marks as a file, made once."""
    if not FILE.exists():
        import Imath
        import OpenEXR
        q = traces()[::-1].astype(np.float16)                          # the first row of a picture is its top
        FILE.parent.mkdir(parents=True, exist_ok=True)
        head = OpenEXR.Header(q.shape[1], q.shape[0])
        head["channels"] = {k: Imath.Channel(Imath.PixelType(Imath.PixelType.HALF)) for k in "RGBA"}
        head["compression"] = Imath.Compression(Imath.Compression.ZIP_COMPRESSION)
        f = OpenEXR.OutputFile(str(FILE), head)
        f.writePixels({k: q[..., i].tobytes() for i, k in enumerate("RGBA")})
        f.close()
    return FILE


ROLL = 1e-4                                                            # radians of the camera for a metre of the machine: a sixth of a degree at the very most


def carried(t):
    """How far the machine has come, read from the camera (see aim)."""
    def height(axis, label):
        v = t.n("ShaderNodeVectorTransform", label, vector_type="VECTOR", convert_from="CAMERA", convert_to="WORLD")
        v.inputs[0].default_value = axis
        s = t.n("ShaderNodeSeparateXYZ")
        t.l((v, 0), (s, 0))
        return s.outputs[2]
    side, ahead = height((1, 0, 0), "Side Of The Camera"), height((0, 0, 1), "Axis Of The Camera")
    level = t.math("SQRT", t.math("SUBTRACT", 1.0, t.math("MULTIPLY", ahead, ahead)))
    return t.math("DIVIDE", t.math("DIVIDE", side, level), ROLL, label="Metres In The Roll")


def aim(cam, metres):
    """For a film. As soon as a material changes, Cycles cuts again the relief of everything that wears it: ten seconds and more for each frame. So the sand
    does not change: it reads how far the machine has come in the roll of the camera, a hundredth of a degree for two metres, which nobody can see."""
    from mathutils import Matrix
    cam.rotation_euler = (cam.rotation_euler.to_matrix() @ Matrix.Rotation(metres * ROLL, 3, "Z")).to_euler("XYZ", cam.rotation_euler)


def mark(place, yaw):
    """Makes the sand of the desert read the marks, for a machine that heads along `yaw` (degrees) and passes at `place`."""
    import bpy
    import sand_shader
    from bl_nodes import Tree
    mat = sand_shader.build_erg_sand()
    nt = mat.node_tree
    if "Harvester Run" in nt.nodes:
        return mat
    t = Tree(nt)
    op = lambda name: lambda a, b, label=None: t.math(name, a, b, label=label)
    add, mul, sub = op("ADD"), op("MULTIPLY"), op("SUBTRACT")
    c, d = float(np.cos(np.radians(yaw))), float(np.sin(np.radians(yaw)))
    here = t.vmath("SUBTRACT", (nt.nodes["Geometry"], "Position"), (float(place[0]), float(place[1]), 0.0), label="From The Harvester")
    s, l = t.vmath("DOT_PRODUCT", here, (c, d, 0.0), label="Along Its Way"), t.vmath("DOT_PRODUCT", here, (-d, c, 0.0), label="Across Its Way")
    uv = t.n("ShaderNodeCombineXYZ", "Place On The Marks")
    t.l(t.math("DIVIDE", add(s, BACK), BACK + AHEAD), (uv, 0))
    t.l(t.math("DIVIDE", add(l, SIDE), 2 * SIDE), (uv, 1))
    im = t.n("ShaderNodeTexImage", "Harvester Marks", interpolation="Cubic", extension="EXTEND")
    im.image = bpy.data.images.load(str(picture()), check_existing=True)
    im.image.colorspace_settings.name, im.image.alpha_mode = "Non-Color", "CHANNEL_PACKED"
    t.l((uv, 0), (im, "Vector"))
    rgb = t.n("ShaderNodeSeparateColor", "After Each Pair")
    t.l((im, "Color"), (rgb, 0))
    a = t.math("ABSOLUTE", l)
    nose = sub(P.UNIT * 16.8, mul(t.math("POWER", t.math("DIVIDE", a, P.UNIT), 4.0), P.UNIT * 0.032), "Edge Of The Work")
    middle = t.math("LESS_THAN", a, INNER, label="Between The Belts")

    def told(name):
        """A number that is set from outside."""
        v = t.n("ShaderNodeValue", name)
        v.outputs[0].default_value = 0.0
        return v, 0

    def left_by(name):
        """What the machine has left once it has come as far as the node `name` says: the height of the marks, the share of the spice."""
        run = told(name)
        if name == "Harvester Run":
            run = add(run, mul(carried(t), told("Carried By The Camera")))
        far = sub(s, run, "Ahead Of The Machine")
        gone = lambda at, soft: t.map_range(sub(far, at), -soft, soft, 1.0, 0.0)
        h = t.mix_float(gone(PASS[1], 0.4), mul(rgb.outputs[0], gone(PASS[0], 0.4)), rgb.outputs[1])
        h = t.mix_float(gone(PASS[2], 0.4), h, rgb.outputs[2], label="Behind The Belts")
        taken = gone(nose, 0.7)
        wave = mul(t.math("EXPONENT", mul(t.math("POWER", t.math("DIVIDE", sub(sub(far, nose), 0.9), 1.3), 2.0), -1.0)), t.map_range(a, CUT - 2.5, CUT + 0.5, 0.42, 0.0), "Sand It Pushes")
        h = t.mix_float(middle, h, add(mul(rgb.outputs[2], taken), wave), label="Marks Of The Harvester")
        return h, sub(1.0, mul(sub(1.0, (im, "Alpha")), t.mix_float(middle, gone(PASS[0], 0.4), taken)), "Spice That Is Left")
    turned = lambda h, left: t.math("MAXIMUM", t.map_range(left, 0.80, 0.97, 1.0, 0.0), t.map_range(t.math("ABSOLUTE", h), 0.015, 0.05), label="Turned Over")
    h, left = left_by("Harvester Run")
    # the relief has its own copy of the ripples and of the marks: it stays as it was cut while the rest moves on, and Cycles has nothing to cut again
    cut, bare = left_by("Harvester Run Of The Relief")

    def between(sock, new):
        """Puts a node between a socket and all that reads it."""
        for k in [k for k in nt.links if k.from_socket == sock and k.to_node != new.node]:
            q = k.to_socket
            nt.links.remove(k)
            nt.links.new(new, q)

    spice = nt.nodes["Masks RGB"].outputs[2]
    between(spice, mul(spice, left, "Spice After The Harvester"))
    g = nt.nodes["Sand Surface"]
    under = t.n("ShaderNodeGroup", "Sand Surface Of The Relief")
    under.node_tree = g.node_tree
    for k in g.inputs:
        if k.links:
            nt.links.new(k.links[0].from_socket, under.inputs[k.name])
        else:
            under.inputs[k.name].default_value = k.default_value
    for node, gone in ((g, turned(h, left)), (under, turned(cut, bare))):   # no ripples on sand that was turned over
        for k in ("Ripple Mask", "Megaripple", "Streak Mask"):
            old = node.inputs[k].links[0].from_socket
            nt.links.new(mul(old, sub(1.0, mul(gone, 0.92)), f"{k} After"), node.inputs[k])
    bump = t.n("ShaderNodeBump", "Bump Of The Marks")                  # where the sand is not cut in relief, or was cut for another moment
    bump.inputs["Distance"].default_value = 1.0
    t.l(sub(h, mul(cut, (nt.nodes["Is Displaced"], "Fac")), "Not In The Relief"), (bump, "Height"))
    t.l((bump, "Normal"), g.inputs["Normal"])
    for k in [k for k in nt.links if k.from_node == g and k.from_socket.name == "Height"]:
        q = k.to_socket
        nt.links.remove(k)
        nt.links.new(under.outputs["Height"], q)
    disp = nt.nodes["Sand Displacement"]
    old = disp.inputs["Height"].links[0].from_socket
    nt.links.new(add(old, cut, "Relief And Marks"), disp.inputs["Height"])
    return mat


def run(metres, key=None):
    """How far the machine has come."""
    v = _value("Harvester Run")
    v.default_value = metres
    if key is not None:
        v.keyframe_insert("default_value", frame=key)


def by_camera():
    """From now on the sand reads it in the roll of the camera: see aim."""
    run(0.0)
    _value("Carried By The Camera").default_value = 1.0


def relief(metres):
    """Cuts the relief of the marks for this place of the machine. Elsewhere, and later, they are only drawn."""
    _value("Harvester Run Of The Relief").default_value = metres


def _value(name):
    import bpy
    return bpy.data.materials["MAT_ErgSand"].node_tree.nodes[name].outputs[0]
