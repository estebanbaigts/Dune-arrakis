import * as THREE from 'three';
import type { Craft } from '../craft/Craft';
import type { Gait, Pose } from '../craft/Rig';
import { mixGait, rate } from '../craft/Gait';
import { CRANK, FULL } from '../craft/Startup';
import type { Land } from '../world/Land';
import type { Wish } from './Controls';
import type { Solids } from './Solids';
import { Legs } from './Legs';
import { soles, stand } from './stance';

const G = 9.81;
/** on its wings, metres per second */
const SPEED = { ahead: 46, back: 13, side: 15, up: 13 };
/** radians per second: the craft turns towards the gaze, less sharply when it is fast */
const TURN = { slow: 1.25, fast: 0.86 };
/**
 * On its jets, metres and seconds: how hard they push at most; the share of it that is there without asking; what the
 * air holds back at one metre per second. Level, 82 m/s without asking, 118 at most.
 */
const JETS = { push: 29.2, cruise: 0.483, air: 0.0021 };
/**
 * Wings locked, jets or not: how many times more the air holds back with everything out to brake, and what that adds;
 * between which speeds the brakes come out: it does not stop in the air. A dive gives more than it should, a climb
 * takes more: one must feel them.
 */
const GLIDE = { brake: 1.6, hold: 7, from: 26, to: 42, fall: 1.35 * G };
/**
 * Without its jets: what the air holds back at one metre per second; how steep it falls when it has no speed left,
 * radians, and the speeds between which the wings carry it less and less. Left alone, it settles at 42 m/s and loses
 * eight metres each second.
 */
const FREE = { air: 0.0014, least: -0.9, from: 26, to: 62 };
/**
 * A dive, radians: how steep the path it is asked to take must be for the wings to lie back along the hull; how flat
 * that path, or the one it is on, must become again for them to come out. Metres of air and seconds left before the sand
 * it takes to start one, and seconds at which the wings come out by themselves. What the air holds back then, jets out
 * and jets lit, how sharply it turns aside, and how hard it is pulled down, against 1 with its wings out: without its jets
 * it falls at 467 km/h at most. `keen`: how much more sharply it goes down, and comes up again right after.
 */
const DIVE = { look: -0.36, up: -0.2, flat: -0.14, over: 60, room: 2.6, last: 1.5, air: 0.78, lit: 0.95, turn: 0.6, pull: 1.6, keen: 2.4 };
/**
 * Wings that lock in the middle of a climb: what is steeper than `from` metres up for one ahead is no flight, only a leap.
 * It dies out as for a stone thrown up, while the nose already goes down; the wings go back once less than `over`
 * metres per second of it are left.
 */
const LEAP = { from: 0.7, over: 4 };
/**
 * Wings locked: how far the craft leans, radians, and how fast it goes from one side to the other, radians per second;
 * how sharply it turns: radians per second, and metres per second squared.
 */
const BANK = { lean: 1.08, over: 2.1, turn: 0.9, load: 55 };
/** how firmly the hull takes the attitude it is asked, on its wings and with locked ones, per second */
const FIRM = { wings: 3.8, locked: 6.5 };
/** the path it can take with locked wings, radians: how steep down, up */
const PATH = { down: -1.05, up: 0.8 };
/**
 * When the wings may lock: speed and height for jets that will be lit at once; without them, height at full speed, and
 * what it takes more for each (m/s)² that is missing: it must find its speed by falling.
 */
const CARRIED = { from: 24, over: 9, high: 18, more: 0.022, full: 40 };
/**
 * They beat again by themselves near the sand, below this height and this speed; below the slowest one, wherever it is so
 * many metres too low to fall into a glide, and anywhere after so many seconds: something holds it back.
 */
const SPENT = { over: 26, speed: 27, still: 12, under: 14, last: 5 };
/**
 * How much of its speed one feels, 0..1: between which speeds it grows, metres per second, the first out of reach of the
 * wings; in a dive, much sooner. How quickly it comes, per second. Near the sand, what the air it pushes aside then throws
 * up, and up to which height.
 */
const RUSH = { from: 48, to: 104, dive: 14, full: 64, comes: 2.8, wake: 1, low: 11, high: 32 };
/** metres per second, each second: how hard the wings hold back a craft that comes from a glide */
const CATCH = 17;
/** height of the heart of the craft over the sand: on its legs; the lowest it flies with folded legs */
const STANDING = 2.7;
const LOW = 4.6;
/** and as it lies on its belly, its legs folded */
const FOLDED = 3.2;
/** half its span, and how far under them the sand must stay */
const TIPS = { out: 12.5, over: 1.5 };
/** room between its heart and a stone: the hull, and most of the wings; and someone who stands where it lands */
const BODY = 6.2;
/** How close the harvester comes before a craft that stands there steps aside, metres; how fast it does, metres per second. */
const ASIDE_OF = { near: 5, pace: 3.4 } as const;
const ASIDE = 11;
/**
 * Down to the sand, metres and seconds: how hard the wings stop it; how hard they pull it down, how fast it sinks at
 * most, and beside a stone, how hard they hold it back before the sand and how quickly it slows down over the last metre; the speed at
 * which its legs touch. `keen`: how quickly it settles on them.
 */
const DOWN = { stop: 20, still: 2.6, pull: 13, sink: 34, beside: 11, hold: 13, last: 2.9, touch: 0.35, keen: 5.5 };
/**
 * Brought down: how fast it turns on itself, radians per second, how far it rolls and tips, radians; how fast it falls, and
 * goes on, metres per second. It lies there, on its side, its nose in the sand: how high its heart is, metres.
 */
const WRECK = { spin: 2.3, roll: 0.5, tips: 0.42, falls: 33, goes: 17, lies: new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2, 0, 0.42)), high: 1.25 } as const;
/** height at which it brings its legs out, and from which it lies down along the slope under it, metres */
const OUT = 26;
const LIE = 7;
/** a leg takes this long to fold, or to unfold, each pair this much after the one before, seconds */
const FOLD = { time: 1.7, lag: 0.2 };
const UNFOLD = { time: 1.3, lag: 0.15 };
/** the sleep plays the start-up backwards, a little faster */
const BACK = 1.45;
/** On its legs, a spring under the hull: how firm, per second, and how much of a swing it lets go; how much higher it stands when the wings beat, metres. */
const SPRING = { firm: 3.1, calm: 0.55, lift: 0.1 };
/** When it leaves a slope it lies along it until its feet are clear of it: heights between which it rights itself, metres; for how long it minds it, seconds. */
const LEAVE = { from: 0.5, to: 5.5, time: 4 };
const LIMIT = { out: 11200, wall: 12600, up: 1050, top: 1250 };

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const step = THREE.MathUtils.smoothstep;
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
/** shortest way from one direction to another, radians */
export const towards = (from: number, to: number) => {
  const d = (to - from) % (2 * Math.PI);
  return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d;
};

