import * as THREE from 'three';
import type { Storm } from '../particles/Storm';
import type { Land } from '../world/Land';
import { Lunge } from '../worm/Lunge';
import type { Worm } from '../worm/Worm';
import { nothing, type Wish } from './Controls';
import { towards } from './Flight';
import { Ride } from './Ride';
import type { Solids } from './Solids';
import type { Tremor } from './Tremor';

/**
 * What it is doing. `away`: nobody knows. It `comes`, and lifts the sand; it `strays`, when it has lost the trail; it
 * `dives`, then `listens`: not a sound. Then it `stands`, out of the sand, in front of whoever kept still, and `leaves`;
 * or it `takes` whoever did not. After that it `passes` beside whoever is on foot, its back out of the sand: they may climb on
 * it (play/Ride.ts).
 */
export type Deed = 'away' | 'comes' | 'strays' | 'dives' | 'listens' | 'stands' | 'leaves' | 'passes' | 'takes';
/**
 * What the visitor is told of it: something comes, it draws near, it listens, it stands there, it has heard, it has lost the
 * trail, it comes for someone, it took them. Then, as it passes: it comes back, or turns round for whoever missed it; one may
 * run to it, one stands beside it; the hook slipped, too early or too late; one climbs, it shakes itself; one leads it, it
 * dives, it lets one down; one has led it. Or its mouth took them on its way.
 */
export type Sign =
  | 'nothing' | 'comes' | 'nears' | 'listens' | 'shows' | 'hears' | 'strays' | 'knows' | 'takes'
  | 'returns' | 'turns' | 'offers' | 'brushes' | 'early' | 'late' | 'lifts' | 'shakes' | 'obeys' | 'plunges' | 'lowers' | 'led' | 'snaps';

const DEG = Math.PI / 180;
/** How sure it must be of someone to come, and under what it gives up, 0..1 (Tremor.heed). */
const HEED = { comes: 0.34, lost: 0.12 };
/** Metres from the noise: where it is first seen; from where nothing calls it back; where it goes under; from the visitor, where it bursts out. */
const FAR = { seen: 4600, sure: 2300, under: 1500, out: 2700 };
/** Metres from the visitor to the middle of what the sand will remember of its way. */
const MIDDLE = 1950;
/** The second time, everyone has seen it: it only goes under right in front of the noise, metres. */
const AGAIN = 420;
/** Metres per second when it hardly hears anything and when it hears nothing else; once it has lost the trail. Radians per second it can turn. */
const PACE = { least: 66, most: 108, stray: 50, turn: 0.14 };
/** What it makes of the sand over it, metres (world/Heave.ts). */
const SWELL = { high: 150, ahead: 330, behind: 1100, aside: 520, rings: 5 };
/** Seconds: to go under; to be lost from sight; how long it listens; how long it looks around, twice the movement of Blender. */
const TIME = { dive: 3.2, stray: 7, listen: 4.8, sway: 22.84 };
/** The movement of Blender at the moment the sand bursts, and how long it takes from there, seconds. */
const BREACH = { from: 3.1, over: 15.9 };
/** What it hears before it strikes, seconds of the loudest noise: while it listens, while it stands, while it comes back. Quieter than this, or farther from the visitor, metres, a noise tells it nothing. */
const BEARS = { listening: 0.3, standing: 1.7, passing: 0.9, deaf: 0.06, far: 300 };
/** On board, higher than this over the sand, metres, one is out of reach. */
const REACH = 45;
/**
 * One step too many. `from`: metres from there, it bursts out. Seconds: not a sound; then, from the moment it bursts out,
 * it rises and opens its mouth; it holds it there, wide open; it throws itself on whoever made that noise. It is dark; one
 * wakes up, and sees again. `over`: how high over them the middle of its mouth goes by, metres; what is left to go when it
 * shuts, and once it has, metres.
 */
