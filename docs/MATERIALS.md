# Materials — DUNE · ARRAKIS

Everything here is procedural or simulated by the scripts of this repository. No photograph and no downloaded texture is used, so no licence is attached to any surface. (The relief of the dunes is another matter: it was measured on real deserts, see `BLENDER_PIPELINE.md`, section 2.) Colours are linear albedos.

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

## Ornithopter (`Thopter_*`, `lib/thopter_shader.py`)

Every material reads the same weather (group `NG_Thopter_Weather`): how far a point is from the edge of its sheet, a random number per sheet, heat, the direction it faces. Those numbers are written on the mesh when the sheet is cut, so wear follows the real edges, and there is no texture file.

**Brushed sheets** (`Thopter_Shell`), the livery the owner asked for: military, dark, brushed. Each sheet has its own alloy and is brushed in its own direction, so the light slides along each one differently.

| Finish | Linear reflectance | Share of the sheets |
|---|---|---|
| gunmetal | 0.128, 0.110, 0.092 | 34 % |
| smoked | 0.082, 0.069, 0.057 | 20 % |
| oiled | 0.170, 0.142, 0.112 | 22 % |
| burnt by the heat | 0.150, 0.102, 0.066 | 14 % |
| worn down to the steel | 0.270, 0.232, 0.188 | 10 % |

- **Armour plates** (`Thopter_Armour`): the same, darker (smoked, blackened, gunmetal), thicker, more dented.
- **Wear:** bright metal along the edges, fine scratches, oil under the rivets, dents, heat colours near the jets.
- **Other metals:** `Bronze`, `Cast`, `Steel`, `Chrome`, `Titan` for the machinery; `Frame` and `Spar`, dark forged pieces with paint chips; `Bar`, blackened and dull, around the panes of the eyes.
- **Leaves of the wings** (`Thopter_Leaf`): beaten bronze, thin enough for the sun to glow through.
- **Glass** (`Thopter_Glass`): amber tint, a mirror at a grazing look, dust along the frames. When the craft wakes, the panes of the eyes glow in small cells, like the eye of an insect.
- **Lights and fire** (`Glow`, `Eye`, `Fire`, `Plume`): their strength is the object property `glow` (0 to 1), driven by the rig. They are made to be seen in the full sun of Arrakis; indoors a tenth is enough. The flame of a jet also tints what is seen through it: in the sun, light that is only added looks like a pale veil.
- **Dust:** the scene property `thopter_dust` (0 to 1) goes from a craft that just left its hangar to one that stood outside for days.

## Sandworm (`MAT_Worm_*`, `lib/worm_shader.py`)

The pattern is read from the marks that `worm_body` writes on the mesh, at rest: nothing slides on the skin when the worm moves.

| Matter | Linear reflectance | Where |
|---|---|---|
| slate | 0.058, 0.043, 0.032 to 0.235, 0.172, 0.115 | rings and scutes: dark varnish, ochre where it is worn through |
| iron stains | 0.170, 0.085, 0.043 | here and there on the slate |
| crevices | 0.016, 0.010, 0.0075 | splits, cracks, under the plates |
| flesh | 0.155, 0.058, 0.036 to 0.078, 0.030, 0.023 | between the scutes and down the throat, veined, darker as it goes down |
| sand | 0.60, 0.43, 0.26 | on whatever looks up, in the hollows, never on the undersides |
| crystal | 0.15, 0.058, 0.022 at the root, 0.60, 0.42, 0.25, then 0.80, 0.71, 0.57 | teeth: milky quartz, amber at the root, knapped like flint, cracked inside |

- **Shine:** slate 0.72 to 0.94 of roughness, flesh 0.42 (it is wet), sand 0.95, half the specular of plastic. Crystal 0.05 to 0.24, light goes through it.
- **Embers** (1.0, 0.20, 0.035), deep in the throat, between the folds: the furnace of the novel.
- **Sand in the air** (`lib/sand_light.py`): a thick cloud sends back 0.64, 0.475, 0.285; spice 0.52, 0.25, 0.10. Light that met one grain, a few, or many is followed apart: the first keeps the shape of the folds, the last makes the cloud glow through.

**For the browser** the same recipe is computed point by point (`worm_light.paint`) and written in pictures. Two things differ, on purpose: the small relief is laid 30 % flatter (a browser looks at it through one ray a pixel, it would sparkle), and where next to no open air is seen the hide is darkened, down to a quarter of its colour.

| Picture | Channels |
|---|---|
| `rings_colour`, `head_colour` | colour; alpha: how much sand this place keeps, −0.5 to 1 written as 0 to 1 |
| `rings_normal`, `head_normal` | relief left out by the triangles, tangents given with the mesh |
| `rings_rough`, `head_rough` | red: open air seen; green: roughness; blue: how high the ring in front stands, h / (1 + h), nothing on the head |
| `head_embers` | the embers, deep in the throat |

The sand that lies on what looks up depends on how the worm stands, so it is left to the shader. In three.js, after `#include <normal_fragment_maps>`:

```glsl
float keeps = texture2D(map, vMapUv).a * 1.5 - 0.5;                                     // how much sand this place keeps
float up = normalize((vec4(normal, 0.0) * viewMatrix).xyz).y;
float lies = clamp((keeps + up - 0.25) / 0.73, 0.0, 1.0), there = clamp((keeps - 0.25) / 0.73, 0.0, 1.0);      // now; already in the picture
float film = 0.29 * clamp(up, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.43, 0.26), 0.95 * max(max(lies - there, 0.0) / max(1.0 - 0.95 * there, 0.05), film));
roughnessFactor = mix(roughnessFactor, 0.95, lies);
```

The rings also take the sun from one another. The shadow map cannot see it: one of its points is wider than a ring. So the colour of the sun is multiplied by what is left of it, in the loop of the lights:

```glsl
// to: towards the sun, in the space of the view. The bitangent runs towards the tail
float sunLeft(vec3 to) {
  vec4 o = texture2D(aoMap, vAoMapUv);
  float n = dot(normalize(vNormal), to), ahead = -dot(normalize(vBitangent), to), h = o.b / max(1.0 - o.b, 0.05);
  float ring = smoothstep(-0.03, 0.06, n - h * max(ahead, 0.0));                        // the ring in front
  return ring * mix(1.0, clamp(n + 2.0 * o.r * o.r - 1.0, 0.0, 1.0), 0.8);              // the hollows of the relief
}
```

In the shade the worm is lit by the ground: give it the red of the arena (0.44, 0.24, 0.115, sand and spice together), not that of the open desert. The warmth of its shaded side comes from there.

## Gouffre (`MAT_Gouffre_*`, `lib/maw_shader.py`)

Every mesh carries its colour, how polished it is, and where each point is at rest: the grain follows the matter when it moves.

- **Shell**: stone that grew, line after line; rose and slate, chalk on the edges, cracks, sand in the hollows. **Nacre** inside, whose colour turns with the eye. **Flesh**: scales, wet between them. **Horn** for lances, hooks and teeth. **Eyes**: amber under a cornea.
- **On the site** (`gouffre.js`): one picture of colour, relief and roughness for each matter, and a fine grain close to (`grain.webp`). The alpha of the points is how much open air they see: it dims the sky, and no sun reaches what is deep inside. The sun fades before the edge of the shadow (`sunLeft`): on a cone, it would be a straight line.
- **The plain** (`sand.js`): one function gives its height, its slope and how fresh the sand is; the relief of the whirl is drawn once on angle and logarithm of the distance, so it only slides. `plainTint` gives threads of beige, ochre, copper and ember that turn with it.
- **The sand it raises** (`dust.js`): nothing is simulated. Each puff belongs to a second of a movement; each curtain leaves the edge of the shell where this edge was, and runs over the turn below.

## Spice harvester (`Harvester_*`, `lib/harvester_shader.py`)

The army of the ornithopter, at the scale of a building that never leaves the sand. All 21 materials read one node group, `NG_Harvester_Weather`: where the wind rubs, where oil runs, where dust lies. Sizes are in metres, read at rest: nothing slides on the metal when the machine moves.

| Matter | Linear reflectance | Where |
|---|---|---|
| dark brushed alloys | picked per sheet between gun metal, smoked, oiled and worn | shell, armour |
| enamel | 0.168, 0.098, 0.050 and its neighbours | what the wind has left of the paint, on two sheets out of three |
| rust red, ivory | 0.255, 0.062, 0.024; 0.56, 0.475, 0.355 | painted marks |
| bronze, steel, chrome, titanium | 0.56, 0.335, 0.165; 0.42, 0.37, 0.312; 0.76, 0.715, 0.65; 0.47, 0.40, 0.33 | bearings, rams, rods, pipes blued by the heat |
| pale sand | 0.52, 0.335, 0.175 | on whatever looks up, in the corners, along the seams, combed by the wind |
| spice | 0.375, 0.135, 0.042 | low on the flanks, round the snout, in the works, under the plume |
| lights | windows 95, floodlights 240 at the wire, beacons 420 when the alarm is on | amber, never white |

What a mesh carries: `edge` (metres to the border of its sheet), `tone` (a number per sheet: its alloy, its paint, its brushing), `heat`, `rest`.

**For the browser** no picture is sent. The same numbers are written on the points, and `exports/harvester/harvester.js` works the recipe out again for each pixel:

- **Noise:** the wide octaves are Blender's own, node for node, so that a stain is where Blender puts it. The finer ones come from one small volume.
- **What is smaller than a pixel** is not dropped: each noise tells how much of it is hidden, and a threshold becomes as soft as that. From afar the machine keeps its colour and does not sparkle.
- **Light that has bounced** is worked out by the exporter with rays: how much sky each point sees, on which side, and what the sun and the lamps send back to it off the machine and off the sand. Call `harvester.light({ sun, sunE, sky })` whenever the light of the place changes.
- **Its dust** (`plume.js`): the grains of the film are counted in boxes, 36 times in six seconds. What is finer is drawn with the numbers and the formulas of `lib/sand_dust.py`.

