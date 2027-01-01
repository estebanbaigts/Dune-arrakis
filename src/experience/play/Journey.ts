import * as THREE from 'three';
import type { ArmKind } from '../arms/kinds';
import type { Arms } from '../arms/Arms';
import type { Camp } from '../../content/camps';
import type { Craft } from '../craft/Craft';
import { FULL } from '../craft/Startup';
import { wideness } from '../scenes/camera';
import { PLACE } from '../scenes/ornithopter';
import type { Harvester } from '../harvester/Harvester';
import type { Land } from '../world/Land';
import { nothing, type Wish } from './Controls';
import type { Storm } from '../particles/Storm';
import type { Gouffre } from '../gouffre/Gouffre';
import { Flight, towards } from './Flight';
import { Gather } from './Gather';
import type { Offer } from '../sietch/Hoist';
import type { Site } from '../sietch/Site';
import type { Folk } from '../folk/Folk';
import { NOTHING, type Ask, type Kind } from '../rides/Drive';
import type { Garage, Mount } from '../rides/Garage';
import type { Fleet } from '../ships/Fleet';
import type { ShipKind } from '../ships/guns';
import type { Ask as Helm, Haul, HaulState } from '../ships/Haul';
import type { SkimState, Skimmer } from '../ships/Skimmer';
import type { Pocket } from '../spice/Pocket';
import type { Turn } from '../../content/weather';
import type { Weather } from '../weather/Weather';
import type { Broadside, Guns } from './Guns';
import { BEARS, Harm } from './Harm';
import { engulfs, Hunt, type Prey, type Sign } from './Hunt';
import { Pilot } from './Pilot';
import type { Solids } from './Solids';
import { Tally } from './Tally';
import { Travel } from './Travel';
import { Tremor } from './Tremor';
import { EYES, Walker, type Obstacle } from './Walker';

const DEG = Math.PI / 180;
/** Nobody else leads any of the ships. */
/**
 * Where one is set down in front of the craft: how far from its nose one may be, and how far from its heart; in a
 * tall picture nearer its nose and farther away, to see all of it. Radians, metres.
 */
const STAND = { wide: { least: 36 * DEG, most: 50 * DEG, away: 15.2 }, tall: { least: 20 * DEG, most: 25 * DEG, away: 21 } };
/** how far towards the nose one looks then, radians */
const NOSE = 3 * DEG;
/** metres from the heart of the craft at which one can step aboard */
const REACH = 21.5;
/** the hull one cannot walk through: half its length and half its width */
const HULL = { long: 7.4, wide: 2.3 };
/** heights of its heart between which it leaves one room to walk under it, metres */
const OVERHEAD = [4, 6.8] as const;
/** seconds; and as many more for each radian the eye goes round the craft beyond a quarter of a turn */
const GLIDE = { board: 3.4, leave: 2.6, round: 0.5 };
/** one steps out on the side one looks to; looking farther aside than this, radians, on the side one sees */
const FLANK = 0.8;
/** where the score of the start-up is taken up again by a craft that has been awake before, seconds: its lamps are on, its wings unfold */
const SOONER = 3.6;
/** the camera goes round the craft that wakes up, between these two moments of the score */
const ROUND = [2.6, FULL - 0.4] as const;
/** share of the lean of the craft that the eye takes when its wings are locked */
const LEAN = 0.14;
/**
 * What the camera makes of a rush, all of it at most: degrees by which it opens, in a wide picture and in a tall one;
 * share of its way to the craft it makes up, so that the craft stays as large while the desert stretches; how far the
 * craft leaps ahead of it, seconds; how hard the air shakes it, radians, how much more for each weight the wings carry
 * beyond the first, and when they fold or open.
 */
const RUSH = { wide: 16, tall: 8, close: 0.32, leap: 0.2, shake: 0.0045, load: 0.35, jolt: 1.6 };
/** how far the sand that trembles shakes the eye, radians; one's own guns; a hit */
const QUAKE = 0.0035;
/** The same, in a sandstorm: in the air, and on the ground. */
const STORM = { wings: 0.011, feet: 0.0022 } as const;
const KICK = { guns: 0.0011, hit: 0.016 } as const;
/** the craft goes, and its guns point, that much above the middle of the picture, radians: there it hides nothing. On a machine it is as much as the eye looks down on it: its guns point at the horizon */
const RAISED = 0.06;
/**
 * What draws the eye on foot: how fast it follows, per second; which share of the height it looks up to, so that the desert
 * stays in the picture; closer than this, metres, it is over one's head and has no side; for how long it leaves alone
 * someone who looks elsewhere, seconds; how much wider the picture opens, degrees, in a wide one and in a tall one.
 */
const LURE = { speed: 1.3, held: 2.6, up: 0.56, above: 60, alone: [1.2, 2.6], wide: 16, tall: 10 } as const;
/**
 * On a machine of the sand. The eye: how far behind it, metres, and how much farther at its best speed; how high over it, and
 * over that for each metre behind; how much of a slope it leans with and how soon, per second; how fast it follows what the springs do; how far the machine leaps
 * ahead of it, seconds; how wide the picture is, degrees, in a wide one and in a tall one, and how much wider at its best speed.
 * How far under the horizon it looks as one gets on, radians. Its way there and back, seconds. How hard the machine turns
 * towards what one looks at, for each radian; how soon the gaze goes back over its nose once the keys turn it, per second.
 * One gets off once it goes no faster than that, metres per second; it brakes by itself until then. From this speed on one
 * feels it, all of it at the other one, metres per second, and how much.
 */
const RIDE = {
  back: { lame: 5.1, rafale: 6.5 }, more: 1.7, up: { lame: 1.15, rafale: 1.5 }, over: { lame: 0.12, rafale: 0.16 }, leans: 0.55, soon: 2.4, springs: 9, leap: 0.04, wide: [47, 15], tall: [60, 9], down: { lame: -0.16, rafale: -0.26 },
  glide: { on: 1.15, off: 0.95 }, turns: 1.8, home: 1.6, off: 1.4, rush: [13, 38], feels: 0.5, told: 40,
} as const;
/**
 * At the helm of a ship. The eye: how far behind it, metres, and how much farther at its best speed; how high over its middle
 * what it looks at is, and over that for each metre behind; how far the ship leaps ahead of it, seconds; how wide the picture
 * is, degrees, in a wide one and in a tall one, and how much wider at its best speed. How far under the horizon it looks at
 * first, radians, and how far over the middle of the picture one aims. How hard the ship turns towards what one looks at, for
 * each radian; its best speed, metres per second.
 */
const SAIL = {
  ray: { back: 12.5, more: 4.5, up: 1, over: 0.17, leap: 0.04, wide: [52, 17], tall: [64, 11], down: -0.08, raised: 0.08, turns: 1.7, top: 70 },
  anvil: { back: 100, more: 12, up: 26, over: 0.08, leap: 0, wide: [48, 3], tall: [62, 2], down: -0.14, raised: 0.12, turns: 1.4, top: 26 },
} as const;
/** The way to its helm and back, seconds; how soon the gaze goes back over its nose once the keys turn it, per second; from this speed on one feels it, all of it at the other one, metres per second, and how much. A shock that hard is felt whole, metres per second. */
const SAILS = { on: 1.35, off: 1, home: 1.4, rush: [24, 70], feels: 0.85, shock: 26 } as const;
/** A ray is heard under the sand as far up as that, less and less: metres. */
const HEARD = [8, 70] as const;
/** The lift of the Enclume: seconds until it is dark, until one is there, until it is light again. */
const LIFT = { dark: 0.32, there: 0.5, light: 0.95 } as const;
/** So near the Enclume, metres, one is told how to go up into it. */
const GANGWAY = 85;
/** share of its speed a craft that is being taken loses, per second */
const TAKEN = 1.7;
/**
 * One dies on foot: one's eye leaves one's body. In how long, seconds; how far it goes, metres, in a wide picture and in a
 * tall one, how high, how far aside, radians, and how fast it goes on turning, per second; what it looks at: so far ahead of
 * one's feet, so high, metres.
 */
const PARTS = { over: 1.3, away: [3.1, 4.4], high: 1.5, aside: 0.75, turns: 0.09, ahead: 0.8, up: 0.2 } as const;
/** The craft is brought down: how many times farther one sees it from as it falls, then as it burns on the sand, how soon, per second, and how much higher, metres. */
const DOWN = { falls: 1.3, lies: 1.7, soon: 1.4, high: 9 } as const;
/** One wakes up lying down: seconds until one begins to rise, until one stands; how low one's eyes were, metres, how far up one looked, and how far one's head leant, radians. */
const RISES = { from: 0.7, over: 2.9, low: 1.32, up: 0.5, leans: 0.42 } as const;
/** and is told where for so many seconds; no craft of anybody else stands nearer than that to where one's own would wait, metres */
const WAKES = { told: 9, room: 21 } as const;
/** The eye that is suddenly somewhere else gets there that fast, per second: thrown back, picked up, let down. */
const CATCH = 5.5;
/** One gets up from the spice: pushed so far, metres; the keys that walk held that far, 0..1; where one looks then, radians. */
const LEAVES = { pushed: 0.5, goes: 0.5, looks: -0.22, stands: -0.4 } as const;
/** How open the eye is over the grains, stops: in the sun, and how much more in the shade. */
const GRAINS = { sun: -0.25, shade: 0.9 } as const;
/** gaze, radians */
const LOOK = { low: -1.35, high: 1.35 };
const ORBIT = { low: -1.2, high: 0.62 };
/**
 * Looking around on board: how high the eye may look from under the craft, radians, once it has all the room it takes,
 * which comes between these heights over the sand, metres; how fast it comes back when one lets go, per second. Between
 * these angles from the way of the craft, radians, it becomes what one looks at: it no longer pulls away from the
 * camera but stays in the middle of the picture. Shares taken off then: from what a rush opens, from how much closer it
 * brings the camera, from how far that one stands above; and from the sand of the air, which would cross the picture as a
 * shower does when one looks from the side.
 */
const AROUND = { high: 1.2, from: 12, to: 40, back: 6, aside: [0.2, 1], open: 0.55, close: 0.25, above: 0.6, shower: 0.5 } as const;

export type Mode = 'arriving' | 'walking' | 'boarding' | 'waking' | 'ready' | 'flying' | 'leaving' | 'kneeling' | 'riding' | 'sailing';

/** What the Enclume and its rays offer whoever stands there. */
export type Boards = 'ray' | 'helm' | 'up' | 'down' | null;

