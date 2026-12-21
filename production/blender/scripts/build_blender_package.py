"""Pack the Arrakis desert as a folder anyone can open in Blender (5.3 or later).

    python production/blender/scripts/build_blender_package.py [--out DIR]

One light .blend per shot, next to the textures they share (relative paths, no
cache, no add-on). The wind, the sand running on the ground, the heat shimmer
and a slow camera move all follow the timeline: press play, or render the
animation (Ctrl+F12) to get an MP4 in `rendus/`.
"""
from __future__ import annotations

import argparse
import math
import shutil
import sys
from pathlib import Path

import bpy
from mathutils import Vector

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE / "lib"))
import render_previews as R  # noqa: E402
import wind_fx  # noqa: E402

FRAMES = 144                      # 6 s at 24 fps
SHOTS = [
    # file, camera, light, wind m/s, crests, ground sand, close detail, camera travel (forward, right, up) m
    ("01_crete_dans_le_vent", "CAM_BrinkAlong", "arrakis", 12.0, 10, True, False, (3.5, 0.0, 0.25)),
    ("02_erg_vu_du_ciel", "CAM_Aerial", "arrakis", 14.0, 44, False, False, (90.0, 0.0, 0.0)),
    ("03_sable_au_ras_du_sol", "CAM_Ground", "arrakis", 10.0, 0, True, True, (0.5, 0.35, 0.0)),
    ("04_grande_dune", "CAM_StarDune", "warm", 11.0, 10, False, False, (20.0, 25.0, 0.0)),
]


README = """DUNE - ARRAKIS : le desert dans Blender
========================================

Il faut Blender 5.3 ou plus recent (blender.org). Garde le dossier entier :
les scenes lisent les textures du dossier "textures".

OUVRIR
  Double-clique sur une scene. Commence par la premiere.
    01_crete_dans_le_vent    le sable decolle de la crete et file sur les rides
    02_erg_vu_du_ciel        survol de l'erg, les cretes fument au loin
    03_sable_au_ras_du_sol   gros plan : grains, rides, sable qui court
    04_grande_dune           la grande dune en etoile, lumiere chaude

VOIR LE MOUVEMENT
  Barre d'espace : lance la lecture. Le vent suit la timeline (6 secondes).
  Pave numerique 0 : entrer dans la camera, ou en sortir.
  Touche Z, puis "Apercu du materiau" ou "Rendu" : voir le sable et la lumiere.
  La fenetre 3D affiche un vent allege et ne montre ni la brume, ni l'air
  chaud : ils apparaissent dans le rendu final.

RENDRE
  F12 : l'image en cours, avec la brume, la chaleur et le vent complet.
  Ctrl+F12 : la video de 6 secondes, enregistree dans "rendus" (MP4).
  Pour passer en 4K : Proprietes > Sortie > Resolution % : 100 (50 = 1080p).
  Avec une carte graphique : Edition > Preferences > Systeme > Appareils de
  rendu Cycles, coche ta carte. Sans elle, Blender calcule sur le processeur.
  Plus rapide pour un essai : Resolution % a 25.

REGLER LE VENT
  Selectionne un objet FX_Spindrift, onglet Modificateurs (cle a molette) :
    Extinction    densite du voile
    Wind Speed    vitesse du vent, en m/s
    Strength      force de la crete
  Les nappes au sol sont FX_SandDrift_0, 1 et 2 (materiau, noeud "Opacity").

Hommage non officiel. Terrain, matieres et effets sont originaux : rien ne
vient des films.
"""


def move_camera(cam, travel):
    """Slow, steady travelling over the whole shot, without changing the aim."""
    m = cam.matrix_world.to_3x3()
    fwd = m @ Vector((0, 0, -1))
    fwd = Vector((fwd.x, fwd.y, 0)).normalized()
    right = Vector((fwd.y, -fwd.x, 0))
    start = cam.location.copy()
    end = start + fwd * travel[0] + right * travel[1] + Vector((0, 0, travel[2]))
    for frame, pos in ((1, start), (FRAMES, end)):
        cam.location = pos
        cam.keyframe_insert("location", frame=frame)
    for layer in cam.animation_data.action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = "LINEAR"


