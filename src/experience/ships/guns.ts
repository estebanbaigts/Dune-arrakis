import type { Rules } from '../arms/kinds';

export type ShipKind = 'ray' | 'anvil';

/** What the guns of a ship shoot with, how far from their own way they may be turned, how much they stray, radians; one aims at nothing nearer than that, metres. */
interface Battery extends Pick<Rules, 'fast' | 'far' | 'power' | 'loud' | 'bolt'> {
  most: number;
  stray: number;
  least: number;
}

/** The ray: two quick guns under its horns, as those of the craft. The Enclume: six slow ones, three hits of which bring down a craft. */
export const BATTERIES: Record<ShipKind, Battery> = {
  ray: { fast: 460, far: 800, power: { craft: 0.85, body: 1, head: 1.5 }, loud: 0.9, bolt: { long: 22, wide: 0.32, flame: 1.25 }, most: 0.17, stray: 0.003, least: 40 },
  anvil: { fast: 300, far: 1200, power: { craft: 5, body: 3, head: 3 }, loud: 1, bolt: { long: 26, wide: 0.8, flame: 3.4 }, most: Math.PI, stray: 0, least: 150 },
};

/** A shell of the Enclume hurts whoever is that close to where it lands, metres. */
export const BLAST = 7;
/** What the sting of the ray does to what it touches, and how close to its arc that is, metres. */
export const SHOCK = { craft: 6, body: 3, near: 3.2 } as const;
