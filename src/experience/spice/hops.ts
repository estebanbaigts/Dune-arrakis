import { PUFFS } from '../shaders/spice.glsl';

/** The wind of the erg just above the ground, metres per second, and gravity. */
const WIND = 4.2;
const G = 9.81;

/** How many hop along the ground, how many scales drift above it, how many each gust of a hand lifts. */
export const FLOWN = { computer: { hops: 7000, scales: 6000, lifted: 800 }, phone: { hops: 2600, scales: 2200, lifted: 260 } } as const;

/** Numbers that are the same every time. */
export function lots(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Seconds a grain thrown up that fast stays in the air. */
function flight(up: number, fall: number, drag: number) {
  const height = (t: number) => (up + fall) * drag * (1 - Math.exp(-t / drag)) - fall * t;
  let [a, b] = [0.004, 0.6];
  if (height(b) > 0) return b;
  for (let i = 0; i < 24; i++) {
    const m = (a + b) / 2;
    if (height(m) > 0) a = m;
    else b = m;
  }
  return (a + b) / 2;
}

/**
 * Every grain in the air, hop after hop (simulate_spice.flights), four numbers at a time. `start`: where it leaves the ground,
 * when, how long it flies; `speed`: how it leaves, the wind where it goes; `life`: how often, how the air holds it back, how
 * heavy it is, how soon one sees it; `look`: which kind, how large, how high, whose gust raised it, -1: the wind.
 */
export function flights(phone: boolean) {
  const any = lots(2);
  const bell = () => Math.sqrt(-2 * Math.log(1 - any())) * Math.cos(2 * Math.PI * any());
  const gamma = (k: number, s: number) => {
    const d = k - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);
    for (;;) {
      const x = bell();
      const v = (1 + c * x) ** 3;
      if (v > 0 && Math.log(1 - any()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v * s;
    }
  };
  const { hops, scales, lifted } = FLOWN[phone ? 'phone' : 'computer'];
  const count = hops + scales + PUFFS * lifted;
  const [start, speed, life, look] = Array.from({ length: 4 }, () => new Float32Array(4 * count));
  for (let i = 0; i < count; i++) {
    const q = 4 * i;
    const mine = i >= hops + scales;
    if (i < hops || mine) {
      const up = Math.min(gamma(2.6, 0.16), 1.25) * (mine ? 1.1 : 1);
      const spice = any() < (mine ? 0.62 : 0.34);
      const thin = spice && any() < (mine ? 0.55 : 0.34);
      const r = (thin ? 0.26 : spice ? 0.21 : 0.18) * Math.exp(-0.1 + 0.22 * bell());
      const drag = ((thin ? 0.12 : 0.26) * r) / 0.22;
      const last = flight(up, G * drag, drag);
      const w = 2 * Math.PI * any();
      const d = Math.sqrt(any());
      const breeze = WIND * clamp(0.3 + 0.4 * up, 0.2, 0.75);
      start.set(mine ? [Math.cos(w) * d, Math.sin(w) * d, any(), last] : [any(), any(), any(), last], q);
      speed.set(mine ? [Math.cos(w) * d * 0.3, Math.sin(w) * d * 0.3, up, breeze] : [clamp(up * (0.75 + 0.3 * bell()), 0.05, 1.2), 0.1 * bell(), up, breeze], q);
      life.set([mine ? 0.01 * any() * any() : last + 0.3 * any(), drag, 1, 0.02], q);
      look.set([thin ? 2 : spice ? 1 : 0, mine ? 1.25 * r : r, 0, mine ? Math.floor((i - hops - scales) / lifted) : -1], q);
    } else {
      // tiny scales adrift above the ground
      const last = 0.1 + 0.14 * any();
      start.set([any(), any(), any(), last], q);
      speed.set([0.2 + 0.7 * any(), 0.08 * bell(), 0.02 + 0.05 * bell(), 0.35 + 0.65 * any()], q);
      life.set([last * 1.04, 0.05, 0.04, 0.25], q);
      look.set([any() < 0.75 ? 2 : 1, clamp(Math.exp(Math.log(0.075) + 0.36 * bell()), 0.03, 0.16), 0.8 + 48 * any() ** 1.7, -1], q);
    }
  }
  return { count, start, speed, life, look };
}
