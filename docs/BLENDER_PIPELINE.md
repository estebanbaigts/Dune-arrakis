# Blender pipeline — DUNE · ARRAKIS

Blender is where the desert is built. The web experience reads what Blender exports. It never invents its own terrain, light or sand.

All scripts run with the `bpy` module (Blender 5.3.1 as a Python package) or with `blender -b -P`. Everything is deterministic: the seeds are fixed, so rerunning a script produces the same data.

## Environment used so far

| | |
|---|---|
| Blender | 5.3.1, `bpy` module in a Python 3.13 venv |
| Python packages | numpy, scipy, numba, pillow, imageio, shapely, embreex, rasterio (see `production/blender/requirements.txt`) |
| Render device | **CPU only**: 4 cores, Cycles on CPU, OpenImageDenoise on CPU. No GPU was available. |
| Compositor | CPU (GPU compositing needs EGL, which is absent here) |

Every time quoted in this repository was measured on that CPU. None of them is a GPU timing.

## Stages

```
simulate_dune_fields.py   ->  cache/sim_{transverse,linear,barchan}.npy   (Werner slab model)
simulate_ripples.py       ->  textures/terrain/ripples_height.png   (4.3 m of wind ripples, tiling)
simulate_flows.py         ->  textures/terrain/flows_height.png     (8 x 14 m of sand that ran down a slope, tiling)
fetch_real_dunes.py       ->  cache/real_{sand_dunes,liwa}.npz      (two real dune fields, measured)
generate_dunes.py         ->  cache/erg_hero_height.npy (8.192 km, 2 m/px)
                              cache/erg_far_height.npy  (32.8 km)
                              textures/terrain/* (16-bit heights, masks, relief)
build_environment.py      ->  scenes/arrakis_environment.blend
create_materials.py       ->  assets/materials/sand_library.blend, scenes/lookdev_studio.blend
render_previews.py        ->  review and hero renders
export_glb.py             ->  public/assets/environments/erg_*.glb   (terrain chunks, LODs; the site keeps the horizon)
export_light.py           ->  public/assets/light/* (sky, sun, haze, tone curve, relief), textures/erg/*.webp
simulate_rock.py          ->  cache/rock/letter_*.npz    (the title's seven stones, weathered)
simulate_boulders.py      ->  cache/rock/boulder_*.npz   (six shapes of fallen blocks)
simulate_rock_face.py     ->  textures/rock/sandstone_height.png   (6 m of bare sandstone, tiling)
build_letters.py          ->  scenes/arrakis_letters.blend, letters_raw.glb, reviews
simulate_spice.py         ->  (used by the next one) grains, their fall, the ripples they lie on, their flight
build_spice.py            ->  scenes/spice.blend, reviews
build_ornithopter.py      ->  scenes/ornithopter.blend   (the craft, its skeleton, eight movements, a small studio)
draw_ornithopter.py       ->  documentation/ornithopter_plan.jpg   (technical sheet traced from the model)
render_ornithopter.py     ->  the craft in the desert: at rest, in the wind, in flight; reviews and films
export_ornithopter.py     ->  craft.json, craft.bin: what shows of the craft from outside, for the branch `main`
```

### 1. Dune families (`simulate_dune_fields.py`, `lib/werner.py`)

Sand slabs hop downwind and settle in the lee of the crests, and slopes above the angle of repose avalanche. Run on periodic tiles, these rules alone grow transverse ridges, linear seif dunes and barchans. They made the whole first erg, where the repeated tiles showed: ranks of dunes all alike. They now only carry the sand around the arrival (`KEPT` in `lib/arrakis_layout.py`), where the title's stones, the craft and the camera of the visit stand: there the ground is the same as before, to a few millimetres.

### 2. The erg (`fetch_real_dunes.py`, `lib/real_dunes.py`, `generate_dunes.py`)

**The dunes are real.** Dunes invented one by one and scattered at random looked invented: their crests crossed for no reason. In a real sand sea the crests follow one another and bend together. So the relief is measured, then laid on Arrakis:

