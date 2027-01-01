import * as THREE from 'three';
import { Armoury } from '../arms/Arm';
import { Arms } from '../arms/Arms';
import { Litter } from '../arms/Litter';
import { KINDS } from '../arms/kinds';
import { Daylight, FIRST } from '../lighting/Daylight';
import { DAY, fromClock, Heavens, shareOf } from '../lighting/Heavens';
import { Lamps, LIGHTS } from '../lighting/Lamps';
import { Clouds } from '../weather/Clouds';
import { Front } from '../weather/Front';
import { Weather } from '../weather/Weather';
import { Stars } from '../lighting/Stars';
import { Shades } from '../lighting/Shades';
import { Desert } from '../world/Desert';
import { Land } from '../world/Land';
import type { Relief } from '../world/Relief';
import { SandDetail } from '../world/SandDetail';
import { RockDetail } from '../world/RockDetail';
import { Craft, onSand } from '../craft/Craft';
import { Harvester } from '../harvester/Harvester';
import { Fleet, HARBOUR } from '../ships/Fleet';
import { Gust } from '../ships/Gust';
import type { Haul } from '../ships/Haul';
import type { Skimmer } from '../ships/Skimmer';
import { Plume } from '../harvester/Plume';
import { CANNONS } from '../rides/Cannon';
import { Garage, type Machine } from '../rides/Garage';
import { harvesterOnSand } from '../harvester/Rows';
import { Stones } from '../objects/Stones';
import { Site } from '../sietch/Site';
import { Close } from '../spice/Close';
import { Pit } from '../spice/Pit';
import { Geyser } from '../spice/Geyser';
import { Pocket } from '../spice/Pocket';
import { Soil } from '../spice/Soil';
import { Bolts } from '../particles/Bolts';
import { Crests } from '../particles/Crests';
import { Dust } from '../particles/Dust';
import { Rush } from '../particles/Rush';
import { Spume } from '../particles/Spume';
import { Shiver } from '../particles/Shiver';
import { Spray } from '../particles/Spray';
import { Storm } from '../particles/Storm';
import { Gouffre, type Link } from '../gouffre/Gouffre';
import { loadHeight, pixels } from '../world/paint';
import { gouffreOnSand } from '../gouffre/onSand';
import { skyFragment, skyVertex } from '../shaders/sky.glsl';
import { ArrivalScene, BLENDER_SUN, SUN_AZIMUTH } from '../scenes/arrival';
import { heart, OrnithopterScene } from '../scenes/ornithopter';
import { Atlas } from '../planet/Atlas';
import { Curtain } from './Curtain';
import { Pace } from './Pace';
import { Post } from './Post';
import { Temporal, type Body } from './Temporal';
import { Timer } from './Timer';
import { ahead, picture, prepare } from './files';
import { gently } from './gently';
import { flags } from '../../content/flags';
import { Guns } from '../play/Guns';
import { Harm } from '../play/Harm';
import type { Gather } from '../play/Gather';
import { bearings, over, places, type Goal } from '../play/Bearings';
import { Journey } from '../play/Journey';
import { Cast } from '../company/Cast';
import { Company, type Mark } from '../company/Company';
import { LIGHT } from '../company/Mirror';
import type { Camp } from '../../content/camps';
import type { Look } from '../../content/looks';
import { LANDINGS, type Region } from '../../content/regions';
import { Solids } from '../play/Solids';
import { nothing, type Wish } from '../play/Controls';

export interface ExperienceState {
  /** the place along the journey, counted in scenes, smoothed: 0 the arrival .. 1 the pass .. 2 the ornithopter */
  progress: number;
  /** sunrise of the opening: 0 night .. 1 done */
  dawn: number;
  /** 0 the guided visit .. 1 the visitor is on their own */
  free: number;
}

export interface Diagnostics {
  ready: boolean;
  complete: boolean;
  frames: number;
  frameMs: number;
  /** time between two pictures this machine is held at, ms */
  rhythm: number;
  /** work of the graphics card for a picture, ms, 0 where the browser does not tell; work of the processor */
  gpuMs: number;
  cpuMs: number;
  drawCalls: number;
  triangles: number;
  resolution: [number, number];
  scale: number;
  gpu: string;
  /** with ?stats: what each part of a picture costs the graphics card, ms */
  parts: Record<string, number>;
}

/** Any picture of the desert: where the eye is, what it looks at, degrees, azimuth and height of the sun. */
export interface Stage {
  eye: [number, number, number];
  at: [number, number, number];
  fov: number;
  sun: [number, number];
  exposure?: number;
  time?: number;
}

/** Pixels of desert drawn per picture before the machine has proved it can do more. */
const BUDGET = { desktop: 2.6e6, phone: 1.1e6 };
/** Definition of the finished picture, whatever the screen. */
const FINEST = { desktop: 6.4e6, phone: 2.9e6 };
/** Points along a side of the relief on which the stones, the camera and the long shadows rely. */
const POINTS = 1024;
/**
 * The ornithopter stands behind the dunes until the camera goes through the
 * gate, at 0.6 of the first scene. As long as it is not there the visit waits
 * just before: it is never seen to appear.
 */
const HIDDEN = 0.56;
/** Without it, the visit ends on the pass. */
const PASS = 1;
/** Seconds the ornithopter leaves to what comes before it: on a lost connection it does not wait for ever. */
const POLITE = 12;
/** Seconds one waits, above a region, for what stands there. */
const PATIENCE = 8;
/** One shows the others a place no farther than this, metres. */
const AIMS = 3000;
/** Scenes per second at most: a wild scroll, or a long wait that ends, does not throw the camera across the desert. */
const HASTE = 0.45;

/** Puffs of sand and smoke that bolts throw up, all of them at once. */
const PUFFS = { computer: 180, phone: 70 } as const;

/** Where the guns point in the picture, 0..1; null: nowhere one sees. */
export interface Aimed {
  x: number;
  y: number;
}

/** Draws something in a picture nobody sees; `flies`: over the desert, not in it. */
type Show = (part: THREE.Object3D, flies?: boolean) => void;
const NOBODY: Link[] = [];
/** Farther than this from the eye, metres, nobody sees what falls out of the guns of a machine; along the barrel. */
const CASES = 60;
const SIDEWAYS = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

/** Something to do once: asked for again it gives the same answer, unless it failed. */
function once<T>(work: () => Promise<T>) {
  let done: Promise<T> | null = null;
  return () =>
    (done ??= work().catch((e: unknown) => {
      done = null;
      throw e;
    }));
}

/** The film is open that long at each picture, seconds: what goes by leaves a trace of it. */
const SHUTTER = 1 / 48;
/** Where the lamp of a craft is, in its own axes, metres, and how much it looks down; those of the machines: how high, how far ahead. */
const BEAM = { up: -0.55, ahead: 5.1, dips: 0.24, low: 0.012, lame: [0.82, 1.7], rafale: [1.25, 2.6] } as const;
/** The floods of the harvester, one for each side: where, and which way they look, in its axes. */
const FLOODS = [[0, 21, 40, 0, -0.42, 0.9], [18, 17, 4, 0.75, -0.65, 0.1], [-18, 17, 4, -0.75, -0.65, 0.1], [0, 13, -43, 0, -0.42, -0.9]] as const;
/** Those of the Enclume, the same way: over its gangway, on its sides, behind it; the light of a ray: under its nose; what burns under each: where. */
const HULLS = [[0, 21, 19, 0, -0.62, 0.78], [9, 21, -2, 0.62, -0.78, 0], [-9, 21, -2, -0.62, -0.78, 0], [0, 21, -18, 0, -0.62, -0.78]] as const;
const NOSE = { up: -0.25, ahead: 2.9, dips: 0.2 } as const;
const UNDER = { up: 5, ahead: 0 } as const;
/** The sun is that far from where the shadows have it, radians: it is another hour. */
const LEAPS = 0.15;
/** A ray brought down burns for so many seconds, then only smokes. */
const BURNT = 24;
/** How much faster steps and furrows are gone in a strong wind. */
const CLOSES = 3;
/** What one sees of the wind grows no more from there on: the rest is the sandstorm's own. */
const STRONGEST = 1.4;
/** Nothing of a sandstorm flies that close to an eye that is between walls, metres: in the court of the rock, in its hall, in the hold of the Enclume. */
const SPARED = { court: 140, hall: 4000, hold: 42 } as const;
/** One starts to play: seconds the light takes to go from that of the visit to that of the hour. */
const GOES_BY = 6;

/**
 * The world of Arrakis: one scene, one camera, one clock. Everything drawn is
 * a pure function of (scroll, sunrise, time), so the visitor can go back and
 * forth, or land anywhere, and always find the same picture.
 */
export class Experience {
  readonly state: ExperienceState = { progress: 0, dawn: 0, free: 0 };
  /** where the scroll wants to go, in scenes; the state follows smoothly */
  goal = 0;
  onFrame: ((s: ExperienceState) => void) | null = null;
  /** where the interface writes over the picture, one rectangle of the window per letter */
  places: (() => DOMRect[]) | null = null;
  /** is the picture dark behind each of these places? */
  onTone: ((dark: readonly boolean[]) => void) | null = null;
  private reading = false;
  /** what the flying sand passes in front of */
  private readonly behind = { uBehind: { value: null as THREE.Texture | null }, uVeilTexel: { value: new THREE.Vector2(1, 1) } };
  private drawn = false;
  private frame = '';
  private again = false;
  private read = 0;
  private readonly dark: boolean[] = [];
  readonly diagnostics: Diagnostics = {
    ready: false, complete: false, frames: 0, frameMs: 0, rhythm: 0, gpuMs: 0, cpuMs: 0, drawCalls: 0, triangles: 0, resolution: [0, 0], scale: 1, gpu: '', parts: {},
  };

