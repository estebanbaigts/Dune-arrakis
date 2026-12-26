import * as THREE from 'three';
import type { Storm } from '../particles/Storm';
import type { Land } from '../world/Land';
import { Hide, type Edge } from '../worm/Hide';
import { ROUND, Swim, type Path, type Swum } from '../worm/Swim';
import type { Planted } from '../worm/Hooks';
import type { Worm } from '../worm/Worm';
import { nothing, type Wish } from './Controls';
import { towards } from './Flight';
import type { Solids } from './Solids';

/** How far over the sand its axis goes, metres: out of sight; at the surface, only its back out, level with the dunes. How far its hide is from there. */
const DEEP = -430;
const FLOATS = -112;
const SKIN = 215;
/** Its lips are that far behind its first joint, metres. */
const LIPS = 160;
/** What its head makes of the sand over it, metres (world/Heave.ts), from below and once its back is out; how far behind its lips the crest of that is. */
const BOW = { under: { high: 110, ahead: 330, behind: 900, aside: 500 }, out: { high: 36, ahead: 210, behind: 480, aside: 310 }, at: 90 };
/** What stays of the dunes against its back: so far under the top of it, metres. The picture of the sand goes along with that place of it, metres behind its lips. */
const UNDER = 36;
const MIDDLE = 700;
/**
 * It passes by someone. Metres: how much farther than `aside` (RULES) its axis goes where something stands in the way; how far
 * from them it starts, at most, out of sight; from its lips to them, where it comes up and under which it no longer turns.
 * Metres per second under the sand, and beside them; it slows down between these distances.
 */
const PASS = { more: [0, 40, 80], from: 2100, up: 1950, sure: 520, fast: 104, slow: 34, slows: [150, 900] } as const;
/**
 * It has heard someone. How much tighter it turns; metres per second; how high its axis comes over the sand, metres, for its
 * mouth to be seen; how soon that opens, per second. In front of its lips, metres, there is no way out. Whoever stands inside
 * the circle it turns on, so many metres from its edge, is out of its reach: it would only go round and round them.
 */
const CHASE = { turns: 1.75, pace: 78, high: -52, opens: 0.8, inside: 90 };
const JAWS = { ahead: 45, past: 120, aside: 200 };
/** It goes straight between these places of its way, metres from its lips to them. */
const SURE = { from: 1500, to: -2000 };
/** Its mouth as it swims, 0..1: nearly shut. */
const SHUT = 0.12;
/**
 * How hard it is: with keys and a mouse; with two thumbs, which see less of it and have more to do. How far from them its
 * axis goes by, metres. The hook: how near its hide one must be, metres; it holds when it is thrown so long before the edge
 * of a great ring goes by, or after, seconds. When it slips: how fast one is thrown back, metres per second, and for how long
 * one is dazed. It shakes itself, seconds: from one time to the next; one hears it coming; what is forgiven. How many times
 * it comes by `again` for whoever ran to it and missed it; seconds one has to stop, each time, before it listens.
 */
const RULES = {
  keys: { aside: 262, near: 5, early: 0.12, late: 0.3, throws: 12, dazed: 1.3, shakes: [2.4, 4.2], warns: 1, forgives: 0.16, again: 0, stops: 0 },
  thumbs: { aside: 240, near: 6, early: 0.3, late: 0.5, throws: 7, dazed: 0.9, shakes: [3, 4.8], warns: 1.2, forgives: 0.25, again: 2, stops: 2.5 },
} as const;
/** Closer to its hide than this, metres, one has run to it. */
const TRIED = 20;
/** What one looks at of it as it goes by: that far over its axis, metres, not quite the top of its back. */
const LOOKS = 172;
/** How high over one's feet it bites, metres. */
const ARM = 2.4;
/**
 * Hanging from the edge, metres: one's weight is so far in front of it, where it is highest, one's eyes so far behind it,
 * that far off the hide, and that much lower than the hooks, which are so far apart. Never under the sand that goes by.
 */
const HANGS = { front: 1.5, back: 3, off: 0.55, under: 0.8, apart: 0.8, over: 0.9 };
/**
 * Once on one's feet one throws them ahead, and holds them like reins. Seconds: when, and for how long they fly; metres:
 * how high, how far ahead and how far apart they come down. How much the ropes hang, share of their length: when it goes
 * straight ahead, on the side it does not turn to; at least so far off the hide, metres.
 */
const REINS = { throws: 0.8, fly: 0.5, high: 1.6, ahead: 9.5, apart: 4.4, hangs: 0.025, slack: 0.06, off: 0.05 };
/**
 * Where the hands are, metres, never where one sees them: in front of the eyes, towards the hide, below, apart, as one hangs;
 * in front of oneself, over one's feet, apart, as one stands; how much closer and higher as one pulls.
 */
const HANDS = { hangs: [0.22, 0.26, 0.3, 0.22], stands: [0.4, 1.02, 0.3], pulls: 0.22 } as const;
/**
 * The way up its flank, radians per second about its axis: the worm turns to take the open ring away from the sand, and one
 * climbs along the edge; how soon that starts and stops, per second; close enough to the top, radians; after so many
 * seconds it goes back under the sand, whoever hangs there.
 */