| | Where it was measured | How | On Arrakis |
|---|---|---|---|
| Up close | Great Sand Dunes, Colorado | laser, from a plane, one height a metre | the 8.2 km around the visitor, half as large again as in life |
| Out to the horizon | Liwa, at the edge of the Empty Quarter | radar, from space, one height every 30 m | life size: giant chains with flat ground between them |

- **What is changed:** slopes stay true, because the scale is the same in every direction. The slow rise of the ground is reduced to a third. The small dunes that crowd the hollows are lowered, so that the great crests read at a glance (`_calm`); so are the lumps on the backs of the giants of Liwa, whose brinks get their edge back. The wind blows towards +X in both.
- **The two deserts meet** about 5 km from the centre, over 1.1 km, along a line that winds.
- **The worm's arena** (`ARENA`, `RING`, `lib/dune_ridges.py`): a flat plain 2.1 km across, 3.4 km north of the craft, closed in by eleven long dunes of 90 to 235 m that overlap like the plates of a shell, steep side inwards. Two low gaps let a walker in. These are sculpted, not measured. The spice lies there (`spice_bed`, blue channel of the masks): beds the wind pulls into tongues and streaks, clean sand between them, richest in the middle. Spice is darker and duller than sand (`MAT_ErgSand`): without the pale velvet of dry grains, or its colour drowns when seen from low down.
- **Older scenes:** the ornithopter's (579, 709) and the spice's (1589, -1600) were shot on the first relief, on flat ground, with a great star dune behind. That dune is gone and both places are now slopes of 10°: give them a new flat place (`PLACE`) before rendering them again.
- **Avalanche:** first on a grid of 8 m, where a high face can settle, then on the final one. Steepest slope of the finished relief: 38.5°.

The download takes about half a minute and stays in `cache/`, out of the repository. **Credits, to be shown wherever the desert is distributed:**

- Near dunes: U.S. Geological Survey, 3D Elevation Program, project `CO_SanLuisJuanMiguel_2020_D20`. Public domain.
- Far dunes: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.

### 3. The scene (`build_environment.py`, `lib/erg_geonodes.py`)

- **`Erg_Hero`**: 64 chunks of 1024 m. Each one is built by the Geometry Nodes group `GN_ErgSurface`: a grid displaced by the heightmap, plus planet curvature (d²/2R, R = 6000 km).
- **`Erg_Far`** and **`Erg_Horizon`**: the 32.8 km field and the 120 km silhouette ring.
- **Dust layer**: the sky and the terrain's aerial perspective share one haze radiance, computed from the light that falls on the ground (`apply_light`). The far dunes melt into the horizon and the sky is a single gradient.
- **Light**: physical sky (multiple scattering) and a sun lamp, driven by the presets `neutral`, `hard`, `warm`, `backlight` and `arrakis`.
- **Cameras**: `CAM_Arrival`, `CAM_Aerial`, `CAM_Crest`, `CAM_GreatDune`, `CAM_Ground`, `CAM_Spindrift`, `CAM_BrinkAlong`, `CAM_Smoke`, `CAM_Arena`, `CAM_ArenaFloor`, `CAM_Map`.
- **Compositor** `COMP_Arrakis`: see below.

### 4. Sand (`lib/sand_shader.py`)

See `docs/MATERIALS.md`. In short:
- **Shading:** Principled BSDF with EON diffuse roughness (Oren-Nayar, matte grains), an opposition hot spot towards the sun, and rare mineral glints. At grazing angles the grains mask one another, so gloss and glints fade: without it a low sun drew a wet-looking streak on the sand.
- **Relief:** a stack of physical relief layers (megaripples up to 20 cm, streaks 2.5 cm, wind ripples 9 mm, grain 0.3 mm).
- **Ripples:** simulated, not drawn (`simulate_ripples.py`). Grains hop downwind and land on the face turned to the wind, then creep, and slopes that get too steep collapse. The forks and dead ends of real ripples come out of it. The tile is laid in shifted patches so that it never shows a repeat; the same tile, 38 times larger, gives the megaripples.
- **Slip faces** (`simulate_flows.py`): sand gives way on a slope as steep as it can stand, a tongue runs down between two small banks and stops in a rounded toe; the next one covers part of it, the wind wears the old ones away. A few dozen of them make a tile, 8 m along the dune and 14 m down it. Written for the site, where one walks on those slopes; the Blender scenes, seen from further away, keep their streaks.
- **Close-ups** (`render_previews.py --closeup`): the chunks near the camera are diced by adaptive subdivision down to 1.5 px. The relief then becomes true geometry, and the bump is switched off on those chunks so the relief is not counted twice.

