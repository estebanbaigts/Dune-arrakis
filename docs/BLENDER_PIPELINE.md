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
build_letters.py          ->  scenes/ocrane_letters.blend, letters_raw.glb, reviews
simulate_spice.py         ->  (used by the next one) grains, their fall, the ripples they lie on, their flight
build_spice.py            ->  scenes/spice.blend, reviews
build_ornithopter.py      ->  scenes/ornithopter.blend   (the craft, its skeleton, eight movements, a small studio)
draw_ornithopter.py       ->  documentation/ornithopter_plan.jpg   (technical sheet traced from the model)
render_ornithopter.py     ->  the craft in the desert: at rest, in the wind, in flight; reviews and films
export_ornithopter.py     ->  craft.json, craft.bin: what shows of the craft from outside, for the branch `main`
build_sandworm.py         ->  pictures of the worm in its arena, at full detail
film_sandworm.py          ->  the film of the worm: Blender's pictures, the sand in the air, the sound, one file
rig_sandworm.py           ->  scenes/sandworm.blend   (the worm in its arena, its skeleton, three movements)
export_sandworm.py        ->  the light worm: meshes, pictures, skeleton, movements
pack_sandworm.mjs         ->  exports/sandworm/sandworm.glb, sandworm_light.glb   (for the site)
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

OCRANE as six sandstone monoliths, 110 m high; the R and the A are those of the former title, ARRAKIS. Outlines: Ibarra Real Nova Bold (SIL Open Font License, copy in `assets/fonts/`).

**The wind sculpts them.** Each stone is a volume (cells of 21 to 40 cm) whose surface retreats at a speed that depends on two things, as on a real cliff:
- **how hard the rock is there:** beds laid one on the other, thin soft partings, slanted laminae, upright joints, honeycombed zones;
- **how exposed it is:** an edge is attacked from several sides and wears round, a hollow is sheltered.

Blocks first fall from between two joints, then the wind works for a long time, then thin plates break off and stay fresh. Ledges, notches and rounded blocks come out of this by themselves. The six stones take about four minutes on 4 cores.

- **Roots:** the rock goes on 13.5 m under the foot of the letters, because the dunes fall away under some of them; 32 m under O, C and E, which stand higher on the slope.
- **Raised letters** (`RAISED`): O, C and E end in a thin stroke that lies on the ground. Under the sand, the E would read F. They stand on a base of rock and are drawn that much shorter: all the tops stay in line.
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

**Light version for the site.** `export_spice.py` writes the shapes of the grains (`spice.glb`) and the place of each one (`grains.bin`) from the Blender scene;
`export_spice.py horizon <out.exr>` renders the band of far desert behind them. `spice.js` lays the grains by blocks of 128, in three levels (full shape, light shape, one
point), so that their number on screen stays bounded; the flying grains follow the same formula of time as `GN_SpiceWind`, computed on the graphics card; the powder is the recipe of
`lib/spice_shader.py`. A hand that passes raises grains and powder (`touch`). `lens.js` gives the picture the depth of field of a macro lens. Compared with `spice_veins.png` and
`spice_grains.png`: same shadows, same vein, same ripples; grains 4 to 18 levels out of 255 lighter in places.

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

### 12. The sandworm (`build_sandworm.py`, `film_sandworm.py`, `rig_sandworm.py`, `export_sandworm.py`)

The greatest of all: 4.4 km long, 420 m through, a mouth of half a kilometre, 2.1 km of it standing over the plain. It comes out in the middle of its arena. Everything is computed from one plan (`lib/worm_plan.py`); nothing is imported.

| File in `lib/` | What it holds |
|---|---|
| `worm_plan.py` | measures, the line of its back, the way its mouth opens |
| `worm_body.py` | the volumes: 166 rings, the head and its 32 scutes, 1 699 teeth |
| `worm_shader.py` | hide, flesh, crystal, the sand that lies on it |
| `worm_motion.py`, `worm_ground.py` | where it is at every moment; the plain that swells and cracks, then the bank of sand round the hole |
| `sand_burst.py` | the sand it throws in the air: the wind, the grains, the blocks, the blow |
| `sand_light.py`, `sand_dust.py` | the sun in that sand, and the picture of it |
| `worm_film.py`, `worm_between.py`, `film_tone.py`, `worm_sound.py`, `wanderer.py` | the pictures Blender makes; those in between; tone and grain; the sound; the people |
| `worm_light.py` | the light version for a browser |

