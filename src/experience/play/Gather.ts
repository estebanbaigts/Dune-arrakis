import * as THREE from 'three';
import type { Pit } from '../spice/Pit';
import { Vein } from '../spice/Vein';
import type { Wish } from './Controls';
import { Scoop } from './Scoop';

/**
 * Seconds: one bends down, the grains come into the picture, one is down there; one gets up, the grains leave it, one
 * stands. `swap`: from then on nothing but the grains is drawn, or nothing but the desert: what it was stays, and fades.
 */
const DOWN = { bends: 1.05, swap: 0.72, fades: [0.72, 1.12], comes: [0.6, 2.1] } as const;
const UP = { swap: 0.24, fades: [0.24, 0.62], leaves: 0.7, stands: 1.35 } as const;
/**
 * Down on one's heels: how long it takes, seconds, and to stand again; where the eye is then, metres over one's feet and
 * ahead of them; how far down it looks, radians, and how much it follows the hand, radians for a metre of it.
 */
const HEELS = { down: 0.75, up: 0.7, high: 0.98, ahead: 0.02, looks: -1.0, follows: [0.42, 0.5] } as const;
/**
 * So little of it left where the hand may go, 0..1, and there is nothing worth it any more: some hundred grams, in little
 * more than half a minute. Whoever stands up with so little more than that left does not come back to it. Around the middle, metres.
 */
const LEAN = { left: 0.78, more: 0.03, wide: 0.19 } as const;
/** Seen through the lens, one takes from so wide a place, metres. */
const LENS = 0.1;
/** The eye above the grains, as the desert is lost sight of: how high, how far before it. */
const LOW = { high: 0.3, back: 0.23 } as const;
/** From there to the grains: how high, how far before what one looks at, millimetres, in a wide picture and in a tall one; how wide the picture opens, degrees. */
const NEAR = { from: [300, 230], wide: [50, 92], tall: [104, 107], fov: [36, 50] } as const;
/** Where the hand starts, then how far from the middle of the picture it may go, across and ahead, millimetres; the eye follows it that far. */
const ROOM = { start: -26, wide: [76, 52], tall: [42, 60], follows: 0.3 } as const;
/** Millimetres the hand goes for a radian the gaze would have turned; how soon it is where one wants it, per second. */
const HANDY = { mouse: 74, catches: 26, turns: 9 } as const;
/** Slower than this, millimetres per second, the hand does nothing; how fast it goes at most. */
const STILL = 6;
const FASTEST = 900;
/** and a hand nobody must hear, share of it */
const SOFTLY = 0.3;
/** How far the hand rakes for the sand to be heard as loud as can be, millimetres per second. */
const LOUD = 420;
/** Less than that share of what there was, or less than so many grams: there is nothing left to take. */
const EMPTY = { share: 0.24, grams: 0.8 } as const;
/** One remembers where one took all there was: metres, seconds, how many places. */
const BARREN = { near: 1.3, long: 300, most: 24 } as const;
/** What one kneels at is a vein: that much richer than the sand around it, as the map knows it. */
const VEIN = 1.5;
/** Less spice than that in the sand, 0..1, is not worth kneeling for. */
export const POOR = 0.28;
/** How far from the way one looks one may turn towards the sun, radians: the grains are at their best against the light; how far aside from it. */
const LIGHT = { turns: 0.9, aside: 0.75 } as const;

const smooth = THREE.MathUtils.smoothstep;
const towards = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** What a hand did to the sand since the last picture. */
export interface Stroke {
  from: THREE.Vector2;
  to: THREE.Vector2;
  was: THREE.Vector2;
  is: THREE.Vector2;
  press: number;
}

/** How much spice there is in the sand of a place, 0..1. */
export type Soil = (x: number, z: number) => number;

/**
 * One kneels on the spice, rakes it with the fingers and takes it. Lengths are
 * those of the grains: millimetres east and north of the spot one kneels at.
 * Draws nothing: see spice/Close.ts.
 */