### 5. Wind (`lib/wind_fx.py`)

See `docs/MATERIALS.md`, section *Wind-blown sand*:
- **Emitters:** found on the real heightfield (convex brinks with a lee drop).
- **Veils:** one `GN_SandVeil` per emitter. Geometry Nodes evaluates the density on a voxel grid once per frame, and Cycles renders the grid. The full grid is meant for 4K: it follows the size of the render (half as fine at 25 %, 8 times fewer voxels, same picture), and the viewport uses half of that.
- **Sand snakes:** three sheets draped on the terrain (`build_drift`), shaded with the sun direction as normal, because an airborne grain has no slope. Gusts come and go: between them the ripples show.
- Both follow the timeline.

### 6. Compositing (`build_environment.build_compositor`)

The film is transparent; the compositor rebuilds the picture.

1. **Ground layer** (`ViewLayer`): Combined, Mist, Env.
   - Aerial perspective uses the ground's own mist, recovered on silhouette pixels as `(Mist − (1 − α)) / α`. This removes the dark outline the raw mist leaves on edges.
   - The sky (Env pass, already weighted by 1 − α) is **added**, not alpha-overed.
2. **FX layer** (`FX`): the wind-blown sand alone, with the terrain as a holdout.
   - Why a separate layer: a volume makes the ground's Mist and Alpha noisy, and neither goes through the denoiser. Mixed in, they left salt-and-pepper grain wherever a veil crossed the sky.
   - The FX alpha is denoised, and the veil is laid over the ground: `ground · (1 − a) + fx`.
   - The veils can come from a plate rendered at half resolution (`--fx-scale 0.5`). **Known defect: this path also blurs the ground**, because the compositor resamples it to the plate's size. Do not use it for finals until it is fixed.
3. **Heat** (`_heat_layer`): shimmer, i.e. vertical displacement by 4D noise that grows with ground distance, plus an inferior mirage, i.e. sky mirrored under a trembling line just below the horizon. Both are driven per shot by `render_previews.set_heat`.
4. **Sun bloom** (Glare).

### 7. Output (`lib/image_out.py`)

Renders are written as 16-bit PNG, then converted to 8 bits with triangular (TPDF) dither. Skies and haze are very gentle gradients: written straight to 8 bits, they break into one-level steps that read as painted streaks.

### 8. The title's stones (`simulate_rock.py`, `lib/rock.py`, `build_letters.py`)

ARRAKIS as seven sandstone monoliths, 110 m high. Outlines: Ibarra Real Nova Bold (SIL Open Font License, copy in `assets/fonts/`).

**The wind sculpts them.** Each stone is a volume (cells of 21 to 40 cm) whose surface retreats at a speed that depends on two things, as on a real cliff:
- **how hard the rock is there:** beds laid one on the other, thin soft partings, slanted laminae, upright joints, honeycombed zones;
- **how exposed it is:** an edge is attacked from several sides and wears round, a hollow is sheltered.

Blocks first fall from between two joints, then the wind works for a long time, then thin plates break off and stay fresh. Ledges, notches and rounded blocks come out of this by themselves. The seven stones take about four minutes on 4 cores.

- **Roots:** the rock goes on 13.5 m under the foot of the letters, because the dunes fall away under some of them.
- **Fallen blocks:** six shapes, broken along the bedding and dulled by the same wind, scattered around the feet: many small ones, few big ones, splinters gathered around the block they come from.
- **Skin:** a 6 m tile of bare sandstone, weathered in the same way (`simulate_rock_face.py`), laid on each bed with its own shift and depth. It carries the laminae that the volume is too coarse for.
- **Colour:** every bed has its own, from pale dune sandstone to iron-rich brown; dark desert varnish runs down some of them; dust and sand gather at the foot and on the ledges.
- **Checks on the wear itself:** on a plane tilted at random, steps of less than 1 mm; the depth reached follows the expected one to 0.002 of a cell.

