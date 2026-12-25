"""Everything that stands in the sietch: metal, stairs, lamps and their light, water, cloth, people, fallen blocks."""
from __future__ import annotations

import math
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Vector

import sietch as S
import sietch_metal as M
import sietch_scene as C
from bl_nodes import Tree
from parts import to_object

UNIT = 5.0                    # the materials of the machines are drawn for parts five times smaller, under an empty five times larger
ROOT = Path(__file__).resolve().parents[2]


def glow(strength=150.0):
    mat = bpy.data.materials.new("MAT_Sietch_Globe")
    mat["sietch"] = True
    t = Tree(mat.node_tree)
    t.nodes.clear()
    e = t.n("ShaderNodeEmission", "Flame")
    e.inputs["Color"].default_value, e.inputs["Strength"].default_value = (1.0, 0.68, 0.38, 1), strength
    t.l((e, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    mat.cycles.emission_sampling = "NONE"
    return mat


def water():
    mat = bpy.data.materials.new("MAT_Sietch_Water")
    t = Tree(mat.node_tree)
    t.nodes.clear()
    b = t.n("ShaderNodeBsdfPrincipled", "Water")
    b.inputs["Base Color"].default_value, b.inputs["Roughness"].default_value, b.inputs["IOR"].default_value = (0.006, 0.016, 0.017, 1), 0.02, 1.33
    co = t.n("ShaderNodeTexCoord", "Coords")
    wave = t.n("ShaderNodeTexNoise", "Drops Falling")
    wave.inputs["Scale"].default_value, wave.inputs["Detail"].default_value = 1.1, 3.0
    t.l((co, "Object"), (wave, "Vector"))
    bump = t.n("ShaderNodeBump", "Ripples")
    bump.inputs["Distance"].default_value, bump.inputs["Strength"].default_value = 0.05, 0.35
    t.l((wave, "Factor"), (bump, "Height"))
    t.l((bump, 0), (b, "Normal"))
    import sietch_shade
    sietch_shade.water(t, b)
    t.l((b, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    return mat


def cloth(name, colour):
    """Heavy cloth dyed by hand, faded by the suns."""
    mat = bpy.data.materials.new(name)
    mat["sietch"] = True
    t = Tree(mat.node_tree)
    t.nodes.clear()
    co = t.n("ShaderNodeTexCoord", "Coords")
    n = t.n("ShaderNodeTexNoise", "Fading")
    n.inputs["Scale"].default_value, n.inputs["Detail"].default_value = 0.5, 5.0
    t.l((co, "Object"), (n, "Vector"))
    c = t.mix_color(t.map_range((n, "Factor"), 0.35, 0.7, 0.0, 0.30), (*colour, 1), (0.30, 0.17, 0.09, 1))
    w = t.n("ShaderNodeTexWave", "Weave")
    w.inputs["Scale"].default_value = 60.0
    t.l((co, "UV"), (w, "Vector"))
    bump = t.n("ShaderNodeBump", "Threads")
    bump.inputs["Distance"].default_value, bump.inputs["Strength"].default_value = 0.004, 0.5
    t.l((w, "Factor"), (bump, "Height"))
    b = t.n("ShaderNodeBsdfPrincipled", "Cloth")
    t.l(c, (b, "Base Color"))
    b.inputs["Roughness"].default_value, b.inputs["Sheen Weight"].default_value, b.inputs["Specular IOR Level"].default_value = 0.9, 0.35, 0.15
    t.l((bump, 0), (b, "Normal"))
    through = t.n("ShaderNodeBsdfTranslucent", "Light Through")
    t.l(c, (through, "Color"))
    mix = t.n("ShaderNodeMixShader", "Thin")
    mix.inputs[0].default_value = 0.38
    t.l((b, 0), mix.inputs[1])
    t.l((through, 0), mix.inputs[2])
    t.l((mix, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    return mat


def sheet(name, P, mat, col, root, thick=0.0):
    """A grid of points (rows, columns, 3) as an object."""
    m, n = P.shape[:2]
    i = np.arange(m - 1)[:, None] * n + np.arange(n - 1)[None]
    f = np.stack([i, i + 1, i + n + 1, i + n], -1).reshape(-1, 4)
    me = bpy.data.meshes.new(name)
    me.from_pydata(P.reshape(-1, 3).tolist(), [], f.tolist())
    uv = me.uv_layers.new(name="UVMap")
    g = np.stack(np.meshgrid(np.linspace(0, 1, n), np.linspace(0, 1, m)), -1).reshape(-1, 2)
    uv.data.foreach_set("uv", g[f.ravel()].astype(np.float32).ravel())
    me.shade_smooth()
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.parent = root
    col.objects.link(ob)
    if thick:
        ob.modifiers.new("Thick", "SOLIDIFY").thickness = thick
    return ob


def sails(col, root):
    """Long cloths stretched across the court, high up, for the shade; narrow ones hung from the galleries."""
    dyes = [cloth("MAT_Cloth_Rust", (0.17, 0.030, 0.010)), cloth("MAT_Cloth_Ochre", (0.46, 0.205, 0.045)), cloth("MAT_Cloth_Night", (0.040, 0.034, 0.040))]
    r = np.random.default_rng(12)
    at = lambda u, z, out: np.array([np.sin(u / S.COURT) * (S.COURT + 0.045 * z - out), np.cos(u / S.COURT) * (S.COURT + 0.045 * z - out), z])
    n = 0
    for k, u, wide, drop in ((3, -28.2, 2.6, 22.0), (2, 43.0, 2.4, 15.5), (4, -9.3, 1.7, 25.0), (4, 7.4, 1.7, 25.0), (1, -47.5, 2.4, 14.0)):
        lo = S.LEVELS[k, 0] + 0.9
        t, q = np.linspace(0, 1, 60), np.linspace(-1, 1, 15)
        P = np.empty((60, 15, 3))
        phase = r.uniform(0, 6, 3)
        for i, a in enumerate(t):
            z = lo - drop * a
            stir = 0.05 + 0.40 * a ** 1.5
            for j, b in enumerate(q):
                out = 3.9 + stir * (0.6 * np.sin(5.2 * a + phase[0]) + 0.35 * np.sin(2.2 * b + 7 * a + phase[1])) + 0.10 * np.sin(5 * b + phase[2]) * (1 - 0.5 * a)
                P[i, j] = at(u + b * wide * (1 - 0.06 * a) + 0.35 * a * np.sin(3 * a + phase[2]), z, out)
        sheet(f"Cloth_{n}", P, dyes[n % 3], col, root)
        n += 1
    return n


def people(col, root, where):
    """where: (who, x, y, z of the air above the floor or None for the sand, turn in degrees from looking to -y)."""
    import build_fremen as BF
    made = {}
    for who in sorted({w[0] for w in where}):
        c = bpy.data.collections.new(f"FREMEN_{who}")
        BF.figure(who, c)
        made[who] = c
    H = np.load(C.CACHE / "sand.npy")
    # the mesh of the erg lies some 25 cm under its map: the feet go on what is seen, asked before anyone stands there
    bpy.context.view_layer.update()
    seen, O = bpy.context.evaluated_depsgraph_get(), np.array(root.matrix_world.translation)
    zs = []
    for who, x, y, z, turn in where:
        if z is None:
            z = float(C.height(H, x, y)[0])
            hit = bpy.context.scene.ray_cast(seen, tuple(O + (x, y, z + 1.2)), (0, 0, -1), distance=3.0)
            zs.append(hit[1].z - O[2] - 0.025 if hit[0] else z)
        else:
            zs.append(float(S.floor(x, y, z)[0]))
    for i, ((who, x, y, _, turn), z) in enumerate(zip(where, zs)):
        ob = bpy.data.objects.new(f"Fremen_{i:02d}", None)
        ob.instance_type, ob.instance_collection = "COLLECTION", made[who]
        ob.location, ob.rotation_euler = (x, y, z), (0, 0, math.radians(turn))
        ob.parent = root
        col.objects.link(ob)


FILM = None                                                             # the shot that is being made: someone walks in front there


def crowd():
    """Who is where. Seeded: the same people every time."""
    r = np.random.default_rng(21)
    kinds = ("sentinel", "bearer", "elder")
    w = [("sentinel", -55.2, -205, None, 8), ("bearer", -52.6, -206.5, None, -20), ("sentinel", -30, -166.5, 60.0, 15),
         ("sentinel", 3.6, 38, None, -14), ("sentinel", -6.6, 39.5, None, 22), ("elder", -12.5, 15, None, 70), ("bearer", -10.6, 16.4, None, -120), ("bearer", 11, 20.5, None, 30),
         ("sentinel", 23, 7, None, -60), ("elder", 21.4, 5.2, None, 140), ("bearer", -3.5, 27, None, 175), ("elder", -1.2, 64.0, 3.0, 0), ("sentinel", -3.2, 70, 3.0, 200)]
    w += [(kinds[i % 3], x, y, 3.0, t) for i, (x, y, t) in enumerate(((-6.0, 113, 170), (-4.4, 113.8, -150), (7, 116, 60), (16.5, 128, 100), (-20.5, 131, -80), (-19, 150, -40), (4, 161, 10), (13.5, 151, 40), (-9, 105, 20), (18.5, 119, 0), (-1, 98, 170)))]
    # they come in from the desert, one behind the other, and small groups stand in the sun
    for i in range(13 if FILM is None else 0):
        y = -30 + 5.4 * i + r.uniform(-0.9, 0.9)
        w.append((kinds[(i * 2) % 3], -1.2 + 2.6 * math.sin(y * 0.06) + r.uniform(-0.8, 0.8), y, None if y < 41 else 3.0, 180 + r.uniform(-10, 10)))
    for x, y, m in ((-17, 24, 4), (14.5, 29, 3), (25, 21, 4), (-27, 12, 3)):
        for k in range(m):
            a = 2 * math.pi * k / m + r.uniform(-0.3, 0.3)
            w.append((kinds[r.integers(3)], x + 1.15 * math.cos(a), y + 1.15 * math.sin(a), None, math.degrees(a) - 90 + r.uniform(-15, 15)))
    # at the parapets
    for k, (lo, high) in enumerate(S.LEVELS):
        for _ in range(4 if k < 4 else 2):
            u = r.uniform(-56, 56)
            if abs(u) > 96 - lo or abs(u + 1) < 9:
                continue
            a = u / S.COURT
            rho = S.COURT + 0.045 * lo + 2.5
            w.append((kinds[r.integers(3)], np.sin(a) * rho, np.cos(a) * rho, lo + 0.6 * high, -math.degrees(a) + r.uniform(-40, 40)))
    for t in (0.16, 0.31, 0.52, 0.55, 0.83):                     # on the stairs
        a = 2.72 - 1.55 * t
        w.append((kinds[r.integers(3)], np.sin(a) * 45.6, np.cos(a) * 45.6, 29 * t + 2.8, -math.degrees(a) - 90))
    return w


def fallen(col, root, H, mat, seed=5):
    """Blocks at the foot of the cliffs, half in the sand."""
    r = np.random.default_rng(seed)
    src = []
    for k in range(6):
        d = np.load(ROOT / "cache" / "rock" / f"boulder_{k}.npz")
        me = bpy.data.meshes.new(f"Boulder_{k}")
        co, q = d["co"], d["quads"]
        me.vertices.add(len(co))
        me.vertices.foreach_set("co", co.astype(np.float32).ravel())
        me.loops.add(q.size)
        me.loops.foreach_set("vertex_index", q.ravel().astype(np.int32))
        me.polygons.add(len(q))
        me.polygons.foreach_set("loop_start", np.arange(len(q), dtype=np.int32) * 4)
        me.update(calc_edges=True)
        me.shade_smooth()
        me.attributes.new("bed", "FLOAT", "POINT").data.foreach_set("value", d["bed"].astype(np.float32) + 10.0 * k)
        me.materials.append(mat)
        src.append((me, float(np.ptp(co[:, 2]))))
    # the foot: from out in the sand, towards the rock
    n = 0
    for _ in range(520):
        x0 = r.uniform(-330, 340)
        o = np.array([[x0, -345.0 + r.uniform(0, 30), 2.0 + float(C.height(H, x0, -300.0)[0])]])
        go = float(S.probe(o, np.array([[0.0, 1.0, 0.0]]), 260.0)[0])
        if go > 255 or abs(x0 + 50) < 24:
            continue
        size = min(0.42 * (1 - r.random()) ** -0.72, 2.9)
        y = o[0, 1] + go - 0.6 * size - r.exponential(2.0 + 1.2 * size)
        x = x0 + r.normal() * 1.5
        k = int(r.integers(6))
        me, tall = src[k]
        ob = bpy.data.objects.new(f"Block_{n:03d}", me)
        ob.scale = (size, size, size * r.uniform(0.75, 1.0))
        ob.rotation_euler = (*(r.normal(size=2) * 0.22), r.uniform(0, 6.28))
        ob.location = (x, y, float(C.height(H, x, y)[0]) + 0.5 * tall * size * (1 - 2 * r.uniform(0.25, 0.5)))
        ob["sand_level"], ob["dust_reach"] = -0.3 * tall, 1.2
        ob.parent = root
        col.objects.link(ob)
        n += 1
    return n


def furnish(col, root, H, stone, folk=True, lit=1.0):
    import harvester_shader as HS
    from build_fremen import mesh
    mats = HS.materials()
    for m in mats.values():
        m["sietch"] = True
    mats["globe"] = glow()

    def put(name, part, at=(0, 0, 0), turn=0.0, data=None):
        ob = to_object(name, part.scale(1 / UNIT), col, mats) if data is None else bpy.data.objects.new(name, data)
        if data is not None:
            col.objects.link(ob)
        # the wear of the machines is told by the place on the machine: here, high on its back, where only pale sand lies
        if data is None:
            v = np.empty(len(ob.data.vertices) * 3, np.float32)
            ob.data.vertices.foreach_get("co", v)
            ob.data.attributes.new("rest", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", (v.reshape(-1, 3) + np.array([9.0, 1.2, 3.2], np.float32)).ravel())
        ob.scale, ob.location, ob.rotation_euler = (UNIT,) * 3, at, (0, 0, turn)
        ob.parent = root
        return ob

    parts, turn = M.door()
    for n, p in parts.items():
        at, a = turn.get(n, ((0, 0, 0), 0.0))
        put(n, p, at, math.radians(a))
    wires, drops = M.harp()
    put("harp", wires)
    put("tanks", M.tanks()), put("catchers", M.catchers()), put("lift", M.lift()), put("bridge_rails", M.bridge_rails())
    arms, lights = M.shelf()
    put("shelf", arms)
    first = None
    for i, (x, y, z, a) in enumerate(M.gallery_doors()):
        ob = put(f"small_door_{i}", M.small_door() if first is None else None, (x, y, z), -a, first)
        first = ob.data
    # stairs
    v, f = M.steps()
    ob = mesh("Stairs", v, f, stone, smooth=False, bed=S.beds(v), hand=np.ones(len(v)))
    ob.data.polygons.foreach_set("use_smooth", np.zeros(len(f), bool))
    ob["sand_level"], ob["dust_reach"], ob.parent = -9.0, 1.0, root
    col.objects.link(ob)
    # drops on the wires
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1.0)
    seed = bpy.context.object
    seed.data.shade_smooth()
    wet = water()
    seed.data.materials.append(wet)
    me = bpy.data.meshes.new("Drops")
    me.from_pydata(drops[:, :3].tolist(), [], [])
    holder = bpy.data.objects.new("Drops", me)
    holder.parent = root
    col.objects.link(holder)
    q, k = np.empty(len(seed.data.vertices) * 3, np.float32), len(seed.data.vertices)
    seed.data.vertices.foreach_get("co", q)
    q = q.reshape(-1, 3)
    V = (drops[:, None, :3] + q[None] * drops[:, None, 3:] * (1, 1, 1.3)).reshape(-1, 3)
    tri = np.array([p.vertices[:] for p in seed.data.polygons])
    F = (tri[None] + (np.arange(len(drops)) * k)[:, None, None]).reshape(-1, 3)
    bpy.data.objects.remove(holder)
    bpy.data.objects.remove(seed)
    dew = bpy.data.materials.new("MAT_Sietch_Dew")
    shine = dew.node_tree.nodes["Principled BSDF"]
    shine.inputs["Base Color"].default_value, shine.inputs["Metallic"].default_value, shine.inputs["Roughness"].default_value = (0.86, 0.88, 0.88, 1), 1.0, 0.10
    ob = mesh("Dew", V, F, dew)
    ob.parent = root
    col.objects.link(ob)
    # the pool
    px, py, pw, pl = S.POOL
    a = np.linspace(0, 2 * np.pi, 97)
    P = np.stack([np.stack([px + pw * 1.03 * r * np.cos(a), py + pl * 1.03 * r * np.sin(a), np.full(97, -0.10)], -1) for r in (0.0, 0.5, 1.0)])
    sheet("Pool", P[:, ::-1], wet, col, root)
    sails(col, root)
    # lamps
    case, ball = M.lamp()
    c = b = None
    data = bpy.data.lights.new("Globe", "POINT")
    data.energy, data.color, data.shadow_soft_size = 190.0 * lit, (1.0, 0.72, 0.45), 0.2
    kinds = {}
    for i, (x, y, z, power, hang) in enumerate(M.globes()):
        big = 1.0 if power <= 1 else 1.7
        for name, part, kept in (("lamp", case, c), ("globe", ball, b)):
            ob = put(f"{name}_{i}", part if kept is None else None, (x, y, z), 0.0, kept)
            ob.scale = (UNIT * big,) * 3
            ob.visible_shadow = False
            if name == "lamp":
                c = ob.data
            else:
                b = ob.data
        if power not in kinds:
            kinds[power] = data.copy()
            kinds[power].energy = data.energy * power
        l = bpy.data.objects.new(f"light_{i}", kinds[power])
        l.location, l.parent = (x, y, z), root
        col.objects.link(l)
    for i, (x, y, z) in enumerate(lights):
        ob = put(f"beacon_{i}", None, (x, y, z), 0.0, b)
        ob.scale = (UNIT * 0.8,) * 3
    print("blocks", fallen(col, root, H, stone), flush=True)
    if folk:
        people(col, root, crowd())


def shafts(col, root, strength=0.34):
    """The sun in the dust of the hall, under the three wells: they lean as the wells do, so the sun must stand there too (see WELL_SUN)."""
    mat = bpy.data.materials.new("MAT_Sietch_Shaft")
    t = Tree(mat.node_tree)
    t.nodes.clear()
    geo, dot = t.n("ShaderNodeNewGeometry", "Geometry"), t.n("ShaderNodeVectorMath", "Facing", operation="DOT_PRODUCT")
    t.l((geo, "Normal"), (dot, 0))
    t.l((geo, "Incoming"), (dot, 1))
    deep = t.math("POWER", t.math("ABSOLUTE", (dot, "Value")), 1.7)
    co = t.n("ShaderNodeTexCoord", "Coords")
    n = t.n("ShaderNodeTexNoise", "Dust")
    n.inputs["Detail"].default_value, n.inputs["Scale"].default_value = 3.0, 1.0
    t.l(t.vmath("MULTIPLY", (co, "Object"), (0.35, 0.35, 0.05)), (n, "Vector"))
    z = t.n("ShaderNodeSeparateXYZ", "Height")
    t.l((co, "Generated"), (z, 0))
    fall = t.map_range((z, "Z"), 0.0, 0.9, 0.55, 1.25, interp="LINEAR")
    e, clear, add = t.n("ShaderNodeEmission", "Lit Dust"), t.n("ShaderNodeBsdfTransparent", "Air"), t.n("ShaderNodeAddShader", "Both")
    e.inputs["Color"].default_value = (1.0, 0.86, 0.68, 1)
    t.l(t.math("MULTIPLY", t.math("MULTIPLY", deep, fall), t.map_range((n, "Factor"), 0.3, 0.7, 0.6 * strength, 1.3 * strength)), (e, "Strength"))
    t.l((e, 0), add.inputs[0])
    t.l((clear, 0), add.inputs[1])
    t.l((add, 0), (t.n("ShaderNodeOutputMaterial", "Output"), "Surface"))
    mat.cycles.emission_sampling = "NONE"
    axis = Vector((-0.10, -0.16, 1.0))
    for i, (x, y, r) in enumerate(S.WELLS):
        a, b = Vector((x + 6.0, y + 9.6, 0.0)), Vector((x + 6.0, y + 9.6, 0.0)) + axis * 64
        bpy.ops.mesh.primitive_cylinder_add(vertices=72, radius=r * 0.97, depth=(b - a).length, end_fill_type="NOTHING")
        ob = bpy.context.object
        ob.name = f"Shaft_{i}"
        ob.data.shade_smooth()
        ob.data.materials.append(mat)
        ob.location, ob.rotation_euler, ob.parent = (a + b) / 2, axis.to_track_quat("Z", "Y").to_euler(), root
        for k in ("visible_shadow", "visible_diffuse", "visible_volume_scatter"):
            setattr(ob, k, False)
        for c in list(ob.users_collection):
            c.objects.unlink(ob)
        col.objects.link(ob)


def craft(col, root):
    """An ornithopter at rest on the shelf, nose to the desert."""
    with bpy.data.libraries.load(str(ROOT / "scenes" / "ornithopter.blend")) as (a, b):
        b.collections, b.actions = ["ORNITHOPTER"], ["Parked"]
    c, act = b.collections[0], b.actions[0]
    rig = next(o for o in c.all_objects if o.type == "ARMATURE")
    rig.animation_data_create()
    rig.animation_data.action = act
    if act.slots:
        rig.animation_data.action_slot = act.slots[0]
    sx, sy, sz, _ = S.SHELF
    z = float(S.floor(sx, sy - 4, sz + 4.0)[0])
    ob = bpy.data.objects.new("Craft_On_The_Shelf", None)
    ob.instance_type, ob.instance_collection = "COLLECTION", c
    ob.location, ob.rotation_euler, ob.parent = (sx + 0.5, sy - 5.0, z + 2.78), (0, 0, math.radians(-16)), root
    col.objects.link(ob)