/** Goes to `to` as a heavy thing does: leaves gently, arrives gently, never goes past it. */
function follow(x: number, speed: number, to: number, firm: number, dt: number): [x: number, speed: number] {
  const [y, e] = [x - to, Math.exp(-firm * dt)];
  const d = speed + firm * y;
  return [to + (y + d * dt) * e, (speed - d * firm * dt) * e];
}

export type Engines = 'asleep' | 'waking' | 'running' | 'dozing';

/** A craft as seen by someone else: metres, metres per second, radians, seconds; axes of the desert. */
export interface Flown {
  at: [number, number, number];
  /** height of the sand under it */
  ground: number;
  turn: [number, number, number, number];
  speed: [number, number, number];
  /** where the score of the start-up is */
  clock: number;
  /** how much of the beat is that of a cruise, of a climb */
  gait: [number, number];
  legs: [number, number, number];
  load: number;
  lift: number;
  spin: number;
  nose: number;
  thrust: number;
  /** 1 lying along the ground, 0 free */
  hold: number;
  stands: boolean;
  lands: boolean;
  locked: boolean;
  jets: boolean;
  swept: boolean;
}

/** What the wings, or the jets, make of a wish. */
interface Course {
  /** metres per second it wants to climb, and how quickly it gets there */
  up: number;
  quickly: number;
  /** attitude it takes, radians: nose up, right side down */
  nose: number;
  roll: number;
  /** the lowest it may fly, metres over the sand */
  low: number;
  /** speed it keeps whichever way the sand sends it, metres per second */
  pace?: number;
}
export interface Gaze {
  azimuth: number;
  pitch: number;
}

/**
 * How the ornithopter wakes, leaves the ground, flies and lands. It has two
 * ways to fly. On its wings: they beat, the jets are cold; so it leaves, hovers
 * and lands. Gliding: the wings are locked, spread and still, they only steer;
 * it falls, unless one lights the jets. The hull never shakes: every force
 * comes in and fades away smoothly.
 * Angles in radians; heading 0 is the north, a quarter turn the east.
 */
export class Flight {
  readonly position = new THREE.Vector3();
  heading = 0;
  engines: Engines = 'asleep';
  /** standing on the sand */
  grounded = true;
  /** metres per second: ahead, to the right, up */
  ahead = 0;
  side = 0;
  up = 0;
  /** 0..1: how hard the jets push */
  thrust = 0;
  /** where the score of the start-up is, seconds */
  clock = 0;
  /** height over the sand, metres */
  height = 0;
  /** on its way down to the sand, by itself */
  landing = false;
  /** it was brought down: it lands by itself, whatever one asks, and does not leave the sand */
  broken = false;
  /** it lies there as it fell */
  private wrecked = false;
  /** 0..1: how hard the landing or the take-off blows on the sand */
  wash = 0;
  /** 0..1: how much of its speed one feels: a little on the jets, all of it in a dive */
  rush = 0;
  /** how fast the wings beat now, times per second */
  beating = 0;
  /** how far it leans to the right, radians */
  roll = 0;
  /** how far the keys turned it since the last picture, radians: the gaze goes along */
  led = 0;
  /** how many times the visitor locked the wings, or let them go, by hand; how many times they lit the jets */
  asks = 0;
  fires = 0;
  /** how many times it dived */
  dives = 0;
  /** someone on the sand, on whom it will not come down */
  bystander: Readonly<THREE.Vector3> | null = null;
  onTouch: (() => void) | null = null;
  /** the legs start to fold, or to unfold */
  onGear: ((folded: boolean) => void) | null = null;

  /** its six legs, each on its own ground */
  readonly stance: Legs;
  private readonly feet: THREE.Vector3[];
  /** how the hull moves on its legs, metres per second */
  private readonly sway = new THREE.Vector3();
  /** a foot has met the sand during this landing */
  private met = false;
  private spin = 0;
  private nose = 0;
  /** radians per second: how fast it leans and tips now; the lean it is asked for, once its wings are locked */
  private leaning = 0;
  private tipping = 0;
  private bank = 0;
  /** weights of the craft the wings carry, and which way they are asked to lean it, -1..1 */
  private load = 1;
  private lift = 0;
  /** 1 in a dive; it fades once the wings are out: the time to come up again */
  private stoop = 0;
  /** what is left of the climb the wings gave before they locked, metres per second */
  private leap = 0;
  /** when it last had some speed, on the clock of its wings since they locked, seconds */
  private moved = 0;
  /** wings to lock, or to let go: asked for and not there yet */
  private wanted: 'glide' | 'wings' | null = null;
  /** the jets were asked for before the wings could lock: they light as soon as they can */
  private eager = false;
  /** the keys that were held when the landing was asked for still are: they ask for nothing new */
  private kept = false;
  private legs: [number, number, number] = [0, 0, 0];
  /** legs asked for: 0 unfolded, 1 folded, and since when */
  private gear = 0;
  private since = 9;
  private from: [number, number, number] = [0, 0, 0];
  private beats = 0;
  /** speed of the beats while they stop, so that the wings end where they started */
  private stretch = 1;
  private climb = 0;
  private cruise = 0;
  /** seconds since it left the ground */
  private airborne = 9;
  /** 1 lying along the ground, 0 free */
  private hold = 1;
  private readonly restAt = new THREE.Vector3();
  /** how far something lifted the sand under it, metres */
  private raised = 0;
  private readonly restTurn = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly euler = new THREE.Euler();
  private readonly n = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  private readonly there = new THREE.Vector3();
  /** how it moved a moment ago, metres per second */
  private readonly before = new THREE.Vector3();
  private tail = { pitch: 0, yaw: 0 };
  private breath = 0;
  /** stones where it goes down: the nearest sand without any; when to look again, seconds */
  private readonly clearing = new THREE.Vector2();
  private crowded = false;
  private look = 0;