const CLIMB = { rolls: 0.046, climbs: 0.02, keen: 2.4, top: 0.13, lasts: 38 };
/** It shakes itself: for so long, seconds; radians it turns, times per second. */
const SHAKE = { lasts: 1.5, much: 0.007, beats: 1.4 };
/** It arches its back under whoever is on it, for them to see over its rings: metres; how soon, per second. */
const ARCH = { high: 32, soon: 0.3 };
/** On its back, metres per second: as it goes, driven on, held back; how soon, per second. How far ahead of the edge one stands, metres; seconds to get up there. */
const DRIVE = { goes: 46, fast: 78, slow: 26, keen: 0.4, stands: 7, rises: 1.9 };
/**
 * It wants to go back under the sand. Seconds: from one time to the next; one feels it coming; how long one must pull. Metres
 * per second it sinks, and comes back up; how much deeper its head goes, metres. Each time it tries harder, so many times at
 * most: that many seconds more, that share sooner.
 */
const PLUNGE = { every: [17, 30], warns: 1.3, held: 2, sinks: 17, rises: 26, dips: 70, times: 5, harder: 0.3, sooner: 0.1 } as const;
/** Seconds for which one is told that one was too early, or too late; and, back on the sand, how far one has led it. */
const TELLS = { missed: 2.2, led: 8 };
/** It lets someone down: metres per second it goes then, and sinks. */
const LETS = { pace: 3, sinks: 15 };
/**
 * Someone else leads it, and one climbs on it too: it no longer turns to help one up, one climbs that many times faster. Up
 * there one goes and stands beside them, so far to one's side, metres; that soon, per second. Once it has let them down, one
 * stays up there for so many seconds, the sand at one's feet: the reins are on their way.
 */
const SHARES = { climbs: 3.3, beside: 3.2, soon: 0.7, waits: 1.2 };
/** Off its flank or its back: how heavy one is, m/s²; how fast one is thrown aside, up, and which share of its speed one keeps. */
const FALL = { heavy: 17, aside: 7, up: 3, keeps: 0.55, skin: 226 };
/** Where it may not go, metres: closer to the stones, to the craft; farther from the middle of the desert. It looks that far ahead. */
const ROOM = { stones: 340, craft: 330, out: 11000, sight: 1700 };

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const rand = ([a, b]: readonly [number, number]) => a + (b - a) * Math.random();
const UP = new THREE.Vector3(0, 1, 0);

/** What the visitor does with it: nothing, or they are beside it; they climb its flank; they stand on its back; they fall. */
export type Grip = 'none' | 'climbs' | 'rides' | 'falls';
/** What just happened: the hook held, or slipped; it shakes itself; one stands up there; the hooks bite farther ahead; it wants to go down, and gave up; one was thrown off; one is back on the sand. */
export type Turn = 'holds' | 'slips' | 'shakes' | 'stands' | 'reins' | 'plunges' | 'yields' | 'throws' | 'lands';

/**
 * The worm at the surface, and whoever dares to climb on it. It passes by; the
 * edges of its great rings go by with it. A hook planted there at the right
 * moment holds; the worm turns about itself, and takes one up to its back. From
 * there on it goes where one looks, as long as it is kept from diving.
 */
export class Ride {
  readonly swim: Swim;
  grip: Grip = 'none';
  /** feet and eyes of whoever is on it; how fast they go, metres per second */
  readonly at = new THREE.Vector3();
  readonly eye = new THREE.Vector3();
  readonly going = new THREE.Vector3();
  /** the way the hide faces there */
  readonly up = new THREE.Vector3(0, 1, 0);
  /** metres from its lips to the one it passes by, along its way: below zero, it has passed; and from its hide to them */
  ahead: number = PASS.up;
  away = Infinity;
  /** on which side of it they are: 1 its right, -1 its left */
  side: 1 | -1 = 1;
  /** seconds until the edge of each great ring still to come goes by them; the last one that did: below zero */
  readonly edges: number[] = [];
  /** 0..1: how hard it shakes them; how soon it will, or how far it is from diving */
  shakes = 0;
  warns = 0;
  /** one has asked to be let down; it dives, and one had better pull */
  lets = false;
  plunges = false;
  /** it has heard someone, and goes for them; it has missed them, and tries only once each time it comes by */
  chases = false;
  private missedThem = false;
  /** the sand has been at one's feet for so many seconds, and one waits for the reins */
  private grounded = 0;
  /** seconds for which one can do nothing but stagger */
  dazed = 0;
  /** it is gone; someone ran to it as it went by */
  over = false;
  tried = false;
  /** how many times one planted the hook, stood up there */
  held = 0;
  stood = 0;
  /** how far one has led it, metres; the hook slipped: too early, -1, or too late, 1; seconds for which one is still told */
  led = 0;
  missed: -1 | 1 = -1;
  tells = 0;
  onTurn: ((turn: Turn) => void) | null = null;
  /** nothing shakes for those who asked their machine to move less */
  calm = false;
  /** two thumbs do all this */
  thumbs = false;
  private edge: Edge | null = null;
  /** where one holds on: how far round from the middle of its back, at rest, radians; how fast that goes, and the worm turns */
  private angle = 0;
  private climbs = 0;
  private rolls = 0;
  /** how far it has turned about itself, radians, without what it shakes */
  private turned = 0;
  /** 0..1: from hanging behind the edge to standing in front of it */
  private standing = 0;
  /** seconds until it shakes itself, or dives; since it does; for how long one has pulled */
  private until = 0;
  private since = 0;
  private pulled = 0;
  private sinking = 0;
  /** how many times it has tried to dive with one on it */
  private dived = 0;
  /** seconds spent on its flank */
  private hung = 0;
  /** how it bends, how it should, how one wants it to, and how soon it looks again at what stands there, seconds */
  private bend = 0;
  private chosen = 0;
  private wanted = 0;
  private looked = 0;
  /** how far from them its axis is to pass, metres; how far they are to the right of its way by now */
  private aside: number = RULES.keys.aside;
  private off = 0;
  /** someone else leads it */
  passenger = false;
  /** where one is on its hide, for the others to see: how far behind its first joint, metres, how far round, radians; 0..1, on one's feet */
  readonly perch: [behind: number, angle: number, standing: number] = [0, 0, 0];
  /** which place of its body goes by them */
  private along = 0;
  /** how wide open its mouth is, 0..1 */
  private open = SHUT;
  private leaves = false;
  /** the rings that go by them have been looked at since they stand there */
  private known = false;
  /** the two hooks, as they are now; they have been thrown ahead */
  private readonly hooks = [0, 1].map(() => ({ at: new THREE.Vector3(), up: new THREE.Vector3(), hand: new THREE.Vector3(), hangs: 0, pulled: 1 }) satisfies Planted & { pulled: number });
  private thrown = false;
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  /** on its hide: towards its head, up along the edge */
  private readonly f = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly still = (x: number, z: number) => this.land.still(x, z);

