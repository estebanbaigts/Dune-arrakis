import * as THREE from 'three';
import { Arm, UNSEEN, type Armoury } from '../arms/Arm';
import { Bearing, type Carried } from '../arms/Bearing';
import { EYES } from '../play/Walker';
import type { Camp } from '../../content/camps';
import type { Look } from '../../content/looks';
import type { Craft } from '../craft/Craft';
import { Moves } from '../craft/Moves';
import type { Body } from '../core/Temporal';
import { STANDING, type Flown } from '../play/Flight';
import { Legs } from '../play/Legs';
import type { Land } from '../world/Land';
import { DIES, Figure, STILL } from './Figure';
import { Memory } from './Memory';
import type { Kind } from '../rides/Drive';
import type { Garage, Machine } from '../rides/Garage';
import type { Fleet } from '../ships/Fleet';
import type { Haul } from '../ships/Haul';
import type { Skimmer } from '../ships/Skimmer';
import type { Armed, Left, Moment, Ridden, Walked } from './said';
import { Shade } from './Shade';
import { RULES } from '../arms/kinds';

const NONE: Readonly<THREE.Vector3> = new THREE.Vector3();

/** Seconds without a word after which someone is no longer there. */
const LOST = 9;
/** Their sand and ours are not quite the same, a phone knows less of it: below the first height, metres, theirs counts for nothing. */
const SAME = [5, 28] as const;
/** What someone is up to: not seen yet, on foot, on a machine of the sand, at the helm of a ship, in a craft that stands, in one that flies. */
export type Doing = 'comes' | 'walks' | 'gathers' | 'rides' | 'sails' | 'sits' | 'flies';
/** Their machines are only built once one could see them there, metres: one that somebody rides, one that waits. */
const BUILT = { rides: 1100, waits: 240 } as const;
/** They hold their arm ready for so many seconds after a shot. */
const READY = 3;
/** How soon they take it, aim, lower it, per second. */
const SOON = 6;
/** Farther than that, metres, the wings and the legs of a craft only move every so many pictures. */
const AFAR = [[1100, 6], [420, 3]] as const;
/** What one sees of a craft is no farther than this from its heart, metres. */
const REACH = 18;

/** Someone else in the same desert: their craft, and themselves. */
export class Guest {
  /** 0 to 7; the name they gave */
  place = 0;
  name = '';
  /** what they look like, once they have said it */
  look: Look | null = null;
  /** the side they were last known to be on */
  camp: Camp | null = null;
  /** nobody plays them but the game */
  bot = false;
  /** their name is written */
  named = false;
  /** shot on foot: seconds since they fall; and somebody must see the sand they fall on */
  dying: number | null = null;
  dropped = false;
  /** and their body was asked for */
  asked = false;
  /** their microphone is open */
  open = false;
  /** they have opened it once, in this desert */
  joined = false;
  /** they are here, and heard of */
  here = false;
  /** the others were told that they came */
  greeted = false;
  readonly memory = new Memory();
  readonly figure: Figure;
  readonly shades: { craft: Shade; figure: Shade };
  readonly body: Body & { matrix: THREE.Matrix4 };
  /** what they said of their guns, and of what was done to them: how many shots so far, what of it hit us, how many times they fell; null: nothing yet */
  readonly fought: { shots: number; craft: number; body: number; falls: number; arms?: number } = { shots: NaN, craft: NaN, body: NaN, falls: NaN };
  /** 0..1: how much of their craft is broken; they shot their own */
  hurt = 0;
  shame = false;
  /** grams of spice they carry; those they have aboard */
  readonly riches = { held: 0, stored: 0 };
  /** they hit one: shown until then, our clock, seconds */
  hostile = 0;
  /** the arm they carry: what they say of it, and how far they are with it */
  armed: Armed | null = null;
  private readonly bearing = new Bearing();
  private readonly carried: Carried = { kind: 'breaker', out: 0, aim: 0, low: 1, loading: null, since: Infinity, shots: 0, charge: 1 };
  private heat = 0;
  private strides = 0;
  private readonly eye = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  /** which way their craft goes, and they, metres per second */
  readonly going = new THREE.Vector3();
  readonly walks = new THREE.Vector3();
  /** they walk */
  onFoot = false;
  /** changes whenever something of theirs does */
  moved = false;
  private readonly legs: Legs;
  private known = false;
  private readonly moves = new Moves();
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private last = '';
  /** their craft is on the sand */
  private stands = true;