`build_letters.py` builds the scene, renders the reviews (`renders/reviews/stone_*.png`: five lights, close-up, blocks, the whole word), exports everything the site needs (`--export DIR`), then saves a lighter scene. The site's own step, `production/web/optimize_letters.mjs`, lives on `main`.

The simulation's cache is not in the repository. To rebuild it:

```bash
python production/blender/scripts/simulate_rock.py
```

```bash
python production/blender/scripts/simulate_boulders.py
```

### 9. The spice (`simulate_spice.py`, `lib/spice_shader.py`, `build_spice.py`)

Spice is sand: pale quartz, and among it grains of amber and copper that catch the light. The first idea, a rosette of amber blades, was dropped: it looked like a flower.

- **Grains:** 19 shapes, each modelled in its own small volume. Seven of quartz (worn round, dented), eight of spice (broken resin: flat faces, shell-shaped chips, crisp edges), four thin scales that act as mirrors.
- **Ground:** the grains fall one by one on the simulated ripples and roll until they rest in a hollow. Only those in sight of the camera are kept. Further away the ground is a mesh whose colour was measured on the grains themselves.
- **Where the spice goes:** the wind drops it over the brink of the ripples and down their sheltered side, in winding veins.
- **Wind:** each grain hops with drag, in a wind that weakens near the ground, seen twenty times slower. Its position is a formula of time, not a baked simulation: Geometry Nodes evaluates it at any frame, and the web page can use the same one. Checked at four frames: the grains in Blender sit where the formula puts them, within a thousandth of a millimetre. Tiny scales drift above, and a thin veil of powder runs along the ground.
- **Light:** the sky and the sun of the desert (`apply_light`).

```bash
python production/blender/scripts/build_spice.py --shoot veins --out veins.png
python production/blender/scripts/build_spice.py --shoot veins --film 1-96 --out wind.mp4
```

`--shoot` takes `veins`, `grains`, `sample` (a handful of spice, under one `--light` of six) or `lights` (the same handful under five of them, side by side). `--film` works in three layers: the sand at rest once, the powder every four images, the flying grains for each image. Compared with a direct render of the same image: average colour within one level out of 255.

### 10. The ornithopter (`build_ornithopter.py`, `render_ornithopter.py`, `make_ornithopter_sound.py`)

A war machine of our own, half insect, 23 m long and 29 m across. Every sheet, rib, rivet and rod is computed from one plan (`lib/thopter_plan.py`); nothing is imported.

| File in `lib/` | What it holds |
|---|---|
| `thopter_plan.py`, `wing_plan.py` | dimensions, sections of the hull, veins and cells of the wings |
| `skin.py`, `parts.py` | sheet metal: cut, bent, folded, riveted; frames, tubes, turned pieces |
| `hull_parts.py`, `armour_parts.py`, `detail_parts.py`, `cabin_parts.py` | hull and tail; brow, cheekbones, shields, spines, guns; fittings; cockpit with its seats, sticks and instruments, and the lights behind its panes |
| `wing_parts.py`, `gear_parts.py` | wings with their metal leaves; motors, cranks, rods, fins, jets and their burners |
| `leg_parts.py` | six legs: turret, trussed thigh, telescopic shin with spines, three toe joints, claws |
| `thopter_marks.py`, `thopter_shader.py` | numbers and stencils; brushed metals, glass, leaves of the wings, lamps, fire |
| `rig.py`, `flight.py` | the skeleton; what each bone does along a wing beat, a take-off, a landing |
| `startup.py`, `thopter_sound.py`, `thopter_voice.py` | the score of the start-up, second by second; the sound placed on it; the sounds themselves, one by one |

