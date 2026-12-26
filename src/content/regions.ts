import type { Lang } from './words';

/** The seven regions of Ocrane one can see from space, as their files are named. */
export const REGIONS = ['erg', 'arena', 'spice', 'mesa', 'wall', 'gorges', 'pole'] as const;
export type Region = (typeof REGIONS)[number];

/** What each is called, and what one sees there. */
export const LANDS: Record<Lang, Record<Region, { name: string; about: string }>> = {
  en: {
    erg: { name: 'The Long Swell', about: 'Giant dunes in crescents, dark ground between them. This is where one arrives.' },
    arena: { name: 'The Maw’s Plain', about: 'A plain ringed with dunes. Every step is heard there.' },
    spice: { name: 'The Ember Fields', about: 'Long ridges of sand, and the ember caught between them. The harvester works there.' },
    mesa: { name: 'The Hollow Cliffs', about: 'Tables of rock, valleys full of sand. The Watchers live in one of them.' },
    wall: { name: 'The North Rampart', about: 'A barrier of rock cut by canyons. Nobody has crossed it yet.' },
    gorges: { name: 'The Twin Walls', about: 'Two cliffs face to face, sand up to their knees. Nobody has gone down there yet.' },
    pole: { name: 'The White Cap', about: 'Ice, and dunes that travel over it. Nobody has stayed there yet.' },
  },
  fr: {
    erg: { name: 'La Longue Houle', about: 'Des dunes géantes en croissants, un sol sombre entre elles. C’est là qu’on arrive.' },
    arena: { name: 'La Plaine du Gouffre', about: 'Une plaine cernée de dunes. Chaque pas s’y entend.' },
    spice: { name: 'Les Champs de braise', about: 'De longs cordons de sable, et la braise retenue entre eux. La moissonneuse y travaille.' },
    mesa: { name: 'Les Falaises du Creux', about: 'Des tables de roche, des vallées pleines de sable. Les Veilleurs habitent l’une d’elles.' },
    wall: { name: 'Le Rempart du nord', about: 'Une barrière de roche creusée de canyons. Personne ne l’a encore franchie.' },
    gorges: { name: 'Les Murs jumeaux', about: 'Deux parois face à face, du sable jusqu’aux genoux. Personne n’y est encore descendu.' },
    pole: { name: 'La Calotte blanche', about: 'De la glace, et des dunes qui voyagent dessus. Personne n’y est encore resté.' },
  },
};

/**
 * Where one lands in the desert of the game, on flat ground, metres east and south, and what one sees there behind the craft,
 * null: the harvester, wherever it works. 'home': where the craft waits for everyone. null: one only looks at the region from above.
 */
export const LANDINGS: Record<Region, { x: number; z: number; sees: readonly [x: number, z: number] | null } | 'home' | null> = {
  erg: 'home',
  arena: { x: -5200, z: -1800, sees: [-5210, -1801] },
  spice: { x: -1200, z: -2050, sees: null },
  mesa: { x: 225, z: -1475, sees: [720, -1620] },
  wall: null,
  gorges: null,
  pole: null,
};
