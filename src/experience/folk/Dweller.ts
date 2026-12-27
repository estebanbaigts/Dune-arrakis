import * as THREE from 'three';
import type { Dweller as Told } from '../../content/folk';
import { Figure, STILL, type Manner } from '../company/Figure';
import type { Held } from '../company/Fremen';
import { Shade } from '../company/Shade';
import type { Obstacle } from '../play/Walker';
import type { Site } from '../sietch/Site';
import type { Land } from '../world/Land';
import { chance, nowhere, Round, turn } from './Round';

/** Whoever is that near on their way, metres, is walked around: how far beside them, how soon one steps aside, metres per second, and no farther than that. */
const YIELDS = { sees: 2.4, beside: 0.95, soon: 1.1, most: 1.5 } as const;
/** Nearer than that ahead, metres, one stops instead of walking into them; not for ever: after so many seconds one squeezes by, for so many. */
const STOPS = { ahead: 1.05, beside: 0.62, waits: 5, goes: 4 } as const;
/** Someone who stands makes room for whoever comes that near, metres, that much, and comes back once they are that far. */
const ROOM = { near: 0.85, step: 0.7, back: 2.2 } as const;
/** Whoever waited walks that much faster until they are where the hour wants them. */
const HURRIES = 1.3;
/** No wall nearer than this, metres. */
const CLEAR = 0.55;
/** A craft that comes down among them: they keep that far from it, metres, and get out of its way that fast, metres per second. */
const CRAFT = { away: 1.6, runs: 4.5 } as const;
/** The great door: how deep it is; they wait so far from it, outside and behind its leaves, metres, until it is open that much. */
const DOOR = { deep: 58, out: 4, in: 8.5, open: 0.72 } as const;
/** They look at whoever comes that near, metres, those who guard from farther; for so long at first, seconds; how quickly a head turns, per second. */
const LOOKS = { near: 6.5, guards: 15, first: 4.5, soon: 4 } as const;
/** They greet from that near, metres; the same one not again for so long; how long a hand stays up: seconds. */
const GREETS = { near: 4.6, again: 100, long: 1.7 } as const;
/** On their heels for a while, they do not bend over the sand as whoever digs in it does: radians. */
const UPRIGHT = 0.62;

export interface Someone {
  x: number;
  z: number;
  /** someone who plays: they are greeted, and looked at */
  plays: boolean;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const { clamp, smoothstep } = THREE.MathUtils;

/** Somebody who lives in the rock: where the hour wants them, and what each screen adds to it, so that nobody walks into anybody. */
export class Dweller {
  readonly figure: Figure;
  readonly shade: Shade;
  /** where they are, and how they go, metres per second, on the map */
  readonly at = new THREE.Vector2();
  readonly going = new THREE.Vector2();
  /** in the picture; how far from the eye, metres */
  seen = false;
  away = Infinity;
  /** pictures since the sun last looked at them; it never did: endless */
  stale = Infinity;
  /** 0..1: how much they speak */
  speaks = 0;
  /** they wait before the great door */
  knocks = false;
  /** what is between the eye and them was looked at last: seconds ago; it hides them */
  looked = Infinity;
  hidden = false;
  private readonly round: Round;
  private readonly post = nowhere();
  /** seconds they are behind the hour */
  private late = 0;
  /** seconds they have waited for somebody; for which they wait for nobody */
  private waits = 0;
  private squeezes = 0;
  private readonly aside = new THREE.Vector2();
  private azimuth = NaN;
  private gaze = NaN;
  private pitch = 0;
  private heeds = 0;
  private greets = -Infinity;
  private waved = Infinity;
  private readonly v = new THREE.Vector2();
  private readonly way = new THREE.Vector2();
  private readonly want = new THREE.Vector2();
  private readonly held: Held = { at: new THREE.Vector3(), roll: 0, curl: 0, tip: 0, upright: true };
  private readonly manner: Manner & { raise: NonNullable<Manner['raise']> } = { bow: 0, raise: { at: new THREE.Vector3(), much: 0 } };