  constructor(
    private readonly worm: Worm,
    private readonly storm: Storm,
    private readonly land: Land,
    private readonly solids: Solids,
    private readonly craft: Readonly<THREE.Vector3>,
    private readonly sun: Readonly<THREE.Vector3>,
  ) {
    this.swim = new Swim(land);
  }

  /** From where it went under, or nearer, it comes towards that one, and will pass beside them. */
  begin(under: Readonly<THREE.Vector3>, { x, z }: Readonly<THREE.Vector3>) {
    const bearing = Math.atan2(x - under.x, under.z - z);
    const far = Math.min(Math.hypot(x - under.x, z - under.z), PASS.from);
    const from = this.w.set(x - Math.sin(bearing) * far, 0, z + Math.cos(bearing) * far);
    let [best, way] = [-Infinity, bearing];
    const { aside } = this.rules;
    for (const side of [1, -1] as const)
      for (const more of PASS.more) {
        const a = bearing - side * Math.asin(Math.min((aside + more) / far, 1));
        const [sin, cos] = [Math.sin(a), Math.cos(a)];
        let [stones, craft] = [Infinity, Infinity];
        for (let d = 0.4 * far; d < far + 2400; d += 110) {
          const [px, pz] = [from.x + sin * d, from.z - cos * d];
          stones = Math.min(stones, this.solids.stone(this.v.set(px, this.land.still(px, pz), pz)));
          craft = Math.min(craft, Math.hypot(px - this.craft.x, pz - this.craft.z));
        }
        // rather with the sun on the flank one sees
        const lit = side * (cos * this.sun.x + sin * this.sun.z);
        const score = 0.6 * lit - more / 200 - 3 * (1 - smooth(stones, 215, 330)) - 3 * (1 - smooth(craft, 215, 262));
        if (score > best) [best, way, this.side, this.aside] = [score, a, side, aside + more];
      }
    this.swim.begin(from.x, from.z, way, DEEP);
    this.swim.pace = PASS.fast;
    if (this.land.heave.kept <= 0) this.land.heave.begin(from.x, from.z);
    this.meet();
    this.ahead = far;
  }

  /** It is at the surface, and has nothing to do with anyone yet. */
  meet() {
    this.passenger = false;
    this.grip = 'none';
    this.edge = null;
    this.over = this.tried = this.leaves = this.lets = this.plunges = this.known = this.chases = this.missedThem = false;
    this.open = SHUT;
    this.turned = this.climbs = this.rolls = this.standing = this.shakes = this.warns = this.dazed = this.sinking = this.bend = this.led = this.tells = this.grounded = 0;
    this.ahead = PASS.up;
    this.away = Infinity;
    this.edges.length = 0;
  }

  /** How hard it is for them. */
  get rules() {
    return this.thumbs ? RULES.thumbs : RULES.keys;
  }

  /** It has heard them: its mouth comes for them, if it can still turn to them. */
  chase() {
    this.chases = this.may;
  }

  /** It has not tried yet, and would get there. */
  get may() {
    return !this.missedThem && this.reaches;
  }

  /** Can its mouth still get to where they are? */
  private get reaches() {
    const round = ROUND / CHASE.turns;
    return this.ahead > -JAWS.past && Math.hypot(this.ahead - LIPS, Math.abs(this.off) - round) > round - CHASE.inside;
  }

  /** Its mouth has gone by: whoever stands there may call for the craft. */
  get past() {
    return this.ahead < 0 && !this.chases;
  }