- **The rings overlap**, free edge towards the tail, so that sand slides over them and never gets under. Every ring has its own splits, broken pieces and cracks. Every few rings a great one stands higher.
- **The head shuts like a bud of stone.** The flesh between the scutes folds by exactly what the rim loses in length, and lies flat when the mouth gapes. The teeth lie down along the throat when it shuts and stand up when it opens.
- **The hide keeps its marks at rest** (`rest`, `hollow`, `flesh`, `deep`, `tone`), so nothing slides on it when it moves.

```bash
python production/blender/scripts/build_sandworm.py --shot tower --out tower.png --res 1920x1080
```

**Its film** (`film_sandworm.py`): 470 images at 24 per second, in four shots. From the plain, 690 m from the hole; from the ring of dunes, a mile away; from right under it; then in the air, in front of the mouth. Three passes:

1. `worm`: Cycles renders the worm, the desert and the people, without any sand in the air, for one image out of two or three, and for every image of the dive at the end. For each picture it also writes the distance of every point and what the sun alone brings.
2. `sand`: the sand in the air is computed from the first image to the last and laid into the picture. An image that Blender did not make is followed from its two neighbours: each point of the hide, of the lips and of the ground is known at both moments, so it is moved, not blended. Checked against Blender's own pictures: on the worm, 0.1 to 0.2 % of the pixels are off by more than 0.08. A glint on a tooth is a thousand times brighter than what is next to it: it is followed, and enlarged, as it will be seen, or it takes jagged edges and a black rim. In the last shot the camera flies: what goes by it leaves a trail, as on film, and what is behind it keeps its own. The lips then have a soft edge: the sand is laid before them and behind them, each for its share of the pixel.
3. `film`: Blender's tone curve, a halo round what is bright, hot air far away, grain, sound.

**The sand in the air is not a picture of smoke.** Nothing this large exists to be filmed, so it is computed:

- **The air is a fluid** on a grid of 16 m, 2.2 km across and 1 750 m high. It flows round the worm and is dragged along by the sand that falls through it, like the wind of a great waterfall.
- **Every grain has a weight.** Millions of them: coarse ones fly like stones, fine ones go where the air goes and hang there. Where the coarse sand lands, dust starts, and its own wind spreads it over the plain.
- **Blocks of the crust** are torn off with it: thousands, up to forty metres. They crumble, leave a trail, and burst where they fall.
- **A blow** runs ahead along the ground. It reaches the first camera 1.6 seconds after the ground has opened.
- **The dust is a body** (`sand_dust.py`), with folds from forty metres down to one. They are laid on the air itself: they roll with it, stretch into threads, and are laid again before they tear. A ray goes through it from each pixel, and others go from there to the sun and to the sky. The sand throws its shadow on the ground, on the worm and on itself.

**Its sound** (`worm_sound.py`) is computed too: noise that takes a colour, blows, a voice made of pulses. No recording, no music. The falls of sand and the blocks are heard when the simulation says they fall. A great noise is felt in the ground at once and comes through the air later: here the plain groans first, and the roar grows until the wave of sand is on us. Checked by measurement, not by ear.

```bash
python production/blender/scripts/film_sandworm.py worm --shot near --frames ::2 --res 1600x900 --folder DIR
python production/blender/scripts/film_sandworm.py sand --folder DIR
python production/blender/scripts/film_sandworm.py film --folder DIR --out film.mp4
```

**In Blender** (`rig_sandworm.py` writes `scenes/sandworm.blend`): the worm stands in its arena on a skeleton of 59 bones. Press play: it comes out (`Breach`), looks for what called it (`Sway`), goes back (`Withdraw`). To move it another way, select `RIG_Sandworm`, set its property `on_path` to 1 and bend the curve `WORM_Path`: the worm lies along it. `advance` slides it, `mouth_on_path` opens it. The sand in the air is not in this scene: it belongs to the film.

