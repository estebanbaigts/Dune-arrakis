import { GAITS, STIRS, WAKES, swell, type Wings } from './Gait';

// The martinet wakes, second by second: its eyes, its embers, its engines, then its wings, which shiver, unlock and
// stir. It leaves on them: its jets are another score. Its sounds follow the same numbers (audio/Voice): a lock that
// opens is heard when it is seen.

const EYES = 0.8;
const EMBERS = 1.95;
/** its turbines turn, slowly at first */
const TURBINES = 1.2;
/** the wings start to beat; they reach their full rate */
export const CRANK = 5.6;
export const FULL = 8.9;
/** they wake just in time for it */
export const OPENS = CRANK - WAKES;
/** what is left of the light of its embers while it sleeps */
const SLEEPS = 0.1;

/** What shines in it: 0 asleep .. 1 lit. */
export interface Lamps {
  eyes: number;
  embers: number;
  /** its turbines: how hot, how fast */
  turbines: number;
  /** left, right */
  jet: [number, number];
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

export class Startup {
  /** Beats per second at `t`. */
  rate(t: number) {
    const k = clamp((t - CRANK) / (FULL - CRANK));
    return GAITS.Hover.rate * k * k * (3 - 2 * k);
  }

  /** It opens its eyes: a flicker, then they hold. */
  private eyes(t: number) {
    const k = t - EYES;
    if (k < 0) return 0;
    if (k >= 0.46) return 1 - 0.22 * Math.exp(-(k - 0.46) / 0.25);
    return k < 0.07 || (k > 0.13 && k < 0.2) || k > 0.27 ? 0.45 + 1.1 * k : 0.06;
  }

  /** `jet`: the flames, which belong to another score. */
  lamps(t: number, jet: Lamps['jet']): Lamps {
    return { eyes: this.eyes(t), embers: SLEEPS + (1 - SLEEPS) * swell(t, EMBERS, EMBERS + 1.6), turbines: swell(t, TURBINES, FULL), jet };
  }

  /** The wings shiver, let go of the hull, and start to stir. */
  wings(t: number): Wings {
    const beat = STIRS * swell(t, CRANK, CRANK + 1.4);
    return { wake: 1 - beat, woken: clamp(t - OPENS, 0, WAKES), beat, glide: 0, dive: 0, brake: 0, bend: 0 };
  }
}
