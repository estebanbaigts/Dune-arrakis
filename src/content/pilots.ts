import type { Look } from './looks';

/**
 * How someone flies: how high over the sand, metres; whether they light the jets on a long way, or lock their wings high up and
 * glide; how far they swing to each side of their way, radians, and how long that takes them, seconds.
 */
export interface Style {
  high: number;
  jets: boolean;
  swings: number;
  each: number;
}

/** Somebody the game plays: they fly, gather and fight as anyone else. Names of our own. */
export interface Airman {
  name: string;
  look: Look;
  style: Style;
}

/** In the order they come: one side, then the other. The last ones make room for whoever joins. */
export const AIRMEN: readonly Airman[] = [
  // close to the dunes, from one side to the other, on beating wings
  { name: 'Sohane', look: { who: 'bearer', cloak: 'ochre', camp: 'rock' }, style: { high: 24, jets: false, swings: 0.42, each: 9 } },
  // straight ahead, on the jets
  { name: 'Korvane', look: { who: 'sentinel', cloak: 'soot', camp: 'machine' }, style: { high: 70, jets: true, swings: 0, each: 1 } },
  // very high, then down in one long glide
  { name: 'Ildric', look: { who: 'elder', cloak: 'wine', camp: 'rock' }, style: { high: 190, jets: true, swings: 0.12, each: 21 } },
  // never in a hurry, in wide curves
  { name: 'Maugre', look: { who: 'bearer', cloak: 'teal', camp: 'machine' }, style: { high: 48, jets: false, swings: 0.7, each: 26 } },
];
