"""Sand blown over the ornithopter at rest. The wind runs towards +x.

over_the_craft()   what the stream torn from the back and the wings looks like from above: it hugs them, leaves
                   their edges almost level, thickens and dies out down the wind
over_the_ground()  the same for the grains that run and leap over the sand, knee-high
outward()          the dust that the beating wings throw out all around, in waves, one per beat
veil()             any of them as a glowing veil in filaments (a voxel grid computed for every frame)
snakes()           thin braided streams on the sand, around the craft and far beyond
"""
from __future__ import annotations

import bpy
import numpy as np
from scipy.ndimage import gaussian_filter

import sand_rest as S
import wind_fx as X
from bl_nodes import Tree, set_modifier_inputs, socket


def over_the_craft(g, H, hx, hy, hcell, cell=0.04, before=1.5, after=12.0, fall=0.10):
    """What the flow over the craft needs to know, seen from above: height of the stream, how much sand is in it, how thick it is."""
    k = int(round(cell / g["fine"]))
    Z, t = g["Z"], g["t"]
    ny, nx = Z.shape[0] // k, Z.shape[1] // k
    block = lambda a: a[: ny * k, : nx * k].reshape(ny, k, nx, k)
    top, sand = block(Z).max((1, 3)), block(t).mean((1, 3))
    c = k * g["fine"]
    pad = ((0, 0), (int(before / c), int(after / c)))
    top, sand = np.pad(top, pad, constant_values=S.NOTHING), np.pad(sand, pad)
    x0, y0 = g["a"][0] - pad[1][0] * c, g["a"][1]
    ny, nx = top.shape
    x, y = x0 + (np.arange(nx) + 0.5) * c, y0 + (np.arange(ny) + 0.5) * c
    ground = S.sample(H, hx, hy, hcell, *np.meshgrid(x, y)).astype(np.float32)
    on = top > S.NOTHING
    high = np.where(on, top, ground)
    E, G, B = np.empty_like(high), np.zeros_like(high), np.zeros_like(high)
    level, load, far = np.full(ny, -1e9, np.float32), np.zeros(ny, np.float32), np.full(ny, 99.0, np.float32)
    for j in range(nx):                                                    # walk down the wind
        level = np.maximum(high[:, j], level - c * fall)
        skims = on[:, j] & (high[:, j] > level - 0.05)                       # the stream touches the craft here
        load = load * np.exp(-c / np.where(skims, 1.6, 3.4)) + np.where(skims, c * (0.45 + 22 * np.minimum(sand[:, j], 0.03)), 0)
        far = np.where(skims, 0, far + c)
        E[:, j], G[:, j], B[:, j] = level, load, 0.055 + 0.060 * np.minimum(far, 12)
    spread = lambda a, s: gaussian_filter(a, (s / c, 1.5 * s / c))
    edge = np.clip((x[-1] - x) / 4.0, 0, 1)[None]
    return dict(E=spread(E, 0.05), G=np.clip(spread(G, 0.05), 0, 1.4) * edge, B=spread(B, 0.08), x0=x0, y0=y0, cell=c, low=0.9, high=5.7)


def over_the_ground(H, hx, hy, hcell, terrain, place, half=(36.0, 27.0), cell=0.20, knee=0.26):
    """Grains leaping over the sand around the craft."""
    nx, ny = int(2 * half[0] / cell), int(2 * half[1] / cell)
    x, y = place[0] - half[0] + (np.arange(nx) + 0.5) * cell, place[1] - half[1] + (np.arange(ny) + 0.5) * cell
    gx, gy = np.meshgrid(x, y)
    z = terrain.height(gx, gy).astype(np.float32)
    fy, fx = H.shape
    inside = (gx > hx + 0.5) & (gx < hx + fx * hcell - 0.5) & (gy > hy + 0.5) & (gy < hy + fy * hcell - 0.5)
    soft = gaussian_filter(H, 0.12 / hcell)
    z[inside] = S.sample(soft, hx, hy, hcell, gx[inside], gy[inside])
    fade = lambda a, h: np.clip((h - np.abs(a)) / 9.0, 0, 1)
    G = (fade(gx - place[0], half[0]) * fade(gy - place[1], half[1])).astype(np.float32)
    return dict(E=z, G=0.8 * G * G * (3 - 2 * G), B=np.full_like(z, knee), x0=x[0] - cell / 2, y0=y[0] - cell / 2, cell=cell, low=float(z.min()) - 0.1, high=float(z.max()) + 4.2 * knee, absolute=True)