  /** they are on their knees */
  private kneels = false;
  /** their machines of the sand, those one has seen; the one that carries them */
  readonly machines: (Machine & { shown: boolean })[] = [];
  on: Machine | null = null;
  /** the ship whose helm they hold */
  sails: Haul | Skimmer | null = null;

  constructor(readonly craft: Craft, private readonly land: Land, private readonly uniforms: Record<string, THREE.IUniform>, box: THREE.BoxGeometry, phone: boolean) {
    this.legs = new Legs(craft.make.info, land);
    this.figure = new Figure(uniforms, phone);
    this.shades = {
      craft: new Shade({ ...uniforms, ...craft.shadow }, 'craft', box),
      figure: new Shade({ ...uniforms, ...this.figure.shadow, ...this.figure.glow }, 'figure', box),
    };
    this.body = { matrix: craft.group.matrixWorld, before: new THREE.Matrix4(), reach: REACH };
    this.hide();
  }

  come(place: number, name: string) {
    this.place = place;
    this.name = name;
    this.here = true;
  }

  leave() {
    this.here = this.known = this.greeted = this.open = this.joined = false;
    this.name = '';
    this.look = this.camp = null;
    this.armed = null;
    this.hurt = this.hostile = this.riches.held = this.riches.stored = 0;
    this.shame = this.bot = this.asked = false;
    this.fought.shots = this.fought.craft = this.fought.body = this.fought.falls = this.fought.arms = NaN;
    this.figure.dress(null);
    this.memory.forget();
    this.hide();
  }

  private hide() {
    this.known = this.onFoot = false;
    this.figure.arm?.hide();
    this.craft.group.visible = this.figure.group.visible = false;
    this.shades.craft.mesh.visible = this.shades.figure.mesh.visible = false;
    this.on = this.sails = null;
    for (const m of this.machines) this.away(m);
  }

  /** One may see them. */
  get shown() {
    return this.known;
  }

  get doing(): Doing {
    if (!this.known) return 'comes';
    if (this.on) return 'rides';
    if (this.sails) return 'sails';
    if (this.onFoot) return this.kneels ? 'gathers' : 'walks';
    return this.stands ? 'sits' : 'flies';
  }

  /** Where they stand, on foot. */
  get feet(): Readonly<THREE.Vector3> {
    const { x, z } = this.figure.waist;
    return this.under.set(x, this.figure.waist.y - 0.9, z);
  }
  private readonly under = new THREE.Vector3();

  /** Their craft is on the sand. */
  get stood() {
    return this.stands;
  }

  /** Where their name is written: over their head, or over their craft. */
  get above() {
    if (this.sails?.kind === 'ray') return this.p.copy(this.sails.at).setY(this.sails.at.y + 3);
    return this.onFoot ? this.figure.top : this.p.setFromMatrixPosition(this.craft.group.matrixWorld).setY(this.craft.group.position.y + 4.2);
  }

  /** `now`: our clock, seconds. */
  step(dt: number, now: number, garage: Garage | null, fleet: Fleet | null) {
    this.moved = false;
    const said = this.here && this.memory.silent(now) < LOST ? this.memory.at(now) : null;
    if (!said) {
      if (this.known) this.hide();
      return;
    }
    const word = fleet && said.foot?.on ? { ...said, foot: this.aboard(said.foot, said.foot.on, fleet.haul) } : said;
    const fresh = !this.known;
    this.known = true;
    this.fly(fresh ? 0 : dt, word.craft, fresh);
    const rode = this.on;
    this.park(dt, word, garage);
    const helm = word.ships.find((s) => s.held);
    this.sails = (helm && fleet && (helm.which ? fleet.skimmers[helm.which - 1] : fleet.haul)) ?? null;
    if (word.foot) {
      if (!this.onFoot || rode !== this.on) this.figure.appear();
      const was = this.dying;
      this.dying = word.foot.dies ? (was ?? 0) + dt : null;
      if (this.dying !== null) {
        this.dropped ||= was !== null && was < DIES.lies && this.dying >= DIES.lies;
        this.carried.out = 0;
        this.figure.die(dt, word.foot, this.land, this.dying);
      } else if (this.on) {
        this.carried.out = 0;
        this.figure.sit(dt, this.on.ride, this.on.drive, word.foot.azimuth, word.foot.pitch);
      } else this.figure.step(dt, word.foot, this.land, word.foot.azimuth, null, STILL, this.bear(dt, word.foot));
      this.shoulder(dt);
    } else {
      this.dying = null;
      this.figure.arm?.hide();
    }
    this.onFoot = word.foot !== null;
    this.kneels = word.foot?.kneels ?? false;
    this.going.set(...word.craft.speed);
    if (word.craft.stands) this.going.set(0, 0, 0);
    // what flies is what they sit in
    if (this.sails?.kind === 'ray') this.going.set(Math.sin(this.sails.turn) * this.sails.v, this.sails.vy, Math.cos(this.sails.turn) * this.sails.v);
    if (word.foot) this.walks.set(word.foot.speed[0], 0, word.foot.speed[1]);
    this.stands = word.craft.stands;
    const now_ = `${word.foot?.at}|${word.foot?.azimuth}`;
    this.moved ||= this.dying !== null || (this.armed?.drawn ?? false) || this.kneels || now_ !== this.last;
    this.last = now_;
  }