  constructor(readonly craft: Craft, private readonly land: Land, private readonly solids: Solids) {
    this.feet = soles(craft.rig);
    this.stance = new Legs(craft.rig, land);
  }

  get speed() {
    return Math.hypot(this.ahead, this.side, this.up);
  }

  /** Which way it goes, and how fast, metres per second: east, up, south. */
  get velocity(): Readonly<THREE.Vector3> {
    return this.before;
  }

  /** How many times its own weight the wings carry. */
  get weight() {
    return this.load;
  }

  get power() {
    return this.craft.power;
  }

  /** Wings locked, jets or not. */
  get gliding() {
    return this.power.locked;
  }

  /** Asked to change, and waiting to be fast enough, or high enough. */
  get pending() {
    return this.wanted !== null;
  }

  /** What someone else must know to see it as it is now (company/Guest.ts reads it). */
  tell(): Flown {
    const { position: p, turn: q, before: v, power } = this;
    return {
      at: [p.x, p.y, p.z], ground: p.y - this.height, turn: [q.x, q.y, q.z, q.w], speed: [v.x, v.y, v.z],
      clock: this.clock, gait: [this.cruise, this.climb], legs: this.legs, load: this.load, lift: this.lift, spin: this.spin, nose: this.nose, thrust: this.thrust, hold: this.hold,
      stands: this.grounded, lands: this.landing && !this.gliding, locked: power.locked, jets: power.jets, swept: power.swept,
    };
  }

  /** Goes on from what someone else saw of a craft (tell). */
  resume(c: Flown) {
    const [x, y, z] = c.at;
    const ahead = this.v.set(0, 0, 1).applyQuaternion(this.turn.set(...c.turn));
    this.park(x, z, Math.atan2(ahead.x, -ahead.z));
    this.clock = c.clock;
    this.engines = c.clock >= FULL ? 'running' : c.clock > 0 && !c.stands ? 'running' : c.clock > 0 ? 'waking' : 'asleep';
    if (c.stands) return;
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const [vx, vy, vz] = c.speed;
    this.position.set(x, this.land.height(x, z) + Math.max(y - c.ground, STANDING), z);
    [this.ahead, this.side, this.up] = [vx * sin - vz * cos, vx * cos + vz * sin, vy];
    this.before.set(vx, vy, vz);
    this.grounded = false;
    this.hold = 0;
    [this.cruise, this.climb] = c.gait;
    this.legs = [...c.legs];
    this.from = [...c.legs];
    this.gear = c.legs[0] > 0.5 ? 1 : 0;
    this.landing = c.lands;
    if (c.locked) this.power.lock(true);
    if (c.jets) this.power.fire(true);
  }

  /** Puts the craft on its feet, asleep, whatever it was doing; `high`: on a floor up there. */
  park(x: number, z: number, heading: number, high = 0) {
    this.position.y = high || this.land.height(x, z);
    this.heading = heading;
    this.settle(x, z);
    this.position.copy(this.restAt);
    this.turn.copy(this.restTurn);
    this.stance.plant(this.restAt, this.restTurn);
    this.sway.set(0, 0, 0);
    this.hold = 1;
    this.beating = 0;
    this.grounded = true;
    this.met = false;
    this.engines = 'asleep';
    this.power.reset();
    this.clock = this.ahead = this.side = this.up = this.spin = this.roll = this.nose = this.led = 0;
    this.thrust = this.climb = this.cruise = this.beats = this.wash = this.rush = this.lift = this.look = this.stoop = this.leap = 0;
    this.leaning = this.tipping = this.bank = 0;
    this.stretch = this.load = 1;
    this.wanted = null;
    this.eager = this.landing = this.kept = this.crowded = this.broken = this.wrecked = false;
    this.legs = [0, 0, 0];
    this.from = [0, 0, 0];
    this.gear = 0;
    this.since = this.airborne = 9;
    this.tail = { pitch: 0, yaw: 0 };
    this.apply(0);
  }

  private settle(x: number, z: number) {
    stand(this.feet, this.land, x, z, Math.PI - this.heading, this.restAt, this.restTurn, this.position.y);
    this.raised = this.land.heave.at(x, z);
  }

  /** The sand itself goes up or down under its feet, and it goes along. */
  private ride() {
    const { position: p, restAt } = this;
    if (this.land.heave.at(p.x, p.z) === this.raised) return;
    const before = restAt.y;
    this.settle(p.x, p.z);
    p.y += restAt.y - before;
    this.stance.plant(p, this.turn);
  }

  /** On its legs, it steps aside for the harvester, which stops for nothing. */
  private yields(dt: number) {
    const { position: p, restAt, solids } = this;
    const near = solids.iron(p) - BODY;
    const out = near < ASIDE_OF.near ? solids.outward(p, this.n, 3).setY(0) : null;
    if (!out || out.length() < 0.05) return this.ride();
    p.addScaledVector(out.normalize(), ASIDE_OF.pace * (1 - step(near, 0, ASIDE_OF.near)) * dt);
    const before = restAt.y;
    this.settle(p.x, p.z);
    p.y += restAt.y - before;
  }

  /** Something holds it back: this share of its speed is left. */
  slow(share: number) {
    this.ahead *= share;
    this.side *= share;
    this.up *= share;
  }

  /** Something hit it, on that side: -1 the left, 1 the right. */
  knock(side: number) {
    if (!this.grounded) this.leaning += 0.35 * side;
  }

  /** Height at which it stands: wings that beat carry part of it. */
  private get stands() {
    return this.restAt.y + SPRING.lift * clamp(this.beating / rate(this.craft.rig.file.modes.Hover));
  }