def outward(terrain, place, yaw=0.0, half=24.0, cell=0.20, much=1.0):
    """Dust under the craft in flight: hardly any right below, a bank that swells from 6 to 15 metres, nothing beyond 23."""
    n = int(2 * half / cell)
    x, y = place[0] - half + (np.arange(n) + 0.5) * cell, place[1] - half + (np.arange(n) + 0.5) * cell
    gx, gy = np.meshgrid(x, y)
    z = terrain.height(gx, gy).astype(np.float32)
    dx, dy = gx - place[0], gy - place[1]
    d = np.hypot(dx, dy)
    ramp = lambda a, b: (lambda t: t * t * (3 - 2 * t))(np.clip((d - a) / (b - a), 0, 1))
    a = np.radians(yaw)
    aside = np.abs(dx * np.cos(a) + dy * np.sin(a)) / np.maximum(d, 0.5)      # the wings blow harder on the sides
    G = much * ramp(3.0, 9.5) * (1 - ramp(13.0, 0.96 * half)) * (0.70 + 0.40 * aside)
    B = 0.25 + (2.2 + 0.8 * aside) * ramp(4.0, 15.0)
    return dict(E=z, G=G.astype(np.float32), B=B.astype(np.float32), x0=x[0] - cell / 2, y0=y[0] - cell / 2, cell=cell, low=float(z.min()) - 0.1, high=float(z.max()) + 5.8, bank=True)


def _picture(name, m, z0):
    """The three maps as one picture the node trees can read."""
    ny, nx = m["E"].shape
    im = bpy.data.images.get(name)
    if im is not None:
        bpy.data.images.remove(im)
    im = bpy.data.images.new(name, nx, ny, float_buffer=True, is_data=True)
    px = np.stack([m["E"] - z0, m["G"], m["B"], np.ones_like(m["E"])], -1).astype(np.float32)
    im.pixels.foreach_set(px.ravel())
    im.update()
    im.pack()
    return im


def _start(name, more=()):
    """What both groups share: their inputs, the clock, the place of a voxel, what the maps say there."""
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.is_modifier = True
    socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
    socket(ng, "Maps", "INPUT", "NodeSocketImage")
    socket(ng, "Corner", "INPUT", "NodeSocketVector")
    socket(ng, "Extent", "INPUT", "NodeSocketVector")
    socket(ng, "Wind Speed", "INPUT", "NodeSocketFloat", 14.0, 0.0, 60.0)
    socket(ng, "Time Offset", "INPUT", "NodeSocketFloat", 0.0)
    for n, v in more:
        socket(ng, n, "INPUT", "NodeSocketFloat", v)
    socket(ng, "Extinction", "INPUT", "NodeSocketFloat", 1.0, 0.0, 20.0)
    socket(ng, "Voxel", "INPUT", "NodeSocketVector")
    socket(ng, "Material", "INPUT", "NodeSocketMaterial")
    socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")
    t = Tree(ng)
    gin = t.n("NodeGroupInput", "In")
    clock = t.math("ADD", (t.n("GeometryNodeInputSceneTime", "Scene Time"), "Seconds"), (gin, "Time Offset"), label="Wind Time")
    p = t.n("ShaderNodeSeparateXYZ", "Voxel")
    t.l((t.n("GeometryNodeInputPosition", "Position"), 0), (p, 0))
    uv = t.vmath("DIVIDE", t.vmath("SUBTRACT", t.nodes["Position"].outputs[0], (gin, "Corner")), (gin, "Extent"), label="On the Maps")
    im = t.n("GeometryNodeImageTexture", "Stream", interpolation="Linear", extension="CLIP")
    t.l((gin, "Maps"), (im, "Image"))
    t.l(uv, (im, "Vector"))
    q = t.n("FunctionNodeSeparateColor", "Height, Load, Thickness")
    t.l((im, 0), (q, 0))
    return ng, t, gin, clock, p, q


