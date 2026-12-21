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
generate_dunes.py         ->  cache/erg_hero_height.npy (8.192 km, 2 m/px)
                              cache/erg_far_height.npy  (32.8 km)
                              textures/terrain/* (16-bit heights, masks, relief)
build_environment.py      ->  scenes/arrakis_environment.blend
create_materials.py       ->  assets/materials/sand_library.blend, scenes/lookdev_studio.blend
render_previews.py        ->  review and hero renders
export_glb.py             ->  public/assets/environments/erg_*.glb   (terrain chunks, LODs)
export_layout.py          ->  public/assets/environments/erg_layout.json (cameras, light, sky)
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
- **Shading:** Principled BSDF with EON diffuse roughness (Oren-Nayar, matte grains), an opposition hot spot towards the sun, and rare mineral glints.
- **Relief:** a stack of physical relief layers (megaripples 12 cm, streaks 2.5 cm, wind ripples 1.1 cm, grain 0.3 mm).
- **Close-ups** (`render_previews.py --closeup`): the chunks near the camera are diced by adaptive subdivision down to 1.5 px. The relief then becomes true geometry, and the bump is switched off on those chunks so the relief is not counted twice.

### 5. Wind (`lib/wind_fx.py`)

See `docs/MATERIALS.md`, section *Wind-blown sand*:
- **Emitters:** found on the real heightfield (convex brinks with a lee drop).
- **Veils:** one `GN_SandVeil` per emitter. Geometry Nodes evaluates the density on a voxel grid once per frame, and Cycles renders the grid. The viewport uses a third of the resolution.
- **Sand snakes:** three sheets draped on the terrain (`build_drift`), shaded with the sun direction as normal, because an airborne grain has no slope.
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

Evaluating the veils in the shader instead of on a grid cost about 11 s per veil before the first ray; the grids replaced it.

## Folder for Blender users

```bash
python production/blender/scripts/build_blender_package.py
```

Writes `production/blender/package/DUNE_ARRAKIS_Blender/`: four animated scenes, the shared textures and a French guide. Paths are relative, there is no cache and no add-on. Checked by unpacking it elsewhere, opening each scene, rendering two frames of each and a short MP4, with the `bpy` module on a CPU. Not checked: the Blender window itself and GPU rendering.