  /** Whoever led it no longer does: one does now, on its back or beside it. */
  lead() {
    this.passenger = this.plunges = this.lets = this.leaves = this.over = this.chases = false;
    this.swim.part();
    this.turned = this.swim.roll;
    this.sinking = this.since = 0;
    this.bend = clamp(this.swim.bend, -1, 1);
    if (this.grip === 'rides') this.until = rand(PLUNGE.every);
  }

  /** Nobody leads it any more: it goes back under the sand. */
  part() {
    this.passenger = false;
    this.swim.part();
    this.turned = this.swim.roll;
    this.leaves = true;
  }

  /** What the others are told of how it swims. */
  get told(): Swum {
    const { swim } = this;
    return { gone: swim.gone, pace: swim.pace, roll: swim.roll, sunk: swim.sunk, behind: swim.arch.behind, arch: swim.arch.high, open: this.open, held: this.grip === 'climbs' || this.grip === 'rides' };
  }

  /** Its mouth is upon them. */
  get upon() {
    return this.ahead < JAWS.ahead && this.ahead > -JAWS.past && Math.abs(this.off) < JAWS.aside;
  }

  /** Is the eye far enough from whoever stands there to see them? */
  seen(afar: boolean) {
    if (this.worm) this.worm.hooks.someone.visible = afar;
  }

  /** Nobody is on it any more, and it is not there. */
  rest() {
    this.grip = 'none';
    this.worm?.hooks.rest();
    this.dazed = this.shakes = this.warns = this.tells = 0;
    this.lets = this.plunges = false;
    this.edges.length = 0;
  }

  /** The way its head goes, radians, 0 the north. */
  get way() {
    return this.swim.way;
  }

  /** 0..1: how much of its back is out of the sand. */
  get out() {
    return smooth(this.swim.pose(this.swim.gone, this.v, this.q), DEEP + 110, FLOATS - 15);
  }

  /** Before it shakes itself, or dives: 1 when one starts to feel it, 0 when it does. Not soon: 9. */
  get soon() {
    const { grip, until } = this;
    const warns = grip === 'climbs' ? this.rules.warns : grip === 'rides' && !this.lets ? PLUNGE.warns : 0;
    return until > 0 && until < warns ? until / warns : 9;
  }

  /** Is there still a ring to come that a hook could hold? */
  get late() {
    return this.known && this.ahead < 0 && !this.edges.some((t) => t > 0);
  }

  /** Where to look as it goes by: over its mouth as that comes, then over the flank to run to. */
  shown(target: THREE.Vector3) {
    this.swim.place(this.ahead > 0 ? this.swim.gone - LIPS : this.along, target);
    target.y += LOOKS;
    return target;
  }

  /** Would a hook thrown at an edge that goes by in so many seconds hold? */
  bites(t: number) {
    return t < this.rules.early && t > -this.rules.late;
  }

  /** Seconds until one had better have the hook in hand: the edge of a ring goes by, it shakes itself, it dives. Not soon: Infinity. */
  get next() {
    const { grip, rules } = this;
    if (grip !== 'none') return this.soon <= 1 ? this.until : Infinity;
    if (this.dazed > 0 || this.away > rules.near) return Infinity;
    return this.edges.reduce((a, t) => (t > -rules.late && t < a ? t : a), Infinity);
  }

  /** The hook, now: it would hold; or one had better hold on to it. */
  get now() {
    if (this.grip === 'none') return this.bites(this.next);
    return this.soon <= 1 || this.plunges || (this.grip === 'climbs' && this.until <= 0);
  }

  /** A moment further, led by someone else: it is where they say. `known`: it was there already. */
  echo(dt: number, here: Readonly<THREE.Vector3>, wish: Wish, told: Swum, path: Path, known: boolean) {
    const { swim } = this;
    this.passenger = true;
    this.leaves = this.over = this.chases = false;
    this.dazed = Math.max(0, this.dazed - dt);
    this.tells = Math.max(0, this.tells - dt);
    const from = swim.gone;
    swim.follow(dt, told, path, known);
    this.turned = swim.roll;
    this.open = told.open;
    this.measure(here);
    if (this.grip === 'climbs') this.climb(dt, wish);
    else if (this.grip === 'rides') this.share(dt, wish);
    this.worm.lie(swim, swim.gone - LIPS, this.open, dt, true);
    this.furrow(dt, known ? clamp(swim.gone - from, 0, 60) : 0);
    this.cling(dt, here, wish);
  }

  /** A moment further. `here`: who it passes by; `azimuth`: where they look, radians. */
  step(dt: number, here: Readonly<THREE.Vector3>, wish: Wish, azimuth: number) {
    const { swim, worm } = this;
    this.dazed = Math.max(0, this.dazed - dt);
    this.tells = Math.max(0, this.tells - dt);
    if (this.grip === 'rides') this.drive(dt, wish, azimuth);
    else this.pass(dt, here);
    if (this.grip === 'climbs') this.climb(dt, wish);
    const quiver = this.calm ? 0 : SHAKE.much * this.shakes * Math.sin(2 * Math.PI * SHAKE.beats * this.since);
    swim.roll = this.turned + quiver;
    const held = this.edge && (this.grip === 'climbs' || this.grip === 'rides');
    if (held) swim.arch.behind = Hide.along(this.edge!, this.angle);
    swim.arch.high += ((held && !this.lets ? ARCH.high : 0) - swim.arch.high) * ease(dt, ARCH.soon);
    const from = swim.gone;
    swim.step(dt);
    this.open += ((this.chases ? 1 : SHUT) - this.open) * ease(dt, CHASE.opens);
    worm.lie(swim, swim.gone - LIPS, this.open, dt, true);
    this.furrow(dt, swim.gone - from);
    this.cling(dt, here, wish);
  }

