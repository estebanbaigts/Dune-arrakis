import { CALLS, LONGEST, type Word } from '../../content/calls';
import { readLook } from '../../content/looks';
import type { Flown } from '../play/Flight';
import type { Note } from '../../net/Lines';
import type { Journey } from '../play/Journey';

// What each says of themselves to the others, ten times per second: as few letters as they can do with.

/** On foot: metres, metres per second, radians. */
export interface Walked {
  at: [number, number];
  speed: [number, number];
  azimuth: number;
  pitch: number;
  /** how high over the sand, as they fall */
  high: number;
  /** on the worm: how far behind its first joint, metres, how far round it, radians; 0..1, on their feet */
  perch: [number, number, number] | null;
}

/** One moment of someone else. */
export interface Moment {
  /** on their own clock, seconds */
  when: number;
  craft: Flown;
  /** none: they are in their craft */
  foot: Walked | null;
}

/** As it travels: the moment, milliseconds; the craft; who walks beside it. */
export interface Said {
  t: 's';
  id?: number;
  T: number;
  c: number[];
  f?: number[];
  r?: number[];
  /** what they look like: which of the three, which cloak, by their numbers */
  l?: number[];
  /** they are on its back: nobody takes it from them */
  on?: 1;
  /** something they call out, by its number, or write; the place it is about */
  w?: [what: number | string, x?: number, z?: number];
  /** their microphone is open */
  m?: 1;
  /** they have opened it once: a line for voices may be made with them */
  j?: 1;
  /** how many times they shot, and which way the last time, radians */
  g?: number[];
  /** how many times their bolts hit each of us: who, their craft, themselves */
  h?: number[][];
  /** 0..1, how much of their craft is broken; how many times they were brought down, by whom the last time; 1: they shot their own */
  d?: number[];
  /** alone, without the rest: what two of them tell each other to open a line for their voices */
  v?: Note;
}

const FLAGS = ['stands', 'lands', 'locked', 'jets', 'swept'] as const;
const short = (digits: number) => (x: number) => Number(x.toFixed(digits));
const [fine, sharp] = [short(2), short(4)];

/** `paused`: nothing of them moves. */
export function tell(journey: Journey, now: number, paused = false): Said {
  const { flight, walker, mode } = journey;
  const c = flight.tell();
  const flags = FLAGS.reduce((n, f, i) => n | (c[f] ? 1 << i : 0), 0);
  const go = paused ? 0 : 1;
  const ride = mode === 'riding' ? journey.hunt!.ride : null;
  const perch = ride && (ride.grip === 'climbs' || ride.grip === 'rides') ? ride.perch : null;
  const falls = ride?.grip === 'falls' ? journey.report.height : 0;
  const [vx, vz] = ride ? [ride.going.x, ride.going.z] : [walker.speed.x, walker.speed.y];
  const on = mode === 'walking' || mode === 'leaving' || mode === 'riding';
  return {
    t: 's',
    T: Math.round(now * 1000),
    c: [...c.at, c.ground, ...c.speed.map((v) => v * go)].map(fine).concat([...c.turn, c.clock, ...c.gait, ...c.legs, c.load, c.lift, c.spin, c.nose, c.thrust, c.hold].map(sharp), flags),
    ...(on ? { f: [walker.position.x, walker.position.z, vx * go, vz * go, journey.azimuth, journey.pitch, falls].map(fine) } : {}),
    ...(perch ? { r: [fine(perch[0]), sharp(perch[1]), fine(perch[2])], on: 1 as const } : {}),
  };
}

const LONG = 24;
const sound = (a: unknown, n: number): a is number[] => Array.isArray(a) && a.length === n && a.every((x) => typeof x === 'number' && Math.abs(x) < 1e6);

/** Words without what nobody can see, nor lines of their own. */
export const clean = (text: string) => text.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, LONGEST);

export const utter = ({ call, text, at }: Word): Said['w'] => [call ? CALLS.indexOf(call) : text, ...(at ?? []).map(Math.round)] as Said['w'];

/** What they call out or write, if it makes any sense. */
export function hearken({ w }: Partial<Said>): Word | null {
  if (!Array.isArray(w)) return null;
  const [what] = w;
  const at: unknown = w.slice(1);
  const call = typeof what === 'number' ? CALLS[what] : null;
  const text = typeof what === 'string' ? clean(what) : '';
  if (!call && !text) return null;
  return { call: call ?? null, text, at: sound(at, 2) ? [at[0], at[1]] : null };
}

/** What they look like, if they say it. */
export const lookOf = ({ l }: Partial<Said>) => readLook(l);

/** What came from the others is only believed when it looks like it. */
export function understand(m: Partial<Said>): Moment | null {
  const { T, c, f, r } = m;
  if (typeof T !== 'number' || !Number.isFinite(T) || !sound(c, LONG) || (f !== undefined && !sound(f, 7)) || (r !== undefined && !sound(r, 3))) return null;
  if (Math.abs(Math.hypot(c[7], c[8], c[9], c[10]) - 1) > 0.05) return null;
  const has = (i: number) => (c[23] & (1 << i)) !== 0;
  return {
    when: T / 1000,
    craft: {
      at: [c[0], c[1], c[2]], ground: c[3], speed: [c[4], c[5], c[6]], turn: [c[7], c[8], c[9], c[10]],
      clock: c[11], gait: [c[12], c[13]], legs: [c[14], c[15], c[16]], load: c[17], lift: c[18], spin: c[19], nose: c[20], thrust: c[21], hold: c[22],
      stands: has(0), lands: has(1), locked: has(2), jets: has(3), swept: has(4),
    },
    foot: f ? { at: [f[0], f[1]], speed: [f[2], f[3]], azimuth: f[4], pitch: f[5], high: f[6], perch: r ? [r[0], r[1], r[2]] : null } : null,
  };
}

/** What someone says of their guns, and of what the others did to them, if it makes any sense. */
export interface Fought {
  shots: number;
  way: [azimuth: number, pitch: number];
  hits: readonly (readonly [id: number, craft: number, body: number])[];
  hurt: number;
  falls: number;
  by: number;
  shame: boolean;
}

export function fights({ g, h, d }: Partial<Said>): Fought {
  const [shots, azimuth, pitch] = sound(g, 3) ? g : [0, 0, 0];
  const [hurt, falls, by, shame] = sound(d, 4) ? d : [0, 0, 0, 0];
  const hits = Array.isArray(h) && h.length <= 8 ? h.filter((x) => sound(x, 3)).map(([id, craft, body]) => [id, craft, body] as const) : [];
  return { shots, way: [azimuth, pitch], hits, hurt: Math.min(Math.max(hurt, 0), 1), falls, by, shame: shame === 1 };
}