def _finish(t, gin, d, edge_of):
    """From the extinction at each voxel to the veil."""
    d = t.math("MAXIMUM", t.math("SUBTRACT", t.math("MULTIPLY", d, t.map_range(edge_of, 0.0, 0.05)), 0.008), 0.0, label="Extinction")
    cube = t.n("GeometryNodeVolumeCube", "Veil Grid")
    t.l(d, (cube, "Density"))
    t.l((gin, "Corner"), (cube, "Min"))
    t.l(t.vmath("ADD", (gin, "Corner"), (gin, "Extent")), (cube, "Max"))
    ext = t.n("ShaderNodeSeparateXYZ", "Extent Of")
    t.l((gin, "Extent"), (ext, 0))
    size = t.n("ShaderNodeMath", "Coarser in the 3D View", operation="MULTIPLY_ADD")
    t.l((t.n("GeometryNodeIsViewport", "Is Viewport"), 0), size.inputs[0])
    size.inputs[1].default_value, size.inputs[2].default_value = 2.0, 1.0
    vox = t.n("ShaderNodeSeparateXYZ", "Voxel Size")                         # long along the wind, thin across: that is how filaments are
    t.l((gin, "Voxel"), (vox, 0))
    for ax in "XYZ":
        t.l(t.math("MAXIMUM", t.math("DIVIDE", (ext, ax), t.math("MULTIPLY", (vox, ax), (size, 0))), 4.0), (cube, f"Resolution {ax}"))
    setm = t.n("GeometryNodeSetMaterial", "Veil Material")
    t.l((cube, "Volume"), (setm, "Geometry"))
    t.l((gin, "Material"), (setm, "Material"))
    any_ = t.n("GeometryNodeSwitch", "Nothing To Work Out Without Sand", input_type="GEOMETRY")
    t.l(t.math("GREATER_THAN", (gin, "Extinction"), 0.0), (any_, "Switch"))
    t.l((setm, "Geometry"), (any_, "True"))
    t.l((any_, 0), (t.n("NodeGroupOutput", "Out"), "Geometry"))


def _stream():
    """GN_SandOverCraft: filaments that run with the wind."""
    if "GN_SandOverCraft" in bpy.data.node_groups:
        return bpy.data.node_groups["GN_SandOverCraft"]
    ng, t, gin, clock, p, q = _start("GN_SandOverCraft")
    along, across = (p, "X"), (p, "Y")
    run = t.math("SUBTRACT", along, t.math("MULTIPLY", t.math("MULTIPLY", (gin, "Wind Speed"), 0.55), clock), label="With the Grains")

    def noise(x, y, z, label, detail=2.0, rough=0.55):
        v = t.n("ShaderNodeCombineXYZ", label + " Coords")
        for k, c in enumerate((x, y, z)):
            t._feed(v.inputs[k], c)
        n = t.n("ShaderNodeTexNoise", label, noise_dimensions="3D")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1.0, detail, rough
        t.l((v, 0), (n, "Vector"))
        return n
    k = lambda a, b: t.math("MULTIPLY", a, b)
    thick = q.outputs[2]
    eddy = t.n("ShaderNodeSeparateXYZ", "Eddies")                           # they grow with the distance to the craft
    t.l((noise(k(run, 0.9), k(across, 1.1), t.math("ADD", k((p, "Z"), 1.1), k(clock, 0.8)), "Turbulence", 1.0), "Color"), (eddy, 0))
    push = lambda c, ax, m: t.math("ADD", c, k(k(t.math("SUBTRACT", (eddy, ax), 0.5), thick), m))
    y, z = push(across, "Y", 1.6), push((p, "Z"), "Z", 1.5)
    above = t.math("SUBTRACT", z, q.outputs[0], label="Above the Stream")
    side = t.math("DIVIDE", above, thick)
    up = t.math("EXPONENT", k(t.math("MAXIMUM", side, 0.0), -1.0), label="Thins Out Above")
    down = t.math("EXPONENT", k(t.math("MINIMUM", side, 0.0), 1.3), label="Falls Below")
    streak = t.map_range((noise(k(run, 0.36), k(y, 4.2), k(z, 3.4), "Streaks"), "Factor"), 0.42, 0.70, 0.015, 1.0, label="Streaks")
    thread = t.map_range((noise(k(run, 0.9), k(y, 13.0), k(z, 10.0), "Threads", 1.0), "Factor"), 0.38, 0.64, 0.25, 1.0, label="Threads")
    gust = t.map_range((noise(k(run, 0.16), k(y, 0.30), k(clock, 0.35), "Gusts", 1.0), "Factor"), 0.36, 0.66, 0.10, 1.0, label="Gusts")
    d = t.math("DIVIDE", k(q.outputs[1], (gin, "Extinction")), thick, label="Spreads, So Thins")   # as much sand in a thicker stream
    for f in (up, down, streak, thread, gust):
        d = k(d, f)
    _finish(t, gin, d, q.outputs[1])
    return ng


