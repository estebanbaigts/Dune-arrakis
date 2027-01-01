import * as THREE from 'three';
import type { Company } from '../company/Company';
import type { Harvester } from '../harvester/Harvester';
import type { Kind } from '../rides/Drive';
import type { Site } from '../sietch/Site';
import type { Pocket } from '../spice/Pocket';
import type { ShipKind } from '../ships/guns';
import { WALL } from '../weather/Tempest';
import type { Weather } from '../weather/Weather';
import type { Journey } from './Journey';

/** What one may want to go to: the spice that lies open, one's own craft, one's machines of the sand, the two ships, the harvester, the sietch, the others, a place one chose on the map. */
export type Sought = 'spice' | 'craft' | 'ride' | 'ship' | 'harvester' | 'sietch' | 'friend' | 'foe' | 'traitor' | 'spot';

/** One of them, where it is, metres; `id`: the same as long as it is the same one. */
export interface Place {
  id: string;
  kind: Sought;
  x: number;
  z: number;
  away: number;
  /** someone: the name they gave, and their place */
  who: { name: string; place: number } | null;
  /** a pocket of spice: grams left in it */
  left: number;
  /** a machine of the sand: which one */
  ride: Kind | null;
  /** the Enclume, or a ray that lies away from it */
  ship: ShipKind | null;
}

/** Where one goes, chosen on the map: one of the above, wherever it goes, or a place in the sand. */
export type Goal = { id: string } | { x: number; z: number };

export interface Places {
  me: { x: number; z: number; heading: number };
  /** one stands on one's own two feet, or walks */
  afoot: boolean;
  all: Place[];
  /** the one one goes to, if it can be seen now */
  goal: string | null;
  /** the sandstorm, if there is one: how far east its front is from north to south, metres; how deep it is, then how much it thins out behind that; 0..1, how much it has risen */
  storm: { front(z: number): number; deep: number; thins: number; risen: number } | null;
}

/** Where one of them is: its azimuth as the gaze has it (0 the north, a quarter turn the east), radians; metres. */
export interface Point {
  kind: Sought;
  ship: ShipKind | null;
  azimuth: number;
  away: number;
  /** one goes there */
  goal: boolean;
}

export interface Bearings {
  /** which way one looks, radians */
  heading: number;
  points: Point[];
}

/** What is asked of the desert. */
export interface There {
  harvester: Harvester | null;
  pocket: Pocket | null;
  site: Site | null;
  company: Company | null;
  /** where one chose to go */
  toward: Goal | null;
  weather: Weather;
}

/** The place one chose in the sand. */
export const SPOT = 'spot';
/** One's own craft closer than that, metres, is seen: it needs no mark. The nearest machine of the sand has one between these two, on foot. */
const SEEN = 25;
const RIDES = [6, 420] as const;
/** The Enclume is seen by itself from that close, metres; a ray one left somewhere is told of no farther than this. */
const SHIPS = { anvil: [45, 9000], ray: [6, 700] } as const;
/** The others farther than that, metres, are on the map and on the list only. */
const OTHERS = 1500;
/** On the sand that close to where one went, metres, one is there. */
const REACHED = 40;

const ahead = new THREE.Vector3();
const people = (kind: Sought) => kind === 'friend' || kind === 'foe' || kind === 'traitor';

const isAboard = ({ mode }: Journey) => mode === 'flying' || mode === 'ready' || mode === 'boarding' || mode === 'waking';

/** Everything one may go to, wherever it is. */
export function places(journey: Journey, camera: THREE.PerspectiveCamera, there: There): Places {
  const { harvester, pocket, site, company, toward: goal, weather: { tempest } } = there;
  const { report, walker, flight } = journey;
  camera.getWorldDirection(ahead);
  const aboard = isAboard(journey);
  const me = aboard ? flight.position : walker.position;
  const all: Place[] = [];
  const mark = (kind: Sought, { x, z }: { x: number; z: number }, id: string = kind, more: Partial<Place> = {}) => all.push({ id, kind, x, z, away: Math.hypot(x - me.x, z - me.z), who: null, left: 0, ride: null, ship: null, ...more });
  if (pocket?.open && pocket.left > 0) mark('spice', pocket.at, 'spice', { left: pocket.left });
  if (!aboard) mark('craft', flight.position);
  // the one one rides is where one is
  for (const { kind, ride } of journey.garage?.mounts.filter((m) => m !== journey.garage!.on) ?? []) mark('ride', ride.heart, `ride ${kind}`, { ride: kind });
  const { fleet } = journey;
  if (fleet && fleet.at !== fleet.haul) mark('ship', fleet.haul.at, 'ship anvil', { ship: 'anvil' });
  // on the deck of the Enclume they are where it is
  fleet?.skimmers.forEach((s, i) => s.on === null && s !== fleet.at && s.state === 'lies' && !fleet.convoy.taken(s) && mark('ship', s.at, `ship ray ${i}`, { ship: 'ray' }));
  // as long as neither is there, the report says nothing of how far it is
  if (harvester && report.works > 0) mark('harvester', harvester.heart);
  if (site?.on && report.rock > 0) mark('sietch', site.mouth);
  for (const one of company?.roll(journey, camera).slice(1) ?? [])
    if (one.at) mark(one.shame ? 'traitor' : one.friend ? 'friend' : 'foe', one.at, `one ${one.id}`, { who: { name: one.name, place: one.place }, away: one.away! });
  if (goal && 'x' in goal) mark('spot', goal, SPOT);
  const to = goal && ('x' in goal ? SPOT : goal.id);
  return { me: { x: me.x, z: me.z, heading: Math.atan2(ahead.x, -ahead.z) }, afoot: journey.mode === 'walking', all, goal: all.some((p) => p.id === to) ? to : null, storm: tempest.on ? { front: (z) => tempest.behind(0, z), deep: WALL.deep, thins: WALL.thins, risen: tempest.uniforms.uWall.value.y / WALL.high } : null };
}

/** For the compass: what is near enough to be told of, and where one goes. */
export function bearings({ me, afoot, all, goal }: Places): Bearings {
  const points: Point[] = [];
  const ride = afoot ? all.filter((p) => p.kind === 'ride').sort((a, b) => a.away - b.away)[0] : undefined;
  const told = ({ kind, away, id, ship }: Place) =>
    ship ? away > SHIPS[ship][0] && away < SHIPS[ship][1] : kind === 'ride' ? id === ride?.id && away > RIDES[0] && away < RIDES[1] : !((kind === 'craft' && away <= SEEN) || (people(kind) && away >= OTHERS));
  for (const p of all) if (p.id === goal || told(p)) points.push({ kind: p.kind, ship: p.ship, azimuth: Math.atan2(p.x - me.x, me.z - p.z), away: p.away, goal: p.id === goal });
  return { heading: me.heading, points };
}

/** One need not go there any more: one stands there, or it is no more. */
export function over(goal: Goal, { all }: Places, journey: Journey, company: Company | null) {
  const id = 'x' in goal ? SPOT : goal.id;
  const at = all.find((p) => p.id === id);
  if (at) return !people(at.kind) && at.away < REACHED && journey.mode !== 'flying';
  if (id.startsWith('one ')) return !company?.knows(Number(id.slice(4)));
  // one got on it; the harvester and the rock come back
  return id === 'spice' || id === 'craft' || id.startsWith('ride ') || id.startsWith('ship ');
}