**On the site** (`lib/worm_light.py`, `export_sandworm.py`, `pack_sandworm.mjs`): the same rings, measured by the same functions.

- **Few triangles, all the shape.** The mesh holds the rings, the scutes and the teeth. A picture holds the rest of the relief: it is worked out against the triangles themselves, so what they leave out comes back in the light.
- **Twelve rings are drawn**, three times round each: three great ones, two that stand in the shade of a great one, seven ordinary ones, from the lowest to the highest. Every ring of the worm takes one of its own kind and height, turned by an angle of its own and mirrored or not. The head has its 32 shapes, and pictures for eight.
- **How much open air each point sees** is baked by rays, for the folds, the space between the scutes and the throat.
- **The shade that one ring throws on the next** is far too fine for the shadow map of a browser. How high the ring in front stands is written in a picture (blue channel of `rings_rough`), and a few lines of shader work out from it how much sun is left.
- **Movements:** `Breach`, `Sway` (a loop, which starts where `Breach` ends), `Withdraw`. Two shapes, `half_open` and `shut`, move the mouth.
- **Sand on what looks up** needs a few lines of shader (`docs/MATERIALS.md`, "Sandworm"): the alpha channel of the colours tells how much sand each place keeps, once the worm has moved.
- **Compared with Blender** on two pictures of the film, same place, same light: the mean colour is within 3.5 % in red, green and blue.

### 13. The spice harvester (`build_harvester.py`, `film_harvester.py`, `rig_harvester.py`, `export_harvester.py`, `export_plume.py`)

A factory on tracks, 137 m long, that rakes, swallows and sorts the spice of the arena at a walking pace. Everything is modelled from one plan (`lib/harvester_plan.py`), in units of five metres; nothing is imported.

| File in `lib/` | What it holds |
|---|---|
| `harvester_plan.py` | measures, sections, joints |
| `yard.py` | the tools of the yard: sheets with their borders, ribs, rivets, tubes, rams |
| `harvester_shell.py`, `harvester_hull.py`, `harvester_head.py`, `harvester_tracks.py`, `harvester_fit.py` | plates and horn; flanks and tail; snout, bell and mandibles; legs and belts; ladders, lamps, guns, marks |
| `harvester_shader.py` | its materials (see `docs/MATERIALS.md`) |
| `harvester_rig.py`, `harvester_motion.py` | 75 bones; how it moves at every moment |
| `harvester_ground.py` | what it leaves in the sand: prints of the shoes, the pale scar where the spice was taken |
| `harvester_dust.py` | its dust: the breath of six pipes, the spray of the chains and of the crown, the threads of sand on the plain |
| `film_between.py`, `harvester_sound.py` | the pictures between two of Blender's; the sound |

```bash
python production/blender/scripts/draw_harvester.py                                   # the plan, as drawings
python production/blender/scripts/build_harvester.py --shot three --out three.png
python production/blender/scripts/rig_harvester.py                                    # scenes/harvester.blend, to be played or posed
```

**Its film:** 538 images at 24 per second, in five shots, then the sound. One shot at a time, each stage picks up where it was stopped:

```bash
python production/blender/scripts/film_harvester.py machine --shot sun --folder DIR   # Blender: one image out of three or four
python production/blender/scripts/film_harvester.py ways --shot sun --folder DIR      # how far each point is, where it goes
python production/blender/scripts/film_harvester.py people --shot sun --folder DIR    # the walkers of the first shot
python production/blender/scripts/film_harvester.py dust --shot sun --folder DIR      # the sand in the air, every image
python production/blender/scripts/film_harvester.py film --folder DIR --res 1920x1080 --out film.mp4
```

**For the site:**