/** What the interface and the sound need to know. */
export interface Report {
  mode: Mode;
  /** km/h, metres over the sand */
  speed: number;
  height: number;
  /** which machine of the sand one is close enough to get on; which one one rides; how many times one got on */
  mounts: Kind | null;
  saddle: Kind | null;
  ridden: number;
  /** one of them is there, not far */
  rideable: boolean;
  /** what one can do where one stands: get into a ray, take the helm of the Enclume, its lift up or down; whose helm one holds, and what that ship does; how many times one took one; it stings as soon as one wants */
  boards: Boards;
  helm: ShipKind | null;
  sails: HaulState | SkimState | null;
  helms: number;
  /** seconds one has held the helm of such a ship so far; the ray would come down on the Enclume from here; one lies in the ray one flew */
  sailed: number;
  berths: boolean;
  wrecked: boolean;
  /** how far the Enclume stands, metres, 0: nowhere; where it is from the gaze, radians */
  stands: number;
  standward: number;
  /** where one stands on the Enclume; it flies */
  lies: 'deck' | 'hold' | 'way' | null;
  /** its gangway is down, close by */
  ramp: boolean;
  aloft: boolean;
  /** close enough to the craft to step aboard, and how far it is, metres; where it is from the gaze, radians */
  near: boolean;
  away: number;
  bearing: number;
  /** it was called, and is on its way */
  coming: boolean;
  /** may one step out now? */
  landed: boolean;
  /** on its way down to the sand, by itself */
  landing: boolean;
  /** wings locked; asked to lock them, and not yet able to; how many times the visitor changed by hand */
  gliding: boolean;
  pending: boolean;
  asks: number;
  /** on foot, one goes as the wind does, and nothing below hears it; how many times one began to */
  soft: boolean;
  softs: number;
  /** its jets burn; how many times the visitor lit them */
  jets: boolean;
  fires: number;
  /** one only looks around, and the craft keeps to its way; how many times one did */
  looking: boolean;
  looks: number;
  /** how many dives so far */
  dives: number;
  /** what the noise one makes wakes under the sand, and on which side of the picture it is; in the picture: 0 */
  stirs: Sign;
  whence: -1 | 0 | 1;
  /** seconds of the start-up score */
  score: number;
  /** how many shots so far; the guns are too hot; seconds for which they refuse to shoot */
  shots: number;
  hot: boolean;
  blocked: number;
  /** 0..1: how much of the craft is broken; it was brought down, and seconds on the sand before it can leave */
  hurt: number;
  down: boolean;
  mends: number;
  /** hits the craft one is in can still take, or oneself out of it; null: nobody shoots at one yet */
  bears: { of: 'craft' | 'body'; left: number } | null;
  /** someone shot one, on foot: it is dark */
  felled: 'foot' | 'craft' | null;
  /** one has just opened one's eyes again: in the sietch, or where one began */
  woke: 'hollow' | 'start' | null;
  /** how far the harvester is, metres, 0: nowhere; where it is from the gaze, radians; one has been to it; seconds one has flown so far */
  works: number;
  whither: number;
  found: boolean;
  /** the same for the sietch */
  rock: number;
  rockward: number;
  rested: boolean;
  flown: number;
  /** one is between the walls of the sietch; what one may do to its great door */
  home: boolean;
  door: 'opens' | 'shuts' | Offer | null;
  /** one is on the place high in its rock where craft land; in the lift of its court; how far that place is, metres, where it is from the gaze, radians; one is on its open side; one has landed there */
  deck: boolean;
  rides: boolean;
  shelf: number;
  shelfward: number;
  opens: boolean;
  perched: boolean;
  /** grams of spice one carries; taken since one knelt; what there is at one's feet: null, nothing worth kneeling for, 0, one took it all; how many times one knelt */
  spice: number;
  got: number;
  rich: number | null;
  spent: boolean;
  kneels: number;
  /** one sees the grains; grams in one's hand */
  closer: boolean;
  cup: number;
  /** grams there are aboard; those one has just put there, and those the Gouffre has just taken, 0: none for a while */
  stored: number;
  /** whose side one is on; how far the place is where it wants the spice, metres, 0: not there yet, and where it is from the gaze, radians; one may give it there now; grams one has just given */
  camp: Camp;
  brings: number;
  toward: number;
  gives: boolean;
  given: number;
  /** grams each side has brought so far; the one that has just won */
  scores: readonly [rock: number, machine: number];
  won: Camp | null;
  stowed: number;
  eaten: number;
  burnt: number;
  /** a pocket of spice that burst open: how far, metres, 0: there is none; where from the gaze, radians; it has just burst; one is on it; grams left in it; seconds for which one has been told of it */
  pocket: number;
  whereto: number;
  bursts: boolean;
  onit: boolean;
  left: number;
  told: number;
  /** the weather has just begun to change */
  turns: Turn | null;
  /** the arm one carries: it is there to be drawn; which one, in one's hands or not; how many rounds are left in it; one loads it; it stays on one's back here */
  arms: boolean;
  armed: ArmKind | null;
  rounds: number;
  loads: boolean;
  aims: boolean;
  peace: boolean;
  /** how many times one drew it, changed it, loaded it, aimed; shot */
  drill: { draws: number; swaps: number; loads: number; aims: number };
  volley: number;
}

/** The sand that turns takes one along no faster than that, metres per second. The arm holds one so high over one's feet, metres. */
const DRAGS = 11;
const HELD = 1.1;
/** One who came so close to the harvester has found it; so close, the Gouffre makes its beacons turn, metres. */
const FOUND = 700;
const ALARM = 3200;
/** A key pressed this long too early, seconds, counts as soon as it can: stepping out just before the legs touch the sand. */
const EARLY = 0.5;
/** A floor at least so high over the sand is another floor, metres. */
const RAISED_BY = 1.2;
/** One does not see something appear farther than that, metres, or so far from what one looks at, radians. */
const ELSEWHERE = { far: 500, turned: 1.9 } as const;
/** On stone, or between walls of it, nothing below hears anybody: as if they were that high, metres. */
const STONE = 400;
/** Seconds for which a pocket of spice has just burst; for which one says that one has put spice aboard, or lost it. How far its burst is felt, metres, and how soon that is over, seconds. */
const NEWS = { bursts: 45, stowed: 7, won: 14 } as const;
/** One who steps out so near the place where one's side wants the spice takes it along: the sietch, the harvester; so near the iron of the machine one can throw it in: metres (behind it and under it, none is nearer than five to seven). Less than so many grams is nothing. */
const HOME = { rock: 430, machine: 170, reach: 7 } as const;
const LEAST = 0.5;
const SHOCK = { far: 420, over: 1.6 } as const;
/** Stops the eye opens by when it sees nothing but shade, and closes by in front of sand lit from behind one's back. */
const DARK = 1.15;
const GLARE = 0.3;
const WITHIN = -0.42;
/** the same in the hold of the Enclume, by day and by night */
const HOLD = -0.7;
/** Where it looks to know it: place in the picture (-1..1), weight. */
const GLANCES: [number, number, number][] = [
  [0, 0, 0.2], [-0.45, 0.1, 0.12], [0.45, 0.1, 0.12], [0, -0.45, 0.2], [-0.5, -0.5, 0.12], [0.5, -0.5, 0.12], [0, 0.4, 0.06], [0, -0.85, 0.06],
];

const UP = new THREE.Vector3(0, 1, 0);
const STRAIGHT = new THREE.Quaternion();
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * t * (t * (6 * t - 15) + 10);
};
const wrap = (a: number) => towards(0, a);
/** The air that shakes the camera: -1..1, never twice the same way. `i`: which of its three turns. */
const tremble = (t: number, i: number) =>
  (0.45 * Math.sin((57 + 11 * i) * t) + 0.35 * Math.sin((83 - 9 * i) * t + 2 * i) + 0.3 * Math.sin((31 + 5 * i) * t + i)) * (0.7 + 0.3 * Math.sin(5.3 * t + 2.1 * i));
/** Angle of the picture on foot, degrees, from its top to its bottom. */
const sight = (aspect: number) => (aspect > 1 ? 47 : 62);

/**
 * The visitor on their own: on foot, then at the controls. Holds where they
 * are, what they look at and where the camera is; draws nothing.
 */
export class Journey {
  mode: Mode = 'arriving';
  /** on foot, one goes as the wind does (Walker.ts): slowly, and nothing below hears it */
  soft = false;
  readonly walker: Walker;
  readonly flight: Flight;
  /** brings the craft back to a visitor who calls it */
  readonly pilot: Pilot;
  /** the noise one makes in the sand, and what hears it, once it is there */
  readonly tremor = new Tremor();
  hunt: Hunt | null = null;
  machine: Harvester | null = null;
  /** the two machines of the sand one may ride, once they are there */
  garage: Garage | null = null;
  /** the Enclume and its rays */
  fleet: Fleet | null = null;
  /** what the craft shoots with, once it is there; what the bolts of the others do */
  guns: Guns | null = null;
  readonly harm = new Harm();
  /** what one shoots with on foot, once it is there (arms/Arms.ts) */
  arms: Arms | null = null;
  /** the spice one takes with one's hands; a pocket of it that bursts open, once it is known where */
  /** the craft of the others, for whoever walks */
  hulls: ((near: Readonly<THREE.Vector3>, long: number, wide: number) => Obstacle[]) | null = null;
  /** where the others are; is one of them, or their craft, that close to there, metres */
  spread: (() => Iterable<Readonly<THREE.Vector3>>) | null = null;
  crowds: ((x: number, z: number, far: number) => boolean) | null = null;
  readonly gather = new Gather();
  /** what each side has brought home */
  readonly tally = new Tally();
  /** seconds since one brought some, and how much; since one side won */
  private readonly brought = { grams: 0, since: Infinity, won: Infinity };
  onGive: ((grams: number) => void) | null = null;
  /** 0..1: how much of the sun the clouds let through right here */
  open = 1;
  /** the weather, once it is known */
  weather: Weather | null = null;
  pocket: Pocket | null = null;
  private tellsOf = -1;
  readonly report: Report = { mode: 'arriving', speed: 0, height: 0, mounts: null, saddle: null, ridden: 0, rideable: false, boards: null, ramp: false, helm: null, sails: null, helms: 0, sailed: 0, berths: false, wrecked: false, stands: 0, standward: 0, lies: null, aloft: false, near: false, away: 0, bearing: 0, coming: false, landed: true, landing: false, gliding: false, pending: false, asks: 0, soft: false, softs: 0, jets: false, fires: 0, looking: false, looks: 0, dives: 0, stirs: 'nothing', whence: 0, score: 0, shots: 0, hot: false, blocked: 0, hurt: 0, down: false, mends: 0, bears: null, felled: null, woke: null, works: 0, whither: 0, found: false, rock: 0, rockward: 0, rested: false, deck: false, rides: false, shelf: 0, shelfward: 0, opens: false, perched: false, flown: 0, home: false, door: null, spice: 0, got: 0, rich: null, spent: false, kneels: 0, closer: false, cup: 0, stored: 0, camp: 'rock', brings: 0, toward: 0, gives: false, given: 0, scores: [0, 0], won: null, stowed: 0, eaten: 0, burnt: 0, pocket: 0, whereto: 0, bursts: false, onit: false, left: 0, told: 0, turns: null, arms: false, armed: null, rounds: 0, loads: false, aims: false, peace: false, drill: { draws: 0, swaps: 0, loads: 0, aims: 0 }, volley: 0 };
  /** direction of the gaze, which leads the craft: azimuth, 0 the north, a quarter turn the east; height; radians */
  azimuth = 0;
  pitch = 0;
  /** looking around on board: how far the eye turns away from that direction, radians, and how fast it comes back to it */
  readonly aside = { azimuth: 0, pitch: 0, turn: 0, tilt: 0 };
  /** degrees, from the top of the picture to the bottom */
  fov = 50;
  /** the same on foot, without the arm at one's eye */
  private wide = 50;
  private looked = false;
  /** where the muzzle of the arm in one's hands is */
  muzzle: (() => THREE.Vector3 | null) | null = null;
  /** stops added to the light of the day */
  iris = -1;
  /** 0..1: how much the sun dazzles; the moon does not */
  glare = 1;
  /** where the sun stands */
  readonly sun = new THREE.Vector3(0, 0.1, -1);
  /** the visitor asked their machine to move less: the horizon stays level */
  calm = false;
  /** where the craft waits for one: with others in the desert, each has a place of their own */
  place: Readonly<{ x: number; z: number; heading: number }> = PLACE;
  onMode: ((mode: Mode) => void) | null = null;
  /** its arm holds one; where one was when it did */
  private held = false;
  private readonly snatched = new THREE.Vector3();
  private readonly u = new THREE.Vector2();
  /** one has pushed the great door of the sietch: it opens, or shuts */
  onDoor: ((opens: boolean) => void) | null = null;

  readonly eye = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  readonly travel: Travel;
  /** the camera on its way from one place around the craft, or a machine of the sand, to another: around that point; `turn`: how far it looked away from the craft; `swing`: how far it goes round it, radians */
  private pivot: Readonly<THREE.Vector3>;
  private readonly glide = { eye: new THREE.Vector3(), turn: new THREE.Quaternion(), fov: 50, t: 0, time: 1, high: 0, swing: 0 };
  /** the camera shows the craft waking up, until the visitor looks around themselves */
  private guided = true;
  private clock = 0;
  private woken = false;
  /** it has already shown how it wakes up */
  private known = false;
  private distance = 1;
  /** how far the eye leans to the right, radians */
  private lean = 0;
  /** how many times farther one sees it from as it falls */
  private back = 1;
  /** share of the way behind the craft that no stone takes */
  private reach = 1;
  /** 0..1: how much one looks across the way of the craft, instead of along it */
  private across = 0;
  private readonly lag = new THREE.Vector3();
  /** the speed of the craft the camera has made its own, metres per second */
  private readonly caught = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Quaternion();
  private readonly m = new THREE.Matrix4();
  private readonly e = new THREE.Euler();
  /** seconds for which the last request, to board or to step out, still holds */
  private asked = 0;
  /** seconds since the visitor last turned their eyes themselves */
  private gazed = 0;
  /** how far the eye still is from where it should be */
  private readonly late = new THREE.Vector3();
  private readonly prey: Prey = { at: new THREE.Vector3(), high: 0, walks: false, azimuth: 0, going: new THREE.Vector3() };
  /** where one stood as one knelt */
  private readonly knelt = new THREE.Vector2();
  /** the keys that walk were let go since: pressed again, one gets up */
  private still = false;
  private readonly hull: Obstacle = { x: 0, z: 0, heading: 0, ...HULL };