  /** They stand on the Enclume: where that is now, for who sees it here. */
  private aboard(foot: Walked, [x, y, z, looks]: NonNullable<Walked['on']>, haul: Haul): Walked {
    const p = haul.anvil.out(this.p.set(x, y, z));
    const { heading } = haul;
    return { ...foot, at: [p.x, p.z], high: p.y - this.land.height(p.x, p.z), azimuth: heading + looks };
  }

  /** Their machines, where they say they are. */
  private park(dt: number, { rides, left, foot }: Moment, garage: Garage | null) {
    const near = ({ at: [x, z] }: Left | Ridden, most: number) => Math.hypot(x - this.from.x, z - this.from.z) < most;
    const find = (kind: Kind) => {
      const known = this.machines.find((m) => m.kind === kind);
      if (known || !garage) return known;
      const m = { ...garage.build(kind), shown: false };
      this.machines.push(m);
      return m;
    };
    const mine = rides && foot && !foot.dies && near(rides, BUILT.rides) ? find(rides.kind) : undefined;
    this.on = mine ?? null;
    for (const m of this.machines) if (m !== mine && !left.some((l) => l.kind === m.kind && near(l, BUILT.waits))) this.away(m);
    if (mine) {
      if (!mine.shown) mine.ride.appear();
      mine.shown = true;
      mine.drive.follow(dt, rides!);
      mine.cannon.settle(dt);
      mine.ride.pose(mine.drive);
      this.moved = true;
    }
    for (const l of left) {
      const m = l.kind === mine?.kind || !near(l, BUILT.waits) ? undefined : find(l.kind);
      if (!m) continue;
      const { drive, ride, cannon } = m;
      const [x, z] = l.at;
      cannon.settle(dt);
      if (!m.shown || Math.hypot(drive.x - x, drive.z - z) > 0.4) {
        drive.put(x, z, Math.PI - l.turn);
        ride.appear();
      }
      m.shown = true;
      drive.runs = false;
      drive.update(dt);
      ride.pose(drive);
    }
  }

  /** Nobody sees that one. */
  private away(m: Machine & { shown: boolean }) {
    if (!m.shown) return;
    m.shown = false;
    m.drive.runs = false;
    m.cannon.rest();
    m.ride.hide();
  }

  /** One may see one of those in their hands from now on. */
  equip(armoury: Armoury) {
    const { figure, uniforms } = this;
    figure.arm = new Arm(armoury, { ...uniforms, ...figure.shadow, ...figure.glow });
    return figure.arm;
  }

