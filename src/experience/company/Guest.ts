import * as THREE from 'three';
import { Arm, UNSEEN, type Armoury } from '../arms/Arm';
import { Bearing, type Carried } from '../arms/Bearing';
import { EYES } from '../play/Walker';
import type { Camp } from '../../content/camps';
import type { Look } from '../../content/looks';
import type { Craft } from '../craft/Craft';
import { mixGait, rate } from '../craft/Gait';
import type { Pose } from '../craft/Rig';
import { CRANK, FULL } from '../craft/Startup';
import type { Body } from '../core/Temporal';
import type { Flown } from '../play/Flight';
import { Legs } from '../play/Legs';
import type { Land } from '../world/Land';
import type { Hooks, Planted } from '../worm/Hooks';
import type { Worm } from '../worm/Worm';
import { DIES, Figure, STILL } from './Figure';
import { Memory } from './Memory';
import type { Armed, Walked } from './said';
import { Shade } from './Shade';
import { RULES } from '../arms/kinds';

const NONE: Readonly<THREE.Vector3> = new THREE.Vector3();

/** Seconds without a word after which someone is no longer there. */
const LOST = 9;
/** Their sand and ours are not quite the same, a phone knows less of it: below the first height, metres, theirs counts for nothing. */
const SAME = [5, 28] as const;
/**
 * On the worm, metres: from its axis to its hide. Their hooks: how far ahead of them, how far apart, how much higher, as they
 * hang and as they stand; how much the ropes hang then, share of their length. As they hang their feet are that far behind
 * the edge, that far under their hooks, that far off the hide.
 */