  private cling(dt: number, here: Readonly<THREE.Vector3>, wish: Wish) {
    if (this.grip === 'falls') this.tumble(dt);
    else if (this.grip === 'none') this.beside(here, wish);
    else this.carry(dt, wish);
  }

  /** What it does to the sand, so many metres further. */
  private furrow(dt: number, length: number) {
    const { swim, land: { heave }, out } = this;
    const crest = swim.gone - LIPS - BOW.at;
    // the whole of it sinks: the sand closes over it
    const left = 1 - smooth(swim.sunk, 40, 200);
    const s = heave.swelling;
    for (const k of ['ahead', 'behind', 'aside'] as const) s[k] = mix(BOW.under[k], BOW.out[k], out);
    const at = swim.place(crest, this.v);
    Object.assign(s, { x: at.x, z: at.z, way: swim.wayAt(crest), high: s.high + (mix(BOW.under.high, BOW.out.high, out) * left - s.high) * ease(dt, 0.9), rings: 0, veiled: 1 });
    const top = at.y + SKIN - UNDER;
    swim.place(swim.gone - LIPS - MIDDLE, at);
    heave.follow(at.x, at.z);
    if (out < 0.35) heave.drag(length, clamp(s.high / BOW.under.high) * left);
    else if (left > 0) heave.plough(length, left, Math.sqrt(SKIN ** 2 - FLOATS ** 2), top, this.still);
    if (out < 0.6) this.storm.trail(s, (1 - out) * length, swim.pace);
    this.storm.wash(this.worm, length, swim.pace, out * left);
  }

  // ---- it passes by

  /** How far its mouth still is from them, and how far aside. */
  private measure({ x, z }: Readonly<THREE.Vector3>) {
    const at = this.swim.place(this.swim.gone, this.v);
    const { way } = this.swim;
    const [dx, dz] = [x - at.x, z - at.z];
    this.ahead = dx * Math.sin(way) - dz * Math.cos(way) + LIPS;
    this.off = dx * Math.cos(way) + dz * Math.sin(way);
    return [dx, dz] as const;
  }

  private pass(dt: number, here: Readonly<THREE.Vector3>) {
    const { swim } = this;
    const [dx, dz] = this.measure(here);
    const { way } = swim;
    const far = Math.hypot(dx, dz);
    // they have stepped out of its way: it goes straight on
    if (this.chases && !this.reaches) {
      this.chases = false;
      this.missedThem = true;
    }
    if (this.chases) this.bend = CHASE.turns * clamp(towards(way, Math.atan2(dx, -dz)) / 0.2, -1, 1);
    else if (this.ahead > PASS.sure && !this.missedThem) {
      const aim = Math.atan2(dx, -dz) - this.side * Math.asin(Math.min(this.aside / far, 1));
      this.bend = clamp(towards(way, aim) / 0.35, -1, 1);
    } else if (this.ahead > -400) this.bend = 0;
    else this.bend = this.clear(dt, 0);
    swim.bend = this.bend;
    swim.loose += ((this.ahead < SURE.from && this.ahead > SURE.to ? 0 : 1) - swim.loose) * ease(dt, 1.5);
    const gone = this.leaves || this.over;
    const pace = gone ? 60 : this.chases ? CHASE.pace : mix(PASS.slow, PASS.fast, smooth(this.ahead, ...PASS.slows));
    swim.pace += (pace - swim.pace) * ease(dt, 0.9);
    swim.high = this.ahead > PASS.up || gone ? DEEP : this.chases ? CHASE.high : FLOATS;
    // once nobody can get hold of it any more, it goes
    if (this.grip === 'none' && this.late) this.leaves = true;
    if (!gone) return;
    this.sinking += ((this.lets ? LETS.sinks : 15) - this.sinking) * ease(dt, 0.7);
    swim.sunk += this.sinking * dt;
    if (swim.sunk > 300) this.over = true;
  }

