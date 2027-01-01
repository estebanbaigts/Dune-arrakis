import * as THREE from 'three';
import type { Turn } from '../../content/weather';

/**
 * The wall of sand: how high it stands, metres; how fast it comes, metres a second, towards the east, faster than one runs, hardly slower than the
 * Lame; how much of the desert it covers at once behind its front, then over how much it thins out, metres; what one sees in it, metres.
 */
export const WALL = { high: 1060, fast: 28, deep: 4200, thins: 1700, sees: 70 } as const;
/** Its front is no straight line, its crest no flat one: how much each wave of it is, metres, or a share of its height; how long it is, metres; where it starts. */
export const WAVES = { front: [[420, 2900, 0.7], [190, 1130, 2.1]], crest: [[0.15, 2300, 1.3], [0.08, 830, 0]] } as const;
/** It leans back as it rises, metres: as a whole, at its crest; its foot drags behind, the sand slows it. Between which shares of its height the crest turns over. */
export const LEANS = { back: 300, crest: 620, foot: 130, turns: [0.66, 1.06], drags: 15 } as const;
/** It takes one little by little: how deep in it that begins, and ends, metres; its lobes reach out before it. */
export const TAKES = [-190, 40] as const;
/** How deep in it the sun begins to fail, and is gone, metres. */
export const DIMS = [-150, 60] as const;
/** Its life, seconds: when it reaches the middle of the desert; how long it takes to rise, far to the west; when it falls, out of the country. */
const LIFE = { strikes: 300, rises: [4, 105], falls: [790, 940] } as const;
/** Whoever asks for it has it before their eyes already, seconds; then it comes again and again. */
const ASKED = { into: 165, round: 960 } as const;
/** How hard it blows inside, beside a strong wind; from how far before its front to how far in it, metres, the wind rises at once. Before that it falls: how far ahead that begins, how much of the wind goes. */
const BLOWS = { hard: 1.45, from: -190, full: 130, hush: [1700, 420], calm: 0.9 } as const;
/** It is heard from that far ahead, metres. */
const HEARD = 3400;
/** One is told of it as it stands up in the west, seconds; as it is about to strike, metres before it does; as it leaves, metres behind its front. */
const NEWS = { looms: [72, 82], strikes: [430, 120], leaves: [WALL.deep + 0.4 * WALL.thins, WALL.deep + 0.4 * WALL.thins + 300] } as const;

const { smoothstep } = THREE.MathUtils;
const wave = (waves: readonly (readonly [number, number, number])[], z: number) => waves.reduce((s, [much, long, from]) => s + much * Math.sin(z / long + from), 0);

/**
 * The sandstorm. A wall stands up in the west, comes over the desert and goes:
 * it is a place, not a mood, so one sees it from afar, flees it, or waits for
 * it. Nothing but the hour says where it is. What heaps up on it is only in the
 * picture (shaders/tempest.glsl.ts); the rest is the same here and there.
 */
export class Tempest {
  /** how far east its front is, metres; how high it stands now, 0: there is none; seconds since it rose */
  readonly uniforms = { uWall: { value: new THREE.Vector4() } };
  private begun: number | null = null;

  /** There is one somewhere. */
  get on() {
    return this.uniforms.uWall.value.y > 0;
  }

  /** `age`: seconds since it began to rise, null: there is none; `share`: how much of it there is for whoever has just come. */
  at(age: number | null, share = 1) {
    const { value } = this.uniforms.uWall;
    const stands = age === null ? 0 : share * smoothstep(age, ...LIFE.rises) * (1 - smoothstep(age, ...LIFE.falls));
    value.set(WALL.fast * ((age ?? 0) - LIFE.strikes), stands > 0.004 ? WALL.high * stands : 0, age ?? 0, value.w);
  }

  /** Someone asked for it, at that hour: how old it is. */
  asked(hour: number) {
    this.begun ??= hour - ASKED.into;
    return (((hour - this.begun) % ASKED.round) + ASKED.round) % ASKED.round;
  }

  forget() {
    this.begun = null;
  }

  /** `calm`: nothing of it so close to the eye, metres: one is between walls. */
  spare(calm: number) {
    this.uniforms.uWall.value.w = calm;
  }

  /** How far behind its front a place is, metres, below zero: it is still to come. */
  behind(x: number, z: number) {
    return this.uniforms.uWall.value.x + wave(WAVES.front, z) - x;
  }

