import type { Blades, Rig } from './Rig';
import { mixBlade, rate, type Wings } from './Gait';

// The ornithopter wakes: the score of the Blender film, second by second
// (production/blender/scripts/lib/startup.py). The sound was made from the same
// numbers: a lock that opens or a jet that lights is heard when it is seen.

const EYES = { L: 0.8, R: 1.02 };
const NAV = 1.55;
const BEAM = { L: 1.95, R: 2.13 };
const OPEN = [[3.06, 4.46], [3.2, 4.64], [3.34, 4.82]] as const;
const RIPPLE = [4.62, 4.78, 4.94] as const;
const SPARK = [5.62, 5.74, 5.86, 5.98] as const;
const JET = { L: 6.02, R: 6.5 };
const BAR = 0.46;
/** the wings start to beat; they reach their full rate */
export const CRANK = 7.8;
export const FULL = 11.1;

export interface Lamps {
  eyes: [number, number];
  nav: number;
  beam: [number, number];
  jet: [number, number];
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
/** Speed and force both start and end at nothing. */
export const swell = (t: number, a: number, b: number) => {
  const k = clamp((t - a) / (b - a));
  return k * k * k * (k * (6 * k - 15) + 10);
};

export class Startup {
  constructor(private readonly rig: Rig, private readonly wings: Wings) {}

  /** Beats per second at `t`. */
  rate(t: number) {
    const k = clamp((t - CRANK) / (FULL - CRANK));
    return rate(this.rig.file.modes.Hover) * k * k * (3 - 2 * k);
  }

  private eye(t: number, side: 'L' | 'R') {
    const k = t - EYES[side];
    if (k < 0) return 0;
    if (k >= BAR) return 1 - 0.22 * Math.exp(-(k - BAR) / 0.25);
    const cuts = this.rig.file.flicker[side];
    return cuts.filter((c) => c < k).length % 2 === 0 ? 0.45 + (0.55 * k) / BAR : 0.06;
  }

  private beam(t: number, side: 'L' | 'R') {
    const k = t - BEAM[side];
    return k < 0 ? 0 : 1 - 0.75 * Math.exp(-k / 0.09);
  }

  /** A flash, a second one right after, then the dark: once in 1.1 s. */
  beacon(t: number) {
    if (t < NAV) return 0;
    const k = (t - NAV) % 1.1;
    return clamp(Math.exp(-k / 0.05) + (k > 0.16 ? Math.exp(-(k - 0.16) / 0.05) : 0));
  }

  /** `push`: what the wings and the visitor ask on top of the idling flame, 0..0.66. */
  private thrust(t: number, side: 'L' | 'R', push: number) {
    const k = t - JET[side];
    let spark = 0;
    for (const s of SPARK) if (t >= s) spark = Math.max(spark, 0.2 * Math.exp(-(t - s) / 0.04));
    if (k < 0) return spark;
    const burn = (1 - Math.exp(-k / 0.035)) * (0.34 + 0.62 * Math.exp(-k / 0.2)) + push;
    const ripple = 0.02 * (Math.sin(61 * t + (side === 'L' ? 0 : 2)) + Math.sin(97 * t + 1.3)); // the flame breathes; the craft does not
    return clamp(Math.max(burn + ripple * Math.min(burn * 2, 1), spark));
  }

  lamps(t: number, push = 0): Lamps {
    const both = push + 0.34 * swell(t, CRANK + 0.6, FULL);
    return {
      eyes: [this.eye(t, 'L'), this.eye(t, 'R')],
      nav: this.beacon(t),
      beam: [this.beam(t, 'L'), this.beam(t, 'R')],
      jet: [this.thrust(t, 'L', both), this.thrust(t, 'R', both)],
    };
  }

  /** The wings swing out, lock, try their leaves, then start to beat. `beats`: how many so far. */
  blades(t: number, beats: number): Blades {
    if (t < CRANK) {
      return this.wings.parked.map((a, i) => {
        const [t0, t1] = OPEN[i];
        const out = swell(t, t0, t1 - 0.12);
        const b = mixBlade(a, this.wings.ready[i], out, swell(t, t0 + 0.3, t1)); // out first, then up: clear of the fins
        b.open = 0.9 * Math.sin(Math.PI * clamp((t - RIPPLE[i]) / 0.46)) ** 2;
        const s = t - t1 + 0.12;
        b.bend += 3.2 * Math.sin(2 * Math.PI * clamp(s / 0.5)) * Math.exp(-Math.max(s, 0) / 0.2); // the blade springs when its hinge locks
        return b;
      }) as Blades;
    }
    const { modes } = this.rig.file;
    const power = clamp(this.rate(t) / rate(modes.Hover)) ** 1.5;
    const free = this.wings.beat(modes.Hover, beats, power);
    const still = swell(t, CRANK, CRANK + 0.5); // the pitch comes in with the first stroke
    return free.map((b, i) => ({ ...mixBlade(this.wings.ready[i], b, still), turn: b.turn })) as Blades;
  }
}
