# Asset catalogue — DUNE · ARRAKIS

One sheet per asset. Sizes are measured on the files, not estimated. "Validated" means that the project's owner has seen the renders and said yes.

Every model is original: built or simulated by the scripts of this repository. No photograph, no downloaded model and no element taken from the films is used. Two exceptions: the bare body under the clothes of the Fremen comes from MakeHuman (CC0, public domain); and the relief of the dunes: it was measured on two real deserts, and carries a credit (see The erg).

## Spice

| | |
|---|---|
| Source | `production/blender/scenes/spice.blend`, built by `build_spice.py`, `simulate_spice.py`, `lib/spice_shader.py` |
| What it is | Grains of amber and copper gathered in the sand, on wind ripples and in the air |
| Grains | 19 shapes: 7 of quartz (3 632 to 4 448 triangles each), 8 of amber (5 364 to 8 840), 4 scales (4 048 to 7 000) |
| Size of a grain | half of the sand is under 0.37 mm across, of the amber under 0.43 mm, of the scales under 0.53 mm; nine in ten under 0.50, 0.58 and 0.72 mm |
| Scene `Spice` | 613 225 settled grains (83 % quartz, 13 % amber, 4 % scales), 15 000 hopping, 15 000 scales adrift, ripples to the horizon |
| Scene `Spice Sample` | 993 500 grains: a handful let go on the sand, 24 mm high |
| Materials | `Spice_Quartz`, `Spice_Amber`, `Spice_Flake`, `Spice_Ground`, `Spice_Plain_Sand`, `Spice_Veil` |
| Textures | `textures/terrain/ripples_height.png` (1024², 16 bit); all the rest is procedural |
| Animation | the wind, a formula of time (Geometry Nodes group `GN_SpiceWind`), 144 frames at 24 fps, twenty times slower than life |
| Reviews | `renders/reviews/spice_veins.png`, `spice_grains.png`, `spice_sample.png`, `spice_lights.png` |
| .blend | 27.8 MB |
| Files for the site | `production/blender/exports/spice/`: `spice.glb` (47 kB, the shapes of the grains), `grains.bin` (449 kB, the place of 24 704 grains lifted from the Blender scene, 48 mm that repeat), `spice.js` and `lens.js`, examples that lay them, light them, blow on them and photograph them in Three.js. One unit is one metre, y up, the wind towards +x. Made by `export_spice.py` |
| Licence | original work of this project |
| State | validated in Blender on 22 December 2026. Light version made on 24 December, compared with the Blender pictures; measured by its page on a phone (Apple graphics, 603×1137): 4 to 5.3 ms an image, room for more than 60 images per second. It waits on this branch: it goes to `main` with the code that reads it |

## Ornithopter

| | |
|---|---|
| Source | `production/blender/scenes/ornithopter.blend`, built by `build_ornithopter.py` |
| What it is | A war machine of our own, half insect: an armoured head with two faceted eyes under a hard brow, a hunched back with nine spines, six beating wings, a scorpion's tail of seven rings, six folding legs, two jets, two guns under the jaw |
| Size | 23.0 m long (24.5 m from its probes to its fins), 29.2 m across, 5.8 m high with its spines, belly 1.2 m above the sand; wings of 12.0, 12.8 and 11.6 m |
| Crew | 2 pilots, 4 passengers |
| Pieces | 185 objects on 112 meshes (right-hand pieces mirror the left ones) |
| Triangles | 4 195 565 shown, 2 736 455 stored |
| Skeleton | 117 bones; each lamp and each jet reads its own number on the rig |
| Animations | loops at 24 fps: `Hover` (5 beats in 8 images), `Cruise` (9 in 16), `Climb` (3 in 4), `Glide` (72 images); `Unfold` 41 images, `Legs_Up` and `Legs_Down` 61; `Parked` |
| Materials | 28, all named `Thopter_*`: brushed sheets and armour plates, blackened bars, forged frames, bronze, cast metal, steel, chrome, titanium, paint of the marks, glass, leaves of the wings, leather, rubber, lamps, fire and flame of the jets, dials (see `docs/MATERIALS.md`) |
| Textures | none: numbers on the mesh and procedural noise |
| Sounds | thirteen layers, one for each part that starts, and their mix (17.2 s, 48 kHz stereo), computed by `make_ornithopter_sound.py` from the measures of a model video (see `docs/ASSET_RESEARCH.md`); nothing is recorded or sampled |
| Fonts | B612 (SIL Open Font License, `assets/fonts/`) for the stencils |
| Reviews | `renders/reviews/ornithopter_rest_dune.png`, `ornithopter_rest_back.png`, `ornithopter_rest_eye.png`, `ornithopter_wind_back.png`, `ornithopter_wind_ground.png`, `ornithopter_hover.png`, `ornithopter_takeoff.png`, `ornithopter_lights.png` |
| Technical sheet | `production/blender/documentation/ornithopter_plan.jpg` |
| .blend | 64 MB |
| Files on the site | `craft.glb` 8.8 MB for computers, `craft_light.glb` 3.5 MB for phones, `craft.json` (pieces, materials, skeleton). What never shows from outside is left out, a piece that exists on both sides is stored once |
| Triangles on the site | stored: 1 192 095 in six versions of detail, 394 580 in five for phones |
| Licence | original work of this project |
| State | second version: the wings of the first were too slow, its hull shook at take-off, its shape was too mild. On the site, in the open desert: one walks up to it, steps aboard and flies it |

