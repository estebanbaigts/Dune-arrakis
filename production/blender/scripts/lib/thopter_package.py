"""The ornithopter in the folder for Blender users (see build_blender_package.py).

    takeoff()   the craft on the sand; press play: it wakes part by part, with its sound, its wings beat and it leaves
    at_rest()   the craft after a few days in the desert, with the wind blowing the sand over it at render time
"""
from __future__ import annotations

import bpy
import numpy as np
from PIL import Image

import arrakis_layout as L
import thopter_desert as D
import wind_fx as X
from bl_nodes import Tree, key_modifier_input, set_modifier_inputs, socket

# close views of the craft on its feet: eye, target (metres in its own axes: x to its left, y backwards, z up from its middle), lens
CLOSE = {"CAM_Cockpit": ((3.9, -12.9, -0.7), (0.35, -6.6, -0.05), 40), "CAM_Racine_Des_Ailes": ((7.4, -7.6, 4.0), (1.9, -1.0, 1.7), 40), "CAM_Pattes": ((8.6, -8.2, -2.75), (2.2, -1.2, -1.9), 36)}
FILM = {"eyes": "CAM_1_Yeux", "wings": "CAM_2_Ailes", "jets": "CAM_3_Reacteurs", "away": "CAM_4_Decollage"}      # the four shots of the film


def cameras(O, origin, views):
    """Extra cameras, for whoever wants to come closer (eye, target in the axes of the craft, lens); those of the desert are elsewhere, and leave."""
    scene = bpy.context.scene
    for o in list(scene.objects):
        if o.type == "CAMERA" and o != scene.camera:
            bpy.data.objects.remove(o)
    for name, (eye, at, lens) in views.items():
        cam = D.camera(name, *(tuple(np.array(origin) + O.from_the_craft(p)) for p in (eye, at)), lens, collection=bpy.data.collections["ARRAKIS_Cameras"])
        cam.data.clip_end = 90000


def light_in_the_view():
    """The sand in the air is worked out for the render only: the 3D view stays quick."""
    for ob in X.fx_collection().objects:
        ob.hide_viewport = False
        for m in ob.modifiers:
            m.show_viewport = False
        if ob.name.startswith("FX_SandDrift"):
            ob.hide_viewport = True