def _bank():
    """GN_SandOutward: what beating wings throw out. A skin of sand races along the ground in streaks; further out it rises
    in billows that roll away from the craft, higher at each beat."""
    if "GN_SandOutward" in bpy.data.node_groups:
        return bpy.data.node_groups["GN_SandOutward"]
    ng, t, gin, clock, p, q = _start("GN_SandOutward", (("Beats Per Second", 3.0), ("Reaches", 1000.0)))
    k = lambda a, b, label=None: t.math("MULTIPLY", a, b, label=label)
    away = t.math("MAXIMUM", t.math("SQRT", t.math("ADD", k((p, "X"), (p, "X")), k((p, "Y"), (p, "Y")))), 0.3, label="Away From The Craft")
    speed = k((gin, "Wind Speed"), 0.55)
    run = t.math("SUBTRACT", away, k(speed, clock), label="With the Grains")
    above = t.math("SUBTRACT", (p, "Z"), q.outputs[0], label="Above the Sand")

    def noise(label, round_, out, up, detail):
        """Noise carried outwards; round the craft it closes on itself (the fourth dimension carries the way out)."""
        v = t.n("ShaderNodeCombineXYZ", label + " Coords")
        t.l(k(t.math("DIVIDE", (p, "X"), away), round_), (v, "X"))
        t.l(k(t.math("DIVIDE", (p, "Y"), away), round_), (v, "Y"))
        t._feed(v.inputs["Z"], up)
        n = t.n("ShaderNodeTexNoise", label, noise_dimensions="4D")
        n.inputs["Scale"].default_value, n.inputs["Detail"].default_value, n.inputs["Roughness"].default_value = 1.0, detail, 0.56
        t.l((v, 0), (n, "Vector"))
        t.l(k(run, out), (n, "W"))
        return n.outputs["Factor"] if "Factor" in n.outputs else n.outputs["Fac"]
    size = t.math("MAXIMUM", q.outputs[2], 0.05)
    high = t.math("DIVIDE", above, size, label="Height In The Bank")
    puff = noise("Billows", 5.2, 0.42, t.math("SUBTRACT", k(above, 0.62), k(clock, 0.55)), 5.0)
    beats = (gin, "Beats Per Second")
    wave = t.math("COSINE", k(t.math("SUBTRACT", k(t.math("DIVIDE", away, speed), beats), k(clock, beats)), 2 * np.pi), label="One Per Beat")
    top = t.math("ADD", t.math("ADD", 0.30, k(t.math("SUBTRACT", puff, 0.5), 5.2)), k(wave, 0.13), label="Top Of The Billows")
    body = t.map_range(t.math("SUBTRACT", top, high), 0.0, 0.38, label="Billow")
    streak = t.map_range(noise("Streaks", 34.0, 0.45, k(above, 2.0), 1.0), 0.44, 0.68, 0.0, 1.0, label="Streaks")
    skin = k(k(t.math("EXPONENT", k(t.math("MAXIMUM", above, 0.0), -7.5)), streak), t.map_range(away, 1.5, 6.0, 0.0, 2.2), label="Skin")
    mist = k(k(t.math("EXPONENT", k(t.math("MAXIMUM", high, 0.0), -1.5)), 0.11), t.map_range(puff, 0.36, 0.62), label="Fine Dust Above")
    d = t.math("ADD", k(q.outputs[1], t.math("ADD", body, mist)), k(skin, t.map_range(away, 21.0, 12.0, 0.0, 1.0)), label="Bank And Skin")
    d = k(k(d, (gin, "Extinction")), t.map_range(above, -0.05, 0.02))
    d = k(d, t.map_range(t.math("SUBTRACT", (gin, "Reaches"), away), 0.0, 4.0, label="Not Yet There"))
    _finish(t, gin, d, t.map_range(away, 23.4, 21.5, 0.0, 1.0))
    return ng