## Sandworm

| | |
|---|---|
| Source | `production/blender/scenes/sandworm.blend`, built by `rig_sandworm.py`; the pictures and the film are built finer, by `build_sandworm.py` and `film_sandworm.py` |
| What it is | The greatest of all the worms: overlapping rings of a hide like old slate, a head that shuts like a bud of stone, a round mouth set with teeth of milky crystal down to the throat, embers far inside |
| Size | 4.4 km long, 420 m through, mouth half a kilometre wide. 2.1 km of its length come out of the ground; bent over the plain, its highest point is about 1.4 km up |
| Pieces | 166 rings (each with its own splits, broken edge and cracks), 32 scutes, 1 699 teeth, the soft body under the rings |
| Place | the middle of the arena, 3.4 km north of the craft |
| Skeleton | 59 bones, one every 80 m along its line |
| Animations | `Breach` 19 s (it bursts out of the plain), `Sway` 11.4 s loop (it looks for what called it), `Withdraw` 14 s (it goes back) |
| Mouth | two shapes, half open and shut. In Blender, property `mouth` (played by the movements) or `mouth_on_path` |
| Triangles on the site | computer 232 116, of which 45 360 (`Worm_Tail`) stay under the sand in the three movements and can be hidden; phone 68 580 |
| Materials | 2, procedural: `MAT_Worm_Hide` (slate, flesh, sand lying on it, embers) and `MAT_Worm_Crystal` (see `docs/MATERIALS.md`) |
| Textures | none in Blender: numbers on the mesh and procedural noise. For the site they are computed by `export_sandworm.py` |
| Film | 470 images, 19.6 s, 1920×1080, four shots, with its sound. The sand in the air (fluid, grains, blocks, light) is computed by this project's own programs, not by Blender (see `docs/BLENDER_PIPELINE.md`) |
| Sounds | the sound of the film (`lib/worm_sound.py`), computed; nothing is recorded or sampled |
| Reviews | taken out of the film: `renders/reviews/sandworm_blast.png`, `sandworm_wave.png`, `sandworm_storm.png`, `sandworm_below.png`, `sandworm_mouth.png`, `sandworm_dive.png` |
| .blend | 53 MB, 748 000 points for the worm: light enough to be played and bent by hand. Three cameras (`CAM_Worm`, `CAM_Worm_Mouth`, `CAM_Worm_Side`), three people on the dune. Opened again from another folder and rendered: no picture missing, no script needed |
| Files for the site | `production/blender/exports/sandworm/sandworm.glb` (11.8 MB, computer) and `sandworm_light.glb` (3.6 MB, phone); `sandworm.js`, next to them, is an example that loads, dresses and moves the worm in Three.js. Metres, the hole at the origin; x to the left of the worm, y up, z ahead of it. In the arena: root at (−1400, 8.29, −2150), turned by −56° about y |
| Licence | original work of this project |
| State | model, movements and film finished. The light files wait on this branch: they go to `main` with the code that reads them |

## The Gouffre (in the code: the Maw)