- **The wing beat is mechanical.** The crank turns at a steady pace, the rod pushes the arm, the arm swings the wing from 16 degrees below to 28 above. On the way down the leaves are shut and bite the air; on the way up the wing turns on edge and they open.
- **The hull does not shake.** Three pairs of wings beat a third of a stroke apart, so that their efforts cancel out at every moment. Nothing in the way of the hull follows the beat: its speeds start and stop gently (`startup._course`). Measured on the pictures of the film, the hull standing on the sand moves by less than 0.04 pixel from one image to the next. In flight, the two landing lights, which are fixed to it, keep to a smooth curve within a tenth of a pixel.
- **The wings are fast:** 15 beats per second in the hover, 18 at full thrust. A frame therefore holds more than half a beat: the movement is recorded 14 times per beat, and Cycles looks at eight parts of the time the shutter is open (sixteen take longer and show nothing more: same distance from a clean render). The wings are a blur, as they would be to the eye.
- **Eight actions:** `Hover` (5 beats in 8 images), `Cruise` (9 in 16), `Climb` (3 in 4), `Glide`, `Unfold`, `Legs_Up`, `Legs_Down`, `Parked`. Wings and legs are apart, so that both can play at once.
- **Low on its legs:** belly 1.2 m above the sand, knees high, feet ten metres apart, like a hunter before it leaps. The stance is two numbers and three lines of the plan (`GROUND`, `LEG_SCALE`, `LEGS`); the sand at rest, the cameras and the film follow it.
- **Folding legs:** pair after pair, the shin slides in, the hip turns while the thigh lies against the hull, the toes shut over the shin. The path was checked for collisions, and so were the wings: no pair touches another, in any of the three beats. Checked against the ground too: the craft leaps two metres before the first legs turn, so that claws stay 0.75 m clear of the sand, wing tips 0.65 m.

```bash
python production/blender/scripts/build_ornithopter.py
python production/blender/scripts/render_ornithopter.py rest_dune rest_back wind_back
python production/blender/scripts/make_ornithopter_sound.py --mix
```

**At rest** (`lib/sand_rest.py`, `lib/thopter_desert.py`): the craft stands on the real dune. The ground under it is measured from straight above, its feet sink into it, small drifts lean on them. Sand settles on whatever faces the sky, thicker behind what breaks the wind, and slides off slopes steeper than sand can hold.

**In the wind** (`lib/thopter_wind.py`): the craft is measured from above too. Walking down the wind, the stream follows what it meets, picks up the sand that lies there, leaves the edges nearly level, then sinks, thickens and thins out. Three maps (height, load, thickness) come out of it; Geometry Nodes turns them into a volume of filaments at any moment.

**In flight**: the beating wings throw the sand outwards. A skin of streaks races along the ground, then rises in billows from 8 to 15 m away, higher at each beat. Such a bank shades itself, and Cycles only follows the light through two or three grains; the light on its way in is therefore weakened less than the view (`veil_material(bank=True)`), as diffusion in a thick cloud requires.

**Start-up and take-off** (`lib/startup.py`, `depart()`): seventeen seconds in four shots, recorded frame by frame. Eyes: the batteries come on line, the light bars strike behind the panes, then the beacons and the two landing lights. Wings: the pumps, the locks, the three pairs that swing out one after the other, their leaves tried from the root to the tip. Jets: igniters, then one jet and the other. Away: the wings beat, faster and faster, the sand flies, the craft leaps, folds its legs, drops its nose and passes a metre above the camera.

**Sound** (`lib/thopter_voice.py`, `lib/thopter_sound.py`): thirteen layers placed on the same list of moments as the pictures, so that a lock is heard when it opens. The model is a video chosen for the project, « Dune Ornithopter start // sound redesign » by ricoo_prod. Nothing of it is in here: it was measured, and every sound is computed again from the numbers.

| Measured in the model | What it became |
|---|---|
| the colour of each layer of background, in thirds of octave | `STANDBY`, `AWAKE`, `MOTOR`, `MOTORS`, `FIRE`, `CLOSE`, `SPEED`, `BEAT`: tables of 29 levels, laid on white noise by `bed()` |
| each blow: height and time to die, band by band | `clunk`, `tick`, `cog`, `ratchet`, `clank`, `igniter` |
| each whistle: its path, how much it wanders and flickers | `spin_up`, `motors`, `servo`, `chopper`, `choir`, `murmur`, `swarm` |
| the full beat: a flap at 127 Hz, then a single wave at 35 Hz 78 thousandths of a second later, 8.2 times a second, never quite on time | `flap`, `thud` |
| behind the beat: two engines out of tune (70 and 76.5 turns per second) and a flutter that is the same from 170 to 6500 Hz, 32 times a second | `engine`, `purr` |

