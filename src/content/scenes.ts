export interface SceneEntry {
  id: string;
  title: string;
  /** Where the scene starts along the scroll (0..1); null while it is being built. */
  at: number | null;
}

export const SCENES: readonly SceneEntry[] = [
  { id: 'arrival', title: 'Arrival', at: 0 },
  { id: 'endless-dunes', title: 'The endless dunes', at: 1 },
  { id: 'spice', title: 'The spice', at: null },
  { id: 'ornithopter', title: 'The ornithopter', at: null },
  { id: 'sandworm', title: 'The sandworm', at: null },
  { id: 'fremen', title: 'The Fremen', at: null },
  { id: 'atlas', title: 'The planet atlas', at: null },
  { id: 'desert-remains', title: 'The desert remains', at: null },
];

export const COPY = {
  name: 'Dune',
  signature: 'The desert is alive.',
  cue: 'Scroll to walk in',
  second: { title: 'The endless dunes', line: 'Nothing here stays still.' },
  notice: 'An unofficial tribute. The next scenes are being built.',
  soundOn: 'Sound on',
  soundOff: 'Sound off',
  noWebgl: 'This journey is drawn live in 3D, and this browser cannot do it. Open it in a recent version of Chrome, Safari, Firefox or Edge.',
  failed: 'Part of the desert did not arrive. Check your connection, then try again.',
  again: 'Try again',
} as const;