  constructor(craft: Craft, private readonly land: Land, readonly solids: Solids) {
    this.walker = new Walker(land, solids);
    this.flight = new Flight(craft, land, solids);
    this.pivot = this.flight.position;
    this.pilot = new Pilot(this.flight, land, solids);
    this.travel = new Travel(land);
    this.home();
    this.tally.onWin = (camp) => {
      this.brought.won = 0;
      this.onWon?.(camp);
    };
  }
  onWon: ((camp: Camp) => void) | null = null;

  /** The rock the Fremen live in is there: one walks in it. */
  enter(site: Site) {
    this.site = site;
    const was = this.walker.walls;
    this.walker.walls = (x, z, y) => site.wall(x, z, y) ?? was?.(x, z, y) ?? null;
  }
  site: Site | null = null;
  /** those who live in it: the sound asks for them */
  folk: Folk | null = null;

  /** How high over the sand one stands, metres, on a floor up there; 0: on the sand, or nearly. */
  get raised() {
    const { x, y, z } = this.walker.position;
    const high = y - this.land.height(x, z);
    return high > RAISED_BY ? high : 0;
  }

  /** Something lives under the sand from now on. */
  haunt(gouffre: Gouffre, storm: Storm) {
    this.hunt = new Hunt(this.tremor, gouffre, storm, this.land, this.solids, this.flight.position, this.sun, this.calm);
  }

  /** What digs the spice is there: one bumps into it, and may be told where it is. */
  async meet(machine: Harvester) {
    await this.solids.meet(machine);
    this.machine = machine;
  }

  /** One does not see what stands beside the craft on its flat. */
  get elsewhere() {
    return this.unseen(this.place);
  }
  /** Nor what stands there: it is behind one, or farther than that, metres. */
  unseen({ x, z }: Readonly<{ x: number; z: number }>, far: number = ELSEWHERE.far) {
    const { eye } = this;
    const [dx, dz] = [x - eye.x, z - eye.z];
    return Math.hypot(dx, dz) > far || Math.abs(towards(this.azimuth + this.aside.azimuth, Math.atan2(dx, -dz))) > ELSEWHERE.turned;
  }

  /** The two machines of the sand are there: they wait beside the craft. */
  supply(garage: Garage) {
    this.garage = garage;
    garage.shut = (at) => this.site?.holds(at) ?? false;
    const { position: f, heading } = this.flight;
    const p = this.walker.position;
    garage.park(this.place, this.place.heading, Math.sign(towards(heading, Math.atan2(p.x - f.x, f.z - p.z))) || 1);
  }

  /** The Enclume stands in the desert from now on, with the two rays on its deck. */
  command(fleet: Fleet) {
    this.fleet = fleet;
    this.solids.hauls = true;
    const { haul } = fleet;
    this.land.deck = (x, z, from) => haul.floor(x, z, from);
    const rock = this.walker.walls;
    this.walker.walls = (x, z, y) => haul.walls(x, z, y) ?? rock?.(x, z, y) ?? null;
    // it comes down on nobody, nor on their craft
    haul.busy = (x, z) => {
      const { position: f, grounded } = this.flight;
      const p = this.walker.position;
      return (grounded && Math.hypot(f.x - x, f.z - z) < 46) || (this.fleet!.at !== haul && !haul.holds(p) && Math.hypot(p.x - x, p.z - z) < 30) || (this.crowds?.(x, z, 40) ?? false);
    };
    for (const s of fleet.skimmers) s.onBreak = () => fleet.at === s && this.wreck(s);
    fleet.convoy.onLost = () => this.yields();
  }

  /** The craft has guns from now on. */
  arm(guns: Guns) {
    this.guns = guns;
    guns.onNoise = (at, loud) => this.tremor.shot(at, null, loud);
  }

  /** One may carry an arm on foot from now on. */
  bear(arms: Arms) {
    this.arms = arms;
    arms.ready = true;
    arms.onNoise = (loud) => this.tremor.shot(this.walker.position, 0, loud);
  }

  /** How the picture is turned. */
  get turned() {
    return this.turn;
  }

  /** So many bolts of someone else hit the craft, or oneself. */
  hit(craft: number, body: number, by: number) {
    const { harm, flight, guns, hunt } = this;
    if (this.mode === 'arriving' || hunt?.takes) return;
    if (this.mode === 'sailing') {
      const { at } = this.fleet!;
      if (at?.kind === 'ray') {
        // it is what they aim at
        if (harm.hole(craft + body, by)) this.wreck(at);
        return void guns?.wound(at.ray.group, this.moves_);
      }
      // behind the iron of the Enclume one feels nothing
      body = 0;
      if (!craft) return;
    }
    const on = harm.hurt;
    const { falls } = harm;
    const out = harm.hit(craft, this.outside ? body : 0, by);
    if (harm.falls > falls) this.gather.drop(out);
    if (out) harm.fall();
    if (harm.hurt === on && !harm.down) return;
    flight.knock(Math.random() < 0.5 ? -1 : 1);
    guns?.wound(flight.craft.group, flight.velocity);
  }

  /** One is not in the craft. */
  private get outside() {
    return this.mode === 'walking' || this.mode === 'leaving' || this.mode === 'kneeling' || this.mode === 'riding' || this.mode === 'sailing';
  }

  /** All as the guided visit shows it. */
  home() {
    this.harm.rest();
    this.guns?.rest();
    this.arms?.rest();
    this.tremor.rest();
    this.hunt?.rest();
    this.gather.rest(true);
    this.late.set(0, 0, 0);
    this.place = PLACE;
    this.fleet?.home();
    this.park();
  }

  /** The craft back on its flat, asleep. */
  private park() {
    this.pilot.rest();
    this.flight.park(this.place.x, this.place.z, this.place.heading);
    this.woken = false;
    this.asked = 0;
  }

  /** The craft must be put somewhere else than where the visit shows it. */
  get moves() {
    return this.place !== PLACE;
  }

  /** What the walker will see first, coming from this camera. */
  preview(camera: THREE.PerspectiveCamera) {
    this.stand(camera);
    const w = this.walker.position;
    camera.position.set(w.x, w.y + EYES, w.z);
    camera.lookAt(this.flight.position);
    camera.updateMatrixWorld(true);
  }

  /** From where the guided visit left the camera, down to the sand; `iris`: how open the eye was. */
  begin(camera: THREE.PerspectiveCamera, iris: number) {
    this.solids.place();
    if (this.moves) this.park();
    this.stand(camera);
    this.behold();
    this.iris = iris;
    this.travel.begin(camera, this.walker.position, this.flight.position);
    this.eye.copy(camera.position);
    this.turn.copy(camera.quaternion);
    this.fov = camera.fov;
    this.glide.t = this.glide.time; // the camera is on its way to nowhere else
    this.go('arriving');
  }

  /** There at once: for those who asked their machine to move less. */
  hurry() {
    this.travel.finish();
  }

  /** Whoever died opens their eyes under the vault of the sietch, up there, their craft ahead of them; if there is no room, or no sietch, in front of the craft, back on its flat. */
  private wake(aspect: number) {
    this.harm.wake();
    this.gather.rest(true);
    this.soft = false;
    if (this.fleet) this.fleet.at = null;
    this.hop.to = null;
    const { site } = this;
    const haven = site?.on && !this.hulls?.(site.haven.craft, HULL.long, HULL.wide).some((o) => Math.hypot(o.x - site.haven.craft.x, o.z - site.haven.craft.z) < WAKES.room) ? site.haven : null;
    if (haven) {
      const { one, craft, heading } = haven;
      this.pilot.rest();
      this.asked = 0;
      this.flight.park(craft.x, craft.z, heading, craft.y);
      this.walker.place(one.x, one.z, one.y);
      [this.azimuth, this.pitch] = [heading, 0];
      // out there, in front of the cleft
      const { mouth, gate } = site!;
      if (!this.garage?.settle(mouth, Math.atan2(mouth.x - gate.x, gate.z - mouth.z), this.hulls?.(mouth, HULL.long, HULL.wide) ?? [])) this.garage?.home();
    } else {
      this.park();
      const { position: f, heading } = this.flight;
      const a = heading + STAND.wide.most;
      this.stand({ position: this.v.set(f.x + Math.sin(a), f.y, f.z - Math.cos(a)), aspect });
      this.behold();
    }
    [this.where, this.awake] = [haven ? 'hollow' : 'start', 0];
    this.back = 1;
    this.woken = true; // the craft remembers how it is done
    this.face();
    this.looked = false;
    this.fov = sight(aspect);
    this.glide.t = this.glide.time;
    this.late.set(0, 0, 0);
    this.look(0, nothing(), aspect);
    if (this.mode !== 'walking') this.go('walking');
  }

  /** where one opened one's eyes the last time, and seconds since */
  private where: 'hollow' | 'start' = 'start';
  private awake = Infinity;

  /** One dies on foot, and sees oneself fall. */
  get parts() {
    const { harm, calm } = this;
    return harm.out !== null && harm.fate === 'foot' && !calm;
  }

  /** One has just opened one's eyes, and is not on one's feet yet. */
  get rises() {
    return !this.calm && this.awake < RISES.over;
  }

  /** The walker looks at the craft. */
  private behold() {
    const [f, w] = [this.flight.position, this.walker.position];
    // the nose is nearer than the tail, and takes more room: one looks a little towards it
    const there = Math.atan2(f.x - w.x, w.z - f.z);
    this.azimuth = wrap(there + Math.sign(towards(this.flight.heading, there + Math.PI)) * NOSE);
    this.pitch = 2 * DEG;
  }

  /** In front of the craft, most often on the side one comes from. */
  private stand({ position: p, aspect }: { position: THREE.Vector3; aspect: number }) {
    const { position: f, heading } = this.flight;
    const k = wideness(aspect);
    const mix = (w: number, t: number) => t + (w - t) * k;
    const { wide, tall } = STAND;
    const off = towards(heading, Math.atan2(p.x - f.x, f.z - p.z));
    // in a tall picture the sun is never beside the craft: always to its lit side, round the nose if need be
    const side = k < 0.5 ? 1 : Math.sign(off);
    const a = heading + side * Math.min(Math.max(Math.abs(off), mix(wide.least, tall.least)), mix(wide.most, tall.most));
    const d = mix(wide.away, tall.away);
    this.walker.place(f.x + Math.sin(a) * d, f.z - Math.cos(a) * d);
    this.garage?.park(f, heading, side);
  }

  private go(mode: Mode) {
    this.mode = this.report.mode = mode;
    if (mode !== 'walking' && mode !== 'kneeling') this.soft = false;
    this.onMode?.(mode);
  }

  /** The camera leaves where it is for wherever it should be `time` seconds later: at x, z, or close to it. For those who asked for less movement, it is there at once. */
  private start(time: number, high: number, x: number, z: number, round_: Readonly<THREE.Vector3> = this.flight.position) {
    const { eye } = this;
    const f = (this.pivot = round_);
    const round = Math.abs(towards(Math.atan2(eye.x - f.x, f.z - eye.z), Math.atan2(x - f.x, f.z - z)));
    this.glide.eye.copy(this.eye);
    this.m.lookAt(this.eye, f, UP);
    this.glide.turn.setFromRotationMatrix(this.m).invert().multiply(this.turn);
    this.glide.fov = this.fov;
    this.glide.t = 0;
    this.glide.time = this.calm ? 0 : time + GLIDE.round * Math.max(round - Math.PI / 2, 0);
    this.glide.high = high;
    this.glide.swing = 0;
  }