```bash
python production/blender/scripts/export_harvester.py --out DIR --rays 48 --sky 64    # what can be seen, and the light on it
node production/blender/scripts/pack_harvester.mjs DIR                                # harvester.glb, harvester_light.glb
python production/blender/scripts/export_plume.py --from plume_0427.pickle --out DIR  # plume.bin: six seconds of its dust, without an end
```

- **Triangles that nobody can see are left out:** rays leave from everywhere around the machine, and from under it. A dark heart stands behind the plates, so that no light goes through.
- **Belts and chains** are one shoe and one cutter, repeated by the graphics card along their path.
- **Compared with Blender**, same camera, same moment: the machine and its sand stand at the same place to the pixel, the plume is made of the same puffs. What still differs, in the light of the film: steel rods and the deepest shade are darker, thin cables are drawn harder, and there is no motion blur.

### The Gouffre

```bash
python production/blender/scripts/build_maw.py --shot face --out picture.png --res 1280x720 --samples 48     # a picture
python production/blender/scripts/film_maw.py maw --shot brink --frames ::3 --folder DIR                     # the film: the creature and the desert, one frame out of three (Cycles, about 50 s a frame)
python production/blender/scripts/film_maw.py sand --shot brink --folder DIR                                 # the sand in the air, grain by grain (about 17 s a frame)
python production/blender/scripts/film_maw.py film --folder DIR --out film.mp4                               # tone, hot air, sound, one file
python production/blender/scripts/export_maw.py --out DIR                                                    # the light version: shapes, bones, movements, pictures (three minutes)
node production/blender/scripts/pack_maw.mjs DIR production/blender/exports/gouffre                          # the .glb of the site
```

- **One description for all**: `lib/maw_body.py` (its volumes), `lib/maw_motion.py` (its movements) and `lib/maw_ground.py` (the plain) are plain numbers; Blender, the sand of the film, the frames in between and the light version read the same ones.
- **Its shell** grows by the same share at every turn (1.46): the light version draws one strip and the whole shell wears it.
- **Frames in between** (`lib/maw_between.py`): Blender makes one frame out of two to five; the others are carried from their neighbours, because the place of every point is known at any moment.
- `design_gouffre.py`, `lib/gouffre_shapes.py`, `lib/gouffre_sand.py`: the three shapes among which the owner chose.

### The Fremen

```bash
python production/blender/scripts/prepare_human.py human_full_size.json targets.npz        # once: the CC0 body of MakeHuman, into assets/human/human.npz
python production/blender/scripts/build_fremen.py portrait --who elder --view face         # one of them in a studio of sand: face, bust, belt, feet, body, back
python production/blender/scripts/build_fremen.py desert --shot trio --res 1920x1080       # the three of them in the desert
python production/blender/scripts/film_fremen.py cloth --shot walk                         # their cloaks for an act of the film (minutes, kept in cache/fremen)
python production/blender/scripts/film_fremen.py frames --shot walk --frames all           # its images; stopped, it goes on where it was
python production/blender/scripts/film_fremen.py film --shot all --res 1920x1080 --out film.mp4
```

- **The suit is cut on the body.** The lines of the quilting are the isolines of a field solved on the skin: they keep the same distance, and fork where the body widens, as ripples do on a dune. The sheets, their edges and every stitch of thread are geometry.
- **The cloaks fall and beat by simulation**, on the body as it moves. The walk comes from a list of steps, written so that no interval comes twice: the feet and the staff are planted, the legs and the arm follow.
- **An act of the film is one desert and moving figures.** The desert of a shot is rendered once; then, for each image, only the part of the picture where the figures and their shadows are. The sand that runs over the ground is laid between them afterwards, by depth (`lib/fremen_air.py`).
- **Memory:** the three together ask for about 12 GB at 1600x900. One render at a time.

For the browser, one of them after the other (`--who sentinel`, `bearer`, `elder`):

