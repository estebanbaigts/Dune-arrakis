/** What one calls out to the others without writing, in the order of the keys 1 to 8; what each says is in words.ts, what one hears of it in audio/Calls.ts. */
export const CALLS = ['come', 'follow', 'there', 'board', 'worm', 'still', 'yes', 'wait'] as const;
export type Call = (typeof CALLS)[number];
/** Those one answers by going to whoever calls: for a while one is shown where they are. */
export const GATHER: readonly (Call | null)[] = ['come', 'follow', 'wait'];
/** Letters one may write at once. */
export const LONGEST = 120;

/** Something said to the others: a call, or words of one's own; the place it is about. */
export interface Word {
  call: Call | null;
  text: string;
  at: [x: number, z: number] | null;
}
