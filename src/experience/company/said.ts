import * as THREE from 'three';
import { KINDS, type ArmKind } from '../arms/kinds';
import { CALLS, LONGEST, type Word } from '../../content/calls';
import { readLook } from '../../content/looks';
import { towards, type Flown } from '../play/Flight';
import type { Note } from '../../net/Lines';
import type { Flight } from '../play/Flight';
import type { Harm } from '../play/Harm';
import type { Journey } from '../play/Journey';
import type { Walker } from '../play/Walker';
import { KINDS as MACHINES, type Course, type Kind } from '../rides/Drive';
import type { Led } from '../ships/Convoy';
import type { HaulState } from '../ships/Haul';
import type { SkimState } from '../ships/Skimmer';

// What each says of themselves to the others, ten times per second: as few letters as they can do with.

/** On foot: metres, metres per second, radians. */
export interface Walked {
  at: [number, number];
  speed: [number, number];
  azimuth: number;
  pitch: number;
  /** how high over the sand, as they fall, or stand on a floor up there */
  high: number;
  /** on their knees, a hand in the spice */
  kneels: boolean;
  /** they go as the wind does: lower, one foot dragged after the other */
  soft?: boolean;
  /** they had too much, and fall */
  dies?: boolean;
  /** they are on the Enclume: where, on its axes, metres, and which way they look from its own, radians */
  on?: readonly [number, number, number, number] | null;
}

/** A machine of the sand they ride; and where the others of theirs stand: east, south, metres, and which way, radians. */
export interface Ridden extends Course {
  kind: Kind;
}
export interface Left {
  kind: Kind;
  at: [number, number];
  turn: number;
}

/** One moment of someone else. */
export interface Moment {
  /** on their own clock, seconds */
  when: number;
  craft: Flown;
  /** none: they are in their craft */
  foot: Walked | null;
  /** what carries them, and what waits for them */
  rides: Ridden | null;
  left: readonly Left[];
  /** the ships they lead */
  ships: readonly Led[];
}

/** As it travels: the moment, milliseconds; the craft; who walks beside it. */
export interface Said {
  t: 's';
  id?: number;
  T: number;
  c: number[];
  f?: number[];
  /** what they look like: which of the three, which cloak, by their numbers */
  l?: number[];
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
  /** they are on their knees; they go as the wind does */
  k?: 1;
  q?: 1;
  /** shot on foot, they fall */
  x?: 1;
  /** their machines of the sand: which, where, which way; for the one they ride, how fast it goes, turns, and its gas */
  r?: number[][];
  /** the ships they lead: which, how many times it was taken so far, 1: its helm is in their hands, what it does, where, which way, how fast it goes and turns; the Enclume: for how long it closes, where it aims; a ray: how it leans, what is broken of it, how many times it struck, where it lies on the Enclume */
  u?: number[][];
  /** they are on the Enclume: where, on its own axes, and which way they look from its own */
  p?: number[];
  /** grams of spice they carry, and have aboard; which pocket, what they took of it, what they know was taken in all; what they lost the last time they were shot */
  e?: number[];
  /** what each side brought home: how many times one won, which one the last time, then for each who brought some, as far as they know: their number, and how much for each side */
  b?: number[];
  /** the great door of the sietch: how many times it was moved, as far as they know; 1: it is open since */
  o?: number[];
  /** the arm they carry on foot: which one, how many times it shot, which way the last time, radians; 1: in their hands, 2: aimed, 4: they load it */
  a?: number[];
  /** those the game plays, when it is this one who leads them: what each of them would say (folk/Crew.ts) */
  z?: Said[];
  /** alone, without the rest: what two of them tell each other to open a line for their voices */
  v?: Note;
}

const FLAGS = ['stands', 'lands', 'locked', 'jets', 'swept'] as const;
const short = (digits: number) => (x: number) => Number(x.toFixed(digits));
const [fine, sharp] = [short(2), short(4)];

/** Whoever says something of themselves: someone who plays, or someone the game plays (folk/Flyer.ts). */
export type Teller = Pick<Journey, 'mode' | 'azimuth' | 'pitch' | 'raised'> & Partial<Pick<Journey, 'soft' | 'garage'>> & { fleet?: Journey['fleet']; flight: Pick<Flight, 'tell'>; walker: Pick<Walker, 'position' | 'speed'>; gather: { grip: string }; harm: Pick<Harm, 'out' | 'fate'> };