```bash
python production/blender/scripts/export_fremen.py rest --who sentinel                    # the whole figure, arms open, ready to be painted from
python production/blender/scripts/export_fremen.py skin --who sentinel                    # one skin around body and suit, in three sizes
python production/blender/scripts/export_fremen.py gear --who sentinel                    # what is carried, in three sizes
python production/blender/scripts/export_fremen.py cloth --who sentinel --act idle        # first idle, then: walk run sandwalk hang ride fall
python production/blender/scripts/export_fremen.py bake --who sentinel                    # colour, shine, relief and shade, painted from the full model
python production/blender/scripts/export_fremen.py pack --who sentinel --out <folder>
node production/blender/scripts/pack_fremen.mjs <folder> production/blender/exports/fremen
```

- **One skin.** The suit of 1.5 million triangles is wrapped in a single surface, made lighter, and the stitches, the quilting and the hands are painted on it by Cycles.
- **The moves** (`lib/fremen_moves.py`) are written as loops: the left foot comes down at the beginning of a walk, a run and a sandwalk, so that the browser can go from one to the other without sliding.
- **The cloak keeps its simulation.** Blender's cloth is computed for each move, made to loop, kept off the body, then followed by 35 bones laid out like a net on the pattern of the cloak (3 more for each panel of the belt). The bones miss the simulated cloth by 2 to 5 cm on average: the large folds are there, the smallest creases are not.
- **In the craft** the cloak goes away: it would go through the seat.

### The sietch

```bash
python production/blender/scripts/simulate_sietch.py                                     # the rock, tile by tile (kept in cache/sietch)
python production/blender/scripts/simulate_sietch_shade.py                               # its hollows
python production/blender/scripts/build_sietch.py --shot hall --res 1600x900             # a picture: far mouth gate cleft front portal door hall pool shelf
python production/blender/scripts/film_sietch.py frames --shot hall                      # the film: what stands still
python production/blender/scripts/film_sietch.py walker --shot front                     # who walks in it, a few frames at a time: memory grows with each one
python production/blender/scripts/film_sietch.py film --out film.mp4
```

For the browser:

```bash
python production/blender/scripts/export_sietch.py rock <folder>
python production/blender/scripts/export_sietch.py ground <folder>                       # the sand it has shaped, for the turned sietch
python production/blender/scripts/export_sietch.py things <folder>
node production/blender/scripts/pack_sietch.mjs lighten <folder>
python production/blender/scripts/export_sietch.py floor <folder>
python production/blender/scripts/export_sietch.py light <folder>                        # three to four minutes; about 4 GB
python production/blender/scripts/export_sietch.py walk <folder>
node production/blender/scripts/pack_sietch.mjs pack <folder> production/blender/exports/sietch
```

- **The shape is Blender's.** The triangles of the simulated rock are only made fewer: the surface strays by a few centimetres where one walks, more towards the top.
- **The light is computed once**, by rays, for every point that is kept: the open sky, the sun that comes back from the walls, the lamps. It goes three times from wall to wall. Only the sun itself, the reflections and the water are drawn live.
- **The court keeps the sun of its pictures**, high, from the south, as the hall keeps the sun of its wells: the sun of the game is too low for any of it to come down there. From the air, the court takes the light of everything else.

### The Rampart of the north

```bash
python production/blender/scripts/simulate_rampart.py plan                               # where the canyon goes (kept in cache/rampart)
python production/blender/scripts/simulate_rampart.py rock                               # the rock: thirteen minutes; --only try is a small piece, for tests
python production/blender/scripts/simulate_rampart.py sand                               # the dunes around it, and the blocks that have fallen
python production/blender/scripts/simulate_face.py                                       # the face of its cliffs: columns, cracks (textures/rock/cliff_height.png)
python production/blender/scripts/build_rampart.py --shot mouth --res 1600x900 --samples 20 --detail 2.5 --out mouth.png    # front mouth bridge cirque slit tower fallen air
```

For the browser:

```bash
python production/blender/scripts/export_rampart.py rock <folder>
node production/blender/scripts/pack_rampart.mjs lighten <folder>
python production/blender/scripts/export_rampart.py light <folder>                       # under a minute; also what the sand sees of the sky
node production/blender/scripts/pack_rampart.mjs pack <folder> production/blender/exports/rampart
python production/blender/scripts/export_rampart.py ground production/blender/exports/rampart/ground
python production/blender/scripts/export_rampart.py walk <folder> production/blender/exports/rampart
python production/blender/scripts/export_rampart.py skins production/blender/exports/rampart
```