  step(dt: number, wish: Wish, aspect: number) {
    const { flight, walker, glide, hunt, harm, guns, gather, arms } = this;
    const aboard = this.mode === 'boarding' || this.mode === 'waking' || this.mode === 'ready' || this.mode === 'flying';
    if (this.mode === 'riding' && (hunt?.takes || harm.out !== null)) this.thrown();
    if (this.mode === 'sailing' && hunt?.takes) this.torn();
    const riding = this.mode === 'riding';
    const sailing = this.mode === 'sailing';
    if (hunt?.takes) {
      // nothing one does helps any more, but one may look
      wish = { ...nothing(), turn: wish.turn, tilt: wish.tilt };
      if (aboard) flight.slow(Math.exp(-TAKEN * dt));
    }
    if (harm.out !== null || this.rises) {
      // what one asks for while getting up is done as soon as one stands
      const asks = this.rises && (wish.act || this.asked > 0);
      wish = { ...nothing(), turn: wish.turn, tilt: wish.tilt };
      this.asked = asks ? EARLY + dt : 0;
    }
    harm.calm = this.calm;
    flight.broken = harm.down;
    // ---- the gaze; on the way to the craft it is handed over little by little; on board one may look around without leading
    const around = (aboard || riding || sailing) && wish.look;
    if ((wish.turn || wish.tilt) && !around) this.guided = false;
    const mine = around || this.mode === 'kneeling' ? 0 : this.mode === 'arriving' ? this.travel.given : 1;
    if (arms && this.mode === 'walking') {
      // through a glass everything goes by faster: the gaze turns that much more slowly; each shot throws it
      wish = arms.steady({ ...wish, turn: wish.turn / arms.zoom, tilt: wish.tilt / arms.zoom });
      this.azimuth += arms.thrown.turn;
      this.pitch += arms.thrown.tilt;
      arms.thrown.turn = arms.thrown.tilt = 0;
    }
    this.azimuth = wrap(this.azimuth + wish.turn * mine);
    const [low, high] = aboard || riding || sailing ? [ORBIT.low, ORBIT.high] : [LOOK.low, LOOK.high];
    this.pitch = Math.min(Math.max(this.pitch + wish.tilt * mine, low), high);
    this.glance(dt, aboard && hunt?.takes && !this.calm ? this.drawn(dt, hunt.lure, wish) : around ? wish : null);
    this.distance = Math.min(Math.max(this.distance * Math.exp(0.08 * wish.zoom), 0.55), 2.4);

    // ---- who moves
    const free = this.mode === 'flying' || this.mode === 'ready';
    if (aboard) {
      flight.step(dt, free ? wish : null, { azimuth: this.azimuth, pitch: this.pitch + RAISED });
      this.azimuth = wrap(this.azimuth + flight.led); // where the keys turn the craft, the gaze goes along
    } else flight.step(dt, this.pilot.step(dt, walker.position), this.pilot.gaze);
    if (this.mode === 'walking' || this.mode === 'kneeling') {
      if (wish.land) this.report.softs += Number((this.soft = !this.soft));
      else if (wish.fast && this.mode === 'walking') this.soft = false; // whoever runs is heard
    }
    gather.scoop.soft = this.soft;
    if (riding) this.drive(dt, wish);
    else this.garage?.step(dt, NOTHING, aboard ? flight.position : walker.position, [], hunt !== null && hunt.deed !== 'away');
    if (this.fleet) this.embark(dt, wish);
    if (this.mode === 'walking') walker.step(dt, wish, this.azimuth, this.calm, this.soft, this.blows);
    else if (this.mode === 'kneeling') walker.step(dt, nothing(), this.azimuth, true, this.soft);
    if (hunt) this.swept(dt, hunt, aboard);
    this.lift(dt);
    const f = flight.position;
    const over = 1 - THREE.MathUtils.smoothstep(flight.height, ...OVERHEAD); // it may come down over one's head: it pushes one aside, gently
    Object.assign(this.hull, { x: f.x, z: f.z, heading: flight.heading, long: HULL.long * over, wide: HULL.wide * over });
    walker.obstacles = [...(over > 0 ? [this.hull] : []), ...(this.hulls?.(walker.position, HULL.long, HULL.wide) ?? []), ...(this.garage?.obstacles() ?? []), ...(this.fleet?.obstacles(walker.position) ?? [])];
    const dx = f.x - walker.position.x;
    const dz = f.z - walker.position.z;
    const away = Math.hypot(dx, dz);

    // ---- what happens next
    glide.t += dt;
    const arrived = glide.t >= glide.time;
    this.asked = wish.act ? EARLY : Math.max(0, this.asked - dt);
    const act = this.asked > 0 && !this.rises;
    const { site } = this;
    const home = !aboard && (site?.holds(walker.position) ?? false);
    const deck = site?.onDeck(aboard ? f : walker.position) ?? false;
    const lift = this.mode === 'walking' ? (site?.offers(walker.position) ?? null) : null;
    const rides = site?.hoist.rides ?? false;
    const mount = this.mode === 'walking' ? (this.garage?.near(walker.position) ?? null) : null;
    const lies = aboard || sailing ? null : (this.fleet?.haul.holds(walker.position) ?? null);
    const boards = this.mode === 'walking' && this.hop.to === null ? this.boards : null;
    const near = away < REACH && flight.grounded && !mount && !boards && !riding && !sailing && lies === null;
    if (this.mode === 'arriving' && this.travel.over) this.go('walking');
    else if (this.mode === 'leaving' && arrived) this.go('walking');
    else if (this.mode === 'walking' && act && mount) this.mount(mount);
    else if (this.mode === 'walking' && act && near) this.board();
    else if (act && boards) this.use(boards);
    else if (this.mode === 'walking' && act && lies === null && this.gives(walker.position)) this.give();
    else if (act && lift) {
      site!.hoist.take(lift);
      this.asked = 0;
    } else if (this.mode === 'walking' && act && this.site?.atDoor(walker.position)) {
      this.site.push();
      this.asked = 0;
      this.onDoor?.(this.site.wide);
    } else if (this.mode === 'walking' && act && lies === null && this.kneel(walker.position)) this.asked = 0;
    else if (this.outside && this.mode !== 'leaving' && !sailing && wish.call && !near && !rides && !harm.down) this.summon(home, deck, lies !== null);
    else if (this.mode === 'boarding' && arrived) this.go('waking');
    else if (this.mode === 'waking' && flight.engines === 'running') this.go('ready');
    else if (this.mode === 'ready' && !flight.grounded) this.go('flying');
    else if (this.mode === 'flying' && flight.grounded) this.go('ready');
    if ((this.mode === 'ready' || this.mode === 'waking') && act && flight.grounded) this.leave();
    if (this.mode === 'kneeling' && this.gather.grip !== 'none' && this.gather.t > 0) this.stay(wish, hunt);

    // ---- what the noise one makes wakes under the sand
    const { prey } = this;
    prey.at.copy(aboard ? f : walker.position);
    // nor where the Enclume stands, nor on it
    const iron = lies !== null || (sailing && this.fleet!.at?.kind === 'anvil') || (!aboard && (this.fleet?.haul.covers(walker.position) ?? false));
    const stone = home || deck || iron;
    prey.high = stone ? STONE : aboard ? Math.max(0, flight.height - 2.7) : sailing ? Math.max(0, this.over) : 0;
    prey.walks = !stone && (this.mode === 'walking' || this.mode === 'kneeling' || riding);
    prey.azimuth = this.azimuth;
    if (aboard) prey.going.copy(flight.velocity);
    else if (sailing) prey.going.copy(this.moves_);
    else prey.going.set(walker.speed.x, 0, walker.speed.y);
    this.tremor.step(dt, prey.at, this.mode === 'walking' && !stone ? walker : null, flight, this.gather.loud, site?.onDeck(f), this.soft, stone ? 0 : this.roar, this.blows);
    if (hunt?.step(dt, prey)) {
      gather.sink(aboard || (!site?.onDeck(f) && engulfs(away, flight.height)));
      site?.hoist.leave();
      this.wake(aspect);
    }
    if (harm.step(dt, flight.grounded, aboard)) {
      site?.hoist.leave();
      if (hunt?.takes) hunt.rest();
      if (harm.fate === 'craft') gather.burn(aboard);
      this.wake(aspect);
    }

    // ---- where the camera should be
    this.looked &&= this.mode === 'walking' || this.mode === 'leaving';
    if (this.mode === 'arriving') this.approach(dt, aspect);
    else if (this.mode === 'boarding' || this.mode === 'waking' || this.mode === 'ready' || this.mode === 'flying') this.follow(dt, aspect);
    else if (this.parts) this.part(dt, aspect);
    else if (this.mode === 'riding') this.chase(dt, aspect);
    else if (this.mode === 'sailing') this.sail(dt, aspect);
    else if (this.mode === 'kneeling') this.stoop(dt, wish, aspect);
    else this.look(dt, wish, aspect);

    // ---- and where it is, on its way there
    if (this.mode !== 'arriving' && glide.t < glide.time) {
      const k = smooth(glide.t / glide.time);
      const f = this.pivot;
      // round the craft, by the shorter side, never through it
      const [ax, az, bx, bz] = [glide.eye.x - f.x, glide.eye.z - f.z, this.eye.x - f.x, this.eye.z - f.z];
      const from = Math.atan2(ax, -az);
      glide.swing += towards(glide.swing, towards(from, Math.atan2(bx, -bz)));
      const a = from + glide.swing * k;
      const d = THREE.MathUtils.lerp(Math.hypot(ax, az), Math.hypot(bx, bz), k);
      this.eye.set(f.x + Math.sin(a) * d, THREE.MathUtils.lerp(glide.eye.y, this.eye.y, k), f.z - Math.cos(a) * d);
      const under = this.land.height(this.eye.x, this.eye.z, this.eye.y) + (f === flight.position ? 1.2 : 0.6);
      this.eye.y = Math.max(this.eye.y + glide.high * Math.sin(Math.PI * k), under);
      // it keeps it in sight on its way
      this.m.lookAt(this.eye, f, UP);
      this.q.setFromRotationMatrix(this.m);
      this.p.slerpQuaternions(glide.turn, STRAIGHT, smooth(k * 1.9)).premultiply(this.q);
      this.turn.copy(this.p.slerp(this.turn, smooth(k * 1.9 - 0.9)));
      this.fov = glide.fov + (this.fov - glide.fov) * k;
    }

    // ---- the sand trembles
    this.clock += dt;
    const hard = QUAKE * this.quake ** 2 + (this.calm ? 0 : KICK.guns * (guns?.recoil ?? 0) + KICK.hit * harm.jolt + STORM[this.mode === 'flying' || this.mode === 'sailing' ? 'wings' : 'feet'] * (this.weather?.tempest.within(this.eye) ?? 0) * (1 - this.walls));
    if (hard > 1e-5) this.turn.multiply(this.q.setFromEuler(this.e.set(hard * tremble(this.clock, 0), 0.5 * hard * tremble(this.clock, 1), 0.7 * hard * tremble(this.clock, 2))));

    if (arms) {
      const free = this.mode === 'walking' && harm.out === null && !hunt?.takes;
      arms.step(dt, wish, { free, home, pace: walker.pace, eye: this.eye, turn: this.turn, muzzle: this.muzzle?.() ?? null });
    }
    if (guns) {
      // where one looks; looking around, where the craft goes all the same
      const { aside } = this;
      const turned = Math.hypot(aside.azimuth, aside.pitch) > 0.03;
      const ride = this.mode === 'riding' ? this.garage!.on : null;
      const ship = this.mode === 'sailing' ? this.fleet!.at : null;
      const raised = ride ? -RIDE.down[ride.kind] : ship ? SAIL[ship.kind].raised : RAISED;
      const [a, up] = [this.azimuth, this.pitch + raised];
      if (turned) this.v.set(Math.sin(a) * Math.cos(up), Math.sin(up), -Math.cos(a) * Math.cos(up));
      else this.v.set(0, Math.sin(raised), -Math.cos(raised)).applyQuaternion(this.turn);
      const before = guns.shots;
      const free = !hunt?.takes && !this.parts;
      guns.step(dt, free && this.mode === 'flying' && !harm.down ? flight : null, free ? ride : null, free && ship ? this.broadside(ship) : null, ship?.kind === 'ray' ? ship.ray.group : flight.craft.group, wish.fire, wish.thumbs, turned ? (ride?.ride.heart ?? ship?.at ?? f) : this.eye, this.v, this.turn);
      if (guns.shots > before && !ship) this.tremor.shot(ride ? walker.position : f, ride ? 0 : flight.height);
    }

    // the eye closes when it faces the light and opens in the shade, slowly, as one's own does; where it sees
    // nothing but shade, the side the light comes from matters little
    const facing = this.v.set(0, 0, -1).applyQuaternion(this.turn).dot(this.sun);
    const shade = this.shade(aspect);
    const iris =
      -0.42 -
      0.62 * this.glare * THREE.MathUtils.smoothstep(facing, 0.1, 0.92) * (1 - 0.65 * THREE.MathUtils.smoothstep(shade, 0.6, 1)) -
      GLARE * this.glare * THREE.MathUtils.smoothstep(-facing, 0.15, 0.85) * (1 - THREE.MathUtils.smoothstep(shade, 0.1, 0.5)) +
      DARK * this.glare * THREE.MathUtils.smoothstep(shade, 0.48, 1);
    const { pocket } = this;
    gather.pass(dt);
    // between walls the sietch itself says how much (Sietch.iris)
    const wants = gather.grip === 'stoops' || gather.grip === 'rakes' ? GRAINS.sun + GRAINS.shade * (1 - gather.sunny * this.open) : home ? WITHIN : THREE.MathUtils.lerp(iris, HOLD, this.fleet?.haul.within(this.eye) ?? 0);
    this.iris += (wants - this.iris) * ease(dt, wants > this.iris ? 0.8 : 1.5);

    const r = this.report;
    r.arms = arms?.ready ?? false;
    r.armed = arms && (arms.drawn || arms.out > 0) ? arms.kind : null;
    r.rounds = arms?.rounds[arms.kind] ?? 0;
    r.loads = arms !== null && arms.loading !== null;
    r.aims = arms !== null && arms.aim > 0.5;
    r.peace = (arms?.peace ?? 0) > 0;
    r.drill = arms?.learnt ?? r.drill;
    r.volley = arms?.shots ?? 0;
    // whoever has just woken up beside it was far away a moment ago
    r.away = Math.hypot(flight.position.x - walker.position.x, flight.position.z - walker.position.z);
    r.near = near;
    r.coming = this.pilot.coming;
    r.bearing = towards(this.azimuth, Math.atan2(dx, -dz));
    r.mounts = mount?.kind ?? null;
    r.saddle = this.garage?.on?.kind ?? null;
    r.rideable = this.garage?.mounts.some((m) => m.ride.heart.distanceTo(this.eye) < RIDE.told) ?? false;
    r.boards = boards;
    const helm = this.mode === 'sailing' ? this.fleet!.at : null;
    [r.helm, r.sails] = [helm?.kind ?? null, helm?.state ?? null];
    [r.lies, r.aloft] = [lies, (lies !== null || helm?.kind === 'anvil') && !this.fleet!.haul.stands];
    if (helm && !helm.lies) this.sailed[helm.kind] += dt;
    r.sailed = helm ? this.sailed[helm.kind] : 0;
    r.berths = helm?.kind === 'ray' && helm.berths;
    r.wrecked = harm.out !== null && this.mode === 'sailing';
    if (this.fleet && !helm) {
      const from = aboard ? flight.position : walker.position;
      const [ax, az] = [this.fleet.haul.at.x - from.x, this.fleet.haul.at.z - from.z];
      r.stands = Math.max(Math.hypot(ax, az), 1);
      r.standward = towards(this.azimuth, Math.atan2(ax, -az));
      r.ramp = !aboard && lies === null && r.stands < GANGWAY && this.fleet.haul.down;
    } else [r.stands, r.ramp] = [0, false];
    r.speed = (aboard ? flight.speed : helm ? Math.abs(helm.v) : walker.pace) * 3.6;
    r.height = helm ? Math.max(0, this.over) : stone ? (aboard ? Math.max(0, flight.height - 2.7) : 0) : prey.high;
    r.home = home;
    r.door = lift ?? (this.mode === 'walking' && site?.atDoor(walker.position) ? (site.wide ? 'shuts' : 'opens') : null);
    r.deck = deck;
    r.rides = rides;
    r.landed = flight.grounded;
    r.landing = flight.landing;
    r.gliding = flight.gliding;
    r.pending = flight.pending;
    r.asks = flight.asks;
    r.soft = this.soft;
    r.jets = flight.power.jets;
    r.fires = flight.fires;
    r.looks += around && !r.looking ? 1 : 0;
    r.looking = around;
    r.dives = flight.dives;
    r.stirs = hunt?.sign ?? 'nothing';
    const it = hunt?.at;
    const from = it ? towards(this.azimuth, Math.atan2(it.x - prey.at.x, prey.at.z - it.z)) : 0;
    r.whence = Math.abs(from) < 0.9 * Math.atan(Math.tan((this.fov * DEG) / 2) * aspect) ? 0 : from < 0 ? -1 : 1;
    r.score = flight.clock;
    r.shots = guns?.shots ?? 0;
    r.hot = guns?.hot ?? false;
    r.blocked = guns?.blocked ?? 0;
    r.hurt = harm.hurt;
    r.down = harm.down;
    r.mends = harm.left;
    r.bears = this.mode === 'arriving' || helm?.kind === 'anvil' ? null : helm ? { of: 'craft', left: BEARS.craft * (1 - harm.ship) } : this.outside ? { of: 'body', left: harm.stands } : { of: 'craft', left: harm.down ? 0 : BEARS.craft * (1 - harm.hurt) };
    r.felled = harm.out !== null ? harm.fate : null;
    this.awake += dt;
    r.woke = this.awake < WAKES.told && this.mode === 'walking' ? this.where : null;
    const { machine } = this;
    if (machine) {
      const [mx, mz] = [machine.heart.x - prey.at.x, machine.heart.z - prey.at.z];
      r.works = Math.max(Math.hypot(mx, mz), 1);
      r.whither = towards(this.azimuth, Math.atan2(mx, -mz));
      r.found ||= r.works < FOUND;
      machine.alarm = hunt !== null && hunt.deed !== 'away' && Math.hypot(hunt.at.x - machine.heart.x, hunt.at.z - machine.heart.z) < ALARM;
    }
    if (aboard && !flight.grounded) r.flown += dt;
    r.spice = gather.held;
    r.got = gather.taken;
    r.spent = gather.spent;
    r.kneels = gather.times;
    r.closer = gather.near || gather.grip === 'stoops';
    r.cup = gather.scoop.cup;
    r.rich = this.mode === 'walking' && lies === null ? gather.worth(walker.position.x, walker.position.z, this.azimuth) : null;
    r.stored = gather.stored;
    if (this.site?.on) {
      const { deck: { at, air } } = this.site;
      r.shelf = Math.max(at.distanceTo(prey.at), 1);
      r.shelfward = towards(this.azimuth, Math.atan2(at.x - prey.at.x, prey.at.z - at.z));
      // from its open side one sees it
      r.opens = (at.x - prey.at.x) * (at.x - air.x) + (at.z - prey.at.z) * (at.z - air.z) > 0;
      r.perched ||= deck && flight.grounded;
      const { x, z } = this.site.mouth;
      r.rock = Math.max(Math.hypot(x - prey.at.x, z - prey.at.z), 1);
      r.rockward = towards(this.azimuth, Math.atan2(x - prey.at.x, prey.at.z - z));
      r.rested ||= r.rock < FOUND || r.home;
    }
    const { depot, tally, brought } = this;
    r.camp = tally.camp;
    [r.brings, r.toward] = depot ? [Math.max(Math.hypot(depot.x - prey.at.x, depot.z - prey.at.z), 1), towards(this.azimuth, Math.atan2(depot.x - prey.at.x, prey.at.z - depot.z))] : [0, 0];
    r.gives = this.mode === 'walking' && lies === null && this.gives(walker.position);
    // between walls one knows nothing of it
    r.turns = r.home || lies === 'hold' ? null : (this.weather?.turns ?? null);
    r.given = brought.since < NEWS.stowed ? brought.grams : 0;
    r.scores = tally.totals;
    r.won = brought.won < NEWS.won ? tally.last : null;
    brought.since += dt;
    brought.won += dt;
    [r.stowed, r.eaten, r.burnt] = gather.since < NEWS.stowed ? [gather.stowed, gather.eaten, gather.burnt] : [0, 0, 0];
    if (pocket) {
      const [px, pz] = [pocket.at.x - prey.at.x, pocket.at.z - prey.at.z];
      const open = pocket.open && pocket.left > 0;
      r.pocket = open ? Math.max(Math.hypot(px, pz), 1) : 0;
      r.whereto = towards(this.azimuth, Math.atan2(px, -pz));
      r.bursts = open && pocket.age < NEWS.bursts;
      r.onit = open && !aboard && pocket.holds(prey.at.x, prey.at.z);
      r.left = pocket.left;
      if (pocket.turn !== this.tellsOf) [this.tellsOf, r.told] = [pocket.turn, 0];
      if (open && this.mode !== 'arriving') r.told += dt;
    }
  }