  /** Where the one it passes by is along its body, and the rings that go by them. */
  private beside(here: Readonly<THREE.Vector3>, wish: Wish) {
    const { swim, worm: { skin }, edges } = this;
    edges.length = 0;
    this.away = Infinity;
    if (!skin || this.leaves) return;
    const { l, aside } = swim.near(here.x, here.z);
    this.along = l;
    const behind = swim.gone - l;
    if (this.ahead < 0) this.side = aside < 0 ? -1 : 1;
    // how far round it a hook would bite
    swim.pose(l, this.v, this.q);
    const angle = this.side * Math.acos(clamp((here.y + ARM - this.v.y) / (SKIN + 12), 0, 1));
    this.away = this.worm.distance(this.w.set(here.x, here.y + 1.1, here.z));
    this.tried ||= this.ahead < 0 && this.away < TRIED;
    for (const edge of skin.edges[this.side]) {
      const t = (Hide.along(edge, angle - swim.roll) - behind) / Math.max(swim.pace, 1);
      if (t > -1) edges.push(t);
    }
    this.known = true;
    if (!wish.act || this.dazed > 0 || this.away > this.rules.near) return;
    const edge = skin.edges[this.side].find((e) => this.bites((Hide.along(e, angle - swim.roll) - behind) / Math.max(swim.pace, 1)));
    if (edge) return this.hold(edge, angle - swim.roll);
    // which ring was it for: one that has gone by, or one still to come?
    this.missed = edges.reduce((a, t) => (Math.abs(t) < Math.abs(a) ? t : a), Infinity) < 0 ? 1 : -1;
    this.slip();
  }

  private hold(edge: Edge, angle: number) {
    this.grip = 'climbs';
    this.chases = false; // someone hangs there: it has other things to do
    this.held++;
    this.led = this.tells = 0;
    this.edge = edge;
    this.angle = angle;
    this.turned = this.swim.roll;
    this.climbs = this.rolls = this.standing = this.hung = this.shakes = this.warns = this.since = 0;
    this.until = this.rules.shakes[1];
    this.up.set(0, 1, 0);
    this.edges.length = 0;
    this.carry(0, nothing());
    this.onTurn?.('holds');
  }

  /** The hook finds nothing to hold: its side throws one back. */
  private slip() {
    this.dazed = this.rules.dazed;
    this.tells = TELLS.missed;
    this.onTurn?.('slips');
  }

  /** Away from it, one metre long, for someone on the sand beside it. */
  outward(target: THREE.Vector2) {
    const { way } = this.swim;
    return target.set(this.side * Math.cos(way), this.side * Math.sin(way));
  }

  // ---- on its flank

  private climb(dt: number, wish: Wish) {
    const { side, rules } = this;
    this.hung += dt;
    // ---- it shakes itself from time to time: one had better hold on
    this.until -= dt;
    const shaking = this.until <= 0;
    this.warns = shaking ? 0 : smooth(-this.until, -rules.warns, -0.35 * rules.warns);
    if (shaking) {
      if (this.since === 0) this.onTurn?.('shakes');
      this.since += dt;
      if (!wish.hold && this.since > rules.forgives && this.since < SHAKE.lasts - 0.2) return this.throw();
      if (this.since > SHAKE.lasts) {
        this.since = 0;
        this.until = rand(rules.shakes);
      }
    }
    this.shakes += ((shaking ? 1 : 0) - this.shakes) * ease(dt, 7);
    // ---- up, as long as one neither holds on nor hangs there
    const goes = wish.hold || shaking ? 0 : clamp(wish.ahead);
    const k = ease(dt, CLIMB.keen);
    this.climbs += (goes * CLIMB.climbs * (this.passenger ? SHARES.climbs : 1) - this.climbs) * k;
    this.rolls += (this.passenger ? -this.rolls : goes * CLIMB.rolls - this.rolls) * k;
    this.angle -= side * this.climbs * dt;
    if (this.passenger) {
      if (this.under) return this.throw(); // it has turned the other way, for someone else
    } else this.turned -= side * this.rolls * dt;
    if (side * (this.angle + this.turned) < CLIMB.top) return this.stand();
    if (this.hung > CLIMB.lasts) this.throw();
  }

  private stand() {
    this.grip = 'rides';
    this.stood++;
    this.shakes = this.warns = this.since = this.pulled = this.sinking = this.led = this.dived = this.grounded = 0;
    this.until = PLUNGE.every[1];
    this.plunges = this.lets = this.thrown = false;
    this.onTurn?.('stands');
  }

  /** The angle at which that hook is, the two of them so far apart, metres, and that much higher than whoever holds them. */
  private angleOf(i: number, apart: number, above = 0) {
    return this.angle - (this.side * (above + (i - 0.5) * apart)) / SKIN;
  }

