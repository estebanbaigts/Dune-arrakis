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
/** metres per second */
const SPEED = { ahead: 46, boost: 118, back: 13, side: 15, up: 13, down: 11 };
/** radians per second: the craft turns towards the gaze */
const TURN = { slow: 1.25, fast: 0.62 };
/** height of the heart of the craft over the sand: on its legs; the lowest it flies with folded legs */
const STANDING = 2.7;
const LOW = 4.6;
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

export type Engines = 'asleep' | 'waking' | 'running' | 'dozing';

/**
 * How the ornithopter wakes, leaves the ground, flies and lands. The hull never
 * shakes: every force comes in and fades away smoothly; only the wings are
 * violent. Angles in radians; heading 0 is the north, a quarter turn the east.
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
  /** 0..1: the jets are pushed */
  boost = 0;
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
  onTouch: (() => void) | null = null;
  /** the legs start to fold, or to unfold */
  onGear: ((folded: boolean) => void) | null = null;

  private readonly feet: THREE.Vector3[];
  private spin = 0;
  private roll = 0;
  private nose = 0;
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

  /** Puts the craft on its feet, asleep, whatever it was doing. */
  park(x: number, z: number, heading: number) {
    this.heading = heading;
    this.settle(x, z);
    this.position.copy(this.restAt);
    this.turn.copy(this.restTurn);
    this.hold = 1;
    this.grounded = true;
    this.engines = 'asleep';
    this.clock = this.ahead = this.side = this.up = this.spin = this.roll = this.nose = 0;
    this.boost = this.climb = this.cruise = this.beats = this.wash = 0;
    this.stretch = 1;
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
  step(dt: number, wish: Wish | null, gaze: { azimuth: number; pitch: number }) {
    this.breath += dt;
    this.steep += dt;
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
    const running = this.engines === 'running';
    const w = running ? wish : null;

    // ---- on the ground
    if (this.grounded) {
      if (w && w.rise > 0.3) {
        this.grounded = false;
        this.up = this.airborne = 0;
      } else {
        this.ahead = this.side = this.up = this.spin = 0;
        this.boost += (0 - this.boost) * ease(dt, 3);
      }
    }
    if (!this.grounded) this.fly(dt, w, gaze);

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

  private fly(dt: number, w: Wish | null, gaze: { azimuth: number; pitch: number }) {
    const p = this.position;
    this.airborne += dt;
    const ahead = w?.ahead ?? 0;
    const sideways = w?.side ?? 0;
    const rise = w?.rise ?? 0;
    const under = this.land.height(p.x, p.z);
    const over = p.y - under;
    const landing = over < 24 && rise < 0 && this.ahead < 24;
    const fast = !!w?.fast && ahead > 0.1 && !landing;
    this.boost += ((fast ? 1 : 0) - this.boost) * ease(dt, fast ? 1.5 : 0.9);

    // ---- legs: out when it goes down, low and slow; away as soon as it leaves
    if (landing && over < 17) this.fold(false);
    else if ((over > 6.5 && rise >= 0) || this.ahead > 26) this.fold(true);

    // ---- which way
    const quick = clamp(this.ahead / SPEED.boost);
    const most = TURN.slow + (TURN.fast - TURN.slow) * Math.sqrt(quick);
    const steering = Math.max(Math.abs(ahead), step(Math.abs(this.ahead), 4, 16), 0);
    const off = towards(this.heading, gaze.azimuth);
    const lean = quick > 0.12 ? sideways * 0.35 : 0;       // at speed, sideways means a harder turn
    const spin = steering * clamp(off * 1.9 + lean, -most, most);
    this.spin += (spin - this.spin) * ease(dt, 3.2);
    this.heading += this.spin * dt;

    // ---- how fast
    const near = step(over, STANDING, 9);                    // close to the sand, slowly
    const top = SPEED.ahead + (SPEED.boost - SPEED.ahead) * this.boost;
    const to = ahead > 0 ? ahead * top * (0.25 + 0.75 * near) : ahead * SPEED.back * near;
    this.ahead += (to - this.ahead) * ease(dt, to > this.ahead ? 0.62 : ahead < 0 ? 1.15 : 0.55);
    const across = sideways * SPEED.side * near * (1 - 0.7 * step(this.ahead, 12, 40));
    this.side += (across - this.side) * ease(dt, 1.6) - this.spin * this.ahead * 0.28 * dt;

    // ---- a place to stand: if nobody steers it goes there by itself
    let aside = 0;
    this.look -= dt;
    if (!landing) this.look = 0;
    else if (this.look <= 0) {
      this.look = 0.4;
      this.found = this.seek();
    }
    if (landing && this.found && !ahead && !sideways) {
      const [dx, dz] = [this.clearing.x - p.x, this.clearing.y - p.z];
      aside = Math.hypot(dx, dz);
      const [s, c] = [Math.sin(this.heading), Math.cos(this.heading)];
      const most = Math.min(1, 9 / Math.max(aside, 1e-3));
      this.ahead += ((dx * s - dz * c) * most * 0.75 - this.ahead) * ease(dt, 1.5);
      this.side += ((dx * c + dz * s) * most * 0.75 - this.side) * ease(dt, 1.5);
    }

    // ---- up and down: the gaze leads when it flies ahead
    const lead = Math.max(this.ahead, 0) * Math.sin(clamp(gaze.pitch, -0.95, 0.8)) * step(this.ahead, 9, 24) * (ahead > 0 ? 1 : 0.35);
    const leaving = 0.16 + 0.84 * step(this.airborne, 0.5, 3.4);  // it tears itself off the sand, then soars
    let vertical = lead + (rise > 0 ? rise * SPEED.up * leaving : rise * Math.min(SPEED.down, 0.7 + 0.75 * Math.max(over - STANDING, 0)));
    vertical *= vertical > 0 ? 1 - step(p.y, LIMIT.up, LIMIT.top) : 1;
    if (aside > 2.5) vertical = Math.max(vertical, 1.2 * (7 - over));
    let quickly = 1.7;
    // the sand ahead: it always has the time to climb over it
    const [sin, cos] = [Math.sin(this.heading), Math.cos(this.heading)];
    const vx = sin * this.ahead + cos * this.side;
    const vz = -cos * this.ahead + sin * this.side;
    const low = this.gear === 0 && rise < 0 ? STANDING - 0.02 : STANDING + (LOW - STANDING) * step(this.airborne, 0.4, 2.8) + 0.055 * Math.max(this.ahead - 10, 0);
    let must = -1e9;
    for (const t of [0.12, 0.3, 0.6, 1, 1.5, 2.1, 2.8, 3.6]) {
      const h = this.land.height(p.x + vx * t, p.z + vz * t) + low;
      must = Math.max(must, (h - p.y) / t);
    }
    if (must > vertical) {
      quickly = 1.7 + 5 * step(must - vertical, 0, 12);
      vertical = Math.min(must, 70);
    }
    this.up += (vertical - this.up) * ease(dt, quickly);

    // ---- the stones: it sees them coming, brakes and turns aside; close to them, it follows them
    const v = this.v.set(vx, this.up, vz);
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

    // ---- attitude: it leans into its turns and into its speed
    const { modes } = this.craft.rig.file;
    this.cruise += (step(this.ahead, 7, 34) - this.cruise) * ease(dt, 1.5);
    this.climb += (clamp(this.up / 11) * (1 - 0.7 * this.cruise) - this.climb) * ease(dt, 1.5);
    const g = this.gait();
    const push = clamp((to - this.ahead) / 40, -1, 1);
    const slope = Math.atan2(this.up, Math.max(Math.abs(this.ahead), 14));
    const nose = THREE.MathUtils.degToRad(g.nose + modes.Hover.nose - 8 * push * near) + slope * 0.72 * step(this.ahead, 10, 30);
    const roll = clamp(Math.atan2(this.spin * this.ahead, G) * 0.62 + (this.side / SPEED.side) * 0.17, -0.85, 0.85) * near;
    this.nose += (clamp(nose, -0.7, 0.7) - this.nose) * ease(dt, 2.4);
    this.roll += (roll - this.roll) * ease(dt, 2.6);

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
    return mixGait(mixGait(Hover, Cruise, this.cruise), Climb, Math.max(this.climb, 0.75 * this.boost));
  }

  /** The craft as it is at this moment. */
  private apply(dt: number) {
    const { craft } = this;
    // from the ground to the air and back, without a step
    this.hold += ((this.grounded ? 1 : 0) - this.hold) * (this.grounded ? ease(dt, 5.5) : ease(dt, 1.9));
    if (this.grounded && this.hold > 0.999) this.hold = 1;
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
    this.beating = t < CRANK ? 0 : t < FULL ? craft.startup.rate(t) * this.stretch : rate(g);
    this.beats += this.beating * dt;
    const blades = t < FULL ? craft.startup.blades(t, this.beats) : craft.wings.beat(g, this.beats, 1);
    this.tail.pitch += (g.tail - modes.Hover.tail + THREE.MathUtils.radToDeg(this.nose) * 0.35 - this.tail.pitch) * ease(dt, 1.8);
    this.tail.yaw += (THREE.MathUtils.radToDeg(this.spin) * 0.42 - this.tail.yaw) * ease(dt, 1.8);
    const pose: Pose = {
      blades,
      legs: this.legs,
      tailPitch: this.tail.pitch * (1 - this.hold) + 0.5 * Math.sin(this.breath * 0.9) * (1 - this.hold),
      tailYaw: this.tail.yaw * (1 - this.hold),
    };
    const push = 0.16 * step(this.ahead, 5, 45) + 0.5 * this.boost;
    if (this.engines !== 'asleep' || dt === 0 || this.hold < 1) craft.pose(pose, craft.startup.lamps(t, t >= FULL ? push : 0));
    const strength = clamp(this.beating / rate(modes.Hover));
    this.wash = strength * (1 - step(this.height, 5, 26));
    craft.beat = { at: this.beats, rate: this.beating, blades: t < FULL ? (at) => craft.startup.blades(t, at) : (at) => craft.wings.beat(g, at, 1) };
    craft.flow(dt * (6 + 16 * this.boost));
    craft.group.updateMatrixWorld(true);
  }
}
