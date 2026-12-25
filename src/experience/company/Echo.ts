import * as THREE from 'three';
import type { Deed, Told } from '../play/Hunt';
import { PER, type Path, type Swum } from '../worm/Swim';

// The worm is one for all: whoever woke it leads it, and says ten times per second what it does. The others hear of it here.

const DEEDS: readonly Deed[] = ['away', 'comes', 'strays', 'dives', 'listens', 'stands', 'leaves', 'passes', 'takes'];
/** Words kept; points of its way in one word: a few more than are new, and all of its body. */
const KEPT = 16;
export const POINTS = { few: 12, all: 330 };
/** Seconds without a word: it goes on as it went, not for long; then nobody leads it. */
const BLIND = 0.3;
const SILENT = 3.2;

const { lerp } = THREE.MathUtils;
const short = (digits: number) => (x: number) => Number(x.toFixed(digits));
const [fine, sharp] = [short(2), short(4)];

/** As it travels: the moment, milliseconds; how many things it did so far, which one, for how long; where it is; where it comes out; whom it wants; how it swims; its way. */
export interface Way {
  t: 'way';
  id?: number;
  T: number;
  n: number;
  d: number;
  k: number;
  a: number[];
  o: number[];
  p: number[];
  q?: number[];
  w?: number[];
  /** all of its way is there */
  all?: 1;
}

/** `path`: the last points of its way, `first` the number of the first one. */
export function tellWay({ deed, turn, clock, x, z, way, pace, high, out, seen, prey, swim }: Told, now: number, path: { first: number; points: number[] } | null, all: boolean): Way {
  return {
    t: 'way', T: Math.round(now * 1000), n: turn, d: DEEDS.indexOf(deed), k: fine(clock),
    a: [...[x, z].map(fine), sharp(way), fine(pace), fine(high)],
    o: [...out.map(fine), seen ? 1 : 0],
    p: prey.map(fine),
    ...(swim && path ? { q: [fine(swim.gone), fine(swim.pace), sharp(swim.roll), fine(swim.sunk), fine(swim.behind), fine(swim.arch), sharp(swim.open), swim.held ? 1 : 0], w: [path.first, ...path.points.map((v, i) => (i % PER === 3 || i % PER === 4 ? sharp(v) : short(1)(v)))], ...(all ? { all: 1 as const } : {}) } : {}),
  };
}

const sound = (a: unknown, n: number, m = n): a is number[] => Array.isArray(a) && a.length >= n && a.length <= m && a.every((x) => typeof x === 'number' && Math.abs(x) < 1e7);

interface Word {
  when: number;
  told: Told;
}

export class Echo {
  private readonly words: Word[] = [];
  /** who says all this; since when nothing was heard of them, our clock, seconds */
  by = 0;
  private heard = -Infinity;
  /** the last moment asked for: of their clock, of ours */
  private asked = { of: 0, at: -Infinity };
  /** its way, as far as it is known; nothing is known of it as long as `last` is below zero */
  private readonly path: Path = { points: new Float64Array(0), kept: POINTS.all + 40, first: 0, last: -1, stamp: 0 };
  private turn = -1;

  /** Someone leads it from now on: they have not said a word yet. What the one before them said still holds. */
  await(now: number) {
    this.heard = now;
  }

  forget() {
    this.words.length = 0;
    this.path.last = this.turn = -1;
    this.by = 0;
    this.asked.at = -Infinity;
  }

  silent(now: number) {
    return now - this.heard > SILENT;
  }

