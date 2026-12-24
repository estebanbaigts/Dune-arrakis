# Research — DUNE · ARRAKIS

What was looked up before modelling, and what was kept. References guide the matter, the light and the physics. No shot, poster, costume, logo or model from the films is reproduced.

## Spice

**The question:** what does spice look like?

- **In the books**, hardly anything is said: the smell and the taste of cinnamon, a pale orange cloud around a Navigator, violet blotches on the sand where a spice blow erupted. Later books speak of a blue glow. ([Melange](https://en.wikipedia.org/wiki/Melange_(Dune)))
- **In the 2021 film**, spice is part of the sand: it tints it, and it glitters in the air. The interviews that turned up describe how the sand itself was filmed and simulated ([postPerspective](https://postperspective.com/vfx-a-conversation-with-dunes-visual-effects-team/), [AWN](https://www.awn.com/vfxworld/practical-and-digital-effects-expertly-join-forces-dune)). None explains how the spice was made.
- **The owner's reference**, a photo of a hand full of sand, settled it: pale sand, a copper heart, a golden ring around it, tiny glints.

**Measured on that photo** (linear light, compared with the red channel):

| Zone | Green / red | Blue / red | Brightness against the pale edge |
|---|---|---|---|
| copper heart | 0.49 | 0.18 | 0.75 |
| ring around it | 0.53 | 0.21 | 0.85 |
| pale edge | 0.63 | 0.31 | 1 |

**Kept for the model**
- Spice is a mixture, never a solid block: up to 86 % of coloured grains where it is densest, 2 to 5 % in ordinary sand.
- Wind-blown quartz is rounded, frosted, and sorted by size. Amber is broken resin: angular and clear. The contrast between the two makes the mixture readable.
- The wind carries grains in hops that stay close to the ground, and drops them where it slackens: behind the brink of the ripples.
- **Dropped:** a rosette of amber blades, inspired by desert roses. It looked like a flower, not like sand.

## Ornithopter

**The question:** is there a ready-made model good enough, that this project may use? If not, what should ours be?

**What exists** (searched in December 2026; read in search results, the pages themselves were out of reach):

| Model | What it is | Why it was not kept |
|---|---|---|
| Sketchfab: [lemonjuice162](https://sketchfab.com/3d-models/ornithopter-dune-2020-fb03d4aa0d42452fa8e8ea348b7ffce5), [jorafe](https://sketchfab.com/3d-models/atreides-ornithopter-dune-cf7ff8d98ed34258a041d5873291a3f2), [StormTown](https://sketchfab.com/3d-models/dune-2021-ornithopter-rigged-fan-made-a3ce0992a5a34c19ae891bde6695d1e6), [razzie_mbessai](https://sketchfab.com/3d-models/denis-villeneuve-dune-ornithopter-uv-rigged-2167c358e08143aa83f44c626e54c881) | the craft of the 2021 film, made by fans | the project copies no design from the films; a free licence on the file does not clear the design |
| [BlenderKit](https://www.blenderkit.com/asset-gallery-detail/22b280a9-e03a-423d-a114-8a41d9869033/), [ArtStation](https://www.artstation.com/marketplace/p/kkeXA/dune-ornithopter), CGTrader | the same craft, some of them paid | same reason; besides, CGTrader and BlenderKit forbid passing the file on, and this repository is public |
| [Flycatcher](https://sketchfab.com/3d-models/ornithopter-flycatcher-fantasy-plane-828eb683e95d412aa5da8e5b13699a67) (CC BY) | an original flying machine, 3 300 triangles | far too simple to be seen from close |
| [Yamahata's](https://sketchfab.com/3d-models/flying-machine-40bdbc05e69b464baca9fe547280e522), after Leonardo da Vinci | wood and canvas | non-commercial licence, another world |

So it is modelled here from scratch.

**What the sources say**
- The novel's craft beats its wings « in the manner of birds », has « delicate metal interleavings » that open and close, and jets for speed. (Excerpts quoted by [Technovelgy](http://www.technovelgy.com/ct/content.asp?Bnum=44) and [Lore Fortress](https://www.lorefortress.com/dune/ornithopter), not checked in the book.)
- The 2021 film gave it eight thin wings and a dragonfly's bearing. That design is theirs: ours must be told apart at a glance.
- **Dragonflies** beat their two pairs of wings against each other to hover and closer together to travel ([Journal of Fluid Mechanics](https://www.cambridge.org/core/journals/journal-of-fluid-mechanics/article/interplay-of-kinematics-and-aerodynamics-in-multiple-flight-modes-of-a-dragonfly/5FB083E29F543FD25D5B8DB50CEB2C57), [PMC2607445](https://pmc.ncbi.nlm.nih.gov/articles/PMC2607445)). The veins of their wings make long cells near the leading edge and small polygons towards the trailing edge ([Hoffmann 2018](https://pmc.ncbi.nlm.nih.gov/articles/PMC6176563)).
- **Helicopter rotor heads** carry a blade on three hinges: up and down, back and forth, and about its own length ([PolyU](https://www.polyu.edu.hk/aae/AAEVirtualLab/modules/helicopter-atlas/rotor.html)). The roots of our wings do the same.

**Kept for the model**
- A war machine of our own, half insect. The dragonfly gives the leaning thorax, the long jointed tail and the six legs. The hornet and the scorpion give the low head under a hard brow, the hunched back and the raised tail with its sting. Attack helicopters give the flat armoured glass, the plates that meet in sharp creases and the guns under the jaw.
- **Six wings, in three pairs a third of a beat apart.** One pair alone throws a craft up and down at every beat. Three pairs add up to a lift that hardly changes, like the three phases of an electric motor: this is why the hull does not shake while the wings are a blur.
- Between 13.5 and 18 beats per second. (A large dragonfly beats at about 30; the owner found the 3 beats per second of the first version far too slow.)
- The wings are driven for real: a motor turns a crank, a rod pushes an arm, and the arm swings the wing from 16 degrees below to 28 degrees above.
- The « interleavings » are metal leaves held between the veins. They shut on the way down, to bite the air, and open on the way up, to let it through.
- Six legs that fold like an insect's: thigh against the hull, shin back over the thigh, foot turned over the shin.
- Brushed military metal, dark: sheets of gunmetal that are smoked, oiled or burnt, each brushed in its own direction, with scratches, oil and faded markings. No bare plastic look, no neon.
- A start-up that is read and heard part by part: batteries, eyes, lights, pumps, locks, wings, igniters, jets, turbines, beat. Pictures and sounds are made from the same list of moments (`lib/startup.py`).
- **The sound** follows a video that the owner chose: « [Dune Ornithopter start // sound redesign](https://youtu.be/ZZlkkdBoKUs) » by ricoo_prod, a sound designer's own work. It is a reference, not a source: its layers, blows, whistles and rhythms were measured, then computed again (`lib/thopter_voice.py`). No sample of it is used, nor of the films.
- **Dropped:** the whole first version (four wings, a round head, 18 m), a first pair of legs like landing struts, an ivory livery, and a first sound made of pure notes, which rang like bells.

## Sandworm

**The question:** what do the sources say of it, and how can ours be told from the films'?

**What the sources say** (searched in December 2026; read in search results)
- **The mouth** is round, some eighty metres across, with crystal teeth curved like crysknives glinting around the rim ([Wikipedia](https://en.wikipedia.org/wiki/Sandworm_(Dune)), [Library of Congress](https://blogs.loc.gov/headlinesandheroes/2024/03/dunes-shai-hulud-and-other-sandworms/)). The teeth rasp rock and sand.
- **The body** is made of ring segments that tighten and slacken to go through the sand; each one « has a life of its own ». A hook lifts the edge of one, sand gets into the soft tissue under it, and the worm rolls away from it: this is how it is ridden ([Dune Wiki](https://dune.fandom.com/wiki/Maker_hooks)).
- **Its size** is given differently from one source to the next. The owner decided: ours is the greatest of them all, ten times the first plan.
- **Animals that swim in sand** make the ground around them loose, and move by a wave that runs from the head to the tail ([Georgia Tech](https://goldmanlab.gatech.edu/pages/publications/pdf/sharpePB_1478-3975_12_4_046009.pdf), [PMC2561000](https://pmc.ncbi.nlm.nih.gov/articles/PMC2561000)). Nothing was found on how the surface heaves above them: that part is ours.

**Kept for the model**
- Rings that overlap like the plates of a shell, free edge towards the tail. The hook of the novel has something to lift, and flesh is found under it.
- A head that shuts like a bud of stone: 32 scutes with flesh between them. The worm of the films opens in three petals, or shows a ring of fine baleen: ours does neither.
- Teeth of milky crystal in 18 circles, up to a hundred metres long at the rim, ten deep in the throat. They lie down when the mouth shuts.
- Nothing this large can hurry. It takes about twelve seconds to rise, and what it throws takes as long to come down: this is what tells its size.

## Spice harvester

**The question:** what do the sources say of it, is there a model that may be used, and what makes a machine this large believable?

**What the sources say** (searched in December 2026; read in search results)
- **What it is:** a mining machine, often 120 metres by 40, used on rich blows of melange. It is also called a crawler, for its bug-like body on tracks that move independently ([Glossary of Dune terminology](https://wikipedia.com/wiki/Ecaz), [Dune Wiki](https://dune.fandom.com/wiki/Spice_harvester)).
- **How it works:** a carrier brings it by air and takes it away when wormsign is seen; small ornithopters keep watch around it.
- Not confirmed by this search, and kept from memory of the novel: the snout like a funnel turned upside down, and the look of a beetle.

**Real machines, for the scale of the parts**

| Machine | Kept from it |
|---|---|
| NASA's crawler-transporter: 40 × 35 m, 2 721 t, eight belts of 57 shoes of nearly a tonne each, jacks that keep the platform level ([Wikipedia](https://en.wikipedia.org/wiki/Crawler-transporter), [NASA](https://www.nasa.gov/wp-content/uploads/2021/04/combined_crawler-transporters_fact_sheet_final.pdf)) | tracks in pairs under each corner, thick shoes, a hull that stays level on legs with rams |
| Bagger 293: 225 m long, 96 m high, 14 200 t, twelve tracks ([Wikipedia](https://en.wikipedia.org/wiki/Bagger_293), [Equipment World](https://www.equipmentworld.com/construction-equipment/heavy-equipment/excavators/article/15736194/worlds-largest-land-vehicle-is-an-excavator-called-bagger-293)) | a digging head held by a truss and cables; railings, ladders and lamps everywhere, which tell the size |

**Ready-made models:** the good ones copy the films or the games ([Sketchfab](https://sketchfab.com/3d-models/spice-harvester-of-arrakis-from-dune-e231fa6267a14893bf036e515ac82a18), [CGTrader](https://www.cgtrader.com/3d-print-models/miniatures/sci-fi/dune-2-spice-harvester), [TurboSquid](https://www.turbosquid.com/es/3d-models/3d-scifi-desert-harvester-model-2322285)). It is modelled here from scratch.

**Kept for the model**
- A war beetle on tracks, from the same army as the ornithopter: the same dark brushed metal, hard brows, amber eyes. The weevil gives the long snout, the rhinoceros beetle the horn, the stag beetle the mandibles.
- **Every part has a job.** The mandibles are chainsaws that sweep the spice in front of the bell; the toothed crown of the bell turns and loosens the sand; the jointed trunk swallows it; cyclones on the back sort the spice; the sand that is left leaves by six funnels at the stern, as a plume.
- The horn is a crane: its cables hold the trunk, which would otherwise break under its own weight.
- Three arches on the back, for the carrier to lift it by.
- Six legs on six pairs of tracks: each one follows the ground, so that the shell stays level.