  /** 0..1: how much there are walls around the eye. */
  private get walls() {
    return Math.max(this.site?.shelter(this.eye) ?? 0, this.fleet?.haul.within(this.eye) ?? 0);
  }

  /** How hard a strong wind blows on whoever stands there, 0..1, harder than that in a sandstorm: between walls, not at all. */
  get blows() {
    return (this.weather?.gust ?? 0) * (1 - this.walls);
  }

  /** A sandstorm, 0..1: how loud it is where one is, how deep in it one is, how much walls keep out of it. */
  get looms() {
    const tempest = this.weather?.tempest;
    return { heard: tempest?.heard(this.eye) ?? 0, within: tempest?.within(this.eye) ?? 0, walls: this.walls };
  }

  /** Which part of what one looks at lies in the shade of the dunes, 0..1. */
  private shade(aspect: number) {
    const tall = Math.tan((this.fov * DEG) / 2);
    let dark = 0;
    for (const [x, y, weight] of GLANCES) {
      const d = this.v.set(x * tall * aspect, y * tall, -1).normalize().applyQuaternion(this.turn);
      let [before, t] = [0, 1.2];
      for (; t < 1500; before = t, t *= 1.55) if (this.land.height(this.eye.x + d.x * t, this.eye.z + d.z * t) > this.eye.y + d.y * t) break;
      if (t >= 1500) continue; // the sky
      for (let i = 0; i < 4; i++) {
        const m = (before + t) / 2;
        if (this.land.height(this.eye.x + d.x * m, this.eye.z + d.z * m) > this.eye.y + d.y * m) t = m;
        else before = m;
      }
      if (this.hidden(this.eye.x + d.x * t, this.eye.z + d.z * t)) dark += weight;
    }
    return dark;
  }

  /** Does a dune stand between this place and the sun? */
  private hidden(x: number, z: number) {
    const { sun, land } = this;
    if (land.normal(x, z, this.w, 1).dot(sun) < 0.01) return true;
    const flat = Math.hypot(sun.x, sun.z);
    const [ex, ez, up] = [sun.x / flat, sun.z / flat, sun.y / flat];
    const y = land.height(x, z) + 0.3;
    for (let t = 3; t < 1600; t *= 1.5) if (land.height(x + ex * t, z + ez * t) > y + up * t) return true;
    return false;
  }

  /** Where one's side wants the spice: the basin of the sietch, or the harvester; null: it is not there yet. */
  private get depot() {
    return this.tally.camp === 'rock' ? (this.site?.on ? this.site.basin : null) : (this.machine?.heart ?? null);
  }

  /** One stands there with something to give. */
  private gives(at: Readonly<THREE.Vector3>) {
    if (this.gather.held < LEAST) return false;
    if (this.tally.camp === 'rock') return this.site?.atBasin(at) ?? false;
    return this.machine !== null && this.solids.iron(this.w.copy(at).setY(at.y + 1.1)) < HOME.reach;
  }

  private give() {
    this.asked = 0;
    const grams = this.gather.give();
    Object.assign(this.brought, { grams, since: 0 });
    this.onGive?.(grams);
    this.tally.bring(grams);
  }

  private board() {
    this.asked = 0;
    this.guided = true;
    this.distance = 1;
    this.pilot.rest();
    this.known = this.woken;
    // behind the craft; the first time in front of it, to see it wake up
    const { position: f, heading } = this.flight;
    const [x, z] = this.known ? [f.x - Math.sin(heading), f.z + Math.cos(heading)] : [this.eye.x, this.eye.z];
    this.start(GLIDE.board, 0, x, z);
    this.flight.wake(this.first());
    this.gather.stow();
    this.lag.set(0, 0, 0);
    this.face();
    this.go('boarding');
  }

  /** Where the score of the start-up begins, seconds: the first time, all of it; then the craft remembers and goes faster. */
  private first() {
    const at = this.woken ? SOONER : 0;
    this.woken = true;
    return at;
  }

  /** One gets on a machine of the sand: its engine starts, the eye goes behind it. */
  private mount(m: Mount) {
    this.asked = 0;
    this.halts = false;
    this.garage!.mount(m);
    this.report.ridden++;
    const { drive } = m;
    this.start(RIDE.glide.on, 0.5, drive.x - Math.sin(drive.turn) * RIDE.back[m.kind], drive.z - Math.cos(drive.turn) * RIDE.back[m.kind], m.ride.heart);
    this.distance = 1;
    this.face();
    this.lag.set(0, 0, 0);
    [this.sits, this.rises_] = [drive.y, 0];
    [this.azimuth, this.pitch] = [wrap(drive.heading), RIDE.down[m.kind]];
    this.go('riding');
  }
  /** it brakes until one can get off */
  private halts = false;
  /** how high the machine is as the eye follows it, metres; how steep its way, radians */
  private sits = 0;
  private rises_ = 0;