  /** It is only believed when it looks like it. */
  hear(m: Partial<Way>, now: number) {
    const { id, T, n, d, k, a, o, p, q, w, all } = m;
    if (typeof id !== 'number' || typeof T !== 'number' || typeof n !== 'number' || typeof k !== 'number' || !Number.isFinite(T + n + k)) return;
    const deed = DEEDS[d as number];
    if (!deed || !sound(a, 5) || !sound(o, 4) || !sound(p, 3)) return;
    if (deed === 'passes' && (!sound(q, 8) || !sound(w, 1 + PER, 1 + PER * (POINTS.all + 2)) || (w.length - 1) % PER || !Number.isInteger(w[0]) || w[0] < 0)) return;
    if (id !== this.by) {
      this.forget();
      this.by = id;
    }
    this.heard = now;
    const last = this.words.at(-1);
    if (last && T / 1000 <= last.when) return;
    if (deed === 'passes') this.learn(w![0], w!.slice(1), n, all === 1);
    const swim: Swum | null = deed === 'passes' ? { gone: q![0], pace: q![1], roll: q![2], sunk: q![3], behind: q![4], arch: q![5], open: q![6], held: q![7] === 1 } : null;
    this.words.push({ when: T / 1000, told: { by: id, deed, turn: n, clock: k, x: a[0], z: a[1], way: a[2], pace: a[3], high: a[4], out: [o[0], o[1], o[2]], seen: o[3] === 1, prey: [p[0], p[1], p[2]], swim, path: this.path } });
    if (this.words.length > KEPT) this.words.shift();
  }

  private learn(first: number, points: number[], turn: number, all: boolean) {
    const { path } = this;
    if (!path.points.length) path.points = new Float64Array(path.kept * PER);
    const last = first + points.length / PER - 1;
    if (turn !== this.turn || path.last < 0 || first > path.last + 1) {
      if (!all) return; // it will come
      this.turn = turn;
      path.stamp++;
      path.first = first;
    }
    points.forEach((v, i) => (path.points[((first + Math.floor(i / PER)) % path.kept) * PER + (i % PER)] = v));
    path.last = last;
    path.first = Math.max(path.first, last - path.kept + 1);
  }

  /** What it does at that moment of their clock, seconds, `ours` for us. `null`: they are gone, their clock goes on. */
  at(of: number | null, ours: number): Told | null {
    const { words, asked } = this;
    if (!words.length || (of === null && asked.at === -Infinity)) return null;
    const t = of ?? asked.of + ours - asked.at;
    [asked.of, asked.at] = [t, ours];
    let i = words.length - 1;
    while (i > 0 && words[i - 1].when > t) i--;
    const [a, b] = [words[i - 1], words[i]];
    const now = a && (t < a.when || (t < b.when && a.told.turn !== b.told.turn)) ? a : b;
    if (now.told.deed === 'passes' && this.path.last < 0) return null;
    const since = Math.min(Math.max(t - now.when, -1), BLIND);
    const clock = now.told.clock + since;
    if (!a || a.told.turn !== b.told.turn) return { ...now.told, clock, swim: now.told.swim && { ...now.told.swim, gone: now.told.swim.gone + now.told.swim.pace * Math.max(since, 0) } };
    const span = b.when - a.when;
    const k = Math.min(Math.max((t - a.when) / span, 0), 1 + BLIND / span);
    const c = Math.min(k, 1);
    const [p, q] = [a.told, b.told];
    const between = (u: number, v: number) => lerp(u, v, k);
    const swim = p.swim && q.swim && {
      gone: glide(p.swim.gone, p.swim.pace, q.swim.gone, q.swim.pace, span, k),
      pace: lerp(p.swim.pace, q.swim.pace, c), roll: lerp(p.swim.roll, q.swim.roll, c), sunk: lerp(p.swim.sunk, q.swim.sunk, c),
      behind: p.swim.arch < 1 ? q.swim.behind : lerp(p.swim.behind, q.swim.behind, c), arch: lerp(p.swim.arch, q.swim.arch, c), open: lerp(p.swim.open, q.swim.open, c), held: q.swim.held,
    };
    return { ...q, clock, x: between(p.x, q.x), z: between(p.z, q.z), way: between(p.way, q.way), high: lerp(p.high, q.high, c), prey: q.prey.map((v, n) => lerp(p.prey[n], v, c)) as Told['prey'], swim };
  }
}

/** Between two places of its way, leaving and arriving at the right speed; past the last one, straight on. */
function glide(a: number, va: number, b: number, vb: number, span: number, k: number) {
  if (k > 1) return b + vb * (k - 1) * span;
  const [k2, k3] = [k * k, k * k * k];
  return (2 * k3 - 3 * k2 + 1) * a + (k3 - 2 * k2 + k) * span * va + (3 * k2 - 2 * k3) * b + (k3 - k2) * span * vb;
}