  /** How deep in it a place is, metres, below zero: outside. */
  depth(x: number, y: number, z: number) {
    const high = this.uniforms.uWall.value.y * (1 + wave(WAVES.crest, z));
    if (!(high > 0)) return -Infinity;
    const h = y / high;
    const leans = LEANS.back * h * h + LEANS.crest * smoothstep(h, ...LEANS.turns) + LEANS.foot * Math.exp(-LEANS.drags * Math.max(h, 0));
    return Math.min(this.behind(x, z) - leans, 0.9 * (high - y));
  }

  /** What is left of it that far behind its front, 0..1. */
  private tail(behind: number) {
    return 1 - smoothstep(behind, WALL.deep, WALL.deep + WALL.thins);
  }

  /** 0..1: how much one is in it. */
  within({ x, y, z }: Readonly<THREE.Vector3>) {
    return this.on ? smoothstep(this.depth(x, y, z), ...TAKES) * this.tail(this.behind(x, z)) : 0;
  }

  /** How hard it blows there, beside a strong wind; what it leaves of the wind there was: the air holds its breath before it comes. */
  wind({ x, y, z }: Readonly<THREE.Vector3>): [number, number] {
    if (!this.on) return [0, 1];
    const ahead = -this.behind(x, z);
    const tail = this.tail(-ahead);
    // over its crest there is only the usual wind
    const low = 1 - 0.8 * smoothstep(y, this.uniforms.uWall.value.y, this.uniforms.uWall.value.y + 250);
    return [BLOWS.hard * smoothstep(-ahead, BLOWS.from, BLOWS.full) * tail * low, ahead > 0 ? 1 - BLOWS.calm * smoothstep(-ahead, -BLOWS.hush[0], -BLOWS.hush[1]) : 1];
  }

  /** 0..1: how loud it is there: it growls long before it comes, and after it has gone. */
  heard({ x, y, z }: Readonly<THREE.Vector3>) {
    if (!this.on) return 0;
    const behind = this.behind(x, z);
    const near = behind < 0 ? 1 - smoothstep(-behind, -200, HEARD) : 0.25 + 0.75 * this.tail(behind);
    const gone = 1 - smoothstep(behind, WALL.deep + WALL.thins, WALL.deep + WALL.thins + HEARD);
    return near * near * gone * (1 - 0.6 * smoothstep(y, 900, 2200)) * (this.uniforms.uWall.value.y / WALL.high);
  }

  /** 0..1: how much of the sun gets there, past it. The same as in `wallShade`. */
  open({ x, y, z }: Readonly<THREE.Vector3>, sun: Readonly<THREE.Vector3>) {
    if (!this.on) return 1;
    const far = Math.max(1.2 * this.uniforms.uWall.value.y - y, 0) / Math.max(sun.y, 0.05);
    let most = -Infinity;
    for (const k of [0, 0.3, 0.55, 0.78]) {
      const s = k * far;
      most = Math.max(most, this.depth(x + sun.x * s, y + sun.y * s, z + sun.z * s) - 4000 * (1 - this.tail(this.behind(x + sun.x * s, z + sun.z * s))));
    }
    return 1 - smoothstep(most, ...DIMS);
  }

  /** 0..1: what is left to see of one from the other. */
  between(a: Readonly<THREE.Vector3>, b: Readonly<THREE.Vector3>) {
    if (!this.on) return 1;
    let in_ = 0;
    for (const k of [0.17, 0.5, 0.83]) {
      const [x, y, z] = [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k];
      in_ += (smoothstep(this.depth(x, y, z), -30, 160) * this.tail(this.behind(x, z))) / 3;
    }
    return Math.exp((-in_ * a.distanceTo(b)) / WALL.sees);
  }

  /** What there is to say of it there. */
  news({ x, z }: Readonly<THREE.Vector3>, age: number): Turn | null {
    if (!this.on) return null;
    const behind = this.behind(x, z);
    if (-behind < NEWS.strikes[0] && -behind > NEWS.strikes[1]) return 'strikes';
    if (behind > NEWS.leaves[0] && behind < NEWS.leaves[1]) return 'leaves';
    return age > NEWS.looms[0] && age < NEWS.looms[1] && behind < 0 ? 'looms' : null;
  }
}