  /** One is on the machine: what one asks of it, and where it takes one. */
  private drive(dt: number, wish: Wish) {
    const garage = this.garage!;
    const { drive } = garage.on!;
    const { walker } = this;
    const keys = wish.side;
    if (wish.act) this.halts = !this.halts;
    if (wish.ahead > 0.1) this.halts = false;
    // it goes where one looks, unless the keys turn it; backwards, or nearly still, one only looks
    const off = towards(drive.heading, this.azimuth);
    const steer = keys ? -keys : drive.v > 0.5 ? THREE.MathUtils.clamp(-off * RIDE.turns, -1, 1) : 0;
    const ask: Ask = { gas: this.halts ? 0 : Math.max(wish.ahead, 0), brake: this.halts ? 0 : Math.max(-wish.ahead, 0), halt: this.halts, steer };
    const was = drive.heading;
    const { position: f, heading, height } = this.flight;
    const over = height < OVERHEAD[1] ? [{ x: f.x, z: f.z, heading, ...HULL }] : [];
    garage.step(dt, ask, walker.position, [...over, ...(this.hulls?.(walker.position, HULL.long, HULL.wide) ?? [])], this.hunt !== null && this.hunt.deed !== 'away');
    if (keys) {
      this.azimuth += towards(was, drive.heading);
      this.azimuth = wrap(this.azimuth + towards(this.azimuth, drive.heading) * ease(dt, RIDE.home));
    }
    const [s, c] = [Math.sin(drive.turn), Math.cos(drive.turn)];
    walker.position.set(drive.x, this.land.height(drive.x, drive.z, drive.y + 1.5), drive.z);
    walker.speed.set(s * drive.v, c * drive.v);
    this.moves_.set(s * drive.v, 0, c * drive.v);
    if (drive.landed > 3.5) this.tremor.shot(walker.position, 0, Math.min(drive.landed / 12, 1));
    if (this.halts && Math.abs(drive.v) < RIDE.off && !drive.flying) this.dismount();
  }
  private readonly moves_ = new THREE.Vector3();

  /** One gets off beside it. */
  private dismount() {
    const garage = this.garage!;
    const { ride } = garage.on!;
    this.asked = 0;
    this.azimuth = wrap(this.azimuth + this.aside.azimuth);
    this.face();
    const { x, y, z } = garage.dismount(this.v);
    this.walker.place(x, z, y);
    this.start(RIDE.glide.off, 0.2, x, z, ride.heart);
    this.pitch = -0.06;
    this.go('leaving');
  }

  /** One is thrown off: shot, or taken by what lives below. */
  private thrown() {
    const { x, y, z } = this.garage!.dismount(this.v);
    this.walker.place(x, z, y);
    this.face();
    this.glide.t = this.glide.time;
    this.late.copy(this.eye).sub(this.walker.eyes(this.w, this.azimuth));
    this.go('walking');
  }

  /** 0..1: how loud the engine under one is in the sand; in the air, or as it idles, nothing hears it. */
  private get roar() {
    const ship = this.fleet?.at;
    if (ship?.kind === 'ray') return ship.flying ? (0.45 + 0.55 * Math.min(ship.v / SAIL.ray.top, 1)) * (1 - THREE.MathUtils.smoothstep(ship.high, ...HEARD)) : 0;
    const drive = this.garage?.on?.drive;
    return drive && !drive.flying ? 0.06 + 0.94 * Math.max(drive.gas, Math.abs(drive.v) / drive.top) : 0;
  }

  /** Behind the machine, wherever one looks. */
  private chase(dt: number, aspect: number) {
    const { ride, drive, kind } = this.garage!.on!;
    const { lerp, smoothstep, clamp } = THREE.MathUtils;
    const { eye, aside, land } = this;
    const tall = aspect > 1 ? 1 : 1.3;
    const fast = smoothstep(Math.abs(drive.v), 3, drive.top);
    const [azimuth, gaze] = [this.azimuth + aside.azimuth, this.pitch + aside.pitch];
    this.rises_ += (drive.pitch - this.rises_) * ease(dt, RIDE.soon);
    const pitch = clamp(gaze + RIDE.leans * this.rises_ * Math.cos(towards(drive.heading, azimuth)), ORBIT.low, ORBIT.high);
    // what its springs do is seen on the machine, not on the whole desert
    this.sits += (drive.y - this.sits) * ease(dt, RIDE.springs);
    if (Math.abs(this.sits - drive.y) > 3) this.sits = drive.y;
    const at = this.w.set(ride.heart.x, this.sits + RIDE.up[kind], ride.heart.z);
    const d = (RIDE.back[kind] + RIDE.more * fast) * this.distance * tall;
    const dir = this.v.set(Math.sin(azimuth) * Math.cos(pitch), Math.sin(pitch), -Math.cos(azimuth) * Math.cos(pitch));
    const [ax, ay, az] = [at.x, at.y, at.z];
    const room = this.solids.free(at, dir.negate(), 0.5, d) / d;
    dir.negate();
    this.reach += (room - this.reach) * ease(dt, room < this.reach ? 16 : 1.6);
    this.lag.lerp(this.w.copy(this.moves_).multiplyScalar(-RIDE.leap * (this.calm ? 0 : 1)), ease(dt, 2.6));
    eye.set(ax, ay, az).addScaledVector(dir, -d * this.reach).add(this.lag);
    eye.y += RIDE.over[kind] * d;
    let lift = 0;
    for (const k of [1, 0.7, 0.4]) {
      const [x, z] = [lerp(ax, eye.x, k), lerp(az, eye.z, k)];
      lift = Math.max(lift, (land.height(x, z, ay) + 0.55 - lerp(ay, eye.y, k)) / k);
    }
    eye.y += lift;
    this.turn.setFromEuler(this.e.set(pitch, -azimuth, 0, 'YXZ'));
    if (lift > 0) this.turn.multiply(this.q.setFromAxisAngle(this.w.set(1, 0, 0), -0.8 * Math.atan2(lift, d)));
    const [least, more] = aspect > 1 ? RIDE.wide : RIDE.tall;
    this.fov += (least + more * fast * (this.calm ? 0.3 : 1) - this.fov) * ease(dt, 2.4);
  }

  // ------------------------------------------------------------ the two ships

  /** What the Enclume and its rays offer where one stands. */
  private get boards(): Boards {
    const { fleet, walker: { position: p } } = this;
    if (!fleet) return null;
    const offers = fleet.haul.offers(p);
    // one helm, one pair of hands
    if (offers === 'helm' && fleet.convoy.taken(fleet.haul)) return null;
    return offers ?? (fleet.near(p) ? 'ray' : null);
  }

  private use(what: Exclude<Boards, null>) {
    const { fleet, walker } = this;
    this.asked = 0;
    if (what === 'up' || what === 'down') Object.assign(this.hop, { to: what, t: 0 });
    else this.helm(what === 'ray' ? fleet!.near(walker.position)! : fleet!.haul);
  }

  /** seconds at the helm of each, so far */
  private readonly sailed = { ray: 0, anvil: 0 };
  /** On its way from one floor of the Enclume to the other: seconds, 0..1. */
  private readonly hop = { to: null as 'up' | 'down' | null, t: 0, dark: 0, there: false };

  private rise(dt: number) {
    const { hop, walker } = this;
    if (hop.to === null) {
      hop.dark = 0;
      return;
    }
    hop.t += dt;
    const { dark, there, light } = LIFT;
    hop.dark = Math.min(smooth(hop.t / dark), 1 - smooth((hop.t - there) / (light - there)));
    if (hop.t >= dark && !hop.there) {
      hop.there = true;
      const azimuth = this.fleet!.haul.stand(hop.to, this.v);
      const { x, y, z } = this.v;
      walker.place(x, z, y + 0.4);
      walker.position.y = y;
      [this.azimuth, this.pitch] = [wrap(azimuth), 0];
    }
    if (hop.t >= light) Object.assign(hop, { to: null, there: false, dark: 0 });
  }

  /** The ships go on; whoever stands on the Enclume goes with it, whoever holds a helm leads. */
  private embark(dt: number, wish: Wish) {
    const { walker, flight } = this;
    const fleet = this.fleet!;
    const { haul, at } = fleet;
    const on = this.mode !== 'sailing' && this.outside && haul.holds(walker.position) !== null;
    if (this.mode === 'sailing' && at) this.steer(dt, wish, at);
    else fleet.step(dt, null, false, this.outside ? walker.position : flight.position, this.spread?.() ?? []);
    if (on) this.azimuth = wrap(this.azimuth + fleet.carry(walker.position));
    this.rise(dt);
  }

  /** One takes the helm of a ship: the ray wakes up at once, the Enclume waits until one wants to leave. */
  private helm(ship: Haul | Skimmer) {
    const { back, down } = SAIL[ship.kind];
    this.asked = 0;
    this.halts = false;
    this.fleet!.take(ship);
    this.harm.ship = ship.kind === 'ray' ? ship.hurt : 0;
    this.report.helms++;
    if (ship.kind === 'ray') ship.wake();
    this.start(SAILS.on, ship.kind === 'ray' ? 0.8 : 14, ship.at.x - Math.sin(ship.turn) * back, ship.at.z - Math.cos(ship.turn) * back, ship.kind === 'ray' ? ship.ray.heart : ship.anvil.heart);
    this.distance = this.reach = 1;
    this.face();
    this.lag.set(0, 0, 0);
    this.sits = ship.at.y;
    [this.azimuth, this.pitch] = [wrap(ship.heading), down];
    this.go('sailing');
  }

  /** What one asks of the ship whose helm one holds, and where it takes one. */
  private steer(dt: number, wish: Wish, ship: Haul | Skimmer) {
    const { walker, harm, guns } = this;
    const fleet = this.fleet!;
    const { haul } = fleet;
    const { turns, raised } = SAIL[ship.kind];
    const { clamp } = THREE.MathUtils;
    const ray = ship.kind === 'ray';
    const wants = wish.rise > 0 || wish.ahead > 0.1;
    if (ray) {
      if (wish.act) this.halts = !this.halts;
      if (wants && !wish.act) this.halts = false;
      if (wish.land || this.halts) ship.settle();
      else if (wants) ship.down ? ship.wake() : ship.soar();
      if (wish.swap && !(guns && guns.blocked > 0)) ship.strike();
    } else if (wish.land) ship.settle();
    else if (wish.rise > 0) ship.state === 'stands' ? ship.leave() : ship.soar();
    // it goes where one looks, unless the keys turn it
    const keys = wish.side;
    const goes = ray ? ship.flying : !ship.stands;
    const ask: Helm = {
      steer: keys || (goes ? clamp(towards(ship.heading, this.azimuth) * turns, -1, 1) : 0),
      ahead: wish.ahead, up: wish.rise, down: !ray && wish.fast ? 1 : 0,
      path: ray ? this.pitch + raised : 0,
    };
    const was = ship.heading;
    const fires = wish.fire && !!guns && guns.blocked <= 0 && harm.out === null;
    if (!ray) {
      ship.aim = guns && (fires || ship.shooting || guns.since < 6) ? guns.sight.at : null;
      if (fires) ship.shoot();
    }
    fleet.step(dt, ask, fires && ray, ship.at, this.spread?.() ?? []);
    if (keys) {
      this.azimuth += towards(was, ship.heading);
      this.azimuth = wrap(this.azimuth + towards(this.azimuth, ship.heading) * ease(dt, SAILS.home));
    }
    this.moves_.set(Math.sin(ship.turn) * ship.v, ship.vy, Math.cos(ship.turn) * ship.v);
    if (ship.kind === 'ray') {
      ship.hurt = harm.ship;
      walker.position.copy(ship.at);
      if (ship.hit > 3) harm.jolt = Math.max(harm.jolt, Math.min(ship.hit / SAILS.shock, 1));
      if (ship.state === 'broken') this.crash(ship);
      else if (this.halts && ship.down) this.alight();
    } else {
      haul.stand('helm', walker.position);
      if (wish.act) this.alight();
    }
    walker.speed.set(this.moves_.x, this.moves_.z);
  }

