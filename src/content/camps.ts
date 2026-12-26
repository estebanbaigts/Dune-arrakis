/** Two sides want the spice. Those of the rock bring it to the basin of the sietch, those of the machine to the harvester. Each chooses theirs, whatever the colour of their cloak. */
export const CAMPS = ['rock', 'machine'] as const;
export type Camp = (typeof CAMPS)[number];

/** Grams of spice a side must bring to win; then it all begins again. */
export const GOAL = 2000;