The wings are counted one by one at first (`sweep`: a bite, a push, leaves that shiver). From nine strokes a second on they pair up: one stroke flaps, the next one thuds. At fifteen strokes a second that makes 7.5 double blows, close to the 8.2 of the model. Once the wings are at full speed, the whistles of the turbine step back: the beat reigns alone.

Checked by measurement, not by ear. In the full beat, each third of octave is within 3 dB of the model (1.7 dB rms). A sound recogniser (YAMNet) gives the same portrait of both: vehicle 0.28 against 0.26, helicopter 0.22 and 0.22, aircraft 0.22 and 0.17. Loudness -12.5 LUFS, true peak -0.7 dB. Files in `cache/sound/`, one per part and the mix; all of it is made in ten seconds.

**The same voice, for the site** (`make_flight_sound.py OUT_DIR`, needs ffmpeg). The site flies in two ways: on its wings with the jets cold, then gliding on its jets with the wings locked. So the start-up is made again without the jets (`wake.mp3`), and every other sound stands alone: the wings (`beat`), what drives them (`turbine`), the jets (`roar`), the speed (`air`), all four without an end; the wings that lock (`lock`) and are let go (`free`), the jets that light (`ignite`), the legs, the wings that fold, the feet on the sand, footsteps. The files go to `public/assets/sound/` on `main`; after a change of name, run `npm run assets:packs` there.

**Films** (`lib/plates.py`) are made in passes, `--film still` then `--film air`, and put together by `--film develop`: what does not move is rendered once, only the sand in the air is rendered for each image. In flight the beat is a loop of eight images, so there are eight still pictures. They are rendered larger than the film, so that the slow push of the camera never softens the metal. The sand in the air is a loop of 56 images: the last 16 of the 72 rendered melt into the first ones. `--film poster` makes a large picture from the same plates. The quick settings of the sand in the air miss the light that has met two grains. Measured against complete renders, the same share is missing at every moment, so `develop` gives it back (`light` in `FILMS`).

The film of the take-off adds two more ways. While the lamps wake, nothing moves: one picture is rendered without them, one with each of them alone, and light adds up (`eyes`). While the wings open and the jets light, the desert is one picture, and the craft is rendered alone with its shadow (`--film craft`).

The camera of the wings looks almost into the sun. Cycles cuts down the brightest samples to keep the metal clean, and the sun with them: `sun_behind()` paints it back when the picture is put together, at its place in the sky, behind the craft, with its glare over everything. A wing that goes past it dims the glare.

In the last shot everything moves, but the camera only turns and opens its view: it never leaves its place. The desert is therefore still rendered once, in one picture wide enough for the whole way (`--film still`), and each image of the film is cut out of it, exactly as the turning camera would see it (difference with a direct render: 0.0002 for a mean of 0.49). When the craft is nearly overhead the camera looks up and lets it go: turning after it would need a picture of half the horizon. `--film craft` renders the craft alone and the shadow it casts, `--film air` the sand in the air. The dust darkens the ground too: five moments of its shadow are rendered and averaged, and the result spreads with the bank, on the side away from the sun.

**On the site** (`export_ornithopter.py`): the model has 4.2 million triangles, and many of them never show. Rays are sent out from both faces of every triangle in three poses (parked, on its feet with the wings spread, in flight with the legs folded): what never reaches the open air is left out, but for the neighbours of what does. The same rays tell which face of a sheet is the outer one and how much of the sky each point sees. A piece that exists on both sides is written once. `production/web/optimize_ornithopter.mjs`, on the branch `main`, turns the result into files of 8.8 MB for a computer and 3.5 MB for a phone, with lighter and lighter versions of each piece for when it is further away. The skeleton is not baked: the site moves the same bones by the same laws as `rig.py`, `flight.py` and `startup.py`.