| | |
|---|---|
| Source | `production/blender/scripts/build_maw.py` (pictures), `film_maw.py` (film), `export_maw.py` and `pack_maw.mjs` (light version); its shape in `lib/maw_body.py`, its movements in `lib/maw_motion.py` |
| What it is | The creature of Ocrane, drawn for this project; it takes the place of the sandworm. A spiral shell bristling with lances, as high as a mountain, and what lives in it: two amber eyes in the dark of its door, a round mouth whose rows of teeth turn like a screw, an ember far down its throat, nine arms with scales and hooks. It screws itself out of the plain, that turns and opens like a funnel |
| Size | 1 660 m high, last turn of the shell about 1 200 m wide, longest arm 1 780 m; the funnel is 1 400 m wide and 250 m deep |
| Place | the middle of the arena |
| Skeleton | 203 bones |
| Animations | `Rise` 26 s, `Watch` 12 s loop, `Roar` 8 s, `Strike` 9 s (its arm hits the sand at 4.4 s), `Swallow` 11 s, `Sink` 15 s, `Swim` 9 s loop (under the sand, only its tip out, turning) |
| Triangles on the site | computer 148 668; phone 41 054. Nine draw calls, two more for its sand |
| Materials | five matters, procedural in Blender (shell, nacre, flesh, horn, eyes); pictures computed by `export_maw.py` for the site (see `docs/MATERIALS.md`) |
| Reviews | `renders/reviews/gouffre_rise.png` (the film), `gouffre_face.png` (Blender), `gouffre_browser.png` and `gouffre_browser_roar.png` (the light version, live in a browser) |
| Files for the site | `production/blender/exports/gouffre/`: `gouffre.glb` (14.7 MB, computer), `gouffre_light.glb` (5.8 MB, phone), `grain.webp`, `whirl.webp`, `banks.webp`; three examples in Three.js: `gouffre.js` (loads, dresses and moves it), `sand.js` (the plain that turns and opens), `dust.js` (the dust, and the sand that runs off its shell). Metres; x to its left, y up, z ahead of it |
| Licence | original work of this project; nothing is taken from a film or a book |
| State | shape chosen by the owner on 26 December 2026; light version made the same day, waiting for the site; the film is being computed |

## Spice harvester

| | |
|---|---|
| Source | `production/blender/scripts/build_harvester.py`; `production/blender/scenes/harvester.blend`, built by `rig_harvester.py`, is the same machine at work, to be opened and played |
| What it is | A war beetle on tracks, from the same army as the ornithopter: dark brushed metal, hard brows, amber eyes. Its mandibles are chainsaws that sweep the red spice in front of a bell, a toothed crown loosens the sand, a jointed snout swallows it, cyclones on its back sort it; the sand that is left leaves by six pipes at the stern, as a plume |
| Size | 137 m long, 57 m wide at the tracks, 45 m high at the horn. It goes at a walking pace, 1.6 m/s |
| Place | the arena, on the spice, at (−1400, 1890) in Blender |
| Pieces | 96, many of them used on both sides: 1.5 million triangles for one side of what is double, 3.8 million in all, belts and chains included |
| Skeleton | 75 bones in Blender; 158 joints in the files for the site, where each piece that turns has its own. Six legs on six pairs of tracks, each one follows its own sand: the shell stays level |
| What turns by itself | belts (540 shoes), chains (128 cutters), crown, fans, wheels: they follow the metres it has come |
| Materials | 21, procedural, on one recipe for wear, dust, spice and oil (see `docs/MATERIALS.md`) |
| Textures | none: numbers on the mesh and procedural noise |
| Film | 538 images, 22.4 s, 1920×1080, five shots, with its sound. The dust is computed by this project's own programs, not by Blender (see `docs/BLENDER_PIPELINE.md`) |
| Sounds | the sound of the film (`lib/harvester_sound.py`), computed; nothing is recorded or sampled |
| Files for the site | `production/blender/exports/harvester/`: `harvester.glb` (computer) and `harvester_light.glb` (phone); `plume.bin`, six seconds of its dust that turn round for ever; `harvester.js` and `plume.js`, examples that load, dress and move them in Three.js. Metres, the machine at the origin; x to its left, y up, z ahead |
| Licence | original work of this project |
| Reviews | taken out of the film: `renders/reviews/harvester_sun.png`, `harvester_belts.png`, `harvester_crown.png`, `harvester_sky.png`, `harvester_alarm.png` |
| State | approved by the owner on 24 December 2026. The light files wait on this branch: they go to `main` with the code that reads them |

## The Fremen