def viewer_layer(scene):
    """A view layer that shows everything, for the 3D viewport only: the two
    render layers each hide half of the picture from the camera."""
    vl = scene.view_layers.get("Apercu") or scene.view_layers.new("Apercu")
    vl.use = False
    for wm in bpy.data.window_managers:
        for win in wm.windows:
            win.view_layer = vl
    for screen in bpy.data.screens:
        for area in screen.areas:
            if area.type != "VIEW_3D":
                continue
            space = area.spaces.active
            space.clip_start, space.clip_end = 0.1, 200000.0
            space.shading.type = "SOLID"
            space.shading.use_compositor = "DISABLED"
            space.overlay.show_floor = space.overlay.show_axis_x = space.overlay.show_axis_y = False
            space.region_3d.view_perspective = "CAMERA"


def output_settings(scene, name):
    r = scene.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = 3840, 2160, 50
    scene.frame_start, scene.frame_end = 1, FRAMES
    r.fps = 24
    r.use_persistent_data = True
    scene.cycles.device = "GPU"           # Cycles falls back to the CPU when no GPU is set up
    scene.cycles.samples = 64
    scene.cycles.volume_bounces = 2
    r.filepath = f"//rendus/{name}_"
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    r.ffmpeg.format = "MPEG4"
    r.ffmpeg.codec = "H264"
    r.ffmpeg.constant_rate_factor = "PERC_LOSSLESS"
    r.ffmpeg.gopsize = 12


def build(shot, out):
    name, cam_name, light, wind, plumes, drift, closeup, travel = shot
    bpy.ops.wm.open_mainfile(filepath=str(R.BLEND))
    scene = bpy.context.scene
    cam = bpy.data.objects[cam_name]
    scene.camera = cam
    scene.render.resolution_x, scene.render.resolution_y = 3840, 2160
    R.apply_light(light, cam)
    R.apply_material("sand")
    R.set_lods(cam)
    if closeup:
        R.set_close_detail(cam, radius=60.0, pixel_size=2.0)
    terrain = wind_fx.Terrain(R.ROOT / "cache" / "erg_hero_height.npy")
    far = 2600.0
    if plumes:
        em = wind_fx.build_spindrift(terrain, cam, wind=wind, count=plumes,
                                     density=1.8 if cam_name == "CAM_Aerial" else 1.0)
        far = max(e["dist"] for e in em)
    if drift:
        wind_fx.build_drift(terrain, cam, wind=wind, sun=R.sun_direction())
    R.enable_fx_layer(far)
    R.set_heat(cam, R.HEAT.get(light, 0.5))
    move_camera(cam, travel)
    viewer_layer(scene)
    output_settings(scene, name)
    scene.frame_set(1)
    for img in bpy.data.images:
        src = Path(bpy.path.abspath(img.filepath))
        if img.source != "FILE" or not src.is_file():
            continue
        rel = Path("textures") / src.parent.name / src.name
        (out / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, out / rel)
        img.filepath_raw = "//" + rel.as_posix()
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"), compress=True, relative_remap=False)
    print("SAVED", name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(R.ROOT / "package" / "DUNE_ARRAKIS_Blender"))
    args = ap.parse_args()
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    for shot in SHOTS:
        build(shot, out)
    (out / "rendus").mkdir(exist_ok=True)
    (out / "rendus" / "les rendus arrivent ici.txt").write_text("Ctrl+F12 dans Blender : la video est enregistree dans ce dossier.\n")
    (out / "LISEZ-MOI.txt").write_text(README, encoding="utf-8")
    shutil.copy2(R.ROOT / "assets" / "materials" / "sand_library.blend", out / "bibliotheque_materiaux_sable.blend")


if __name__ == "__main__":
    main()
