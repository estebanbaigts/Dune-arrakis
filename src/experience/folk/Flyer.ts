import * as THREE from 'three';
import type { Camp } from '../../content/camps';
import type { Call } from '../../content/calls';
import type { Airman } from '../../content/pilots';
import type { Craft } from '../craft/Craft';
import { Power } from '../craft/Power';
import { FULL } from '../craft/Startup';
import type { Moment } from '../company/said';
import { nothing, type Wish } from '../play/Controls';
import { Flight, towards, type Flown, type Gaze } from '../play/Flight';
import { Harm } from '../play/Harm';
import type { Solids } from '../play/Solids';
import { Walker, type Obstacle } from '../play/Walker';
import type { Land } from '../world/Land';

// Everything one may want to change about how hard they are, how rich they get and how much they bother anyone is here,
// and in Crew.ts (how many there are, how long they leave whoever plays alone).

/**
 * Their guns. Shots in one burst, seconds between two shots, and between two bursts; from how far they shoot, metres; how far
 * from the way their nose points, radians. `hits`: how many of their bolts hit from close by someone who flies straight on,
 * 0..1; the farther, the fewer; someone who turns, each metre per second squared of it over `turns`, is hit that much less.
 */
const SHOOTS = { burst: 5, each: 0.13, waits: [1.5, 2.6], far: 430, aside: 0.4, hits: 0.24, turns: 14, stray: 0.028 } as const;
/** A bolt, metres per second. */
const FAST = 620;
/** Seconds a fight lasts at most, counted from so close, metres, and those one takes to come there; harm they bear before they turn away, 0..1; harm of the other they are content with. */
const FIGHTS = { lasts: 22, comes: 50, near: 700, bears: 0.5, content: 0.5, seeks: 1.2 } as const;
/** Seconds for which one turns away from a fight; for which one who was hit is after whoever did it; for which one then looks for nobody. */
const AFTER = { away: 14, revenge: 16, peace: [100, 220] } as const;
/** The spice: how much they take in a second, grams, on their knees so long, seconds, so many times before they leave; what is worth bringing home, grams. */
const TAKES = { rate: 1.2, kneels: 19, times: 3, home: 60 } as const;
/** How far around the pocket, around the harvester, around home they land, metres; so close to it, metres, they give what they have. */
const LANDS = { pocket: [16, 46], field: [90, 260], rock: [6, 60], machine: [62, 90], gives: 5 } as const;
/** Farther than this, metres, they lock their wings if that is their way; back on them that close. */
const LONG = { from: 1100, until: 620 } as const;
/** No closer than this to another craft, metres, in the seconds to come: they turn aside. */
const ROOM = 48;
const AHEAD = 3;
/** Two craft on the sand stand at least so far apart, metres; and nobody goes up under one that is lower than that over them. */
const APART = { sand: 30, over: 60 } as const;
/** They look for stones so far ahead, metres, and go over them with that much room, looking that much higher each time. */
const OVER = { looks: [35, 80, 140, 210], room: 16, step: 30, most: 14 } as const;
/** What lives under the sand: that close, metres, nobody stays on foot; how high they go, and how far from it. */
const WORM = { near: 2600, high: 150, far: 1700 } as const;
/** Someone called back runs. How close to their craft they step aboard, metres. */
const ABOARD = 9.5;
/** Seconds after which they give up what does not work, wherever they are. */
const STUCK = 150;
/** Where the score of the start-up is taken up again, seconds (play/Journey.ts). */
const SOONER = 2.9;

const { clamp, smoothstep } = THREE.MathUtils;
const any = (a: number, b: number) => a + (b - a) * Math.random();

/** Someone they may fight. */
export interface Quarry {
  id: number;
  /** somebody plays them */
  real: boolean;
  camp: Camp;
  at: Readonly<THREE.Vector3>;
  going: Readonly<THREE.Vector3>;
  /** their craft is in the air; how much of it is broken */
  flies: boolean;
  hurt: number;
  /** it is off the sand, even if it lands or falls */
  aloft: boolean;
}

