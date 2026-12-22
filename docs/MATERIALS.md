# Materials — DUNE · ARRAKIS

Everything here is procedural or simulated by the scripts of this repository. No photograph and no downloaded texture is used, so no licence is attached to any surface. Colours are linear albedos.

## Sand (`MAT_ErgSand`, `lib/sand_shader.py`)

Very fine, well sorted dune sand: pale, little contrast.

| Name | Linear albedo | Where |
|---|---|---|
| ivory | 0.67, 0.51, 0.34 | crests, slip faces |
| beige | 0.58, 0.385, 0.215 | everywhere |
| ochre | 0.51, 0.29, 0.13 | broad zones, several hundred metres wide |
| copper | 0.38, 0.18, 0.075 | troughs, patches |
| compact | 0.33, 0.215, 0.13 | bare gravel between the dunes |
| spice | 0.47, 0.17, 0.06 | spice deposits (a mask, faint for now) |

- **Diffusion:** energy-preserving Oren-Nayar at full roughness. A bed of grains is flatter than Lambert, and brighter towards the light at grazing angles.
- **Opposition effect:** with the sun behind the viewer, grains hide their own shadows and the sand brightens (two lobes, about 5 and 30 degrees wide).
- **Dust coat:** a light sheen, warm.
- **Gloss** fades at grazing angles, where grains mask one another. Without this a low sun draws a wet-looking streak.
- **Quartz:** about 2 % of the grains are tiny mirrors turned at random. Seen in close-ups only.

### Relief, from large to small

| Layer | Size | Height |
|---|---|---|
| Undulations of the sand sheet | about 3 m | 4 cm |
| Megaripples, on flat ground between the dunes, never on a crest | 3.2 m apart | up to 20 cm |
| Furrows on the steep faces | about 10 cm wide | 2.5 cm |
| Wind ripples, on gentle slopes | 8.5 cm apart | 9 mm |
| Grains | 0.25 mm and up | 0.3 mm |

Ripples and megaripples come from the same simulated tile (`simulate_ripples.py`): 51 ripples over 4.3 m, laid in shifted patches.

The seven materials of `assets/materials/sand_library.blend` are parameter sets of the same node group, `NG_SandSurface`.

## Wind-blown sand (`lib/wind_fx.py`)

- **Smoking crests** (`MAT_SpindriftVeil`): a volume. Grains are far larger than the wavelength of light, so extinction is grey and the colour comes from the albedo of a grain (0.90, 0.76, 0.58). Three phase lobes: light bent forward around the grains (0.85), a broad lobe through them (0.30), and a backward one (-0.40). A veil with the sun behind it glows; one lit from the front keeps the colour of sand.
- **Sand snakes** (`MAT_SandDrift_0` to `2`): sheets 5, 11 and 22 cm above the sand. Grains bounce at a third to a half of the speed of the wind and gather in thin streamers, bundles of threads a hand apart. Close to the ground they shade one another (0.36, 0.255, 0.155); the few that fly higher are in full sun (0.66, 0.50, 0.33).

## Spice (`Spice_*`, `lib/spice_shader.py`)

Every grain is a separate object with its own colour, drawn between the hues of its family.

| Family | Linear albedo of one grain | Behaviour |
|---|---|---|
| quartz | 0.77, 0.515, 0.24 to 0.955, 0.855, 0.67; one in twenty is iron-stained or black | frosted, lets light through; one in ten is clear |
| amber | 0.28, 0.078, 0.023 to 0.95, 0.76, 0.40 | clear resin, index 1.55, some faces fresh, others worn |
| scales | 0.42, 0.13, 0.032 to 0.94, 0.67, 0.33 | thin golden mirrors that let a little light through |

- **A bed of grains is much darker than one grain:** light loses some at every bounce. Measured on the settled grains, with a low sun in front, looking down by 30 degrees: 0.37, 0.23, 0.12 for the pale sand, 0.17, 0.09, 0.04 where the spice is densest.
- **Distant ground** (`Spice_Ground`): a mesh tuned to those measurements, with the haze of the desert.
- **Powder** (`Spice_Veil`): a volume, threads 1.7 cm wide and 8.5 cm long, dense in the first centimetre above the sand.

## Sandstone (`MAT_Sandstone`, `build_letters.py`)

The stone of ARRAKIS and of the fallen blocks. Its shape comes from the weathering simulation (`lib/rock.py`), its colour from the bedding.

| Name | Linear albedo |
|---|---|
| pale dune sandstone | 0.42, 0.265, 0.145 |
| ochre | 0.315, 0.165, 0.078 |
| rust | 0.205, 0.088, 0.041 |
| iron-rich partings | 0.105, 0.052, 0.030 |
| desert varnish | 0.052, 0.030, 0.021 |

- **Beds** (`textures/rock/strata.png`): one colour per bed, 0.7 to 9.5 m thick, the same through the seven stones, as if they had been cut from one cliff.
- **Skin** (`textures/rock/sandstone_height.png`): 6 m of laminae and hollows, 25 cm deep at most, laid with a different shift and depth on each bed (`beds.png`), then once more 4.3 times larger.
- **Varnish** runs down some of the beds, in broad stains.
- **Sand** on the ledges and at the foot, **dust** on the first metres.

## On the site

The browser reads the same data and follows the same laws: `src/experience/shaders/sand.glsl.ts` and `stone.glsl.ts` on the `main` branch.