  /** On its legs the hull goes down, comes back and settles. */
  private settleDown(dt: number) {
    const { position: p, sway, restAt } = this;
    const { firm, calm } = SPRING;
    const y = this.stands;
    const n = Math.ceil(dt * 120);
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      sway.x += (firm * firm * (restAt.x - p.x) - 2 * firm * sway.x) * h;
      sway.y += (firm * firm * (y - p.y) - 2 * calm * firm * sway.y) * h;
      sway.z += (firm * firm * (restAt.z - p.z) - 2 * firm * sway.z) * h;
      p.addScaledVector(sway, h);
    }
    if (sway.lengthSq() < 1e-8 && Math.abs(y - p.y) < 1e-4) {
      sway.set(0, 0, 0);
      p.set(restAt.x, y, restAt.z);
    }
  }

  /** `at`: where in the score, seconds; once woken the craft remembers and goes faster. */
  wake(at = 0) {
    if (this.engines === 'running' || this.engines === 'waking') return;
    if (this.engines === 'asleep') {
      this.clock = at;
      this.beats = 0;
    }
    this.stretch = 1;
    this.engines = 'waking';
  }

  sleep() {
    if (!this.grounded || this.engines === 'asleep') return;
    this.clock = Math.min(this.clock, FULL);
    this.engines = 'dozing';
    // the wings must come to rest on a whole number of beats: count those that are left
    const h = 1 / 240;
    let left = 0;
    for (let t = this.clock; t > CRANK; t -= h * BACK) left += this.craft.startup.rate(t) * h;
    const end = Math.ceil(this.beats + left - 0.25);
    this.stretch = left > 0.5 ? (end - this.beats) / left : 1;
  }

  private fold(folded: boolean) {
    const to = folded ? 1 : 0;
    if (this.gear === to) return;
    this.gear = to;
    this.since = 0;
    this.from = [...this.legs];
    this.onGear?.(folded);
  }

  /** `wish` is null when nobody holds the controls. `gaze`: direction one looks at, and how high. */
  step(dt: number, wish: Wish | null, gaze: Gaze) {
    this.breath += dt;
    this.led = 0;
    // ---- engines
    if (this.engines === 'waking') {
      this.clock += dt;
      if (this.clock >= FULL) this.engines = 'running';
    } else if (this.engines === 'running') this.clock += dt;
    else if (this.engines === 'dozing') {
      this.clock -= dt * BACK;
      if (this.clock <= CRANK && this.beats % 1) this.beats = Math.round(this.beats);
      if (this.clock <= 0) {
        this.clock = 0;
        this.engines = 'asleep';
      }
    }
    const w = this.engines === 'running' && !this.broken ? wish : null;
    if (this.broken && !this.grounded) {
      if (this.power.jets) this.power.fire(false);
      if (!this.landing) this.crowded = false;
      this.landing = true;
    }

    if (this.wrecked && !this.broken) {
      // mended: back on its legs
      this.wrecked = false;
      this.settle(this.position.x, this.position.z);
      this.fold(false);
    }

    // ---- on the ground
    if (this.grounded) {
      this.wanted = null;
      if (w && w.rise > 0.3) {
        this.grounded = false;
        this.up = this.airborne = 0;
        this.met = false;
        this.before.set(0, 0, 0);
        this.sway.set(0, 0, 0);
      } else this.ahead = this.side = this.up = this.spin = 0;
    }
    if (this.grounded) this.yields(dt);
    else this.fly(dt, w, gaze);
    this.power.step(dt, this.thrust);

    // ---- legs, pair after pair
    this.since += dt;
    const { time, lag } = this.gear ? FOLD : UNFOLD;
    this.legs = this.from.map((a, i) => a + (this.gear - a) * clamp((this.since - i * lag) / time)) as [number, number, number];
    this.apply(dt);
  }

  /** The visitor asks for the ground: the craft does the rest, unless they want something else. */
  private commit(w: Wish | null) {
    if (!w) return;
    const hand = Math.max(Math.abs(w.ahead), Math.abs(w.side), w.rise);
    if (hand < 0.2) this.kept = false;
    if (w.swap || w.jets || (!this.kept && hand > 0.35)) this.landing = false;
    if (!w.land) return;
    this.landing = this.kept = true;
    this.crowded = false;
    this.look = 0;
  }

  /** How far it still goes, metres, from the moment it is asked to land. */
  get halt() {
    const v = Math.hypot(this.ahead, this.side);
    const soft = DOWN.stop / DOWN.still; // below this speed it slows down more and more gently
    return v > soft ? (v * v - soft * soft) / (2 * DOWN.stop) + soft / DOWN.still : v / DOWN.still;
  }

  /** Has it room to stand there, away from the stones, and to come down to it? */
  roomy(x: number, z: number) {
    // once it is this low, it is for them to step aside
    if (this.bystander && this.height > LIE && Math.hypot(x - this.bystander.x, z - this.bystander.z) < ASIDE) return false;
    const low = this.land.height(x, z, this.position.y) + STANDING;
    for (let y = low; y < Math.max(this.position.y, low + 1); y += 8) if (this.solids.distance(this.there.set(x, y, z)) < BODY + 0.6) return false;
    return true;
  }

  /** It comes down at x, z: are there stones? Then it goes to the nearest sand without any. */
  private survey(x: number, z: number) {
    this.crowded = !this.roomy(x, z);
    if (!this.crowded) return;
    // beyond that only the rock of the sietch can still be in the way
    for (let r = 3; r < 460; r += r < 90 ? 3 : 12)
      for (let i = 0; i < 16; i++) {
        const a = this.heading + (Math.PI * i) / 8;
        this.clearing.set(x + r * Math.sin(a), z - r * Math.cos(a));
        if (this.roomy(this.clearing.x, this.clearing.y)) return;
      }
  }

  /** Beating wings or locked ones, jets or none: what the visitor asks for, and what the flight itself commands. */
  private choose(w: Wish | null, over: number) {
    const { power } = this;
    const pace = Math.hypot(this.ahead, this.up);
    if (w?.swap) {
      this.asks++;
      this.eager = false;
      this.wanted = power.locked === (this.wanted === null) ? 'wings' : 'glide';
    }
    if (this.landing) this.wanted = power.locked ? 'wings' : null;
    if (!power.locked) {
      if (this.wanted === 'wings') this.wanted = null;
      if (this.wanted && w?.jets) this.eager = true;
      if (!this.wanted || !power.settled) return;
      const carried = this.ahead > CARRIED.from && over > CARRIED.over;
      if (this.eager ? carried : over > this.high(pace)) this.swap(true);
    } else {
      if (w?.jets) {
        power.fire(!power.jets);
        if (power.jets) this.fires++;
      }
      // no speed left to stay above the sand, nor the height to find some by falling: the wings take over
      const lighting = power.jets && power.burning < 2.6;
      const stuck = pace < SPENT.still && !power.swept && (over < this.high(pace) - SPENT.under || power.since - this.moved > SPENT.last);
      const spent = power.since > 1.6 && !lighting && (stuck || (pace < SPENT.speed && over < SPENT.over));
      if (pace > SPENT.still) this.moved = power.since;
      if (power.settled && (spent || this.wanted === 'wings')) this.swap(false);
    }
  }

  /** Height over the sand from which it can glide without its jets, when it goes that fast. */
  private high(pace: number) {
    return CARRIED.high + CARRIED.more * Math.max(CARRIED.full ** 2 - pace ** 2, 0);
  }

  private swap(glide: boolean) {
    this.wanted = null;
    this.power.lock(glide);
    this.leap = glide ? Math.max(this.up - LEAP.from * Math.max(this.ahead, 0), 0) : 0;
    this.moved = 0;
    if (glide && this.eager) {
      this.power.fire(true);
      this.fires++;
    }
    this.eager = false;
  }

  /** How far the gaze is from the heading. Far behind, it is as close by one side as by the other: it does not change its mind. */
  private off(gaze: Gaze) {
    const off = towards(this.heading, gaze.azimuth);
    return Math.abs(off) > 2.2 && off * this.spin < -0.04 ? off + 2 * Math.PI * Math.sign(this.spin) : off;
  }

  /** Turns by itself; `keys`: 0..1, how much of it is the visitor's hand, which takes the gaze along. */
  private veer(dt: number, keys: number) {
    this.heading += this.spin * dt;
    this.led = this.spin * dt * keys;
  }

  /** The wings beat: it goes where one asks, stops, hovers. */
  private flap(dt: number, w: Wish | null, gaze: Gaze, over: number): Course {
    const rise = w?.rise ?? 0;
    const sideways = w?.side ?? 0;
    // the wings are to be locked: a run, up and away, until they can be
    const run = this.wanted === 'glide';
    const ahead = run ? 1 : (w?.ahead ?? 0);
    const { beaten } = this.power;
    this.thrust += (0 - this.thrust) * ease(dt, 6);
    if (over > 6.5 || this.ahead > 26) this.fold(true); // the legs, away as soon as it leaves

    // ---- which way: towards the gaze; at speed the keys do not push it aside any more, they turn it
    const keys = sideways * step(this.ahead, 12, 26);
    const most = TURN.slow + (TURN.fast - TURN.slow) * Math.sqrt(clamp(this.ahead / SPEED.ahead));
    const steering = Math.max(Math.abs(ahead), step(Math.abs(this.ahead), 4, 16), w?.fire ? 1 : 0); // one who shoots turns to what they shoot at
    const spin = steering * clamp(this.off(gaze) * 1.9, -most, most) * (1 - Math.abs(keys)) + 0.85 * most * keys;
    this.spin += (spin - this.spin) * ease(dt, 3.2);
    this.veer(dt, Math.abs(keys));

    // ---- how fast; when it comes from a glide, the wings hold it back as they find their beat
    const near = step(over, STANDING, 9);                    // close to the sand, slowly
    const to = ahead > 0 ? ahead * SPEED.ahead * (0.25 + 0.75 * near) : ahead * SPEED.back * near;
    const slower = (to - this.ahead) * ease(dt, to > this.ahead ? 0.62 : ahead < 0 ? 1.15 : 0.55);
    this.ahead += this.ahead > SPEED.ahead ? Math.max(slower, -CATCH * (0.3 + 0.7 * beaten) * (ahead < 0 ? 1.4 : 1) * dt) : slower;
    const across = sideways * SPEED.side * near * (1 - Math.abs(keys)) * (1 - 0.7 * step(this.ahead, 12, 26));
    this.side += (across - this.side) * ease(dt, 1.6) - this.spin * Math.min(this.ahead, SPEED.ahead) * 0.28 * dt;

    // ---- up and down: the gaze leads when it flies ahead
    const lead = Math.max(this.ahead, 0) * Math.sin(clamp(gaze.pitch, -0.95, 0.8)) * step(this.ahead, 9, 24) * (ahead > 0 ? 1 : 0.35);
    const leaving = 0.16 + 0.84 * step(this.airborne, 0.5, 3.4);  // it tears itself off the sand, then soars
    let up = lead + rise * SPEED.up * leaving;
    up *= up > 0 ? 1 - step(this.position.y, LIMIT.up, LIMIT.top) : 1;
    if (run) up = Math.max(up, Math.min(1.6 * ((this.eager ? CARRIED.over : this.high(this.ahead)) + 5 - over), SPEED.up));

    // ---- attitude: it leans into its turns and into its speed
    const { modes } = this.craft.rig.file;
    this.cruise += (step(this.ahead, 7, 34) - this.cruise) * ease(dt, 1.5);
    this.climb += (clamp(this.up / 11) * (1 - 0.7 * this.cruise) - this.climb) * ease(dt, 1.5);
    const push = clamp((to - this.ahead) / 40, -1, 1);
    const slope = Math.atan2(this.up, Math.max(Math.abs(this.ahead), 14));
    return {
      up,
      quickly: 1.7,
      nose: THREE.MathUtils.degToRad(this.gait().nose + modes.Hover.nose - 8 * push * near) + slope * 0.72 * step(this.ahead, 10, 30),
      roll: clamp(Math.atan2(this.spin * this.ahead, G) * 0.62 + (this.side / SPEED.side) * 0.17, -0.85, 0.85) * near,
      low: STANDING + (LOW - STANDING) * step(this.airborne, 0.4, 2.8) + 0.055 * Math.max(this.ahead - 10, 0),
    };
  }

  /** Down to the sand, where it is: the wings stop it, it sinks, lies along the slope under it, and touches softly. */
  private descend(dt: number): Course {
    const p = this.position;
    this.thrust += (0 - this.thrust) * ease(dt, 6);
    this.spin += (0 - this.spin) * ease(dt, 3.2);
    this.veer(dt, 0);
    const [s, c] = [Math.sin(this.heading), Math.cos(this.heading)];
    const go = Math.hypot(this.ahead, this.side);
    const [vx, vz] = [s * this.ahead + c * this.side, -c * this.ahead + s * this.side];

    // ---- stones where it would stop: it goes past them first
    this.look -= dt;
    if (this.look <= 0) {
      this.look = 0.3;
      const k = Math.max(go / (2 * DOWN.stop), 1 / DOWN.still);
      if (!this.crowded || this.roomy(p.x, p.z)) this.survey(p.x + vx * k, p.z + vz * k);
    }
    let [to, across] = [0, 0];
    if (this.crowded) {
      const [dx, dz] = [this.clearing.x - p.x, this.clearing.y - p.z];
      const far = Math.max(Math.hypot(dx, dz), 1e-3);
      const k = Math.min(1.2, (9 + 0.12 * Math.max(far - 30, 0)) / far);
      [to, across] = [(dx * s - dz * c) * k, (dx * c + dz * s) * k];
    }
    const most = DOWN.stop * (0.45 + 0.55 * this.power.beaten) * dt;
    const slower = clamp((to - this.ahead) * ease(dt, DOWN.still), -most, most);
    this.ahead += slower;
    this.side += clamp((across - this.side) * ease(dt, DOWN.still), -most, most);

    // ---- how high over the place where it would stand; it waits for its legs, and for its speed to be gone
    const h = p.y - this.stands;
    if (h < OUT) this.fold(false);
    const wait = Math.max(0.12 * go, 1.7 * this.legs[2]);
    const soft = DOWN.hold / DOWN.last;
    const quickly = 12;
    const left = h + this.up / quickly - wait; // where it will be by the time it does what it is asked
    const sink = left > 0 ? DOWN.touch * (1 - step(wait, 0, 0.6)) + Math.sqrt(2 * DOWN.hold * left + soft * soft) - soft : 2 * left;
    // the sand goes up and down under it while it still moves
    const under = ((this.land.height(p.x + vx * 0.25, p.z + vz * 0.25, p.y) - this.land.height(p.x, p.z, p.y)) / 0.25) * (1 - step(h, 15, 60));
    const fastest = DOWN.beside + (DOWN.sink - DOWN.beside) * step(this.solids.distance(p) - BODY, 4, 24); // along a stone, with care
    const up = Math.max(under - (this.crowded ? 0 : Math.min(sink, fastest)), this.up - DOWN.pull / quickly);

    // ---- attitude: it rears up to stop
    this.cruise += (step(this.ahead, 7, 34) - this.cruise) * ease(dt, 1.5);
    this.climb += (0 - this.climb) * ease(dt, 1.5);
    const rear = dt > 0 ? clamp(-slower / (DOWN.stop * dt)) : 0;
    return {
      up,
      quickly,
      nose: THREE.MathUtils.degToRad(this.gait().nose + this.craft.rig.file.modes.Hover.nose) + 0.4 * rear * step(h, 1, 12),
      roll: clamp((this.side / SPEED.side) * 0.17, -0.4, 0.4),
      low: Math.min(STANDING, this.restAt.y - this.land.height(p.x, p.z, p.y)) - 0.3,
    };
  }

  /** Brought down: it falls, turning on itself, its nose first. */
  private fall(dt: number): Course {
    this.thrust += (0 - this.thrust) * ease(dt, 6);
    this.spin += (WRECK.spin * (Math.sign(this.spin) || 1) - this.spin) * ease(dt, 1.3);
    this.veer(dt, 0);
    this.fold(true);
    this.ahead += (WRECK.goes - this.ahead) * ease(dt, 0.9);
    this.side += (0 - this.side) * ease(dt, 0.9);
    const k = ease(dt, 12);
    return { up: k > 0 ? Math.max(-WRECK.falls, this.up - (G * dt) / k) : this.up, quickly: 12, nose: -WRECK.tips, roll: WRECK.roll * Math.sign(this.spin), low: -1e3 };
  }

  /** It hits the sand, and stays there as it fell. */
  private crash() {
    const { position: p, restAt, restTurn, before } = this;
    this.grounded = true;
    this.landing = this.met = false;
    this.wrecked = true;
    restTurn.multiply(WRECK.lies);
    restAt.set(p.x, this.land.height(p.x, p.z, p.y) + WRECK.high - SPRING.lift, p.z);
    this.sway.set(0.25 * before.x, -4, 0.25 * before.z);
    this.velocity.set(0, 0, 0);
    this.ahead = this.side = this.up = 0;
    this.sleep();
  }

  /** The wings are locked: they bank the craft, the bank turns it. It falls, or its jets push it. It does not stop. */
  private glide(dt: number, w: Wish | null, gaze: Gaze): Course {
    const ahead = w?.ahead ?? 0;
    const sideways = w?.side ?? 0;
    const p = this.position;
    const lost = Math.min(this.leap, GLIDE.fall * dt);
    this.leap -= lost;
    this.up -= lost;
    const climb = this.up - this.leap;
    const pace = Math.max(Math.hypot(this.ahead, climb), 6);
    const slope = Math.atan2(climb, Math.max(this.ahead, 1));
    this.fold(true);

    // ---- which way: towards the gaze, or as the keys say; at the edge of the country it comes back by itself
    const { spread } = this.power;
    const steep = Math.min(BANK.turn, BANK.load / pace);
    const most = steep * (DIVE.turn + (1 - DIVE.turn) * spread);
    const back = step(Math.hypot(p.x, p.z), LIMIT.out, LIMIT.wall);
    const home = clamp(1.5 * towards(this.heading, Math.atan2(-p.x, p.z)), -most, most);
    const hand = Math.abs(sideways);
    const free = sideways * most + (1 - hand) * clamp(1.5 * this.off(gaze), -most, most);
    const bank = ((free + (home - free) * back) / most) * BANK.lean;
    this.bank += clamp(bank - this.bank, -BANK.over * dt, BANK.over * dt);
    this.lift += (clamp(0.46 * this.leaning + 0.16 * this.roll, -1, 1) - this.lift) * ease(dt, 9);
    this.spin = (this.roll / BANK.lean) * most;
    this.veer(dt, Math.max(hand, back));

    // ---- how steep: the gaze leads; without jets, the nose goes down as the speed goes, and the speed comes back
    const { lit } = this.power;
    let path = clamp(gaze.pitch, PATH.down, PATH.up);
    if (path > 0) path *= 1 - step(p.y, LIMIT.up, LIMIT.top);
    const carried = FREE.least + (PATH.up - FREE.least) * step(pace, FREE.from, FREE.to);
    path = Math.min(path, carried + (PATH.up - carried) * lit);
    this.dive(dt, path, slope);
    const bend = clamp(2.4 * (path - slope), -steep, steep) * (1 + DIVE.keen * this.stoop);
    const to = slope + bend * dt;

    // ---- how fast: the jets push, the air holds back, a dive gives, a climb takes
    const brake = Math.max(-ahead, 0) * step(pace, GLIDE.from, GLIDE.to);
    const asked = lit * (JETS.cruise * (1 - brake) + (1 - JETS.cruise) * Math.max(ahead, 0));
    this.thrust += (asked - this.thrust) * ease(dt, 3.4);
    const thin = DIVE.air + (DIVE.lit - DIVE.air) * lit;
    const air = (FREE.air + (JETS.air - FREE.air) * lit) * (thin + (1 - thin) * spread);
    const held = air * pace * pace * (1 + GLIDE.brake * brake) + GLIDE.hold * brake;
    const fall = GLIDE.fall * (slope < 0 ? 1 + (DIVE.pull - 1) * this.stoop : 1);
    const v = Math.max(pace + (JETS.push * this.thrust - held - fall * Math.sin(slope)) * dt, 0);
    this.ahead = v * Math.cos(to);
    this.side += (0 - this.side) * ease(dt, 2.2);
    this.cruise += (1 - this.cruise) * ease(dt, 1.5);
    this.climb += (0 - this.climb) * ease(dt, 1.5);
    return { up: v * Math.sin(to) + this.leap, quickly: 14, nose: slope + 0.02 + 0.08 * spread * (1 - lit) * (1 - step(pace, 34, 62)), roll: this.bank, low: LOW + 0.05 * pace, pace: v };
  }

  /** Down goes the nose, back go the wings; they come out when one looks up again, or when the sand is near. */
  private dive(dt: number, path: number, slope: number) {
    const { power, position: p } = this;
    const over = p.y - this.land.height(p.x, p.z, p.y);
    const left = (over - LOW) / Math.max(-this.up, 1);
    if (power.swept) {
      if (left < DIVE.last || (power.steady && path > DIVE.up) || (power.turned > 2 && slope > DIVE.flat)) power.sweep(false);
    } else if (power.steady && power.since > 0.3 && this.leap < LEAP.over && path < DIVE.look && over > DIVE.over && left > DIVE.room) {
      power.sweep(true);
      this.dives++;
    }
    this.stoop = power.swept ? this.stoop + (1 - this.stoop) * ease(dt, 5) : Math.max(this.stoop - 0.35 * dt, 0);
  }

  private fly(dt: number, w: Wish | null, gaze: Gaze) {
    const p = this.position;
    this.airborne += dt;
    const over = p.y - this.land.height(p.x, p.z, p.y);
    this.commit(w);
    this.choose(w, over);
    const { gliding } = this;
    const down = this.landing && !gliding;
    if (down) {
      // does it touch the sand? Its legs take the speed that is left, and it settles on them
      this.settle(p.x, p.z);
      if (this.broken && over < FOLDED + 0.1) return this.crash();
      if (this.legs[2] === 0 && Math.hypot(this.ahead, this.side) < 1 && (p.y - this.stands) * DOWN.keen < Math.max(-this.up, DOWN.touch)) {
        this.grounded = true;
        this.landing = false;
        this.sway.copy(this.before);
        if (!this.met) this.onTouch?.();
        this.met = false;
        return;
      }
    }
    const course = gliding ? this.glide(dt, w, gaze) : down ? (this.broken ? this.fall(dt) : this.descend(dt)) : this.flap(dt, w, gaze, over);
    let { up, quickly } = course;

    // ---- the sand ahead, and under the tips of the wings when they lean: it always has the time to climb over it
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const vx = sin * this.ahead + cos * this.side;
    const vz = -cos * this.ahead + sin * this.side;
    let must = -1e9;
    // on its way down it is about to stop, and to sink more slowly: it only minds the sand it will still fly over
    const halt = down ? Math.max(Math.hypot(this.ahead, this.side) / DOWN.stop, 1e-3) : 1e9;
    for (const t of this.broken ? [] : [0.12, 0.3, 0.6, 1, 1.5, 2.1, 2.8, 3.6]) {
      const far = Math.min(t, halt) * (1 - Math.min(t, halt) / (2 * halt));
      must = Math.max(must, (this.land.height(p.x + vx * far, p.z + vz * far, p.y) + course.low - p.y) / t - (down ? 0.5 * DOWN.hold * t : 0));
    }
    if (this.ahead > 18 && !this.broken)
      for (const t of [0.2, 0.5, 1, 1.6])
        for (const tip of [-1, 1]) {
          const out = tip * TIPS.out * Math.cos(this.roll);
          const under = this.land.height(p.x + vx * t + cos * out, p.z + vz * t + sin * out, p.y);
          must = Math.max(must, (under + TIPS.over + tip * TIPS.out * Math.sin(this.roll) - p.y) / t);
        }
    if (must > up) {
      quickly = 1.7 + 5 * step(must - up, 0, 12);
      up = Math.min(must, 70);
    }
    this.up += (up - this.up) * ease(dt, quickly);
    const { pace } = course;
    if (pace) this.ahead = Math.sqrt(Math.max(pace ** 2 - (this.up - this.leap) ** 2, (0.4 * pace) ** 2));

    // ---- the stones: it sees them coming, brakes and turns aside; close to them, it follows them
    const v = this.v.set(sin * this.ahead + cos * this.side, this.up, -cos * this.ahead + sin * this.side);
    const go = v.length();
    if (go > 4) {
      const way = this.way.copy(v).divideScalar(go);
      const sight = go * 2.1;
      const room = this.solids.free(p, way, BODY + 2.5, sight);
      if (room < sight) {
        const most = 5 + room * 0.95;
        if (go > most) v.multiplyScalar(1 + (most / go - 1) * ease(dt, 6));
        const out = this.solids.outward(this.there.copy(p).addScaledVector(way, room), this.n, 5);
        out.addScaledVector(way, -out.dot(way));
        v.addScaledVector(out, Math.min((0.55 * go * go) / (room + 10), 55) * dt);
      }
    }
    const d = this.solids.distance(p) - BODY;
    if (d < 9) {
      const out = this.solids.outward(p, this.n);
      const into = -v.dot(out) - (d > 0 ? d * 3 : d * 1.5);
      if (into > 0) v.addScaledVector(out, into * (1 - Math.exp(-dt * (3 + 90 * (1 - step(d, 0.2, 4.5))))));
    }
    this.ahead = v.x * sin - v.z * cos;
    this.side = v.x * cos + v.z * sin;
    this.up = v.y;

    // ---- what the wings carry: its weight, and what it takes to change its way
    const { before } = this;
    const pull = dt > 0 ? before.sub(v).divideScalar(-dt * G) : before.set(0, 0, 0);
    pull.y += 1;
    this.load += (Math.min(pull.length(), 6.5) - this.load) * ease(dt, 4);
    before.copy(v);

    // ---- where it is now; the edge of the country is a soft wall
    const far = Math.hypot(p.x, p.z);
    const out = (p.x * v.x + p.z * v.z) / Math.max(far, 1);
    const stop = out > 0 ? 1 - step(far, LIMIT.out, LIMIT.wall) : 1;
    p.x += v.x * stop * dt;
    p.z += v.z * stop * dt;
    p.y += this.up * dt;
    // on its legs, or about to be, the slope under all of them counts, not the sand under its heart
    if (down) this.settle(p.x, p.z);
    const sand = this.land.height(p.x, p.z, p.y);
    const floor = this.gear || this.broken ? sand + FOLDED : down || this.airborne < 1.5 ? Math.min(sand + STANDING - 0.03, this.restAt.y) : sand + STANDING - 0.03;
    if (p.y < floor) {
      p.y = floor;
      this.up = Math.max(this.up, 0);
    }

    // ---- its attitude follows
    const firm = gliding ? FIRM.locked : FIRM.wings;
    [this.nose, this.tipping] = follow(this.nose, this.tipping, clamp(course.nose, gliding ? -1.1 : -0.7, gliding ? 0.95 : 0.7), firm, dt);
    [this.roll, this.leaning] = follow(this.roll, this.leaning, course.roll, firm, dt);
    if (!gliding) this.bank = this.roll;
  }

  private gait(): Gait {
    const { Hover, Cruise, Climb } = this.craft.rig.file.modes;
    return mixGait(mixGait(Hover, Cruise, this.cruise), Climb, this.climb);
  }

  /** The craft as it is at this moment. */
  private apply(dt: number) {
    const { craft } = this;
    const { startup, power } = craft;
    // from the ground to the air and back, without a step: it already lies along the slope when it touches it
    const down = this.landing && !this.gliding;
    const leaving = !this.grounded && !down && !this.gliding && this.airborne < LEAVE.time;
    if (leaving) this.settle(this.position.x, this.position.z);
    const high = this.position.y - this.restAt.y;
    const lie = this.grounded ? 1 : down ? 1 - step(high, 0.3, LIE) : leaving ? 1 - step(high, LEAVE.from, LEAVE.to) : 0;
    this.hold += (lie - this.hold) * ease(dt, this.grounded ? DOWN.keen : down ? 9 : leaving ? 5 : 1.9);
    if (this.grounded && this.hold > 0.999) this.hold = 1;
    if (this.grounded) {
      this.roll += (0 - this.roll) * ease(dt, DOWN.keen);
      this.leaning = this.tipping = 0;
    }
    this.euler.set(-this.nose, Math.PI - this.heading, this.roll, 'YXZ');
    this.turn.setFromEuler(this.euler);
    if (this.hold > 0) this.turn.slerp(this.restTurn, this.hold);
    if (this.grounded) this.settleDown(dt);
    if (dt > 0) this.stance.move(dt, this.position, this.turn, this.legs, this.grounded ? 'stand' : down ? 'land' : 'fly');
    if (down && !this.met && this.stance.standing > 0) {
      this.met = true;
      this.onTouch?.();
    } else if (!down && !this.grounded) this.met = false;
    this.height = this.position.y - this.land.height(this.position.x, this.position.z, this.position.y);
    craft.group.position.copy(this.position);
    craft.group.quaternion.copy(this.turn);

    const { modes } = craft.rig.file;
    const g = this.gait();
    const t = this.clock;
    this.beating = t < CRANK ? 0 : t < FULL ? startup.rate(t) * this.stretch : power.rate(rate(g));
    this.beats += this.beating * dt;
    const wings = (at: number, side: 1 | -1) => (t < FULL ? startup.blades(t, at) : power.blades(g, at, this.load, side * this.lift));
    // a tail that beats against the lean of the hull, or one that steers it
    const flown = power.beaten;
    const deg = THREE.MathUtils.radToDeg;
    this.tail.pitch += (flown * (g.tail - modes.Hover.tail + deg(this.nose) * 0.35) - (1 - flown) * 1.6 * (this.load - 1) - this.tail.pitch) * ease(dt, 1.8);
    this.tail.yaw += (deg(this.spin) * 0.42 - this.tail.yaw) * ease(dt, 1.8);
    const pose: Pose = {
      blades: wings(this.beats, 1),
      right: flown < 1 ? wings(this.beats, -1) : undefined,
      legs: this.legs,
      steps: this.stance.steps,
      tailPitch: (this.tail.pitch + 0.5 * flown * Math.sin(this.breath * 0.9)) * (1 - this.hold),
      tailYaw: this.tail.yaw * (1 - this.hold),
    };
    if (this.engines !== 'asleep' || dt === 0 || this.hold < 1 || this.sway.lengthSq() > 0) craft.pose(pose, startup.lamps(t, power.flame));
    const strength = clamp(this.beating / rate(modes.Hover));
    const rush = this.grounded ? 0 : Math.max(step(this.speed, RUSH.from, RUSH.to), this.stoop * step(this.speed, RUSH.dive, RUSH.full));
    this.rush += (rush - this.rush) * ease(dt, RUSH.comes);
    if (this.rush < 1e-3) this.rush = 0;
    this.wash = Math.max(
      strength * (1 - step(this.height, 5, 26)),
      0.75 * power.lit * (1 - step(this.height, 9, 24)),
      RUSH.wake * rush * (1 - step(this.height, RUSH.low, RUSH.high)),
    );
    craft.beat = { at: this.beats, rate: this.beating, blades: (at) => wings(at, 1) };
    craft.flow(dt * (6 + 16 * this.thrust));
    craft.group.updateMatrixWorld(true);
  }
}
