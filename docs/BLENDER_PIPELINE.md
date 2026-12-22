# Blender pipeline — DUNE · ARRAKIS

Blender is where the desert is built. The web experience reads what Blender exports. It never invents its own terrain, light or sand.

All scripts run with the `bpy` module (Blender 5.3.1 as a Python package) or with `blender -b -P`. Everything is deterministic: the seeds are fixed, so rerunning a script produces the same data.

## Environment used so far

| | |
|---|---|
| Blender | 5.3.1, `bpy` module in a Python 3.13 venv |
| Python packages | numpy, scipy, numba, pillow, imageio (see `production/blender/requirements.txt`) |
| Render device | **CPU only**: 4 cores, Cycles on CPU, OpenImageDenoise on CPU. No GPU was available. |
| Compositor | CPU (GPU compositing needs EGL, which is absent here) |

Every time quoted in this repository was measured on that CPU. None of them is a GPU timing.

## Stages

```
simulate_dune_fields.py   ->  cache/sim_{transverse,linear,barchan}.npy   (Werner slab model)
simulate_ripples.py       ->  textures/terrain/ripples_height.png   (4.3 m of wind ripples, tiling)
generate_dunes.py         ->  cache/erg_hero_height.npy (8.192 km, 2 m/px)
                              cache/erg_far_height.npy  (32.8 km)
                              textures/terrain/* (16-bit heights, masks, relief)
build_environment.py      ->  scenes/arrakis_environment.blend
create_materials.py       ->  assets/materials/sand_library.blend, scenes/lookdev_studio.blend
render_previews.py        ->  review and hero renders
export_glb.py             ->  public/assets/environments/erg_*.glb   (terrain chunks, LODs)
export_light.py           ->  public/assets/light/* (sky, sun, haze, tone curve, relief), textures/erg/*.webp
simulate_rock.py          ->  cache/rock/letter_*.npz    (the title's seven stones, weathered)
simulate_boulders.py      ->  cache/rock/boulder_*.npz   (six shapes of fallen blocks)
simulate_rock_face.py     ->  textures/rock/sandstone_height.png   (6 m of bare sandstone, tiling)
build_letters.py          ->  scenes/arrakis_letters.blend, letters_raw.glb, reviews
simulate_spice.py         ->  (used by the next one) grains, their fall, the ripples they lie on, their flight
build_spice.py            ->  scenes/spice.blend, reviews
```

### 1. Dune families (`simulate_dune_fields.py`, `lib/werner.py`)

Sand slabs hop downwind and settle in the lee of the crests, and slopes above the angle of repose avalanche. Run on periodic tiles, these rules alone grow transverse ridges, linear seif dunes and barchans.

### 2. The erg (`generate_dunes.py`, `lib/terrain_ops.py`, `lib/world_noise.py`)

The three families are blended across the map through masks, and a star dune is added. Everything is evaluated in world metres, so the hero field (2 m/px) and the far field agree wherever they overlap.

### 3. The scene (`build_environment.py`, `lib/erg_geonodes.py`)

- **`Erg_Hero`**: 64 chunks of 1024 m. Each one is built by the Geometry Nodes group `GN_ErgSurface`: a grid displaced by the heightmap, plus planet curvature (d²/2R, R = 6000 km).
- **`Erg_Far`** and **`Erg_Horizon`**: the 32.8 km field and the 120 km silhouette ring.
- **Dust layer**: the sky and the terrain's aerial perspective share one haze radiance, computed from the light that falls on the ground (`apply_light`). The far dunes melt into the horizon and the sky is a single gradient.
- **Light**: physical sky (multiple scattering) and a sun lamp, driven by the presets `neutral`, `hard`, `warm`, `backlight` and `arrakis`.
- **Cameras**: `CAM_Arrival`, `CAM_Aerial`, `CAM_Crest`, `CAM_StarDune`, `CAM_Ground`, `CAM_Spindrift`, `CAM_BrinkAlong`, `CAM_Smoke`, `CAM_Map`.
- **Compositor** `COMP_Arrakis`: see below.

### 4. Sand (`lib/sand_shader.py`)

See `docs/MATERIALS.md`. In short:
- **Shading:** Principled BSDF with EON diffuse roughness (Oren-Nayar, matte grains), an opposition hot spot towards the sun, and rare mineral glints. At grazing angles the grains mask one another, so gloss and glints fade: without it a low sun drew a wet-looking streak on the sand.
- **Relief:** a stack of physical relief layers (megaripples up to 20 cm, streaks 2.5 cm, wind ripples 9 mm, grain 0.3 mm).
- **Ripples:** simulated, not drawn (`simulate_ripples.py`). Grains hop downwind and land on the face turned to the wind, then creep, and slopes that get too steep collapse. The forks and dead ends of real ripples come out of it. The tile is laid in shifted patches so that it never shows a repeat; the same tile, 38 times larger, gives the megaripples.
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
- **Light:** the sky and the sun of the desert (`apply_light`), with the great star dune 3.5 km behind.

```bash
python production/blender/scripts/build_spice.py --shoot veins --out veins.png
python production/blender/scripts/build_spice.py --shoot veins --film 1-96 --out wind.mp4
```

`--shoot` takes `veins`, `grains`, `sample` (a handful of spice, under one `--light` of six) or `lights` (the same handful under five of them, side by side). `--film` works in three layers: the sand at rest once, the powder every four images, the flying grains for each image. Compared with a direct render of the same image: average colour within one level out of 255.

### 10. Light for the browser (`export_light.py`)

The site does not imitate the renders: it reads what Blender measures.

- **Sky:** a panorama of the clear sky for each key moment (sun at 1.2, 3.5, 7 and 14 degrees), stored around the sun so that two moments can be blended.
- **Sun, sky and haze:** irradiances in Blender's units, by the same laws as `apply_light`.
- **Tone curve:** AgX Medium High Contrast baked as a 40³ table, so a given radiance has the same colour in Blender and in the browser.
- **Relief:** 1024², for the dunes' shadows, the camera and the flying sand.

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

Evaluating the veils in the shader instead of on a grid cost about 11 s per veil before the first ray; the grids replaced it.

## Folder for Blender users

```bash
python production/blender/scripts/build_blender_package.py
```

Writes `production/blender/package/DUNE_ARRAKIS_Blender/`: five animated scenes, the shared textures and a French guide. `--only 05_epice` writes a single scene. Paths are relative, there is no cache and no add-on. Checked by unpacking it elsewhere, opening each scene, rendering two frames of each and a short MP4, with the `bpy` module on a CPU. Not checked: the Blender window itself and GPU rendering.
