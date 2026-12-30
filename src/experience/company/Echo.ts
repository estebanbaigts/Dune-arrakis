import * as THREE from 'three';
import type { Deed, Told } from '../play/Hunt';

// The Gouffre is one for all: whoever woke it leads it, and says ten times per second what it does. The others hear of it here.

/** They travel by their numbers: one that is gone leaves its place empty. */
const DEEDS: readonly (Deed | null)[] = ['away', 'comes', 'strays', 'dives', 'listens', 'stands', 'leaves', null, 'takes'];
/** Words kept. */
const KEPT = 16;
/** Seconds without a word: it goes on as it went, not for long; then nobody leads it. */
const BLIND = 0.3;
const SILENT = 3.2;

const { lerp } = THREE.MathUtils;
const short = (digits: number) => (x: number) => Number(x.toFixed(digits));
const [fine, sharp] = [short(2), short(4)];

/** As it travels: the moment, milliseconds; how many things it did so far, which one, for how long; where it is; where it comes out; whom it wants. */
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
}

export function tellWay({ deed, turn, clock, x, z, way, pace, high, out, seen, prey }: Told, now: number): Way {
  return {
    t: 'way', T: Math.round(now * 1000), n: turn, d: DEEDS.indexOf(deed), k: fine(clock),
    a: [...[x, z].map(fine), sharp(way), fine(pace), fine(high)],
    o: [...out.map(fine), seen ? 1 : 0],
    p: prey.map(fine),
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

  /** Someone leads it from now on: they have not said a word yet. What the one before them said still holds. */
  await(now: number) {
    this.heard = now;
  }

  forget() {
    this.words.length = 0;
    this.by = 0;
    this.asked.at = -Infinity;
  }

  silent(now: number) {
    return now - this.heard > SILENT;
  }

  /** It is only believed when it looks like it. */
  hear(m: Partial<Way>, now: number) {
    const { id, T, n, d, k, a, o, p } = m;
    if (typeof id !== 'number' || typeof T !== 'number' || typeof n !== 'number' || typeof k !== 'number' || !Number.isFinite(T + n + k)) return;
    const deed = DEEDS[d as number];
    if (!deed || !sound(a, 5) || !sound(o, 4) || !sound(p, 3)) return;
    if (id !== this.by) {
      this.forget();
      this.by = id;
    }
    this.heard = now;
    const last = this.words.at(-1);
    if (last && T / 1000 <= last.when) return;
    this.words.push({ when: T / 1000, told: { by: id, deed, turn: n, clock: k, x: a[0], z: a[1], way: a[2], pace: a[3], high: a[4], out: [o[0], o[1], o[2]], seen: o[3] === 1, prey: [p[0], p[1], p[2]] } });
    if (this.words.length > KEPT) this.words.shift();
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
    const since = Math.min(Math.max(t - now.when, -1), BLIND);
    const clock = now.told.clock + since;
    if (!a || a.told.turn !== b.told.turn) return { ...now.told, clock };
    const span = b.when - a.when;
    const k = Math.min(Math.max((t - a.when) / span, 0), 1 + BLIND / span);
    const c = Math.min(k, 1);
    const [p, q] = [a.told, b.told];
    const between = (u: number, v: number) => lerp(u, v, k);
    return { ...q, clock, x: between(p.x, q.x), z: between(p.z, q.z), way: between(p.way, q.way), high: lerp(p.high, q.high, c), prey: q.prey.map((v, n) => lerp(p.prey[n], v, c)) as Told['prey'] };
  }
}
