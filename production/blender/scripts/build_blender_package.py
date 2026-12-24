"""Pack the Arrakis desert as a folder anyone can open in Blender (5.3 or later).

    python production/blender/scripts/build_blender_package.py [--out DIR] [--only 05_epice]

One light .blend per shot, next to the textures they share (relative paths, no
cache, no add-on). The wind, the sand running on the ground, the heat shimmer
and a slow camera move all follow the timeline: press play, or render the
animation (Ctrl+F12) to get an MP4 in `rendus/`.
"""
from __future__ import annotations

import argparse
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
    # seen from 1.5 km the veils still read as separate puffs: calm air here, heat and haze only
    ("02_erg_vu_du_ciel", "CAM_Aerial", "arrakis", 0.0, 0, False, False, (90.0, 0.0, 0.0)),
    ("03_sable_au_ras_du_sol", "CAM_Ground", "arrakis", 10.0, 0, True, True, (0.5, 0.35, 0.0)),
    ("04_grande_dune", "CAM_GreatDune", "warm", 11.0, 10, False, False, (20.0, 25.0, 0.0)),
]


DESERT = tuple(shot[0] for shot in SHOTS)
THOPTER = ("06_ornithoptere_decollage", "07_ornithoptere_au_repos")
WORM = "08_ver_des_sables"
HARVESTER = "09_moissonneuse"
GUIDE = [       # text, and the scenes it is about: it is left out when none of them is in the folder
    ("""DUNE - ARRAKIS : le desert dans Blender
========================================

Il faut Blender 5.3 ou plus recent (blender.org). Garde le dossier entier :
les scenes lisent les textures du dossier "textures".

LES SCENES (6 secondes chacune, sauf mention contraire)
""", ()),
    ("""  01_crete_dans_le_vent    le sable decolle de la crete et court sur les rides
                           (rides simulees grain a grain, vent au sol renforce)
""", DESERT[:1]),
    ("""  02_erg_vu_du_ciel        survol de l'erg dans la brume chaude (air calme)
""", DESERT[1:2]),
    ("""  03_sable_au_ras_du_sol   gros plan : grains, rides, sable qui serpente
""", DESERT[2:3]),
    ("""  04_grande_dune           la plus haute dune de l'erg, lumiere chaude, sa crete fume
""", DESERT[3:4]),
    ("""  05_epice                 l'epice : 613 000 grains de sable et d'ambre, un par un,
                           sur les rides, dans le vent (20 fois plus lent que nature)

DANS LA SCENE DE L'EPICE
  Deux cameras : CAM_Veins (les rides, la grande dune au loin) et CAM_Grains
  (tout pres). Pour changer : clique une camera dans la liste en haut a droite,
  puis View > Cameras > Set Active Object as Camera.
  En haut de la fenetre, le menu des scenes propose aussi "Spice Sample" :
  une poignee d'epice (un million de grains), pour juger la matiere.
  La fenetre 3D ne montre qu'un grain sur dix, simplifie ; le rendu les
  montre tous.
""", ("05_epice",)),
    ("""  06_ornithoptere_decollage  l'appareil se reveille piece par piece, avec le son :
                           les yeux, les phares, les verrous, les six ailes, les
                           reacteurs, puis il part au-dessus de la camera (17 s)
""", THOPTER[:1]),
    ("""  07_ornithoptere_au_repos  le meme apres quelques jours dehors : du sable pose sur
                           le dos et les ailes, le vent qui passe par-dessus
""", THOPTER[1:]),
    ("""  08_ver_des_sables        le plus grand des vers, 4,4 km de long : il creve la plaine de
                           son arene, cherche ce qui l'a appele, puis replonge (44 s)
""", (WORM,)),
    ("""  09_moissonneuse          l'usine a epice, 137 m de long, au travail dans l'arene :
                           mandibules, trompe, chenilles, tout tourne (10 s)
""", (HARVESTER,)),
    ("""
DANS LES SCENES DE L'ORNITHOPTERE
  Scene 06 : les reperes de la timeline changent de camera tout seuls (Yeux,
  Ailes, Reacteurs, Decollage). Le son est dans l'editeur Sequencer. Autres
  cameras : CAM_Cockpit, CAM_Racine_Des_Ailes, CAM_Pattes.
  Scene 07 : CAM_Au_Repos, CAM_Dos, CAM_Face, CAM_Vent_Au_Sol.
  Pour changer : clique une camera dans la liste en haut a droite, puis
  View > Cameras > Set Active Object as Camera.
  Le sable en l'air n'est calcule qu'au rendu : la fenetre 3D reste rapide.
  Scene 07 sans vent : dans la liste en haut a droite, decoche l'appareil photo
  de la collection FX_Wind.
  Scene 07 : les yeux sont allumes. Pour les eteindre : clique le squelette
  (RIG_Ornithopter), mode Pose, os "body", icone de l'os > Custom Properties :
  eyes_L et eyes_R a 0. Meme chose pour les phares (beam) et les feux (nav).
  Ces deux scenes sont lourdes (4 millions de triangles pour l'appareil) :
  commence a 25 %, et ferme les autres logiciels avant une image en 4K.
  Le film complet fait 413 images. Pour aller plus vite, rends un plan a la
  fois : Output Properties > Frame Range > Frame Start et End
    Yeux 0 a 65, Ailes 66 a 131, Reacteurs 132 a 179, Decollage 180 a 412.
  Le decollage est le plus long : a chaque image, Blender calcule le nuage de
  sable avant de commencer. Pour un essai sans sable, decoche l'appareil photo
  de la collection FX_Wind.
""", THOPTER),
    ("""
DANS LA SCENE DU VER
  Trois mouvements a la suite sur la timeline : il sort (images 1 a 457), il se
  balance (457 a 731), il replonge (731 a 1067). Ils sont dans l'editeur
  Nonlinear Animation (NLA) : on peut les deplacer, les couper, les repeter.
  Trois cameras : CAM_Worm (depuis la dune, a 1,6 km, avec trois personnes sur
  la crete), CAM_Worm_Mouth (devant sa gueule), CAM_Worm_Side (de profil).
  LE FAIRE BOUGER TOI-MEME : clique RIG_Sandworm dans la liste en haut a droite,
  puis Object Properties (le carre orange) > Custom Properties :
    on_path        mets 1 : il quitte ses mouvements et se couche le long de
                   la courbe WORM_Path
    advance        le fait glisser le long de la courbe, en metres
    mouth_on_path  ouvre sa gueule : 0 fermee, 1 grande ouverte
  Pour changer son chemin : clique WORM_Path, touche Tab, deplace les points
  (touche G), Tab pour finir.
  Le sable qui explose n'est pas dans cette scene : il a ete calcule a part,
  par nos propres programmes, et il est dans le film.
""", (WORM,)),
    ("""
DANS LA SCENE DE LA MOISSONNEUSE
  Appuie sur lecture : elle travaille (images 0 a 240). Quatre cameras :
  CAM_Harvester (de trois quarts), CAM_Harvester_Face (de face),
  CAM_Harvester_Tracks (au ras des chenilles), CAM_Harvester_Back (de dos).
  LA BOUGER TOI-MEME : clique RIG_Harvester dans la liste en haut a droite, puis
  mode Pose : la trompe, les mandibules, les pattes et les canons ont leurs os.
  Le reste est dans Object Properties (le carre orange) > Custom Properties :
    run     metres parcourus : les chenilles tournent
    cut     metres de chaine : les tronconneuses tournent
    alarm   1 allume les gyrophares rouges
  Ces reglages sont animes : clic droit > Clear Keyframes avant d'y toucher.
  La poussiere n'est pas dans cette scene : elle a ete calculee a part, par nos
  propres programmes, et elle est dans le film.
""", (HARVESTER,)),
    ("""
AVANT LE PREMIER RENDU (une seule fois)
  Edit > Preferences > System > Cycles Render Devices : Metal,
  coche seulement le GPU (sur Mac M1-M4). Le tout premier rendu prend
  quelques minutes de plus : Blender prepare le GPU.

VOIR LE MOUVEMENT
  Barre d'espace : lecture.
  View > Cameras > Active Camera : entrer dans la camera, ou en sortir.
  La fenetre 3D ne montre ni la brume ni l'air chaud : ils n'apparaissent
  qu'au rendu.
""", ()),
    ("""  Le vent suit la timeline ; dans la fenetre 3D il est allege.
""", (*DESERT, "05_epice", *THOPTER)),
    ("""
RENDRE
  Les scenes sont reglees en 4K (3840 x 2160), 128 echantillons, debruiteur,
  24 images par seconde.
  1. Essai : Output Properties (l'icone d'imprimante) > Format > Resolution %
     a 25, puis Render > Render Image. Note le temps.
     Une image 4K prend environ 16 fois plus longtemps.
  2. Image 4K : remets 100 %, puis Render > Render Image.
     Dans la fenetre du rendu : Image > Save As.
  3. Video : Render > Render Animation. Le MP4 arrive dans "rendus"
     (24 images par seconde de film). C'est fini quand la barre du bas a
     disparu.
""", ()),
    ("""
REGLER LE VENT DU DESERT
  Objets FX_Spindrift, onglet Modifiers (la cle a molette) :
    Extinction    densite du voile
    Wind Speed    vitesse du vent, en m/s
    Strength      force de la crete
  Sable au sol : FX_SandDrift_0, 1 et 2 (Shader Editor, noeud "Opacity").
""", DESERT),
    ("""
REGLER LE VENT DE L'EPICE
  Objets Spice_Wind et Spice_Glitter, onglet Modifiers (la cle a molette) :
    Slow Motion     0.05 = 20 fois plus lent que nature
    Viewport Share  part des grains visibles dans la fenetre 3D
""", ("05_epice",)),
    ("""
D'OU VIENNENT LES DUNES
  De vrais deserts, mesures. Autour de toi : Great Sand Dunes, Colorado (U.S.
  Geological Survey, 3D Elevation Program, domaine public). Au loin : Liwa,
  en Arabie. Credit obligatoire, a garder avec les fichiers :
  "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus
  Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European
  Union and ESA; all rights reserved"

Hommage non officiel. L'arene, les objets, les matieres et les effets sont
originaux : rien ne vient des films.
""", ()),
]