  /** One lets go of the helm: beside the ray, or on the deck of the Enclume, wherever it is. */
  private alight() {
    const fleet = this.fleet!;
    const ship = fleet.at!;
    fleet.at = null;
    this.asked = 0;
    this.azimuth = wrap(this.azimuth + this.aside.azimuth);
    this.face();
    if (ship.kind === 'ray') fleet.beside(ship, this.v);
    else {
      ship.aim = null;
      this.azimuth = wrap(ship.stand('helm', this.v));
    }
    const { x, y, z } = this.v;
    this.walker.place(x, z, y + 0.4);
    this.start(SAILS.off, ship.kind === 'ray' ? 0.3 : 4, x, z, ship.kind === 'ray' ? ship.ray.heart : ship.anvil.heart);
    this.pitch = -0.04;
    this.go('leaving');
  }

  /** Somebody else took that helm at the very same moment, and has it. */
  private yields() {
    if (this.mode === 'sailing') this.alight();
  }

  /** One has stopped the game, not the others: whoever stands on an Enclume that somebody else leads goes on with it. */
  drift(dt: number) {
    const { fleet, walker } = this;
    if (!fleet) return;
    const on = this.mode !== 'sailing' && this.outside && fleet.haul.holds(walker.position) !== null;
    fleet.drift(dt);
    if (!on) return;
    const { x, y, z } = walker.position;
    this.azimuth = wrap(this.azimuth + fleet.carry(walker.position));
    this.eye.x += walker.position.x - x;
    this.eye.y += walker.position.y - y;
    this.eye.z += walker.position.z - z;
  }

  /** What lives below tears one out of the ray. */
  private torn() {
    const fleet = this.fleet!;
    const { x, z } = fleet.at!.at;
    fleet.at = null;
    this.walker.place(x, z);
    this.face();
    this.glide.t = this.glide.time;
    this.late.copy(this.eye).sub(this.walker.eyes(this.w, this.azimuth));
    this.go('walking');
  }

  /** The ray one flies has had enough. */
  private wreck(ship: Skimmer) {
    this.harm.ship = 1;
    ship.fall();
  }

  /** It hits the sand, and oneself with it. */
  private crash(ship: Skimmer) {
    if (this.harm.out !== null) return;
    this.harm.ship = 1;
    this.harm.crash();
    this.onWreck?.(ship);
  }
  onWreck: ((ship: Skimmer) => void) | null = null;

  /** How high the ship one leads is over what is under it, metres. */
  private get over() {
    const at = this.fleet?.at;
    return at ? (at.kind === 'ray' ? at.high : at.over) : 0;
  }

  /** Where the guns of the ship are, and which way they look. */
  private broadside(ship: Haul | Skimmer): Broadside {
    const { from, nose } = this.mouths;
    nose.set(Math.sin(ship.turn), 0, Math.cos(ship.turn));
    if (ship.kind === 'anvil') from.copy(ship.at).y += 30;
    else {
      ship.ray.muzzle('L', from, nose);
      const { x, y, z } = from;
      ship.ray.muzzle('R', from, nose);
      from.set((from.x + x) / 2, (from.y + y) / 2, (from.z + z) / 2);
    }
    return { kind: ship.kind, from, nose, heat: ship.kind === 'ray' ? ship.heat : 0, hot: ship.kind === 'ray' && ship.hot };
  }
  private readonly mouths = { from: new THREE.Vector3(), nose: new THREE.Vector3() };

  /** The craft comes to where one is; in the sietch, or on the Enclume, to a place close to it. */
  private summon(home: boolean, deck: boolean, lies: boolean) {
    const { site, walker, fleet } = this;
    if (lies) {
      const { haul } = fleet!;
      if (!haul.stands) return;
      const { at, turn } = haul;
      return this.pilot.call(this.v.set(at.x + 62 * Math.sin(turn), at.y, at.z + 62 * Math.cos(turn)).clone(), this.first(), null);
    }
    this.pilot.call(home ? site!.mouth : walker.position, this.first(), deck ? site!.deck : null);
  }

  /** Behind the ship, wherever one looks. */
  private sail(dt: number, aspect: number) {
    const ship = this.fleet!.at!;
    const { eye, aside, land } = this;
    const { lerp, smoothstep, clamp } = THREE.MathUtils;
    const like = SAIL[ship.kind];
    const ray = ship.kind === 'ray';
    const fast = smoothstep(Math.abs(ship.v), 0.25 * like.top, like.top);
    const [azimuth, pitch] = [this.azimuth + aside.azimuth, clamp(this.pitch + aside.pitch, ORBIT.low, ORBIT.high)];
    this.back += ((this.harm.ship === 1 ? DOWN[ray && ship.state === 'broken' ? 'lies' : 'falls'] : 1) - this.back) * ease(dt, DOWN.soon);
    this.sits += (ship.at.y - this.sits) * ease(dt, ray ? 11 : 4);
    if (Math.abs(this.sits - ship.at.y) > 6) this.sits = ship.at.y;
    const at = this.w.set(ship.at.x, this.sits + like.up, ship.at.z);
    const d = (like.back + like.more * fast) * this.distance * (aspect > 1 ? 1 : 1.3) * this.back;
    const dir = this.v.set(Math.sin(azimuth) * Math.cos(pitch), Math.sin(pitch), -Math.cos(azimuth) * Math.cos(pitch));
    const [ax, ay, az] = [at.x, at.y, at.z];
    const room = this.solids.free(at, dir.negate(), ray ? 0.7 : 2, d, !ray) / d;
    dir.negate();
    this.reach += (room - this.reach) * ease(dt, room < this.reach ? 16 : 1.6);
    this.lag.lerp(this.w.copy(this.moves_).multiplyScalar(-like.leap * (this.calm ? 0 : 1)), ease(dt, 2.6));
    eye.set(ax, ay, az).addScaledVector(dir, -d * this.reach).add(this.lag);
    eye.y += like.over * d + DOWN.high * 0.4 * (this.back - 1);
    let lift = 0;
    for (const k of [1, 0.7, 0.4]) {
      const [x, z] = [lerp(ax, eye.x, k), lerp(az, eye.z, k)];
      lift = Math.max(lift, (land.height(x, z, ay) + 0.8 - lerp(ay, eye.y, k)) / k);
    }
    eye.y += lift;
    this.lean += ((this.calm || !ray ? 0 : LEAN * 0.8 * -ship.ray.lean) - this.lean) * ease(dt, 3);
    this.turn.setFromEuler(this.e.set(pitch, -azimuth, -this.lean * Math.cos(aside.azimuth), 'YXZ'));
    if (lift > 0) this.turn.multiply(this.q.setFromAxisAngle(this.w.set(1, 0, 0), -0.8 * Math.atan2(lift, d)));
    const { rush } = this;
    if (rush > 0) {
      const hard = 0.5 * RUSH.shake * rush * rush;
      this.turn.multiply(this.q.setFromEuler(this.e.set(hard * tremble(this.clock, 0), hard * tremble(this.clock, 1), 0.6 * hard * tremble(this.clock, 2))));
    }
    const [least, more] = aspect > 1 ? like.wide : like.tall;
    this.fov += (least + more * fast * (this.calm ? 0.3 : 1) - this.fov) * ease(dt, 2.4);
  }

  private leave() {
    this.asked = 0;
    const f = this.flight;
    f.sleep();
    // one comes down a few steps from the hull
    const gaze = towards(f.heading, this.azimuth + this.aside.azimuth);
    const side = (gaze > 0) === (Math.abs(gaze) < FLANK) ? 1 : -1;
    this.face();
    const [sin, cos] = [Math.sin(f.heading), Math.cos(f.heading)];
    const x = f.position.x + cos * side * 7.6 - sin * 1.2;
    const z = f.position.z + sin * side * 7.6 + cos * 1.2;
    this.walker.place(x, z, f.position.y);
    const { depot } = this;
    if (depot && Math.hypot(depot.x - x, depot.z - z) < HOME[this.tally.camp]) this.gather.shoulder();
    this.start(GLIDE.leave, 0.8, x, z);
    this.azimuth = wrap(Math.atan2(f.position.x - x, z - f.position.z) + side * 42 * DEG);
    this.pitch = 0.05;
    this.go('leaving');
  }

  /** On the way from the guided visit. */
  private approach(dt: number, aspect: number) {
    const { travel } = this;
    travel.step(dt, this.flight.position, { azimuth: this.azimuth, pitch: this.pitch, fov: sight(aspect) });
    this.eye.copy(travel.eye);
    this.turn.setFromEuler(this.e.set(travel.pitch, -travel.azimuth, 0, 'YXZ'));
    this.fov = travel.fov;
  }

  /** Through the eyes of the walker. */
  private look(dt: number, wish: Wish, aspect: number) {
    if (!this.looked) this.wide = this.fov;
    this.looked = true;
    this.walker.eyes(this.eye, this.azimuth);
    this.arrive(dt);
    this.gazed = wish.turn || wish.tilt ? 0 : this.gazed + dt;
    const lure = this.calm ? null : this.hunt?.lure;
    const pull = lure?.pull ?? 0;
    if (lure && pull > 0) {
      const [dx, dz] = [lure.at.x - this.eye.x, lure.at.z - this.eye.z];
      const flat = Math.hypot(dx, dz);
      const { holds } = lure;
      const k = ease(dt, LURE.speed * pull * Math.max(THREE.MathUtils.smoothstep(this.gazed, ...LURE.alone), LURE.held * holds));
      if (flat > LURE.above) this.azimuth = wrap(this.azimuth + towards(this.azimuth, Math.atan2(dx, -dz)) * k);
      this.pitch += (THREE.MathUtils.lerp(LURE.up, 0.9, holds) * Math.atan2(lure.at.y - this.eye.y, flat) - this.pitch) * k;
    }
    const sway = this.arms?.sway ?? { turn: 0, tilt: 0 };
    const down = this.rises ? 1 - smooth((this.awake - RISES.from) / (RISES.over - RISES.from)) : 0;
    this.eye.y -= RISES.low * down;
    this.turn.setFromEuler(this.e.set(this.pitch + sway.tilt + RISES.up * down, -this.azimuth - sway.turn, RISES.leans * down * down, 'YXZ'));
    const target = sight(aspect) + (this.walker.pace > 4 ? 4 : 0) + pull * (aspect > 1 ? LURE.wide : LURE.tall);
    // an arm to one's eye brings the picture nearer
    const zoom = this.arms?.zoom ?? 1;
    this.wide += (target - this.wide) * ease(dt, pull > 0 ? 1.2 : 4);
    this.fov = (2 * Math.atan(Math.tan((this.wide * DEG) / 2) / zoom)) / DEG;
  }

  /** One's eye leaves one's body, goes round it, and stays there. */
  private part(dt: number, aspect: number) {
    const { walker: { position: p }, eye, turn, azimuth, w, v } = this;
    const { lerp } = THREE.MathUtils;
    const t = this.harm.out!;
    const k = 1 - Math.max(1 - t / PARTS.over, 0) ** 3; // thrown back by what hit one
    const a = azimuth + PARTS.aside * k + PARTS.turns * t;
    w.set(p.x + Math.sin(azimuth) * PARTS.ahead * k, p.y + lerp(EYES, PARTS.up, k), p.z - Math.cos(azimuth) * PARTS.ahead * k);
    v.set(-Math.sin(a), 0.35, Math.cos(a)).normalize();
    const away = this.solids.free(w, v, 0.4, lerp(PARTS.away[1], PARTS.away[0], wideness(aspect)) + 0.12 * t);
    eye.set(w.x - Math.sin(a) * away * k, 0, w.z + Math.cos(a) * away * k);
    eye.y = Math.max(lerp(p.y + EYES, p.y + PARTS.high, k), this.land.height(eye.x, eye.z, p.y + EYES) + 0.45);
    turn.setFromEuler(this.e.set(this.pitch, -azimuth, 0, 'YXZ')).slerp(this.q.setFromRotationMatrix(this.m.lookAt(eye, w, UP)), smooth((1.4 * t) / PARTS.over));
    this.arrive(dt); // from behind a machine
    this.fov += (sight(aspect) - this.fov) * ease(dt, 3);
  }

  /** Down to the spice at one's feet, if there is any worth it. */
  private kneel({ x, z }: Readonly<THREE.Vector3>) {
    const { gather, azimuth, land } = this;
    const rich = gather.worth(x, z, azimuth);
    if (!rich) return false;
    gather.calm = this.calm;
    gather.kneel(x, z, azimuth, Math.atan2(this.sun.x, -this.sun.z), rich, (u, v) => land.height(u, v));
    gather.sunny = this.hidden(gather.at.x, gather.at.z) ? 0 : 1;
    this.knelt.set(x, z);
    this.still = false;
    this.go('kneeling');
    return true;
  }