/** `paused`: nothing of them moves. */
export function tell(journey: Teller, now: number, paused = false): Said {
  const { flight, walker, mode } = journey;
  const c = flight.tell();
  const flags = FLAGS.reduce((n, f, i) => n | (c[f] ? 1 << i : 0), 0);
  const fleet = journey.fleet ?? null;
  // at the helm of the Enclume one stands on its deck; in a ray nobody sees one
  const helm = mode === 'sailing' && fleet?.at?.kind === 'anvil';
  const on = mode === 'walking' || mode === 'kneeling' || mode === 'leaving' || mode === 'riding' || helm;
  const go = paused || helm ? 0 : 1;
  const { x: vx, y: vz } = walker.speed;
  const aboard = on && fleet?.haul.holds(walker.position) ? fleet.haul.anvil.in(IN.copy(walker.position)) : null;
  const led = fleet?.convoy.tell() ?? [];
  return {
    t: 's',
    T: Math.round(now * 1000),
    c: [...c.at, c.ground, ...c.speed.map((v) => v * go)].map(fine).concat([...c.turn, c.clock, ...c.gait, ...c.legs, c.load, c.lift, c.spin, c.nose, c.thrust, c.hold].map(sharp), flags),
    ...(on ? { f: [walker.position.x, walker.position.z, vx * go, vz * go, journey.azimuth, journey.pitch, journey.raised].map(fine) } : {}),
    ...(mode === 'kneeling' && (journey.gather.grip === 'digs' || journey.gather.grip === 'stoops' || journey.gather.grip === 'rakes') ? { k: 1 as const } : {}),
    ...(journey.soft && on ? { q: 1 as const } : {}),
    ...(journey.garage && { r: journey.garage.mounts.map(({ kind, drive: d }) => [MACHINES.indexOf(kind), fine(d.x), fine(d.z), sharp(d.turn), ...(d === journey.garage!.on?.drive ? [fine(d.v * go), sharp(d.bend), fine(d.gas)] : [])]) }),
    ...(on && journey.harm.out !== null && journey.harm.fate === 'foot' ? { x: 1 as const } : {}),
    ...(led.length ? { u: led.map((l) => lead(l, paused)) } : {}),
    ...(aboard ? { p: [...aboard.toArray().map(fine), fine(towards(fleet!.haul.heading, journey.azimuth))] } : {}),
  };
}
const IN = new THREE.Vector3();

const HAULS: readonly HaulState[] = ['stands', 'closing', 'rises', 'flies', 'comes'];
const SKIMS: readonly SkimState[] = ['lies', 'wakes', 'rises', 'flies', 'comes', 'falls', 'broken'];

function lead({ which, turns, held, ship }: Led, paused: boolean): number[] {
  const { state, at, turn, v } = ship;
  const spin = 'spin' in ship ? ship.spin : ship.steer;
  const go = paused ? 0 : 1;
  const first = [which, turns, held ? 1 : 0, (which ? SKIMS : HAULS).indexOf(state as never), ...at.map(fine), sharp(turn), fine(v * go), sharp(spin * go)];
  if ('spin' in ship) return [...first, fine(ship.time), ...(ship.aim ?? []).map(fine)];
  return [...first, ...[ship.pitch, ship.roll, ship.hurt].map(fine), ship.strikes, ...(ship.on ?? []).map(sharp)];
}

/** The ships someone speaks of, if it makes any sense: each of them once at most. */
function leads(u: unknown): Led[] {
  const all: Led[] = [];
  for (const w of Array.isArray(u) ? u.slice(0, 3) : []) {
    if (!sound(w) || w.length < 11 || all.some((l) => l.which === w[0])) continue;
    const [which, turns, held, does, x, y, z, turn, pace, spin] = w;
    const rest = w.slice(10);
    const more = { turns: Math.max(Math.floor(turns), 0), held: held === 1 };
    const like = { at: [x, y, z] as [number, number, number], turn, v: Math.min(Math.max(pace, -90), 90) };
    if (which === 0 && HAULS[does] && (rest.length === 1 || rest.length === 3)) {
      all.push({ which, ...more, ship: { ...like, state: HAULS[does], spin: within(spin), time: rest[0], aim: rest.length === 3 ? [rest[1], rest[2]] : null } });
    } else if ((which === 1 || which === 2) && SKIMS[does] && (rest.length === 4 || rest.length === 8)) {
      const [pitch, roll, hurt, strikes] = rest;
      const on = rest.length === 8 ? ([rest[4], rest[5], rest[6], rest[7]] as [number, number, number, number]) : null;
      all.push({ which, ...more, ship: { ...like, state: SKIMS[does], steer: Math.min(Math.max(spin, -3), 3), pitch, roll, hurt: Math.min(Math.max(hurt, 0), 1), strikes, on } });
    }
  }
  return all;
}