  /** How they hold it, before their body is put behind it; null: they do not. */
  private bear(dt: number, { at: [x, z], azimuth, pitch, speed, kneels }: Walked) {
    const { armed, carried: c, bearing, eye, turn } = this;
    if (!armed || !this.figure.arm) return null;
    const near = (from: number, to: number) => from + (to - from) * (1 - Math.exp(-SOON * dt));
    if (c.out === 0) c.kind = armed.kind;
    const out = armed.drawn && !kneels && c.kind === armed.kind;
    c.out = out ? Math.min(1, near(c.out, 1.05)) : Math.max(0, near(c.out, -0.05));
    c.since += dt;
    if (armed.shots !== c.shots) {
      c.charge = Math.max(0, c.charge - 1 / RULES[c.kind].holds);
      [c.shots, c.since] = [armed.shots, 0];
    }
    if (c.out === 0 || (c.loading !== null && !armed.loads)) c.charge = 1;
    this.heat = Math.min(1, this.heat * Math.exp(-0.45 * dt) + (c.since === 0 ? 0.1 : 0));
    c.aim = near(c.aim, armed.aims ? 1 : 0);
    c.low = near(c.low, armed.aims || c.since < READY ? 0 : 1);
    c.loading = armed.loads ? Math.min((c.loading ?? 0) + dt / RULES[c.kind].loads, 0.99) : null;
    if (c.out === 0) return null;
    const pace = Math.hypot(...speed);
    this.strides += pace * dt;
    // their eyes are a little ahead of their heart
    eye.set(x + 0.1 * Math.sin(azimuth), this.land.height(x, z) + EYES, z - 0.1 * Math.cos(azimuth));
    turn.setFromEuler(this.e.set(pitch, -azimuth, 0, 'YXZ'));
    bearing.step(dt, c, eye, turn, this.strides, Math.min(pace / 3, 1), false, false);
    return bearing;
  }
  private readonly e = new THREE.Euler();

  /** It is where their hands are, or on their back. */
  private shoulder(dt: number) {
    const { armed, figure, carried, bearing } = this;
    const { arm } = figure;
    if (!arm) return;
    if (!armed) return arm.hide();
    const away = figure.waist.distanceTo(this.from);
    if (away > UNSEEN) return arm.hide();
    const held = carried.out > 0;
    arm.show(held ? carried.kind : armed.kind, away);
    arm.put(held ? bearing.matrix : figure.back());
    arm.move(dt, carried, held ? bearing.store : NONE, held && bearing.gone, this.heat, carried.since < 0.1);
  }
  /** from where one looks */
  readonly from = new THREE.Vector3();

  /** Where the shots of theirs leave; false: nobody sees it. */
  muzzle(target: THREE.Vector3) {
    const { arm } = this.figure;
    if (!this.known || !this.onFoot) return false;
    if (arm?.group.visible && this.carried.out > 0) arm.muzzle(target);
    else target.copy(this.figure.waist).setY(this.figure.waist.y + 0.6);
    return true;
  }

  /** pictures so far, and seconds their wings have not moved for */
  private pictures = Math.floor(6 * Math.random());
  private owed = 0;

  /** What Flight.apply does, from what they say of it. */
  private fly(dt: number, c: Flown, fresh: boolean) {
    const { craft, legs, p, q } = this;
    const { power, group } = craft;
    const { smoothstep } = THREE.MathUtils;
    const [x, , z] = c.at;
    const high = c.at[1] - c.ground;
    const sand = this.land.height(x, z, c.at[1]);
    p.set(x, c.at[1] + (sand - c.ground) * (1 - smoothstep(high, ...SAME)), z);
    q.set(...c.turn);
    this.body.before.copy(group.matrixWorld);
    const asleep = c.clock === 0 && c.stands && craft.beat.rate === 0;
    const same = !fresh && asleep && group.position.distanceTo(p) < 1e-3 && group.quaternion.angleTo(q) < 1e-3;
    if (same) return; // it stands there, and nobody is in it
    this.moved = true;

    if (power.locked !== c.locked) power.lock(c.locked);
    if (power.jets !== c.jets) power.fire(c.jets);
    if (power.swept !== c.swept) power.sweep(c.swept);
    power.step(dt, c.thrust);

    // from afar nobody sees each beat: the wings and the legs move every few pictures, the craft goes on
    const away = p.distanceTo(this.from);
    const every = AFAR.find(([far]) => away > far)?.[1] ?? 1;
    this.owed += dt;
    if (!fresh && ++this.pictures % every) {
      group.position.copy(p);
      group.quaternion.copy(q);
      group.updateMatrixWorld(true);
      return;
    }
    dt = this.owed;
    this.owed = 0;

    if (fresh) legs.plant(p, q);
    legs.move(fresh ? 0 : dt, p, q, c.legs, c.stands ? 'stand' : c.lands ? 'land' : 'fly');
    group.position.copy(p);
    group.quaternion.copy(q);
    group.updateMatrixWorld(true);
    if (fresh) this.body.before.copy(group.matrixWorld);

    this.moves.step(dt, craft, { ...c, over: p.y - sand - STANDING }, legs.steps);
  }

  dispose() {
    for (const { ride } of this.machines) ride.dispose();
    this.craft.dispose();
    this.figure.dispose();
    this.shades.craft.dispose();
    this.shades.figure.dispose();
  }
}