def veil(name, m, origin, wind=14.0, time=0.0, much=1.0, voxel=(0.15, 0.028, 0.025), beats=3.0):
    """m: what over_the_craft() or over_the_ground() gave; origin: a point on the ground under the craft."""
    col = X.fx_collection()
    old = bpy.data.objects.get(name)
    if old is not None:
        bpy.data.objects.remove(old)
    ob = bpy.data.objects.new(name, bpy.data.meshes.new(name))
    ob.location = origin
    col.objects.link(ob)
    ny, nx = m["E"].shape
    mod = ob.modifiers.new("Sand Veil", "NODES")
    mod.node_group = _bank() if m.get("bank") else _stream()
    down = origin[2] if m.get("absolute") or m.get("bank") else 0.0
    low, high = m["low"] - down, m["high"] - down
    lo = (m["x0"] - origin[0], m["y0"] - origin[1], low)
    set_modifier_inputs(mod, Maps=_picture(name + "_Maps", m, origin[2]), Corner=lo, Extent=(nx * m["cell"], ny * m["cell"], high - low), Extinction=much, Voxel=voxel,
                        Material=X.veil_material(bank=bool(m.get("bank"))), **{"Wind Speed": wind, "Time Offset": time, "Beats Per Second": beats})
    return ob


def snakes(H, hx, hy, hcell, terrain, place, wind=14.0, time=0.0, sun=None, far=420.0, much=1.0, shine=1.5):
    """Three thin sheets over the ground, fine around the craft, coarse far away. shine: grains lit from behind are
    brighter than sand that lies."""
    col = X.fx_collection()
    r = np.concatenate([[0.0], np.geomspace(0.35, far, 250)])
    a = np.radians(np.arange(0, 360, 0.75))
    R, A = np.meshgrid(r, a, indexing="ij")
    gx, gy = place[0] + 1.0 + R * np.cos(A), place[1] + R * np.sin(A)
    z = terrain.height(gx, gy) + 0.045
    soft = gaussian_filter(H, 0.07 / hcell)
    ny, nx = H.shape
    e = np.minimum(np.minimum(gx - hx, hx + nx * hcell - gx), np.minimum(gy - hy, hy + ny * hcell - gy))
    w = np.clip((e - 0.4) / 2.5, 0, 1)
    z = np.where(w > 0, w * S.sample(soft, hx, hy, hcell, gx, gy) + (1 - w) * z, z)
    n, m = R.shape
    i, j = np.arange(n - 1)[:, None] * m + np.arange(m)[None], np.arange(n - 1)[:, None] * m + (np.arange(m)[None] + 1) % m
    quads = np.stack([i, i + m, j + m, j], -1).reshape(-1, 4).astype(np.int32)
    fade = np.clip((far - R) / (0.5 * far), 0, 1).astype(np.float32)
    fps = bpy.context.scene.render.fps
    me = bpy.data.meshes.new("FX_SandDrift")
    me.vertices.add(R.size)
    me.vertices.foreach_set("co", np.stack([gx - place[0], gy - place[1], z], -1).astype(np.float32).ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set("vertex_index", quads.ravel())
    me.polygons.add(len(quads))
    me.polygons.foreach_set("loop_start", np.arange(0, quads.size, 4, dtype=np.int32))
    me.attributes.new("fade", "FLOAT", "POINT").data.foreach_set("value", fade.ravel())
    me.update()
    me.shade_smooth()
    me.materials.append(None)
    for k, (hgt, op) in enumerate([(0.045, 0.85), (0.11, 0.45), (0.23, 0.22)]):
        name = f"FX_SandDrift_{k}"
        if name in bpy.data.objects:
            bpy.data.objects.remove(bpy.data.objects[name])
        ob = bpy.data.objects.new(name, me)
        ob.location = (*place, hgt)
        ob.visible_shadow = False
        col.objects.link(ob)
        mat = X.drift_material(k, min(op * much, 0.95), wind)
        X.drive_seconds(mat.node_tree.nodes["Wind Time"], fps, time)
        if sun is not None:
            for q in range(3):
                mat.node_tree.nodes["Sun Direction"].inputs[q].default_value = sun[q]
        c = mat.node_tree.nodes["Airborne Sand"].inputs["Color"]
        c.default_value = [min(shine * v, 1.0) for v in c.default_value[:3]] + [1.0]
        ob.material_slots[0].link = "OBJECT"                                          # one mesh, a material for each height
        ob.material_slots[0].material = mat
    return col