  /** `seat`: their place among those they talk to. */
  constructor(readonly told: Told, readonly index: number, private readonly seat: number, private readonly many: number, private readonly site: Site, private readonly land: Land, uniforms: Record<string, THREE.IUniform>, box: THREE.BoxGeometry, private readonly calm: boolean) {
    this.round = new Round(told.round, told.pace, told.since);
    this.figure = new Figure(uniforms, true);
    this.shade = new Shade({ ...uniforms, ...this.figure.shadow, ...this.figure.glow }, 'figure', box);
    this.figure.wear(told.look.cloak);
  }

  /** They were not looked after for a while: they are where the hour wants them. */
  appear() {
    this.late = 0;
    this.aside.set(0, 0);
    this.azimuth = this.gaze = NaN;
    this.figure.appear();
  }

  private world(a: number, b: number, to: THREE.Vector2) {
    return to.set(...this.site.walk.world(a, b));
  }

  /** Between the walls, and out of the water. */
  private free(x: number, z: number) {
    const { walk } = this.site;
    const [, deep] = walk.own(x, z);
    // the door is a wall when it is shut: they know better
    return Math.abs(deep - DOOR.deep) < 2 || (walk.wall(x, z) ?? 0) > CLEAR;
  }

  /** A moment further. `others`: who is around, `folk`: those who go before them; `greet`: they may say something. */
  step(dt: number, hour: number, others: readonly Someone[], folk: readonly Dweller[], hulls: readonly Obstacle[], greet: () => boolean) {
    const { told, post, at, aside, v, way, want, calm } = this;
    const fresh = Number.isNaN(this.azimuth);
    if (calm) this.round.stay(post);
    else this.round.at(hour - this.late, post);
    const walks = post.does === null;
    this.world(...post.at, v);
    if (walks) this.world(post.at[0] + post.goes[0], post.at[1] + post.goes[1], way).sub(v);
    const [bx, bz] = [v.x, v.y];

    // ---- who is in the way
    want.set(0, 0);
    let stops = false;
    const pace = way.length();
    const px = fresh ? bx : at.x;
    const pz = fresh ? bz : at.y;
    const meet = (x: number, z: number, first: boolean) => {
      const [dx, dz] = [x - px, z - pz];
      const far = Math.hypot(dx, dz);
      if (far > YIELDS.sees) return;
      if (!walks || pace < 0.05) {
        // whoever guards stays where they are
        if (!told.guards && first && far < (aside.lengthSq() > 0.01 ? ROOM.back : ROOM.near) && far > 1e-3) want.set((-dx / far) * ROOM.step, (-dz / far) * ROOM.step);
        return;
      }
      const [ux, uz] = [way.x / pace, way.y / pace];
      const ahead = dx * ux + dz * uz;
      const right = dz * ux - dx * uz;
      if (ahead < -0.2 || Math.abs(right) > YIELDS.beside) return;
      // on the side where there is more room; face to face, everyone to their right
      const side = right > 0.12 ? -1 : 1;
      const much = YIELDS.beside - Math.abs(right) + 0.1;
      want.x += -uz * side * much;
      want.y += ux * side * much;
      if (ahead > 0 && ahead < STOPS.ahead && Math.abs(right) < STOPS.beside) stops = true;
    };
    for (const o of others) meet(o.x, o.z, true);
    for (const f of folk) if (f !== this && (f.index < this.index || f.standing)) meet(f.at.x, f.at.y, false);
    // measured from where they are already: what they stepped aside counts
    if (want.lengthSq() > 0 && walks) want.add(aside);
    if (want.length() > YIELDS.most) want.setLength(YIELDS.most);
    let soon: number = YIELDS.soon;
    for (const h of hulls) {
      const [sin, cos] = [Math.sin(h.heading), Math.cos(h.heading)];
      const [dx, dz] = [bx - h.x, bz - h.z];
      const [along, across] = [dx * sin - dz * cos, dx * cos + dz * sin];
      const d = Math.hypot(along / (h.long + CRAFT.away), across / (h.wide + CRAFT.away));
      if (d >= 1) continue;
      const k = 1 / Math.max(d, 0.05) - 1;
      want.set(dx * k, dz * k);
      if (d < 0.05) want.set(cos * h.wide, sin * h.wide);
      soon = CRAFT.runs;
    }
    if (want.lengthSq() > 0 && !this.free(bx + want.x, bz + want.y)) want.copy(aside);
    want.sub(aside);
    if (want.length() > soon * dt) want.setLength(soon * dt);
    want.add(aside);
    // back to their way they may always go
    if (want.length() < aside.length() || this.free(bx + want.x, bz + want.y)) aside.copy(want);
    this.knocks = walks && this.atDoor(post.at[1], post.goes[1]);
    this.waits = stops ? this.waits + dt : Math.max(0, this.waits - dt);
    if (this.waits > STOPS.waits) this.squeezes = STOPS.goes;
    this.squeezes -= dt;
    if ((stops && this.squeezes <= 0) || this.knocks) this.late += dt;
    else if (this.late > 0) this.late = Math.max(0, this.late - (HURRIES - 1) * dt);

    const [x, z] = [bx + aside.x, bz + aside.y];
    if (fresh) this.going.set(0, 0);
    else if (dt > 0) this.going.lerp(v.set((x - at.x) / dt, (z - at.y) / dt), 1 - Math.exp(-dt * 12));
    if (this.going.length() > CRAFT.runs) this.going.setLength(CRAFT.runs);
    at.set(x, z);
    this.regard(dt, hour, others, folk, greet, walks && pace > 0.3, fresh);
  }

