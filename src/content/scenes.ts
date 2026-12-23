import { Track } from '../experience/animation/track';

export interface SceneEntry {
  id: string;
  /** Its place along the journey, counted in scenes; null while it is being built. */
  at: number | null;
}

/** The names of the scenes are in words.ts, in the same order. */
export const SCENES: readonly SceneEntry[] = [
  { id: 'arrival', at: 0 },
  { id: 'endless-dunes', at: 1 },
  { id: 'ornithopter', at: 2 },
  { id: 'spice', at: null },
  { id: 'sandworm', at: null },
  { id: 'fremen', at: null },
  { id: 'atlas', at: null },
  { id: 'desert-remains', at: null },
];

/** Screens of scrolling, and the place they lead to. One lingers on the pass, where there is something to choose. */
const WALK = new Track([[0, 0], [7, 0.875], [8, 0.985], [9, 1.02], [14, 2]]);
/** Screens of scrolling from the first picture to the last. */
export const SCREENS = 14;

/** Where one is in the journey after this share of the scroll, 0..1. */
export const placeAt = (share: number) => WALK.at(share * SCREENS);

/** And the share of the scroll that leads there. */
export function shareAt(place: number) {
  let [low, high] = [0, SCREENS];
  for (let i = 0; i < 40; i++) {
    const m = (low + high) / 2;
    if (WALK.at(m) < place) low = m;
    else high = m;
  }
  return high / SCREENS;
}
