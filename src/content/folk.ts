import type { Look } from './looks';

/** A place in the rock, metres: across, and deep (sietch/Walk.ts, own). */
export type Spot = readonly [across: number, deep: number];
/** What somebody does where they stop: they wait, they talk, they listen to their own thoughts on their heels, they bow there, they draw water. */
export type Does = 'waits' | 'talks' | 'rests' | 'prays' | 'draws';

/** One goes there, by these places; stays so many seconds, turned to that place, and does that. */
export interface Stop {
  at: Spot;
  by?: readonly Spot[];
  stays: number;
  faces: Spot;
  does: Does;
}

/** Someone who lives in the rock. Their day is their round, over and over: nothing but the hour says where they are in it. */
export interface Dweller {
  name: string;
  look: Pick<Look, 'who' | 'cloak'>;
  /** metres per second */
  pace: number;
  /** seconds: where in their round they were on the first day */
  since: number;
  round: readonly Stop[];
  /** they stand their ground, and keep an eye on whoever comes by */
  guards?: boolean;
  /** those who talk to one another have the same number */
  circle?: number;
  /** on a phone too */
  phone?: boolean;
  /** their voice, Hz */
  voice: number;
}

const BASIN: Spot = [-2, 138];
const COURT: Spot = [0, -8];
/** Through the great door: in on one side of the way, out on the other. */
const IN: readonly Spot[] = [[0.6, 50], [0.6, 92]];
const OUT: readonly Spot[] = [[-3, 92], [-3, 50]];
/** Round the pillars of the hall to the west side of the basin, and back. */
const WEST: readonly Spot[] = [[-3, 106], [-14, 119]];
const BACK: readonly Spot[] = [[-13, 117], [-5, 104]];

/** The people of the rock: the warm cloaks, those of its side. The first ones matter most. */
export const DWELLERS: readonly Dweller[] = [
  // ---- the great door
  { name: 'Orsane', look: { who: 'sentinel', cloak: 'natural' }, pace: 1.2, since: 0, guards: true, phone: true, voice: 118, round: [{ at: [-6.4, 46], stays: 200, faces: [-4, 0], does: 'waits' }, { at: [-8.4, 40], stays: 45, faces: [6, 4], does: 'waits' }] },
  { name: 'Tolmek', look: { who: 'sentinel', cloak: 'rust' }, pace: 1.2, since: 90, guards: true, voice: 104, round: [{ at: [5.2, 45], stays: 170, faces: [2, 0], does: 'waits' }, { at: [7.4, 39], stays: 60, faces: [-8, 4], does: 'waits' }] },
  // ---- the water
  {
    name: 'Imra', look: { who: 'bearer', cloak: 'ochre' }, pace: 1.45, since: 0, phone: true, voice: 205,
    round: [
      { at: [-18.8, 131], by: [...IN, ...WEST], stays: 16, faces: BASIN, does: 'draws' },
      { at: [-27, 8], by: [...BACK, ...OUT, [-4, 34], [-14, 14]], stays: 22, faces: [-34, 8], does: 'waits' },
      { at: [-15, -16], stays: 14, faces: [-12, -20], does: 'waits' },
    ],
  },
  {
    name: 'Sahel', look: { who: 'bearer', cloak: 'bone' }, pace: 1.35, since: 170, voice: 218,
    round: [
      { at: [-19, 126], by: [...IN, ...WEST], stays: 19, faces: BASIN, does: 'draws' },
      { at: [27, 4], by: [...BACK, ...OUT, [-2, 34], [10, 16]], stays: 24, faces: [34, 4], does: 'waits' },
      { at: [22, -14], stays: 12, faces: [16, -20], does: 'waits' },
    ],
  },
  // ---- the basin, and whoever is quiet beside it
  { name: 'Vaude', look: { who: 'elder', cloak: 'natural' }, pace: 0.9, since: 40, phone: true, voice: 96, round: [{ at: [6.5, 119.6], stays: 260, faces: BASIN, does: 'rests' }, { at: [4, 113], stays: 50, faces: BASIN, does: 'waits' }] },
  { name: 'Dhouma', look: { who: 'elder', cloak: 'wine' }, pace: 0.9, since: 0, voice: 172, round: [{ at: [18.5, 131], stays: 1e4, faces: BASIN, does: 'prays' }] },
  // ---- those who talk: in the court, in the hall
  { name: 'Kerane', look: { who: 'sentinel', cloak: 'ochre' }, pace: 1.3, since: 0, circle: 1, phone: true, voice: 124, round: [{ at: [13, -5.1], stays: 1e4, faces: [13, -6], does: 'talks' }] },
  { name: 'Nouhe', look: { who: 'bearer', cloak: 'wine' }, pace: 1.3, since: 0, circle: 1, phone: true, voice: 196, round: [{ at: [12.2, -6.5], stays: 1e4, faces: [13, -6], does: 'talks' }] },
  { name: 'Belsor', look: { who: 'elder', cloak: 'ochre' }, pace: 1.3, since: 0, circle: 1, voice: 110, round: [{ at: [13.8, -6.5], stays: 1e4, faces: [13, -6], does: 'talks' }] },
  { name: 'Taleb', look: { who: 'sentinel', cloak: 'wine' }, pace: 1.3, since: 0, circle: 2, voice: 116, round: [{ at: [-11.3, 106.5], stays: 1e4, faces: [-10.5, 106.5], does: 'talks' }] },
  { name: 'Ysolde', look: { who: 'bearer', cloak: 'natural' }, pace: 1.3, since: 0, circle: 2, voice: 210, round: [{ at: [-9.7, 106.7], stays: 1e4, faces: [-10.5, 106.5], does: 'talks' }] },
  // ---- those who go by
  {
    name: 'Adrar', look: { who: 'sentinel', cloak: 'bone' }, pace: 1.55, since: 60, phone: true, voice: 128,
    round: [
      { at: [14, 101], by: [...IN, [4, 98]], stays: 30, faces: [16, 103], does: 'waits' },
      { at: [31, 9], by: [[2, 98], ...OUT, [0, 34], [14, 18]], stays: 40, faces: COURT, does: 'waits' },
      { at: [-24, -18], by: [[24, -10], [14, -17], [0, -18]], stays: 26, faces: [-30, -20], does: 'rests' },
    ],
  },
  {
    name: 'Milou', look: { who: 'bearer', cloak: 'rust' }, pace: 1.5, since: 20, voice: 224,
    round: [
      { at: [-43, -150], by: [[-3, -30], [-3.5, -43], [-9, -58], [-14, -72], [-10, -88], [-4, -100], [-8, -112], [-20, -124], [-32, -136]], stays: 34, faces: [-52, -174], does: 'waits' },
      { at: [-6, -20], by: [[-32, -138], [-20, -126], [-9, -114], [-6, -100], [-11, -88], [-16, -72], [-11, -58], [-6, -43], [-4, -30]], stays: 28, faces: [6, -8], does: 'waits' },
    ],
  },
  { name: 'Ferhat', look: { who: 'elder', cloak: 'bone' }, pace: 1, since: 0, voice: 100, round: [{ at: [-31, -9], stays: 230, faces: COURT, does: 'rests' }, { at: [-22, -3], stays: 60, faces: [13, -6], does: 'waits' }] },
  // ---- the cleft
  { name: 'Skander', look: { who: 'elder', cloak: 'rust' }, pace: 1.1, since: 0, guards: true, voice: 107, round: [{ at: [-48.5, -160], stays: 180, faces: [-60, -195], does: 'waits' }, { at: [-41, -148], stays: 70, faces: [-54, -172], does: 'waits' }] },
];