const SKIN = 215;
const HOOKS = { ahead: [0, 9.5], apart: [0.8, 4.4], over: [0.8, 0], hangs: [0.01, 0.03] } as const;
const HANGS = { behind: 2.1, under: 1.35, off: 0.42 };
/** What someone is up to: not seen yet, on foot, in a craft that stands, in one that flies, on the worm. */
export type Doing = 'comes' | 'walks' | 'gathers' | 'sits' | 'flies' | 'rides';
/** They hold their arm ready for so many seconds after a shot. */
const READY = 3;
/** How soon they take it, aim, lower it, per second. */
const SOON = 6;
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
  private beats = 0;
  private readonly tail = { pitch: 0, yaw: 0 };
  private readonly p = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private last = '';
  /** their craft is on the sand */
  private stands = true;

  /** what they hold the worm by, once they do */
  readonly hooks = new THREE.Group();
  private irons: Hooks | null = null;
  /** they are on the worm; on their knees */
  private perched = false;
  private kneels = false;
  private readonly planted: Planted[] = [0, 1].map(() => ({ at: new THREE.Vector3(), up: new THREE.Vector3(), hand: new THREE.Vector3(), hangs: 0 }));
  private readonly f = new THREE.Vector3();
  private readonly n = new THREE.Vector3();
  private readonly u = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(private readonly world: { worm: Worm | null }, readonly craft: Craft, private readonly land: Land, private readonly uniforms: Record<string, THREE.IUniform>, box: THREE.BoxGeometry, phone: boolean) {
    this.legs = new Legs(craft.rig, land);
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
    this.here = this.known = this.greeted = this.open = false;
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
    this.known = this.onFoot = this.perched = false;
    this.irons?.rest();
    this.figure.arm?.hide();
    this.craft.group.visible = this.craft.blur.group.visible = this.figure.group.visible = false;
    this.shades.craft.mesh.visible = this.shades.figure.mesh.visible = false;
  }

  /** One may see them. */
  get shown() {
    return this.known;
  }

  get doing(): Doing {
    if (!this.known) return 'comes';
    if (this.onFoot) return this.perched ? 'rides' : this.kneels ? 'gathers' : 'walks';
    return this.stands ? 'sits' : 'flies';
  }

  /** Their craft is on the sand. */
  get stood() {
    return this.stands;
  }

  /** Where their name is written: over their head, or over their craft. */
  get above() {
    return this.onFoot ? this.figure.top : this.p.setFromMatrixPosition(this.craft.group.matrixWorld).setY(this.craft.group.position.y + 4.2);
  }

  /** `now`: our clock, seconds. */
  step(dt: number, now: number) {
    this.moved = false;
    const word = this.here && this.memory.silent(now) < LOST ? this.memory.at(now) : null;
    if (!word) {
      if (this.known) this.hide();
      return;
    }
    const fresh = !this.known;
    this.known = true;
    this.fly(fresh ? 0 : dt, word.craft, fresh);
    if (word.foot) {
      if (!this.onFoot) this.figure.appear();
      this.perched = this.cling(dt, word.foot);
      const was = this.dying;
      this.dying = word.foot.dies && !this.perched ? (was ?? 0) + dt : null;
      if (this.dying !== null) {
        this.dropped ||= was !== null && was < DIES.lies && this.dying >= DIES.lies;
        this.carried.out = 0;
        this.figure.die(dt, word.foot, this.land, this.dying);
      } else if (!this.perched) this.figure.step(dt, word.foot, this.land, word.foot.azimuth, null, STILL, this.bear(dt, word.foot));
      this.shoulder(dt);
    } else {
      this.perched = false;
      this.dying = null;
      this.figure.arm?.hide();
    }
    if (!this.perched) this.irons?.rest();
    this.onFoot = word.foot !== null;
    this.kneels = word.foot?.kneels ?? false;
    this.going.set(...word.craft.speed);
    if (word.craft.stands) this.going.set(0, 0, 0);
    if (word.foot) this.walks.set(word.foot.speed[0], 0, word.foot.speed[1]);
    this.stands = word.craft.stands;
    const now_ = `${word.foot?.at}|${word.foot?.azimuth}`;
    this.moved ||= this.dying !== null || (this.armed?.drawn ?? false) || this.perched || this.kneels || now_ !== this.last;
    this.last = now_;
  }

  /** On the worm, wherever it is for us: hanging behind the edge of a ring, or on their feet on its back. False: they are not. */
  private cling(dt: number, foot: Walked) {
    const { perch } = foot;
    const { worm } = this.world;
    if (!perch || !worm?.skin || !worm.group.visible) return false;
    const { p, q, f, n, u, s, planted, figure } = this;
    const [behind, angle, k] = perch;
    const { skin } = worm;
    const { lerp } = THREE.MathUtils;
    if (!skin.place(behind, angle, p, n)) return false;
    // towards its head; off its hide; to the right
    if (!skin.place(behind - 3, angle, f)) return false;
    f.sub(p).normalize();
    n.addScaledVector(f, -n.dot(f)).normalize();
    // up along its flank, as one hangs; straight up, on one's feet
    u.set(0, 1, 0).addScaledVector(n, -n.y);
    if (u.lengthSq() < 0.05) u.set(0, 1, 0);
    u.normalize();
    p.addScaledVector(f, -HANGS.behind * (1 - k)).addScaledVector(u, -HANGS.under * (1 - k)).addScaledVector(n, HANGS.off * (1 - k));
    u.lerp(s.set(0, 1, 0), k).normalize();
    f.addScaledVector(n, -0.55 * (1 - k));
    s.crossVectors(u, f).normalize();
    f.crossVectors(s, u);
    figure.hang(dt, p, q.setFromRotationMatrix(this.m.makeBasis(s, u, f)), k, foot);
    const irons = (this.irons ??= this.take(worm));
    planted.forEach((hook, i) => {
      const side = i ? 1 : -1;
      const over = lerp(HOOKS.over[0], HOOKS.over[1], k) * Math.sign(angle);
      const a = angle + (0.5 * side * lerp(HOOKS.apart[0], HOOKS.apart[1], k) - over) / SKIN;
      skin.place(behind - lerp(HOOKS.ahead[0], HOOKS.ahead[1], k), a, hook.at, hook.up);
      figure.hand(i ? 1 : 0, hook.hand);
      hook.hangs = lerp(HOOKS.hangs[0], HOOKS.hangs[1], k);
    });
    irons.hold(dt, planted, 0, p, 0);
    return true;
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
    if (!armed || (this.perched && armed.drawn)) return arm.hide();
    const away = figure.waist.distanceTo(this.from);
    if (away > UNSEEN) return arm.hide();
    const held = carried.out > 0 && !this.perched;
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

  private readonly m = new THREE.Matrix4();

  private take(worm: Worm) {
    const irons = worm.hooks.twin();
    irons.someone.visible = false;
    this.hooks.add(irons.group);
    return irons;
  }

  /** What Flight.apply does, from what they say of it. */
  private fly(dt: number, c: Flown, fresh: boolean) {
    const { craft, legs, p, q } = this;
    const { startup, power, group } = craft;
    const { smoothstep, radToDeg } = THREE.MathUtils;
    const [x, , z] = c.at;
    const high = c.at[1] - c.ground;
    const sand = this.land.height(x, z, c.at[1]);
    p.set(x, c.at[1] + (sand - c.ground) * (1 - smoothstep(high, ...SAME)), z);
    q.set(...c.turn);
    this.body.before.copy(group.matrixWorld);
    const asleep = c.clock === 0 && c.stands && craft.blur.on === false;
    const same = !fresh && asleep && group.position.distanceTo(p) < 1e-3 && group.quaternion.angleTo(q) < 1e-3;
    if (same) return; // it stands there, and nobody is in it
    this.moved = true;

    if (power.locked !== c.locked) power.lock(c.locked);
    if (power.jets !== c.jets) power.fire(c.jets);
    if (power.swept !== c.swept) power.sweep(c.swept);
    power.step(dt, c.thrust);

    if (fresh) legs.plant(p, q);
    legs.move(fresh ? 0 : dt, p, q, c.legs, c.stands ? 'stand' : c.lands ? 'land' : 'fly');
    group.position.copy(p);
    group.quaternion.copy(q);
    group.updateMatrixWorld(true);
    if (fresh) this.body.before.copy(group.matrixWorld);

    const { Hover, Cruise, Climb } = craft.rig.file.modes;
    const g = mixGait(mixGait(Hover, Cruise, c.gait[0]), Climb, c.gait[1]);
    const t = c.clock;
    const beating = t < CRANK ? 0 : t < FULL ? startup.rate(t) : power.rate(rate(g));
    this.beats += beating * dt;
    const wings = (at: number, side: 1 | -1) => (t < FULL ? startup.blades(t, at) : power.blades(g, at, c.load, side * c.lift));
    const flown = power.beaten;
    const k = 1 - Math.exp(-dt * 1.8);
    this.tail.pitch += (flown * (g.tail - Hover.tail + radToDeg(c.nose) * 0.35) - (1 - flown) * 1.6 * (c.load - 1) - this.tail.pitch) * k;
    this.tail.yaw += (radToDeg(c.spin) * 0.42 - this.tail.yaw) * k;
    const pose: Pose = {
      blades: wings(this.beats, 1),
      right: flown < 1 ? wings(this.beats, -1) : undefined,
      legs: c.legs,
      steps: legs.steps,
      tailPitch: this.tail.pitch * (1 - c.hold),
      tailYaw: this.tail.yaw * (1 - c.hold),
    };
    craft.pose(pose, startup.lamps(t, power.flame));
    craft.beat = { at: this.beats, rate: beating, blades: (at) => wings(at, 1) };
    craft.flow(dt * (6 + 16 * c.thrust));
  }

  dispose() {
    this.craft.dispose();
    this.figure.dispose();
    this.irons?.dispose();
    this.shades.craft.dispose();
    this.shades.figure.dispose();
  }
}
