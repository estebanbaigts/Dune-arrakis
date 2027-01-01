# How the site works

One world, one camera, one clock. During the guided visit every picture is a pure function of the scroll, the sunrise and the time, so going back and forth, or landing in the middle, always gives the same picture. The texts read the same smoothed scroll as the camera: they cannot drift apart. From the pass, and again at the foot of the ornithopter, the visitor may take over: the scroll is the entrance of an open desert, and both are the same one.

## Names

The world has names of its own, everywhere a player reads one (`content/words.ts`, `index.html`, `public/site.webmanifest`). The code, its files and these pages still use the first ones; nobody who plays sees them.

| In the code and here | In French | In English |
|---|---|---|
| Arrakis, the site | Ocrane | Ocrane |
| the Gouffre (`worm`, in what travels and in the calls) | le Gouffre | the Maw |
| the spice | la braise | ember |
| the ornithopter | le martinet | the swift |
| the sietch | le Creux | the Hollow |
| a Fremen | un nomade | a nomad |
| the two sides | les Veilleurs, les Moissonneurs | the Watchers, the Reapers |

The stones of the title spell it too (`production/blender/exports/letters` on the `blender` branch, copied as they are). The Gouffre has a shape of its own, made by Blender. The clothes are its own too. Not done yet: the craft keeps its first shape until the other one Blender made is put in. *Ocrane* has its A where the visit goes through the stones, the fourth letter (`GATE`, `objects/Stones.ts`).

## The opening

Nothing is asked. A film starts by itself while the desert loads (`interface/Film`, `styles/film.css`): a sentinel on the crest of a dune, one of the Fremen of the game with others, and a hill of sand that comes out of the sun, with the point of a shell that turns above it; the sand that jumps at their boots, then silence; they look up; the desert opens behind them and the Gouffre screws itself out of it, taller than anything; it leans over us, its beak opens, and we go down between its fangs, once. Then nothing but the dark; and its mouth opens again, all at once, and throws us out, past its arms, over Ocrane.

- **Shot in the site.** The film is the desert, the Gouffre, the dust and the light of the game, with a camera and a sun of its own: `production/web/make_film.mjs` opens the built site and plays the shots of `production/web/film/shots.js` a moment at a time, several moments to a picture, as a shutter that stays open does. It opens the site as a computer does, in a large window: a small one gets what a phone gets, half of the relief and a lighter Gouffre. In the last shot it hangs in the sky, so that nothing but itself stands between its mouth and the site. Two frames: 2.39 for a screen that lies, 9:16 for one that stands. Each film exists twice, H.264 first, for the chip every machine has, then VP9.
- **The way out is laid over the site itself** (`interface/teeth.ts`). It is a second film, of its mouth alone; the other half of each of its pictures says what they hide, and a small shader puts the two together. What one sees between them is no film: it is the word OCRANE under the rising sun, drawn at that moment, on any screen. It is fetched whole beforehand, so that nothing holds it up.
- **The desert may take longer than the film.** A light then waits in the dark, with how much has arrived, in per cent, and its mouth opens as soon as all of it is there. If it takes less, the film goes on to its end, and one may skip the rest. The ornithopter is brought meanwhile, or after the way out, never during it.
- **Sound.** A film with a sound is one no browser starts by itself. This one is silent, and its sound follows it (`audio/Reel`): it comes in where the picture is, at the first click, touch or key; until then one line says so. From there on the sound belongs to the journey, with nothing to turn it off.
- **Never a way to be kept out.** The browser refuses to play it (a phone that saves its battery), the film is not there, or it stops on the way: one picture of it, how much has arrived, and the dark clears on the desert. The same for whoever asked for less movement. If the desert itself is missing, the film gives way to the page that says so; tried again, the film is not shown a second time.
- Whoever comes with `?lang=` in the address, as the tests do, goes straight in, without the film.

The site speaks the language of the browser, French or English, or the one chosen the last time; the header offers the other one at any time. All the words are in `src/content/words.ts`.

The icon of the site (`public/icon*`, `site.webmanifest`), a sun with nine arms for rays, whose heart is that mouth with the ember in its throat, is drawn by `production/web/make_icon.mjs`.

The header is written over a moving picture. Each of its letters takes the ink, ivory or brown, that reads on what lies behind it at that moment (`Post.darkness`): when a stone passes behind a word, the word changes letter by letter.

## The visit

Places along the journey are counted in scenes: 0 the arrival, 1 the pass, 2 the ornithopter. `content/scenes.ts` says how many screens of scrolling lead from one to the next, and slows down on the pass, where there is something to choose.

1. **Arrival** (`scenes/arrival.ts`): from the sand of the valley, under the bar of the middle A, up to the pass. At its end the camera comes to rest on the ornithopter, clear of the words: on their right on a wide screen, above them on a tall one.
2. **Ornithopter** (`scenes/ornithopter.ts`): down the slope against the sun, around the nose of the craft, to its lit side.

The ornithopter is brought after everything else, while one is still in the valley, and set down behind the dunes: it cannot be seen before the camera goes through the gate. If it is not there yet the visit waits just before the gate and says so; if it is lost the visit stops on the pass, where one may call it again. A graphics card stops for a moment the first time it draws something, so every piece of the craft is first shown to it in pictures nobody sees, one at a time, while nothing moves (`Experience.rehearse`).

« Entrer » goes from the camera of the visit to the feet of the visitor in one movement (`play/Travel.ts`): down the slope, along the sand, in front of the craft. The craft stays in the picture all the way, and the gaze is handed over to the visitor little by little. Those who asked their machine to move less open their eyes there after a moment in the dark. « Continuer la visite » scrolls by itself until a hand takes the page back. On the way back from the open desert, the craft is put back at its place while the picture is dark (`core/Curtain.ts`).

## Where things are