```bash
python production/blender/scripts/export_ornithopter.py --out DIR --rays 40 --sky 128
```

### 11. Light for the browser (`export_light.py`)

The site does not imitate the renders: it reads what Blender measures.

- **Sky:** a panorama of the clear sky for each key moment (sun at 1.2, 3.5, 7 and 14 degrees), stored around the sun so that two moments can be blended.
- **Sun, sky and haze:** irradiances in Blender's units, by the same laws as `apply_light`.
- **Tone curve:** AgX Medium High Contrast baked as a 40³ table, so a given radiance has the same colour in Blender and in the browser.
- **Relief:** 1024², for the dunes' shadows, the camera and the flying sand.
- **Ground** (`--only ground`): the relief one can walk on and fly over. The erg with a point every 2 m for a computer, every 4 m for a phone, and the country around it over 32.8 km. Each point is written as its distance to the plane through its neighbours: dunes are smooth, so 32 MB of heights fit in 4.5.

The site lives on the `main` branch. After an export, copy the `public/` folder there.

## Rendering

```bash
python production/blender/scripts/render_previews.py --shot CAM_BrinkAlong --light arrakis \
    --material sand --res 3840x2160 --samples 48 --closeup \
    --wind 12 --plumes 10 \
    --out production/blender/renders/final/hero_brink_wind.png
```

| Flag | Effect |
|---|---|
| `--closeup` | True displacement on the chunks within 260 m of the camera |
| `--wind M/S` | Smoking crests (`--plumes N` emitters) and sand snakes; `--no-drift` leaves out the snakes |
| `--heat 0..1` | Hot air (default per light preset) |
| `--border x0,y0,x1,y1` | Render and crop a region, to inspect detail |

### Measured costs (CPU, 4 cores)

| Render | Time |
|---|---|
| `CAM_Ground` close-up with true displacement, 960×540 | ~60 s |
| `CAM_BrinkAlong`, ground only, 640×360, 24 spp | ~50 s |
| `CAM_BrinkAlong` with 10 veils and sand snakes, 800×450, 24 spp | 79 s |
| Spice, `CAM_Veins`, 2560×1440, 24 spp | 11 min 23 s |
| Spice, `CAM_Veins`, 640×360, 24 spp | 49 s |
| Spice, film of 96 images, 960×540, `--samples 5` | 20 min |
| Ornithopter at rest, 1920×1080, 28 spp | 3 to 6 min, 10.5 GB of memory |
| the same in the wind, 1920×1080 | 16 min |
| the same under five lights, 960×540 each, 32 spp | 6 min |
| Take-off film, 413 images, 1920×1080: the desert, once per shot | 43 min |
| the craft alone, 324 images, 10 spp, two at a time | 1 to 2.5 min per image, 3 h 35 in all |
| the sand in the air, 204 images, 960×540, 4 spp, two at a time | 37 s per image, 1 h 05 in all |
| the images put together | 36 min |
| Blender scene of the craft at rest, then of the take-off | 1.5 min, 1 min |

Evaluating the veils in the shader instead of on a grid cost about 11 s per veil before the first ray; the grids replaced it.

## Folder for Blender users

```bash
python production/blender/scripts/build_blender_package.py
```

Writes `production/blender/package/DUNE_ARRAKIS_Blender/`: seven animated scenes, the shared textures and a French guide. `--only 05_epice` writes a single scene. The two scenes of the ornithopter (`lib/thopter_package.py`) record its take-off frame by frame and read the worked sand around its feet from a 16-bit picture, which keeps the files under 100 MB. The motion blur makes Blender work the sand in the air out nine times per image: the packaged scene has a coarser grid than our film, and nothing to work out as long as no sand flies. An image is prepared in 34 seconds (9 to 17 before the sand rises), instead of 117 at first. Paths are relative, there is no cache and no add-on. Checked by unpacking it elsewhere, opening each scene, rendering two frames of each and a short MP4, with the `bpy` module on a CPU. Not checked: the Blender window itself and GPU rendering.