const LONG = 24;
/** Whatever else they list is not longer than that. */
const MANY = 80;
/** Others they may have hit: those who play, those the game plays. */
const FOES = 48;
export const sound = (a: unknown, n?: number): a is number[] => Array.isArray(a) && (n === undefined ? a.length <= MANY : a.length === n) && a.every((x) => typeof x === 'number' && Math.abs(x) < 1e6);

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
  const { T, c, f, k, q, x, r, u, p } = m;
  if (typeof T !== 'number' || !Number.isFinite(T) || !sound(c, LONG) || (f !== undefined && !sound(f, 7))) return null;
  if (Math.abs(Math.hypot(c[7], c[8], c[9], c[10]) - 1) > 0.05) return null;
  const has = (i: number) => (c[23] & (1 << i)) !== 0;
  return {
    when: T / 1000,
    craft: {
      at: [c[0], c[1], c[2]], ground: c[3], speed: [c[4], c[5], c[6]], turn: [c[7], c[8], c[9], c[10]],
      clock: c[11], gait: [c[12], c[13]], legs: [c[14], c[15], c[16]], load: c[17], lift: c[18], spin: c[19], nose: c[20], thrust: c[21], hold: c[22],
      stands: has(0), lands: has(1), locked: has(2), jets: has(3), swept: has(4),
    },
    foot: f ? { at: [f[0], f[1]], speed: [f[2], f[3]], azimuth: f[4], pitch: f[5], high: f[6], kneels: k === 1, soft: q === 1, dies: x === 1, on: sound(p, 4) ? [p[0], p[1], p[2], p[3]] : null } : null,
    ...machines(r),
    ships: leads(u),
  };
}

/** The machines someone speaks of, if it makes any sense: one of each at most. */
function machines(r: unknown): Pick<Moment, 'rides' | 'left'> {
  const rides: Ridden[] = [];
  const left: Left[] = [];
  for (const m of Array.isArray(r) ? r.slice(0, MACHINES.length) : []) {
    const kind = (sound(m, 4) || sound(m, 7)) && MACHINES[m[0]];
    if (!kind || [...rides, ...left].some((l) => l.kind === kind)) continue;
    const [, x, z, turn, v, bend, gas] = m as number[];
    if (v === undefined) left.push({ kind, at: [x, z], turn });
    else rides.push({ kind, at: [x, z], turn, v: Math.min(Math.max(v, -60), 60), bend: within(bend), gas: Math.max(within(gas), 0) });
  }
  return { rides: rides[0] ?? null, left };
}

/** What someone says of their spice, grams, if it makes any sense. */
export interface Riches {
  held: number;
  stored: number;
  turn: number;
  mine: number;
  known: number;
  dropped: number;
}

export function owns({ e }: Partial<Said>): Riches {
  const [held, stored, turn, mine, known, dropped] = sound(e, 6) && e.every((x) => x >= 0) ? e : [0, 0, -1, 0, 0, 0];
  return { held, stored, turn, mine, known, dropped };
}

export function owned({ gather, pocket }: Journey): Said['e'] {
  const some = [gather.held, gather.stored, pocket?.told ?? 0, pocket?.mine ?? 0, pocket?.taken ?? 0, gather.dropped].map(short(1));
  return some.some((x, i) => i !== 2 && x > 0) ? some : undefined;
}

/** What someone says of the arm they carry, if it makes any sense. */
export interface Armed {
  kind: ArmKind;
  shots: number;
  way: [azimuth: number, pitch: number];
  drawn: boolean;
  aims: boolean;
  loads: boolean;
}

export function bears({ a }: Partial<Said>): Armed | null {
  const kind = sound(a, 5) ? KINDS[a[0]] : undefined;
  if (!sound(a, 5) || !kind) return null;
  return { kind, shots: a[1], way: [a[2], a[3]], drawn: (a[4] & 1) !== 0, aims: (a[4] & 2) !== 0, loads: (a[4] & 4) !== 0 };
}

export function borne({ arms }: Journey): Said['a'] {
  if (!arms || (!arms.learnt.draws && !arms.shots)) return undefined;
  const { kind, shots, way, drawn, aim, loading } = arms;
  return [KINDS.indexOf(kind), shots, sharp(Math.atan2(way.x, -way.z)), sharp(Math.asin(within(way.y))), (drawn ? 1 : 0) | (aim > 0.5 ? 2 : 0) | (loading !== null ? 4 : 0)];
}
const within = (x: number) => Math.min(Math.max(x, -1), 1);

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
  const hits = Array.isArray(h) && h.length <= FOES ? h.filter((x) => sound(x, 3)).map(([id, craft, body]) => [id, craft, body] as const) : [];
  return { shots, way: [azimuth, pitch], hits, hurt: Math.min(Math.max(hurt, 0), 1), falls, by, shame: shame === 1 };
}