- **The rock is carved, not drawn**: beds of hard and soft stone, a river, then wind and falling blocks. The canyon was laid out by hand, its walls were not.
- **One big calculation at a time.** A picture takes 8 GB of memory, `walk` 3 GB: together with the packing they do not fit in 16 GB.
- **The site has it the other way round**: x and y are turned by half a turn, so that the evening sun of the game lights the side one comes from.
- **What is far is lighter**, but the surface never strays by more than a metre where one walks (three on a phone).

### The Twin Walls

Same tools as the Rampart, told to work on another place (`--place gorges`). `lib/gorges.py` is its plan: where the crack runs, how wide it is, the stones that are stuck, the slab, the notches the sand pours from.

```bash
python production/blender/scripts/simulate_gorges.py plan                                # the mountain and its crack (kept in cache/gorges)
python production/blender/scripts/simulate_gorges.py rock                                # twelve minutes; --piece x0 x1 y0 y1 z0 z1 is a small box, for tests
python production/blender/scripts/simulate_boulders.py --fresh --years 0.02 --voxel 0.06 --out production/blender/cache/gorges    # blocks freshly broken
python production/blender/scripts/simulate_gorges.py sand                                # what lies between the walls, and the blocks that have fallen
python production/blender/scripts/simulate_gorges.py falls                               # the way down of each fall of sand
python production/blender/scripts/build_gorges.py --shot stuck --res 1600x900 --samples 20 --out stuck.png    # far mouth stuck slab blade fall near air
```

For the browser, in this order (the ground needs what `light` finds, or the sand in the shade is far too pale):

```bash
python production/blender/scripts/export_rampart.py rock <folder> --place gorges
node production/blender/scripts/pack_rampart.mjs lighten <folder>
python production/blender/scripts/export_rampart.py light <folder> --place gorges
node production/blender/scripts/pack_rampart.mjs pack <folder> production/blender/exports/gorges gorges
python production/blender/scripts/export_rampart.py ground production/blender/exports/gorges/ground --place gorges
python production/blender/scripts/export_rampart.py walk <folder> production/blender/exports/gorges --place gorges
python production/blender/scripts/export_rampart.py skins production/blender/exports/gorges --place gorges      # writes cliff.webp too: the page reads the Rampart's, do not keep this one
python production/blender/scripts/export_rampart.py falls production/blender/exports/gorges --place gorges
```

- **Strips close the joints** between the parts of the rock. They stop before they come out on the other side of a thin blade (`within` in `export_rampart.py`): longer ones showed as black shards.
- **The shade needs little haze**: the sun does not light the dust between the walls (`SHADE` and `DEEP` in `build_gorges.py`).

### The planet

```bash
python production/blender/scripts/simulate_planet.py                                     # plates, craters, rivers, wind, sand (seven minutes, kept in cache/planet)
python production/blender/scripts/fetch_real_deserts.py                                  # four real deserts, measured from space
python production/blender/scripts/simulate_region.py erg                                 # a region: erg spice arena mesa wall gorges pole (one minute each)
python production/blender/scripts/build_planet.py --shot space --res 1600x900            # a picture: space limb crescent back other, or the name of a region; --map for the lines of height
python production/blender/scripts/export_planet.py                                       # everything the browser needs, to exports/planet (two minutes)
python production/blender/scripts/film_planet.py --shot space                            # the film, shot after shot: space wall gorges spice arena atlas
python production/blender/scripts/film_planet.py --edit film.mp4                         # puts them together with their sound
```

