# Asset catalogue — DUNE · ARRAKIS

One sheet per asset. Sizes are measured on the files, not estimated. "Validated" means that the project's owner has seen the renders and said yes.

Every asset is original: modelled or simulated by the scripts of this repository. No photograph, no downloaded model and no element taken from the films is used.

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
| GLB | not exported yet: comes with its scene on the site |
| Licence | original work of this project |
| State | validated in Blender on 22 December 2026; not on the site yet |

## The erg

| | |
|---|---|
| Source | `production/blender/scenes/arrakis_environment.blend`, built by `generate_dunes.py` and `build_environment.py` |
| Size | 8.2 km around the visitor at 2 m per point, 32.8 km beyond, 120 km of horizon |
| Triangles on the site | 133 120, 33 792 or 8 704 for each of the 64 pieces, depending on the distance; 524 288 for the far field; 150 968 for the horizon |
| Materials | `MAT_ErgSand` |
| Textures | heights (4096², 16 bit), masks, relief, ripples |
| Files on the site | 194 GLB, 52 MB in all; the site loads only the ones it needs |
| Animation | none; the wind is separate (`lib/wind_fx.py`) |
| Licence | original work of this project |
| State | renders seen by the owner, on the site |

## The title's stones

| | |
|---|---|
| Source | `production/blender/scenes/arrakis_letters.blend`, built by `simulate_rock.py` and `build_letters.py` |
| Size | seven stones, 110 m high above the sand |
| Triangles on the site | 211 753 for the word, 239 200 for the gate seen from close |
| Materials | `MAT_Sandstone` |
| Textures | bare sandstone (6 m tile), one colour per bed |
| Files on the site | `letters.glb` 1.1 MB, `gate.glb` 1.2 MB |
| Animation | none |
| Licence | original work; outlines from Ibarra Real Nova Bold, SIL Open Font License (`assets/fonts/`) |
| State | on the site, waiting for the owner's opinion |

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
