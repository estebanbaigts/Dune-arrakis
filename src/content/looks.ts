import { CAMPS, type Camp } from './camps';

/** The three Fremen of Blender, as their files are named: what they carry, not who they are. */
export const WHO = ['sentinel', 'bearer', 'elder'] as const;
export type Who = (typeof WHO)[number];

/** The colour of a cloak, as it is on the screen; none: as Blender wove it, another for each of the three. */
export const CLOTHS = {
  natural: null,
  bone: '#cdbea5',
  ochre: '#c08a2c',
  rust: '#944220',
  wine: '#7d2127',
  plum: '#653873',
  indigo: '#2c4488',
  teal: '#1f7274',
  olive: '#565e33',
  soot: '#312e2d',
} as const;
export type Cloak = keyof typeof CLOTHS;
export const CLOAKS = Object.keys(CLOTHS) as Cloak[];
/** The cloth of each as Blender wove it: its colour, and how much of the light it gives back, 0..1. */
export const WOVEN: Record<Who, { colour: string; gives: number }> = {
  sentinel: { colour: '#6b5946', gives: 0.108 },
  bearer: { colour: '#a17b60', gives: 0.227 },
  elder: { colour: '#603024', gives: 0.048 },
};

/** What the others see of someone: which of the three, in a cloak of that colour, and which side they are on. */
export interface Look {
  who: Who;
  cloak: Cloak;
  camp: Camp;
}

/** Whoever says no side: it was told by the colour of the cloak, the first five on one side and the others on the other. */
const WARM = 5;
const byColour = (cloak: Cloak): Camp => (CLOAKS.indexOf(cloak) < WARM ? 'rock' : 'machine');

/** As it travels, and as it is kept. */
export const tellLook = ({ who, cloak, camp }: Look) => [WHO.indexOf(who), CLOAKS.indexOf(cloak), CAMPS.indexOf(camp)];
export function readLook(told: unknown): Look | null {
  if (!Array.isArray(told) || !told.every((n) => typeof n === 'number')) return null;
  const [who, cloak] = [WHO[told[0]], CLOAKS[told[1]]];
  return who && cloak ? { who, cloak, camp: CAMPS[told[2]] ?? byColour(cloak) } : null;
}

/** Whoever has not said what they look like: from one place to the next, nobody quite like another. */
const PLAIN = ['natural', 'indigo', 'rust', 'soot', 'bone', 'olive', 'wine', 'ochre'] as const;
export function plainLook(place: number): Look {
  const cloak = PLAIN[place % PLAIN.length];
  return { who: WHO[place % WHO.length], cloak, camp: byColour(cloak) };
}

const KEPT = 'arrakis-look';
const any = <T>(of: readonly T[]) => of[Math.floor(Math.random() * of.length)];

/** What one chose the last time; the first time, chance does: two friends rarely look the same. */
export function look(): Look {
  try {
    const kept = readLook(JSON.parse(localStorage.getItem(KEPT) ?? 'null'));
    if (kept) return kept;
  } catch {
    // nothing one can read
  }
  return { who: any(WHO), cloak: any(CLOAKS), camp: any(CAMPS) };
}

export function keepLook(look: Look) {
  try {
    localStorage.setItem(KEPT, JSON.stringify(tellLook(look)));
  } catch {
    // not remembered: it will be asked again
  }
}