/** What they know of the desert. */
export interface Around {
  land: Land;
  solids: Solids;
  craft: Craft;
  /** what there is to gather there, 0..1 */
  soil(x: number, z: number): number;
  /** a pocket that burst open and is not empty; one takes from it: as much as there is */
  pocket: { at: Readonly<THREE.Vector3>; left: number; holds(x: number, z: number): boolean } | null;
  /** where the harvester works, and the way it goes */
  field: { at: Readonly<THREE.Vector3>; way: Readonly<THREE.Vector2> } | null;
  /** where each side wants the spice */
  home: Record<Camp, Readonly<THREE.Vector3> | null>;
  /** what lives under the sand is about: there */
  worm: Readonly<THREE.Vector3> | null;
  others: readonly Quarry[];
  hulls(near: Readonly<THREE.Vector3>): Obstacle[];
  /** whom that one may attack now; they do */
  prey(who: Flyer): Quarry | null;
  /** someone brings so much home */
  brings(who: Flyer, grams: number): void;
  /** from where one who died comes back, and which way */
  afar(): { from: THREE.Vector3; heading: number };
  /** someone calls out */
  calls(who: Flyer, call: Call, at: Readonly<THREE.Vector3> | null): void;
}

export type Errand = 'seeks' | 'gathers' | 'returns' | 'brings' | 'gives' | 'fights' | 'breaks' | 'flees' | 'leaves';

/** The craft as its flight needs it, with nothing to see: what everyone sees of it, here too, is in company/Guest.ts. */
const unseen = ({ rig, startup, wings }: Craft) =>
  ({ rig, startup, power: new Power(wings), group: new THREE.Group(), beat: { at: 0, rate: 0, blades: () => [] }, pose() {}, flow() {} }) as unknown as Craft;

/**
 * Somebody the game plays, on the machine that leads them all: what they are after, and how they go about it. They hold the
 * same controls as whoever plays: a wish and a gaze for the same flight, the same steps in the sand, the same harm.
 */
export class Flyer {
  readonly flight: Flight;
  readonly walker: Walker;
  readonly harm = new Harm();
  readonly camp: Camp;
  errand: Errand = 'seeks';
  /** never up on the deck of the sietch */
  readonly raised = 0;
  mode: 'flying' | 'ready' | 'walking' | 'kneeling' = 'flying';
  azimuth = 0;
  pitch = 0;
  /** what they carry, have aboard, and lost the last time they were shot, grams; what they took of the pocket, and which one */
  readonly gather: { grip: 'none' | 'digs'; held: number; stored: number; dropped: number } = { grip: 'none', held: 0, stored: 0, dropped: 0 };
  took = { turn: -1, grams: 0 };
  /** how many shots so far, and the way of the last one; how many of them hit each of the others */
  shots = 0;
  readonly way = new THREE.Vector3(0, 0, -1);
  readonly hits = new Map<number, [craft: number, body: number]>();
  /** seconds for which they have been at it */
  since = 0;
  prey: Quarry | null = null;
  readonly report = { height: 0 };
  readonly hunt = null;
  private readonly wish: Wish = nothing();
  private readonly gaze: Gaze = { azimuth: 0, pitch: 0 };
  /** where they go; a place was chosen */
  private readonly to = new THREE.Vector3();
  private chosen = false;
  private again = 0;
  private clock = 100 * Math.random();
  /** on foot: where to; seconds on their knees, how many times so far */
  private readonly spot = new THREE.Vector3();
  private kneels = 0;
  private times = 0;
  /** the guns: shots left in this burst, seconds until the next one; bolts on their way that will hit */
  private burst = 0;
  private wait = 1;
  private readonly bolts: { id: number; left: number }[] = [];
  private readonly was = new THREE.Vector3();
  private turns = 0;
  private coming = 0;
  private asked = false;
  private peace = any(20, 90);
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();

  private readonly solids: Solids;

  constructor(readonly slot: number, readonly id: number, readonly told: Airman, around: Around) {
    this.solids = around.solids;
    this.camp = told.look.camp;
    this.flight = new Flight(unseen(around.craft), around.land, around.solids);
    this.walker = new Walker(around.land, around.solids);
  }