  /** One stays there until one wants to go, something pushes, shoots or comes. */
  private stay(wish: Wish, hunt: Hunt | null) {
    const { gather, walker, knelt } = this;
    const pushed = Math.hypot(walker.position.x - knelt.x, walker.position.z - knelt.y) > LEAVES.pushed;
    const goes = Math.hypot(wish.side, wish.ahead) > LEAVES.goes;
    this.still ||= !goes;
    if (wish.act || (goes && this.still) || pushed || this.harm.out !== null || hunt?.takes) gather.rise();
  }

  /** On one's knees: where the eye is over the desert; over the grains it is somewhere else (spice/Close.ts). */
  private stoop(dt: number, wish: Wish, aspect: number) {
    const { gather, eye, walker } = this;
    if (wish.near || (gather.near ? wish.zoom > 0 : wish.zoom < 0)) {
      if (gather.near) gather.leave(false);
      else gather.closer();
      gather.sunny = this.hidden(gather.at.x, gather.at.z) ? 0 : 1;
    }
    gather.step(dt, wish, aspect);
    walker.eyes(eye, this.azimuth);
    this.arrive(dt);
    if (gather.near && !this.calm) [this.azimuth, this.pitch] = [gather.azimuth, LEAVES.looks];
    else if (gather.grip === 'digs') [this.azimuth, this.pitch] = [gather.way, LEAVES.stands];
    const { azimuth, pitch } = gather.bend(eye, this.azimuth, this.pitch);
    this.turn.setFromEuler(this.e.set(pitch, -azimuth, 0, 'YXZ'));
    this.fov += (sight(aspect) - this.fov) * ease(dt, 4);
    gather.sight(eye, this.turn, this.fov, aspect);
    if (gather.grip === 'none') this.go('walking');
  }

  /** The sand that turns takes along whoever stands on it; and one goes where the arm that holds one goes. */
  private swept(dt: number, hunt: Hunt, aboard: boolean) {
    const { walker: { position: p }, land, snatched, flight } = this;
    const { much, at } = hunt.grip;
    if (hunt.takes && much > 0) {
      const one = aboard ? flight.position : p;
      if (!this.held) snatched.copy(one);
      this.held = true;
      const low = aboard ? 0 : HELD;
      one.lerpVectors(snatched, this.w.copy(at).setY(at.y - low), much);
      one.y += low;
      hunt.outside(one).y -= low;
      return;
    }
    this.held = false;
    const { whirl } = land.heave;
    if (!whirl.on || aboard || this.fleet?.haul.holds(p) || (this.mode !== 'walking' && this.mode !== 'kneeling')) return;
    const { x, y: z } = whirl.runs(p.x, p.z, this.u);
    const k = dt * Math.min(1, DRAGS / Math.max(Math.hypot(x, z), 1e-3));
    if (k * Math.hypot(x, z) < 1e-5) return;
    p.x += x * k;
    p.z += z * k;
    p.y = land.height(p.x, p.z, p.y);
  }

  /** In the lift of the court one goes where it goes; through the door of the cave one is suddenly somewhere else. */
  private lift(dt: number) {
    const { site, walker } = this;
    if (!site?.on) return;
    const { hoist } = site;
    hoist.step(dt, this.calm);
    const { puts } = hoist;
    if (puts) {
      hoist.puts = null;
      const [p, w] = [site.out(puts.place), site.out(puts.way, 0)];
      walker.eyes(this.v, this.azimuth);
      walker.place(p.x, p.z, p.y + 0.5);
      walker.position.y = p.y;
      // through the door one sees nothing; into the cage it is one step
      if (hoist.dark < 0.9 && !this.calm) {
        walker.eyes(this.w, this.azimuth);
        this.late.add(this.v).sub(this.w);
      } else [this.azimuth, this.pitch] = [Math.atan2(w.x, -w.z), hoist.rides ? -0.18 : 0];
    }
    if (hoist.rides) site.keep(walker.position);
  }

  /** The eye that was somewhere else a moment ago. */
  private arrive(dt: number) {
    const { late } = this;
    if (late.lengthSq() < 1e-6) return;
    late.multiplyScalar(Math.exp(-CATCH * dt));
    this.eye.add(late);
  }

  /** On board too, what takes one is all one sees. */
  private drawn(dt: number, { at, holds }: Hunt['lure'], wish: Wish): Wish {
    const { aside, flight: { position: f } } = this;
    const [dx, dy, dz] = [at.x - f.x, at.y - f.y, at.z - f.z];
    const k = ease(dt, LURE.speed * LURE.held * holds);
    return { ...wish, turn: wish.turn + towards(this.azimuth + aside.azimuth, Math.atan2(dx, -dz)) * k, tilt: wish.tilt + (0.8 * Math.atan2(dy, Math.hypot(dx, dz)) - this.pitch - aside.pitch) * k };
  }

  /** The eye looks where the gaze leads. */
  private face() {
    Object.assign(this.aside, { azimuth: 0, pitch: 0, turn: 0, tilt: 0 });
  }

  /** One looks around the craft, which keeps to its way; `wish` is null when one does not: the eye comes back behind it, by the shorter side. */
  private glance(dt: number, wish: Wish | null) {
    const { aside } = this;
    if (wish) {
      const high = THREE.MathUtils.lerp(ORBIT.high, AROUND.high, THREE.MathUtils.smoothstep(this.flight.height, AROUND.from, AROUND.to));
      aside.azimuth = wrap(aside.azimuth + wish.turn);
      aside.pitch = Math.min(Math.max(this.pitch + aside.pitch + wish.tilt, ORBIT.low), high) - this.pitch;
      aside.turn = aside.tilt = 0;
    } else if (this.calm || Math.hypot(aside.azimuth, aside.pitch, aside.turn, aside.tilt) < 1e-4) this.face();
    else {
      // a spring that never goes too far, exact whatever the length of the step
      const { back } = AROUND;
      const k = Math.exp(-back * dt);
      const [across, up] = [aside.turn + back * aside.azimuth, aside.tilt + back * aside.pitch];
      aside.azimuth = (aside.azimuth + across * dt) * k;
      aside.pitch = (aside.pitch + up * dt) * k;
      aside.turn = (aside.turn - back * across * dt) * k;
      aside.tilt = (aside.tilt - back * up * dt) * k;
    }
  }

  /** 0..1: how much of its speed the visitor is made to feel; none for those who asked for less movement. */
  get rush() {
    if (this.calm) return 0;
    const drive = this.garage?.on?.drive;
    const ship = this.fleet?.at;
    if (ship) return ship.kind === 'ray' ? SAILS.feels * THREE.MathUtils.smoothstep(ship.v, ...SAILS.rush) : 0;
    return drive ? RIDE.feels * THREE.MathUtils.smoothstep(Math.abs(drive.v), ...RIDE.rush) : this.flight.rush;
  }

  /** How fast one goes, whatever carries one, metres per second. */
  get velocity(): Readonly<THREE.Vector3> {
    return this.garage?.on || this.fleet?.at ? this.moves_ : this.flight.velocity;
  }

  /** 0..1: how hard the sand trembles where one is; nothing moves for those who asked for less movement. */
  get quake() {
    if (this.calm) return 0;
    const { pocket } = this;
    // felt as it is heard: later from farther away
    const away = pocket ? pocket.at.distanceTo(this.eye) : Infinity;
    const age = pocket && away < SHOCK.far ? pocket.age - away / 343 : -1;
    const shock = age > 0 ? Math.exp(-age / SHOCK.over) * (1 - away / SHOCK.far) : 0;
    return Math.max(this.hunt?.quake ?? 0, shock);
  }

  /** 0..1: how much of the light is left. */
  get light() {
    return (1 - (this.hunt?.dark ?? 0)) * (1 - this.harm.dark) * (1 - (this.site?.hoist.dark ?? 0)) * (1 - this.hop.dark);
  }

  /** 0..1: how much of the sand of the air one sees stream past. */
  get stream() {
    return this.rush * (1 - AROUND.shower * this.across);
  }

  /** Behind the craft, wherever one looks. */
  private follow(dt: number, aspect: number) {
    const f = this.flight;
    const t = f.clock;
    if (this.guided && (this.mode === 'boarding' || this.mode === 'waking')) {
      // the eyes light up first, seen from the front; then the wings open and beat, and one ends up behind the craft
      const k = this.known || this.calm ? 1 : smooth((t - ROUND[0]) / (ROUND[1] - ROUND[0]));
      this.azimuth = wrap(f.heading + (Math.PI + 42 * DEG) * k + Math.PI - 42 * DEG);
      this.pitch = (-1 - 8 * k) * DEG;
    } else if (this.guided) this.guided = t < FULL;
    const fast = THREE.MathUtils.smoothstep(f.speed, 8, 110);
    const tall = aspect > 1 ? 1 : 1.32;
    const { rush, aside } = this;
    const [azimuth, pitch] = [this.azimuth + aside.azimuth, this.pitch + aside.pitch];
    const beside = THREE.MathUtils.smoothstep(Math.hypot(aside.azimuth, aside.pitch), ...AROUND.aside);
    // brought down, one sees it from farther and farther
    this.back += ((this.harm.down ? DOWN[f.grounded ? 'lies' : 'falls'] : 1) - this.back) * ease(dt, DOWN.soon);
    const d = (21.5 + 5.5 * fast) * (1 - RUSH.close * rush * (1 - AROUND.close * beside)) * this.distance * tall * this.back;
    const dir = this.v.set(Math.sin(azimuth) * Math.cos(pitch), Math.sin(pitch), -Math.cos(azimuth) * Math.cos(pitch));
    // the camera is dragged along: one feels the craft pull away
    this.w.set(Math.sin(f.heading) * f.ahead + Math.cos(f.heading) * f.side, f.up, -Math.cos(f.heading) * f.ahead + Math.sin(f.heading) * f.side);
    this.lag.lerp(this.w.multiplyScalar(-0.055), ease(dt, 2.2));
    this.caught.lerp(f.velocity, ease(dt, 1.3));
    const up = 1.2 + 0.075 * d + DOWN.high * (this.back - 1);
    this.w.copy(dir).negate();
    const room = this.solids.free(f.position, this.w, 1.6, d) / d;
    this.reach += (room - this.reach) * ease(dt, room < this.reach ? 9 + 21 * beside : 1.4); // a gaze that sweeps round meets a stone at once
    this.across = beside * Math.sqrt(Math.max(1 - (dir.dot(f.velocity) / Math.max(f.velocity.length(), 1)) ** 2, 0));
    this.eye.copy(f.position).addScaledVector(dir, -d * this.reach).addScaledVector(this.lag, 1 - beside);
    this.eye.addScaledVector(this.w.subVectors(f.velocity, this.caught), -RUSH.leap * rush * (1 - beside));
    this.eye.y += up * (1 - AROUND.above * beside);
    // never under the sand, never behind a dune
    let lift = 0;
    for (const s of [1, 0.75, 0.5, 0.28]) {
      const x = f.position.x + (this.eye.x - f.position.x) * s;
      const z = f.position.z + (this.eye.z - f.position.z) * s;
      const y = f.position.y + (this.eye.y - f.position.y) * s;
      lift = Math.max(lift, (this.land.height(x, z, f.position.y) + 1.1 - y) / s);
    }
    this.eye.y += lift;
    this.lean += ((this.calm ? 0 : LEAN * f.roll * (1 - f.power.beaten)) - this.lean) * ease(dt, 3);
    this.turn.setFromEuler(this.e.set(pitch, -azimuth, -this.lean * Math.cos(aside.azimuth), 'YXZ')); // from the front it leans the other way
    if (lift > 0) {
      // keep the craft in the picture
      const down = Math.atan2(lift, d);
      this.turn.multiply(this.q.setFromAxisAngle(this.w.set(1, 0, 0), -down * 0.8));
    }
    if (rush > 0) {
      const { turned } = f.power;
      const hard = RUSH.shake * (rush * rush * (1 + RUSH.load * Math.max(f.weight - 1, 0)) + RUSH.jolt * rush * 13 * turned * Math.exp(-5 * turned));
      this.turn.multiply(this.q.setFromEuler(this.e.set(hard * tremble(t, 0), hard * tremble(t, 1), 0.6 * hard * tremble(t, 2))));
    }
    const target = (aspect > 1 ? 44 : 56) + 13 * fast + 5 * f.thrust + (aspect > 1 ? RUSH.wide : RUSH.tall) * rush * (1 - AROUND.open * beside);
    this.fov += (target - this.fov) * ease(dt, 2.4);
  }

  aim(camera: THREE.PerspectiveCamera) {
    camera.position.copy(this.eye);
    camera.quaternion.copy(this.turn);
    camera.fov = this.fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  }
}