def guide(out):
    return "".join(text for text, about in GUIDE if not about or any((out / f"{name}.blend").is_file() for name in about))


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
    r.resolution_x, r.resolution_y, r.resolution_percentage = 3840, 2160, 100
    scene.frame_start, scene.frame_end = 1, FRAMES
    r.fps = 24
    r.use_persistent_data = True
    scene.cycles.device = "GPU"           # Cycles falls back to the CPU when no GPU is set up
    scene.cycles.samples = 128            # adaptive sampling stops early where the image is clean
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.015
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    scene.cycles.denoising_use_gpu = True
    scene.cycles.volume_bounces = 2
    r.filepath = f"//rendus/{name}_"
    r.image_settings.media_type = "VIDEO"
    r.image_settings.file_format = "FFMPEG"
    r.ffmpeg.format = "MPEG4"
    r.ffmpeg.codec = "H264"
    r.ffmpeg.constant_rate_factor = "PERC_LOSSLESS"
    r.ffmpeg.gopsize = 12
    r.ffmpeg.audio_codec, r.ffmpeg.audio_bitrate, r.ffmpeg.audio_mixrate = "AAC", 256, 48000


def save(out, name):
    """Save the open file in the folder, with its textures and its sounds next to it."""
    for snd in bpy.data.sounds:
        src = Path(bpy.path.abspath(snd.filepath))
        (out / "sons").mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, out / "sons" / f"{name}.wav")
        snd.filepath = f"//sons/{name}.wav"
    for img in bpy.data.images:
        src = Path(bpy.path.abspath(img.filepath))
        if img.source != "FILE" or not src.is_file():
            continue
        rel = Path("textures") / src.parent.name / src.name
        (out / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, out / rel)
        img.filepath_raw = "//" + rel.as_posix()
    bpy.context.preferences.filepaths.save_version = 0                       # no copy of the previous file in the folder
    bpy.ops.wm.save_as_mainfile(filepath=str(out / f"{name}.blend"), compress=True, relative_remap=False)
    print("SAVED", name)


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
    if wind and plumes:
        em = wind_fx.build_spindrift(terrain, cam, wind=wind, count=plumes,
                                     )
        far = max(e["dist"] for e in em)
    if wind and drift:
        wind_fx.build_drift(terrain, cam, wind=wind, sun=R.sun_direction())
    if wind:
        R.enable_fx_layer(far)
    R.set_heat(cam, R.HEAT.get(light, 0.5))
    move_camera(cam, travel)
    viewer_layer(scene)
    output_settings(scene, name)
    scene.frame_set(1)
    save(out, name)