| | |
|---|---|
| Source | `production/blender/scripts/build_fremen.py`: `lib/fremen.py` (who they are, their poses, their cloaks), `lib/stillsuit.py` (the suit), `lib/garment.py` (sheets, seams, thread), `lib/human.py` (body, skeleton), `lib/drape.py` (cloth), `lib/fremen_gear.py` (what they hold), `lib/fremen_shader.py` (materials) |
| What it is | Three people of the desert: the sentinel with a hook for the worm, the bearer of water with her jar, the elder with a staff and his rings of water |
| Size | 1.92 m, 1.68 m and 1.75 m as they stand, to the top of the head |
| Triangles | 1 583 000, 1 494 000 and 1 493 000 without the cloaks, of which 172 000 to 195 000 for the thread of the seams alone; about 290 000 more for the cloak once drawn |
| The suit | our own drawing: a quilting whose seams run and fork like the ripples of the sand, computed on the body; amber bladders for the water on the thighs and calves, a cooled spine for the breath, a regulator on the chest, plates of brushed dark metal, wound boots, a mask with two filters |
| Cloaks | half a disc of cloth, laid on the shoulders and left to fall in the wind by Blender's cloth simulation |
| Materials | woven cloth, waxed hide, rubber, brushed gunmetal and steel, old bronze, skin, eyes blue within blue, hair; all procedural, all dusty from the ground up |
| Hair | eyebrows and lashes (1 140), and the elder's beard (16 000) |
| Movement | `lib/fremen_walk.py`: the walk without a rhythm (steps, drags, sweeps, never at the same interval), feet and staff planted on the real sand, prints that stay |
| Body | the base mesh and shapes of MakeHuman, released under CC0 (public domain), prepared by `prepare_human.py` into `assets/human/human.npz` (15.8 MB); the costume, the gear and the movement are original |
| Film | four shots, 12.75 s at 24 images per second, 1600x900, with its own sound (`film_fremen.py`, `lib/fremen_sound.py`): the walk, the steps in the sand, the three of them, the eyes |
| Reviews | taken out of the film: `renders/reviews/fremen_walk.png`, `fremen_steps.png`, `fremen_trio.png`, `fremen_eyes.png` |
| Licence | original work of this project, but for the CC0 body |
| For the browser | `production/blender/exports/fremen/fremen_<who>.glb` (three sizes in one file) and `fremen_<who>_light.glb` (the two smaller ones, for phones), made by `export_fremen.py` and `pack_fremen.mjs`; eight moves with their cloaks; `fremen.js` plays them |
| Triangles, browser | body 26 000 / 8 000 / 1 800, what they carry 3 400 / 1 200 / 200, cloak and panels on top; one skeleton of 72 bones, 41 of them for the cloth |
| State | shape validated on 24 December 2026, sound of the walk and of the steps on 25 December, film finished the same day; light version made, waiting for the site |

## The sietch

| | |
|---|---|
| Source | `production/blender/scripts/simulate_sietch.py` (the rock), `simulate_sietch_shade.py` (its hollows), `build_sietch.py` (pictures): `lib/sietch.py` (its shape, cut by hand), `lib/sietch_scene.py` (the sand around, the stone), `lib/sietch_shade.py` (dust, soot and occlusion in the stone), `lib/sietch_metal.py` (door, lamps, catchers of water), `lib/sietch_life.py` (who lives there), `lib/sietch_air.py` (light in the dust) |
| What it is | A city dug in a mesa: a cleft that nobody sees from afar, a round court of galleries under the open sky, a great door of brushed metal, a hall of pillars around its water |
| Size | the mesa 660 m wide, about 110 m high; the court 90 m across; the door 21 m high; the hall 80 by 94 m and 60 m high |
| Place | (720, 1620) in Blender, level of the court 96.62 m. **On the site it is turned by 216.8° where it stands**, so that the low sun of the game lights its cliff as in Blender's pictures; its cleft then looks north-west, towards the arena |
| The rock | weathered by the simulation of the title's stones, in tiles; then the tools of its people: dressed faces, rows of the pick, steps |
| Light | the sun; the day that falls into the hall through three wells; one hundred lamps |
| Film | five shots, 24.5 s at 24 images per second, 1920x1080, with its own sound (`film_sietch.py`, `lib/sietch_sound.py`): the cliff, the cleft, the court, the door that opens, the hall |
| Licence | original work of this project |
| For the browser | `production/blender/exports/sietch/`: `sietch.glb` (12 MB) and `sietch_light.glb` (8.4 MB, for phones), `sietch_walk.bin` and `.json` (floor, walls, light on whoever stands there, sand around), made by `export_sietch.py` and `pack_sietch.mjs`; `sietch.js` dresses and lights it |
| Triangles, browser | the rock 776 000 up close, 270 000 from afar, in 175 blocks of which only what is seen is drawn (the hall alone: 96 000); 63 000 for the whole mesa from the other side of the desert; metal 90 000. On phones 503 000, 235 000, 43 000 and 37 000 |
| State | shape validated on 25 December 2026, pictures the same day; light version made, waiting for the site |

## The planet

