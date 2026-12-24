"""The spice harvester at work in its arena, ready to be played or posed by hand: scenes/harvester.blend.

    python rig_harvester.py [--seconds 10] [--out FILE]

The machine of the film, on the skeleton of lib/harvester_rig. Press play: it works. To pose it by hand, select RIG_Harvester: its bones move the snout,
the mandibles, the legs and the guns; its properties do the rest (`run`: metres, its belts turn; `cut`: metres of chain; `alarm`: 1 lights the beacons).
The dust is not here: it belongs to the film (lib/harvester_dust).
"""
from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

sys.path[:0] = [str(Path(__file__).resolve().parent), str(Path(__file__).resolve().parent / "lib")]
import bpy  # noqa: E402
import numpy as np  # noqa: E402
import OpenEXR  # noqa: E402

import build_harvester as B  # noqa: E402
import film_harvester as F  # noqa: E402
import harvester_motion as K  # noqa: E402

MARKS = B.ROOT / "textures" / "terrain" / "harvester_traces.exr"
CAMERAS = {"CAM_Harvester": "three", "CAM_Harvester_Face": "face", "CAM_Harvester_Tracks": "tracks", "CAM_Harvester_Back": "back"}


def marks():
    """Its marks in the sand, two millimetres fine, beside the other pictures of the ground: the scene finds them on any machine."""
    im = next(i for i in bpy.data.images if Path(i.filepath).name == "traces.exr")
    c = OpenEXR.File(str(Path(bpy.path.abspath(im.filepath)))).channels()["RGBA"].pixels.astype(np.float32)
    c = np.concatenate([np.round(c[..., :3] * 512) / 512, np.round(c[..., 3:] * 128) / 128], -1).astype(np.float16)
    OpenEXR.File({"compression": OpenEXR.ZIP_COMPRESSION, "type": OpenEXR.scanlineimage}, {"RGBA": c}).write(str(MARKS))
    im.filepath = str(MARKS)
    im.reload()
    print("%s: %.1f MB" % (MARKS.name, MARKS.stat().st_size / 1e6), flush=True)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--seconds", type=float, default=10.0)
    ap.add_argument("--out", default=str(B.ROOT / "scenes" / "harvester.blend"))
    args = ap.parse_args()
    t0, last = time.time(), int(args.seconds * F.FPS)
    st = B.stage(F.YAW)
    for f in range(0, last + 1):
        B.work(st, K.state(f / F.FPS), key=f)
    scene = st["scene"]
    marks()
    scene.frame_start, scene.frame_end, scene.render.fps = 0, last, F.FPS
    scene.frame_set(0)
    print("built %.0f s" % (time.time() - t0), flush=True)
    for name, shot in reversed(CAMERAS.items()):
        cam, _ = B.look(st, shot, "arrakis", **F.SUN)
        if cam.name != name:
            cam.name = name
        if name != "CAM_Harvester":                                    # the next one is made anew
            bpy.context.view_layer.update()
    scene.camera = bpy.data.objects["CAM_Harvester"]
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 1920, 1080, 100
    scene.cycles.samples, scene.cycles.use_denoising = 48, True
    out = Path(args.out).resolve()
    bpy.data.orphans_purge(do_recursive=True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True, relative_remap=True)
    bpy.ops.file.make_paths_relative()                                 # the pictures are found on any machine
    bpy.ops.wm.save_as_mainfile(filepath=str(out), compress=True)
    print("%s: %.1f MB, %d objects, %d points, %.0f s" % (out.name, out.stat().st_size / 1e6, len(scene.objects), sum(len(m.vertices) for m in bpy.data.meshes), time.time() - t0), flush=True)


if __name__ == "__main__":
    main()
