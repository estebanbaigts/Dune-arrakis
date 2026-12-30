// How the wings go: which of the moves Blender gave them, and how much of each.

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const step = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Speed and force both start and end at nothing. */
export const swell = (t: number, a: number, b: number) => {
  const k = clamp((t - a) / (b - a));
  return k * k * k * (k * (6 * k - 15) + 10);
};

/** A way to fly on beating wings: its attitude and that of its tail, degrees; beats per second. */
export interface Gait {
  nose: number;
  tail: number;
  rate: number;
}
/** Blender's beat lasts a second and a quarter; it hurries a little to stay where it is, and to climb. */
export const GAITS = {
  Hover: { nose: 0, tail: 0, rate: 0.95 },
  Cruise: { nose: -5, tail: 3, rate: 0.8 },
  Climb: { nose: 4, tail: -3, rate: 1.15 },
} as const satisfies Record<string, Gait>;

export const mixGait = (a: Gait, b: Gait, k: number): Gait => ({ nose: a.nose + (b.nose - a.nose) * k, tail: a.tail + (b.tail - a.tail) * k, rate: a.rate + (b.rate - a.rate) * k });

/** How much of each move the wings make: they add up to one. */
export interface Wings {
  /** they wake: folded at first, half open at the end; how far into it, seconds */
  wake: number;
  woken: number;
  beat: number;
  /** locked and spread; along the hull; raised against the air */
  glide: number;
  dive: number;
  brake: number;
  /** degrees by which both are bent upwards, by a lock that slams home */
  bend: number;
}
/** How long they take to wake, seconds. */
export const WAKES = 3.4;
/** On the sand, engines on, they only stir: this share of a full beat, half open. */
export const STIRS = 0.32;
/** That much higher than on its legs, metres, they beat in full. */
export const CLEARS = 1.8;
/** Just before it stands: how high above that they are raised against the air, metres, the most of it there; share of them at most. */
const BRAKES = { from: 13, to: 5, most: 0.6 } as const;

/** 0..1: the sand is right under it; it comes down to it. `over`: how much higher than on its legs, metres. */
export const nearSand = (over: number, stands: boolean, lands: boolean) => ({ sand: stands ? 1 : 1 - step(over, 0, CLEARS), brakes: lands && !stands ? BRAKES.most * (1 - step(over, BRAKES.to, BRAKES.from)) : 0 });