## Fremen (`Fremen_*`, `lib/fremen_shader.py`)

In Blender every material is procedural: cloth (threads, fading, fraying hem), waxed hide (cells, creases, pale where it rubs), brushed gunmetal and steel, old bronze, rubber, skin (pores, blood, freckles of the sun, light passing under it), eyes blue within blue, hair. Sand lies on all of it, more towards the feet.

**In the browser** they are painted into ordinary pictures, read by Three.js's own `MeshStandardMaterial`: colour, relief, and one picture for shade (red), roughness (green) and metal (blue). Nothing special to write in the shaders. What differs from Blender:

- **The skin lets no light in.** It is painted darker than in Blender (0.74, 0.66, 0.60 of its colour) to look as brown under the same sun.
- **The eyes** lie deep in the light skin: their relief is flattened and their shade opened, or they would be black.
- **The dyes** of the players multiply the colour of the cloak and of the two panels only (`spawn({ dye })`). The suit does not change.

## Sietch (`lib/sietch_scene.py`, `lib/sietch_shade.py`, `lib/sietch_metal.py`)

The stone is the sandstone of the title with the beds of this rock. Where the hand has passed, the relief of the wind goes away, the stone is more even, and the rows of the pick show. Dust and soot stay in the hollows (two occlusions, 1.6 m and 16 m); feet and hands polish the edges; the rim of the pool is wet.

**In the browser** (`sietch.js`) nothing of that is a picture: colour and marks are drawn at every pixel from two strips (`textures/rock/sietch_strata.png`, `sietch_beds.png`), the relief of the title's stones (`sandstone.webp`) and five small tiles painted by the card when it starts.

- `_ROCK`: height in the bedding on two bytes, cut by hand, lamps. `_SHADE`: crease, nook, open sky, sun that comes back.
- **Lamps**: what is written on the points is only what stands in the way of their light; the light itself is drawn at each pixel, from the nearest five (three on a phone).
- **Shadows** are drawn once, when the light changes or the door has moved: four maps (near, far, court, wells).
- **The hall shows itself** in the water, the wet stone and the metal: a cube drawn once from its middle.

## Planet (`lib/planet_paint.py`, `lib/planet_air.py`, `lib/planet_storm.py`)

- **Ground**: one colour for each point, no texture that repeats. Sand from ivory to ochre by its age, darker gravel and pale crusts between the dunes, rust where the spice lies, rock in layers, ice at the pole. Rough diffuse 0.6, no reflection.
- **Air**: a thin gas and the dust that the wind holds up, 6 times too high like the ground; it gives the planet its pale edge. In GLSL: `air()` in `planet.js`, 12 steps on the ground and 18 beyond the edge (8 and 10 on phones).
- **Storms**: a great spiral 1050 km wide, five fronts, a veil round the pole. They hide the ground, have their own relief in the light and throw a shadow.
- **Rough sand**: `rough()` in `planet.js` is the rough diffuse of Cycles. Without it, the sand is too grey with the sun behind the camera and too bright against it.
- **Against Blender**: on the great erg and the gorges, the colours of the browser are within 4 levels out of 255 of the pictures of Blender.

## Sand at rest and in the wind (`lib/sand_rest.py`, `lib/thopter_wind.py`)

- **Lying sand** (`MAT_Sand_At_Rest`): the sand of the desert. Where it gets thinner than a few grains, single grains are left on the metal.
- **Sand in the air:** the veil material of the crests, in volumes made of filaments (over the craft) or billows (thrown out by the wings). The same sand in a thicker stream is less dense: density is the load divided by the thickness.
- **Haze:** in these pictures it is part of the sand's own material, so what is seen through the glass or between the leaves of a wing is veiled as it should be.

## Sandstone (`MAT_Sandstone`, `build_letters.py`)

The stone of the title and of the fallen blocks. Its shape comes from the weathering simulation (`lib/rock.py`), its colour from the bedding.

| Name | Linear albedo |
|---|---|
| pale dune sandstone | 0.42, 0.265, 0.145 |
| ochre | 0.315, 0.165, 0.078 |
| rust | 0.205, 0.088, 0.041 |
| iron-rich partings | 0.105, 0.052, 0.030 |
| desert varnish | 0.052, 0.030, 0.021 |

- **Beds** (`textures/rock/strata.png`): one colour per bed, 0.7 to 9.5 m thick, the same through the six stones, as if they had been cut from one cliff.
- **Skin** (`textures/rock/sandstone_height.png`): 6 m of laminae and hollows, 25 cm deep at most, laid with a different shift and depth on each bed (`beds.png`), then once more 4.3 times larger.
- **Varnish** runs down some of the beds, in broad stains.
- **Sand** on the ledges and at the foot, **dust** on the first metres.

## On the site

The browser reads the same data and follows the same laws: `src/experience/shaders/sand.glsl.ts` and `stone.glsl.ts` on the `main` branch.