  /** From far away, in the air. */
  comes(from: Readonly<THREE.Vector3>, heading: number, land: Land) {
    const ground = land.height(from.x, from.z);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI - heading, 0, 'YXZ'));
    const fast = 40;
    this.flight.resume({
      at: [from.x, ground + 80, from.z], ground, turn: [q.x, q.y, q.z, q.w], speed: [fast * Math.sin(heading), 0, -fast * Math.cos(heading)],
      clock: FULL, gait: [1, 0], legs: [1, 1, 1], load: 1, lift: 0, spin: 0, nose: 0, thrust: 0, hold: 0, stands: false, lands: false, locked: false, jets: false, swept: false,
    });
  }

  /** Someone else led them until now: they go on from where those left them. */
  resumes({ craft, foot }: Moment, { held, stored, turn, grams }: { held: number; stored: number; turn: number; grams: number }, hurt: number, falls: number, by: number, shots: number) {
    this.flight.resume(craft as Flown);
    Object.assign(this.gather, { held, stored });
    this.took = { turn, grams };
    Object.assign(this.harm, { hurt, falls, by, down: hurt > 0.999, left: hurt > 0.999 ? 15 : 0 });
    this.shots = shots;
    if (foot) {
      this.walker.place(foot.at[0], foot.at[1]);
      this.azimuth = foot.azimuth;
      this.mode = 'walking';
      this.go('returns');
    } else this.mode = craft.stands ? 'ready' : 'flying';
  }

  get outside() {
    return this.mode === 'walking' || this.mode === 'kneeling';
  }

  /** Where they are. */
  get at(): Readonly<THREE.Vector3> {
    return this.outside ? this.walker.position : this.flight.position;
  }

  private go(errand: Errand) {
    if (this.errand === errand) return;
    this.errand = errand;
    this.since = 0;
    this.chosen = false;
    this.again = 0;
  }

  /** They make room for someone who plays. */
  makeRoom() {
    this.go('leaves');
  }

  /** Bolts hit them. */
  hit(craft: number, body: number, by: number, others: readonly Quarry[]) {
    const { harm } = this;
    const { falls } = harm;
    const out = harm.hit(craft, this.outside ? body : 0, by);
    if (harm.falls > falls) this.gather.dropped = out ? this.gather.held : 0;
    if (out) {
      this.gather.held = 0;
      this.stand();
      harm.fall();
    }
    if (harm.down || out || this.outside || this.errand === 'leaves' || this.errand === 'flees') return;
    // whoever shoots at them has it coming, as long as they can bear it
    const who = others.find((o) => o.id === by && o.camp !== this.camp && o.flies);
    if (harm.hurt > FIGHTS.bears) this.go('breaks');
    else if (who && this.errand !== 'breaks') this.attacks(who, FIGHTS.lasts - AFTER.revenge);
  }

  attacks(who: Quarry, since = 0) {
    if (this.errand !== 'fights') this.go('fights');
    this.prey = who;
    this.peace = any(...AFTER.peace);
    this.since = since;
    this.wait = 1;
    this.coming = FIGHTS.comes;
    this.was.copy(who.going);
    this.turns = 0;
  }

  private stand() {
    this.gather.grip = 'none';
    if (this.mode === 'kneeling') this.mode = 'walking';
  }

  step(dt: number, a: Around) {
    this.clock += dt;
    this.since += dt;
    this.peace -= dt;
    const { flight, harm, wish } = this;
    Object.assign(wish, nothing());
    this.landBolts(dt, a);
    if (harm.step(dt, flight.grounded, !this.outside)) {
      // whoever died comes back from far away, with nothing
      harm.wake();
      Object.assign(this.gather, { grip: 'none', held: 0, stored: 0 });
      this.mode = 'flying';
      this.go('seeks');
      const { from, heading } = a.afar();
      this.comes(from, heading, a.land);
    }
    flight.broken = harm.down;
    flight.bystander = this.outside ? this.walker.position : (a.others.find((o) => o.real && !o.flies)?.at ?? null);

    const scared = a.worm !== null && Math.hypot(a.worm.x - this.at.x, a.worm.z - this.at.z) < WORM.near;
    if (scared && this.errand !== 'flees' && this.errand !== 'leaves') {
      if (this.outside) a.calls(this, 'worm', null);
      this.go('flees');
    }

    if (this.outside) {
      if (harm.out === null) this.walk(dt, a, scared);
      else this.walker.step(dt, nothing(), this.azimuth, true);
      flight.step(dt, null, this.gaze);
      return;
    }
    if (flight.grounded) this.sit(a);
    else {
      this.fly(dt, a, scared);
      this.avoid(a);
    }
    flight.step(dt, harm.down ? null : wish, this.gaze);
    if (this.outside) return; // they have just stepped out
    this.mode = flight.grounded ? 'ready' : 'flying';
    this.azimuth = this.gaze.azimuth;
    this.pitch = 0;
  }

  // ---- on the sand, aboard

  private sit(a: Around) {
    const { flight, wish } = this;
    if (this.harm.down) return;
    const lands = this.chosen && (this.errand === 'seeks' || this.errand === 'brings');
    if (lands && flight.engines === 'running') {
      const near = Math.hypot(this.to.x - flight.position.x, this.to.z - flight.position.z) < 60;
      if (near && (this.errand === 'brings' || this.patch(a))) return this.out(a);
      this.chosen = false;
    }
    if (flight.engines === 'asleep' || flight.engines === 'dozing') flight.wake(SOONER);
    if (flight.engines === 'running' && !this.under(a)) wish.rise = 1;
    this.gaze.azimuth = flight.heading;
  }

  private out(a: Around) {
    const { flight: f, walker } = this;
    f.sleep();
    const goal = this.errand === 'brings' ? a.home[this.camp]! : this.spot;
    const [sin, cos] = [Math.sin(f.heading), Math.cos(f.heading)];
    const side = (goal.x - f.position.x) * cos + (goal.z - f.position.z) * sin > 0 ? 1 : -1;
    walker.place(f.position.x + cos * side * 7.6 - sin * 1.2, f.position.z + sin * side * 7.6 + cos * 1.2);
    this.azimuth = f.heading + (side * Math.PI) / 2;
    this.mode = 'walking';
    this.times = 0;
    if (this.errand === 'brings') {
      // close to home one takes all of it on one's back
      this.gather.held += this.gather.stored;
      this.gather.stored = 0;
      this.go('gives');
    } else this.go('gathers');
  }

  /** The richest sand a few steps from there. */
  private patch(a: Around) {
    const { position: p } = this.flight;
    let best = 0.3;
    for (let i = 0; i < 26; i++) {
      const [r, t] = [any(11, 34), 2 * Math.PI * Math.random()];
      const [x, z] = [p.x + r * Math.cos(t), p.z + r * Math.sin(t)];
      const rich = a.soil(x, z);
      if (rich <= best) continue;
      best = rich;
      this.spot.set(x, 0, z);
    }
    return best > 0.3;
  }

  // ---- on foot

  private walk(dt: number, a: Around, scared: boolean) {
    const { walker, wish, gather, flight } = this;
    const p = walker.position;
    if ((scared || this.errand === 'leaves' || this.since > STUCK) && this.errand !== 'returns') {
      this.stand();
      if (this.errand === 'gathers' || this.errand === 'gives') this.go('returns');
    }
    if (this.mode === 'kneeling') {
      this.kneels += dt;
      const holds = a.pocket?.holds(this.spot.x, this.spot.z) ?? false;
      const grams = holds ? Math.min(TAKES.rate * dt, a.pocket!.left) : TAKES.rate * dt;
      gather.held += grams;
      if (holds) this.took.grams += grams;
      walker.step(dt, nothing(), this.azimuth, true);
      if (this.kneels < TAKES.kneels && grams > 0) return;
      this.stand();
      this.times++;
      if (this.times >= TAKES.times || !this.patch(a)) this.go('returns');
      return;
    }
    const goal = this.errand === 'gathers' ? this.spot : this.errand === 'gives' ? a.home[this.camp] : flight.position;
    if (!goal) return this.go('returns');
    const [dx, dz] = [goal.x - p.x, goal.z - p.z];
    const far = Math.hypot(dx, dz);
    if (this.errand === 'gathers' && far < 0.8) {
      this.mode = 'kneeling';
      gather.grip = 'digs';
      this.kneels = 0;
      return walker.step(dt, nothing(), this.azimuth, true);
    }
    if (this.errand === 'gives' && (far < LANDS.gives || a.solids.iron(this.v.copy(p).setY(p.y + 1.1)) < LANDS.gives)) {
      a.brings(this, gather.held);
      gather.held = 0;
      return this.go('returns');
    }
    if (this.errand !== 'gathers' && this.errand !== 'gives' && far < ABOARD) {
      gather.stored += gather.held;
      gather.held = 0;
      this.mode = 'ready';
      flight.wake(SOONER);
      if (this.errand === 'returns') this.go(gather.stored >= TAKES.home ? 'brings' : 'seeks');
      return;
    }
    const to = Math.atan2(dx, -dz);
    this.azimuth += towards(this.azimuth, to) * (1 - Math.exp(-4 * dt));
    this.pitch = -0.08;
    wish.ahead = Math.max(0, Math.cos(towards(this.azimuth, to)));
    wish.fast = scared || far > 45;
    walker.obstacles = a.hulls(p);
    walker.step(dt, wish, this.azimuth, true);
  }

  // ---- in the air

  private fly(dt: number, a: Around, scared: boolean) {
    const { flight, harm, errand } = this;
    if (harm.down || flight.landing) return void (this.gaze.azimuth = flight.heading);
    if (errand === 'flees') {
      if (!a.worm) return this.go(this.gather.stored >= TAKES.home ? 'brings' : 'seeks');
      const away = Math.atan2(flight.position.x - a.worm.x, a.worm.z - flight.position.z);
      return this.head(away + (scared ? 0 : Math.PI / 2), WORM.far, WORM.high);
    }
    if (errand === 'leaves') return this.head(Math.atan2(flight.position.x, -flight.position.z), 5000, 120);
    if (errand === 'breaks') {
      if (this.since > AFTER.away) return this.go('seeks');
      const from = this.prey?.at ?? this.to;
      const away = Math.atan2(flight.position.x - from.x, from.z - flight.position.z);
      return this.head(away + 0.8 * Math.sin(1.3 * this.clock), 2000, 60);
    }
    if (errand === 'fights') return this.fight(dt, a);

    this.again -= dt;
    if (this.again <= 0) {
      this.again = FIGHTS.seeks;
      const prey = harm.hurt < 0.3 && this.peace < 0 ? a.prey(this) : null;
      if (prey) return this.attacks(prey);
      if (errand === 'seeks' && this.gather.stored >= TAKES.home) return this.go('brings');
      // the harvester goes on, the pocket may be empty
      if (!this.chosen || (errand === 'brings' && this.camp === 'machine' && this.left > 300) || this.since > STUCK) this.choose(a);
    }
    this.travel(a);
  }

  /** Where to land. */
  private choose(a: Around) {
    const { flight, to } = this;
    if (this.since > STUCK) this.since = 0;
    this.asked = false;
    let [near, [from, until]]: [Readonly<THREE.Vector3> | null, readonly [number, number]] = [null, LANDS.pocket];
    if (this.errand === 'brings') {
      near = a.home[this.camp];
      [from, until] = LANDS[this.camp];
      if (!near) return this.go('seeks');
    } else if (a.pocket && a.pocket.left > 60 && Math.hypot(a.pocket.at.x - flight.position.x, a.pocket.at.z - flight.position.z) < 4200) near = a.pocket.at;
    else if (a.field) [near, [from, until]] = [a.field.at, LANDS.field];
    if (!near) return;
    let best = Infinity;
    for (let i = 0; i < 24; i++) {
      const [r, t] = [any(from, until), 2 * Math.PI * Math.random()];
      const [x, z] = [near.x + r * Math.cos(t), near.z + r * Math.sin(t)];
      let cost = 4 * Math.acos(clamp(a.land.normal(x, z, this.v, 5).y, -1, 1));
      if (!this.roomy(a, x, z)) cost += 10;
      if (a.others.some((o) => !o.flies && Math.hypot(o.at.x - x, o.at.z - z) < 40)) cost += 10;
      if (this.errand === 'seeks') cost -= a.soil(x, z);
      if (cost >= best) continue;
      best = cost;
      to.set(x, a.land.height(x, z), z);
    }
    this.chosen = best < 8;
  }

  private roomy({ land, solids }: Around, x: number, z: number) {
    for (const y of [3, 12, 24]) if (solids.distance(this.w.set(x, land.height(x, z) + y, z)) < 9) return false;
    return true;
  }

  /** Somebody stands where they meant to land, or is about to. */
  private taken({ others }: Around) {
    return others.some((o) => o.id !== this.id && !o.flies && Math.hypot(o.at.x - this.to.x, o.at.z - this.to.z) < APART.sand);
  }

  /** Somebody comes down, or goes by, right over them. */
  private under({ others }: Around) {
    const { position: p } = this.flight;
    return others.some((o) => o.id !== this.id && o.aloft && o.at.y - p.y < APART.over && Math.hypot(o.at.x - p.x, o.at.z - p.z) < APART.sand);
  }

  private get left() {
    return Math.hypot(this.to.x - this.flight.position.x, this.to.z - this.flight.position.z);
  }

  /** That way, that high; `far`: how far it is, metres. */
  private head(azimuth: number, far: number, high: number) {
    const { flight, wish, gaze } = this;
    const { style } = this.told;
    const low = flight.height < 12;
    gaze.azimuth = azimuth;
    // whatever stands on the way is flown over; right in front of it one goes up first
    const [sin, cos] = [Math.sin(azimuth), Math.cos(azimuth)];
    const rock = this.over(sin, -cos, Math.min(far, 230));
    const up = Math.max(high - flight.height, rock);
    if (rock > 12) far = Math.min(far, LONG.until);
    if (flight.gliding) {
      gaze.pitch = clamp(0.006 * up, -0.34, 0.4);
      const { power } = flight;
      if (power.settled && !this.asked) {
        if (far < LONG.until) [wish.swap, this.asked] = [true, true];
        else if (!power.jets) [wish.jets, this.asked] = [true, true];
      } else if (!power.settled || power.jets) this.asked = false;
      return;
    }
    gaze.pitch = 0;
    const off = Math.abs(towards(flight.heading, azimuth));
    wish.ahead = low ? smoothstep(flight.height, 3, 12) : clamp(Math.cos(off), 0.25, 1) * (rock > 40 ? 0.15 : 1);
    wish.rise = clamp(up / 14, -0.7, 1);
    if (style.jets && far > LONG.from && !flight.pending && off < 0.5 && flight.height > 22 && flight.ahead > 30) wish.swap = wish.jets = true;
  }

  /** Around another craft, not through it: where will it be, the moment it is closest to us? */
  private avoid(a: Around) {
    const { flight, wish, gaze } = this;
    if (flight.landing || this.harm.down) return;
    for (const o of a.others) {
      if (o.id === this.id || !o.aloft) continue;
      const d = this.v.subVectors(o.at, flight.position);
      const going = this.w.subVectors(o.going, flight.velocity);
      const soon = clamp(-d.dot(going) / Math.max(going.lengthSq(), 1), 0, AHEAD);
      d.addScaledVector(going, soon);
      if (d.length() > ROOM) continue;
      // the higher one goes up, the other one down unless the sand is near; both turn away
      const over = Math.abs(d.y) > 4 ? d.y < 0 : this.id > o.id;
      const up = over || flight.height < 30 ? 1 : -1;
      gaze.azimuth = flight.heading - (Math.sign(towards(flight.heading, Math.atan2(d.x, -d.z))) || 1) * 0.9;
      gaze.pitch = 0.4 * up;
      wish.rise = up;
      wish.land = wish.swap = wish.jets = false;
      return;
    }
  }

  /** How much higher they must be to go that way, metres; 0 when nothing stands there. */
  private over(x: number, z: number, far: number) {
    const { position: p } = this.flight;
    let up = 0;
    for (const d of OVER.looks) {
      if (d > far) break;
      for (let k = Math.round(up / OVER.step); k < OVER.most && this.solids.stone(this.w.set(p.x + d * x, p.y + up, p.z + d * z)) < OVER.room; k++) up = (k + 1) * OVER.step;
    }
    return up;
  }

  private travel(a: Around) {
    const { flight, wish, to } = this;
    const { style } = this.told;
    const p = flight.position;
    if (!this.chosen) return this.head(Math.atan2(-p.x, p.z) + 0.9, 3000, style.high); // nothing yet: around the middle of the desert
    const far = this.left;
    const swings = style.swings * Math.sin((2 * Math.PI * this.clock) / style.each) * smoothstep(far, 260, 700);
    const way = Math.atan2(to.x - p.x, p.z - to.z) + swings;
    this.head(way, far, Math.max(style.high * smoothstep(far, 90, 900), 24));
    if (flight.gliding) return;
    if (far < 260) wish.ahead *= Math.cos(towards(flight.heading, way)) > 0.6 ? 1 : 0.3;
    if (flight.height > 11 && far < flight.halt + 1.5) {
      if (this.roomy(a, to.x, to.z) && !this.taken(a)) wish.land = true;
      else this.chosen = false;
    }
  }

  // ---- the guns

  private fight(dt: number, a: Around) {
    const { flight, wish, harm } = this;
    const prey = (this.prey = a.others.find((o) => o.id === this.prey?.id) ?? null);
    if (!prey || !prey.flies || prey.hurt > FIGHTS.content || harm.hurt > FIGHTS.bears || this.since > FIGHTS.lasts) return this.go('breaks');
    const p = flight.position;
    // how sharply they turn: whoever does is hard to hit
    const pull = this.w.subVectors(prey.going, this.was).length() / Math.max(dt, 1e-3);
    this.was.copy(prey.going);
    this.turns += (Math.min(pull, 60) - this.turns) * (1 - Math.exp(-1.6 * dt));
    const d = this.v.subVectors(prey.at, p);
    const far = d.length();
    if (far > FIGHTS.near && (this.coming -= dt) > 0) this.since -= dt;
    d.addScaledVector(prey.going, far / FAST);
    const to = Math.atan2(d.x, -d.z);
    const high = Math.max(prey.at.y - a.land.height(p.x, p.z), 14) + 5;
    this.head(far < ROOM ? to + 0.9 : to, far < 1500 && prey.going.length() < 60 ? 0 : 2 * far, far < ROOM ? high + 14 : high);
    wish.fire = far < SHOOTS.far;

    this.wait -= dt;
    if (this.wait > 0) return;
    if (this.burst === 0) this.burst = SHOOTS.burst;
    if (far > SHOOTS.far || Math.abs(towards(flight.heading, to)) > SHOOTS.aside || !this.clear(a, d, far)) return void (this.wait = 0.25);
    this.burst--;
    this.wait = this.burst ? SHOOTS.each : any(...SHOOTS.waits);
    this.shots++;
    const hits = Math.random() < (SHOOTS.hits * (1 - (0.6 * far) / SHOOTS.far)) / (1 + this.turns / SHOOTS.turns);
    const stray = hits ? 0.002 : SHOOTS.stray;
    this.way.copy(d).normalize();
    this.way.x += any(-stray, stray);
    this.way.y += any(-stray, stray);
    this.way.z += any(-stray, stray);
    this.way.normalize();
    if (hits) this.bolts.push({ id: prey.id, left: far / FAST });
  }

  /** No dune, no stone in between. */
  private clear({ land, solids }: Around, to: Readonly<THREE.Vector3>, far: number) {
    const p = this.flight.position;
    for (let k = 0.15; k < 0.95; k += 0.1) {
      const [x, y, z] = [p.x + k * to.x, p.y + k * to.y, p.z + k * to.z];
      if (land.height(x, z) > y || solids.stone(this.w.set(x, y, z)) < 0.5) return false;
    }
    return far > 0;
  }

  /** Those that are to hit get there. */
  private landBolts(dt: number, a: Around) {
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const bolt = this.bolts[i];
      if ((bolt.left -= dt) > 0) continue;
      this.bolts.splice(i, 1);
      if (!a.others.some((o) => o.id === bolt.id && o.flies)) continue;
      const hits = this.hits.get(bolt.id) ?? [0, 0];
      hits[0]++;
      this.hits.set(bolt.id, hits);
    }
  }
}