  private atDoor(deep: number, goes: number) {
    if (this.site.sietch.open > DOOR.open) return false;
    const left = DOOR.deep - deep;
    return goes > 0 ? left > 0 && left < DOOR.out : goes < 0 && left < 0 && -left < DOOR.in && -left > 0.5;
  }

  get standing() {
    return this.going.lengthSq() < 0.09;
  }

  /** What they look at, and what they do with their hands. */
  private regard(dt: number, hour: number, others: readonly Someone[], folk: readonly Dweller[], greet: () => boolean, walks: boolean, fresh: boolean) {
    const { told, post, at, manner, v } = this;
    const towards = (x: number, z: number) => Math.atan2(x - at.x, at.y - z);
    this.world(...post.faces, v);
    const faces = walks ? Math.atan2(this.way.x, -this.way.y) : towards(v.x, v.y);
    this.azimuth = fresh ? faces : this.azimuth + wrap(faces - this.azimuth) * (1 - Math.exp(-dt * 3.2));
    let [goal, pitch] = [this.azimuth, -0.04];
    this.speaks = 0;
    manner.bow = manner.raise.much = 0;
    const talks = post.does === 'talks' && told.circle !== undefined;
    if (talks) {
      const { who, since } = turn(hour, told.circle!, this.many);
      const mine = who === this.seat;
      // whoever speaks looks at one of them after the other
      const to = folk.filter((f) => f !== this && f.told.circle === told.circle);
      const one = mine || who < 0 ? to[Math.floor(hour / 2.4) % Math.max(to.length, 1)] : to.find((f) => f.seat === who);
      if (one) goal = towards(one.at.x, one.at.y);
      if (mine) {
        this.speaks = smoothstep(since, 0.1, 0.4) * (1 - smoothstep(since, 4.6, 5.2));
        if (!this.calm) {
          const k = this.speaks;
          manner.raise.much = 0.9 * k * smoothstep(Math.sin(hour * 0.9 + told.voice), -0.7, 0.1);
          manner.raise.at.set(0.3 + 0.09 * Math.sin(hour * 2.3), 1.12 + 0.07 * Math.sin(hour * 3.4 + 1), 0.36 + 0.05 * Math.sin(hour * 2.9));
          pitch += 0.05 * Math.sin(hour * 4.1) * k;
        }
      } else if (!this.calm && who >= 0) pitch -= 0.09 * Math.max(0, Math.sin(hour * 5 + this.index)) * (chance(Math.floor(hour / 1.3) % 9973, this.index) < 0.3 ? 1 : 0);
    } else if (post.does === 'prays') {
      const k = this.calm ? 0 : smoothstep(Math.sin(hour * 0.42 + this.index), 0.1, 0.8);
      manner.bow = 0.5 * k - UPRIGHT;
    } else if (!this.calm) {
      // eyes wander
      const n = Math.floor(hour / 3.7 + this.index * 0.37) % 9973;
      goal += (walks ? 0.35 : 0.8) * (chance(n, this.index) - 0.5) * (chance(n, this.index + 9) < 0.6 ? 1 : 0);
    }

    // ---- whoever plays comes by
    let [near, least] = [null as Someone | null, Infinity];
    for (const o of others) {
      const far = Math.hypot(o.x - at.x, o.z - at.y);
      if (o.plays && far < least) [near, least] = [o, far];
    }
    const minds = near !== null && post.does !== 'prays' && least < (told.guards ? LOOKS.guards : LOOKS.near);
    this.heeds = minds ? this.heeds + dt : Math.max(0, this.heeds - 0.3 * dt);
    if (minds) {
      const again = told.guards || this.heeds < LOOKS.first || chance(Math.floor(hour / 3.1) % 9973, this.index + 20) < 0.3;
      const yaw = wrap(towards(near!.x, near!.z) - this.azimuth);
      if (again && Math.abs(yaw) < 2.1) {
        goal = this.azimuth + clamp(yaw, -1.15, 1.15);
        pitch = 0;
      }
      if (least < GREETS.near && Math.abs(yaw) < 2.1 && hour - this.greets > GREETS.again && !this.speaks && post.does !== 'draws' && greet()) {
        this.greets = hour;
        this.waved = 0;
      }
    }
    if (post.does === 'rests') manner.bow = -UPRIGHT;
    this.waved += dt;
    if (this.waved < GREETS.long) {
      const k = smoothstep(this.waved, 0, 0.45) * (1 - smoothstep(this.waved, GREETS.long - 0.5, GREETS.long));
      // the hand on the heart, a nod
      manner.raise.at.set(0.04, 1.3, 0.2);
      manner.raise.much = post.does === 'rests' ? 0 : k;
      manner.bow += 0.12 * k;
      pitch -= 0.22 * k;
    }
    const soon = fresh ? 1 : 1 - Math.exp(-dt * LOOKS.soon);
    this.gaze = fresh ? goal : this.gaze + wrap(goal - this.gaze) * soon;
    this.pitch += (pitch - this.pitch) * soon;
  }

  /** Their body, a moment further: only when somebody sees them. */
  move(dt: number) {
    const { post, at, held, going, figure } = this;
    const kneels = (post.does === 'rests' || post.does === 'prays' || post.does === 'draws') && this.standing;
    const [sin, cos] = [Math.sin(this.azimuth), Math.cos(this.azimuth)];
    let hand: Held | null = null;
    if (kneels && post.does !== 'draws') {
      const prays = post.does === 'prays';
      const [left, up, ahead] = prays ? [0.02, 0.62, 0.42] : [0.2, 0.5, 0.42];
      held.at.set(at.x + ahead * sin - left * cos, this.land.height(at.x, at.y) + up, at.y - ahead * cos - left * sin);
      [held.roll, held.curl, held.tip] = prays ? [0.9, 0.3, -0.1] : [0, 0.35, 0.5];
      hand = held;
    }
    figure.step(dt, { at: [at.x, at.y], speed: [going.x, going.y], azimuth: this.azimuth, pitch: this.pitch, high: 0, kneels, perch: null }, this.land, this.gaze, hand, kneels ? { ...STILL, bow: this.manner.bow } : this.manner);
  }

  dispose() {
    this.figure.dispose();
    this.shade.dispose();
  }
}
