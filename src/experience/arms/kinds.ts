/** The three arms one may carry on foot, in the order the keys show them. */
export const KINDS = ['breaker', 'needle', 'rattle'] as const;
export type ArmKind = (typeof KINDS)[number];

/** Everything that makes one of them what it is. */
export interface Rules {
  /** rounds it holds; how many leave at one press, so many per second; seconds before the next ones; one must let go in between */
  holds: number;
  burst: number;
  rate: number;
  rests: number;
  once: boolean;
  /** metres per second, and how far, metres */
  fast: number;
  far: number;
  /** what one hit is worth: for a craft that bears fourteen, for someone who bears three (play/Harm.ts), in the head */
  power: { craft: number; body: number; head: number };
  /** how far a round may stray, radians: from the hip, aimed; more for each shot just before, as one walks */
  strays: { hip: number; aimed: number; more: number; walks: number };
  /** each shot: how far up it throws the gaze, how far aside, radians; which share of that comes back by itself; how far back it goes itself, metres, and up, radians */
  kick: { up: number; side: number; back: number; jumps: number; returns: number };
  /** aimed: how many times nearer; one looks through a glass; how much slower one walks */
  zoom: number;
  glass: boolean;
  slow: number;
  /** seconds: to load it, to take it out, to bring it to one's eye */
  loads: number;
  draws: number;
  raises: number;
  /** 0..1, how loud it is for what listens under the sand */
  loud: number;
  /** its bolt: how long the light behind it is, how far its glow goes, metres; the flame at its mouth, metres */
  bolt: { long: number; wide: number; flame: number };
  /** what each shot heats it by, 0..1 */
  heats: number;
}

/** Hits on someone on foot: four, two (or the head), six. On a craft: fifty-six, nineteen, a hundred and twelve. */
export const RULES: Record<ArmKind, Rules> = {
  breaker: {
    holds: 30, burst: 3, rate: 15, rests: 0.2, once: false, fast: 520, far: 450,
    power: { craft: 0.25, body: 0.75, head: 1.5 },
    strays: { hip: 0.013, aimed: 0.0016, more: 0.0016, walks: 0.007 },
    kick: { up: 0.0085, side: 0.0035, back: 0.02, jumps: 0.02, returns: 0.55 },
    zoom: 1.4, glass: false, slow: 0.6, loads: 2.1, draws: 0.5, raises: 0.17, loud: 0.6, bolt: { long: 9, wide: 0.07, flame: 0.5 }, heats: 0.05,
  },
  needle: {
    holds: 5, burst: 1, rate: 8, rests: 1.2, once: true, fast: 1100, far: 1200,
    power: { craft: 0.75, body: 1.5, head: 3 },
    strays: { hip: 0.035, aimed: 0.0001, more: 0, walks: 0.006 },
    kick: { up: 0.036, side: 0.008, back: 0.075, jumps: 0.07, returns: 0.8 },
    zoom: 7, glass: true, slow: 0.35, loads: 2.8, draws: 0.75, raises: 0.3, loud: 0.9, bolt: { long: 26, wide: 0.1, flame: 0.8 }, heats: 0.3,
  },
  rattle: {
    holds: 48, burst: 1, rate: 16, rests: 0, once: false, fast: 360, far: 130,
    power: { craft: 0.125, body: 0.5, head: 0.75 },
    strays: { hip: 0.021, aimed: 0.011, more: 0.0013, walks: 0.005 },
    kick: { up: 0.0036, side: 0.0042, back: 0.011, jumps: 0.01, returns: 0.35 },
    zoom: 1.18, glass: false, slow: 0.8, loads: 1.7, draws: 0.32, raises: 0.12, loud: 0.42, bolt: { long: 4.5, wide: 0.05, flame: 0.42 }, heats: 0.04,
  },
};
