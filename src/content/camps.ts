import { CLOAKS, type Cloak } from './looks';

/** Two sides want the spice. Those of the rock bring it to the basin of the sietch, those of the machine to the harvester. */
export const CAMPS = ['rock', 'machine'] as const;
export type Camp = (typeof CAMPS)[number];

/** Grams of spice a side must bring to win; then it all begins again. */
export const GOAL = 2000;

/** The colour of a cloak says which side one is on: the warm ones, and the cold ones. */
const WARM = 5;
export const CLOAKS_OF: Record<Camp, readonly Cloak[]> = { rock: CLOAKS.slice(0, WARM), machine: CLOAKS.slice(WARM) };
export const campOf = (cloak: Cloak): Camp => (CLOAKS.indexOf(cloak) < WARM ? 'rock' : 'machine');