def _group():
    """GN_SandAtRest: a grid of sand that reads its heights in a picture (millions of points, a small file)."""
    name = "GN_SandAtRest"
    if name in bpy.data.node_groups:
        return bpy.data.node_groups[name]
    ng = bpy.data.node_groups.new(name, "GeometryNodeTree")
    ng.is_modifier = True
    socket(ng, "Geometry", "INPUT", "NodeSocketGeometry")
    socket(ng, "Heights", "INPUT", "NodeSocketImage")
    for n in ("Size X", "Size Y", "Low", "High", "Place X", "Place Y"):
        socket(ng, n, "INPUT", "NodeSocketFloat")
    for n in ("Points X", "Points Y"):
        socket(ng, n, "INPUT", "NodeSocketInt", 100, 2, 8192)
    socket(ng, "Material", "INPUT", "NodeSocketMaterial")
    socket(ng, "Geometry", "OUTPUT", "NodeSocketGeometry")
    t = Tree(ng)
    gin = t.n("NodeGroupInput", "In")
    grid = t.n("GeometryNodeMeshGrid", "Grid")
    for a, b in (("Size X", "Size X"), ("Size Y", "Size Y"), ("Points X", "Vertices X"), ("Points Y", "Vertices Y")):
        t.l((gin, a), (grid, b))
    p = t.n("ShaderNodeSeparateXYZ", "Point")
    t.l((t.n("GeometryNodeInputPosition", "Position"), 0), (p, 0))
    uv = t.n("ShaderNodeCombineXYZ", "Its Pixel")
    for ax in "XY":                                                          # every point falls on the middle of a pixel
        n = (gin, f"Points {ax}")
        i = t.math("MULTIPLY", t.math("ADD", t.math("DIVIDE", (p, ax), (gin, f"Size {ax}")), 0.5), t.math("SUBTRACT", n, 1.0))
        t.l(t.math("DIVIDE", t.math("ADD", i, 0.5), n), (uv, ax))
    im = t.n("GeometryNodeImageTexture", "Heights", interpolation="Closest", extension="EXTEND")
    t.l((gin, "Heights"), (im, "Image"))
    t.l((uv, 0), (im, "Vector"))
    c = t.n("FunctionNodeSeparateColor", "Grey")
    t.l((im, "Color"), (c, 0))
    z = t.math("MULTIPLY_ADD", c.outputs[0], t.math("SUBTRACT", (gin, "High"), (gin, "Low")), (gin, "Low"), label="Height")
    to = t.n("ShaderNodeCombineXYZ", "New Position")
    t.l((p, "X"), (to, "X"))
    t.l((p, "Y"), (to, "Y"))
    t.l(z, (to, "Z"))
    move = t.n("GeometryNodeSetPosition", "Raise")
    t.l((grid, "Mesh"), (move, "Geometry"))
    t.l((to, 0), (move, "Position"))
    where = t.n("ShaderNodeCombineXYZ", "On The Maps Of The Erg")
    for ax in "XY":
        t.l(t.math("ADD", t.math("DIVIDE", t.math("ADD", (p, ax), (gin, f"Place {ax}")), L.HERO_EXTENT), 0.5), (where, ax))
    a = t.n("GeometryNodeStoreNamedAttribute", "Store UVMap", data_type="FLOAT2", domain="POINT")
    a.inputs["Name"].default_value = "UVMap"
    t.l((move, 0), (a, "Geometry"))
    t.l((where, 0), (a, "Value"))
    b = t.n("GeometryNodeStoreNamedAttribute", "Relief Already In The Mesh", data_type="FLOAT", domain="POINT")
    b.inputs["Name"].default_value = "sand_calm"
    b.inputs["Value"].default_value = 1.0
    t.l((a, 0), (b, "Geometry"))
    smooth, mat = t.n("GeometryNodeSetShadeSmooth", "Smooth"), t.n("GeometryNodeSetMaterial", "Sand")
    t.l((b, 0), (smooth, 0))
    t.l((smooth, 0), (mat, "Geometry"))
    t.l((gin, "Material"), (mat, "Material"))
    t.l((mat, 0), (t.n("NodeGroupOutput", "Out"), 0))
    return ng


def ground_as_picture(H, hx, hy, cell, file):
    """Replaces the mesh of the worked sand by the same grid, read from a 16-bit picture."""
    old = bpy.data.objects["Sand_Ground"]
    ny, nx = H.shape
    low, high = float(H.min()), float(H.max())
    file.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.round((H[::-1] - low) / (high - low) * 65535).astype(np.uint16)).save(file)
    im = bpy.data.images.load(str(file))
    im.colorspace_settings.name = "Non-Color"
    size = ((nx - 1) * cell, (ny - 1) * cell)
    centre = (hx + size[0] / 2, hy + size[1] / 2)
    ob = bpy.data.objects.new("Sand_Around_The_Feet", bpy.data.meshes.new("Sand_Around_The_Feet"))
    ob.location = (*centre, 0.0)
    ob["sand_displaced"] = 1.0
    ob.data.materials.append(old.data.materials[0])
    m = ob.modifiers.new("Sand At Rest", "NODES")
    m.node_group = _group()
    set_modifier_inputs(m, Heights=im, Low=low, High=high, Material=old.data.materials[0],
                        **{"Size X": size[0], "Size Y": size[1], "Points X": nx, "Points Y": ny, "Place X": centre[0], "Place Y": centre[1]})
    for c in old.users_collection:
        c.objects.link(ob)
    mesh = old.data
    bpy.data.objects.remove(old)
    bpy.data.meshes.remove(mesh)
    return ob