export class Gather {
  /** down on one's heels, the hand in the sand; closer and closer, until one sees its grains, and back; one stands again */
  grip: 'none' | 'digs' | 'stoops' | 'rakes' | 'rises' | 'stands' = 'none';
  /** the hand, and the sand it is in */
  readonly scoop = new Scoop();
  pit: Pit | null = null;
  /** 0..1: down on one's heels; the way one looked as one went down, radians, where one's feet are */
  low = 0;
  way = 0;
  private readonly feet = new THREE.Vector3();
  /** the middle of where the hand goes, on the sand */
  readonly middle = new THREE.Vector3();
  /** out of the grains one only goes back to the hand */
  private back = false;
  private sun = 0;
  private height: (x: number, z: number) => number = () => 0;
  /** grams one carries; those that are safe in the craft; those one lost the last time one was shot, on foot */
  held = 0;
  stored = 0;
  dropped = 0;
  /** what was put aboard the last time, or what the Gouffre took, or what burnt with the craft, and seconds since */
  stowed = 0;
  eaten = 0;
  burnt = 0;
  since = Infinity;
  /** grams taken since one knelt; what there was then; nothing is left of it */
  taken = 0;
  private there = 0;
  spent = false;
  /** the visitor asked their machine to move less; 0..1: how much of the sun one sees from there */
  calm = false;
  sunny = 1;
  /** seconds since one began to bend, or to get up */
  t = 0;
  /** how many times one knelt */
  times = 0;
  /** the spot one kneels at, on the sand, and the way one looks, radians */
  readonly at = new THREE.Vector3();
  azimuth = 0;
  rich = 1;
  /** as it is under the lens; how many times one looked through it */
  seen = 1;
  looks = 0;
  seed = 4;
  readonly hand = new THREE.Vector2();
  /** millimetres per second; across which way its fingers are */
  readonly speed = new THREE.Vector2();
  readonly across = new THREE.Vector2(1, 0);
  /** 0..1: how loud it is; how deep the fingers are */
  loud = 0;
  private press = 0;
  /** a finger lies on the picture, or a mouse that is not ours is over it */
  private lies = false;
  readonly strokes: Stroke[] = [];
  /** how wide the picture is for its height */
  private aspect = 1.6;
  private readonly wants = new THREE.Vector2();
  private readonly eye = new THREE.Vector2();
  private readonly vein = new Vein();
  private readonly barren: { x: number; z: number; until: number }[] = [];
  private clock = 0;
  private readonly v = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly e = new THREE.Euler();
  private readonly gaze = new THREE.Vector2();
  /** what is known of the ground: told by whoever holds the map; how much of it one may really take, grams: others take it too */
  soil: Soil | null = null;
  onTake: ((grams: number, x: number, z: number) => number) | null = null;

  /** 0..1: the grains in the picture, the rest is the desert; which of the two moves on. */
  get share() {
    if (this.grip === 'none' || this.grip === 'digs' || this.grip === 'stands') return 0;
    if (this.grip === 'rises') return 1 - smooth(this.t, ...UP.fades);
    return this.grip === 'rakes' ? 1 : smooth(this.t, ...DOWN.fades);
  }
  get near() {
    return this.grip === 'rakes' || (this.grip === 'stoops' ? this.t >= DOWN.swap : this.grip === 'rises' && this.t < UP.swap);
  }

  /** The hand, from the left of the picture to its right, -1..1. */
  get aside() {
    if (this.grip === 'digs') return THREE.MathUtils.clamp(this.scoop.at.x / 0.36, -1, 1);
    const [dx, dy] = [this.hand.x - MIDDLE[0], this.hand.y - MIDDLE[1]];
    return THREE.MathUtils.clamp((dx * Math.cos(this.azimuth) - dy * Math.sin(this.azimuth)) / ROOM.wide[0], -1, 1);
  }

  /** How much there is to take there; null: nothing worth it, 0: one took it all. */
  worth(x: number, z: number, azimuth: number): number | null {
    const [px, pz] = [x + Scoop.middle * Math.sin(azimuth), z - Scoop.middle * Math.cos(azimuth)];
    const rich = this.soil?.(px, pz) ?? 0;
    if (rich < POOR) return null;
    return this.barren.some((b) => b.until > this.clock && Math.hypot(b.x - px, b.z - pz) < BARREN.near) ? 0 : rich;
  }

