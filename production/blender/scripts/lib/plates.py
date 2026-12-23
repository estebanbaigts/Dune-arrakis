"""Films in two passes: what does not move is rendered once, in high quality; only the sand in the air is rendered for
every frame, with everything else as a mask. No flicker on the metal, and four times faster.

    still()    the picture without the sand in the air, scene-linear
    air()      the sand in the air, frame by frame, with its coverage
    develop()  both together, a slow push of the camera, bloom, grain, tone curve -> PNG frames
    video()    the frames as an MP4 (needs ffmpeg)

When the craft moves too, and the camera turns to follow it without leaving its place:

    wide_camera()  sees at once all that the camera sees on its way: the desert is still rendered once
    craft()        the craft alone, frame by frame, and the shadow it casts
    from_wide()    the part of the wide picture that is behind the craft at this moment
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

import bpy
import numpy as np
from mathutils import Matrix, Quaternion, Vector
from numba import njit, prange
from scipy import ndimage as nd

import build_environment as E
import wind_fx as X
from bl_nodes import Tree, modifier_input, set_modifier_inputs, socket


def _exr(scene, path, rgba=True):
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth, s.exr_codec = "OPEN_EXR", "RGBA" if rgba else "RGB", "16", "ZIP"
    scene.render.use_compositing = False
    scene.render.filepath = str(path)


def _look(scene, folder):
    v = scene.view_settings
    Path(folder).mkdir(parents=True, exist_ok=True)
    (Path(folder) / "look.json").write_text(json.dumps(dict(view=v.view_transform, look=v.look, exposure=v.exposure, gamma=v.gamma)))


def still(folder, name="still", shade=False):
    """shade: the sand in the air keeps its shadow on the ground."""
    scene = bpy.context.scene
    _look(scene, folder)
    fx = X.fx_collection()
    fx.hide_render = not shade
    if shade:
        _only_its_shadow(fx)
    scene.render.film_transparent = False
    _exr(scene, Path(folder) / f"{name}.exr", rgba=False)
    bpy.ops.render.render(write_still=True)


def _only_its_shadow(fx):
    """The camera sees through the sand in the air, the light does not. A sheet: its visibility does it. A volume: emptied for the rays
    of the camera, in its material; if the camera did not see it at all, Cycles would not know that the ground below is inside it, and
    would forget its shadow there."""
    for o in fx.objects:
        volumes = [m for m in _materials(o) if "Grid Density" in m.node_tree.nodes]
        o.visible_camera = bool(volumes)
        for t in (Tree(m.node_tree) for m in volumes if "For The Light Alone" not in m.node_tree.nodes):
            grid = t.nodes["Grid Density"].outputs["Fac"]
            ends = [k.to_socket for k in grid.links]
            clear = t.math("SUBTRACT", 1.0, (t.n("ShaderNodeLightPath", "Seen From"), "Is Camera Ray"))
            dens = t.math("MULTIPLY", grid, clear, label="For The Light Alone")
            for e in ends:
                t.l(dens, e)


def _materials(ob):
    """The materials of an object, those that its geometry nodes give included."""
    found = {k.material for k in ob.material_slots}
    for m in ob.modifiers:
        if m.type == "NODES" and m.node_group:
            found |= {i.default_value for n in m.node_group.nodes for i in n.inputs if i.type == "MATERIAL"}
            found |= {modifier_input(m, i.name) for i in m.node_group.interface.items_tree if i.item_type == "SOCKET" and i.in_out == "INPUT" and i.socket_type == "NodeSocketMaterial"}
    return found - {None}


def stop_clock(fps):
    """Takes the clock out of the sand in the air: returns a function that sets its time to that of a frame. Left alone, Blender works
    the volumes out again for every instant of the motion blur, four times per picture, though they do not show it."""
    mods = [m for o in X.fx_collection().objects for m in o.modifiers if m.type == "NODES" and "Wind Time" in m.node_group.nodes]
    start = {}
    for m in mods:
        ng = m.node_group = m.node_group.copy()
        for n in [n for n in ng.nodes if n.bl_idname == "GeometryNodeInputSceneTime"]:
            ng.nodes.remove(n)
        ng.nodes["Wind Time"].inputs[0].default_value = 0.0
        start[m] = modifier_input(m, "Time Offset")

    def at(frame):
        for m, t in start.items():
            set_modifier_inputs(m, **{"Time Offset": t + frame / fps})
    return at


def air(folder, first, last, each=None):
    """Everything but the sand in the air only hides what is behind it. each(frame): sets what changes with time besides the clock."""
    scene = bpy.context.scene
    _look(scene, folder)
    fx = X.fx_collection().name

    def mask(lc):                                                        # the setting does not reach the collections inside by itself
        lc.holdout = lc.name != fx
        for k in lc.children:
            mask(k)
    for lc in scene.view_layers[0].layer_collection.children:
        mask(lc)
    scene.render.film_transparent = True
    scene.render.use_persistent_data = True
    clock = stop_clock(scene.render.fps)
    for f in range(first, last + 1):
        scene.frame_set(f)
        clock(f)
        if each:
            each(f)
        _exr(scene, Path(folder) / f"air_{f:04d}.exr")
        bpy.ops.render.render(write_still=True)


def craft(folder, first, last):
    """What moves, alone, and the shadow it casts on the object that catches it (Object Properties > Visibility > Shadow Catcher)."""
    scene = bpy.context.scene
    _look(scene, folder)
    X.fx_collection().hide_render = True
    scene.render.film_transparent = scene.render.use_persistent_data = True
    scene.render.use_compositing = False
    scene.view_layers[0].cycles.use_pass_shadow_catcher = True
    s = scene.render.image_settings
    s.media_type = "MULTI_LAYER_IMAGE"
    s.file_format, s.color_depth, s.exr_codec = "OPEN_EXR_MULTILAYER", "16", "ZIP"
    for f in range(first, last + 1):
        scene.frame_set(f)
        scene.render.filepath = str(Path(folder) / f"craft_{f:04d}.exr")
        bpy.ops.render.render(write_still=True)


def wide_camera(folder, cam, frames, size, finer=1.2, shutter=0.25, steps=4):
    """A camera in the same place, wide enough for all that `cam` sees while it turns, opens its view and slides it up (its rotation is recorded in
    quaternions). Returns it and the size of its picture; wide.npz keeps where each frame of the film, `size` pixels large, falls in it."""
    def curves(ob, path):
        return [c for lay in ob.animation_data.action.layers for st in lay.strips for bag in st.channelbags for c in sorted(bag.fcurves, key=lambda c: c.array_index) if c.data_path == path]
    quat = curves(cam, "rotation_quaternion")
    lens, lift = (curves(cam.data, path) if cam.data.animation_data else [] for path in ("lens", "shift_y"))
    turn = np.array([[Quaternion([c.evaluate(f + shutter * ((k + 0.5) / steps - 0.5)) for c in quat]).normalized().to_matrix() for k in range(steps)] for f in frames])
    W = np.array(Vector(-turn[..., 2].mean((0, 1))).to_track_quat("-Z", "Y").to_matrix())
    turn = np.einsum("ji,fsjk->fsik", W, turn)                           # from the axes of the film camera to those of the wide one
    tan = 18.0 / np.array([lens[0].evaluate(f) if lens else cam.data.lens for f in frames])[:, None] * (1.0, size[1] / size[0])
    up = 2 * tan[:, 0] * [lift[0].evaluate(f) if lift else cam.data.shift_y for f in frames]
    corners = turn @ np.array([(a * tan[:, 0], b * tan[:, 1] + up, -np.ones(len(tan))) for a in (-1, 1) for b in (-1, 1)]).transpose(2, 1, 0)[:, None]
    q = -corners[..., :2, :] / corners[..., 2:, :]
    lo, hi = q.min((0, 1, 3)) - 0.01, q.max((0, 1, 3)) + 0.01
    centre, half = (lo + hi) / 2, (hi - lo) / 2
    big = np.round(half * size[0] / tan[:, 0].min() * finer).astype(int)
    half[1] = half[0] * big[1] / big[0]
    data = bpy.data.cameras.new("CAM_Wide")
    data.sensor_fit, data.lens, data.clip_start, data.clip_end = "HORIZONTAL", 18.0 / half[0], cam.data.clip_start, cam.data.clip_end
    data.shift_x, data.shift_y = centre / (2 * half[0])
    wide = bpy.data.objects.new("CAM_Wide", data)
    bpy.context.scene.collection.objects.link(wide)
    wide.location, wide.rotation_euler = cam.location, Matrix(W).to_euler()
    Path(folder).mkdir(parents=True, exist_ok=True)
    np.savez(Path(folder) / "wide.npz", turn=turn, tan=tan, up=up, centre=centre, half=half, axes=W, place=np.array(cam.location), first=frames[0])
    return wide, tuple(int(v) for v in big)


@njit(parallel=True, cache=True, fastmath=True)
def _look_up(picture, turn, tan, up, centre, half, w, h):
    """Cubic interpolation (Catmull-Rom), mean over the instants of the shutter."""
    H, W, n = picture.shape
    out = np.zeros((h, w, n), np.float32)
    for j in prange(h):
        for i in range(w):
            x, y = ((i + 0.5) / w * 2 - 1) * tan[0], (1 - (j + 0.5) / h * 2) * tan[1] + up
            for k in range(len(turn)):
                R = turn[k]
                d = -(R[2, 0] * x + R[2, 1] * y - R[2, 2])
                u = (((R[0, 0] * x + R[0, 1] * y - R[0, 2]) / d - centre[0]) / half[0] + 1) / 2 * W - 0.5
                v = (1 - ((R[1, 0] * x + R[1, 1] * y - R[1, 2]) / d - centre[1]) / half[1]) / 2 * H - 0.5
                a, b = int(np.floor(u)), int(np.floor(v))
                s, t = u - a, v - b
                wx = (((-0.5 * s + 1) * s - 0.5) * s, (1.5 * s - 2.5) * s * s + 1, ((-1.5 * s + 2) * s + 0.5) * s, (0.5 * s - 0.5) * s * s)
                wy = (((-0.5 * t + 1) * t - 0.5) * t, (1.5 * t - 2.5) * t * t + 1, ((-1.5 * t + 2) * t + 0.5) * t, (0.5 * t - 0.5) * t * t)
                for q in range(4):
                    row = min(max(b + q - 1, 0), H - 1)
                    for p in range(4):
                        g = wx[p] * wy[q] / len(turn)
                        col = min(max(a + p - 1, 0), W - 1)
                        for c in range(n):
                            out[j, i, c] += g * picture[row, col, c]
    return out


def from_wide(picture, wide, frame, size):
    """What the film camera sees of the wide picture at this frame, blurred as it turns. Pictures are arrays, first row at the top."""
    k = frame - int(wide["first"])
    return _look_up(picture, wide["turn"][k], wide["tan"][k], wide["up"][k], wide["centre"], wide["half"], *size)


def shade_of(clear, shaded, soft=4.0):
    """What the sand in the air leaves of the light on the ground (1: all of it): a smaller picture of the same view in its shade, against
    the clear one. Smoothed over a few pixels, since such shadows are soft and the grain of two renders is never the same."""
    k = shaded.shape[0] / clear.shape[0]
    blur = lambda a, s: nd.gaussian_filter(a, (s, s, 0), mode="nearest")
    fit = lambda a, like: nd.zoom(a, (like.shape[0] / a.shape[0], like.shape[1] / a.shape[1], 1), order=1, mode="nearest", grid_mode=True)
    return fit(blur(shaded, soft) / fit(blur(clear, soft / k), shaded), clear)


def read(file):
    """The passes of an EXR file as arrays, first row at the top."""
    import OpenEXR
    return {k: v.pixels.astype(np.float32) for part in OpenEXR.File(str(file)).parts for k, v in part.channels.items()}


def _painted(name, picture):
    """An image in Blender's memory from an array of 1 or 3 channels."""
    h, w = picture.shape[:2]
    im = bpy.data.images.get(name)
    if im is None:
        im = bpy.data.images.new(name, w, h, alpha=True, float_buffer=True)
        im.colorspace_settings.name = "Non-Color"
    px = np.ones((h, w, 4), np.float32)
    px[..., :3] = picture[::-1].reshape(h, w, -1)
    im.pixels.foreach_set(px.ravel())
    im.update()
    return im