def lighter(name, share):
    """The same surface with fewer points, kept where it bends: a file half as heavy, nothing to be seen."""
    ob = bpy.data.objects[name]
    ob.modifiers.new("Lighter", "DECIMATE").ratio = share
    graph = bpy.context.evaluated_depsgraph_get()
    old, ob_ = ob.data, ob.evaluated_get(graph)
    new = bpy.data.meshes.new_from_object(ob_, preserve_all_data_layers=True, depsgraph=graph)
    ob.modifiers.clear()
    ob.data = new
    bpy.data.meshes.remove(old)
    new.name = name


def takeoff(O, detail=3.0):
    """O: the module render_ornithopter. The whole start-up in one scene: markers on the timeline change the camera from shot to shot, and
    the sound is in the sequencer. Returns the first and the last frame."""
    O.flight_scene()
    scene = bpy.context.scene
    origin = (*D.PLACE, O.ground_level())
    last = O.FILMS["takeoff"]["frames"] - 1
    cameras(O, origin, CLOSE)
    for view, name in FILM.items():                                               # the one that moves comes last: the light and the relief are made for it
        shot = O.SHOTS["takeoff"] | O.framing(view)
        cam = O.set_up(shot, (3840, 2160), 128, 0, detail if view == "away" else None)
        cam.name = cam.data.name = name
        first, end = O.S.cut_of(round(O.S.CUTS[view] * O.F.FPS))[1:]
        scene.timeline_markers.new(name[6:], frame=first).camera = cam
        if "push" in O.VIEWS[view]:                                                # the slow push of the film, made with the lens
            for f, k in zip((first, end - 1), O.VIEWS[view]["push"]):
                cam.data.lens = shot["lens"] * k
                cam.data.keyframe_insert("lens", frame=f)
    O.look(shot)
    O.depart(shot, "away", 0, last, cam)                                          # told which one: the markers change the camera of the scene
    # The motion blur makes Blender work the dust out at nine instants of the shutter: a coarser grid than in our film, and no detail finer
    # than the grid. Hardly any difference to be seen.
    O.raise_dust(shot, 3.0, 3.0)
    dust = bpy.data.objects["FX_Sand_Outward"].modifiers["Sand Veil"]
    dust.node_group.nodes["Billows"].inputs["Detail"].default_value = 3.0
    for f in range(0, last + 1, 2):
        for k, v in O.dust_of(shot, f).items():
            key_modifier_input(dust, k, v, f)
    scene.sequence_editor_create().strips.new_sound("Son du decollage", str(O.CACHE / "sound" / "takeoff.wav"), channel=1, frame_start=0)
    light_in_the_view()
    scene.sync_mode = "AUDIO_SYNC"                                                 # a slow 3D view skips images: the sound stays with them
    scene.frame_set(0)
    return 0, last


def at_rest(O, frames, detail=3.0):
    """The wind is in the collection FX_Wind: leave it out of the render for a calm day."""
    g = O.rest_scene()
    origin = O.origin()
    shot = O.SHOTS["wind_back"] | dict(name="Vent_Sur_Le_Dos")
    O.set_up(shot, (3840, 2160), 128, 0, detail)
    O.look(shot | dict(lamps=O.AWAKE))                                             # its eyes are lit: numbers of the bone `body`
    O.blow(g, shot, 3.0, 1.5)
    views = {n: (s["eye"], s["at"], s["lens"]) for n, s in (("CAM_Vent_Au_Sol", O.SHOTS["wind_ground"]), ("CAM_Au_Repos", O.SHOTS["rest_dune"]), ("CAM_Dos", O.SHOTS["rest_back"]), ("CAM_Face", O.SHOTS["rest_eye"]))}
    cameras(O, origin, views)
    ground_as_picture(g["H"], float(g["hx"]), float(g["hy"]), D.CELL, O.CACHE / "ornithopter" / "ground_height.png")
    lighter("Sand_On_The_Craft", 0.3)
    light_in_the_view()
    bpy.context.scene.frame_set(1)
    return 1, frames