  /** Down on one's heels where one stands; `sun`: where it stands, radians. */
  kneel(x: number, z: number, azimuth: number, sun: number, rich: number, height: (x: number, z: number) => number) {
    this.feet.set(x, height(x, z), z);
    const [mx, mz] = [x + Scoop.middle * Math.sin(azimuth), z - Scoop.middle * Math.cos(azimuth)];
    this.middle.set(mx, height(mx, mz), mz);
    this.at.copy(this.middle);
    Object.assign(this, { grip: 'digs', t: 0, taken: 0, spent: false, loud: 0, sun, height, way: azimuth, azimuth, back: false });
    this.rich = VEIN * rich;
    this.scoop.begin();
    this.pit?.settle(mx, mz);
    this.times++;
  }

  /** Closer to the sand under one's hand, until one sees its grains. */
  closer() {
    if (this.grip !== 'digs') return;
    const { scoop, middle, way: azimuth, sun, pit } = this;
    this.bag(scoop.end());
    const [px, pz] = scoop.place(scoop.at.x, scoop.at.y, middle, azimuth);
    this.at.set(px, this.height(px, pz), pz);
    // against the light, or nearly, if that is not too far from where one looks
    const off = towards(sun, azimuth);
    const goal = sun + Math.sign(off || 1) * Math.min(Math.abs(off), LIGHT.aside);
    const turn = towards(azimuth, goal);
    this.azimuth = azimuth + Math.sign(turn) * Math.min(Math.abs(turn), LIGHT.turns);
    this.seed = 4 + 16 * (Math.abs(Math.floor(px * 1.7) * 73 + Math.floor(pz * 1.7) * 151) % 4096);
    this.vein.settle(this.seed, this.seen = this.rich * (pit?.share(px, pz, 0.05) ?? 1), MIDDLE);
    this.there = this.vein.within(...MIDDLE, 80);
    Object.assign(this, { grip: 'stoops', t: 0, spent: false, press: 0, loud: 0, back: false });
    this.strokes.length = 0;
    this.looks++;
    this.place(this.wants, 0, ROOM.start);
    this.hand.copy(this.wants);
    this.eye.copy(this.wants);
    this.speed.set(0, 0);
    this.lies = false;
    this.across.set(Math.cos(this.azimuth), -Math.sin(this.azimuth)).normalize();
  }

  /** So far to the right and ahead of the middle of the picture, millimetres. */
  private place(to: THREE.Vector2, right: number, ahead: number) {
    const [sin, cos] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    return to.set(MIDDLE[0] + right * cos + ahead * sin, MIDDLE[1] - right * sin + ahead * cos);
  }

  /** Back from the grains to one's hand; `up`: or on one's feet. */
  leave(up = true) {
    if (this.grip === 'digs' && up) {
      this.bag(this.scoop.end());
      if (this.spent || this.lean < LEAN.left + LEAN.more) this.shun(this.middle);
      Object.assign(this, { grip: 'stands', t: 0, loud: 0 });
      return;
    }
    if (this.grip !== 'stoops' && this.grip !== 'rakes') return;
    const left = this.there > 0 ? this.vein.within(...MIDDLE, 80) / this.there : 0;
    this.pit?.spend(this.at.x, this.at.z, LENS, left);
    if (up && (this.spent || left < 0.6)) this.shun(this.at);
    this.back = !up;
    this.spent = false;
    // the desert was not lost sight of yet: one comes back up from where one is
    this.t = this.near || this.grip === 'rakes' ? 0 : UP.stands * (1 - this.t / DOWN.bends);
    this.grip = 'rises';
    this.loud = 0;
  }

  /** On one's feet again. */
  rise() {
    this.leave(true);
  }

  private shun({ x, z }: Readonly<THREE.Vector3>) {
    this.barren.push({ x, z, until: this.clock + BARREN.long });
    if (this.barren.length > BARREN.most) this.barren.shift();
  }