  private readonly renderer: THREE.WebGLRenderer;
  /** what stands, and what flies over it */
  private readonly solid = new THREE.Scene();
  private readonly air = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(44, 1.6, 0.25, 160000);
  private readonly post: Post;
  private readonly temporal = new Temporal();
  private readonly phone: boolean;
  private light!: Daylight;
  private relief!: Relief;
  private detail!: SandDetail;
  private rock!: RockDetail;
  desert!: Desert;
  private stones!: Stones;
  private crests!: Crests;
  private arrival?: ArrivalScene;
  private second!: OrnithopterScene;
  private sky!: THREE.Mesh;
  private shared!: Record<string, THREE.IUniform>;
  /** what the sand knows of the craft */
  private readonly print = onSand();
  craft: Craft | null = null;
  /** what lives under the sand, and what the sand knows of it */
  private readonly trace = gouffreOnSand();
  private readonly dug = harvesterOnSand();
  private readonly spilt = Pocket.onSand();
  /** where one digs in the sand: how far the ground makes room for it */
  private readonly dent = { uPit: { value: new THREE.Vector4(0, 0, 0, 0) } };
  gouffre: Gouffre | null = null;
  storm: Storm | null = null;
  /** what digs the spice; and the hour it works by, seconds since the first day: the same for everyone */
  harvester: Harvester | null = null;
  /** the sand it throws in the air */
  plume: Plume | null = null;
  /** what one sees on one's knees */
  close: Close | null = null;
  /** the spice that bursts out of the sand, and where */
  pocket: Pocket | null = null;
  geyser: Geyser | null = null;
  /** the rock the Fremen live in */
  site: Site | null = null;
  /** nothing but that was drawn last */
  private knelt = false;
  private sifted = 0;
  hour = () => Date.now() / 1000;
  /** the sun, the moon and the stars */
  private readonly heavens = new Heavens({ elevation: FIRST.sun, azimuth: SUN_AZIMUTH });
  private stars: Stars | null = null;
  /** the weather, and the clouds it brings */
  readonly weather = new Weather();
  readonly clouds = new Clouds();
  /** those of the machines, the shots, what burns */
  private lamps!: Lamps;
  /** the hour it is over the desert, a share of a day since midnight; null: the one of the clock (tests set it) */
  daytime: number | null = null;
  /** seconds the desert is ahead of the clock: someone asked for another hour */
  private readonly ahead = flags.hour === null ? 0 : fromClock(flags.hour) * DAY.lasts - (this.hour() % DAY.lasts);
  /** one comes from the light of the visit: how far it still is from that of the hour, a share of a day; how far one is on the way */
  private readonly late = { from: 0, share: 1 };
  private readonly bodies: Body[] = [];
  private toiled = -1;
  /** the harvester is there */
  private working = false;
  private dust: Dust | null = null;
  private rush: Rush | null = null;
  private spume: Spume | null = null;
  private front: Front | null = null;
  private shiver: Shiver | null = null;
  private readonly spot = new THREE.Vector3();
  /** how far the eye goes while a shutter is open, metres */
  private readonly flow = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  /** what comes after the first picture, and the ornithopter after it */
  private rest: () => Promise<unknown> = () => Promise.resolve();
  private coming: Promise<void> | null = null;
  /** what is changed out of sight */
  private readonly curtain = new Curtain();
  /** the craft being shown to the graphics card, piece by piece */
  private rehearsal: { next: Iterator<void>; done: () => void } | null = null;
  /** how far the visit may go: up to the gate until the craft is there, or lost */
  private limit = HIDDEN;
  private stage: Stage | null = null;
  /** the visitor on their own: where they are and what they do */
  journey: Journey | null = null;
  /** the planet from space; nothing else is drawn while one looks at it */
  atlas: Atlas | null = null;
  charted = false;
  /** those who share the desert */
  company: Company | null = null;
  /** the last time one asked to see oneself, or not to */
  private asked: object | null = null;
  playing = false;
  /** where one chose to go, on the map */
  toward: Goal | null = null;
  /** everything stops but the wind */
  paused = false;
  /** what the visitor asks for; read once per picture */
  hands: ((dt: number) => Wish) | null = null;
  onJourney: ((journey: Journey, dt: number) => void) | null = null;
  private stirred = -1;
  private moved = 0;
  private readonly pace = new Pace(1);
  private readonly timer: Timer;
  /** size of a finished pixel in a drawn one: how much finer than itself each picture must be */
  private readonly sharp = { value: 1 };
  private last = 0;
  private clock = 0;
  private running = false;
  private still = false;
  /** nothing but the sand and the sky */
  private bare = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the final pass writes display values
    this.renderer.info.autoReset = false;
    this.phone = Math.min(innerWidth, innerHeight) < 600 || matchMedia('(pointer: coarse)').matches;
    this.renderer.setClearColor(0x000000, 0);
    this.post = this.phone ? new Post(5, 6) : new Post(6, 9);
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    this.diagnostics.gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.timer = new Timer(gl as WebGL2RenderingContext, flags.stats);
    this.diagnostics.parts = this.timer.parts;
    // no graphics card at all: do not make the visitor wait for the search
    if (/swiftshader|llvmpipe|software|basic render/i.test(this.diagnostics.gpu)) this.pace.share = 0.5;
    this.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.listen();
  }

  /** The beat of the screen: sixty pictures per second for most, twice as many for some. */
  private listen() {
    const at: number[] = [];
    const next = (now: number) => {
      at.push(now);
      if (at.length < 50) return void requestAnimationFrame(next);
      const gaps = at.slice(1).map((t, i) => t - at[i]).sort((a, b) => a - b);
      this.pace.screen(gaps[Math.floor(gaps.length * 0.35)]);
    };
    requestAnimationFrame(next);
  }

  /** Everything the opening picture needs. `onProgress` goes from 0 to 1. */
  async load(onProgress: (share: number) => void) {
    const base = `${import.meta.env.BASE_URL}assets`;
    onProgress(0.03);
    // the downloads count for nearly all of the wait; without packs, the steps of the work tell where we are
    const followed = prepare(this.phone ? 'phone' : 'computer', (share) => onProgress(0.03 + 0.93 * share));
    const step = followed ? () => {} : onProgress;
    const { renderer, phone } = this;
    const [light, land, skyView] = await Promise.all([
      Daylight.load(`${base}/light`),
      Land.load(`${base}/light`, renderer, phone),
      picture(`${base}/light/sky_view.png`),
    ]);
    this.light = light;
    this.relief = land.erg.relief(POINTS, land.radius);
    const shades = new Shades(land, this.relief, phone ? 256 : 512);
    step(0.4);
    this.lamps = new Lamps({ ...this.behind, ...this.weather.uniforms }, phone);
    const shared: Record<string, THREE.IUniform> = (this.shared = {
      ...this.lamps.uniforms,
      ...light.uniforms,
      ...land.uniforms,
      ...shades.uniforms,
      uSkyView: { value: skyView },
      uHeights: { value: this.relief.texture },
      /** east, south, radius: around the craft the wind of its wings leaves no long ripples */
      uCalm: { value: new THREE.Vector3() },
      ...this.clouds.uniforms,
      ...this.weather.uniforms,
      ...this.behind,
      uSharp: this.sharp,
      uTurn: this.temporal.turn,
    });
    const fine = Math.min(phone ? 8 : 12, renderer.capabilities.getMaxAnisotropy());
    [this.detail, this.rock] = await Promise.all([
      SandDetail.load(`${base}/textures/sand`, renderer, SUN_AZIMUTH, fine),
      RockDetail.load(`${base}/textures/rock`, renderer, fine),
    ]);
    Object.assign(shared, this.detail.uniforms, this.rock.uniforms);
    step(0.6);
    this.stones = await Stones.load(`${base}/models/letters`, shared, phone ? 1024 : 2048);
    Object.assign(shared, this.stones.shadowUniforms, this.print, this.trace, this.dug, this.spilt, this.dent);
    this.desert = await Desert.load(base, renderer, land, shades, shared, phone);
    step(0.8);
    this.post.uniforms.uLut.value = light.lut;
    this.post.uniforms.uLutRange.value.copy(light.lutRange);

    this.crests = new Crests(shared);
    this.arrival = new ArrivalScene(this.relief);
    this.second = new OrnithopterScene(land);
    this.resize();
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.sky = new THREE.Mesh(
      triangle,
      new THREE.ShaderMaterial({ uniforms: shared, vertexShader: skyVertex, fragmentShader: skyFragment, defines: { STEPS: phone ? 9 : 16 }, depthWrite: false, depthFunc: THREE.LessEqualDepth }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 5; // after the ground: saves fill
    this.stars = new Stars(shared, phone ? 1300 : 2600);
    Object.assign((this.sky.material as THREE.ShaderMaterial).uniforms, this.stars.uniforms);
    this.solid.add(this.desert.solid, this.stones.group, this.sky, this.stars.points);
    this.air.add(this.desert.drift.group, this.crests.mesh, this.lamps.mesh);

    this.draw(0);
    this.diagnostics.ready = true;
    onProgress(1);
    const arrived = () => {
      this.temporal.touch();
      this.pace.hold(12);
    };
    const near = once(() => this.stones.refine().then(arrived));
    const far = once(() => this.desert.horizon(base).then(arrived));
    this.rest = () =>
      Promise.all([near(), far()]).then(() => {
        this.diagnostics.complete = true;
      });
    this.rest().catch(() => undefined); // whoever waits for it will be told
  }

  /** The ornithopter: brought once the visit has everything else, and set down in the desert without a sound. */
  bring(onShare: (share: number) => void = () => {}) {
    return (this.coming ??= this.fetch(onShare).catch((e: unknown) => {
      this.coming = null; // may be asked for again
      this.limit = PASS; // the visit goes on without it
      throw e;
    }));
  }

  private async fetch(onShare: (share: number) => void) {
    await Promise.race([this.rest().catch(() => undefined), new Promise((go) => setTimeout(go, 1000 * POLITE))]);
    const base = `${import.meta.env.BASE_URL}assets`;
    const followed = ahead('play', (share) => onShare(0.9 * share));
    const { renderer, camera, shared } = this;
    const { land } = this.desert;
    const craft = await Craft.load(`${base}/models/martinet`, renderer, shared, this.print, this.phone);
    if (!followed) onShare(0.9);
    this.clouds.prepare(renderer, this.desert.shades, craft.grain);
    const dust = new Dust(shared, land, this.phone);
    const rush = new Rush(shared, this.phone);
    const spume = new Spume(shared, land, this.phone);
    const front = new Front(shared, this.phone);
    const shiver = new Shiver(shared, this.phone);
    const bolts = new Bolts(shared, this.phone);
    bolts.onLight = this.lamps.flash;
    const smoke = new Dust(shared, land, this.phone, this.phone ? PUFFS.phone : PUFFS.computer);
    smoke.mesh.renderOrder++;
    // the shaders are prepared apart, while the visit goes on
    await Promise.all([craft.compile(renderer, camera, this.solid), ...[dust.mesh, rush.group, spume.mesh, front.mesh, shiver.mesh, bolts.mesh].map((o) => renderer.compileAsync(o, camera, this.air))]);
    const solids = await Solids.of(this.stones);
    const journey = new Journey(craft, land, solids);
    journey.calm = this.still;
    journey.arm(new Guns(bolts, smoke, land, solids, this.phone));
    const eye = new THREE.PerspectiveCamera(50, camera.aspect, camera.near, camera.far);
    journey.preview(eye);
    await this.rehearse(eye, (show) => this.wake(craft, [dust.mesh, shiver.mesh, bolts.mesh, ...rush.group.children], show));
    // already past the gate: it had been lost, and is set down while the eyes are shut
    if (this.running && this.state.progress > HIDDEN) await this.curtain.fall();
    this.craft = craft;
    this.dust = dust;
    this.rush = rush;
    this.spume = spume;
    this.front = front;
    this.shiver = shiver;
    this.journey = journey;
    journey.weather = this.weather;
    const lit = { ...shared, uMirror: { value: craft.around } };
    this.company = new Company(craft, land, lit, new Cast(`${base}/models/fremen`, renderer, camera, this.solid, lit, this.phone));
    this.fight(journey, this.company);
    this.company.tally = journey.tally;
    const { company } = this;
    journey.walker.others = (at, speed, wants) => company.bump(at, speed, wants);
    journey.hulls = (near, long, wide) => company.hulls(near, long, wide);
    journey.spread = () => company.spread();
    journey.crowds = (x, z, far) => company.crowds(x, z, far);
    this.solid.add(craft.group, this.company.solid);
    this.air.add(dust.mesh, smoke.mesh, bolts.mesh, shiver.mesh, rush.group, spume.mesh, front.mesh, this.company.air);
    this.limit = Infinity;
    this.pace.hold(20);
    onShare(1);
    this.populate(); // will be asked for again
  }

  /** The Gouffre, the arms, the machines one rides, the two ships, then the harvester, then the spice from very near, then the sietch. */
  private populate() {
    const lost = (e: unknown) => console.warn(e);
    void this.haunt().catch(lost).then(this.equip).catch(lost).then(this.supply).catch(lost).then(this.moor).catch(lost).then(this.toil).catch(lost).then(this.sift).catch(lost).then(this.settle).catch(lost);
  }

  /** One shoots, and is shot at. */
  private fight(journey: Journey, company: Company) {
    const guns = journey.guns!;
    guns.targets = () => company.targets();
    guns.onHit = ({ id, friend }, what, worth) => {
      company.strike(id, what, worth);
      if (worth !== 1 && journey.arms) journey.arms.struck = 0;
      if (friend && journey.harm.betray()) guns.blocked = Harm.blocked;
    };
    company.onDrop = (at, id) => guns.drops(at, id);
    company.onShots = (id, count, way) => guns.volley(id, count, way);
    company.onHit = (craft, body, by) => this.paused || journey.hit(craft, body, by); // whoever stopped the game is left alone
  }

  /** What lives under the sand comes last: one may be flying already. Without it, nothing answers the noise one makes. */
  private readonly haunt = once(async () => {
    const { renderer, camera, shared, trace, phone } = this;
    const { land } = this.desert;
    const { craft, journey } = this;
    ahead('deep', () => {});
    const base = `${import.meta.env.BASE_URL}assets/models/gouffre`;
    const [gouffre, whirl, banks] = await Promise.all([
      Gouffre.load(base, shared, trace, craft!.around, (x, z) => land.height(x, z), phone),
      loadHeight(`${base}/whirl.webp`),
      loadHeight(`${base}/banks.webp`),
    ]);
    this.detail.whirl(whirl, banks);
    land.heave.whirl.learn(gouffre.sand, pixels(banks), (banks.image as { width: number }).width);
    whirl.dispose();
    banks.dispose();
    const storm = new Storm(renderer, shared, land, phone);
    await gently(storm.volutes.bake());
    await Promise.all([gouffre.compile(renderer, camera, this.solid), renderer.compileAsync(storm.mesh, camera, this.air)]);
    await this.rehearse(camera.clone(), (show) => this.raise(gouffre, storm, show));
    this.gouffre = gouffre;
    this.storm = storm;
    this.solid.add(gouffre.group);
    this.air.add(storm.mesh);
    trace.uCloud.value = storm.cloud;
    trace.uCloudMore.value = storm.veil;
    journey!.haunt(gouffre, storm);
    journey!.hunt!.bond = this.company!.bond;
  });

  /** What one may carry on foot: the three arms, made here. */
  private readonly equip = once(async () => {
    const { renderer, camera, phone } = this;
    const [journey, company] = [this.journey!, this.company!];
    const armoury = await Armoury.open(phone);
    const { figure } = company.own;
    company.equip(armoury);
    const arm = figure.arm!;
    const litter = new Litter(arm.material.uniforms, this.desert.land, phone);
    await Promise.all([...[arm.group, litter.group].map((o) => renderer.compileAsync(o, camera, this.solid)), this.journey!.guns!.ready(renderer, camera)]);
    await this.rehearse(camera.clone(), function* (show): Generator<void> {
      for (const kind of KINDS) for (const away of [0, 99]) {
        arm.show(kind, away);
        arm.group.visible = true;
        show(arm.group);
        yield;
      }
      arm.hide();
      show(litter.group);
      yield;
    });
    armoury.litter = this.litter = litter;
    this.solid.add(litter.group);
    litter.clear();
    const arms = new Arms(journey.guns!, () => company.targets());
    journey.muzzle = () => (company.own.armed ? arm.muzzle(this.spat) : null);
    arms.muzzle = (id, target) => company.guests.get(id)?.muzzle(target) ?? false;
    company.onArms = (id, kind, count, way) => arms.volley(id, kind, count, way);
    litter.onFalls = (what, at) => arms.onFalls?.(what, journey.guns!.heard(at));
    journey.bear(arms);
    this.onArms?.(arms);
  });
  private litter: Litter | null = null;
  private readonly spat = new THREE.Vector3();
  /** the arms are there */
  onArms: ((arms: Arms) => void) | null = null;

  /** The two machines of the sand one may ride. They are set down beside the craft while nobody looks there. */
  private readonly supply = once(async () => {
    const { renderer, camera, shared, phone, craft, journey, light } = this;
    ahead('rides', () => {});
    const { uCraftShadow, uCraftMatrix, uCraftSoft, uCraftAt } = craft!.shadow;
    const lit = { ...shared, uMirror: { value: craft!.around }, uHullShadow: uCraftShadow, uHullMatrix: uCraftMatrix, uHullSoft: uCraftSoft, uHullAt: uCraftAt };
    const garage = await Garage.load(`${import.meta.env.BASE_URL}assets/models/rides`, lit, this.desert.land, journey!.solids, phone);
    await garage.compile(renderer, camera, this.solid, this.air);
    await renderer.compileAsync(this.desert.carve(phone).group, camera, this.solid);
    await this.rehearse(camera.clone(), (show) => garage.rehearse(renderer, light.uniforms.uSunDir.value, camera.position, show));
    this.solid.add(garage.solid);
    const spray = new Spray(shared, this.desert.land, phone);
    await renderer.compileAsync(spray.group, camera, this.air);
    this.air.add(garage.air, spray.group);
    this.spray = spray;
    this.garage = garage;
    this.charge(journey!.guns!, spray);
  });

  /** What the guns of the machines throw: the case of each round, by the side it is on; what their blast and their rounds lift; the holes those leave. */
  private charge(guns: Guns, spray: Spray) {
    const [at, goes, q] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Quaternion()];
    const some = THREE.MathUtils.randFloat;
    guns.onRound = ({ kind, drive, ride }, side, mouth, way) => {
      const { v, turn } = drive;
      const speed = [v * Math.sin(turn), v * Math.cos(turn)] as const;
      const { land } = this.desert;
      spray.blast(mouth, way, mouth.y - land.height(mouth.x, mouth.z, mouth.y), speed, this.journey!.eye);
      if (!this.litter || mouth.distanceTo(this.journey!.eye) > CASES) return;
      const { out, up, from } = CANNONS[kind];
      ride.carried(side * (out + 0.045), up + 0.01, from - 0.3, at);
      goes.set(side * some(1.5, 2.6), some(1.3, 2.4), some(-0.7, 0.2)).setLength(some(2.2, 3.3)).applyQuaternion(ride.group.quaternion);
      goes.x += speed[0];
      goes.z += speed[1];
      this.litter.shell(kind, at, goes, q.copy(ride.group.quaternion).multiply(SIDEWAYS));
    };
    guns.onPit = (where, way) => {
      spray.struck(where, way, this.journey!.eye);
      this.desert.furrows?.pit(where.x, where.z, where.y, some(0.1, 0.15), some(0.05, 0.075));
    };
  }
  garage: Garage | null = null;
  private spray: Spray | null = null;

  /** The Enclume and the two rays on its deck. They are there once nobody looks. */
  private readonly moor = once(async () => {
    const { renderer, camera, shared, phone, craft, journey, light } = this;
    ahead('ships', () => {});
    const lit = { ...shared, uMirror: { value: craft!.around } };
    const fleet = await Fleet.load(`${import.meta.env.BASE_URL}assets/models/ships`, lit, this.desert.land, journey!.solids, phone);
    await fleet.compile(renderer, camera, this.solid, this.air);
    await this.rehearse(camera.clone(), (show) => fleet.rehearse(renderer, light.uniforms.uSunDir.value, camera.position, show));
    const gust = new Gust(shared, this.desert.land, phone, fleet);
    await renderer.compileAsync(gust.group, camera, this.air);
    this.solid.add(fleet.solid);
    this.air.add(fleet.air, gust.group);
    this.gust = gust;
    this.fleet = fleet;
    this.company!.share(fleet);
    this.launch(fleet, journey!.guns!);
  });
  fleet: Fleet | null = null;
  private gust: Gust | null = null;

  /** What the guns of the ships shoot, what their sting strikes; `who`: whoever holds that helm, 0: oneself. */
  private launch({ haul, skimmers, convoy }: Fleet, guns: Guns) {
    const journey = this.journey!;
    const going = new THREE.Vector3();
    const goes = ({ turn, v }: { turn: number; v: number }) => going.set(Math.sin(turn) * v, 0, Math.cos(turn) * v);
    const who = (one: Haul | Skimmer) => (journey.fleet?.at === one ? 0 : convoy.leader(one) || -1);
    haul.onShot = (_, at, way) => {
      guns.broadside(who(haul), 'anvil', at, way, goes(haul));
      if (!who(haul)) journey.tremor.shot(at, 0);
    };
    for (const s of skimmers) {
      s.onShot = (at, way) => {
        guns.broadside(who(s), 'ray', at, way, goes(s));
        if (!who(s)) journey.tremor.shot(s.at, s.high);
      };
      s.onSting = (from, to) => guns.sting(who(s), from, to);
    }
  }

  /** What digs the spice, three kilometres away: after all the rest. Without it the plain is empty. */
  private readonly toil = once(async () => {
    const { renderer, camera, shared, phone } = this;
    const { craft, journey } = this;
    ahead('toil', () => {});
    // asked for again, only what is missing comes
    if (!this.harvester) {
      const harvester = await Harvester.load(`${import.meta.env.BASE_URL}assets/models/harvester`, shared, craft!.around, craft!.grain, this.desert.land, phone);
      harvester.step(this.hour(), camera.position);
      await harvester.compile(renderer, camera, this.solid, this.air);
      await this.rehearse(camera.clone(), (show) => harvester.rehearse(renderer, this.light.uniforms.uSunDir.value, camera.position, show));
      await journey!.meet(harvester);
      this.solid.add(harvester.group);
      this.air.add(harvester.shade.mesh);
      this.harvester = harvester;
    }
    const plume = await Plume.load(`${import.meta.env.BASE_URL}assets/models/harvester`, shared, phone);
    await plume.compile(renderer, camera, this.air);
    await this.rehearse(camera.clone(), () => plume.bake(renderer));
    this.air.add(plume.mesh);
    this.plume = plume;
  });

  /** The spice, grain by grain, and where there is some: until then nobody kneels. */
  private readonly sift = once(async () => {
    const { renderer, journey, desert } = this;
    ahead('grains', () => {});
    const close = await Close.load(`${import.meta.env.BASE_URL}assets/models/spice`, this.detail.height, this.craft!.around, this.phone);
    await close.compile(renderer);
    await this.rehearse(this.camera, () => close.rehearse(renderer, this.light));
    const pit = new Pit(this.dent.uPit, desert.pit, this.phone);
    await renderer.compileAsync(pit.mesh, this.camera, this.solid);
    this.solid.add(pit.mesh);
    journey!.gather.pit = pit;
    const { uPitOf, uPitWide } = pit.mesh.material.uniforms;
    const prints = desert.keep({ uPitOf, uPitWide }, this.phone);
    await renderer.compileAsync(prints.group, this.camera, this.solid);
    const soil = new Soil(desert.masks, desert.land.uniforms.uErgExtent.value);
    this.close = close;
    const pocket = new Pocket(desert.land);
    pocket.step(this.hour());
    const { gather } = journey!;
    gather.soil = (x, z) => Math.max(soil.at(x, z, this.harvester ? this.harvester.post.along : null), pocket.shareAt(x, z));
    // what is in a pocket is shared; the plain of the harvester has more than anyone can take
    gather.onTake = (grams, x, z) => (pocket.holds(x, z) ? pocket.take(grams) : soil.at(x, z) > 0 ? grams : 0);
    this.pocket = journey!.pocket = this.company!.pocket = pocket;
    if (!this.storm) return;
    const geyser = new Geyser(renderer, this.shared, desert.land, this.phone, this.storm.volutes);
    await renderer.compileAsync(geyser.storm.mesh, this.camera, this.air);
    this.air.add(geyser.storm.mesh);
    this.geyser = geyser;
  });

  /** The sietch, last of all: it is far behind the dunes. */
  private readonly settle = once(async () => {
    const { renderer, camera, shared, desert, journey, phone } = this;
    ahead('sietch', () => {});
    const site = await Site.load(`${import.meta.env.BASE_URL}assets`, shared, renderer, desert, this.relief, journey!.solids, phone);
    const { sietch } = site;
    await renderer.compileAsync(sietch.root, camera, this.solid);
    if (site.trodden) await renderer.compileAsync(site.trodden, camera, this.solid);
    if (site.carved) await renderer.compileAsync(site.carved, camera, this.solid);
    await this.rehearse(camera.clone(), (show) => site.rehearse(renderer, this.light.uniforms.uSunDir.value, show));
    await journey!.solids.settle(site);
    this.solid.add(sietch.root);
    this.company!.light = site.light;
    journey!.enter(site);
    this.site = site;
    journey!.folk = this.company!.inhabit(site, this.still);
  });

  /** It stands there for those who play. Nobody sees it appear: it waits until one looks elsewhere. */
  private stand() {
    const { site, camera } = this;
    if (!site || this.stage || site.on === this.playing) return;
    if (this.playing && this.running && (this.journey!.mode === 'arriving' || site.seen(camera))) return;
    site.set(this.playing, this.renderer, this.desert.shades);
    this.temporal.reset();
  }

  /**
   * The first time it draws something, a graphics card stops for a moment. So
   * what comes is shown to it beforehand, a piece at a time, in pictures nobody
   * sees, and while nothing moves on the screen.
   */
  private rehearse(eye: THREE.Camera, pages: (show: Show) => Generator<void>) {
    const { renderer } = this;
    const small = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    const thin = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, depthBuffer: false });
    const next = pages((part, flies = false) => {
      renderer.setRenderTarget(flies ? thin : small);
      renderer.render(part, eye);
      renderer.setRenderTarget(null);
    });
    return new Promise<void>((done) => {
      const over = () => {
        small.dispose();
        thin.dispose();
        done();
      };
      this.rehearsal = { next, done: over };
      while (!this.running && this.rehearsal) this.turnPage(); // nobody is watching yet
    });
  }

  private *wake(craft: Craft, air: THREE.Object3D[], show: Show): Generator<void> {
    craft.settle(this.desert.land.height(craft.group.position.x, craft.group.position.z));
    craft.update(this.renderer, this.light.uniforms.uSunDir.value);
    yield;
    for (const part of craft.parts()) {
      show(part);
      yield;
    }
    for (const part of air) {
      show(part, true);
      yield;
    }
  }

  private *raise(gouffre: Gouffre, storm: Storm, show: Show): Generator<void> {
    this.desert.land.heave.prepare(this.renderer, this.phone);
    yield;
    yield* gouffre.rehearse(this.renderer, this.light.uniforms.uSunDir.value, show);
    storm.blast(0, 0);
    storm.step(0.5);
    storm.update(this.camera.position, this.light.uniforms.uSunDir.value);
    show(storm.mesh, true);
    storm.clear();
  }

  private turnPage() {
    if (!this.rehearsal?.next.next().done) return;
    const { done } = this.rehearsal!;
    this.rehearsal = null;
    done();
  }

  private readonly survey = once(() => Atlas.load(`${import.meta.env.BASE_URL}assets/models/planet`, this.renderer, this.phone));

  /** One looks at the planet from space. It comes the first time one asks for it. */
  async chart() {
    const atlas = (this.atlas = await this.survey());
    if (this.playing || this.charted) return;
    atlas.trip.calm = this.still;
    if (this.running) await this.curtain.fall();
    this.charted = !this.playing;
  }

  /** Back to the desert, where one was. */
  async uncharted() {
    if (!this.charted) return;
    if (this.running) await this.curtain.fall();
    this.charted = false;
    this.temporal.reset();
    this.pace.hold();
  }

  /** What one comes to see in a region stands there, or it takes too long. */
  async ready(name: Region) {
    const there = () => (name === 'spice' ? this.harvester : name === 'mesa' ? this.site : this.journey) !== null;
    for (let t = 0; t < PATIENCE && !there(); t += 0.2) await new Promise((go) => setTimeout(go, 200));
  }

  /** Where the craft waits in a region, its nose away from what one came to see: that stands behind it. Null: where it always waits. */
  private landing(name: Region) {
    const spot = LANDINGS[name];
    if (!spot || spot === 'home') return null;
    const machine = this.harvester?.group.position;
    const [x, z] = spot.sees ?? (machine ? [machine.x, machine.z] : [spot.x, spot.z - 1]);
    return { x: spot.x, z: spot.z, heading: Math.atan2(spot.x - x, z - spot.z) };
  }

  /** One looks at oneself, as the others will see one; null: no more. Shown out of sight, once it is there. */
  async mirror(look: Look | null) {
    const { company } = this;
    if (!company || this.playing) return;
    const { mirror } = company;
    const asked = (this.asked = {});
    if (look) {
      company.look = look;
      await mirror.wear(look);
    }
    if (this.asked !== asked || this.playing || mirror.on === (look !== null)) return;
    if (this.running) await this.curtain.fall();
    if (this.asked !== asked || this.playing || mirror.on === (look !== null)) return;
    if (look) mirror.open();
    else mirror.close();
    this.temporal.reset();
    this.pace.hold();
  }

  /** The hour it is over the desert, a share of a day since midnight. */
  get share() {
    if (this.daytime !== null) return this.daytime;
    if (flags.halted) return flags.hour === null ? this.heavens.first : fromClock(flags.hour);
    const now = shareOf(this.hour() + this.ahead);
    const { from, share } = this.late;
    return share < 1 ? shareOf(DAY.lasts * (now + from * (1 - THREE.MathUtils.smootherstep(share, 0, 1)))) : now;
  }

  /** One goes over to that side, in the middle of it all. */
  side(camp: Camp) {
    const { company, journey } = this;
    if (!company || !journey) return;
    company.look = { ...company.look, camp };
    journey.tally.camp = camp;
  }

  /** The visitor takes over, from wherever the guided visit is, and looks like that; or in a region of the planet. The craft must be there. */
  play(look?: Look, region?: Region) {
    const { journey, state } = this;
    const { company } = this;
    if (!journey || this.playing || (this.curtain.moving && !company!.mirror.on)) return;
    if (look) company!.look = look;
    journey.tally.camp = company!.look.camp;
    // one's own body first: it is what one sees next
    void company!.own.wear(company!.look).catch((e: unknown) => console.warn(e));
    this.populate(); // it may have been lost on the way
    this.goal = Math.max(this.goal, PASS); // the sun ends its climb
    const go = () => {
      this.hands?.(0); // what the hands did before does not count
      const place = region && this.landing(region);
      if (place) journey.place = place;
      journey.begin(this.camera, this.iris(state.progress));
      if (this.charted) {
        this.charted = false;
        this.site?.set(true, this.renderer, this.desert.shades); // one's eyes are shut: it may appear
      }
      if (this.still || region) {
        journey.hurry();
        this.temporal.reset();
        this.pace.hold();
      }
      this.playing = true;
      // the light of the visit is that of a morning: the hours go by until it is that of now, by the shortest way
      this.late.share = 1;
      const gap = this.heavens.first - this.share;
      this.late.from = gap - Math.round(gap);
      this.late.share = this.still || region || !this.running || this.curtain.light < 1 ? 1 : 0;
      this.toward = null;
      this.paused = false;
      company!.mirror.close();
      this.temporal.reset();
    };
    // with others the craft waits elsewhere: it is not seen to jump, nor is one seen to vanish
    if ((!this.still && !journey.moves && !company!.mirror.on && !this.charted) || !this.running) return go();
    // for those who asked their machine to move less: no flight, one opens one's eyes there
    void this.curtain.fall().then(go);
  }

  /** The place of the sand one looks at, metres; towards the horizon, as far as one may mean. */
  aim(): [x: number, z: number] {
    const { position: eye } = this.camera;
    const way = this.camera.getWorldDirection(new THREE.Vector3());
    const { land } = this.desert!;
    for (let [d, was] = [4, 0]; d < AIMS; was = d, d *= 1.05)
      if (eye.y + way.y * d < land.height(eye.x + way.x * d, eye.z + way.z * d)) {
        const m = (d + was) / 2;
        return [eye.x + way.x * m, eye.z + way.z * m];
      }
    const flat = Math.hypot(way.x, way.z) || 1;
    return [eye.x + (way.x / flat) * AIMS, eye.z + (way.z / flat) * AIMS];
  }

  /** Where the guns point in the picture; null: out of it. */
  aimed(): Aimed | null {
    const p = this.spot.copy(this.journey!.guns!.sight.at).applyMatrix4(this.camera.matrixWorldInverse);
    if (p.z > -1) return null;
    p.applyMatrix4(this.camera.projectionMatrix);
    return Math.abs(p.x) < 1 && Math.abs(p.y) < 1 ? { x: 0.5 + p.x / 2, y: 0.5 - p.y / 2 } : null;
  }

  /** Where the others are in the picture. */
  marks(): Mark[] {
    return this.playing ? this.company!.marks(this.camera, this.weather.tempest) : [];
  }

  /** For the compass: which way one looks, and where what one may go to is. */
  bearings() {
    const now = this.around();
    if (!now) return null;
    if (!this.toward || !over(this.toward, now, this.journey!, this.company)) return bearings(now);
    this.toward = null;
    return bearings(this.around()!);
  }

  /** For the map: where everything one may go to is, and oneself. */
  around() {
    return this.playing ? places(this.journey!, this.camera, this) : null;
  }

  /** Who is here, and what they do. */
  roll() {
    return this.playing ? this.company!.roll(this.journey!, this.camera) : [];
  }

  /** Back to the guided visit, where the scroll says; the craft is put back where it was, out of sight. */
  leave(place = () => this.goal) {
    if (!this.playing || this.curtain.moving) return;
    const back = () => {
      this.playing = this.paused = false;
      this.journey!.home();
      this.journey!.tally.rest();
      this.company!.rest();
      this.dust!.clear();
      this.goal = this.state.progress = place();
      this.temporal.reset();
      this.pace.hold();
    };
    this.paused = true;
    if (this.running) void this.curtain.fall().then(back);
    else back();
  }

  /** The visit stands at the gate and waits for the craft. */
  get held() {
    return this.goal > this.limit + 0.004 && this.state.progress > this.limit - 0.03;
  }

  /** How open the eye is along the visit, stops. */
  private iris(progress: number) {
    return progress > PASS ? this.second.exposure(progress - PASS) : this.arrival!.exposure(progress);
  }

  /** One exact picture from anywhere (tests, comparisons with Blender). */
  still_(stage: Stage, passes = 8) {
    this.stop();
    this.stage = stage;
    this.state.dawn = 1;
    this.temporal.reset();
    this.draw(stage.time ?? 7, passes);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this.renderer.setAnimationLoop((now) => {
      // `now` is the beat of the screen itself: the steps are even, whatever the browser did meanwhile
      const elapsed = this.last ? Math.max(now - this.last, 1) : 1000 / 60;
      if (this.last && this.pace.early(elapsed)) return;
      const begun = performance.now();
      const dt = Math.min(elapsed / 1000, 0.1);
      if (this.last) this.adapt(elapsed);
      this.last = now;
      this.clock += dt;
      const s = this.state;
      const away = Math.min(this.goal, this.limit) - s.progress;
      const step = away * (this.still ? 1 : 1 - Math.exp(-dt * 4.2));
      s.progress += Math.abs(away) < 1e-5 ? away : this.still ? step : THREE.MathUtils.clamp(step, -HASTE * dt, HASTE * dt);
      s.free += ((this.playing ? 1 : 0) - s.free) * (1 - Math.exp(-dt * 3.4));
      this.curtain.step(dt);
      if (this.charted) return this.orbit(dt);
      this.tick(dt);
      this.timer.begin('shadows');
      this.draw(this.clock);
      this.timer.end(this.drawn);
      this.diagnostics.cpuMs += (performance.now() - begun - this.diagnostics.cpuMs) * 0.05;
      const calm = Math.abs(away) < 0.002 && (s.dawn === 0 || s.dawn === 1);
      if (this.rehearsal && (calm || s.progress > 0.8 * HIDDEN)) this.turnPage();
    });
  }

  /** The planet, a moment further; what is still to come goes on coming. */
  private orbit(dt: number) {
    const { atlas, diagnostics: d } = this;
    atlas!.light = this.curtain.light;
    atlas!.draw(this.renderer, dt);
    this.drawn = false;
    d.frames++;
    d.frameMs = atlas!.mean;
    d.scale = atlas!.scale;
    if (this.rehearsal) this.turnPage();
  }

  /** The journey of the visitor, a moment further. */
  private tick(dt: number) {
    if (!this.playing) return void (this.company?.mirror.on && this.company.step(dt));
    const journey = this.journey!;
    if (!this.paused) this.go(dt, this.hands?.(dt) ?? nothing());
    else if (this.company!.self) journey.drift(dt);
    this.mingle(dt);
    this.site?.step(dt, this.still);
    if (this.paused && this.company!.self) this.burn(dt); // the others go on
    this.onJourney?.(journey, dt);
  }

  /** The others, a moment further, and nobody in anybody. */
  mingle(dt: number) {
    this.company!.step(dt);
    this.company!.live(dt, this.hour(), this.journey!);
    this.company!.crew.step(dt, this.journey!, this.harvester, this.paused);
    if (!this.paused) this.company!.part(this.journey!);
  }

  /** What flies, smokes and burns, a moment further. */
  private readonly going = new THREE.Vector3();
  private burn(dt: number) {
    const { flight, harm, guns } = this.journey!;
    guns!.smoulder(dt, 0, this.craft!.group, flight.velocity, harm.hurt, flight.grounded);
    for (const [id, g] of this.company!.everyone()) if (g.shown) guns!.smoulder(dt, id, g.craft.group, g.going, g.hurt, g.stood);
    this.fleet?.skimmers.forEach((s, i) => {
      const out = s.state === 'falls' || s.state === 'broken';
      guns!.smoulder(dt, -1 - i, s.ray.group, this.going.set(Math.sin(s.turn) * s.v, s.vy, Math.cos(s.turn) * s.v), out ? (s.state === 'broken' && s.since > BURNT ? 0.5 : 1) : Math.min(s.hurt, 0.98), s.state === 'broken');
      if (s.ray.spark) guns!.arc(s.arc.from, s.arc.to);
    });
    this.journey!.arms?.advance(dt);
    this.litter?.step(dt);
    guns!.advance(dt);
  }

  /** 0..1: how much the walls of the rock, or of the Enclume, keep the wind and its dust from where the eye is. */
  private get walls() {
    const { position } = this.camera;
    return Math.max(this.site?.shelter(position) ?? 0, this.fleet?.haul.within(position) ?? 0);
  }

  /** How hard a strong wind blows where the eye is, 0..1: nothing of it between walls. */
  private get gale() {
    if (!this.playing || this.stage || this.bare || !flags.wind) return 0;
    return Math.min(this.weather.gust, STRONGEST) * (1 - this.walls);
  }

  /** What the weather is now. Where the clock is stopped it is clear, but for the one that is asked for. */
  private forecast(dt: number) {
    const { weather } = this;
    if (flags.halted && !weather.forced) weather.still();
    else weather.at(this.hour() + this.ahead, THREE.MathUtils.smoothstep(this.late.share, 0, 1), this.journey?.eye);
    weather.carry(this.still ? 0 : dt);
  }

  private go(dt: number, wish: Wish) {
    const { flight } = this.journey!;
    this.late.share = Math.min(1, this.late.share + dt / GOES_BY);
    this.forecast(dt);
    this.lamps.step(dt);
    this.pocket?.step(this.hour());
    this.journey!.step(dt, wish, this.camera.aspect);
    this.company!.own.step(dt, this.journey!);
    const [sin, cos] = [Math.sin(flight.heading), Math.cos(flight.heading)];
    this.dust!.step(dt, flight.position, this.site?.above(flight.position) ? 0 : flight.wash, sin * flight.ahead + cos * flight.side, sin * flight.side - cos * flight.ahead);
    if (this.pocket) this.geyser?.step(dt, this.pocket, this.journey!.eye);
    this.burn(dt);
    // a strong wind closes in two minutes what the usual one takes eight for
    this.desert.prints?.step(dt * (1 + CLOSES * this.weather.wind));
    const { furrows } = this.desert;
    if (furrows && this.spray) {
      furrows.step(dt * (1 + CLOSES * this.weather.wind));
      const { eye } = this.journey!;
      for (const { drive } of this.garage?.mounts ?? []) {
        if (drive.v !== 0) furrows.press(drive);
        if (drive.v !== 0 || drive.runs) this.spray!.throw(drive, dt, eye);
      }
      for (const { drive } of this.company!.driven()) {
        if (drive.v !== 0) furrows.press(drive);
        this.spray!.throw(drive, dt, eye);
      }
      if (this.fleet) this.gust!.step(dt, eye, this.spray, furrows);
      this.spray.step(dt);
    }
  }

  /** There at once, or as far as the visit may go: a page opened again in the middle of it. */
  jump(progress: number) {
    this.goal = progress;
    this.state.progress = Math.min(progress, this.limit);
  }

  /** A stretch of the journey without waiting for it (tests, films): `seconds` cut in pictures of `dt`. */
  run(seconds: number, wish: Partial<Wish> = {}, dt = 1 / 60, passes = 1) {
    this.stop();
    const journey = this.journey!;
    for (let t = 0; t < seconds - 1e-6; t += dt) {
      this.clock += dt;
      this.go(dt, { ...nothing(), ...wish });
      wish = { ...wish, act: false, call: false, swap: false, jets: false, land: false, zoom: 0, arm: false, next: false, load: false };
    }
    this.state.dawn = this.state.free = 1;
    if (passes) this.draw(this.clock, passes);
    return { ...journey.report };
  }

  stop() {
    this.running = false;
    this.renderer.setAnimationLoop(null);
    while (this.rehearsal) this.turnPage();
    this.curtain.open();
  }

  /** One exact picture (tests, stills): scroll, sunrise and time given, gathered over a few passes. */
  seek(progress: number, time = 7, dawn = 1, passes = 8) {
    this.stop();
    this.goal = this.state.progress = progress;
    this.state.dawn = dawn;
    this.temporal.reset();
    this.draw(time, passes);
    void this.readTone();
  }

  /** The same picture seen by a camera of the Blender scene, without the stones (look matching). */
  matchBlender(time = 7) {
    this.stop();
    this.bare = true;
    this.state.progress = this.goal = 0;
    this.state.dawn = 1;
    this.temporal.reset();
    this.draw(time, 8, BLENDER_SUN);
    this.bare = false;
  }

  private draw(time: number, passes = 1, sunHeight?: number) {
    const s = this.state;
    const { renderer, camera, stage, desert, craft, company } = this;
    /** one looks at oneself */
    const seen = !this.playing && company?.mirror.on ? company.mirror : null;
    if (stage) {
      camera.fov = stage.fov;
      camera.updateProjectionMatrix();
      camera.position.set(...stage.eye);
      camera.lookAt(...stage.at);
      camera.updateMatrixWorld(true);
      this.clouds.update(0, this.weather.still());
      this.light.set(stage.sun[1], stage.sun[0]);
    } else {
      if (this.playing) {
        const { sun, moon } = this.heavens.at(this.share);
        const { clouds, light } = this;
        clouds.update(this.hour(), this.weather);
        const { tempest } = this.weather;
        const { eye } = this.journey!;
        clouds.dusty *= 1 - this.walls;
        // behind the great door one sees no more of a sandstorm than of any other weather
        const hall = this.site?.on && this.site.holds(eye) ? this.site.inside(eye) : 0;
        clouds.buried = tempest.within(eye) * (1 - hall);
        tempest.spare(Math.max(SPARED.court * (this.site?.shelter(eye) ?? 0), SPARED.hall * hall, SPARED.hold * (this.fleet?.haul.within(eye) ?? 0)));
        const past = THREE.MathUtils.lerp(tempest.open(eye, light.uniforms.uSunDir.value), 1, hall);
        clouds.mean *= past;
        clouds.uniforms.uDeckAt.value.z = clouds.mean;
        light.set(sun.elevation, sun.azimuth, moon, clouds);
        this.journey!.sun.copy(light.uniforms.uSunDir.value);
        light.uniforms.uDisc.value *= past;
        this.journey!.open = clouds.over(eye.x, eye.y, eye.z, light.uniforms.uSunDir.value) * past;
        this.journey!.glare = light.glare * this.journey!.open;
        this.journey!.aim(camera);
      } else {
        this.clouds.update(0, this.weather.still());
        this.light.set(sunHeight ?? (seen ? LIGHT.sun : this.arrival!.sunHeight(s.progress, s.dawn)), SUN_AZIMUTH);
      }
      if (this.playing) this.stars!.update(this.heavens, this.pace.scale);
      else if (seen) seen.aim(camera);
      else if (s.progress > PASS) this.second.pose(s.progress - PASS, camera);
      else this.arrival!.pose(s.progress, camera);
    }
    const gather = this.playing && !stage ? this.journey!.gather : null;
    if (gather?.near && this.close) return this.kneel(gather, time);
    if (this.knelt) this.temporal.reset(); // one had lost sight of the desert
    this.knelt = false;
    const sun = this.light.uniforms.uSunDir.value;
    this.detail.aim(this.light.azimuth, !this.playing || stage ? 0.5 : this.late.share < 1 ? 8 : 2);
    this.stand();
    desert.land.heave.update(renderer);
    this.site?.draw(renderer, camera, sun, this.post.target.height);
    // another hour all at once: nobody must see the shadows run after it
    const leaps = this.running && this.late.share >= 1 && this.light.uniforms.uSunE.value.y > 0.02 && desert.shades.far(sun) > LEAPS;
    desert.update(renderer, camera, sun, !this.running || leaps);
    if (craft) {
      const near = !this.bare && (!!stage || this.playing || s.progress > HIDDEN);
      craft.group.visible = near;
      if (near) {
        const { x, y, z } = craft.group.position;
        craft.settle(desert.land.height(x, z, y));
        craft.update(renderer, sun);
        craft.choose(camera);
      }
      this.dust!.mesh.visible = near;
    }
    if (this.garage) {
      const { garage } = this;
      const journey = this.journey!;
      if (!journey.garage && (!this.playing || stage || journey.elsewhere)) {
        journey.supply(garage);
        this.company!.garage = garage;
      }
      if ((this.playing || stage) && journey.garage) garage.draw(renderer, camera.position, sun, company?.own.rides ? company.own.whole : null);
      else garage.hide();
      this.spray!.draw();
      this.spray!.group.visible = this.playing && !stage;
    }
    if (this.fleet) {
      const { fleet } = this;
      const journey = this.journey!;
      if (!journey.fleet && (!this.playing || stage || journey.unseen(HARBOUR, Infinity))) journey.command(fleet);
      if ((this.playing || stage) && journey.fleet) fleet.draw(renderer, camera.position, sun);
      else fleet.hide();
    }
    if (company) {
      company.solid.visible = company.air.visible = (this.playing || seen !== null) && !stage;
      const tall = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      if (company.solid.visible) company.draw(renderer, camera, sun, this.post.target.height / tall, this.canvas.height / tall);
    }
    this.gouffre?.shade(renderer, sun);
    this.work(sun);
    this.kindle();
    this.storm?.update(camera.position, sun);
    if (this.pocket) this.spilt.uPocket.value.copy(this.pocket.stain);
    if (!this.playing) this.spilt.uPocket.value.w = 0;
    this.geyser?.storm.update(camera.position, sun);
    if (this.geyser && !this.playing) this.geyser.storm.mesh.visible = false;
    this.stones.group.visible = !this.bare;
    this.stones.updateShadow(renderer, sun);
    this.stones.detail(camera, this.canvas.height);
    const moving = this.still ? 0 : time;
    desert.blow(moving, camera, this.bare ? 0 : 1 - Math.max(this.site?.shelter(camera.position) ?? 0, this.playing ? this.fleet?.haul.within(camera.position) ?? 0 : 0), this.gale);
    this.spume?.update(camera.position, this.gale, !this.running);
    const walled = this.playing && !stage && !this.bare && this.weather.tempest.on;
    this.front?.update(walled, camera, this.post.veils.height);
    this.post.walled = walled;
    this.crests.show(!stage && !this.bare && flags.wind ? 1 - s.free : 0, moving);
    const u = this.post.uniforms;
    if (craft) for (const side of [0, 1]) craft.exhaust(side, camera, u.uJets.value[side], u.uHeats.value[side]);
    u.uTime.value = moving;
    this.hasten(moving);
    // where walls hide the sky, the eye is open as it always was there, whatever the hour
    const other = this.light.usual - this.light.exposure;
    this.expose(this.playing ? this.journey!.iris + (this.site?.iris(camera.position) ?? 0) + (this.fleet?.haul.iris(camera.position) ?? 0) + other * Math.max(this.site?.shut(camera.position, other < 0) ?? 0, this.fleet?.haul.within(camera.position) ?? 0) : seen ? LIGHT.exposure : this.iris(s.progress));
    if (this.playing) this.journey!.guns!.draw(u.uExposure.value);
    u.uHeat.value = this.still ? 0 : 0.35 + 0.5 * Math.min(1, s.progress);
    renderer.info.reset();
    this.drawn = false;
    for (let i = 0; i < passes; i++) this.gather(sun, u.uExposure.value);
    // the flying sand moves on its own: it is laid over the finished desert
    this.timer.mark('air');
    this.behind.uBehind.value = this.temporal.texture;
    if (this.plume && this.harvester && this.working) this.plume.draw(renderer, camera, this.post.veils, this.shared, this.post.target.width * this.post.target.height, Math.min(passes, 8));
    renderer.setRenderTarget(this.post.veils);
    renderer.render(this.air, camera);
    u.uVeils.value = this.post.veils.texture;
    this.timer.mark('finish');
    if (gather && gather.share > 0) this.over(gather);
    else {
      this.post.render(renderer, this.temporal.target);
      if (this.playing) this.journey!.guns!.over(renderer, camera, this.temporal.texture, u.uVeil.value);
    }
    const d = this.diagnostics;
    if (this.drawn) d.drawCalls = Math.round(renderer.info.render.calls / passes);
    if (this.drawn) d.triangles = Math.round(renderer.info.render.triangles / passes);
    this.drew();
  }

  private drew() {
    this.diagnostics.frames++;
    this.onFrame?.(this.state);
    if (this.onTone && !this.reading && performance.now() - this.read > 130) void this.readTone();
  }

  /** How open the eye is, stops; how much of the light is left. */
  private expose(iris: number) {
    const { stage, light } = this;
    const u = this.post.uniforms;
    u.uExposure.value = 2 ** (stage ? stage.exposure ?? light.exposure : light.exposure + iris);
    u.uVeil.value = Math.min(1, this.state.dawn * 3.2) * this.curtain.light * (this.playing ? this.journey!.light : 1);
  }

  /** On one's knees nothing is left of the desert but what one saw last, and it fades: the grains take all the work there is. */
  private kneel(gather: Gather, time: number) {
    const { renderer, journey, canvas, diagnostics: d } = this;
    renderer.info.reset();
    const dt = this.knelt ? Math.min(Math.max(time - this.sifted, 0), 0.1) : 0;
    this.sifted = time;
    this.knelt = true;
    this.close!.draw(renderer, dt, gather, this.light, { open: journey!.open, quake: Math.min(journey!.quake, 1), width: canvas.width, height: canvas.height, scale: this.pace.scale });
    this.post.uniforms.uTime.value = this.still ? 0 : time;
    this.expose(journey!.iris);
    this.over(gather);
    this.drawn = true;
    d.drawCalls = renderer.info.render.calls;
    d.triangles = renderer.info.render.triangles;
    this.drew();
  }

  /** The grains over the desert, the desert over the grains. */
  private over(gather: Gather) {
    const { renderer, close, post } = this;
    const u = post.uniforms;
    const both = close!.over(renderer, gather, this.temporal.texture, post.veils.texture);
    u.uVeils.value = close!.nothing; // it is in the picture already
    u.uFlow.value.w = 0;
    post.render(renderer, both);
  }

  /** When the night comes, those who are awake light their lamps. */
  private kindle() {
    const { lamps, camera, company, craft, harvester, v, w } = this;
    lamps.begin(camera.position, this.playing && !this.stage ? this.light.dark : 0);
    if (lamps.dark > 0) {
      const flies = (c: Craft) => {
        if (!c.group.visible) return;
        c.group.getWorldDirection(w).y -= BEAM.dips;
        lamps.add(LIGHTS.craft, v.set(0, BEAM.up, BEAM.ahead).applyMatrix4(c.group.matrixWorld), c.awake, w.normalize());
        for (const side of [0, 1]) lamps.add(LIGHTS.jet, v, c.burns(side, v));
      };
      const drives = ({ kind, ride }: Machine) => {
        const [up, ahead] = BEAM[kind];
        ride.group.getWorldDirection(w).y -= BEAM.low;
        lamps.add(LIGHTS[kind], v.set(0, up, ahead).applyMatrix4(ride.group.matrixWorld), 1, w.normalize());
      };
      if (craft) flies(craft);
      if (this.garage?.on) drives(this.garage.on);
      if (company) {
        for (const [, g] of company.everyone()) if (g.shown) flies(g.craft);
        for (const m of company.driven()) drives(m);
      }
      if (this.fleet) {
        const { haul, skimmers } = this.fleet;
        const { group } = haul.anvil;
        for (const [x, y, z, a, b, c] of HULLS) lamps.add(LIGHTS.hull, v.set(x, y, z).applyMatrix4(group.matrixWorld), 1, w.set(a, b, c).transformDirection(group.matrixWorld));
        lamps.add(LIGHTS.lift, v.set(0, UNDER.up, UNDER.ahead).applyMatrix4(group.matrixWorld), haul.anvil.power.lift);
        for (const { ray, state } of skimmers) {
          if (state === 'lies') continue;
          ray.group.getWorldDirection(w).y -= NOSE.dips;
          lamps.add(LIGHTS.ray, v.set(0, NOSE.up, NOSE.ahead).applyMatrix4(ray.group.matrixWorld), ray.power.eye, w.normalize());
          lamps.add(LIGHTS.jet, v.set(0, 0, -3).applyMatrix4(ray.group.matrixWorld), ray.power.jets);
        }
      }
      if (harvester && this.working) for (const [x, y, z, a, b, c] of FLOODS) lamps.add(LIGHTS.flood, v.set(x, y, z).applyMatrix4(harvester.matrix), 1, w.set(a, b, c).transformDirection(harvester.matrix));
    }
    lamps.end();
  }
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  /** The harvester, where the hour wants it. */
  private work(sun: THREE.Vector3) {
    const { harvester, camera, plume } = this;
    this.working = harvester !== null && (this.playing || this.stage !== null);
    this.dug.uDug.value.y = this.working ? 1 : 0;
    if (plume) plume.mesh.visible = false;
    if (!harvester) return;
    const { group, shade } = harvester;
    group.visible = this.working;
    if (!group.visible) return void (shade.mesh.visible = false);
    harvester.step(this.hour(), camera.position);
    this.dug.uDug.value.x = harvester.post.along;
    plume?.step(this.hour(), harvester.matrix, harvester.post, sun);
    harvester.light(this.renderer, sun, camera.position);
    group.visible = harvester.seen(camera);
  }

  /** What makes one feel how fast the craft goes: the air that streams past, the trace the desert leaves on the film. */
  private hasten(time: number) {
    const { camera, flow, journey } = this;
    const { uFlow, uLens } = this.post.uniforms;
    const rush = this.playing && !this.stage ? journey!.rush : 0;
    if (rush > 0) flow.copy(journey!.velocity).multiplyScalar(SHUTTER);
    this.rush?.update(rush && journey!.stream, flow, time, this.gale, SHUTTER);
    this.shiver?.update(this.playing && !this.stage ? Math.min(journey!.quake, 1) : 0, time, 1 - (this.gouffre?.hides(camera.position, this.light.uniforms.uSunDir.value) ?? 0));
    uFlow.value.w = THREE.MathUtils.smoothstep(rush, 0.02, 0.4);
    if (!uFlow.value.w) return;
    const { x, y, z } = flow.applyQuaternion(this.q.copy(camera.quaternion).invert());
    uFlow.value.set(x, y, z, uFlow.value.w);
    const tall = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    uLens.value.set(tall * camera.aspect, tall);
  }

  /** Draw the desert once more, a fraction of a pixel aside, and add it to what is already known. */
  private gather(sun: THREE.Vector3, exposure: number) {
    const { renderer, camera, temporal } = this;
    const craft = this.craft?.group.visible ? this.craft : null;
    const gouffre = this.gouffre?.group.visible ? this.gouffre : null;
    const harvester = this.harvester?.group.visible ? this.harvester : null;
    const stirs = (harvester !== null && harvester.stirred !== this.toiled) || (craft !== null && craft.stirred !== this.stirred) || (this.journey?.hunt?.stirs ?? false) || (this.company?.stirs ?? false) || (this.garage?.stirs ?? false) || (this.fleet?.stirs ?? false) || (this.site?.stirs ?? false);
    this.toiled = harvester?.stirred ?? -1;
    this.bodies.length = 0;
    if (craft) this.bodies.push(...craft.limbs.filter((l) => l.stirs));
    if (harvester) this.bodies.push(harvester);
    if (this.garage) this.bodies.push(...this.garage.bodies);
    if (this.fleet) this.bodies.push(...this.fleet.bodies);
    if (this.company?.solid.visible) this.bodies.push(...this.company.bodies);
    let strays = 0;
    if (craft) {
      // seen from here, in pixels of the finished picture
      const away = Math.max(craft.group.position.distanceTo(camera.position) - 8, 4);
      strays = ((craft.moved - this.moved) * this.canvas.height) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * away);
      [this.stirred, this.moved] = [craft.stirred, craft.moved];
    }
    if (!temporal.begin(camera, sun, exposure, this.desert.shades.settled ? 'still' : this.desert.shades.close ? 'close' : 'far', craft?.group.matrixWorld ?? null, stirs, strays, gouffre?.links ?? NOBODY, this.bodies)) return;
    const { target } = this.post;
    const e = camera.projectionMatrix.elements;
    const [x, y] = [e[8], e[9]];
    e[8] += (2 * temporal.shift.x) / target.width;
    e[9] += (2 * temporal.shift.y) / target.height;
    renderer.setRenderTarget(target);
    this.timer.mark('scene');
    renderer.render(this.solid, camera);
    this.timer.mark('steady');
    e[8] = x;
    e[9] = y;
    temporal.resolve(renderer, target, camera, exposure);
    this.drawn = true;
  }

  private async readTone() {
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    this.read = performance.now();
    try {
      const { clientWidth: w, clientHeight: h } = this.canvas;
      const areas = (this.places?.() ?? []).map((r) => [(r.left + r.width / 2) / w, 1 - (r.top + r.height / 2) / h, r.width / 2 / w, (0.33 * r.height) / h] as const);
      const shares = await this.post.darkness(this.renderer, areas);
      this.dark.length = shares.length;
      shares.forEach((v, i) => (this.dark[i] = v > (this.dark[i] ? 0.45 : 0.55)));
      this.onTone?.(this.dark);
    } catch {
      // the graphics card was taken back in the middle of the reading: the inks stay as they are
    } finally {
      this.reading = false;
    }
    if (this.again) {
      this.again = false;
      void this.readTone();
    }
  }

  resize() {
    // a phone turned while the desert loads: `load` frames it once it is there
    if (!this.arrival) return;
    const w = this.canvas.clientWidth || innerWidth;
    const h = this.canvas.clientHeight || innerHeight;
    // the address bar of a phone comes and goes while one scrolls: nothing to redo
    const frame = [w, h, devicePixelRatio, this.pace.share].join();
    if (frame === this.frame) return;
    this.frame = frame;
    const finest = this.phone ? FINEST.phone : FINEST.desktop;
    const ratio = flags.full ? devicePixelRatio : Math.min(devicePixelRatio, 3.5, Math.sqrt(finest / (w * h))) * this.pace.share;
    if (!this.diagnostics.ready) {
      const budget = this.phone ? BUDGET.phone : BUDGET.desktop;
      this.pace.scale = flags.full ? 1 : THREE.MathUtils.clamp(Math.sqrt(budget / (w * h * ratio * ratio)), 0.5, 1);
    }
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.sizeTargets();
    // the word is rebuilt for this frame: it must read from the point of arrival
    this.arrival.opening(this.camera);
    this.stones.place(this.relief, this.camera);
    this.crests.place(this.relief, this.camera);
    this.arrival.route(this.stones, heart(this.desert.land), this.camera.aspect);
    this.second.follow(this.arrival.place(PASS, new THREE.Vector3()));
    this.temporal.reset();
    if (!this.running && this.diagnostics.ready) this.draw(this.clock, 8);
  }

  private sizeTargets() {
    const c = this.renderer.domElement;
    this.post.resize(c.width, c.height, this.pace.scale);
    this.sharp.value = this.pace.scale;
    this.temporal.resize(c.width, c.height);
    this.behind.uVeilTexel.value.set(1 / this.post.veils.width, 1 / this.post.veils.height);
    this.diagnostics.resolution = [c.width, c.height];
    this.diagnostics.scale = this.pace.scale;
  }

  /** More pixels per picture when the machine follows, fewer when it does not. The finished picture keeps its size. */
  private adapt(ms: number) {
    if (!this.drawn) return; // nothing was drawn anew: says nothing of the machine
    const { share } = this.pace;
    const changed = this.pace.tick(ms, this.timer.read());
    this.diagnostics.frameMs = this.pace.mean;
    this.diagnostics.rhythm = this.pace.rhythm;
    this.diagnostics.gpuMs = this.pace.load;
    if (!changed || flags.full) return;
    if (this.pace.share !== share) this.resize();
    else this.sizeTargets();
  }

  dispose() {
    this.rehearsal = null;
    this.stop();
    this.timer.dispose();
    this.craft?.dispose();
    this.company?.dispose();
    this.dust?.dispose();
    this.rush?.dispose();
    this.spume?.dispose();
    this.front?.dispose();
    this.shiver?.dispose();
    this.journey?.guns?.dispose();
    this.gouffre?.dispose();
    this.storm?.dispose();
    this.harvester?.dispose();
    this.garage?.dispose();
    this.fleet?.dispose();
    this.spray?.dispose();
    this.gust?.dispose();
    this.plume?.dispose();
    this.close?.dispose();
    this.journey?.gather.pit?.dispose();
    this.geyser?.dispose();
    this.site?.dispose();
    this.atlas?.dispose();
    this.stones?.dispose();
    this.crests?.dispose();
    this.desert?.dispose();
    this.desert?.shades.dispose();
    this.desert?.land.dispose();
    this.detail?.dispose();
    this.rock?.dispose();
    this.light?.dispose();
    this.post.dispose();
    this.temporal.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // gives the memory back now, not when the browser thinks of it
  }
}