  /** Where one is by now: behind the edge one hangs from, or in front of it; and what one holds on by. */
  private carry(dt: number, wish: Wish) {
    const { worm, edge, angle, swim, v, w, f, s, up, at, eye } = this;
    const skin = worm.skin!;
    const l = Hide.along(edge!, angle);
    this.standing = clamp(this.standing + (this.grip === 'rides' ? dt / DRIVE.rises : 0));
    const k = this.standing ** 2 * (3 - 2 * this.standing);
    const before = v.copy(at);
    if (!skin.place(l - mix(HANGS.front, DRIVE.stands, k), angle, at)) return;
    if (this.grounded > 0) {
      const sand = this.land.height(at.x, at.z);
      if (at.y < sand) at.y = sand;
      else if (!this.passenger) this.grounded = 0;
    }
    if (dt > 0) this.going.lerp(before.sub(at).divideScalar(-dt), ease(dt, 6));
    Object.assign(this.perch, [l - mix(HANGS.front, DRIVE.stands, k), angle, k]);
    // towards its head; off its hide; up along the edge
    swim.pose(swim.gone - l, v, this.q);
    f.set(0, 0, 1).applyQuaternion(this.q);
    up.subVectors(at, v).addScaledVector(f, -up.dot(f)).normalize();
    s.crossVectors(f, up).multiplyScalar(-this.side);
    // hanging, one has the edge in front of one's eyes; up there, one stands
    eye.copy(at).addScaledVector(UP, 1.72 * k);
    eye.addScaledVector(f, -(HANGS.front + HANGS.back) * (1 - k)).addScaledVector(up, HANGS.off * (1 - k));
    if (k < 1) eye.y = Math.max(eye.y, this.land.height(eye.x, eye.z) + HANGS.over);
    // ---- the hooks, over that edge; then ahead, on both sides
    const u = clamp((this.standing * DRIVE.rises - REINS.throws) / REINS.fly);
    this.hooks.forEach((hook, i) => {
      const side = i ? 1 : -1;
      if (u < 1) {
        const a = this.angleOf(i, HANGS.apart, HANGS.under);
        skin.place(Hide.along(edge!, a) - HANGS.front, a, hook.at);
        hook.up.copy(up);
      }
      if (u > 0) {
        skin.place(l - DRIVE.stands - REINS.ahead, this.angleOf(i, REINS.apart), v, w);
        const flies = u * u * (3 - 2 * u);
        if (u < 1) hook.at.lerp(v, flies).addScaledVector(UP, 4 * REINS.high * u * (1 - u));
        else hook.at.copy(v);
        hook.up.lerp(w, flies).normalize();
      }
      // one hangs from both, one pulls both for it not to dive; else the one on the side it turns to
      const pulled = this.grip === 'climbs' || (this.plunges && wish.hold) ? 1 : -side * this.side * this.bend;
      hook.pulled += (pulled - hook.pulled) * ease(dt, 4);
      const pull = HANDS.pulls * hook.pulled;
      const [ahead, near, below, apart] = HANDS.hangs;
      const [front, high, wide] = HANDS.stands;
      hook.hand.copy(eye).addScaledVector(f, ahead).addScaledVector(up, -near).addScaledVector(UP, -below).addScaledVector(s, side * apart);
      hook.hand.lerp(v.copy(at).addScaledVector(UP, high + pull).addScaledVector(f, front - pull).addScaledVector(s, side * wide), k);
      hook.hangs = mix(REINS.hangs, hook.pulled > 0 ? 0 : REINS.slack, Math.abs(hook.pulled));
      if (u < 1) return;
      // a rope lies on the hide, not in it
      skin.place(l - DRIVE.stands - 0.5 * REINS.ahead, this.angleOf(i, 0.5 * REINS.apart), v);
      const over = 0.5 * (hook.at.y + hook.hand.y) - v.y - REINS.off;
      hook.hangs = Math.min(hook.hangs, over / hook.at.distanceTo(hook.hand));
    });
    if (u === 1 && !this.thrown) {
      this.thrown = true;
      this.onTurn?.('reins');
    }
    worm.hooks.hold(dt, this.hooks, this.calm ? 0 : Math.max(this.shakes, this.plunges ? 0.35 : 0), at, swim.way);
  }

  // ---- on its back

  private drive(dt: number, wish: Wish, azimuth: number) {
    const { swim } = this;
    swim.loose = 1;
    this.led += swim.pace * dt;
    // ---- it stays turned as one holds it: whoever stands there is on top of it
    this.turned += (-this.angle - this.turned) * ease(dt, 1.1);
    const pace = this.lets ? LETS.pace : wish.ahead > 0 ? mix(DRIVE.goes, DRIVE.fast, wish.ahead) : mix(DRIVE.goes, DRIVE.slow, -wish.ahead);
    swim.pace += (pace - swim.pace) * ease(dt, this.lets ? 0.7 : DRIVE.keen);
    const want = wish.look || this.lets ? 0 : clamp(towards(swim.way, azimuth) / 0.4, -1, 1);
    this.bend = this.clear(dt, want);
    swim.bend = this.bend;
    if (wish.land && !this.plunges) this.lets = true;
    if (this.lets) {
      this.sinking += (LETS.sinks - this.sinking) * ease(dt, 0.6);
      swim.sunk += this.sinking * dt;
      if (this.lowest) this.down();
      return;
    }
    // ---- it wants to go back where it came from
    this.until -= dt;
    this.warns = this.plunges ? 1 : smooth(-this.until, -PLUNGE.warns, 0);
    if (!this.plunges && this.until <= 0) {
      this.plunges = true;
      this.pulled = 0;
      this.onTurn?.('plunges');
    }
    swim.high = FLOATS - (this.plunges && !wish.hold ? PLUNGE.dips : 0);
    this.shakes += ((this.plunges ? 0.5 : 0) - this.shakes) * ease(dt, 3);
    const goal = this.plunges && !wish.hold ? PLUNGE.sinks : -PLUNGE.rises;
    this.sinking += (goal - this.sinking) * ease(dt, 1.5);
    swim.sunk = Math.max(0, swim.sunk + this.sinking * dt);
    if (swim.sunk === 0) this.sinking = Math.max(this.sinking, 0);
    if (!this.plunges) return;
    if (wish.hold) this.pulled += dt;
    if (this.lowest) return this.throw();
    if (this.pulled < PLUNGE.held + PLUNGE.harder * this.dived) return;
    this.plunges = false;
    this.dived = Math.min(this.dived + 1, PLUNGE.times);
    this.until = rand(PLUNGE.every) * (1 - PLUNGE.sooner * this.dived);
    this.onTurn?.('yields');
  }

