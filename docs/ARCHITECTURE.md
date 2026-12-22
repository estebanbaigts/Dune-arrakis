# How the site works

One world, one camera, one clock. Every picture is a pure function of the scroll, the sunrise and the time, so going back and forth, or landing in the middle, always gives the same picture. The texts read the same smoothed scroll as the camera: they cannot drift apart.

The header is written over a moving picture. Each of its letters takes the ink, ivory or brown, that reads on what lies behind it at that moment (`Post.darkness`): when a stone passes behind a word, the word changes letter by letter.

## Where things are

| Folder | Role |
|---|---|
| `src/app` | React page: loading, scroll (GSAP ScrollTrigger), sunrise, texts, sound button |
| `src/interface` | The progress line (real profile of the dunes) and the `#stats` panel |
| `src/content` | Words, list of scenes, test switches |
| `src/audio` | The wind, synthesised; silent until asked for |
| `src/experience/core` | `Experience` (loop), `files` and `Pack` (loading), `Temporal` (pictures that complete one another), `Pace` (how many pixels this machine can draw), `Post` (glow, hot air, tone curve) |
| `src/experience/scenes` | One file per scene: route, gaze, lens, sun, exposure |
| `src/experience/lighting` | `Daylight` (Blender's light), `SunShadow` (shadows of the dunes), `SunMap` (shadows of the stones), `Shelter` (sky they hide) |
| `src/experience/world` | `Relief` (heights), `Erg` (terrain streaming), `SandDetail` (ripples, grains), `RockDetail` (skin of the stones), sand materials |
| `src/experience/objects` | `Stones`, the letters standing on the ridges, and `Fallen`, the blocks at their feet |
| `src/experience/particles` | `Drift` (sand snakes), `Crests` (smoking ridges) |
| `src/experience/shaders` | GLSL shared by all of them |

## Light: measured, not imitated

`public/assets/light` is written by `export_light.py` on the `blender` branch: sky, sun, haze and tone curve of the Cycles scene, in Blender's units. The sand uses the same model as the Blender material (energy-preserving Oren-Nayar, dust coat, grain gloss, opposition effect).

Difference with the Cycles render of the same view, same sun, without the stones (mean colour, levels out of 255):

| Zone | Difference |
|---|---|
| Sky | 0 to +11 |
| Dunes on both sides | -11 to +2 |
| Sand of the foreground | +1 to +9 |
| Sand in the middle distance | -11 to +9 |
| Around the pass, under the sun | +34 to +37 |

The pass is brighter on purpose: the browser draws the sun's disc and its glare, which the reference render clamps. To redo the comparison: `window.__ARRAKIS__.matchBlender()`.

## Sand: three sizes of the same wind

Dunes are geometry. Everything smaller is a relief read from pictures prepared once, at loading, on the graphics card (`SandDetail`):

1. **Undulations** a stride long, and **ripples** 8.5 cm apart: the same tile, simulated grain by grain (`simulate_ripples.py`, `blender` branch), laid in shifted patches so that it never shows a repeat. Each point also knows how high the next crest stands towards the sun: with a sun this low, that is what draws the ripples.
2. **Grains**, and the crumbs they gather in, up close.
3. **Furrows** running down the steep faces.

From afar a ripple is smaller than a pixel. It is then replaced by its average effect: low down, one mostly sees the faces turned towards the eye, and crests shade one another. Without this the distant sand turns pale.

## Shadows

The sun is so low that shadows run for kilometres. `SunShadow` computes, on the relief itself, the altitude under which the sun is hidden at each point (a dozen small passes when the sun moves, one lookup per pixel afterwards).

The stones have two shadow maps (`SunMap`): one for the whole word, a finer one for the gate and the blocks at its foot. The sun is half a degree wide, so the shadow of the gate melts with the distance: sharp at its foot, several metres wide where one stands.

A stone also hides part of the sky from the sand around it. That soft darkness is what makes a rock look laid on the ground. It is computed around each letter in Blender's pipeline, then laid under the word at its real place, with the blocks, in two pictures seen from above (`Shelter`).

## The word

ARRAKIS only reads from the point of arrival. `Stones.place` stands each letter on the ridge line seen from there, whatever its distance, for the shape of the screen in use. The route then goes through the opening of the middle A.

The seven stones are sandstone worn by a simulated wind (`simulate_rock.py`, `blender` branch). `production/web/optimize_letters.mjs` keeps, of their seven million triangles, those that show from where the camera passes:

| File | What | Triangles | Weight |
|---|---|---|---|
| `letters.glb` | the word of the first picture, the fallen blocks | 210 000 | 1.1 MB |
| `gate.glb` | the stone one walks under and its blocks, streamed after the first picture | 240 000 | 1.2 MB |

What is finer than the triangles comes from one tile of bare sandstone, 6 m wide (`RockDetail`, 91 KB). Each bed of the rock has its own piece of it, its own depth and its own colour, read from two strips one pixel high. Up close, the relief also shades itself.

## A fine picture from coarse ones

The desert does not move, only the eye does. So nothing already seen is thrown away (`Temporal`): each picture is drawn with fewer pixels than the screen has, shifted by a fraction of a pixel, and completes the previous ones. On the move, the past is carried along with the camera and corrected by what has just been drawn. At rest, a true average builds up in about a second; the desert is then no longer redrawn, only the flying sand is, which saves the battery.

The flying sand and the smoking ridges are drawn apart, at half definition, and laid over the finished desert.

`Pace` looks for the number of pixels a machine can draw at sixty pictures per second. Phones saving their battery, and pages shown inside another page, are held at thirty by the system: before giving up any pixel, a one-second trial checks that pixels are what takes the time.

| | Computer | Phone |
|---|---|---|
| Finished picture, at most | 8.3 million pixels | 2.9 million |
| Drawn each time, at the start | 2.6 million at most | 1.1 million at most |
| Downloaded before the first picture, page included | 4.9 MB | 4.3 MB |
| Whole sequence | 8.7 MB | 7.8 MB |
| Triangles in a picture | 0.9 to 1.4 million | 0.5 to 0.9 million |

The camera's route is known, so each piece of terrain gets once and for all the detail it needs: nothing pops. The far dunes surround the camera; they are cut into tiles (`production/web/optimize_assets.mjs`), and only those in the picture are drawn. The gate has two shapes: the fine one takes over where its difference with the light one is still smaller than a pixel.

On a tall screen the sun rises one degree higher: the picture shows the sand at one's feet, which would otherwise stay in the shade of the dune.

## Loading

The world is made of a hundred files. A browser that asks for them one by one waits for a hundred answers, and one lost answer is enough to stop everything. So `npm run build` joins them in a few packs (`production/web/packs.mjs`), compressed, in the order they are needed: three before the first picture, three after. A phone and a computer do not get the same detail of the terrain, so each has its own.

A pack is unpacked while it arrives (`Pack`), so its first files do not wait for its last. The loading figure counts the bytes received.

Nothing on the way is taken for granted (`files`, `download`):

- a pack that is refused, cut, silent for fifteen seconds or replaced by an error page is asked for again, five times, a little later each time;
- if it still does not come, its files are asked for one by one;
- if one of them is missing too, the page shows a still picture of the desert, says so, names the file, and offers to try again;
- what comes after the first picture is asked for until the connection is back;
- if the system takes the graphics card back (a phone short of memory), the desert starts again where the visitor was.

The list of what travels together is in `production/web/packs.json`, written by `npm run assets:packs`, which watches what the site asks for. Run it again when the route of the camera or the terrain changes; the loading test fails if it was forgotten. While developing there are no packs, files are read one by one.

**Not measured yet: speed on real graphics hardware.** Tests here run on SwiftShader, a processor imitating a graphics card. They prove what is drawn, never how fast. Open the site with `#stats` on a real machine to read the figures.

## Tests

```bash
npm run build && npx vite preview --port 4173
```

```bash
npm run test:arrival
```

At 1440 x 900 and 390 x 844: nine stops along the walk, every letter of the header readable at each of them, camera always above the sand and away from the fallen blocks, stones rooted in the dunes, same picture whichever way one comes from, no trail behind what moves, texts at the right moment, nothing overflowing, no error. Pictures go to `tests/output/`. Playwright must be installed on the machine. Tested in Chromium only; Safari and Firefox still have to be checked.

```bash
npm run test:loading
```

What a phone and a computer download, then six scenarios where things go wrong. Part of a scenario's name runs it alone: `npm run test:loading -- http://127.0.0.1:4173/ "cut halfway"`.

```bash
npm run test:pace
```

The search for the right definition, on imaginary machines: fast, slow, held at thirty pictures per second, without a graphics card. Needs Node 22.18 or later.