def ornithopter(name, out):
    """The craft in the desert: taking off, or at rest with the sand on it."""
    import render_ornithopter as O
    import thopter_package as T
    scene_of = {THOPTER[0]: lambda: T.takeoff(O), THOPTER[1]: lambda: T.at_rest(O, FRAMES)}
    first, last = scene_of[name]()
    scene = bpy.context.scene
    viewer_layer(scene)
    output_settings(scene, name)
    scene.frame_start, scene.frame_end = first, last
    scene.frame_set(first)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    if bpy.data.objects["SUN_Arrakis"].data.energy < 1.0:
        raise SystemExit(f"{name}: the sun is out")
    save(out, name)


def on_its_skeleton(out, name, file):
    """The worm, or the harvester, in its arena."""
    bpy.ops.wm.open_mainfile(filepath=str(R.ROOT / "scenes" / file))         # built by rig_sandworm.py, rig_harvester.py
    scene = bpy.context.scene
    first, last = scene.frame_start, scene.frame_end
    viewer_layer(scene)
    output_settings(scene, name)
    scene.frame_start, scene.frame_end = first, last
    scene.frame_set(first)
    save(out, name)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=str(R.ROOT / "package" / "DUNE_ARRAKIS_Blender"))
    ap.add_argument("--only", default="", help="one scene, by its file name; the others are left as they are")
    args = ap.parse_args()
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    for shot in SHOTS:
        if args.only in ("", shot[0]):
            build(shot, out)
    (out / "rendus").mkdir(exist_ok=True)
    (out / "rendus" / "les rendus arrivent ici.txt").write_text("Ctrl+F12 dans Blender : la video est enregistree dans ce dossier.\n")
    if args.only in ("", "05_epice"):
        bpy.ops.wm.open_mainfile(filepath=str(R.ROOT / "scenes" / "spice.blend"))      # built by build_spice.py
        for scene in bpy.data.scenes:
            output_settings(scene, "05_" + scene.name.lower().replace(" ", "_"))
        bpy.data.scenes["Spice Sample"].frame_end = 1                                # nothing moves in it
        save(out, "05_epice")
    for name in THOPTER:                                                     # built by build_ornithopter.py
        if args.only in ("", name):
            ornithopter(name, out)
    for name, file in ((WORM, "sandworm.blend"), (HARVESTER, "harvester.blend")):
        if args.only in ("", name):
            on_its_skeleton(out, name, file)
    if args.only in ("", "bibliotheque_materiaux_sable"):
        bpy.ops.wm.open_mainfile(filepath=str(R.ROOT / "assets" / "materials" / "sand_library.blend"))
        save(out, "bibliotheque_materiaux_sable")
    (out / "LISEZ-MOI.txt").write_text(guide(out), encoding="utf-8")


if __name__ == "__main__":
    main()