const TAKE = { from: 1200, still: 0.55, rise: 3.7, opens: [0.7, 2.9], strikes: 4.5, dark: [6.15, 6.5], wake: 10.2, sees: 1.4, over: 78, shuts: [40, -330] } as const;
/** The same as it swims by: its mouth closes on them at once. Seconds. */
const SNAP = { dark: [0.3, 0.65], wake: 3.8 } as const;
/** It comes back to pass by someone: from how far, metres; closer to its hide than this, one feels it in the sand. */
const PASSES = { from: 2300, feels: 150 };
/** How much harder than anything else the sand is shaken when it bursts out. */
const BLOW = 1.5;
/** Seconds for which what it left stays as it is, and that the wind takes to fill it in; for which it is less curious. */
const AFTER = { kept: 25, gone: 80, tired: 50, ridden: 100 };
/** For those who asked for less movement, one is simply taken: it is dark at once, and not for long. Seconds. */
const GENTLY = { dark: [0, 0.5], wake: 3.4 } as const;
/** Milliseconds of work per picture for what must be ready when it bursts out. */
const WORK = 2;
/** What the line of sand gives to the last part of its way, the one nobody sees. */
const LAST = 0.22;
/** From so near its hide, metres, the line of sand shows the rings that come. */
const RINGS = 45;
/** The narrow picture of a phone soon loses it: how hard the eye is drawn along with it, 0..1, and that times the angle it has to turn. */
const DRAWS = { most: 0.6, gently: 0.42 };

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

/** Who it hears: where they are, how high over the sand, metres; on foot, or not; where they look, radians; where they go, metres per second. */
export interface Prey {
  at: THREE.Vector3;
  high: number;
  walks: boolean;
  azimuth: number;
  going: Readonly<THREE.Vector3>;
}

/**
 * The worm and the noise. It comes from far away, seen by what it does to the
 * sand; it goes under, and everything falls silent. Whoever keeps still then
 * sees it burst out of the desert. Whoever does not is taken.
 */
