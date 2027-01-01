/** What the weather can be over the desert. */
export const KINDS = ['clear', 'clouds', 'wind', 'overcast'] as const;
export type Kind = (typeof KINDS)[number];
/** What it does when it changes: the wind rises, or falls; clouds come, the sky closes, or opens again. */
export type Turn = 'rises' | 'falls' | 'gathers' | 'closes' | 'clears';