| | |
|---|---|
| Source | `production/blender/scripts/simulate_planet.py` (relief of the whole planet), `fetch_real_deserts.py` and `simulate_region.py` (the seven regions), `build_planet.py` (pictures); `lib/planet.py`, `planet_paint.py`, `planet_air.py`, `planet_storm.py` |
| What it is | Arrakis from space, and seven regions seen from about a hundred kilometres up: the great erg, the worm's arena, the spice fields, the cliffs of the sietch, the northern wall, the gorges, the pole |
| Size | radius 6000 km; relief from -4.5 to 16.2 km, 61 % of the ground under sand; regions 340 to 620 km wide |
| Relief | invented plates, basins, craters, rivers and wind for the planet; in the regions, real dunes and canyons measured from space (Rub al-Khali, Grand Erg Oriental, Yemen, Tassili), enlarged 1.3 to 1.9 times |
| How high it is drawn | 8 times too high from space, 1.9 times in the regions |
| Triangles, browser | 442 000 for the planet, 522 000 for a region; on phones 111 000 and 130 000 |
| For the browser | `production/blender/exports/planet/`, made by `export_planet.py`: the planet 7.7 MB (2.2 MB on phones), about 1 to 2 MB for a region, fetched when it is chosen; example `planet.js` |
| Animation | the great storm turns; the camera goes down to a region (`Voyage`) |
| Licence | original work of this project, except the measured relief: Copernicus WorldDEM-90, whose credit must be shown (`planet.json`, `credits`) |
| State | shape validated on 26 December 2026, dunes the same day; light version made, waiting for the site |

## The erg

| | |
|---|---|
| Source | `production/blender/scenes/arrakis_environment.blend`, built by `fetch_real_dunes.py`, `generate_dunes.py` and `build_environment.py` |
| Size | 8.2 km around the visitor at 2 m per point, 32.8 km beyond, 120 km of horizon |
| Triangles on the site | the relief is drawn finer and finer towards the eye, a few hundred thousand at a time; 150 968 for the horizon |
| Materials | `MAT_ErgSand` |
| Textures | heights (4096², 16 bit), masks, relief, ripples, avalanches of the slip faces |
| Files on the site | `ground_*.bin`: the whole relief in one piece, 9.4 MB for a computer, 3.4 MB for a phone; `erg_horizon.glb`: the mountains far away, 0.4 MB |
| Dunes | real ones: Great Sand Dunes (Colorado) around the visitor, Liwa (Empty Quarter) out to the horizon (`lib/real_dunes.py`); the first relief is kept around the title's stones and the ornithopter |
| The worm's arena | centre (-1400, 2150) in Blender: a flat plain 2.1 km across, closed in by eleven dunes, spice on the ground (blue channel of the masks) |
| Animation | none; the wind is separate (`lib/wind_fx.py`) |
| Licence | near dunes: U.S. Geological Survey, 3D Elevation Program, public domain. Far dunes: Copernicus WorldDEM-30, free to use and adapt, credit compulsory (full text in `BLENDER_PIPELINE.md`, section 2). Arena, spice, sand: original work of this project |
| State | arena and spice approved by the owner on 23 December 2026; dunes redone from real deserts and approved the same day |

## The title's stones

| | |
|---|---|
| Source | `production/blender/scenes/ocrane_letters.blend`, built by `simulate_rock.py` and `build_letters.py` |
| Size | six stones, O C R A N E, 110 m high above the sand; one walks under the A |
| Triangles for the site | 203 773 for the word, 239 200 for the gate seen from close |
| Materials | `MAT_Sandstone` |
| Textures | bare sandstone (6 m tile), one colour per bed |
| Files for the site | `letters.glb` 1.1 MB, `gate.glb` 1.2 MB, in `production/blender/exports/letters/` with the change to the code (`code.patch`) |
| Animation | none |
| Licence | original work; outlines from Ibarra Real Nova Bold, SIL Open Font License (`assets/fonts/`) |
| State | OCRANE, approved by the owner on 26 December 2026; the site still shows the seven stones of ARRAKIS |

## Fallen blocks

| | |
|---|---|
| Source | same scene, shapes from `simulate_boulders.py` |
| Size | six shapes, scattered at different scales around the feet of the stones |
| Materials | `MAT_Sandstone` |
| Files on the site | inside `letters.glb` and `gate.glb` |
| Animation | none |
| Licence | original work of this project |
| State | on the site, waiting for the owner's opinion |

## Sand materials

| | |
|---|---|
| Source | `production/blender/assets/materials/sand_library.blend`, built by `create_materials.py` |
| Content | seven materials from one node group (`docs/MATERIALS.md`) |
| Textures | the simulated ripples only |
| Reviews | `renders/lookdev/sand_library_*.png` |
| Licence | original work of this project |
| State | renders seen by the owner |
