import * as THREE from 'three';
import type { Craft } from '../craft/Craft';
import type { Gait, Pose } from '../craft/Rig';
import { mixGait, rate } from '../craft/Gait';
import { CRANK, FULL } from '../craft/Startup';
import type { Land } from '../world/Land';
import type { Wish } from './Controls';
import type { Solids } from './Solids';
import { soles, stand } from './stance';

const G = 9.81;
/** on its wings, metres per second */
const SPEED = { ahead: 46, back: 13, side: 15, up: 13, down: 11 };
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
 * Wings locked: how far the craft leans, radians, and how fast it goes from one side to the other, radians per second;
 * how sharply it turns: radians per second, and metres per second squared.
 */
const BANK = { lean: 1.08, over: 2.1, turn: 0.9, load: 55 };
/** how firmly the hull takes the attitude it is asked, on its wings and with locked ones, per second */
const FIRM = { wings: 3.8, locked: 6.5 };
/** the path it can take with locked wings, radians: how steep down, up; what the key that goes down adds to the gaze */
const PATH = { down: -1.05, up: 0.8, key: 0.42 };
/**
 * When the wings may lock: speed and height for jets that will be lit at once; without them, height at full speed, and
 * what it takes more for each (m/s)² that is missing: it must find its speed by falling.
 */
const CARRIED = { from: 24, over: 9, high: 18, more: 0.022, full: 40 };
/** they beat again by themselves near the sand, below this height and this speed; anywhere, below the last one */
const SPENT = { over: 26, speed: 27, still: 12 };
/** metres per second, each second: how hard the wings hold back a craft that comes from a glide */
const CATCH = 17;
/** height of the heart of the craft over the sand: on its legs; the lowest it flies with folded legs */
const STANDING = 2.7;
const LOW = 4.6;
/** half its span, and how far under them the sand must stay */
const TIPS = { out: 12.5, over: 1.5 };
/** room between its heart and a stone: the hull, and most of the wings */
const BODY = 6.2;
/** the steepest sand it can stand on: how upright the ground faces */
const FLAT = Math.cos(THREE.MathUtils.degToRad(19));
/** the sand it looks for when it goes down, and how far around it looks, metres */
const LEVEL = Math.cos(THREE.MathUtils.degToRad(12));
const AROUND = [0, 6, 12, 20, 30, 42, 56, 72];
/** a leg takes this long to fold, each pair this much after the one before, seconds */
const FOLD = { time: 1.7, lag: 0.2 };
/** the sleep plays the start-up backwards, a little faster */
const BACK = 1.45;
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
interface Gaze {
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
  /** asked to land on a slope that is too steep, seconds ago */
  steep = 9;
  /** 0..1: how hard the landing or the take-off blows on the sand */
  wash = 0;
  /** how fast the wings beat now, times per second */
  beating = 0;
  /** how far it leans to the right, radians */
  roll = 0;
  /** how far the keys turned it since the last picture, radians: the gaze goes along */
  led = 0;
  /** how many times the visitor locked the wings, or let them go, by hand; how many times they lit the jets */
  asks = 0;
  fires = 0;
  onTouch: (() => void) | null = null;
  /** the legs start to fold, or to unfold */
  onGear: ((folded: boolean) => void) | null = null;

  private readonly feet: THREE.Vector3[];
  private spin = 0;
  private nose = 0;
  /** radians per second: how fast it leans and tips now; the lean it is asked for, once its wings are locked */
  private leaning = 0;
  private tipping = 0;
  private bank = 0;
  /** weights of the craft the wings carry, and which way they are asked to lean it, -1..1 */
  private load = 1;
  private lift = 0;
  /** wings to lock, or to let go: asked for and not there yet */
  private wanted: 'glide' | 'wings' | null = null;
  /** the jets were asked for before the wings could lock: they light as soon as they can */
  private eager = false;
  /** seconds spent asking for the ground */
  private sinking = 0;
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
  /** where it will stand, once it goes down; when to look again, seconds */
  private readonly clearing = new THREE.Vector2();
  private look = 0;
  private found = false;