  /** 0..1: what is left where the hand may go. */
  private get lean() {
    return this.pit?.share(this.middle.x, this.middle.z, LEAN.wide) ?? 1;
  }

  /** Into the pouch. */
  private bag(grams: number) {
    this.taken += grams;
    this.held += grams;
  }

  /** Aboard: what one carried is safe. */
  stow() {
    if (this.held < 0.05) return;
    this.stored += this.held;
    Object.assign(this, { stowed: this.held, eaten: 0, burnt: 0, since: 0, held: 0 });
  }

  /** Out of the craft, close to home: one takes all of it on one's back. */
  shoulder() {
    this.held += this.stored;
    this.stored = 0;
    this.since = Infinity;
  }

  /** What one carries is given away: how much it was. */
  give() {
    const grams = this.held;
    this.held = 0;
    return grams;
  }

  /** Shot: whoever did it takes what one carried. `outside`: one was on foot; aboard nothing is lost. */
  drop(outside: boolean) {
    this.dropped = outside ? this.held : 0;
    if (outside) this.held = 0;
  }

  /** The Gouffre took one; `aboard`: and the craft, with all there was in it. */
  sink(aboard: boolean) {
    const eaten = this.held + (aboard ? this.stored : 0);
    if (aboard) this.stored = 0;
    this.held = 0;
    if (eaten >= 0.5) Object.assign(this, { stowed: 0, eaten, burnt: 0, since: 0 });
  }

  /** What one was in has burnt, with all there was in it; `craft`: it was the craft. */
  burn(craft = true) {
    const burnt = this.held + (craft ? this.stored : 0);
    if (craft) this.stored = 0;
    this.held = 0;
    if (burnt >= 0.5) Object.assign(this, { stowed: 0, eaten: 0, burnt, since: 0 });
  }

  /** On one's feet at once; `lost`: with nothing left of what one carried. */
  rest(lost = false) {
    this.grip = 'none';
    this.loud = this.low = 0;
    this.bag(this.scoop.end());
    this.strokes.length = 0;
    if (lost) this.held = 0;
  }

  /** Time goes by, whatever one does. */
  pass(dt: number) {
    this.clock += dt;
    this.since += dt;
    this.pit?.step(dt);
  }

  step(dt: number, wish: Wish, aspect: number) {
    this.aspect = aspect;
    if (this.grip === 'none') return;
    this.t += dt;
    const down = this.grip !== 'stands' && (this.grip !== 'rises' || this.back);
    this.low = this.calm ? Number(down) : THREE.MathUtils.clamp(this.low + (down ? dt / HEELS.down : -dt / HEELS.up), 0, 1);
    if (this.grip === 'stands') return void (this.low <= 0 && this.rest());
    if (this.grip === 'digs') return this.dig(dt, wish);
    if (this.grip === 'stoops' && this.t > DOWN.comes[1]) this.grip = 'rakes';
    if (this.grip === 'rises' && this.t > (this.back ? UP.leaves : UP.stands)) {
      if (!this.back) return this.rest();
      Object.assign(this, { grip: 'digs', t: 0, back: false, azimuth: this.way });
      this.at.copy(this.middle);
      this.scoop.begin();
      return;
    }
    if (this.grip === 'rises' || this.t < DOWN.fades[1] - 0.2) return;
    this.reach(dt, wish);
  }

  /** The hand in the sand, as one sees it from where one's eyes are. */
  private dig(dt: number, wish: Wish) {
    const { scoop, pit, middle, way } = this;
    if (!pit) return;
    const ready = this.low > 0.8;
    const p = wish.point && ready ? this.shown(wish.point) : null;
    const take = (grams: number) => {
      const mine = this.onTake ? this.onTake(grams, middle.x, middle.z) : grams;
      this.short ||= mine < grams - 1e-6;
      return mine;
    };
    this.short = false;
    this.bag(scoop.step(dt, { turn: wish.turn, tilt: wish.tilt, point: p, digs: ready && (wish.thumbs ? p !== null : wish.fire) }, pit, middle, way, this.rich, take));
    this.loud = scoop.loud;
    // or the others took the last of it
    if (!this.spent) this.spent = this.short || (scoop.deed === 'digs' && this.lean < LEAN.left);
  }
  private short = false;

