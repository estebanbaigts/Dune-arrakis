import * as THREE from 'three';
import type { Company } from '../company/Company';
import type { Harvester } from '../harvester/Harvester';
import type { Site } from '../sietch/Site';
import type { Pocket } from '../spice/Pocket';
import type { Journey } from './Journey';

/** What one may want to go to: the spice that lies open, one's own craft, the harvester, the sietch, the others. */
export type Sought = 'spice' | 'craft' | 'harvester' | 'sietch' | 'friend' | 'foe' | 'traitor';

/** Where one of them is: its azimuth as the gaze has it (0 the north, a quarter turn the east), radians; metres. */
export interface Point {
  kind: Sought;
  azimuth: number;
  away: number;
}

export interface Bearings {
  /** which way one looks, radians */
  heading: number;
  points: Point[];
}

/** One's own craft closer than that, metres, is seen: it needs no mark. */
const SEEN = 25;
/** The others farther than that, metres, are on the list only. */
const OTHERS = 1500;

const ahead = new THREE.Vector3();

export function bearings(journey: Journey, camera: THREE.PerspectiveCamera, there: { harvester: Harvester | null; pocket: Pocket | null; site: Site | null; company: Company | null }): Bearings {
  const { harvester, pocket, site, company } = there;
  const { mode, report, walker, flight } = journey;
  camera.getWorldDirection(ahead);
  const heading = Math.atan2(ahead.x, -ahead.z);
  const aboard = mode === 'flying' || mode === 'ready' || mode === 'boarding' || mode === 'waking';
  const me = aboard ? flight.position : walker.position;
  const points: Point[] = [];
  const mark = (kind: Sought, at: THREE.Vector3) => {
    const [x, z] = [at.x - me.x, at.z - me.z];
    points.push({ kind, azimuth: Math.atan2(x, -z), away: Math.hypot(x, z) });
  };
  if (pocket?.open && pocket.left > 0) mark('spice', pocket.at);
  if (!aboard && Math.hypot(flight.position.x - me.x, flight.position.z - me.z) > SEEN) mark('craft', flight.position);
  // as long as neither is there, the report says nothing of how far it is
  if (harvester && report.works > 0) mark('harvester', harvester.heart);
  if (site?.on && report.rock > 0) mark('sietch', site.mouth);
  for (const one of company?.roll(journey, camera).slice(1) ?? [])
    if (one.away !== null && one.away < OTHERS) points.push({ kind: one.shame ? 'traitor' : one.friend ? 'friend' : 'foe', azimuth: heading + one.turn, away: one.away });
  return { heading, points };
}