  /** Someone else leads it: one goes along, beside them. */
  private share(dt: number, wish: Wish) {
    const { swim } = this;
    this.led += swim.pace * dt;
    this.angle += (this.side * (SHARES.beside / SKIN) - swim.roll - this.angle) * ease(dt, SHARES.soon);
    this.bend = clamp(swim.bend, -1, 1);
    this.until = Infinity;
    this.shakes = this.warns = 0;
    this.grounded = this.lowest ? this.grounded + dt : 0;
    if (this.grounded > 0 && swim.pace > 3 * LETS.pace) return this.throw();
    if (this.grounded > SHARES.waits || (this.grounded > 0 && wish.land)) return this.letGo('lands');
    if (wish.land) this.throw();
  }

  /** The place one hangs from goes under the sand. */
  private get under() {
    return this.hung > 1 && this.at.y < this.land.still(this.at.x, this.at.z) - 6;
  }

  /** The sand is at one's feet. */
  private get lowest() {
    return this.at.y < this.land.height(this.at.x, this.at.z) + 0.5;
  }

  /** One steps down on the sand, and it goes. */
  private down() {
    this.at.y = this.land.height(this.at.x, this.at.z);
    this.leaves = true;
    this.letGo('lands');
  }

  private letGo(turn: Turn) {
    this.grip = 'none';
    if (turn === 'lands' && this.led > 0) this.tells = TELLS.led;
    this.worm?.hooks.rest();
    this.shakes = this.warns = 0;
    this.plunges = this.known = false;
    this.edges.length = 0;
    this.onTurn?.(turn);
  }

  /** How it bends, -1..1: as one wants it to, unless something stands there. */
  private clear(dt: number, want: number) {
    this.looked -= dt;
    if (this.looked > 0 && Math.abs(want - this.wanted) < 0.12) return this.bend + (this.chosen - this.bend) * ease(dt, 1.6);
    this.looked = 0.2;
    this.wanted = want;
    const head = this.swim.place(this.swim.gone, this.v);
    const { way } = this.swim;
    let least = Infinity;
    for (const b of [want, 0, 0.5, -0.5, 1, -1]) {
      let [x, z, a, cost] = [head.x, head.z, way, Math.abs(b - want)];
      const step = ROOM.sight / 10;
      for (let i = 0; i < 10; i++) {
        a += (b / ROUND) * step;
        x += Math.sin(a) * step;
        z -= Math.cos(a) * step;
        const near = 1 - 0.06 * i;
        cost += 3 * near * (1 - smooth(this.solids.stone(this.w.set(x, this.land.still(x, z), z)), 0.65 * ROOM.stones, ROOM.stones));
        cost += 3 * near * (1 - smooth(Math.hypot(x - this.craft.x, z - this.craft.z), 0.7 * ROOM.craft, ROOM.craft));
        const out = Math.hypot(x, z);
        if (out > ROOM.out) cost += near * (0.5 + (out - ROOM.out) / 400);
      }
      if (cost < least) [least, this.chosen] = [cost, b];
    }
    return this.bend + (this.chosen - this.bend) * ease(dt, 1.6);
  }

  // ---- off it

  /** Someone shot one off it. */
  shot() {
    if (this.grip === 'climbs' || this.grip === 'rides') this.throw();
  }

  /** It has shaken one off, or gone back under the sand with one on it. */
  private throw() {
    const { swim, going } = this;
    const [sin, cos] = [Math.sin(swim.way), Math.cos(swim.way)];
    const flank = this.grip === 'climbs';
    if (!flank) this.side = Math.random() < 0.5 ? 1 : -1;
    going.set(sin * swim.pace * FALL.keeps + this.side * cos * FALL.aside, FALL.up, -cos * swim.pace * FALL.keeps + this.side * sin * FALL.aside);
    this.letGo('throws');
    this.grip = 'falls';
    if (!flank) this.leaves = true;
  }

  private tumble(dt: number) {
    const { at, going, swim, v } = this;
    going.y -= FALL.heavy * dt;
    at.addScaledVector(going, dt);
    // down its flank, not through it
    const { l } = swim.near(at.x, at.z);
    swim.pose(l, v, this.q);
    const out = this.w.subVectors(at, v);
    const r = out.length();
    if (r < FALL.skin && r > 1) {
      out.divideScalar(r);
      at.addScaledVector(out, FALL.skin - r);
      const into = going.dot(out);
      if (into < 0) going.addScaledVector(out, -into);
      going.multiplyScalar(1 - ease(dt, 0.25));
    }
    this.eye.copy(at).addScaledVector(UP, 1.1);
    const sand = this.land.height(at.x, at.z);
    if (at.y > sand) return;
    at.y = sand;
    this.dazed = this.rules.dazed;
    this.letGo('lands');
  }
}