  /** The place of the sand under that point of the picture: metres to the right of the middle and ahead of it. */
  private shown({ x, y }: { x: number; y: number }) {
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.y > -0.05) return null;
    const t = (this.middle.y - o.y) / d.y;
    const [dx, dz] = [o.x + d.x * t - this.middle.x, o.z + d.z * t - this.middle.z];
    const [sin, cos] = [Math.sin(this.way), Math.cos(this.way)];
    return new THREE.Vector2(dx * cos + dz * sin, dx * sin - dz * cos);
  }

  /** Through which eye one sees it. */
  sight(eye: Readonly<THREE.Vector3>, turn: Readonly<THREE.Quaternion>, fov: number, aspect: number) {
    const { camera } = this;
    camera.position.copy(eye);
    camera.quaternion.copy(turn);
    Object.assign(camera, { fov, aspect });
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }

  /** Where the palm is, metres. */
  palm(to: THREE.Vector3) {
    const { scoop, pit } = this;
    const [x, z] = scoop.place(scoop.at.x, scoop.at.y, this.middle, this.way);
    return to.set(x, this.height(x, z) + (pit?.height(x, z) ?? 0) + scoop.high, z);
  }

  /** The hand goes where one wants it, and takes what it finds on its way. */
  private reach(dt: number, wish: Wish) {
    const { hand, wants, speed, across } = this;
    const [sin, cos] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    const pointed = wish.point ? this.pointed(wish.point) : null;
    if (pointed) {
      if (!this.lies) hand.copy(pointed); // a finger lands there
      wants.copy(pointed);
    } else {
      wants.x += HANDY.mouse * (wish.turn * cos + wish.tilt * 1.3 * sin);
      wants.y += HANDY.mouse * (-wish.turn * sin + wish.tilt * 1.3 * cos);
    }
    this.lies = pointed !== null;
    // never out of the picture
    const [w, h] = this.aspect > 1 ? ROOM.wide : ROOM.tall;
    const [dx, dy] = [wants.x - MIDDLE[0], wants.y - MIDDLE[1]];
    this.place(wants, THREE.MathUtils.clamp(dx * cos - dy * sin, -w, w), THREE.MathUtils.clamp(dx * sin + dy * cos, -h, h * 0.8));
    const from = hand.clone();
    const was = across.clone();
    const k = 1 - Math.exp(-HANDY.catches * dt);
    const go = wants.clone().sub(hand).multiplyScalar(k);
    const fastest = FASTEST * (this.scoop.soft ? SOFTLY : 1);
    if (go.length() > fastest * dt) go.setLength(fastest * dt);
    hand.add(go);
    if (dt > 0) speed.lerp(go.divideScalar(dt), 1 - Math.exp(-18 * dt));
    const v = speed.length();
    // the fingers stand across the way it goes, the shorter way round
    if (v > 25) {
      const side = new THREE.Vector2(speed.y, -speed.x).divideScalar(v);
      if (side.dot(across) < 0) side.negate();
      across.lerp(side, 1 - Math.exp(-HANDY.turns * dt)).normalize();
    }
    const down = v > STILL && (!wish.thumbs || pointed !== null) ? 1 : 0;
    this.press += (down - this.press) * (1 - Math.exp(-(down ? 14 : 8) * dt));
    if (!down && this.press < 0.05) this.press = 0;
    this.loud = this.press * Math.min(v / LOUD, 1);
    if (this.press > 0.1 && from.distanceToSquared(hand) > 0.01) {
      this.strokes.push({ from, to: hand.clone(), was, is: across.clone(), press: this.press });
      const got = this.vein.rake(from.x, from.y, hand.x, hand.y, across.x, across.y, this.press);
      const mine = this.onTake ? this.onTake(got, this.at.x, this.at.z) : got;
      this.taken += mine;
      this.held += mine;
      if (!this.spent) {
        const left = this.vein.within(...MIDDLE, 80);
        // or the others took the last of it
        this.spent = left < Math.max(EMPTY.share * this.there, EMPTY.grams) || mine < got - 1e-6;
      }
    }
    this.eye.lerp(hand, 1 - Math.exp(-2.2 * dt));
  }

  /** The place of the sand under that point of the picture, -1..1. */
  private pointed({ x, y }: { x: number; y: number }) {
    this.pose(this.camera, true);
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(new THREE.Vector2(x, y), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    if (d.y > -0.02) return null;
    const t = -o.y / d.y;
    return new THREE.Vector2(1000 * (o.x + d.x * t), -1000 * (o.z + d.z * t));
  }

  /** Where the eye is over the grains, metres, and how far what one looks at is; `held`: it does not breathe. */
  pose(camera: THREE.PerspectiveCamera, held = false) {
    const { aspect, eye, calm } = this;
    const [sin, cos] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    const { lerp } = THREE.MathUtils;
    const k = calm ? 1 : this.grip === 'rises' ? 1 - smooth(this.t, 0, UP.leaves) : 1 - (1 - THREE.MathUtils.clamp((this.t - DOWN.comes[0]) / (DOWN.comes[1] - DOWN.comes[0]), 0, 1)) ** 3;
    const tall = 1 - smooth(aspect, 0.6, 1.3);
    const [high, back] = [0, 1].map((i) => lerp(NEAR.from[i], lerp(NEAR.wide[i], NEAR.tall[i], tall), k));
    const breath = calm || held ? 0 : k;
    const [ox, oy] = [(eye.x - MIDDLE[0]) * ROOM.follows, (eye.y - MIDDLE[1]) * ROOM.follows];
    const [x, y] = [MIDDLE[0] + ox + 1.1 * breath * Math.sin(0.7 * this.clock), MIDDLE[1] + oy + 0.9 * breath * Math.sin(0.53 * this.clock + 1)];
    camera.position.set((x - back * sin) / 1000, (high + 0.8 * breath * Math.sin(0.9 * this.clock)) / 1000, -(y - back * cos) / 1000);
    camera.quaternion.setFromEuler(this.e.set(-Math.atan2(high, back), -this.azimuth, 0, 'YXZ'));
    camera.fov = lerp(47, lerp(NEAR.fov[0], NEAR.fov[1], tall), k);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    return Math.hypot(high, back) / 1000;
  }

  /** And over the desert, from where one stands, `eye`, looking up or down that much, `pitch`: it goes down to the sand, or back up. */
  bend(eye: THREE.Vector3, azimuth: number, pitch: number) {
    const low = smooth(this.low, 0, 1);
    if (low > 0) {
      const { feet, way, scoop } = this;
      const [right, ahead] = this.calm || this.grip !== 'digs' ? [0, 0] : [this.gaze.x, this.gaze.y];
      this.v.set(feet.x + HEELS.ahead * Math.sin(way), feet.y + HEELS.high, feet.z - HEELS.ahead * Math.cos(way));
      eye.lerp(this.v, low);
      azimuth += towards(azimuth, way + HEELS.follows[0] * right) * low;
      pitch += (HEELS.looks + HEELS.follows[1] * ahead - pitch) * low;
      if (scoop.deed !== 'pours') this.gaze.lerp(scoop.at, 0.06);
    }
    if (this.calm || this.grip === 'digs' || this.grip === 'stands') return { azimuth, pitch };
    const k = this.grip === 'rises' ? 1 - smooth(this.t, UP.swap, UP.stands) : smooth(this.t, 0, DOWN.bends);
    const [sin, cos] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    this.v.set(this.at.x - LOW.back * sin, this.at.y + LOW.high, this.at.z + LOW.back * cos);
    eye.lerp(this.v, k);
    return { azimuth: azimuth + towards(azimuth, this.azimuth) * k, pitch: pitch + (-Math.atan2(LOW.high, LOW.back) - pitch) * smooth(k, 0, 0.8) };
  }
}

/** What one looks at: on the richest vein, millimetres east and north of the spot. */
export const MIDDLE = [18, 62] as const;