  constructor(private readonly craft: Craft, private readonly land: Land, private readonly solids: Solids) {
    this.feet = soles(craft.rig);
  }

  get speed() {
    return Math.hypot(this.ahead, this.side, this.up);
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

  /** Puts the craft on its feet, asleep, whatever it was doing. */
  park(x: number, z: number, heading: number) {
    this.heading = heading;
    this.settle(x, z);
    this.position.copy(this.restAt);
    this.turn.copy(this.restTurn);
    this.hold = 1;
    this.grounded = true;
    this.engines = 'asleep';
    this.power.reset();
    this.clock = this.ahead = this.side = this.up = this.spin = this.roll = this.nose = this.led = 0;
    this.thrust = this.climb = this.cruise = this.beats = this.wash = this.lift = this.sinking = 0;
    this.leaning = this.tipping = this.bank = 0;
    this.stretch = this.load = 1;
    this.wanted = null;
    this.eager = false;
    this.legs = [0, 0, 0];
    this.from = [0, 0, 0];
    this.gear = 0;
    this.since = this.airborne = this.steep = 9;
    this.tail = { pitch: 0, yaw: 0 };
    this.apply(0);
  }

  private settle(x: number, z: number) {
    stand(this.feet, this.land, x, z, Math.PI - this.heading, this.restAt, this.restTurn);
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
    this.steep += dt;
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
    const w = this.engines === 'running' ? wish : null;

    // ---- on the ground
    if (this.grounded) {
      this.wanted = null;
      if (w && w.rise > 0.3) {
        this.grounded = false;
        this.up = this.airborne = 0;
        this.before.set(0, 0, 0);
      } else this.ahead = this.side = this.up = this.spin = 0;
    }
    if (!this.grounded) this.fly(dt, w, gaze);
    this.power.step(dt, this.thrust);

    // ---- legs, pair after pair
    this.since += dt;
    this.legs = this.from.map((a, i) => a + (this.gear - a) * clamp((this.since - i * FOLD.lag) / FOLD.time)) as [number, number, number];
    this.apply(dt);
  }

  /** The nearest place flat enough to stand on; false if there is none around. */
  private seek() {
    const { x, z } = this.position;
    let best = FLAT;
    let found = false;
    for (const r of AROUND) {
      const n = r ? 12 : 1;
      for (let i = 0; i < n; i++) {
        const a = this.heading + (2 * Math.PI * i) / n;
        const [px, pz] = [x + r * Math.sin(a), z - r * Math.cos(a)];
        const { y } = this.land.normal(px, pz, this.n, 5);
        if (y <= best) continue;
        best = y;
        found = true;
        this.clearing.set(px, pz);
      }
      if (best > LEVEL) break;
    }
    return found;
  }

  /** Beating wings or locked ones, jets or none: what the visitor asks for, and what the flight itself commands. */
  private choose(dt: number, w: Wish | null, over: number) {
    const { power } = this;
    const rise = w?.rise ?? 0;
    const pace = Math.hypot(this.ahead, this.up);
    if (w?.swap) {
      this.asks++;
      this.eager = false;
      this.wanted = power.locked === (this.wanted === null) ? 'wings' : 'glide';
    }
    if (!power.locked) {
      if (this.wanted === 'wings' || (rise < 0 && over < 24)) this.wanted = null;
      if (this.wanted && w?.jets) this.eager = true;
      if (!this.wanted || !power.settled) return;
      const carried = this.ahead > CARRIED.from && over > CARRIED.over;
      if (this.eager ? carried : over > this.high(pace)) this.swap(true);
    } else {
      if (w?.jets) {
        power.fire(!power.jets);
        if (power.jets) this.fires++;
      }
      // asking for the ground when it is near, or no speed left to stay above it: the wings take over
      this.sinking = rise < 0 && over < 34 ? this.sinking + dt : 0;
      const lighting = power.jets && power.burning < 2.6;
      const spent = power.since > 1.6 && !lighting && (pace < SPENT.still || (pace < SPENT.speed && over < SPENT.over));
      if (power.settled && (spent || this.sinking > 0.25 || this.wanted === 'wings')) this.swap(false);
    }
  }

  /** Height over the sand from which it can glide without its jets, when it goes that fast. */
  private high(pace: number) {
    return CARRIED.high + CARRIED.more * Math.max(CARRIED.full ** 2 - pace ** 2, 0);
  }

  private swap(glide: boolean) {
    this.wanted = null;
    this.sinking = 0;
    this.power.lock(glide);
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
    const landing = over < 24 && rise < 0 && this.ahead < 24;
    const { beaten } = this.power;
    this.thrust += (0 - this.thrust) * ease(dt, 6);

    // ---- legs: out when it goes down, low and slow; away as soon as it leaves
    if (landing && over < 17) this.fold(false);
    else if ((over > 6.5 && rise >= 0) || this.ahead > 26) this.fold(true);

    // ---- which way: towards the gaze; at speed the keys do not push it aside any more, they turn it
    const keys = sideways * step(this.ahead, 12, 26);
    const most = TURN.slow + (TURN.fast - TURN.slow) * Math.sqrt(clamp(this.ahead / SPEED.ahead));
    const steering = Math.max(Math.abs(ahead), step(Math.abs(this.ahead), 4, 16), 0);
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

    // ---- a place to stand: if nobody steers it goes there by itself
    let aside = 0;
    this.look -= dt;
    if (!landing) this.look = 0;
    else if (this.look <= 0) {
      this.look = 0.4;
      this.found = this.seek();
    }
    if (landing && this.found && !ahead && !sideways) {
      const [dx, dz] = [this.clearing.x - this.position.x, this.clearing.y - this.position.z];
      aside = Math.hypot(dx, dz);
      const [s, c] = [Math.sin(this.heading), Math.cos(this.heading)];
      const most = Math.min(1, 9 / Math.max(aside, 1e-3));
      this.ahead += ((dx * s - dz * c) * most * 0.75 - this.ahead) * ease(dt, 1.5);
      this.side += ((dx * c + dz * s) * most * 0.75 - this.side) * ease(dt, 1.5);
    }

    // ---- up and down: the gaze leads when it flies ahead
    const lead = Math.max(this.ahead, 0) * Math.sin(clamp(gaze.pitch, -0.95, 0.8)) * step(this.ahead, 9, 24) * (ahead > 0 ? 1 : 0.35);
    const leaving = 0.16 + 0.84 * step(this.airborne, 0.5, 3.4);  // it tears itself off the sand, then soars
    let up = lead + (rise > 0 ? rise * SPEED.up * leaving : rise * Math.min(SPEED.down, 0.6 + 0.62 * Math.max(over - STANDING, 0)));
    up *= up > 0 ? 1 - step(this.position.y, LIMIT.up, LIMIT.top) : 1;
    if (aside > 2.5) up = Math.max(up, 1.2 * (7 - over));
    if (run) up = Math.max(up, Math.min(1.6 * ((this.eager ? CARRIED.over : this.high(this.ahead)) + 5 - over), SPEED.up));

    // ---- attitude: it leans into its turns and into its speed
    const { modes } = this.craft.rig.file;
    this.cruise += (step(this.ahead, 7, 34) - this.cruise) * ease(dt, 1.5);
    this.climb += (clamp(this.up / 11) * (1 - 0.7 * this.cruise) - this.climb) * ease(dt, 1.5);
    const push = clamp((to - this.ahead) / 40, -1, 1);
    const slope = Math.atan2(this.up, Math.max(Math.abs(this.ahead), 14));
    return {
      up,
      quickly: landing ? 1.7 + 2.6 * (1 - step(over, 4, 14)) : 1.7,  // softly onto its legs
      nose: THREE.MathUtils.degToRad(this.gait().nose + modes.Hover.nose - 8 * push * near) + slope * 0.72 * step(this.ahead, 10, 30),
      roll: clamp(Math.atan2(this.spin * this.ahead, G) * 0.62 + (this.side / SPEED.side) * 0.17, -0.85, 0.85) * near,
      low: this.gear === 0 && rise < 0 ? STANDING - 0.02 : STANDING + (LOW - STANDING) * step(this.airborne, 0.4, 2.8) + 0.055 * Math.max(this.ahead - 10, 0),
    };
  }

  /** The wings are locked: they bank the craft, the bank turns it. It falls, or its jets push it. It does not stop. */
  private glide(dt: number, w: Wish | null, gaze: Gaze): Course {
    const ahead = w?.ahead ?? 0;
    const sideways = w?.side ?? 0;
    const p = this.position;
    const pace = Math.max(Math.hypot(this.ahead, this.up), 6);
    const slope = Math.atan2(this.up, Math.max(this.ahead, 1));
    this.fold(true);

    // ---- which way: towards the gaze, or as the keys say; at the edge of the country it comes back by itself
    const most = Math.min(BANK.turn, BANK.load / pace);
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
    let path = clamp(gaze.pitch + PATH.key * Math.min(w?.rise ?? 0, 0), PATH.down, PATH.up);
    if (path > 0) path *= 1 - step(p.y, LIMIT.up, LIMIT.top);
    const carried = FREE.least + (PATH.up - FREE.least) * step(pace, FREE.from, FREE.to);
    path = Math.min(path, carried + (PATH.up - carried) * lit);
    const bend = clamp(2.4 * (path - slope), -most, most);
    const to = slope + bend * dt;

    // ---- how fast: the jets push, the air holds back, a dive gives, a climb takes
    const brake = Math.max(-ahead, 0) * step(pace, GLIDE.from, GLIDE.to);
    const asked = lit * (JETS.cruise * (1 - brake) + (1 - JETS.cruise) * Math.max(ahead, 0));
    this.thrust += (asked - this.thrust) * ease(dt, 3.4);
    const air = FREE.air + (JETS.air - FREE.air) * lit;
    const held = air * pace * pace * (1 + GLIDE.brake * brake) + GLIDE.hold * brake;
    const v = Math.max(pace + (JETS.push * this.thrust - held - GLIDE.fall * Math.sin(slope)) * dt, 0);
    this.ahead = v * Math.cos(to);
    this.side += (0 - this.side) * ease(dt, 2.2);
    this.cruise += (1 - this.cruise) * ease(dt, 1.5);
    this.climb += (0 - this.climb) * ease(dt, 1.5);
    return { up: v * Math.sin(to), quickly: 14, nose: slope + 0.02 + 0.08 * (1 - lit) * (1 - step(pace, 34, 62)), roll: this.bank, low: LOW + 0.05 * pace, pace: v };
  }

  private fly(dt: number, w: Wish | null, gaze: Gaze) {
    const p = this.position;
    this.airborne += dt;
    const rise = w?.rise ?? 0;
    const over = p.y - this.land.height(p.x, p.z);
    this.choose(dt, w, over);
    const { gliding } = this;
    const course = gliding ? this.glide(dt, w, gaze) : this.flap(dt, w, gaze, over);
    let { up, quickly } = course;

    // ---- the sand ahead, and under the tips of the wings when they lean: it always has the time to climb over it
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const vx = sin * this.ahead + cos * this.side;
    const vz = -cos * this.ahead + sin * this.side;
    let must = -1e9;
    // slowly down to its place, legs out: it only minds the sand right under it, or it would never end its descent
    const farthest = this.gear === 0 && rise < 0 && Math.hypot(this.ahead, this.side) < 9 ? 1 : 3.6;
    for (const t of [0.12, 0.3, 0.6, 1, 1.5, 2.1, 2.8, 3.6]) if (t <= farthest) must = Math.max(must, (this.land.height(p.x + vx * t, p.z + vz * t) + course.low - p.y) / t);
    if (this.ahead > 18)
      for (const t of [0.2, 0.5, 1, 1.6])
        for (const tip of [-1, 1]) {
          const out = tip * TIPS.out * Math.cos(this.roll);
          const under = this.land.height(p.x + vx * t + cos * out, p.z + vz * t + sin * out);
          must = Math.max(must, (under + TIPS.over + tip * TIPS.out * Math.sin(this.roll) - p.y) / t);
        }
    if (must > up) {
      quickly = 1.7 + 5 * step(must - up, 0, 12);
      up = Math.min(must, 70);
    }
    this.up += (up - this.up) * ease(dt, quickly);
    const { pace } = course;
    if (pace) this.ahead = Math.sqrt(Math.max(pace ** 2 - this.up ** 2, (0.4 * pace) ** 2));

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
    const floor = this.land.height(p.x, p.z) + (this.gear === 0 ? STANDING - 0.03 : 3.2);
    if (p.y < floor) {
      p.y = floor;
      this.up = Math.max(this.up, 0);
    }

    // ---- its attitude follows
    const firm = gliding ? FIRM.locked : FIRM.wings;
    [this.nose, this.tipping] = follow(this.nose, this.tipping, clamp(course.nose, gliding ? -1.1 : -0.7, gliding ? 0.95 : 0.7), firm, dt);
    [this.roll, this.leaning] = follow(this.roll, this.leaning, course.roll, firm, dt);
    if (!gliding) this.bank = this.roll;

    // ---- does it touch the sand?
    if (this.gear === 0 && rise < 0 && over < STANDING + 0.25 && this.since > FOLD.time + 2 * FOLD.lag && this.hold < 0.02) {
      if (this.land.normal(p.x, p.z, this.n, 5).y > FLAT) {
        this.settle(p.x, p.z);
        this.grounded = true;
        this.onTouch?.();
      } else this.steep = 0;
    }
  }

  private gait(): Gait {
    const { Hover, Cruise, Climb } = this.craft.rig.file.modes;
    return mixGait(mixGait(Hover, Cruise, this.cruise), Climb, this.climb);
  }

  /** The craft as it is at this moment. */
  private apply(dt: number) {
    const { craft } = this;
    const { startup, power } = craft;
    // from the ground to the air and back, without a step
    this.hold += ((this.grounded ? 1 : 0) - this.hold) * (this.grounded ? ease(dt, 5.5) : ease(dt, 1.9));
    if (this.grounded && this.hold > 0.999) this.hold = 1;
    if (this.grounded) {
      this.roll += (0 - this.roll) * ease(dt, 5.5);
      this.leaning = this.tipping = 0;
    }
    this.euler.set(-this.nose, Math.PI - this.heading, this.roll, 'YXZ');
    this.turn.setFromEuler(this.euler);
    if (this.hold > 0) this.turn.slerp(this.restTurn, this.hold);
    if (this.grounded) this.position.lerp(this.restAt, ease(dt, 5.5));
    this.height = this.position.y - this.land.height(this.position.x, this.position.z);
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
      tailPitch: (this.tail.pitch + 0.5 * flown * Math.sin(this.breath * 0.9)) * (1 - this.hold),
      tailYaw: this.tail.yaw * (1 - this.hold),
    };
    if (this.engines !== 'asleep' || dt === 0 || this.hold < 1) craft.pose(pose, startup.lamps(t, power.flame));
    const strength = clamp(this.beating / rate(modes.Hover));
    this.wash = Math.max(strength * (1 - step(this.height, 5, 26)), 0.75 * power.lit * (1 - step(this.height, 9, 24)));
    craft.beat = { at: this.beats, rate: this.beating, blades: (at) => wings(at, 1) };
    craft.flow(dt * (6 + 16 * this.thrust));
    craft.group.updateMatrixWorld(true);
  }
}