- **Six faces of a cube at equal angles** rather than a flat map: no place is stretched and the poles do not pinch. `lib/planet.py` holds the cells and their neighbours.
- **The dunes are not invented.** A first version drew them from formulas and looked it. They are now heights measured every 90 m by the satellites of Copernicus, turned, enlarged and laid at the level that the planet gives to its sand; the edge of a region melts into the planet.
- **Blender draws the ground**, from the triangles that the camera sees; the air, the dust of the storms, the stars and the lines of height are worked out afterwards for each pixel, from its depth. The same sums are written in GLSL in `planet.js`.
- **In the browser** the light of a region (sun, shadows, open sky) is already in its picture, and its sun cannot move. The planet itself is lit live.
- **Credit**: produced using Copernicus WorldDEM-90 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-90.

### The nomads, for the website

After `lib/nomad_mount.py` (the outfits on their skeleton), five steps in Python, then one in Node, for each of `spires`, `voiles`, `muets`. Ten to fifteen minutes for one outfit on four cores; never two `light` or `bake` at once.

```
python production/blender/scripts/export_nomads.py near  --who spires     # for close by: every real piece, made light one by one, and its place in the pictures
python production/blender/scripts/export_nomads.py skin  --who spires     # for further away: one closed skin, in two sizes
python production/blender/scripts/export_nomads.py light --who spires     # how much open sky each point of the pictures sees, over six poses
python production/blender/scripts/export_nomads.py bake  --who spires     # colour, relief and shine, from the full outfit
python production/blender/scripts/export_nomads.py pack  --who spires --out production/blender/cache/nomads/light/pack
node production/blender/scripts/pack_nomads.mjs production/blender/cache/nomads/light/pack production/blender/exports/nomads sentinel
python production/blender/scripts/scene_nomads.py --out nomades.blend     # all three in one .blend, rigged, one action per move
```

`pack_nomads.mjs` needs `@gltf-transform/core` and `extensions` 4, `meshoptimizer` 1 and `sharp`; `near` calls `thin_nomads.mjs`, which needs `meshoptimizer` too.