| Folder | Role |
|---|---|
| `src/app` | React page: loading, scroll (GSAP ScrollTrigger), sunrise, texts, passage to the open desert |
| `src/interface` | `Film` (the opening: the Gouffre eats us while the desert loads) and `teeth` (its mouth, laid over the site as it opens again), the cockpit, the strip of horizon that says where everything is (`Compass`), the line of sand that tells who hears one's noise (`SandLine`), what one aims at (`Sight`), the credits of the dunes and of the planet (their text comes from `ground.json` and `planet.json`), `Chart` (the planet: names, fingers, keys), the `#stats` panel, `Together` (the link to send, one's name), `Wardrobe` (which Fremen one is, the colour of the cloak), `Roll` (who is here), `Names` (written over the others, with what they just said, and over the places they mean), `Talk` (what people say to one another, the wheel of ten calls, the line to write on), `Plan` (the map) |
| `src/content` | Words in both languages, list of scenes, test switches, `rooms` (where those who share a desert meet, the link they send), `calls` (what one calls out without writing), `looks` (what one may look like), `regions` (those of the planet, and where one lands), `folk` (who lives in the sietch, and their rounds), `pilots` (those the game plays in the desert: names, cloaks, ways of flying) |
| `src/net` | `Room`: the line to the others, that mends itself when it breaks; `Lines`: one more to each of them, straight, for the voices |
| `src/audio` | `Sound` (one output, opened by a gesture), `Wind` (synthesised), `Voice` (one's craft, the steps), `Flyby` (the craft of the others, as they go by), and in `martinet` the recordings of Blender they are heard by; `Deep` (the Gouffre), and in `sand` what it and the steps are heard by, made out of real recordings (`production/web/make_sand_sound.py`); `Reel` (the sound of the film, made by `production/web/make_film_sound.py`), `Shots` (the guns, and what they strike), `Arms` (the arms one carries, and in `arms` the recordings of Blender they are heard by), `Works` (the harvester), `Hand` (the fingers in the spice), `Spout` (a pocket that bursts), `Calls` (whistles, synthesised), `Folk` (the people of the sietch, synthesised), `Speech` (one's own microphone, and the voices of the others where they are) |
| `src/experience/core` | `Experience` (loop), `files` and `Pack` (loading), `Temporal` (pictures that complete one another), `Pace` (how many pixels this machine can draw), `Post` (glow, hot air, tone curve), `Curtain` (the eyes shut for a moment), `gently` (long work, a little at a time) |
| `src/experience/scenes` | One file per scene: route, gaze, lens, sun, exposure; `camera` places what one looks at in the picture, whatever the screen |
| `src/experience/lighting` | `Daylight` (Blender's light, and that of the other hours), `Heavens` (where the sun and the moon stand), `Air` (the colour of a sky nobody measured), `Stars`, `Lamps` (what is lit by night), `Sweep` (shadows of the dunes) and `Shades` (three of them, finer and finer around the eye), `Bounce` (light the dunes throw back), `SunMap` (shadows of the stones), `Shelter` (sky they hide) |
| `src/experience/play` | The open desert: `Travel` (from the visit to the craft), `Journey` (who one is, where the camera stands), `Controls` (keys, mouse, thumbs), `Walker`, `Flight`, `Pilot` (brings the craft back to a visitor who calls it), `Tremor` (the noise one makes in the sand, and the wind's step, which makes none), `Hunt` (what the Gouffre makes of it), `Guns` (what one shoots at, and what a bolt meets), `Harm` (what the bolts of the others do to one), `Gather` (one kneels on the spice and takes it), `Solids` (the stones and the harvester one bumps into) |
| `src/experience/craft` | The ornithopter: the model of Blender (`Make`), its joints and its moves (`Joints`, `Gait`, `Moves`), start-up (`Startup`), wings locked and jets (`Power`), light and shadow (`Craft`) |
| `src/experience/harvester` | `Harvester` (its points, light and shadow), `Skeleton` (its joints), `Links` (the shoes and cutters that go round), `Rows` (where the hour wants it), `Plume` (its dust), `kit` (its materials) |
| `src/experience/spice` | `Close` (what one sees on one's knees), `Spice` (the grains, their light, the sand under the fingers), `Lens` (the blur of a picture taken from so near), `grains` and `hops` (their shapes, those that fly), `Vein` (how much there is, and what is left), `Soil` (where the plain has some), `Pocket` (what bursts out of the sand, where and when), `Geyser` (its cloud) |
| `src/experience/planet` | `Planet` (the ball, its regions), `Voyage` (its camera), `Atlas` (its picture) |
| `src/experience/gouffre` | `Gouffre` (its shell, its nine arms, its mouth; its movements, its light, its shadow, how far its skin is), `Dust` (the sand it throws up and that runs off it) |
| `src/experience/folk` | Those nobody plays. In the sietch: `Folk` (who is there, who is seen, what it may cost), `Dweller` (one of them), `Round` (where the hour wants them). In the open desert: `Crew` (how many, who leads them, whom they leave alone), `Flyer` (one of them: what they are after and how they go about it) |
| `src/experience/company` | The others in the same desert: `Company` (who is there), `Guest` (one of them: craft, figure, shadows), `said` (what one says of oneself, ten times per second), `Memory` (what they said, and what they do between two words), `Echo` (the same for the Gouffre), `Figure` (someone on foot, and what the sun sees of them), `Fremen` (their body: what it does, where its feet go, how it is drawn), `Cast` (the three of them, each brought when needed), `Mirror` (oneself, while one chooses), `Shade` (their shadows) |
| `src/experience/world` | `Desert` (all that is made of sand), `Land` (its heights), `Heave` (the sand that something moves), `Whirl` (the sand the Gouffre turns, its funnel), `spline` (the curve both of them follow between two points), `Ground` (its shape, finer near the eye), `Relief` (a coarse copy for the stones and the camera), `Prints` (the steps of those who walk), `SandDetail` (ripples, grains), `RockDetail` (skin of the stones) |
| `src/experience/objects` | `Stones`, the letters standing on the ridges, and `Fallen`, the blocks at their feet |
| `src/experience/particles` | `Drift` (sand snakes), `Crests` (smoking ridges), `Dust` (what the wings blow away, and the wake of a craft that rushes low over the sand), `Rush` (the air one feels the speed by), `Shiver` (the grains that hop when the sand trembles), `Bolts` (the light of the guns), `Storm` (the dust of the Gouffre), `Volutes` (what its clouds are made of) |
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

### A day of forty minutes

In the open desert the sun moves: twenty-five minutes of day, fifteen of night, from the clock of the world alone (`hour()` of `Experience`), so that everyone has the same hour without a word from the server. The visit keeps its morning; from there one comes to the hour it is in six seconds, at once for those who asked their machine to move less. `?hour=22.5` starts at an hour, `?clock=0` stops the sun: in the light of the visit, or at that hour.

- **Where they stand** (`Heavens`): the sun goes round on one circle, through the place it had in Blender's morning, up to 54°. It lingers near the horizon, where the light is at its best, and hurries when it is high. A full moon, ours, comes out opposite, a little before the sun is gone. The stars (`Stars`) turn around the same pole.
- **One light at a time.** All that is drawn reads one key light: its direction, what it brings. From -3° down that is the moon. The change is made while neither brings anything, so no shadow ever leaps.
- **Hours nobody measured** (`REST` in `Daylight`): Blender measured the sun from 1.2 to 14°. Below and above, the nearest sky of Blender is taken, and changed by the ratio of what a simple model of the air (`Air`) says of both hours. What the sun brings, the light of the sky, how open the eye is, how far one sees and the tint of the haze are written there, hour by hour; everything else follows.
- **The eye** opens as the light goes, but not all the way: the sand is some thirteen times darker at the end of dusk than at noon. What shines by itself (flames, lamps, the ember, the glass of a craft) is told in the light of the picture (`uBright`), and looks the same at any hour.
- **What is lit** (`Lamps`, `lamp.glsl.ts`): the landing light of a craft that is awake, its jets, the headlight of a machine one rides, the floods of the harvester, every shot. Eight at most, four on a phone, the ones that matter most to the eye; every surface reads them, and the dust shows their beams (`beam.glsl.ts`). They light up as the sun goes under the horizon. The flame of a shot hands its light over to the next one, so that a burst glows and never makes the whole picture flicker. By day there is none, and they cost nothing.
- **The sietch** keeps its own light: its lamps are the same, only what comes through its wells and its door follows the hour (`uDay`). The eye that opens there is the one of the visit (`Sietch.shut`).
- **Shadows follow** a sun that creeps (`Shades`, `SunMap`, `Sietch.follow`): one pass or one map per picture, a degree behind at most. `Temporal` goes on averaging while the light only creeps, thirty pictures instead of seventy-two; at rest it no longer stops drawing, since the light never does.

### The weather

Over the open desert the sky is clear, or clouds pass, or the wind rises, or everything closes over, or a wall of sand comes (`src/experience/weather/`). Nothing but the hour says which: everyone has the same, without a word from the server. The visit has none. `?weather=clear`, `clouds`, `wind`, `overcast` or `storm` keeps one of them; with `?clock=0` and nothing asked for, it is clear.

- **When** (`Weather`): five spells of eight minutes in a day of forty, the same hand dealt in another order every day: `clear`, `clouds`, `wind`, `overcast` and `storm`, once each; a day never begins with the storm, so that there is never more than one wall. The wind takes a minute to rise, the sky two to close, and one is told as it begins (`turns`). What each is made of (`MADE`) is two numbers, how much of the sky the clouds take and how hard the wind blows; the gusts are waves that come back a whole number of times a day, so that one day follows the other without a leap.
- **Clouds** (`Clouds`, `cloud.glsl.ts`) stand from 1,900 m up. Where they are is one map, a tile of fifteen kilometres drawn once, in a layer of the picture that already holds the shadows of the dunes: the sand reads no picture more. The sky walks through them, sixteen long steps, nine on a phone, over in one read where there is nothing, and small ones inside a cloud (large ones hit a rag of it in one picture and miss it in the next); how much of the map is a cloud follows the weather, how far the wind has carried it the hour.
- **Their shade** is read by everything that gets the sun, in the one place where the sun is let through (`shadeOf` in `light.glsl.ts`): it goes over the dunes, the craft, the rock, those who walk. The game knows it too (`Clouds.over`), for the eye that opens in it.
- **A covered sky** throws no shadow and lights from everywhere: `Daylight.cover` writes the light around one again, takes from the sand the sun it no longer sends back, and opens the eye for some of what is lost (`COVERED`), most of it at dusk. By night there is no moon: the lamps are all one has.
- **A strong wind** carries dust, and one sees three kilometres and a half instead of twenty-six (`DUSTY`). Sheets of sand run over the ground (`Drift`, and beyond seventy metres `sand.glsl.ts`), grains stream past the eye (`Rush`), and the crests smoke (`Spume`): the sharp edges around the eye are looked for a few places per picture, and each sends its puffs downwind. All of it lies still for those who asked their machine to move less. Between walls (the rock, the hold of the Enclume) there is neither wind nor dust.
- **What it does**: against it one walks a fifth slower, with it a little faster (`GALE` in `Walker`); it covers half of the noise of steps and of the hand under the sand (`COVERS` in `Tremor`), not that of machines, shots or voices; prints and furrows are gone four times sooner. The way craft fly does not change.
- **One hears it** (`Wind`): louder, brighter, with a howl that rises with the gusts, and still there high over the ground.

**The sandstorm** (`Tempest`, `Front`, `tempest.glsl.ts`) is a place, not a mood: a wall a kilometre high that stands up in the west, comes over the whole desert at 28 m/s, faster than one runs, hardly slower than the Lame, covers any one place for some three minutes and leaves to the east.

- **Where it is** is a handful of waves (`WALL`, `WAVES`, `LEANS`, `LIFE`), written once and read twice: by the game (how deep in it a place is, how it blows there, what one sees through it) and by every shader (`wallPars`). What heaps up on its face is only in the picture.
- **The picture** (`Front`): one pass over the finished desert, in the picture of what flies. It walks to the wall in 22 steps, 13 on a phone, each as long as the wall is far, and lights what it meets as a solid: lobes on lobes, read in the same billows as the dust of the Gouffre, in the sun or in the shade of one another, with a soft rim through which the next lobe shows. Inside, it is no longer a shape but air: threads of sand at three distances, that the wind draws, and gusts of it. Without a storm nothing of it is drawn.
- **Its shade** goes where that of the clouds does (`shadeOf`), and it hides all that flies in it, each thing for the distance it has to cross (`wallThrough`). Nothing glows through it either (`Post.walled`).
- **The light inside** (`BURIED` in `Daylight`): no sun, a dim brown light from everywhere, and the eye opens for most of it. By night, one's headlight and nothing else.
- **What it does**: the wind blows half as hard again as the strong one. One sees some seventy metres, and so does everybody: those the game plays neither see nor shoot through it (`between`), names are not written over what one cannot see, and hardly a step is heard under the sand (`BURIES` in `Tremor`): it hides one from all. It hurts nobody.
- **Shelter**: nothing of it enters the hall of the Creux nor the hold of the Enclume, hardly any of it the court (`SPARED`).
- **One is told** as it stands up, as it is about to strike, as it leaves; the map shows it where it is, the compass does not. One hears it growl from three kilometres away, the wind falls just before it strikes, then sand lashes at one's ears (`Wind.loom`); the eye shakes, unless one asked for less movement.

## Sand: three sizes of the same wind

Dunes are geometry. Everything smaller is a relief read from pictures prepared once, at loading, on the graphics card (`SandDetail`):

1. **Undulations** a stride long, and **ripples** 8.5 cm apart: the same tile, simulated grain by grain (`simulate_ripples.py`, `blender` branch), laid in shifted patches so that it never shows a repeat. Each point also knows how high the next crest stands towards the sun: with a sun this low, that is what draws the ripples.
2. **Grains**, and the crumbs they gather in, up close.
3. **Flows of sand** on the steep faces, where the dune slides: a tile of small avalanches, each with its scar, its banks and its rounded toe (`simulate_flows.py`, `blender` branch), laid down the slope in shifted strips.

The three tiles are the layers of one single picture: the chips of Apple read sixteen pictures at most in a shader, and the sand needs fifteen. `npm run test:play` counts them.

From afar a ripple is smaller than a pixel. It is then replaced by its average effect: low down, one mostly sees the faces turned towards the eye, and crests shade one another. Without this the distant sand turns pale.

## The open desert

One walks, boards the ornithopter, takes off, flies, lands and walks again (`Journey`), anywhere in the erg, eight kilometres across, and beyond. It is the desert of the visit: the same sand, the same light, the same craft.

- `Ground` draws it as squares of the same small grid, large ones far away, smaller and smaller ones towards the eye, each vertex reading its height from the pictures `export_light.py` wrote. Neighbouring sizes melt into one another: no seam, nothing pops.
- The craft (`Craft`) is one skeleton of 63 bones for its left side; the right side is its mirror, with wings and legs of its own, so that the two sides can lean apart. Above three beats per second the eye no longer sees wings but the fan they draw: `Blur` draws that fan.
- The light the dunes throw back at one another comes from Blender too (`Bounce`).
- On foot or on board, the eye opens in the shade of a dune and closes in front of the sun or of sand in full light, slowly, as one's own does (`Journey.shade`).
- The craft flies in two ways (`Flight`, `craft/Power`). On its wings it wakes, takes off, hovers and lands, the jets cold and silent. With Shift the wings lock, spread and still, the jets still out: it glides, only leans left or right, and falls; when it has lost its speed its nose goes down and finds it again. Look down in a glide, or lock the wings while hovering, and it dives: the wings lie back along the hull (the `dive` move of Blender), it falls harder, the air holds it back less and it turns less sharply. Look up, or come near the sand, and they slam open again: it comes up and glides (`Flight.dive`, `Power.sweep`). If it is too slow or too low to glide, it first gathers speed by itself. In a glide, Space (the flame button of a phone) lights the jets, and puts them out when pressed again: `Power.locked` and `Power.jets` are two things. Shift again, no speed left near the sand or a landing, and the wings beat again while the jets go out. One touch of C (the down arrow of a phone) and it lands by itself where it is, however steep: the wings stop it, it sinks fast, lies along the slope under it before it touches, and its legs take the last of its speed (`Flight.descend`, `stance`). Only stones make it step aside. Any other key gives the controls back. The two flames light the hull, and the desert trembles behind them (`core/Post`).
- High over the dunes nothing is close enough to tell how fast one goes: at 290 km/h, two hundred metres up, the sand moves by three pixels a picture. `Flight.rush` says how much of the speed one should feel, 0 to 1: nothing on the wings, some of it on the jets, all of it in a dive, sooner. All the rest follows it. The sand that hangs in the air streams past, each grain drawn along the way it goes by while a shutter is open, long on the sides of the picture and next to nothing in the middle, with a few thin veils of dust farther away (`particles/Rush`, entirely on the graphics card). The camera opens by 16 degrees and comes closer, so that the craft stays as large while the desert stretches; the craft leaps ahead of it, the air shakes it (`Journey.follow`). What goes by leaves a trace on the film, but for the craft and the sky (`core/Post`, nine points per pixel, only then). The air howls, higher and higher (`Voice.blow`), and low over the sand it leaves a wake. None of it but the sound for those who asked their machine to move less.
- Wings that lock in the middle of a climb: what is steeper than a flight in it dies out as for a stone thrown up (`LEAP` in `Flight`), while the nose already goes down. As long as it is high enough to find its speed by falling, the craft never takes its wings back by itself.
- **Its shape and its moves are those of Blender** (`production/blender/exports/martinet` on the `blender` branch: `martinet.glb`, and `martinet_light.glb` for a phone, copied as they are). Six moves of the wings and three of the legs are read once at even moments (`Make`), then mixed by weight on the processor, 341 joints at a time (`Joints`): folded, waking, one beat of a second and a quarter, gliding, diving, braking. `Power.wings` and `Startup.wings` say how much of each; `Moves` does the rest, for one's own craft as for those of the others. On the sand the wings only stir, half open (`STIRS`): a full beat would sweep it; it grows over the first two metres (`CLEARS`). What they carry bends their feathers. The joints go to the graphics card as one small picture, and each wing remembers the last picture on its own (`Limb`), or its feathers would leave a trail.
- Each of its two legs finds its own ground (`play/Legs`, `Joints.stand`). In the air the feet hang; the first that meets the sand stays there while the hull still comes down on a spring; thigh and shin fold or stretch to keep it there, the ankle and the hip lay it flat on the slope. When the hull leaves, each foot holds on until its leg is too short.
- On board one may look around without turning the craft: V or the right button of the mouse, held, or a thumb that slides from the eye drawn on a phone. The gaze that leads the craft stays where it was (`Journey.azimuth`), only the camera goes round (`Journey.aside`); let go, it comes back behind by the shorter side, on a spring that never goes too far. A short touch goes on looking around until the next one. Seen from the side, the craft stays in the middle of the picture, which opens less, and the sand of the air is thinner: it would cross the picture as a shower does.
- On foot, R (the sentence itself on a phone) calls the craft from wherever it stands (`Pilot`). Nobody on board: it wakes, leaves, comes over the dunes, climbs over the stones, and lands facing its visitor, some fifteen metres from them, on the flattest sand it finds there. It is flown by the same wishes and the same gaze as theirs, on its wings, and lands as it does for them; `Flight.halt` tells when to ask for it. It waits with its wings beating, then goes to sleep if nobody comes. One hears it from afar: dull and faint, then clear and loud, a little higher for as long as it comes closer (`Voice.shift`).
- On foot one sees one's own body (`company/Own`): the Fremen one chose, from the neck down, with their legs, arms and cloth as they move, and the whole of their shadow. Their head, all that hangs from it, and what they wear on their back are left out: they would be before one's own eyes.
- To step aboard or out, the camera goes round the craft by the shorter side, never through it, and keeps it in the middle of the picture (`Journey.glide`). Those who asked their machine to move less are there at once.
- On foot every dune can be climbed (`Walker`). The steeper, the slower: on the slip face, 34°, a little over one metre per second walking, more than two running. The steps get shorter and heavier, the foot sinks and the body nearly stops at each of them, the sand runs down after it and one hears its grains (`Voice.step`). Down, one goes in long leaps. Standing still, one never slides.
- The sand carries the noise one makes (`Tremor`): steps, the more so as they are heavy and as regular as a heart beats, wings that blow on the ground, jets close to it, a landing. Far away something hears it, and is more and more sure that someone is there. Whoever stands still, breaks the rhythm of their steps or flies high is forgotten: a silent visitor never meets it.
- **Steps stay in the sand** (`world/Prints`, `print.glsl.ts`). Each is a small piece of the same ground, drawn once more with the same shader over it, and with what a boot did there: the sole pressed in, the sand it pushed up around, both in the light and in their own shade, the ripples gone. Where no boot came down, that piece is the ground, within a few levels out of 255. A print is laid as the boot leaves the sand, where it stood, by whoever has feet (`Figure.tread`): oneself, the others, those the game plays. Deeper for whoever runs or climbs; none on stone. The last 1600 are kept, 700 on a phone; the wind closes each within eight minutes, and whatever else moves the sand takes them with it. Nobody sends them to anyone: each machine finds them from the people it sees walk.
- **The wind's step** (`Journey.soft`; C on foot, the footprints on a phone): lower, slower, no two steps of the same length nor of the same time (`WIND` in `Walker`), each foot dragged to its place, which is what its prints show. The sand carries less of it than anything can hear (`NOISE.soft`, under `BEARS.deaf` of `Hunt`), and less of a hand that takes spice (`NOISE.gently`), which goes slower too and takes a third less (`GENTLY` in `Scoop`). It holds while the Gouffre listens in front of one. Only one's voice is still heard. C again, or running, ends it. The others are told (`q`) and see it.
- **What the craft is heard by** (`audio/Voice`, `Flyby`, `Shots`): fifteen sounds that Blender put together from real recordings, a jet fighter that idles, a grinder, a cemetery gate, hoists, a forge vise, an avalanche (`production/blender/exports/martinet/sounds` on the `blender` branch), brought here as they are by `node production/web/take_sounds.mjs martinet`; where each comes from is in `src/audio/martinet/SOURCES.md`.
  - *A score for each thing it does* (`WAKE`, `LOCK`, `DIVE`, `IGNITE`, `FOLD`..., at the top of `Voice`): which piece of which recording, how many seconds after the order, how loud, how fast. The moments are those of the picture (`Startup`, `Power`, `Flight`): a bolt is heard when one sees it slam home.
  - *Its wings.* Blender recorded one stroke of a wing of ten metres; that is what one hears at each beat, as it goes down (`BEAT`), softer while they only stir on the sand.
  - *What lasts* turns: the engines that drive the wings, the jets. Each file holds a little more than one turn, on both sides, because browsers do not agree on where an MP3 begins. The rush of the air is still `public/assets/sound/air.mp3`; nothing reads the other files of that folder any more.
  - *It leaves the sand*, skims it, lands on it: the sand is heard too, but not on stone.
  - *The others*: nothing of them as long as they stay away; when one is about to go by, a real fighter does, closest when they are, on their side, close (80 metres) or farther away (420).
- The wind blows in gusts, with long calms between them, stays near the ground and falls after a landing (`Wind`). The craft covers it when it is close (`Sound.follow`).

### The machines of the sand

The Blade, a motorcycle on a skate and a bladed wheel; the Gale, four skates pushed by a turbine (`src/experience/rides`). Both wait beside the craft of whoever begins, or in front of the cleft of the sietch for whoever wakes up there; left more than 420 metres away, each goes back to where it waited (`Garage`). On foot beside one: E, or the sentence itself on a phone.

- **How they go** (`Drive`) is what Blender drove (`production/blender/exports/rides/rides.js`, `blender` branch), against the sand of the game: a spring for each skate and wheel, the Blade that leans, the Gale that rolls and slides, the leap where a dune falls away faster than they go. It is computed 240 times a second whatever the picture does. Everything one may want to tune is at the top of the file (`DRIVES`, `FALL`, `PRESS`). The same class follows someone else's machine from what they say of it (`follow`): where it goes is theirs, what its springs do is computed here.
- **What one asks**: the keys give gas, brake and turn; without them it turns to where one looks. E again and it brakes, then one stands beside it, on the side where there is room. The eye behind it follows the way, not the springs (`Journey`, `RIDE`).
- **What one sees** (`Ride`, `ride.glsl.ts`): the files of Blender, `public/assets/models/rides`, one for a computer, a light one for a phone. A part that moves is a node set where it turns; what bends over a bump has a shape for it. They have their own shadow, on the sand, on whoever sits on them and on themselves. The rider is the nomad one chose, their hands on the bars and their feet on the pegs by the same arithmetic that puts feet on a slope (`Figure.sit`).
- **Each skate leaves its own furrow** (`world/Furrows`, `furrow.glsl.ts`): four for the Gale; for the Blade that of its skate, where the wheel comes after and marks its blades. As for the steps, a strip of the same ground is drawn once more, sunk. Off the ground, nothing. The wind closes them as it does the steps.
- **The sand they throw** (`particles/Spray`): grains computed by the graphics card, and dust, as much as the foot presses, slides and digs.
- **What stops them**: stones, the sietch, a craft, the machines and the craft of the others, each by a few balls along the machine (`Garage.bump`). Nobody rides into the rock.
- **What hears them**: standing with its engine on, next to nothing; as it goes, nearly as much as somebody who runs (`NOISE.ride` in `Tremor`). The Gouffre comes to it as to anything else, and bursts out for whoever is still going when it listens: flat out one is gone before its arm comes down, and it misses; dawdling, one is taken. Shot, or taken, one is thrown off, and dies as on foot.
- **What they are heard by** (`audio/Rides`): real engines and real runners chosen by Blender, at the speed they were recorded, brought here by `node production/web/take_sounds.mjs lame` and `rafale`. What lasts comes and goes with the gas, the speed and the turn; each moment has its take. Those of the others are heard from where they are, the three closest.
- **Their guns** (`Cannon`; numbers, rhythm and sound of Blender): two on each, held as those of the craft are. They hardly turn, nine degrees: where the machine looks is where they shoot, and the sight, over the machine, says where that is. A burst is one recording, never a loop: each round leaves at the very moment it is heard in it, twenty in two seconds for the Blade, thirteen in one and a half for the Gale. At its end the barrels are red, and one waits a second. Let go sooner, the recording gives way to its own last echoes (`Rides.shoots`).

  | | The Blade | The Gale |
  |---|---|---|
  | Reaches | 700 m | 700 m |
  | Brings down someone on foot, or in a saddle | three hits | three hits |
  | Brings down a craft | nineteen | twelve |

  Each round pushes the machine back, slides its barrel into its sleeve (`BARREL` in `ride.glsl.ts`), drops its case on the sand (`Litter`) and lifts what lies under the mouth; into the sand it throws up a jet and leaves a small hole (`Spray.struck`, `Furrows.pit`). Their fire and their bolts are drawn with those of the arms one carries, theirs are the sight, the heat, the block for whoever shoots their own, and the noise that what lives below hears (`Guns.rides`).
- **The others** say where each of their machines waits and, of the one they ride, where it is, how fast and how hard it turns (`r` in `said.ts`). Their shots are counted with those of the craft (`g`): whoever rides shoots with what they ride. One sees them a little late, but each as it is heard (`Cannon.pay`). The server passes it on without knowing.

### The Ray and the Anvil

The two ships of Blender (`src/experience/ships`). The Anvil, a carrier sixty metres high, stands on its four feet in the desert, some 360 metres from where one begins (`HARBOUR`), its gate open; two rays, light scouts, lie on its deck. Up the gangway into the hold; anywhere between its stores, E and the lift at its back puts one on the deck; E beside a ray and one is in it; E behind the wheel, under the amber lamp at the foot of the tower, and one has the helm of the Anvil.

- **How they go** (`Haul` for the Anvil, `Skimmer` for a ray): everything to tune is at the top of each file. A ray goes where one looks, or where the keys turn it; it glides at 24 m/s by itself, 70 when asked, rides the dunes by itself down to 1.5 metres, up to 780; into a stone at more than 34 m/s it breaks. The Anvil shuts its gate for ten seconds, rises, sails at 26 m/s at most, never lower than 22 metres; asked down, it looks for flat sand far from any stone (`ROOM`) and stands on it, each foot on its own ground.
- **It carries whoever stands on it** (`Fleet`): one's place is kept on its own axes, so one walks in its hold and on its deck while it flies; walls, rails and what is stowed there hold one (`HOLD`, `DECK`, `WAY`, which follow `Hold`). One may let go of its helm in the air: it waits there. A ray asked down close to it lands on its deck, even in flight; the craft with wings cannot.
- **What one sees** (`Vessel` for both, `Ray` and `Anvil` for what moves on each, `ship.glsl.ts`): the files of Blender, `public/assets/models/ships`, one for a computer, a light one for a phone, unchanged. The wings of a ray ripple, its fans turn, its tail rises to sting; the Anvil has its legs, its gate, its gangway, a crane, six turrets. Their own shadow, on the sand, on whoever stands on them and on themselves, drawn again only when they or the sun moved enough. At night their lamps really light what is around (`Lamps`). In its hold the eye opens (`OPENS`), and its lamps are the same at any hour for whoever stands there (`WITHIN` in `Hold`).
- **Its hold is built here** (`Hold`, `hold.glsl.ts`): the one in the file of Blender is made to be seen from the sand, through the gate; from inside it is hollow. So its pieces are left out of what is drawn (`REBUILT` in `Vessel`, one still bumps into them) and a room is drawn instead, plate by plate: walls, ribs, stores, tanks, a hoist, the lift, and on the deck the wheel and the hatch. Rivets, seams, ribs and wear are worked out in metres for each pixel, so they stay sharp at arm's length, with no picture to fetch. How much each corner gets from the lamps, from the open gate and from the walls is worked out once, by rays, a little at a time as the ships arrive; what the gate lets in follows it as it shuts, and two leaves of the same make slide with those of Blender, which have holes from inside. A phone gets the same room with fewer corners.
- **One is told where to go** (`ramp`, `lift`, `deck` in `words.ships`): near its gangway, in its hold, on its deck, before anything about the craft with wings.
- **What they do to the sand** (`Gust`): the fans of a ray blow it away, the tips of its wings cut it when it is that low, the jets of the Anvil lift a wall of it as it leaves and comes down.
- **Their guns** (`guns.ts`, drawn and counted with all others by `play/Guns`):

  | | A ray | The Anvil |
  |---|---|---|
  | Shoots | two guns, twelve rounds a second, until they are too hot | a salvo of six turrets, one after the other |
  | Reaches | 800 m | 1200 m |
  | Brings down someone on foot | three hits | one, or whoever is within 7 m of it |
  | Brings down a craft or a ray | seventeen | three |

  A ray also stings, once per press: whoever its arc touches within 26 metres falls, a craft takes six.
- **What they can take**: a ray as much as the craft, fourteen hits, then it falls, and one wakes up in the sietch; left alone it mends in fifteen seconds, and goes back to its deck once nobody is near (`LOST`). The Anvil is iron: sparks, nothing more, and whoever holds its helm is out of reach.
- **What hears them**: a ray close to the sand, as the craft; high up, no. In the hold and on the deck of the Anvil nothing below hears one, and it is too large for the Gouffre.
- **What they are heard by** (`audio/Ships`): turbines, horns, cannons chosen by Blender, brought here by `node production/web/take_sounds.mjs ray` and `anvil`. What lasts turns all the time and comes and goes; each moment has its take; a burst of a ray is one recording that gives way to its own echo.
- **The same ones for everybody** (`Convoy`): each ship is led by one person, who says where it is and what it does (`u` in `said.ts`); the others follow it (`Haul.follow`, `Skimmer.follow`). Whoever took it last leads it; whoever holds a helm only yields to somebody else who does, so there are never two at one helm; if the one who leads goes away, the one who came first takes care of it. Whoever stands on the Anvil says so on its axes (`p`), so that nobody slides on a deck that moves. The server passes it on without knowing.

They are fetched last, once one plays (the pack `ships`, see « Loading »).

### The compass

A strip of the horizon at the top of the picture, 150 degrees of it: where one looks, and over it what one may go to and how far it is (`interface/Compass`, drawn from `play/Bearings`). The open pocket of spice, one's own craft once one is 25 metres from it, the closest of one's two machines, the Anvil and a ray that was left somewhere, the harvester, the sietch, and the others within 1500 metres in the colour of their name: green for one's own side, amber for the other. What is farther aside waits past the end of the strip, on its side, the most useful first. It follows the eye, so it is right while one looks around too. It is gone while one kneels, and when one dies.

Held upright, a phone has no room for it between the buttons: it hangs lower, and all that is under it (`--sky`, in `site.css`). The name of the site and the other language are hidden while one plays; they are in the pause.

### What one can still take, and the round

At the bottom, on the left (`Vigour`, in `interface/Gauges`): a notch for each bolt one can still take, fourteen for the craft or the ray one is in, three for oneself on foot or on a machine, none at the helm of the Anvil, which nothing hurts. The numbers are those of `play/Harm` (`BEARS`), so they cannot differ. A craft left alone mends, and its notches fill up little by little; what one took on foot is forgotten at once, after ten seconds. The last third is amber.

At the top, on the right (`Score`): what each side has brought in this round, one's own first and green, the other amber, as the names over their heads. A line is full once its side has won. Both are hidden by the map and the pause.

### One message, one action

At the bottom, in the middle: at most one thing to know and, under it, one thing to do. `lines` in `interface/Cockpit` still says all there would be to say, the most useful first; `choose` takes one of each. Advice of equal use (`hint`) takes turns, six seconds each. How one moves is said first, but never over what matters now: only what is `mild` gives way to it, and nothing of it is said while something comes from under the sand.

On a phone the action is a button, and what no other button does comes first: to step aboard or out, to kneel, to call the craft. What has a button of its own is told in words. Held upright, all this stands over the buttons of the right thumb; held sideways, between them and the left corner. On one's knees, the grains have their own button.

### The map

M, or its button, opens the desert seen from straight above (`interface/Plan`). The key is the one that writes an M: it is elsewhere on a French keyboard. Its picture is drawn once, from the very heights one walks on (`world/Plan`): the erg over the country around it. On it: oneself and what one looks at, the pocket and what is left in it, one's craft, one's two machines of the sand, the harvester, the sietch, everybody who can be seen on the list; beside it the same with distances, and the round. A machine that waits by the craft is under its mark, unless one goes to it: the list has both. The one one rides is not there: it is where one is.

A click or a tap chooses where one goes (`Experience.toward`): one of these, wherever it goes, or a place in the sand. It is ringed in amber on the map and on the compass, where it comes first, however far. It goes by itself 40 metres from there, on the sand; so does a pocket that is empty. It is one's own: nobody else is told.

It opens on foot, on a machine and aboard. One drags it, brings it closer with the wheel or two fingers. Alone, the journey waits while one looks; among others nothing can, and the map closes by itself if one falls or is taken. The Gouffre is not on it: one hears it come.

## The planet

Ocrane from space (`src/experience/planet`, `interface/Chart`), behind a button of the visit. One turns it, points at one of its seven regions, goes to see it from above, and in four of them goes down to the ground and plays there.

- **Made in Blender** (`production/blender/exports/planet` on the `blender` branch, copied as it is). Its relief comes from real measurements of the Earth, laid out as another world: the words their authors ask for are behind « Credits » there. Its names and what is said of each region are ours, in `content/regions`, not in `planet.json`.
- **A scene of its own.** While one looks at it (`charted`) nothing of the desert is drawn or moves, and nothing of the planet is downloaded before one asks for it: 7.7 MB on a computer, 2.2 on a phone, then 1 to 2 for a region. `Planet` is the ball, its air, its storms and the region one is over; `Voyage` its camera; `Atlas` the picture they make, drawn with fewer points when the machine does not follow, then copied to the canvas.
- **It stands where the words leave room**, beside them or above them: `Chart` measures them and tells `Voyage.frame`.
- **Down to the ground** (`LANDINGS`): the craft waits on flat ground, its nose away from what the region is known for, so that one opens one's eyes on both: the rock, the dust of the harvester, a plain with nothing on it. Whoever dies while the sietch is not there yet wakes up there too; back in the visit, the craft is where it always was. What stands there comes last of all, so one waits for it above the region, eight seconds at most.
- Three regions are only looked at: there is no ground for them in the game yet.
- With less movement asked for, no flight: one is there, and back, at once.

## The Gouffre

A shell wound like a screw, sixteen hundred metres high, seven rows of horns in each turn, and nine arms around its mouth. It is loaded last of all, once the ornithopter is there (`Experience.haunt`): one may already be walking or flying. Without it nothing answers the noise one makes; it is asked for again until it comes. `Hunt` tells the whole story, one deed after the other; every number of it is at the top of that file.

1. **It comes.** After some thirty-five seconds of regular steps, half that time running. From 4600 metres away, where one sees it best: rather where one looks, over the lowest dunes, never through the stones nor out of the sun (`Hunt.choose`). A wave of sand runs across the desert, the point of its shell turning on top of it, throws up its dust and leaves a furrow behind it, 66 to 108 metres per second as it is more or less sure of itself. Stand still before it is within 2300 metres, or fly away: it loses the trail, and the wave sinks.
2. **It goes under**, 1500 metres from the noise. The wave sinks, and with it every sound, the wind included: six seconds and a half in which nothing is heard but one's own steps, and in which the sand starts to turn, without a sound, where it will come out. It listens. One second of steps is already too much, a third of that running.
3. **It comes out**, for whoever kept still: 2150 metres away, rather where one looks, with the sun on the side one sees. It screws itself out of a funnel, opens, its arms fall on the dunes one after the other, it cries, looks around, then goes back the way it came, and the sand closes over it. Whoever makes a noise meanwhile sees one arm come down in front of them, and it comes again if they go on.
4. **It takes** whoever did not keep still. A moment more without a sound, then the sand opens before their eyes; it comes out, much faster than when it shows itself, and one arm catches them and brings them to its mouth. The eye goes with it and cannot leave it, on foot or aboard. In the dark they are told what brought it, then they wake up elsewhere (« They die »).

Nobody climbs on it: the owner asked for that. Whoever stands where it comes out goes down with the sand.

What one is told of it: a sentence, none while it stands there, and the line of sand at the top of the picture (`interface/SandLine`). The visitor is in its middle. Each step makes the grains jump and runs towards both ends, which warm up as it is about to come; then a heap of amber sand moves on that line, from the side it comes from, as near as it is. There is no other gauge.

- **It is the one of Blender** (`gouffre/Gouffre`), with its skin, its joints and its movements; `production/blender/exports/gouffre` on the `blender` branch, copied as it is, the lighter file for phones. Its arms lie on the dunes that are really there. Its shadow runs over them (one more `SunMap`), and it hides the sun from whoever stands in it.
- **How far its skin is** (`Gouffre.distance`), for whoever walks, flies or shoots: balls along its shell, the bones of its arms.
- **The sand that moves** (`world/Heave`) is added to the relief, not laid over it: the ground, the steps of the visitor, the craft and the camera all go up and down with it (`Land.height`), and it throws its own shade. The wave is a formula, worked out where it is needed. What stays behind it is one picture four kilometres wide, painted a few rows at a time.
- **The sand it turns** (`world/Whirl`): a funnel whose relief slides round and round, what its shell and its arms push up, the dunes around it gone, then back. Its shape, second by second, was measured in Blender and comes with the model; the same numbers serve the picture and the feet. Once it is gone the wind fills everything in.
- **What flies** (`gouffre/Dust`, `particles/Storm`) is one mesh of some eleven hundred pieces at most, half as many on a phone, sorted from far to near: billows, jets of grains, clods, sheets of sand that fall off its edges. The billows are six clouds worked out once by the graphics card, each lit from six sides (`particles/Volutes`), so that the sun of the moment lights them for next to nothing. All of it is drawn with the flying sand, at half definition, and what it hides from the sun darkens the dunes.
- **What one hears** (`audio/Deep`) is made of real recordings, slowed down until they are its size: sand played three times slower is a mass of sand three times larger. Steps in sand, an avalanche, thunder, a cannon, a bison, an alligator, a whale (`production/web/make_sand_sound.py`, which also says where they come from). A din that grows for as long as it comes: from afar the air lets only its lowest notes through, then more and more of it; under it, the note near 95 Hz that real dunes sing when they slide. It dives, and nothing at all is left, not even the wind. Then the blast: the wind, the steps and the craft are held back before they reach the last limiter, it is not (`Sound`), so that nothing is as loud. `Hunt` says when each is due, by its own clock: a pause holds them too. They are read last of all, once it is there.
- **What the last pictures knew of it** moves along with it (`Temporal`): its shell as one piece, four joints of each arm. Otherwise it would smear, or be drawn as coarse as it is the first time.
- Those who asked their machine to move less hear it and are told, and nothing trembles; if it takes them it is simply dark, for three seconds and a half.

### The guns

The craft has two, under its nose, where Blender put them (`Guns.ts`, `MUZZLE`). The left button of the mouse, F, or on a phone the button with a sight, as long as it is held, and only in flight. The press that gives the mouse to the page does not shoot.

- **Where**: at what one looks at. The sight stands a little above the middle of the picture (`RAISED`), over the craft, where it also flies. The guns turn 31 degrees around the nose, no further: whoever hovers turns to what they shoot at. Someone in the sight is aimed at from the guns themselves, which are lower than the eye, and where they will be by the time a bolt gets there; a thumb is helped more than a mouse (`HELPS`), and nobody is helped to hit their own.
- **How much**: eight shots per second, one gun after the other, 620 m/s and what the craft adds, 1000 m. After four seconds they are too hot, and wait until they are cold: the arc around the sight.
- **What a bolt meets** is looked for along the whole way of each picture, never only at its end: the sand, the stones and the Gouffre by the same distances as the craft itself (`Solids`), the hull and the open wings of the others as two eggs in the axes of their craft, someone on foot as a ball. Sand jumps, iron throws sparks. `Bolts.ts` draws all the light at once, `Dust.ts` the sand and the black smoke.
- **The Gouffre hears it**: the guns near the sand, and each bolt that ends in it, from where it ends (`Tremor.shot`). It can be sent elsewhere that way. Nothing hurts it.
- **The sound** (`Shots.ts`): the guns and the end of a craft are those of Blender (`src/audio/martinet`), iron and sand come from `make_sand_sound.py`; late and dull with the distance. Eight shots a second must stay eight: each makes room for the next (`ROOM`). When one's own guns fall silent, the desert answers and one's shells come down (`ANSWER`).

`Harm.ts` holds what the bolts of the others do. Fourteen on the craft and it goes down, in flames, whatever one asks; three on someone on foot, and they fall. Fewer than that mend alone, and so does a craft hit as it stood there with nobody in it: fifteen seconds on the sand. Nobody is hurt while they pause.

**They die** (`DIES`, in `Harm`):

- *On foot.* Their knees give way, they fall on their face and lie as the sand lies (`Figure.die`, `Fremen.lie`: nothing in the models is a death, all of it is worked out). One's eye leaves one's body and goes round it (`Journey.part`), so one sees oneself fall, the arm on one's back; the body one sees through one's own eyes has no head, so this is another one (`Own.whole`). It gets dark, and four seconds later one opens one's eyes again.
- *Aboard.* The craft falls, turning on itself, its nose first (`Flight.fall`), and hits the sand: fire, soot, a crown of sand (`Guns.crashes`). It lies there on its side until it is dark. The ember that was in it has burnt.
- *One wakes up* under the vault of the platform of the sietch, forty-five metres up in the rock, a craft standing ahead with its nose to the open (`Site.haven`); one gets up from the floor, and is told where one is; what one asks for meanwhile (E) is done as soon as one stands. Where one began, if the sietch has not come yet or if somebody's craft stands there. The same after the Gouffre. Nothing hurts for six seconds.
- *The others* see all of it: one word says that someone falls (`x`, `said.ts`), the server passes it on without knowing of it. Those the game plays die in the same way; another craft of theirs then comes from far away.
- Whoever asked for less movement sees neither fall: it gets dark at once, as it did.

## The arms one carries

Three of them, on foot only (`src/experience/arms/`), shapes, names and sounds of our own: **the Breaker** (three short barrels in a slitted shroud, a drum of rounds), **the Needle** (long, six rings along its barrel, a heavy glass on it) and **the Rattle** (small, six barrels that turn, a wheel of twelve teeth under a lid). All that makes one different from another is in one table, `RULES`, in `kinds.ts`.

| | The Breaker | The Needle | The Rattle |
|---|---|---|---|
| The button held | three at a time | one, then the lever; let go in between | sixteen a second |
| Holds | 30 | 5 | 48 |
| Reaches | 450 m | 1,200 m | 130 m |
| Brings down someone on foot | four hits | two, or the head | six hits |
| Brings down a craft | fifty-six | nineteen | a hundred and twelve |

- **The keys**: 1, 2 and 3 take the Breaker, the Needle, the Rattle, from one's back or in place of the one in hand; the same key again puts it back. The wheel takes the next one, Q (A on a French keyboard, the same place) loads it, and it loads itself once it is empty. The left button or F shoots, the right one or V aims. Through the glass, Shift holds one's breath. For thumbs: four buttons, and a tap on the number of rounds loads it. One is told each of these until one has done it.
- **What goes before it**: the spice, the craft one steps aboard, the Gouffre, the dark. Each puts it on one's back (`Around.free`). In the sietch it stays there, and one is told why.
- **How it feels** (`Arms.ts`): each shot throws the gaze up, some of it comes back; it strays more as one goes on shooting, or walks; whoever aims walks slowly, whoever runs lowers it. The gaze turns slower through the glass, by as much as it brings nearer.
- **How it is made** (`Forge.ts`, `Shapes.ts`): nothing is downloaded. The shapes are turned, bent and riveted in code when the desert is there, one after another, from twenty-three to thirty-four thousand triangles each, far fewer for phones and from nine metres on. What each point is made of, and how worn it is, goes with it; `arms.glsl.ts` does the rest, in the light, the shadow and the glow of whoever holds it.
- **The ember in it**: what drives the rounds is an ember one sees through the slits. As many windows are lit as there are rounds left (`uBeat`), it jumps at each shot, and runs along the rings of the Needle. Barrels glow for a while after a long burst (`uHot`).
- **How it is loaded** (`Loading.ts`): one score for each arm, along the time it takes: where each hand is and how it closes, what holds the rounds and when it is let go, the lever, the lid, how the arm leans, what jolts it, what is heard. The Breaker lets its drum fall and takes another from the hip, then the handle is pulled. The Needle has its lever opened, its box changed, its lever closed; and the lever again after each shot. The lid of the Rattle jumps up and its empty wheel with it, a full one is dropped in, the lid is struck down and the wheel set spinning. The others are seen doing the same.
- **What falls on the sand** (`Litter.ts`): the case of each round, the empty drum, box or wheel. They fly, bounce, lie on the slope, and are gone after a while.
- **Its fire** (`Blaze.ts`, `blaze.glsl.ts`): a tongue along the barrel for whoever stands beside it, a flower around it for whoever looks along it, three, four or six petals, never twice the same, for a twentieth to an eighth of a second; embers fly out of it. The Needle leaves a thread of light in the air for half a second, and lifts the sand when it is close to it. All of that, and the bolts, is laid over the finished picture, as fine as the screen (`Bolts.over`): the veils are drawn at half its definition.
- **How it is held** (`Bearing.ts`): the arm goes first, from the eye; the hands go to it (`Fremen.bear`), each with its own way to close (`HOLDS`), and the arms follow. The same for oneself and for the others: whoever aims looks along it for real. The staff goes on their back meanwhile. Nothing so close is cut by the near side of the picture: its depth is pressed together there (`nearly`), not its shape.
- **Its bolts** are those of the guns (`Guns.loose`): the same sand, iron and sparks, smaller. They leave the muzzle, go where the middle of the picture is, and meet what stands between the eye and the muzzle first. Someone on foot is a post as wide as they are, their head apart.
- **What it does** goes through `Harm.ts` as before, in parts of a hit. Four hits on one's own side, and one's arms are blocked as the guns are.
- **Whoever wants to be shot at** is a `Target` (`Guns.ts`): where their waist is, or their craft, how fast they go, whose side they are on. `Arms` and `Guns` ask for nothing else.
- **The others** say which one they carry, how many times it shot, which way, and whether it is in their hands, at their eye or being loaded (`a` in `said.ts`). The server has not changed.
- **The sound** (`src/audio/Arms.ts`): real shots, the pump of a real gun, a ratchet, a vise, a match, put together by Blender (`production/blender/exports/arms/sounds` on the `blender` branch) and brought here as they are, only packed smaller, by `node production/web/take_sounds.mjs arms`; where each comes from is in `src/audio/arms/SOURCES.md`. Each thing one does to an arm has its own, at the moment the score says; what is left of a round and what one throws away are heard when they touch the sand (`Litter.onFalls`). The Needle is heard from afar, the Rattle is not. Each shot is heard under the sand too, from whoever shoots and from where it lands.

## The harvester

One machine digs the spice, on a plain a little more than three kilometres north of where the ornithopter waits. It is the one of Blender (`production/blender/exports/harvester` on the `blender` branch, its light version and its dust, copied as they are), eighty metres long, and the same for everyone: **nothing but the hour says where it is** (`Rows.ts`). It goes up and down two rows of its field at 1.6 metres per second, and has always been at work; the server knows nothing of it.

- **The machine** (`Harvester`, `Skeleton`, `Links`, `kit`): its own points, joints and materials. Each shoe of its tracks and each cutter of its chains goes round where Blender says, by the metres it has gone. Blender measured the light it stands in; what differs here, the place of the sun, is worked out from that (`light`). It sees the sun, casts a shadow, and moves in the picture like any other body (`Temporal`). Phones and computers get the same one: 193 thousand triangles.
- **Its dust** (`Plume.ts`, `plume.glsl.ts`): six seconds of the simulation of Blender, counted cell by cell, over and over, never cut. The folds are drawn on it here. It is marched through in a coarse picture of its own, lit from a map of what stands between each part and the sun. One point in four has a ray at each picture, each in its turn (`TURNS`); the others keep what the last pictures knew, taken where the wind has carried it since, unless the rays around say otherwise (`steady`). Then it is laid over the desert with its shade. The wind of the site blows east: on the row that goes north all of it is seen in a mirror.
- **What it leaves in the sand** (`dug.glsl.ts`): the prints of its twelve belts, shoe by shoe, and between them the pale scar where the crust of spice was taken, with the arcs of its crown. Worked out for each point of the sand from the place that point has on the lap: no picture is read, nothing is kept, and everyone sees the same prints. The wind fills them behind it, the prints in 420 metres, the scar in 900. They are slopes and shade, not relief: the ground itself does not move.
- **One bumps into it** (`Solids.meet`): it is measured once, as the letters are, a distance every two metres, and that goes along with it. The camera, the pilot, the landing craft and the Gouffre keep away from it for the same reason. It stops for nothing: whoever stands in its way is pushed aside, and a craft on its legs steps aside by itself (`Flight.yields`).
- **Bolts** strike sparks out of it. Nothing hurts it.
- **The Gouffre**: as soon as it is up and nearer than 3,200 metres, the beacons turn and the horn calls (`ALARM`, in `Journey`). It comes for whoever makes noise, not for the machine, which it leaves alone.
- **The sound** (`Works.ts`): one loop and a horn. The loop is made of real thunder, cannon, iron and sand, the horn is worked out, both by `make_sand_sound.py`. Late, dull and on its side with the distance; nothing from 2,400 metres on.
- **Where it is**: said once one has flown for nine seconds, with how far and on which side, for forty seconds at most, and never again to someone who has been within 700 metres of it.

It is brought last of all, after the Gouffre, and only shown to whoever plays: the visit does not have it. If it does not come, the desert goes on without it.

## The spice

It is on the plain of the harvester, where the map of Blender has it (the third colour of `erg_masks.webp`, read by `Soil` as the sand reads it), and in **pockets** that burst open somewhere else. One steps on it, presses E, or on a phone the words themselves, and kneels.

- **The grains** (`Close`, `Spice`, `Lens`): those of Blender (`production/blender/exports/spice` on the `blender` branch, copied as they are): quartz, scales of spice, dust between them, in real size, lit by the sun of the site through one another. Seen only by whoever wants to come closer. The picture is eleven centimetres wide and sharp at one distance only, as a photograph is. While one is down there nothing else is drawn: the last picture of the desert melts into the grains, and the other way round. In the shade of a dune they are lit by the sky alone.
- **The hand** (`Gather`, `Scoop`): one goes down on one's heels and sees one's own hand over the sand, that of the Fremen one is. Kneeling, they are bent double: one's own body is put behind one's eyes by as much as its head came ahead (`Own.step`, `BOWED`), so that nothing of it is before the hand, and its shoulder follows the hand where nobody sees it (`Fremen.scoop`). The others see the whole gesture as Blender made it. Held down, the button of the mouse closes it on the sand, and so does a finger on the picture; let go, it lifts what it took and puts it away in the pouch. The sand it took is gone (`Pit`, `pit.glsl.ts`): a hole, a bank beside it, and what is too steep runs down. What one holds is a small heap that runs out between the fingers (`Handful`). A place has so much spice in its first two centimetres, and no more: some hundred grams, in little more than half a minute.
- **Closer** (`Vein`): V, and one sees the grains under one's hand; V again, and one is back to it. Four fingers leave four furrows, push the grains aside, and take some of the spice they cross. What was taken is gone for five minutes. One gets up with E, by walking away, or when something comes.
- **Noise**: raking is heard under the sand, less than steps are. Whoever stays too long is found, unless they came with the wind's step.
- **A pocket** (`Pocket`): **nothing but the hour says where and when**, as for the harvester: every eight minutes, in one of twenty-four places chosen by hand, half a kilometre to two from where one arrives. It bursts, stains the sand (`pocketAt` in `sand.glsl.ts`, the same edge as `Pocket.shareAt`), and leaves a thread of dust one sees from far away. It holds 600 grams for everyone. The stain shrinks with what is left; after seven and a half minutes the wind takes the rest.
- **It is shared** without the server: each says which pocket, what they took of it, and how much they know was taken in all (`e`, with what they carry and have aboard). What is left is worked out from the larger of the two sums, so whoever comes late knows too. They are counts: a word that is lost loses nothing.
- **What one carries** is at risk until one steps aboard. Shot on foot, it goes to whoever did it, unless they are on the same side; eaten by the Gouffre, it is lost. What is aboard is safe from the others, not from the Gouffre: a craft it swallows, in flight or standing within 110 metres of whoever it takes, is empty when one wakes beside it; and a craft that crashes burns with all there was in it. The list on Tab says who has what.
- **Its cloud** (`Geyser`): a second, smaller `Storm`, with the pictures of the first. **Its sound** (`Spout`): real sand, a real cannon, an avalanche; late and dull with the distance.
- **The others** see whoever gathers go down on one knee, close their hand on the sand, look at what they took while grains of it fall, put it in their pouch and start again, the other hand on their staff or their knee (`Fremen.kneel`, `TAKES`): that is one move of Blender, `gather`, seven seconds long, and two copies of it that melt into one another. The grains are those of one's own hand (`Handful`), for the nearest one who gathers within 14 metres (`Company.sift`). Whoever gathers for real leads their own hand: the move waits at its lowest, and the left arm goes where the hand is (`Fremen.scoop`). So does whoever prays or rests in the sietch, upright.

It is brought after the harvester. If it does not come, nobody kneels and nothing bursts.

### Two sides

The spice is for something (`content/camps`, `play/Tally`). The **Watchers** bring it to the basin of the sietch, the **Reapers** to the harvester, from any side of it or from under it; the first side with 2000 grams wins the round, and another one begins. Each chooses their side before they go in with others (`Sides`, in `interface/Wardrobe`), and may go over to the other one in the pause, alone or not; it travels with what one looks like (`Look.camp`), and what one brought before stays with the side one brought it for. It used to be told by the colour of the cloak, five for each: two people in red and in white took themselves for enemies, and were not. Whoever says no side, an old page or a choice kept from before, is still read that way. Whoever steps out of their craft close to that place takes the spice along on their back; E beside the water, or against the iron, gives it.

Nobody keeps the score. Each says how many rounds were won, and all they know of this one, person by person (`b`): a number drawn by chance, and what that person brought for each side. For each of them the largest amount is right, so nothing is counted twice or lost when two bring some at the same moment, whoever comes late learns it from the others, and what somebody brought stays when they leave. If both sides win at the same moment, odd rounds go to the rock and even ones to the machine. Alone, one plays for one's side against nobody. When the room is empty it is forgotten.

## The sietch

The rock the Fremen of Blender live in (`production/blender/exports/sietch` on the `blender` branch, copied as it is), 1.8 kilometres to the north of the middle of the erg, a little to the east: cliffs seven hundred metres from end to end, a cleft, a court open to the sky, a great door, and a hall with a basin, its lamps and the shafts of light that come down its wells.

- **It is only there for those who play** (`Site`): the visit was made without it. It comes last of all, and stands there as soon as one looks elsewhere: nobody sees it appear.
- **The sand gives way** (`Walk`, `Ground.split`): around the rock the desert takes the heights that go with it, as flat as Blender made it (elsewhere the planet is round: 25 centimetres lower here), and the light its walls send back, in a variant of the sand shader of its own. The shadows of the dunes are worked out again with the new relief.
- **The rock** (`Sietch`, `shaders/sietch.glsl.ts`): its light is the one Blender measured, kept in the corners of its triangles; the sun, the lamps, the water and what it reflects are worked out here. Each block is drawn with fewer triangles from farther away, and the whole of it as one piece from 950 metres.
- **One walks in it** by a map of its floor and its walls (`sietch_walk.bin`): no wall nearer than half a metre, one slides along it. The same map says how much light there is at each place and from where, so that people are lit by the court or by the lamps, and their shadow fades as it should (`uGlow`).
- **A craft** goes by the distance to the rock, every four metres (`Solids.settle`): it is led along it as along the stones, finds sand to stand on when it comes down over it, the court included, and comes to the mouth of the cleft when it is called from inside.
- **Nothing under the sand hears anyone** between its walls, and the Gouffre keeps away from the rock.
- **One lands on it too** (`Deck`): a flat place 45 metres up in its rock, open to the side one comes from, with a cave behind it. There is a second floor there, over the sand: `Land.height` and `Land.normal` take the height of whoever asks (`from`), and answer the floor under them; without it, the lowest one. Its edge holds whoever walks, its arms are in the way of a craft, its cave has lamps Blender did not make. A craft called from up there comes in from the open side and lands beside whoever called it. Nothing under the sand hears a craft there.
- **A lift goes down from it** (`Hoist`): through the small door at the back of the cave, a moment of dark, then the cage of the court comes down along its rails, 38 metres in ten seconds, and back up. The cage, its ropes and the door are cut out of the metal of Blender as the rock is made ready (`carve`): its file has not changed. Whoever is in it goes with it; the others see it go with them, as each says how high they are (`said`), and nobody else may take it meanwhile.
- **What is behind the great door is flat.** The sand of the erg went down nine metres behind it, under the floor one walks on: it is now filled to the hall (`LAID`, in `Walk`), and catches the light. From outside one sees the blocks of the hall only through its openings (`WINDOWS`, in `Sietch`), and the other way round.
- **Its door** is the same for all: E, or the words themselves on a phone. Each says how many times it was moved and whether it is open (`o`); the highest number is right.
- **What one hears** (`audio/Rock`): the door, made of real iron and real stone; steps on stone; drops that fall into the basin; what the hall sends back, a noise that dies away, worked out once; the wind, nearly gone. No sand flies in there.

If it does not come, the desert goes on without it, and the Watchers have nowhere to bring their spice.

### Those who live in it

Fifteen people nobody plays, six on a phone (`content/folk`, `experience/folk`): a guard on each side of the great door, one more in the cleft, two who carry water from the basin to the court, an elder who watches over the basin, one who prays beside it, three who talk in the court and two in the hall, two who come and go, one who rests against the wall. They are the three bodies of Blender in the five warm cloaks, each with a name of ours that is not shown yet.

- **Nothing but the hour says where they are** (`Round`), as for the harvester: each has a round, places to stay at and ways between them, worked out once. The server knows nothing of them, nothing is said of them, and everyone sees the same ones at the same place.
- **What each screen adds** (`Dweller`): they step aside for whoever comes, stop when there is no room, then walk a little faster until they are where the hour wants them; they turn their head to whoever comes by, now and then put a hand on their heart; they get out from under a craft that comes down in the court. They are as solid as those who play (`Company.standing`), and never closer than half a metre to a wall.
- **The great door**: whoever finds it shut has it opened, and once nobody was near it for eighty seconds it is shut again. Each machine does it at about the same moment: the count that is shared (`Site.told`) makes one movement of it.
- **What they cost** (`COSTS`): they are brought from 900 metres on, live within 420, and are drawn within 260 only where the picture and the rock let one see them (`Folk.hides` looks along the map of the walls); the two nearest in their finest size, two shadows drawn anew per picture at most, six of them on the ground. Whoever is not seen does not move a bone. How long all of that takes on a real graphics card has not been measured.
- **What one hears** (`audio/Folk`): a murmur without words, syllable by syllable, from the three nearest who talk, one at a time in each circle; a hello, whistled by those who guard. All worked out, no recording.
- **Less movement**: everyone stays at their first place, hands still, and nobody touches the door.

## The others

Up to twenty people share one desert (`MOST`). Friends meet by a link, « Play with friends »: whoever opens the same one, `?salon=<code>`, is in the same room; the code is drawn at random, ten letters nobody guesses. Whoever has no link takes « Join a game » (« An open game », below). Alone no line is opened, and the only other craft are those the game flies.

**The server** (`server/`, a Cloudflare Worker and one Durable Object per room) knows nothing of the desert. It says who is there, gives each of them a place, passes on what one says to all the others, and decides who leads the Gouffre; in an open game, which side each is on, too. It keeps nothing. It is online on the owner's Cloudflare account, as the worker `dune-arrakis-rooms`; the site finds it at the address `ONLINE`, in `src/content/rooms.ts`. Were that empty, the button « Jouer à plusieurs » would not be there. A change in `server/` goes online on its own, not with the site: `npm --prefix server run deploy`, by someone signed in to that account. Every room is emptied when it does, and everyone comes back by themselves. The free plan has a limit per day, after which one plays alone until midnight UTC: 100,000 requests, twenty words of a line counting as one; a game of twenty people who never stop moving lasts about 2 h 45 on it, all games of the day together. That is why, among more than six others and with nobody within 700 metres, one says where one is five times per second instead of ten (`WORDS`). On one's own machine:

```bash
npm --prefix server install
```

```bash
npm --prefix server run dev
```

then the site with `?rooms` in its address.

- **Each plays their own game.** Nobody waits for the server: one's own craft and feet answer at once. Ten times per second one says where one is and what one's craft does (`said`); the others show it a fifth of a second later, so that there is almost always a next word to go towards (`Memory`). A word that is late: they go on as they went, for a third of a second. Clocks need not agree.
- **Their craft** is a twin of ours (`Craft.twin`): same pieces, same textures, its own joints, wings, shadow. Its legs find the ground here, whatever definition the relief has on their machine.
- **Their body** is one of the three Fremen of Blender, the one they chose: the Spires, in the shell of what lives in the sand, a staff in their hand; the Sails, a wide hat and a fan of canvas on their back; the Silent, a coat of long fringes and a mirror for a face (`production/blender/exports/nomads` on the `blender` branch, copied as they are; in the files and in the code they are still called `sentinel`, `bearer` and `elder`). One body and one skeleton for all three. They are in none of the packs: whoever is alone only downloads them near those who live in the sietch, or near one of those the game plays who is on foot, and each is brought the first time someone looks like it. They wait, walk, run and fall, each as Blender moves them, one melting into the other; the length of a step follows the speed. Their head and shoulders turn to what they look at. On a slope the hips go down and each knee bends until the ball of the foot is on the sand; it stays where it was put. The skeleton has bones that help others: half of the bend of a shoulder, an elbow or a knee, half of the turn of a wrist; and the fringes on the arms of the Silent hang straight down whatever these do. Blender moves them all, and the site works them out again whenever it has moved a limb itself (`Fremen.follow`). Their shadow on the sand is a real one, a small map drawn from the sun. The sun is low and so is the eye: a pixel is a long strip of sand there, so the map is read four times along it, or the shadow of a staff would break into dashes. Nobody is seen through the amber glass of their craft: inside, they are not drawn at all.
- **Their hands** (`company/Hands`). Each has its fifteen bones, and Blender holds them as each move asks. Only what the site does by itself has its own list of angles (`HOLDS`: open, around an arm, in the sand, closed on it, a bowl). The staff goes through the hollow of their hand, and stays there: when they turn their head or walk down a slope the arm goes back to it.
- **What one looks like** (`content/looks`, `interface/Wardrobe`): one of the three, and one of ten colours for their cloth, chosen behind either button, before one goes in; kept for the next time, drawn by lot the first time. One sees oneself meanwhile (`company/Mirror`), standing in the real desert before one's own craft, in the light of the site; a hand on the picture turns them. Robe, belt and hood of the Spires, sail, sash and scarf of the Sails, robe and mane of the Silent are dyed as cloth is: only the weave is left of the colour Blender gave them (`WOVEN` says how much light it gave back), so the same dye is the same colour on all three. It travels as `l`, two numbers, in what one says of oneself: the server passes it on without knowing of it. From a page that does not say it yet: by their place.
- **Who is here** (`interface/Roll`): Tab, as long as it is held, or a button on a phone. Name, which of the three, the colour of their cloth, what they do (on foot, in their craft, on the Gouffre), how far they are and on which side.
- **One Gouffre for all.** Whoever wakes it leads it: their machine works out all that `Hunt` does, and says what it is up to and where it is (`Echo`). The others do the same with it a third of a second later, a few metres apart at most; the sand, the dust, the sounds are worked out by each. It hears whoever leads it; but whoever makes noise while it listens or comes by takes it over, and is the one it takes. Who stands within 110 metres of that one goes with them.
- **They talk** (`interface/Talk`, `audio/Calls`). Ten calls on a wheel (`interface/Wheel`), each with a whistle of its own that comes from where they are, and a line to write on (T). N held opens the wheel, the mouse points, N let go says it; touched only, it stays open until a click or N again. The gaze does not move meanwhile (`Controls.dial`), one still walks. Behind the bubble of a phone, a finger touches what it says. Three of them show the place one looks at: over there, ember, an enemy. Alone, the wheel works too: one shows oneself a place. It is read in the list, and over the head of whoever says it. « Over there » shows the place one looks at (`Experience.aim`); « come here », « follow me » and « wait for me » show for 25 seconds where whoever calls is, even behind one's back. All of it travels as `w` in what one says of oneself: the server passes it on without knowing of it, and keeps nothing. A call is a number, so each reads it in their own language.
- **They speak** (`audio/Speech`, `net/Lines`). B, held, or pressed once to leave the microphone open; on a phone, a button. The voice goes straight from one browser to the other (WebRTC, Opus, 32 kbit/s): the server never hears it, it only passes on what two of them need to find one another (`v`, in what one says of oneself). Of two people the one who came first opens the line, once both have opened their microphone in that desert (`j`; open now or not) and one of the two has it open within 416 metres; it is made once, both ways, and carries nothing as long as nobody speaks. What is written in `m` is that one's microphone is open.
  - *Only between two who agreed.* A direct line shows each the internet address of the other. So none is made with whoever has not opened their microphone, and their page answers no offer (`Lines.welcome`): until then one hears nobody, and only sees whose microphone is open. It holds until one leaves the desert. Someone who means harm still learns the address of whoever opens theirs: only a relay would hide it.
  - *Nearby only.* Whole up to 12 metres, less and less beyond, nothing from 260 metres on: from there it is not even sent. It loses its high tones as it goes, and comes from the side they are on; the wind and the wings give way to it, the Gouffre does not.
  - *The Gouffre hears it* (`Tremor.voice`). What is a voice is told from the noise of the room, which is learnt. Someone who never stops talking wakes it in about 25 seconds, two people who chat in about two minutes, a word now and then never; the hull of a craft holds most of it back, and nobody is heard from 90 metres up, nor from its back.
  - *Closed until one opens it.* The browser asks the first time: the mouse is let go and the desert waits for the answer. Closed, it is given back to the machine ten seconds later; at once in a pause, on another page, or on leaving. One's own is amber as long as it is open; waves over someone show that they speak, even behind one's back, and Tab says whose is open.
  - *What it asks of the network.* To be found from outside, each asks `stun.cloudflare.com` for its own address; whoever shares a desert could then read the address of the others, as with any direct call. A few networks (some companies, some mobile ones) let nothing through directly: there one plays and writes, but hears nobody. A relay (TURN) would mend that; it needs a key kept by the server.
- **They are solid** (`company/Limbs`). Each body is sixteen rods with round ends, from bone to bone, that go with it: nobody walks through somebody else, through their arm or through the hull of a craft; one slides along. Of all the ways out of an arm the shortest one is taken (`apart`), and it is worked out once more at the end, when everyone has moved their own. Each machine does it for whoever plays there, and only for them. Whoever walks towards someone goes round them, on the side they are on already, a little before they touch (`ROUND` in `Company`): arms used to catch in one another, and one stood there. They keep to that side, and go round arms held out as well, wide enough and soon enough (`slantRound`), or they would walk in between them and be held.
- **Whoever leaves the line** while they lead it: it goes back under the sand by itself. A line that breaks is tried again after 1, 2, 4, 8, then every 15 seconds; meanwhile one plays on alone.
- What comes from the others is only believed when it looks like it: right length, sensible numbers, names of 18 letters without signs, 120 letters at once, six things said in five seconds. The server hears nobody more than thirty times per second, shows out who goes on beyond that (600 messages unheard), lets one address come in 40 times a minute (`wrangler.jsonc`), and takes nobody from another site; a program can lie about the last, which is why the others are there.

### An open game

« Join a game »: no link, straight in among whoever plays, ten against ten.

- **Which one**: the page asks `/open?camp=<rock|machine>`; the server tries its open deserts one after the other, thirty at most, and the first one that has room takes them: people are together rather than alone in many. The desert itself says no when it is full, so two people never take the same last place. Nobody comes to one by a link, and one address may hold eight places of one, not more (`SAME`).
- **The two sides stay about equal** (`Room.side`, in the server): one is on the side one likes unless it is full, or already has two people more than the other. Whoever was put on the other one is told; the side they like is kept for the next time. In the pause one asks for the other side, the same rule answers, and the words under the two names say so if it is no.
- **Where one begins** (`PLACES`): twenty flat places, ten for each side, 560 metres apart with a dune in between, the Enclume about halfway.
- **A line that breaks** goes back to the same desert first (`at`), on the same side if it still can.
- **No voices**: a direct line would show one's internet address to people one does not know (« They speak »). One calls and writes. In the desert of a link nothing changed.
- **How many people play** is asked once, as the dialog opens (`GET /open`), and written there.
- **Nobody there yet**: one is the first, with the pilots of the game on both sides, and whoever joins comes there.

### They shoot at one another

Three things more in what each says ten times per second, which the server passes on without knowing: how many shots so far and which way (`g`), how many of them hit whom (`h`), what one took (`d`). They are counts, never events: a word that is lost loses nothing, and whoever comes late starts from what is said then. Whoever shoots says whom they hit, since they see them; whoever is hit believes it only from someone near enough, in flight, and no more often than the guns can shoot (`BELIEVED`). An older page ignores all of it.

One spares one's own side (« Two sides », above). The name over someone says which side they are on, in green or in amber, and so do the sight on them, the list, and a word when they come or go over to the other. Four hits on one's own within twenty seconds, and the guns refuse to shoot for twenty more; everyone is told, and for a minute that name is red and anyone may shoot at it.

### Those the game plays

Fifteen pilots, eight of one side and seven of the other (`content/pilots`, `folk/Crew`, `folk/Flyer`), each with a way of flying, an arm and a mood of their own. Eight are **fierce** (Korvane, Ildric, Tessane, Drogane, Brannoc, Selvane, Orlune, Torvek), seven are **calm** (Sohane, Maugre, Yvoise, Vastrel, Aubrane, Cazimir, Nerisse). No service from outside: it is all code of the site.

- **They play as anyone does** (`Flyer`): a wish and a gaze for the real `Flight`, the real `Walker`, the real `Harm`. An errand after another: `seeks`, `gathers`, `returns`, `brings`, `gives`, `roams`, `fights`, `lands`, `duels`, `breaks`, `flees`, `leaves`. They look for stones ahead and go over them, and keep 48 metres from any craft in the three seconds to come. When what lives under the sand is about they leave everything, and get away from it, high up.
- **The calm ones** gather spice and bring it home. They look for nobody. Whoever plays and shoots at them has it back, in the air for sixteen seconds, on foot for fourteen; from another pilot of the game they run.
- **The fierce ones** fly from one place where there may be somebody to the next (`Around.haunt`): people who play, other fierce ones, the pocket, the harvester; one time in four they gather instead. They fight one another, and come to the help of whoever plays on their side and is attacked. Their bolts do harm to one another: some fall.
- **In the air** whether a bolt hits is drawn by lot when it leaves: less from afar, less still when one turns sharply (`SHOOTS`). They go on until the other one falls, for 42 seconds at most.
- **On the sand** (`STRAFES`, `DUELS`, `HANDS`) someone on their feet or on a machine is shot at from a craft that goes by 46 metres over them; then, three times in five, the pilot lands 70 to 130 metres away, steps out and comes closer, one of the three arms in their hands. The first bursts always miss, so that one knows it and runs; running halves what hits. Whoever plays sees the arm, its bolts, how it is loaded, because the pilot says it as anybody would (`Said.a`).
- **What they leave whoever plays** (`CALM`): the first 45 seconds, 35 to 80 seconds between two attacks, 40 once one died; two at once at most, the second only as the attack begins; nobody within 190 metres of the great door of the sietch, nor in it, nor on foot on the Anvil or at its feet, nor in a craft that stands; whoever is in a ray is hunted as in a craft. In six minutes of flying in circles without shooting back: four to six attacks. All of it is at the top of `Crew.ts` and `Flyer.ts`.
- **One machine leads them** (`Crew`), the one that came first of those that do not wait. What they do goes along with what it says of its own player, as `z`: one full word (`Said`) for each, ten times per second, about 4 kB for the fifteen. The server passes it on without knowing of it. Everyone, the one who leads them too, shows them as they show anyone (`Company.learn`). Three seconds without a word, and the next one goes on from what was last said (`Flight.resume`); when the first one comes back, it leads again.
- **They make room**: ten on each side at most, people counted (`MANY`): whoever comes takes the place of a pilot of their own side, and among twenty people none is left. Four when a phone leads them. The last ones leave first, and fly out of sight before they go.
- **Who is one**: the list on Tab says « joué par le jeu » beside each, and does not count them as people; it is there for whoever is alone too, now. Their name is only written from close by, and never through a dune (`NAMED`, in `Company`): 40 metres on foot, 220 in their craft, 600 while they shoot at one. No name, theirs or that of someone who plays, is written over the words and the buttons of the screen: it fades while it would be (`Names`). That one of them shot down another is only told from less than 900 metres. Their body is brought once one of them is on foot within 700 metres.
- **What they bring** is little (`TAKES`): about 170 grams in eight minutes for all of them, so that people win the round.
- **What they cost**: 0.9 ms per step with everything else that is worked out, in a software browser, where the first four cost 0.6. Beyond 420 metres the wings and the legs of a craft only move one picture in three, beyond 1,100 one in six (`AFAR`, in `Guest`); without that it was 2.3. Each is one more craft to draw, as a player is: that has not been measured on a real graphics card. `MANY` says how many.

## Shadows

The sun is so low that shadows run for kilometres. `Sweep` computes, on the relief itself, the altitude under which the sun is hidden at each point: a dozen small passes, then one lookup per pixel.

`Shades` keeps three of these pictures: one of the whole erg, one of the surroundings of the eye, a third one finer still. The finest are made on the full relief, because beside a crest a coarse one loses a metre or two, and the sun gets through where Blender leaves the slope in the shade. They follow the eye and the sun: the next one is made a few passes per picture behind the one in use, then one melts into the other, so that shadows glide while the sun rises and nothing jumps. Against rays marched on the full relief of the great dune, wrong places went from 1 % to 0.01 % (0.2 % on a phone). The three are the layers of one picture, read once per pixel.

The stones have two shadow maps (`SunMap`): one for the whole word, a finer one for the gate and the blocks at its foot. The sun is half a degree wide, so the shadow of the gate melts with the distance: sharp at its foot, several metres wide where one stands.

A stone also hides part of the sky from the sand around it. That soft darkness is what makes a rock look laid on the ground. It is computed around each letter in Blender's pipeline, then laid under the word at its real place, with the blocks, in two pictures seen from above (`Shelter`).

## The word

OCRANE only reads from the point of arrival. `Stones.place` stands each letter on the ridge line seen from there, whatever its distance, for the shape of the screen in use. The route then goes through the opening of the A, the fourth letter. A stone meets the slope at its lowest foot or higher (`LIFT`): O, C and E end in a stroke the dune would hide.

The six stones are sandstone worn by a simulated wind (`simulate_rock.py`, `blender` branch). `production/web/optimize_letters.mjs` keeps, of their millions of triangles, those that show from where the camera passes:

| File | What | Triangles | Weight |
|---|---|---|---|
| `letters.glb` | the word of the first picture, the fallen blocks | 210 000 | 1.1 MB |
| `gate.glb` | the stone one walks under and its blocks, streamed after the first picture | 240 000 | 1.2 MB |

What is finer than the triangles comes from one tile of bare sandstone, 6 m wide (`RockDetail`, 91 KB). Each bed of the rock has its own piece of it, its own depth and its own colour, read from two strips one pixel high. Up close, the relief also shades itself.

## A fine picture from coarse ones

The desert does not move, only the eye does. So nothing already seen is thrown away (`Temporal`): each picture is drawn with fewer pixels than the screen has, shifted by a fraction of a pixel, and completes the previous ones. On the move, the past is carried along with the camera and corrected by what has just been drawn. At rest, a true average builds up in about a second; the desert is then no longer redrawn, only the flying sand is, which saves the battery.

The craft moves, and takes its own past along. Its locked wings, seen from behind, are thinner than a pixel drawn: they fall between the pixels in one picture and not in the next. What the last picture showed as thin is therefore kept for up to six pictures without being seen, or the blades would break into dots. The past of a joint that moves is forgotten sooner, according to how far it moves on the screen (`Craft.moved`, `Temporal.thin`).

The flying sand and the smoking ridges are drawn apart, at half definition at most, and laid over the finished desert. Where a machine draws a coarse desert to keep up, they are coarser too (`VEILS`), and so is the dust of the harvester, by far the heaviest thing there is to draw: an eighth of a ray for a pixel of the desert, and half a point (`RAYS` in `Plume`). It used to keep all its rays however few pixels were left, and took more than half of the time of a picture. Along the edge of what stands before them, a pixel takes them from the points on its own side of that edge, and a pixel that is half one, half the other, from both (`Post`, `flying`): without this a cloak, a wing or a dune wears a pale line in front of the dust.

`Pace` looks for the number of pixels a machine can draw at sixty pictures per second, and goes on looking: a rough moment never lowers the definition for good. Only one thing decides: whether the pictures arrive on time. When they do, the definition climbs step by step, and a step that makes two pictures late is taken back at once. Where the browser tells how long the graphics card works on a picture (`Timer`), that figure shortens the climb and sizes a step down, but it never lowers the definition by itself: a chip that has little to do slows itself down to save energy, Apple's above all, and then looks busy at any size. Phones saving their battery, and pages shown inside another page, are held at thirty by the system: before giving up any pixel, a one-second trial checks that pixels are what takes the time. A screen that beats 120 times per second gets one picture every two beats, evenly.

`#stats` in the address says what this machine does: pictures per second, size of the finished picture, share of it (on a side) drawn anew each time, and the time the graphics card needs where it is known. The game itself no longer writes it: the top of its screen belongs to the compass.

| | Computer | Phone |
|---|---|---|
| Finished picture, at most | 6.4 million pixels | 2.9 million |
| Drawn each time, at the start | 2.6 million at most | 1.1 million at most |
| Downloaded before the first picture, page included | 12.4 MB | 6.8 MB |
| Everything, open desert and craft included | 20.6 MB | 11.5 MB |
| And the Gouffre, its sounds included | 15.4 MB | 7.2 MB |
| And the sietch, last of all | 10.5 MB | 7.6 MB |
| Triangles in a picture | 0.6 to 1.4 million | 0.2 to 0.9 million |

The computer reads the relief of the erg every two metres, the phone every four: that is most of what it downloads first. The visit and the open desert share it, so nothing of the sand is downloaded twice.

The gate has several shapes: a finer one takes over where its difference with the lighter one is still smaller than a pixel. The ornithopter has two on a computer, the finer one within 45 metres, and a lighter one of its own on a phone. The mountains on the horizon are cut into tiles (`production/web/optimize_assets.mjs`), and only those in the picture are drawn.

What is long to compute is done a few milliseconds at a time, between two pictures (`core/gently.ts`): the distances around the stones, the shaders of the craft.

On a tall screen the sun rises one degree higher: the picture shows the sand at one's feet, which would otherwise stay in the shade of the dune.

## Loading

The world is made of some forty files. A browser that asks for them one by one waits for forty answers, and one lost answer is enough to stop everything. So `npm run build` joins them in a few packs (`production/web/packs.mjs`), compressed, in the order they are needed: those of the first picture, then the rest of the visit, then the craft and its voice, then the Gouffre, then the machines of the sand, then the two ships, then the harvester, then the grains of spice, then the sietch. A phone and a computer do not get the same detail, so each has its own.

A pack is unpacked while it arrives (`Pack`), so its first files do not wait for its last. The loading figure counts the bytes received.

Nothing on the way is taken for granted (`files`, `download`):

- a pack that is refused, cut, silent for fifteen seconds or replaced by an error page is asked for again, five times, a little later each time;
- if it still does not come, its files are asked for one by one;
- if one of them is missing too, the page shows a still picture of the desert, says so, names the file, and offers to try again;
- what comes after the first picture is asked for until the connection is back;
- the craft waits for it, but not for ever; if it is lost itself, the visit goes on without it up to the pass, where one may call it again;
- if the system takes the graphics card back (a phone short of memory), the desert starts again where the visitor was.

The list of what travels together is in `production/web/packs.json`, written by `npm run assets:packs`, which watches what the site asks for. Run it again when the route of the camera or the terrain changes; the loading test fails if it was forgotten. While developing there are no packs, files are read one by one.

**Speed on real graphics hardware is hardly known**: a few figures, read by the owner on their computer (a Mac, M3), always with 42 % of the points drawn, the least there is: 37 pictures per second in flight among the coils of the Gouffre, at 1696 x 943; 54 to 61 in the sietch, where the graphics card works 13 to 49 ms for a picture. Tests here run on SwiftShader, a processor imitating a graphics card. They prove what is drawn, never how fast. Open the site with `#stats` on a real machine to read the figures; where the browser tells, they also say what each part of a picture costs (the shadows, the scene, the steadying, the dust, the finish): asked for there only, as each question has its price.

## Tests

```bash
npm run build && npx vite preview --port 4173
```

```bash
npm run test:arrival
```

At 1440 x 900 and 390 x 844: thirteen stops along the visit, every letter of the header readable at each of them, camera always above the sand and away from the fallen blocks, never a jump, not even from one scene to the next, an ornithopter that is never seen to appear (with it or without it, the picture is the same when it is set down), stones rooted in the dunes, same picture whichever way one comes from, no trail behind what moves, texts at the right moment, nothing overflowing, no error. Pictures go to `tests/output/`. Playwright must be installed on the machine. All the suites run in Chromium. The pictures and the shaders were also looked at in Firefox and in WebKit for Linux, the engine of Safari; Safari itself, on a Mac or an iPhone, and keys, fingers and sound anywhere but in Chromium still have to be checked.

```bash
npm run test:sky
```

A whole day, hour by hour: how long the sun is up, what throws the shadows, that the light never leaps, that no hour is black nor blinding, the stars; what lights the sand by night and nothing by day, the shots, the harvester, the rock and its hall; how one comes in from the visit, and back. `day`, `lamps`, `harvester`, `rock`, `enter` or `calm` runs one part. All the other tests stop the sun (`?clock=0`).

```bash
npm run test:weather
```

What the weather is, day after day, and that whoever comes later finds the same; that it never leaps, and is said as it begins; every weather at three hours, neither black nor blinding; the shade of the clouds, in the picture and in the game; the pace, the noise and the prints in the wind; the hall of the rock, the same in any weather; less movement; the sandstorm, when it comes, where it stands in the picture and on the map, what is said of it, what one sees, hears and does in it, and that it stays out of the rock. `spells`, `skies`, `shade`, `wind`, `rock`, `calm`, `storm` or `inside` runs one part. The other tests stop the clock, and play in a clear sky.

```bash
npm run test:film
```

The opening, on a computer and on a phone: the film starts by itself, in the frame made for that screen, no language is asked, the sound comes in where the picture is, one may skip the rest once the desert is there; the dark, its mouth that opens on the desert already drawn behind, the sun that rises. A slow line, a browser that does not want to play it, no film at all, one that never comes, less movement, a desert that is missing and asked for again; the icon of the site. `computer`, `phone`, `slow`, `refused`, `gone`, `stuck`, `calm`, `missing` or `icon` at the end runs these parts alone. The other tests come with `?lang=`, without the film.

```bash
npm run test:loading
```

What a phone and a computer download, down to the Gouffre, then nine scenarios: the page opened again in the middle of the visit, and eight where things go wrong. Part of a scenario's name runs it alone: `npm run test:loading -- http://127.0.0.1:4173/ "cut halfway"`.

```bash
npm run test:play
```

The whole journey with real clicks, keys and fingers, on a computer and on a phone, without the film: the two languages, the sound that reaches the loudspeakers, the ornithopter below the pass, on with the visit, down to the craft in one movement that never loses it from sight, walking, standing on the steepest sand around and climbing it, the Gouffre, which regular steps bring and broken ones do not, that loses the trail of whoever stops, dives without a sound, comes out, goes back under the sand, strikes whoever walks while it stands there, and takes whoever goes on walking in the silence, twice in a row, the sand it moved, the same for the graphics card as under the feet, boarding, taking off, flying, looking around while the craft keeps to its way, gliding with the wings locked, even in the middle of a climb, diving with the wings against the hull, feeling the speed and coming up again, lighting the jets and putting them out, back on the wings, landing with one touch on the steepest sand around, each of its two feet on its own ground, stepping out, calling the craft from afar, a pause, the way back to the same place of the visit, the craft at its own; no shader above sixteen pictures; and, from forty-five places, no hole in the sand through which one would see the sky. Last, for those who asked their machine to move less: no way to travel, one opens one's eyes in front of the craft, nothing that trembles when something comes by under the sand, a dive that leaves the picture still; and whoever leaves as it takes them finds everything as new when they come back.

```bash
npm run test:harvester
```

The machine that digs the spice: it comes by itself, stands where the hour wants it, on the sand, far from the word; one walks into it and no further, one is pushed aside, a craft steps aside; bolts, sound, horn, beacons, the Gouffre that keeps away; what one is told, and when no longer. Then on a phone, with a picture of it at work. `computer` or `phone` runs one part.

```bash
npm run test:spice
```

The spice: one goes down on one's heels, takes a handful with a mouse or a finger, and another; how much of one's hand is in sight all the while, with nothing of one's body before it; one comes closer, sees the grains, rakes them until nothing is left, gets up; how loud that is; the pocket that bursts at its hour, its cloud, its stain, its sound, what one is told of it; what one takes is gone, and once it is empty nobody takes more; safe aboard, lost when one is taken; less movement. Then two people at one pocket, with the server running: what is left is the same for both, each sees the other gather, and whoever is shot loses what they carried to the other. `mouse`, `thumb`, `calm` or `share` runs one part.

```bash
npm run test:steps
```

One print for each step, left and right, as far apart as one walks, deeper as one runs, those of someone else, none on stone; one sees them, and nothing of the pieces of sand they are drawn on (`prints`). C: nothing hears one's feet nor one's hand in the ember, whoever runs is heard again (`wind`); the Gouffre listens, and hears nothing of it, while it takes whoever walks as usual (`hunted`); the button of a phone (`thumb`).

```bash
npm run test:sietch
```

The sietch, and what the spice is for: a rock nobody sees appear; one walks through its cleft, its court and its door into its hall, never into a wall; the door, its sound, the basin; nothing under the sand hears one; a craft flown straight at it from four sides, then brought down over it; the landing high in its rock: on both feet there, its edge, its cave, the lift down to the court and back, the craft called from up there; the spice given at the basin, given to the harvester, the round one wins, what the others say they brought; the door under a finger. `walk`, `craft`, `deck`, `camps` or `phone` runs one part.

```bash
npm run test:chart
```

The planet from space: nothing of it is downloaded before one asks; it is round and stands beside the words, whatever the window; one points, drags, comes closer, clicks on a region, goes down over it and back up; the words of those who measured it; down to the ground in the four regions that have one, and back to the visit; files that do not arrive. `computer`, `phone`, `calm` or `lost` runs one part.

```bash
npm run test:folk
```

Those who live in the sietch: nobody is brought from afar; ten minutes of their life, never into a wall, into one another, or through the shut door; the same place for whoever comes later; who is drawn and who is not; somebody who walks around one, a guard one cannot walk through, a hello, one voice at a time, a craft that comes down among them; the six of a phone; less movement. `life`, `meets`, `phone` or `calm` runs one part.

```bash
npm run test:hunt
```

One Gouffre for two people: two games played step by step, without a picture, that speak to one another with the delays of a network. Both see it come, dive, come out and leave, at the same place; whoever walks on is taken and the other one is not; the one who leads it leaves.

```bash
npm --prefix server run dev
```

```bash
npm run test:rooms
```

```bash
npm run test:together
npm run test:voice
```

With the server on this machine. The first asks it for all it promises: places, names, who leads the Gouffre, twenty people and no more; then the open games: ten against ten though all want the same side, the next desert once one is full, going over, coming back (it waits a minute first: one address may only come in so often). The second is two real pages, a computer and a phone that comes by the link: each chooses who they are and the colour of their cloak, and the other sees just that; they see one another walk, step aboard and fly; two bodies that walk into one another, from the front, running, a little aside, and never meet; one of them on the landing of the sietch, then in its lift, seen where they are; Tab shows who is here, the line breaks and mends itself, one leaves; two others call one another, write, and show a place; then a server that does not answer, and a desert that is full. `meet`, `bodies`, `talk` or `line` at the end runs one part of it alone. Through the real server: `npm run test:rooms https://dune-arrakis-rooms.desert-partage.workers.dev`, and `npm run test:together http://127.0.0.1:4173/ meet online`.

`npm run test:open` is an open game: one real page among nineteen people who are only a line to the server, who walk and fly (`game`), then a phone that comes first (`thumb`).

The third gives two pages a file for a microphone: nothing is asked before one wants to speak; one speaks and the other hears, close by, far away, too far; who speaks is shown; the Gouffre hears; the key, held or pressed, a pause, someone who leaves; then a browser that asks first, and one that refuses. `speak`, `asks` or `refuses` runs one part. Real voices, real microphones and real networks are not in it.

```bash
npm run test:rides
```

The two machines of the sand. One gets on the one one stands beside, whichever side; it goes, turns with the keys and with the eyes, brakes, backs, stays where one leaves it; each foot leaves its furrow; two dozen runs across the great dunes, leaps included, never under the sand (`drive`). The craft and the rock of the sietch from eight sides (`walls`). Their guns: as many rounds as the recording has, when it has them, cut short, too hot, cold again; how far they turn, what they hit, their cases, their holes (`guns`). Each recording at its moment, what lasts louder or softer as it goes, nothing before nor after (`sound`). A thumb (`phone`). Shot down in the saddle; missed by the Gouffre flat out, taken if one dawdles, left alone if one stops in time (`ends`). Two pages and the server of the rooms: one rides, the other sees it where it is, or was a moment ago; then they shoot, and the other sees it, hears it and falls (`two`).

```bash
npm run test:ships
```

The two ships. All the way as a visitor goes it, never put anywhere, with real keys: from the sand up into the Anvil, its lift, its helm, off the sand, then into a ray and away, and at each place the words that say where to go (`way`). Not through its walls, its rail, back down (`walk`). A ray: aboard, up, how it turns, low over the dunes and never through them, down on the sand and on the deck, its guns, its sting (`ray`). The helm of the Anvil: its gate, its way, its salvo, let go in the air with somebody on its deck, a ray that leaves it and comes back, down on flat sand (`anvil`). Fourteen hits, a stone, what lives below, back to the guided visit (`ends`). Their twenty-four recordings, each at its moment (`sound`), a thumb (`phone`). `two` needs the server: two people, the same ships, one at each helm, one carried by the other, who leads what, and somebody who comes later.

```bash
npm run test:pilots
```

Those the game plays: eight minutes of theirs, sped up, always with the same chances (`life`); alone against them, left alone first, attacked by two at most, one shot down, one shot on their knees, the Gouffre, room made for people (`fight`); on the sand, shot at from the air and by somebody who lands, the great door, a calm one who shoots back (`ground`); two pages and the real server: the same ones for both, shot at from the one that does not lead, the list, the lead that passes on (`shared`, which needs the server of the rooms).

```bash
npm run test:guns
```

With the server too. Alone, with a mouse and keys: the press that shoots and those that do not, how often, the heat, the sand, the noise under it, the sound. With thumbs on a phone: the button, and the thumb that aims from it. Then two pages: one shoots the other down, whose craft falls, crashes and burns, and who wakes up elsewhere beside a new one; on foot, three bolts, both see the body fall, and one wakes up elsewhere; two of the same side, and what it costs. `mouse`, `thumb`, `fight`, `foot` or `sides` runs one part.

```bash
npm run test:craft
```

What the craft is heard by: one whole flight, from the engines that wake to those that go back to sleep, and each recording of Blender at its moment; its guns and what the desert answers, its end; then the craft of someone else that goes by, close, farther away, too far, and one that stands. That each is played, and when, not what it is like: that takes ears.

```bash
npm run test:arms
```

The three arms one carries on foot. Alone, with a mouse and keys: drawn, shot, aimed, loaded, changed, what is written of it; step by step, what makes each one different, how far it strays, what it throws, how loud it is; the craft one calls, the spice and the sietch, which go before it; the buttons for thumbs. Then, with the server running, two people: what each sees of the other's, two rounds of the Needle, a craft that hardly feels it, one's own side. `mouse`, `each`, `places`, `thumb`, `duel` or `sides` runs one part. A browser without a screen that has the mouse captured floods itself with moves, on an empty page too, and every key waits for seconds: `tests/still.mjs` only says that it is captured, and nearly every test with a mouse uses it. `test:play` keeps the real one.

```bash
npm run test:map
```

The map: M on both keyboards, its button, Escape; everything where it really is, the relief the right way round; a click, the list, the compass; it slides, comes closer; two fingers; nothing on anything else, in four sizes of window. The machines of the sand: by the craft, away from it, chosen, ridden. And the wheel, alone.

```bash
npm run test:gauges
```

The notches and the round: one goes with each bolt, they mend, the last are amber; what is brought is written, one's own side first; nothing on anything else, on foot, on a machine and in flight, in four windows. `mouse`, `ride`, `small`, `upright` or `thumb` runs one part.

```bash
npm run test:pace
```

The search for the right definition, on imaginary machines: fast, slow, held at thirty pictures per second, without a graphics card. Needs Node 22.18 or later.
