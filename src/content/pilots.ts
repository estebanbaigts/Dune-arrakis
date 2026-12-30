import type { ArmKind } from '../experience/arms/kinds';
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

/** `fierce`: they look for the other side, in the air and on the sand. `calm`: they gather, and only shoot back. */
export type Mood = 'fierce' | 'calm';

/** Somebody the game plays: they fly, gather and fight as anyone else. Names of our own. */
export interface Airman {
  name: string;
  mood: Mood;
  /** what they carry on foot */
  arm: ArmKind;
  look: Look;
  style: Style;
}

/** In the order they come: one side, then the other, two calm ones, then two fierce ones. The last ones make room for whoever joins. */
export const AIRMEN: readonly Airman[] = [
  // close to the dunes, from one side to the other, on beating wings
  { name: 'Sohane', mood: 'calm', arm: 'rattle', look: { who: 'bearer', cloak: 'ochre', camp: 'rock' }, style: { high: 24, jets: false, swings: 0.42, each: 9 } },
  // straight ahead, on the jets
  { name: 'Korvane', mood: 'fierce', arm: 'breaker', look: { who: 'sentinel', cloak: 'soot', camp: 'machine' }, style: { high: 70, jets: true, swings: 0, each: 1 } },
  // very high, then down in one long glide
  { name: 'Ildric', mood: 'fierce', arm: 'needle', look: { who: 'elder', cloak: 'wine', camp: 'rock' }, style: { high: 190, jets: true, swings: 0.12, each: 21 } },
  // never in a hurry, in wide curves
  { name: 'Maugre', mood: 'calm', arm: 'breaker', look: { who: 'bearer', cloak: 'teal', camp: 'machine' }, style: { high: 48, jets: false, swings: 0.7, each: 26 } },
  { name: 'Tessane', mood: 'fierce', arm: 'rattle', look: { who: 'sentinel', cloak: 'rust', camp: 'rock' }, style: { high: 36, jets: true, swings: 0.3, each: 7 } },
  { name: 'Drogane', mood: 'fierce', arm: 'rattle', look: { who: 'elder', cloak: 'indigo', camp: 'machine' }, style: { high: 30, jets: true, swings: 0.36, each: 8 } },
  { name: 'Yvoise', mood: 'calm', arm: 'needle', look: { who: 'elder', cloak: 'bone', camp: 'rock' }, style: { high: 85, jets: false, swings: 0.2, each: 17 } },
  { name: 'Vastrel', mood: 'calm', arm: 'breaker', look: { who: 'sentinel', cloak: 'olive', camp: 'machine' }, style: { high: 120, jets: true, swings: 0.1, each: 14 } },
  { name: 'Brannoc', mood: 'fierce', arm: 'breaker', look: { who: 'bearer', cloak: 'natural', camp: 'rock' }, style: { high: 60, jets: true, swings: 0.05, each: 12 } },
  { name: 'Selvane', mood: 'fierce', arm: 'needle', look: { who: 'bearer', cloak: 'plum', camp: 'machine' }, style: { high: 160, jets: true, swings: 0.15, each: 19 } },
  { name: 'Aubrane', mood: 'calm', arm: 'rattle', look: { who: 'sentinel', cloak: 'bone', camp: 'rock' }, style: { high: 32, jets: false, swings: 0.5, each: 13 } },
  { name: 'Cazimir', mood: 'calm', arm: 'needle', look: { who: 'elder', cloak: 'soot', camp: 'machine' }, style: { high: 65, jets: true, swings: 0.25, each: 22 } },
  { name: 'Orlune', mood: 'fierce', arm: 'breaker', look: { who: 'elder', cloak: 'ochre', camp: 'rock' }, style: { high: 100, jets: true, swings: 0.2, each: 11 } },
  { name: 'Torvek', mood: 'fierce', arm: 'breaker', look: { who: 'sentinel', cloak: 'teal', camp: 'machine' }, style: { high: 45, jets: true, swings: 0.15, each: 10 } },
  { name: 'Nerisse', mood: 'calm', arm: 'rattle', look: { who: 'bearer', cloak: 'wine', camp: 'rock' }, style: { high: 40, jets: false, swings: 0.6, each: 18 } },
];