- **Pieces, not a skin** (`lib/nomad_light.py`): close by, each lame, strap, cord and finger keeps its own shape, simplified alone to less than a millimetre. What no pose ever shows is taken out. A cloth seen from both sides is drawn from both.
- **Tongues of felt** (the Muets): each one is a flat ribbon between its two real edges, laid straight in the picture, so the grain of the felt follows it. In the full figure they are inside out: `near` finds that from their volume, and `bake` turns them (otherwise their relief is reversed and dust settles inside them). One more row starts under the collar (`_yoke`, in `lib/nomad_mount.py`): with the arms down, the suit showed there.
- **From further away** (`skin`): what is worn on the head has a closed skin of its own, and each skin follows only the bones of the pieces it is made of. In one skin, the spikes of the shoulder melted into the helmet and stretched like a flag when the head turned.
- **Felt from further away**: the tongues stay, one in two then one in five, wider and with fewer bends (`TONGUES`). A closed skin over them was pale and smooth, and the coat seemed to change as one walked up to it.
- **Wide clothes from further away**: the skin of the Voiles had an inner wall, which came through as dark holes: the room inside is filled before the skin is made (`HOLLOW`, `_hollow` in `lib/fremen_light.py`), and pleats that nearly touch become one cloth, their folds painted on it (`AROUND`). Without that the skin had a thousand small holes, and could not go under 28,000 triangles.
- **Felt that hangs around the trunk**: with the nearest bones, a tongue of the Muets went from the chest to the arm and back, and broke in zigzags as soon as the arm moved. The coat follows the spine, then the hips and thighs, and only what starts on a shoulder goes a little with it (`_bind`); the few tongues that lay on an arm held apart, and floated alone once it was down, are left out (`_aside`).
- **The head of the Muets**: seen from the side there was only sky between the mirror and the mane. A hood of felt (`_hood`) is stretched from the rim of the mirror to the skull, gathered behind a rolled border, and goes down into the collar: with the head, then with the neck.
- **Dyed cloths** (`GIVES`): the game divides their colour by `WOVEN` (`src/content/looks.ts`) before it dyes them. The picture is brought to that number, or the player's colour comes out too bright (the Muets: by half).
- **The scarf of the Voiles** tore on both sides: with the nearest bones, one point went with the neck and the next one with the shoulder (up to 12 cm between two neighbours). Its foot now follows the neckline it hides, smoothed all the way round, and its top the neck and the chin (`_wound`): 3 mm at most, and the neckline stays hidden in the nine moves.
- **Borders in steps**: the cloths cut out of the body had borders that went up and down by 5 mm. `_even` draws each border as one line, 6 mm away at most, and the cloth follows for two centimetres.
- **Clothes that crossed** (`lib/nomad_mount.py`): trousers and jacket of the Voiles go in under the sash all around and move with it there (`_waist`: only its belt counts, not the ends of cloth rolled inside it, which are taken out, and the trousers are drawn up under it where they were too short); their skirt, hidden by the wide trousers but for a few folds that came through, is left out. The felt robe of the Spires stops above the lames of the knees (`_hem`), the last lames of three tails are left out (`_clear`) and the suit is drawn in at the knees (`_knees`).
- **The sail and the ropes** (`panels`, `CORDS`): a panel of the sail is one cloth drawn from both sides; its two sides, two millimetres apart, crossed once simplified. A rope keeps regular turns: straight at rest, it lost them, and became a wide blade as soon as it bent.
- **Room in the pictures** (`lib/flat_charts.py`): pieces are cut along their sharp edges, unrolled and set side by side. Hands, the helmet and the eye get more room (`DEAR`), the inner side of a lame less (`INNER`).
- **Light in the folds** (`lit`, `bounced`): measured with rays in six poses and averaged, with the light that pale cloth sends back. A single pose left black patches wherever an arm had touched the body. An open cloth has one place in the pictures for its two sides and keeps the light of the brighter one; the veil of the Voiles, dark under the hat and pale behind, has its two sides drawn apart (`LINED`).
- **Phones**: the same pieces, 32,000 triangles close by. What one looks at first stays whole (`WHOLE`).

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
| Film of the sandworm: the worm and its desert, 1600×900, 8 spp | 1 to 4 min per image, 199 of them, 10 GB of memory |
| the sand in the air, 1920×1080, six to eight million grains | 20 to 60 s per image, 470 images, the machine shared with the line above |
| Sandworm for the site: pictures, meshes, movements | 6 min, then 20 s to pack |
| Film of the harvester: the machine and its desert, 1600×900, 4 spp | about 50 s per image, 170 of them, 10 GB of memory |
| its dust, 1600×900, 1.5 million grains | 10 to 20 s per image, 538 images |
| Harvester for the site: what is seen, light on each point, then packed | 5 min, then 12 s |
| its plume for the site, six seconds | 6 min |
| Rampart of the north: a picture, 1600×900, 20 spp | 2.5 to 4.5 min, 8 GB of memory |
| Rampart of the north for the site: rock, light, ground, walk | about 5 min |
| Twin Walls: the rock, then the sand and its falls | 12 min, then 1 min |
| Twin Walls: a picture, 1600×900, 20 spp | 3 to 4 min, 9 GB of memory |
| Twin Walls for the site | about 3 min |

Evaluating the veils in the shader instead of on a grid cost about 11 s per veil before the first ray; the grids replaced it.

## Folder for Blender users

```bash
python production/blender/scripts/build_blender_package.py
```

Writes `production/blender/package/DUNE_ARRAKIS_Blender/`: eight animated scenes, the shared textures and a French guide. `--only 05_epice` writes a single scene; with `--out DIR` as well, a folder with that scene alone. The two scenes of the ornithopter (`lib/thopter_package.py`) record its take-off frame by frame and read the worked sand around its feet from a 16-bit picture, which keeps the files under 100 MB. The motion blur makes Blender work the sand in the air out nine times per image: the packaged scene has a coarser grid than our film, and nothing to work out as long as no sand flies. An image is prepared in 34 seconds (9 to 17 before the sand rises), instead of 117 at first. Paths are relative, there is no cache and no add-on. Checked by unpacking it elsewhere, opening each scene, rendering two frames of each and a short MP4, with the `bpy` module on a CPU. Not checked: the Blender window itself and GPU rendering.