export class Hunt {
  deed: Deed = 'away';
  /** seconds since it started doing that */
  clock = 0;
  /** where it is, and how fast it goes, metres per second */
  readonly at = new THREE.Vector3();
  pace = 0;
  /** from the visitor to it, metres */
  away: number = FAR.seen;
  /** 0..1: how hard the sand trembles under the visitor; more than that for a moment, when it bursts out */
  quake = 0;
  /** 0..1: how much of every other sound is gone */
  hush = 0;
  /** 0..1: how much of the light is gone */
  dark = 0;
  /** what the line of sand tells: how near it is, 0..1; on which side, -1 or 1; how well it can be made out, 0..1; while it is away, how much noise is left before it comes, 1..0 */
  readonly gauge = { near: 0, side: 1, shown: 0, wakes: 0, edges: 0 };
  /** what draws the eye, how strongly, 0..1, and whether one still looks where one likes, 0, or not, 1 */
  readonly lure = { at: new THREE.Vector3(), pull: 0, holds: 0 };
  /** how many times it burst out, and took someone; it does so as it swims by */
  shows = 0;
  catches = 0;
  snapped = false;
  onDeed: ((deed: Deed) => void) | null = null;
  /** the worm at the surface, and whoever climbs on it */
  readonly ride: Ride;
  /** it heard something while it stood there: it will be back */
  private angry = false;
  /** the way it throws itself on someone; it has burst out */
  private readonly lunge = new Lunge();
  private burstOut = false;
  /** it has shown itself: from now on it comes straight to whoever calls it, for them to try again; until one has ridden it */
  private met = false;
  /** what it has heard since it listens, seconds of the loudest noise */
  private told = 0;
  /** how many times it will still come by again for whoever misses it */
  private again = 0;
  /** the one it passes by is on foot */
  private walks = false;
  /** the way it goes, radians; whether it has been seen since it came */
  private way = 0;
  private seen = false;
  /** seconds since it is gone */
  private after = 0;
  private work: Generator<void> | null = null;
  /** the hole it comes out of */
  private readonly out = new THREE.Vector3();
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly tremor: Tremor,
    private readonly worm: Worm,
    private readonly storm: Storm,
    private readonly land: Land,
    private readonly solids: Solids,
    /** where the craft is, and where the sun */
    private readonly craft: Readonly<THREE.Vector3>,
    private readonly sun: Readonly<THREE.Vector3>,
    /** the visitor asked their machine to move less */
    readonly calm: boolean,
  ) {
    tremor.most = 1;
    this.ride = new Ride(worm, storm, land, solids, craft, sun);
    this.ride.calm = calm;
  }

  /** Nothing has ever happened here. */
  rest() {
    this.clear();
    this.met = this.snapped = false;
    this.deed = 'away';
    this.clock = this.quake = this.hush = this.dark = this.gauge.shown = 0;
    this.away = FAR.seen;
    this.tremor.rest();
  }

  private clear() {
    this.work = null;
    this.angry = this.seen = false;
    this.pace = this.told = this.lure.pull = this.lure.holds = 0;
    this.solids.beast = null;
    this.ride.rest();
    this.worm.hide();
    this.storm.clear();
    this.land.heave.end();
  }

  /** Does anything of the desert move because of it? */
  get stirs() {
    const { kept } = this.land.heave;
    return (this.deed !== 'away' && this.deed !== 'listens') || (kept > 0 && kept < 1);
  }

  /** 0..1: how fast it slides out of the sand, or back into it. */
  get slides() {
    return this.worm.group.visible ? clamp(Math.abs(this.worm.slide) / 110) : 0;
  }

  get sign(): Sign {
    const { deed } = this;
    if (deed === 'comes') return this.seen || this.away < FAR.sure + 500 ? 'nears' : 'comes';
    if (deed === 'dives' || deed === 'listens') return 'listens';
    if (deed === 'stands' || deed === 'leaves') return this.angry ? 'hears' : deed === 'stands' ? 'shows' : 'nothing';
    if (deed === 'strays') return 'strays';
    if (deed === 'takes') return !this.calm && this.dark <= 0.5 ? 'knows' : this.snapped ? 'snaps' : 'takes'; // what to remember is for the dark: before, it would sound like a way out
    if (deed !== 'passes') return 'nothing';
    const { ride } = this;
    if (ride.grip === 'climbs') return ride.shakes > 0.3 || ride.warns > 0 ? 'shakes' : 'lifts';
    if (ride.grip === 'rides') return ride.lets ? 'lowers' : ride.plunges ? 'plunges' : 'obeys';
    if (ride.tells > 0 && ride.led > 0) return 'led';
    if (ride.grip === 'falls' || !this.walks) return 'nothing';
    if (ride.late) return this.comesAgain ? 'turns' : 'nothing';
    if (ride.chases) return 'knows';
    if (ride.tells > 0) return ride.missed < 0 ? 'early' : 'late';
    return ride.ahead > 0 ? 'returns' : ride.away < ride.rules.near ? 'brushes' : 'offers';
  }

  /** They ran to it and missed it: it will turn round. */
  private get comesAgain() {
    return this.met && this.walks && this.ride.tried && this.again > 0;
  }

  private turnTo(deed: Deed) {
    this.deed = deed;
    this.clock = 0;
    this.onDeed?.(deed);
  }

  /** True once it took someone and all is dark: they open their eyes somewhere else. */
  step(dt: number, prey: Prey, wish: Wish) {
    this.clock += dt;
    this.walks = prey.walks;
    const { deed } = this;
    // one opens one's eyes again; those who asked for less movement fall from it with their eyes shut
    if (deed !== 'takes') this.dark = this.calm && this.ride.grip === 'falls' ? 1 : Math.max(0, this.dark - dt / TAKE.sees);
    let wakes = false;
    if (deed === 'away') this.wait(dt, prey);
    else if (deed === 'comes') this.come(dt, prey);
    else if (deed === 'strays') this.stray(dt);
    else if (deed === 'dives') this.dive(dt, prey);
    else if (deed === 'listens') this.listen(dt, prey);
    else if (deed === 'stands') this.stand(dt, prey);
    else if (deed === 'leaves') this.leave(dt, prey);
    else if (deed === 'passes') this.pass(dt, prey, wish);
    else wakes = this.take(dt, prey);
    this.worm.update(dt);
    this.storm.step(dt);
    this.feel(dt, prey);
    return wakes;
  }

  /** What the visitor feels of it, and what the line of sand tells. */
  private feel(dt: number, prey: Prey) {
    const { deed, clock: t, gauge } = this;
    const [dx, dz] = [this.at.x - prey.at.x, this.at.z - prey.at.z];
    this.away = Math.hypot(dx, dz);
    const { ride } = this;
    const passes = deed === 'passes';
    if (passes) this.away = Math.min(this.away, Math.max(ride.away, 0));
    let quake = 0;
    if (deed === 'comes' || deed === 'strays' || deed === 'dives') quake = 0.95 * (this.land.heave.swelling.high / SWELL.high) * Math.exp(-this.away / 1100);
    else if (deed === 'stands') quake = BLOW * Math.exp(-t / 0.7) + 0.42 * (1 - smooth(t, 4, 15));
    else if (deed === 'leaves') quake = 0.3 * smooth(t, 0.5, 3) * (1 - smooth(t, 10, 14));
    else if (deed === 'takes' && t > TAKE.still) quake = Math.max(BLOW * Math.exp((TAKE.still - t) / 0.7), 0.35 + 0.75 * smooth(t, TAKE.strikes, TAKE.dark[0])) * (1 - smooth(t, ...TAKE.dark));
    else if (passes) quake = ride.grip === 'none' || ride.grip === 'falls' ? Math.max(0.8 * ride.out * Math.exp(-this.away / PASSES.feels), 0.5 * Math.exp(-this.away / 900)) : 0.3 + 0.95 * ride.shakes + 0.2 * ride.warns;
    if (!passes) quake *= 1 - smooth(prey.high, 3, 70);
    this.quake += (quake - this.quake) * ease(dt, quake > this.quake ? 14 : 5);
    const still = deed === 'listens' || (deed === 'takes' && (t < TAKE.still || this.dark > 0.5)) ? 1 : deed === 'dives' ? smooth(t, 0.3 * TIME.dive, TIME.dive) : 0;
    this.hush += (still - this.hush) * ease(dt, still > this.hush ? 5 : deed === 'stands' || deed === 'takes' ? 3 : 0.6);

    // while it listens nobody knows where it is, but whoever makes a noise sees it come
    const taken = deed === 'takes';
    const heard = deed === 'listens' ? clamp(this.told / BEARS.listening) : 0;
    const shown = deed === 'comes' || (passes && ride.grip === 'none' && ride.ahead > 0) ? 1 : taken ? 1 - smooth(t, 2, 2.8) : smooth(heard, 0, 0.4);
    const unseen = gauge.shown < 0.03;
    gauge.shown += (shown - gauge.shown) * ease(dt, taken || heard > 0 ? 9 : 2.2);
    const far = this.away > FAR.under ? LAST + ((1 - LAST) * (this.away - FAR.under)) / (FAR.seen - FAR.under) : (LAST * this.away) / FAR.under;
    const near = taken ? 1 : heard > 0 ? 1 - LAST * (1 - 0.7 * heard) : 1 - clamp(far);
    gauge.near += (near - gauge.near) * ease(dt, taken ? 3 : unseen ? 1e3 : 6);
    gauge.edges += ((passes && ride.grip === 'none' && ride.away < RINGS ? 1 : 0) - gauge.edges) * ease(dt, 4);
    gauge.wakes += ((deed === 'away' ? clamp(this.tremor.heed / HEED.comes) ** 2 : 0) - gauge.wakes) * ease(dt, 2);
    const aside = Math.sin(Math.atan2(dx, -dz) - prey.azimuth);
    if (aside * gauge.side < -0.3) gauge.side = -gauge.side;
  }

  // ---- far away

  private wait(dt: number, prey: Prey) {
    const { heave } = this.land;
    // the wind fills in what it left
    if (heave.kept > 0) {
      this.after += dt;
      heave.kept = 1 - smooth(this.after, AFTER.kept, AFTER.kept + AFTER.gone);
      if (heave.kept <= 0) heave.end();
    }
    if (this.tremor.heed > HEED.comes) this.rise(prey);
  }

  private rise(prey: Prey) {
    const { x, z } = prey.at;
    const a = this.choose(prey);
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    this.at.set(x + sin * FAR.seen, 0, z - cos * FAR.seen);
    this.way = a + Math.PI;
    this.pace = PACE.least;
    this.seen = this.angry = false;
    this.land.heave.begin(x + sin * MIDDLE, z - cos * MIDDLE);
    this.gauge.near = 0;
    this.gauge.side = Math.sin(a - prey.azimuth) < 0 ? -1 : 1;
    this.turnTo('comes');
  }

  /** From where it comes: where one sees it best, rather where one looks, never through the stones. */
  private choose({ at, azimuth }: Prey) {
    let [best, way] = [-Infinity, 0];
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * 2 * Math.PI;
      const seen = this.sight(at, a, FAR.under, FAR.seen, 240) * (1 - this.solids.hide(at, a, FAR.seen));
      const stones = Math.min(...[1600, 2300, 3000, 3700].map((d) => this.free(at, a, d)));
      const score = 0.7 * Math.cos(a - azimuth) + 2 * seen - 2.5 * (1 - smooth(stones, 420, 620)) - 0.6 * smooth(this.glare(a), Math.cos(32 * DEG), Math.cos(14 * DEG));
      if (score > best) [best, way] = [score, a];
    }
    return way;
  }

  /** 1 where the sun is, -1 behind one's back. */
  private glare(a: number) {
    return Math.cos(a - Math.atan2(this.sun.x, -this.sun.z));
  }

  /** How far the stones are from the place that far in that direction, metres. */
  private free(from: THREE.Vector3, a: number, far: number) {
    const x = from.x + Math.sin(a) * far;
    const z = from.z - Math.cos(a) * far;
    return this.solids.distance(this.v.set(x, this.land.height(x, z), z));
  }

  /** Which share of something so high is seen between these distances, over the dunes in front of it. */
  private sight(from: THREE.Vector3, a: number, near: number, far: number, high: number) {
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    const eye = Math.max(from.y, this.land.height(from.x, from.z)) + 1.7;
    let [skyline, seen, all] = [-1, 0, 0];
    for (let d = 8; d < far; d *= 1.045) {
      const y = this.land.height(from.x + sin * d, from.z - cos * d) - eye;
      skyline = Math.max(skyline, y / d);
      if (d < near) continue;
      seen += clamp((y + high - skyline * d) / high);
      all++;
    }
    return all ? seen / all : 0;
  }

  // ---- under the sand

  /** It goes on; the sand over it rises towards that height, metres, or falls. */
  private advance(dt: number, high: number, quick: number) {
    const { swelling: s } = this.land.heave;
    const length = this.pace * dt;
    this.at.x += Math.sin(this.way) * length;
    this.at.z -= Math.cos(this.way) * length;
    s.high += (high - s.high) * ease(dt, quick);
    const much = clamp(s.high / SWELL.high);
    Object.assign(s, { x: this.at.x, z: this.at.z, way: this.way, ahead: SWELL.ahead, behind: SWELL.behind, aside: SWELL.aside, rings: SWELL.rings * much, veiled: 1 });
    this.land.heave.drag(length, much);
    this.storm.trail(s, length, this.pace);
  }

  private flatten() {
    const { swelling } = this.land.heave;
    swelling.high = swelling.rings = 0;
  }

  private come(dt: number, prey: Prey) {
    const { source, heed } = this.tremor;
    const [dx, dz] = [source.x - this.at.x, source.z - this.at.z];
    const far = Math.hypot(dx, dz);
    this.way += clamp(towards(this.way, Math.atan2(dx, -dz)), -PACE.turn * dt, PACE.turn * dt);
    this.pace += (mix(PACE.least, PACE.most, smooth(heed, 0.2, 0.8)) - this.pace) * ease(dt, 0.6);
    this.advance(dt, SWELL.high, 0.75);
    if (heed < HEED.lost && (this.seen || far > FAR.sure)) this.turnTo('strays');
    else if (this.met && prey.walks) {
      if (far < PASSES.from) this.surface(prey);
    }
    else if (far < (this.seen ? AGAIN : FAR.under)) this.turnTo('dives');
  }

  private stray(dt: number) {
    this.way += 0.1 * dt * this.gauge.side;
    this.pace += (PACE.stray - this.pace) * ease(dt, 0.5);
    this.advance(dt, SWELL.high * (1 - smooth(this.clock, 0, TIME.stray - 1)), 3);
    if (this.clock > TIME.stray) this.vanish();
  }

  private dive(dt: number, prey: Prey) {
    this.advance(dt, SWELL.high * (1 - smooth(this.clock, 0, 0.85 * TIME.dive)), 9);
    if (this.clock < TIME.dive) return;
    this.flatten();
    this.told = 0;
    if (!this.seen) this.stage(prey);
    this.turnTo('listens');
  }

  private vanish() {
    this.flatten();
    this.tremor.heed = this.pace = this.after = 0;
    this.tremor.tired = AFTER.tired;
    this.turnTo('away');
  }

  /** It heard more than it bears. */
  private hears(dt: number, { at, high }: Prey, bears: number) {
    const { noise, source } = this.tremor;
    if (high < REACH && noise > BEARS.deaf && Math.hypot(source.x - at.x, source.z - at.z) < BEARS.far) this.told += dt * noise;
    return this.told > bears;
  }

  private listen(dt: number, prey: Prey) {
    this.prepare();
    if (this.hears(dt, prey, BEARS.listening)) this.seize(prey);
    else if (this.clock < TIME.listen) return;
    else if (!this.seen) this.burst(prey);
    else if (prey.walks) this.surface(prey);
    else this.vanish(); // it has lost the one it came back for
  }

  /** Where it will burst out: in front of whoever may see it, near where it went under. */
  private stage({ at, azimuth, going }: Prey) {
    const under = Math.atan2(this.at.x - at.x, at.z - this.at.z);
    // in flight, on one side of one's way
    const fast = Math.hypot(going.x, going.z) > 15;
    const way = Math.atan2(going.x, -going.z);
    let [best, a] = [-Infinity, under];
    for (let i = -8; i <= 8; i++) {
      const b = under + i * 8 * DEG;
      const [x, z] = [at.x + Math.sin(b) * FAR.out, at.z - Math.cos(b) * FAR.out];
      const craft = Math.hypot(this.craft.x - x, this.craft.z - z);
      const score =
        1.2 * Math.cos(b - azimuth) +
        1.1 * this.sight(at, b, FAR.out - 60, FAR.out + 60, 160) -
        0.03 * Math.abs(i) -
        1.1 * smooth(this.glare(b), -0.5, 0.8) -
        1.5 * this.solids.hide(at, b, FAR.out) -
        2.5 * (1 - smooth(this.free(at, b, FAR.out), 600, 1000)) -
        2 * (1 - smooth(craft, 600, 900)) -
        1.5 * (1 - smooth(this.land.heave.inside(x, z), 200, 640)) -
        (fast ? 1.2 * smooth(Math.cos(b - way), Math.cos(30 * DEG), Math.cos(12 * DEG)) : 0);
      if (score > best) [best, a] = [score, b];
    }
    const x = at.x + Math.sin(a) * FAR.out + going.x * TIME.listen;
    const z = at.z - Math.cos(a) * FAR.out + going.z * TIME.listen;
    this.out.set(x, this.land.height(x, z), z);
    this.work = this.land.heave.rim(x, z);
  }

  /** What must be ready in time, a little at each picture. */
  private prepare(all = false) {
    const until = performance.now() + WORK;
    while (this.work && (all || performance.now() < until)) if (this.work.next().done) this.work = null;
  }

  // ---- out of the sand

  private burst({ at }: Prey) {
    this.prepare(true);
    const { out, worm } = this;
    this.at.copy(out).setY(0);
    this.pace = this.told = 0;
    worm.place(out.x, out.y, out.z, Math.atan2(at.x - out.x, out.z - at.z));
    worm.play('Breach', BREACH.from);
    this.storm.blast(out.x, out.z);
    this.solids.beast = worm;
    this.seen = true;
    this.shows++;
    this.turnTo('stands');
  }

  private stand(dt: number, prey: Prey) {
    const { land: { heave }, worm, lure, clock: t } = this;
    if (heave.grown < 1) heave.grown = smooth(t, 0, 3.4);
    this.storm.pour(dt, worm);
    // the eye goes up along with it
    lure.at.setFromMatrixPosition(worm.joints[0].matrixWorld);
    lure.pull = smooth(t, 0.15, 1.6) * (1 - 0.4 * smooth(t, BREACH.over, BREACH.over + 3));
    if (t > 5 && this.hears(dt, prey, BEARS.standing)) this.angry = true;
    const stays = t > BREACH.over + TIME.sway;
    if (!stays && !(this.angry && t > BREACH.over)) return;
    worm.play('Withdraw', 0, stays ? 0.3 : 1.2);
    this.work = heave.pit(this.out.x, this.out.z);
    this.turnTo('leaves');
  }

  private leave(dt: number, prey: Prey) {
    const { land: { heave }, clock: t, tremor, lure } = this;
    this.prepare();
    this.storm.pour(dt, this.worm);
    // the eye comes down with it
    lure.at.setFromMatrixPosition(this.worm.joints[0].matrixWorld);
    lure.pull = smooth(t, 1, 3) * (1 - smooth(t, 13, 14));
    if (!this.work && heave.grown < 1) {
      if (t > 11.6 && t - dt <= 11.6) this.storm.close(this.out.x, this.out.z);
      heave.grown = smooth(t, 9, 13.6);
    }
    if (this.worm.group.visible) return;
    this.solids.beast = null;
    heave.grown = 1;
    lure.pull = 0;
    this.met = true;
    if (prey.walks) return this.surface(prey);
    if (!this.angry || tremor.heed < HEED.lost) return this.vanish();
    // it comes back, for whoever still makes noise
    this.angry = false;
    this.way = Math.atan2(tremor.source.x - this.at.x, this.at.z - tremor.source.z);
    this.pace = PACE.least;
    this.turnTo('comes');
  }

  // ---- its back out of the sand

  /** From where it is, it comes to pass beside whoever is on foot. */
  private surface({ at }: Prey, again: number = this.ride.rules.again) {
    this.again = again;
    this.told = 0;
    this.angry = false;
    this.ride.begin(this.at, at);
    this.solids.beast = this.worm;
    this.turnTo('passes');
  }

  private pass(dt: number, prey: Prey, wish: Wish) {
    const { ride, worm, tremor, lure } = this;
    const { stood } = ride;
    ride.step(dt, prey.at, wish, prey.azimuth);
    if (ride.stood > stood) this.met = false; // the next one will see all of it again
    this.at.setFromMatrixPosition(worm.joints[0].matrixWorld).setY(0);
    this.pace = ride.swim.pace;
    lure.pull += (this.draws(prey) - lure.pull) * ease(dt, 3);
    if (ride.grip === 'none' && prey.walks) {
      // its mouth is still to come: it hears every step
      if (ride.ahead > 0 && !ride.chases && this.clock > ride.rules.stops && this.hears(dt, prey, BEARS.passing)) ride.chase();
      if (ride.upon && ride.out > 0.5) return this.snap();
    }
    if (!ride.over) return;
    lure.pull = 0;
    worm.hide();
    this.solids.beast = null;
    ride.rest();
    if (this.comesAgain) return this.surface(prey, this.again - 1);
    if (!this.met || tremor.heed < HEED.lost) {
      const ridden = !this.met;
      this.vanish();
      if (ridden) tremor.tired = AFTER.ridden;
      return;
    }
    // someone still makes noise: it turns round
    this.seen = false;
    this.way = Math.atan2(tremor.source.x - this.at.x, this.at.z - tremor.source.z);
    this.turnTo('comes');
  }

  /** How hard the eye of whoever leaves it alone goes along with it, then stays on the flank to run to: on a phone, unless they walk elsewhere. */
  private draws({ at, azimuth, going, walks }: Prey) {
    const { ride, lure } = this;
    if (ride.grip !== 'none' || ride.late) return 0;
    ride.shown(lure.at);
    const off = Math.abs(towards(azimuth, Math.atan2(lure.at.x - at.x, at.z - lure.at.z)));
    const elsewhere = off > 1 && Math.hypot(going.x, going.z) > 1;
    return ride.thumbs && walks && !elsewhere ? Math.min(DRAWS.most, DRAWS.gently / off) : 0;
  }

  private snap() {
    this.lure.pull = 0;
    this.snapped = true;
    this.catches++;
    this.turnTo('takes');
  }

  // ---- one step too many

  private seize(prey: Prey) {
    const { at, going } = prey;
    const a = this.corner(prey);
    const lead = TAKE.still + TAKE.strikes; // where one will be by then
    const [x, z] = [at.x + going.x * lead + Math.sin(a) * TAKE.from, at.z + going.z * lead - Math.cos(a) * TAKE.from];
    this.out.set(x, this.land.height(x, z), z);
    this.at.copy(this.out).setY(0);
    this.work = null;
    this.burstOut = false;
    this.catches++;
    this.turnTo('takes');
  }

  /** From where it takes someone: where they look, its mouth rather in the sun, over nothing but sand. */
  private corner({ at, azimuth }: Prey) {
    let [best, way] = [-Infinity, azimuth];
    for (let i = -9; i <= 9; i++) {
      const b = azimuth + i * 8 * DEG;
      const stones = Math.min(...[500, 850, TAKE.from].map((d) => this.free(at, b, d)));
      const score = 1.2 * Math.cos(b - azimuth) - 0.6 * this.glare(b) + 0.8 * this.sight(at, b, TAKE.from - 60, TAKE.from + 60, 160) - 2.5 * (1 - smooth(stones, 240, 460));
      if (score > best) [best, way] = [score, b];
    }
    return way;
  }

  /** True when they wake up. */
  private take(dt: number, { at, high }: Prey) {
    const { land: { heave }, clock: t, out, lure, tremor, worm, storm, lunge } = this;
    const { dark, wake } = this.calm ? GENTLY : this.snapped ? SNAP : TAKE;
    if (t >= wake) {
      this.snapped = false;
      tremor.rest();
      tremor.tired = AFTER.tired;
      this.turnTo('away');
      return true;
    }
    if (this.dark === 1) return false;
    this.dark = smooth(t, dark[0], dark[1]);
    if (this.dark === 1) this.clear(); // nobody sees any more
    if (this.snapped) {
      if (this.dark < 1) this.ride.step(dt, at, nothing(), 0);
      return false;
    }
    const burst = t - TAKE.still;
    if (this.dark === 1 || this.calm || burst < 0) return false;
    if (!this.burstOut) {
      this.burstOut = true;
      storm.blast(out.x, out.z, at);
      this.work = heave.rim(out.x, out.z);
    }
    this.prepare();
    if (!this.work && heave.grown < 1) heave.grown = smooth(burst, 0.4, 3.4);
    // it comes for them wherever they are
    const [dx, dz] = [at.x - out.x, at.z - out.z];
    lunge.aim(Math.hypot(dx, dz), this.land.height(at.x, at.z) - out.y + Math.min(high, REACH) + TAKE.over);
    const hold = 0.565 * smooth(burst, -0.35, TAKE.rise) - 0.04 + 0.045 * Math.max(0, burst - 0.55 * TAKE.rise);
    const strike = Math.max(0, burst - (TAKE.strikes - TAKE.still)) / 1.55;
    const lips = lunge.long * (hold + 0.62 * strike ** 2.1);
    const left = lunge.long - lips;
    const open = smooth(burst, ...TAKE.opens) * (1 - 0.8 * smooth(-left, -TAKE.shuts[0], -TAKE.shuts[1]));
    worm.place(out.x, out.y, out.z, Math.atan2(dx, -dz));
    worm.lie(lunge, lips, open, dt);
    storm.pour(dt, worm);
    // the eye goes up along with it, and cannot leave it
    lure.at.setFromMatrixPosition(worm.joints[1].matrixWorld);
    lure.pull = smooth(burst, 0, 0.5);
    lure.holds = smooth(burst, 0.1, 1.2);
    return false;
  }
}