def video(folder, file, fps=24, crf=15, frames="frame", last=100000, sound=None):
    """The developed frames as an MP4 that plays everywhere. sound: a file that starts with the first frame."""
    voice = ["-i", str(sound)] if sound else []
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", str(Path(folder) / f"{frames}_%04d.png"), *voice, "-frames:v", str(last),
                    "-vf", "scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int:sws_dither=ed,format=yuv420p", "-colorspace", "bt709",     # as players read a film of this size
                    *(["-c:a", "aac", "-b:a", "256k", "-t", str(last / fps)] if sound else []), "-c:v", "libx264", "-preset", "slow", "-tune", "grain", "-crf", str(crf), "-movflags", "+faststart", str(file)], check=True)


def develop(folder, frames, size, push=(1.0, 1.05), centre=(0.0, 0.0), still_of=None, bloom=0.16, out="frame", total=None, loop=None, fade=16, behind=None, over=None, rest=0, calm=0, light=(1.0, 1.0, 1.0), first=0):
    """push: enlargement at the first and at the last of the `total` frames (first: the number of the first one); None: not enlarged. still_of(frame): name of the still picture under this frame.
    loop: the sand in the air repeats after so many frames, its last `fade` frames melting into the first ones: they must be rendered too.
    behind(frame): picture (array) of what is behind the craft, when the craft was rendered alone by craft(); no file, no craft. It does not move before the frame `rest`: one file is enough
    until then; and there is no sand in the air before the frame `calm`: no file. over(coverage of the craft): light to add over everything. light: what the sand in the air is multiplied by, when quick settings left some of its light out."""
    folder = Path(folder)
    look = json.loads((folder / "look.json").read_text())
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    v = scene.view_settings
    v.view_transform, v.look, v.exposure, v.gamma = look["view"], look["look"], look["exposure"], look["gamma"]
    scene.render.resolution_x, scene.render.resolution_y, scene.render.resolution_percentage = *size, 100
    scene.render.compositor_device = "CPU"
    scene.camera = bpy.data.objects.new("_none", bpy.data.cameras.new("_none"))      # Blender asks for one, nothing is rendered
    scene.collection.objects.link(scene.camera)
    ng = bpy.data.node_groups.new("COMP_Plates", "CompositorNodeTree")
    socket(ng, "Image", "OUTPUT", "NodeSocketColor")
    scene.compositing_node_group = ng
    t = Tree(ng)
    back, front, after = (t.n("CompositorNodeImage", n) for n in ("Still", "Air", "Air Of The Next Turn"))

    def melt(a, b, label):
        m = t.n("ShaderNodeMix", label, data_type="RGBA")
        m.inputs["Factor"].default_value = 0.0
        t.l(a, m.inputs[6])
        t.l(b, m.inputs[7])
        return m
    melted = [melt((front, "Image"), (after, "Image"), "Sand Melts"), melt((front, "Alpha"), (after, "Alpha"), "Coverage Melts")]
    clean = t.n("CompositorNodeDenoise", "Clean Sand")
    t.l(melted[0].outputs[2], (clean, "Image"))
    cover = t.n("CompositorNodeDenoise", "Clean Coverage")
    cover.inputs["HDR"].default_value = False
    t.l(melted[1].outputs[2], (cover, "Image"))
    one = t.n("CompositorNodeSeparateColor", "Coverage")
    t.l((cover, 0), one.inputs[0])
    # Where the haze is so thin that one ray in twenty meets a grain, the denoiser sees specks and draws patches: a wide mean is truer.
    wide = []
    for m, label in zip(melted, ("Thin Sand", "Thin Coverage")):
        b = t.n("CompositorNodeBlur", label)
        t.l(m.outputs[2], (b, "Image"))
        wide.append(b)
    thin = t.n("CompositorNodeSeparateColor", "How Thin")
    t.l((wide[1], 0), thin.inputs[0])
    body = t.map_range((thin, 0), 0.06, 0.25, label="Thick Enough")
    sand = t.n("ShaderNodeMix", "Sand, Thin Or Thick", data_type="RGBA")
    t.l(body, sand.inputs["Factor"])
    t.l((wide[0], 0), sand.inputs[6])
    t.l((clean, 0), sand.inputs[7])
    coverage = t.math("ADD", (thin, 0), t.math("MULTIPLY", body, t.math("SUBTRACT", (one, 0), (thin, 0))), label="Coverage, Thin Or Thick")

    def fit(src, label):
        """To the size of the film, then the push, in one resampling. Blender does it with a cubic B-spline, which softens: the filter
        before it is the inverse of that softening. A still picture larger than the film needs none (develop() sets it)."""
        a = t.n("CompositorNodeScale", label)
        a.inputs["Type"].default_value = "Render Size"
        c = t.n("CompositorNodeFilter", label + " Kept Sharp")
        c.inputs["Type"].default_value = "Diamond Sharpen"
        c.inputs["Factor"].default_value = 0.25
        t.l(src, (c, "Image"))
        t.l((c, 0), a.inputs["Image"])
        b = t.n("CompositorNodeTransform", label + " Push")
        for n in (a, b):
            n.inputs["Interpolation"].default_value = "Bicubic"
            n.inputs["Extension X"].default_value = n.inputs["Extension Y"].default_value = "Extend"
        t.l((a, 0), (b, "Image"))
        return b
    under = (back, "Image")
    if behind:                                                           # its shadow falls on what is behind, then it hides it; its edges, blurred by speed, are cleaned too
        alone, edges, shadow = (t.n("CompositorNodeImage", n) for n in ("Craft", "Its Coverage", "Its Shadow"))
        clear, grey = t.n("CompositorNodeDenoise", "Clean Edges"), t.n("CompositorNodeSeparateColor", "Hides")
        clear.inputs["HDR"].default_value = False
        t.l((edges, "Image"), (clear, "Image"))
        t.l((clear, 0), grey.inputs[0])
        under = t.mix_color(1.0, under, (shadow, "Image"), "MULTIPLY", "In The Shadow")
        under = t.mix_color(1.0, under, t.math("SUBTRACT", 1.0, (grey, 0), label="Not Hidden"), "MULTIPLY", "Around The Craft")
        under = t.mix_color(1.0, under, (alone, "Image"), "ADD", "With The Craft")
    pushed = [fit(under, "Still Fitted"), fit(t.mix_color(1.0, sand.outputs[2], (*light, 1.0), "MULTIPLY", "All Its Light"), "Air Fitted"), fit(coverage, "Coverage Fitted")]
    keep = t.math("SUBTRACT", 1.0, (pushed[2], 0), label="Seen Through")
    dim = t.n("ShaderNodeMix", "Behind The Sand", data_type="RGBA", blend_type="MULTIPLY")
    dim.inputs["Factor"].default_value = 1.0
    t.l((pushed[0], 0), dim.inputs[6])
    t.l(keep, dim.inputs[7])
    add = t.n("ShaderNodeMix", "With The Sand", data_type="RGBA", blend_type="ADD")
    add.inputs["Factor"].default_value = 1.0
    t.l(dim.outputs[2], add.inputs[6])
    t.l((pushed[1], 0), add.inputs[7])
    glare = t.n("CompositorNodeGlare", "Sun On Metal")
    t.l(add.outputs[2], (glare, "Image"))
    for k, val in dict(Type="Bloom", Threshold=9.0, Clamp=True, Maximum=45.0, Strength=bloom, Size=0.45).items():
        glare.inputs[k].default_value = val
    t.l(E._film_grain(t, (glare, 0), 0.010), (t.n("NodeGroupOutput", "Output"), 0))
    s = scene.render.image_settings
    s.file_format, s.color_mode, s.color_depth = "PNG", "RGB", "16"                 # smooth skies: down to 8 bits only in the video, with dither
    stills = {}
    total = total or len(frames)

    def load(name):
        return bpy.data.images.load(str(folder / f"{name}.exr"), check_existing=False)

    def nothing():
        im = bpy.data.images.new("No Sand", 16, 9, alpha=True, float_buffer=True)
        im.pixels.foreach_set(np.zeros(16 * 9 * 4, np.float32))
        im.update()
        return im
    for f in frames:
        k = (f - first) / max(total - 1, 1)
        near = max(push[0], 1.002) if push else 1.0                       # in a film never exactly 1: the same filter, so the same sharpness, on every frame
        z = near + (push[1] - near) * k * k * (3 - 2 * k) if push else 1.0
        for p in pushed:
            p.inputs["Scale"].default_value = z
            p.inputs["X"].default_value, p.inputs["Y"].default_value = -centre[0] * (z - 1) * size[0], -centre[1] * (z - 1) * size[1]
        if behind:
            file, far = folder / f"craft_{max(f, rest):04d}.exr", behind(f)
            p = read(file) if file.exists() else {".Combined": np.zeros((*far.shape[:2], 4), np.float32), ".Shadow Catcher": np.ones((*far.shape[:2], 3), np.float32)}
            seen, dark = (next(v for k, v in p.items() if k.endswith("." + w)) for w in ("Combined", "Shadow Catcher"))
            if over:
                seen = np.dstack([seen[..., :3] + over(seen[..., 3]), seen[..., 3]])
            dark = 1 + (dark - 1) * np.clip((np.abs(dark - 1).max(-1, keepdims=True) - 0.006) / 0.03, 0, 1)             # the edge of the sheet that catches it must not show
            back.image, alone.image, edges.image, shadow.image = (_painted(*a) for a in (("Behind", far), ("Craft", seen[..., :3]), ("Coverage", seen[..., 3]), ("Shadow", dark)))
        else:
            n = still_of(f) if still_of else "still"
            stills[n] = stills.get(n) or load(n)
            back.image = stills[n]
        for n in ("Still", "Air", "Coverage"):                                                     # without a push nothing is resampled, so nothing is softened
            t.nodes[f"{n} Fitted Kept Sharp"].inputs["Factor"].default_value = 0.25 if push and (n != "Still" or back.image.size[0] <= size[0]) else 0.0
        g = f % loop if loop else f
        w = 1 - min(g / fade, 1.0) if loop else 0.0
        air = [load(f"air_{g:04d}") if f >= calm else nothing(), load(f"air_{g + loop:04d}") if w > 0 else None]
        front.image, after.image = air[0], air[1] or air[0]
        for b in wide:
            b.inputs["Size"].default_value = (0.04 * air[0].size[0],) * 2
        for m in melted:
            m.inputs["Factor"].default_value = w * w * (3 - 2 * w)
        scene.frame_set(f)
        scene.render.filepath = str(folder / f"{out}_{f:04d}.png")
        bpy.ops.render.render(write_still=True)
        for im in air:
            if im:
                bpy.data.images.remove(im)
