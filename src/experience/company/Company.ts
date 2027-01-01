import * as THREE from 'three';
import type { Armoury } from '../arms/Arm';
import { RULES, type ArmKind } from '../arms/kinds';
import { GATHER, type Call, type Word } from '../../content/calls';
import type { Camp } from '../../content/camps';
import { plainLook, tellLook, type Look } from '../../content/looks';
import type { Note } from '../../net/Lines';
import type { Craft } from '../craft/Craft';
import type { Body } from '../core/Temporal';
import { GUESTS } from '../core/Temporal';
import { CANNONS } from '../rides/Cannon';
import { GUNS, type Target } from '../play/Guns';
import type { Journey } from '../play/Journey';
import { PLACE } from '../scenes/ornithopter';
import type { Tally } from '../play/Tally';
import type { Site } from '../sietch/Site';
import type { Glow } from '../sietch/Walk';
import type { Tempest } from '../weather/Tempest';
import type { Land } from '../world/Land';
import type { Cast } from './Cast';
import type { Machine } from '../rides/Garage';
import { roomOf, type Garage } from '../rides/Garage';
import type { Fleet } from '../ships/Fleet';
import { BATTERIES } from '../ships/guns';
import { Guest, type Doing } from './Guest';
import { Echo, tellWay, type Way } from './Echo';
import type { Bond, Hunt } from '../play/Hunt';
import { Mirror } from './Mirror';
import { Own } from './Own';
import type { Pocket } from '../spice/Pocket';
import { bears, borne, fights, hearken, lookOf, owned, owns, sound, tell, understand, utter, type Fought, type Moment, type Riches, type Said } from './said';
import type { Figure } from './Figure';
import { Handful } from './Handful';
import { apart, slantRound, type Limb } from './Limbs';
import type { Obstacle } from '../play/Walker';
import { UNSEEN, type Shade } from './Shade';
import { Crew, FIRST } from '../folk/Crew';
import { Folk, HULL } from '../folk/Folk';

/**
 * Where each craft waits, one place each: flat sand, away from the stones and from one another; all look the same way. The first
 * ten around the one of the guided visit, the others 560 metres to the east, behind a dune: in an open desert each side begins
 * among its own, the Enclume between the two. Metres.
 */
export const PLACES = ([
  [PLACE.x, PLACE.z], [-1114, 1193], [-1142, 1271], [-1086, 1232], [-1170, 1232], [-1101, 1279], [-1155, 1185], [-1068, 1182], [-1065, 1263], [-1047, 1218],
  [-606, 984], [-633, 957], [-633, 1011], [-579, 957], [-579, 1011], [-660, 984], [-606, 930], [-606, 1038], [-552, 984], [-660, 930],
] as const)
  .map(([x, z], i) => (i ? { x, z, heading: PLACE.heading } : PLACE));
/** Seconds between two words: as one moves, as nothing changes. Among more than `many` others, as one moves with nobody closer than `alone`, metres: the server counts each word. */
const WORDS = { moving: 0.1, still: 1, many: 6, alone: 700, seldom: 0.2 };
/** Seconds before what someone looks like is asked for again, when it was lost on the way. */
const AGAIN = 6;
/** Farther than this from the eye, metres, nobody sees whether a craft casts a shadow on itself. */
const SHADED = 900;
/** The wings of a craft that close are followed on their own from one picture to the next, metres. */
const WINGED = 70;

/** Seconds for which what someone said stays over their head; for which one is shown whoever calls one to them, or the place they mean. */
const HEARD = { over: 7, shown: 25 };
/** Nobody shouts more than that: words in so many seconds. */
const SHOUTS = { most: 6, within: 5 };
/** What someone says they hit is only believed from that near, times what a bolt flies, and that many times per second, so many at once. */
const BELIEVED = { far: 1.4, rate: 11, most: 12 };
/** Whoever hits one is shown for so many seconds, even out of sight. */
const HOSTILE = 3;
/** One is told that one of those the game plays shot down another one no farther than that, metres. */
const NEWS = 900;
/** Those the game plays get their body once they are on foot that close, metres. */
const BROUGHT = 700;
/** Their name is only written from close by, and never through a dune: on foot, in their craft, as they shoot at one, metres; once it is, a little farther. */
const NAMED = { foot: 40, craft: 220, hostile: 600, kept: 1.15 } as const;
/** The sand that runs through the fingers of whoever gathers is seen from that near, metres: that of the nearest one; how much of it is spice, 0..1. */
const SIFTS = { from: 14, rich: 0.8 } as const;
/** Farther than this, metres, nobody can touch anybody. */
const NEAR = 2.6;
/**
 * Whoever walks towards someone goes round them, on the side they are on already, before their arms catch in one another:
 * from so far, wholly so near, metres from heart to heart; with how much of their pace, and how much of what they lose when
 * they touch. Closer than that to straight into them, metres: they stop there. A side once taken is kept, whatever an arm
 * held out does to them, until they are that far again, or walk another way (cosine of how much they turned). Arms held out
 * are gone round too, sooner: as soon as the way aside is that much of the way there is still to go, wholly at the second one.
 */
const ROUND = { from: 1.1, near: 0.6, much: 1.1, held: 0.8, straight: 0.05, sees: 2.2, left: 2.4, turned: 0.93, soon: [0.3, 0.55] } as const;
/** The craft that far from the great door may stand among the people of the rock, metres. */
const AMONG = 260;
/** Nobody loses more spice than that at once, grams, whatever they say. */
const MOST = 2000;
/** Shown at the border of the picture, what is out of sight: how far from the middle, 0..1, across and up. */
const BORDER = [0.9, 0.5] as const;
/** The place one means is shown that high over the sand, metres. */
const OVER = 2.5;

/** What is said between those who share a desert (server/src/index.js). */
export type Message =
  | { t: 'hi'; you: number; place: number; who: [id: number, place: number, name: string][]; worm: number; camp?: Camp; at?: number }
  | { t: 'camp'; camp: Camp }
  | { t: 'in'; id: number; place: number; name: string }
  | { t: 'out'; id: number }
  | { t: 'name'; id: number; name: string }
  | { t: 'worm'; id: number }
  | (Way & { id: number })
  | (Said & { id: number });

/**
 * What is written over someone: who, how far, where in the picture, 0..1; what they just said. Or over the place someone
 * means, `there`. Out of sight, it stands at the border, and `turn` is the way to it, radians, 0 to the right.
 */
export interface Mark {
  id: number;
  place: number;
  name: string;
  away: number;
  x: number;
  y: number;
  says: Word | null;
  there: Call | null;
  /** one means it oneself */
  mine: boolean;
  /** one hears them speak */
  speaks: boolean;
  /** they are on one's own side, or on the other; they shot their own */
  friend: boolean;
  foe: boolean;
  shame: boolean;
  /** they have just hit one */
  hostile: boolean;
  turn: number | null;
}

/** Someone who is here: what they look like, what they do, how far they are, metres, and the way to them, radians, 0 ahead, to the right. */
export interface Here {
  id: number;
  place: number;
  name: string;
  /** none: they have not said it yet */
  look: Look | null;
  doing: Doing;
  /** grams of spice they carry, and have aboard */
  held: number;
  stored: number;
  /** none: oneself, or nobody knows yet */
  away: number | null;
  turn: number;
  /** where they are; none: the same */
  at: Readonly<THREE.Vector3> | null;
  /** their microphone is open; one hears them speak */
  open: boolean;
  speaks: boolean;
  /** they are on one's own side; they shot their own; nobody plays them but the game */
  friend: boolean;
  shame: boolean;
  bot: boolean;
}

/** Someone whose voice may be heard: how far they are, metres, endless as long as nobody knows; on which side, -1..1; their microphone is open. */
export interface Voiced {
  id: number;
  away: number;
  side: number;
  open: boolean;
}

/** Someone said something: who, on which side of us, -1..1, how far, metres. */
export interface Heard extends Word {
  name: string;
  place: number;
  side: number;
  away: number;
}

/** Someone, by their name and their place; none: nobody one knows. */
export type Named = { name: string; place: number } | null;

/** The others in the same desert. Holds nothing of its own as long as nobody comes. */
export class Company {
  readonly solid = new THREE.Group();
  readonly air = new THREE.Group();
  readonly guests = new Map<number, Guest>();
  /** our clock, seconds; tests have their own */
  clock = () => performance.now() / 1000;
  onChange: ((what: 'in' | 'out', name: string, place: number) => void) | null = null;
  /** One learns which side someone is on, or they go over to the other; `ours`: one's own. */
  onSide: ((name: string, place: number, ours: boolean, first: boolean) => void) | null = null;
  onHeard: ((heard: Heard) => void) | null = null;
  /** what one is about to say; what each has said, and until when it is shown, seconds */
  private readonly utters: Word[] = [];
  private readonly spoken = new Map<number, { word: Word; over: number; shown: number; times: number[] }>();
  /** the places people mean, one each, and until when */
  private readonly places = new Map<number, { name: string; place: number; at: THREE.Vector3; until: number; call: Call | null }>();
  /** something of theirs has changed since the last picture */
  stirs = false;
  readonly bodies: Body[] = [];
  /** oneself, as one chooses what the others will see */
  readonly mirror: Mirror;
  /** and as one sees oneself, on foot */
  readonly own: Own;
  /** what they see */
  look: Look = plainLook(0);
  /** the spice one shares with them, once it is there */
  pocket: Pocket | null = null;
  /** the rock they live in: its door is the same for everyone */
  site: Site | null = null;
  /** those who live in it, whom nobody plays */
  folk: Folk | null = null;
  /** those the game plays in the open desert */
  readonly crew: Crew;
  /** what each side has brought home */
  tally: Tally | null = null;
  /** says something to the others, now */
  onSay: ((what: object) => void) | null = null;
  /** the light around whoever stands there */
  light: ((at: THREE.Vector3, glow: Glow) => void) | null = null;
  /** someone shoots, so many times more, that way */
  onShots: ((id: number, count: number, way: Readonly<THREE.Vector3>) => void) | null = null;
  /** the same on foot, with the arm they carry */
  onArms: ((id: number, kind: ArmKind, count: number, way: Readonly<THREE.Vector3>) => void) | null = null;
  /** their bolts hit one's craft, or oneself, so many times */
  onHit: ((craft: number, body: number, by: number) => void) | null = null;
  /** someone was brought down, by whom; someone shoots their own */
  onFall: ((who: Named, by: Named | 'me') => void) | null = null;
  onShame: ((who: Named) => void) | null = null;
  /** one shot someone who carried spice: so many grams */
  onSpoils: ((who: Named, grams: number) => void) | null = null;
  /** how many times one hit each of them: their craft, themselves */
  private readonly hits = new Map<number, [craft: number, body: number]>();
  /** what is still believed of what each says they hit */
  private readonly believed = new Map<number, { left: number; at: number }>();
  /** what two of them tell each other to open a line for their voices */
  onNote: ((id: number, note: Note) => void) | null = null;
  /** one's own microphone is open; who is heard speaking, 0: oneself */
  open = false;
  /** one has opened it once, in this desert */
  joined = false;
  speaks: (id: number) => boolean = () => false;
  /** who one is here, 0: alone; in which place; who leads the Gouffre, 0: nobody; what they say of it; when one last said something of it, seconds */
  private me = 0;
  private mine = 0;
  private leads = 0;
  private readonly echo = new Echo();
  private telling = -Infinity;
  readonly bond: Bond = ((company) => ({
    told() {
      const { leads, me, guests, echo } = company;
      if (!leads || leads === me) return null;
      const now = company.clock();
      // as long as whoever leads it now has not said a word, what the one before them said
      return echo.silent(now) ? null : echo.at(guests.get(echo.by)?.memory.time(now) ?? null, now);
    },
    get free() {
      const { me, leads, echo } = company;
      return me > 0 && (leads === 0 || (leads !== me && echo.silent(company.clock())));
    },
    take(yes: boolean) {
      company.lead(yes);
    },
  }))(this);
  /** those who left: whoever comes takes what they had */
  private readonly free: Guest[] = [];
  private readonly box = new THREE.BoxGeometry(1, 1, 1);
  /** what the nearest of those who gather has in their hand, and what the sun sees of them */
  private readonly sifted = { uCraftShadow: { value: null as THREE.Texture | null }, uCraftMatrix: { value: new THREE.Matrix4() }, uCraftSoft: { value: new THREE.Vector4() } };
  private readonly sifts: Handful;
  private told = { at: -Infinity, text: '' };
  private readonly v = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly palm = new THREE.Matrix4();
  /** someone was shot on foot, and falls on the sand there */
  onDrop: ((at: Readonly<THREE.Vector3>, id: number) => void) | null = null;
  /** what is to the right of the picture */
  private readonly right = new THREE.Vector3(1, 0, 0);

  constructor(private readonly craft: Craft, private readonly land: Land, private readonly uniforms: Record<string, THREE.IUniform>, private readonly cast: Cast) {
    const { figure, shade } = (this.mirror = new Mirror(land, uniforms, this.box, cast));
    this.own = new Own(land, uniforms, this.box, cast);
    this.crew = new Crew(this, craft, land, cast.phone);
    this.sifts = new Handful({ ...uniforms, ...this.sifted }, cast.phone);
    this.solid.add(figure.group, this.own.figure.group, this.own.whole.group, this.own.handful.group, this.sifts.group);
    this.air.add(shade.mesh, this.own.shade.mesh, this.own.under.mesh);
  }

  /** Nobody else is there at all. */
  get empty() {
    return !this.guests.size && !this.crew.all.size;
  }

  /** Those who play, then those the game plays. */
  *everyone(): Generator<[number, Guest]> {
    yield* this.guests;
    yield* this.crew.all;
  }

  /** They are still in this desert, whether one can say where or not. */
  knows(id: number) {
    return this.guests.has(id) || this.crew.all.has(id);
  }

  /** Somebody lives in that rock. `calm`: for those who asked their machine to move less. */
  inhabit(site: Site, calm: boolean) {
    this.site = site;
    this.folk = new Folk(site, this.land, this.uniforms, this.box, this.cast, calm);
    this.solid.add(this.folk.solid);
    this.air.add(this.folk.air);
    return this.folk;
  }

  /** Them, a moment further; `hour`: seconds since the first day. */
  live(dt: number, hour: number, journey: Journey) {
    this.lived += dt;
    if (!this.folk) return;
    const feet = [...this.everyone()].map(([, g]) => g).filter((g) => g.shown && g.onFoot).map((g) => g.figure.waist);
    this.folk.step(dt, hour, journey, feet, this.hulls(this.folk.heart, HULL.long, HULL.wide, AMONG));
  }
  /** seconds they have lived since the last picture */
  private lived = 0;

  /** Everybody may carry one of those from now on. */
  equip(armoury: Armoury) {
    this.armoury = armoury;
    for (const one of [this.own, ...this.guests.values(), ...this.free, ...this.crew.all.values(), ...this.crew.free]) this.solid.add(one.equip(armoury).group);
    this.solid.add(this.own.whole.arm!.group);
  }
  private armoury: Armoury | null = null;

  /** Everybody may ride one of those from now on. */
  garage: Garage | null = null;

  /** The ships are the same for everyone from now on. */
  share(fleet: Fleet) {
    this.fleet = fleet;
    fleet.convoy.others = ((company) => ({
      get self() {
        return company.me;
      },
      ids: () => company.guests.keys(),
      ships: (id: number) => company.guests.get(id)?.memory.at(company.clock())?.ships ?? null,
    }))(this);
  }
  private fleet: Fleet | null = null;

  /** Where the others are. */
  *spread(): Generator<Readonly<THREE.Vector3>> {
    for (const g of this.guests.values()) if (g.shown) yield g.above;
  }

  /** Somebody else stands there, or their craft does: `far`, metres. */
  crowds(x: number, z: number, far: number) {
    for (const [, g] of this.everyone()) {
      if (!g.shown) continue;
      const { position: p } = g.craft.group;
      if (g.stood && Math.hypot(p.x - x, p.z - z) < far) return true;
      if (g.onFoot && Math.hypot(g.figure.waist.x - x, g.figure.waist.z - z) < far && !this.fleet?.haul.holds(g.figure.waist)) return true;
    }
    return false;
  }

  /** The machines of the others that go somewhere. */
  *driven(): Generator<Machine> {
    for (const g of this.guests.values()) if (g.shown && g.on) yield g.on;
  }

  make() {
    const g = new Guest(this.craft.twin(), this.land, this.uniforms, this.box, this.cast.phone);
    if (this.armoury) this.solid.add(g.equip(this.armoury).group);
    this.solid.add(g.craft.group, g.figure.group);
    this.air.add(g.shades.craft.mesh, g.shades.figure.mesh);
    return g;
  }

  private come(id: number, place: number, name: string) {
    if (this.guests.has(id)) return;
    const g = this.free.pop() ?? this.make();
    g.come(place, name);
    this.guests.set(id, g);
  }

  /** They look like that; brought now, if nobody did before. */
  private dress(g: Guest, look: Look) {
    // those the game plays are only brought once somebody could see them on foot
    if (g.bot && !g.figure.dressed && !(g.onFoot && g.figure.waist.distanceTo(this.eye) < BROUGHT)) return void (g.look = look);
    if (g.bot && !g.figure.dressed && g.look && !g.asked) [g.look, g.asked] = [null, true];
    const was = g.look;
    if (was?.who === look.who && was.cloak === look.cloak && was.camp === look.camp) return;
    g.look = look;
    if (was?.who === look.who) return was.cloak === look.cloak ? undefined : g.figure.wear(look.cloak);
    this.cast.call(look.who).then((kind) => {
      if (g.look?.who !== look.who) return; // they left, or changed
      g.figure.wear(g.look.cloak);
      g.figure.dress(kind);
    }, (e: unknown) => {
      console.warn(e);
      g.asked = false;
      window.setTimeout(() => g.look === look && (g.look = null), 1000 * AGAIN); // asked for at their next word
    });
  }

  hear(m: Message) {
    if (m.t === 'hi') {
      this.rest();
      [this.me, this.mine, this.leads] = [m.you, m.place, m.worm];
      this.echo.await(this.clock());
      this.told.at = -Infinity;
      for (const [id, place, name] of m.who) {
        this.come(id, place, name);
        this.guests.get(id)!.greeted = true;
      }
      if (m.who.length) this.fleet?.convoy.join();
    } else if (m.t === 'worm') {
      if (m.id !== this.leads) this.echo.await(this.clock());
      this.leads = m.id;
    } else if (m.t === 'way') {
      if (m.id === this.leads) this.echo.hear(m, this.clock());
    } else if (m.t === 'in') {
      this.come(m.id, m.place, m.name);
    } else if (m.t === 'name') {
      const g = this.guests.get(m.id);
      if (!g) return;
      g.name = m.name;
      if (!g.greeted) this.onChange?.('in', g.name, g.place);
      g.greeted = true;
    } else if (m.t === 'out') {
      const g = this.guests.get(m.id);
      if (!g) return;
      this.onChange?.('out', g.name, g.place);
      this.guests.delete(m.id);
      this.fleet?.convoy.gone(m.id);
      this.spoken.delete(m.id);
      this.places.delete(m.id);
      this.hits.delete(m.id);
      this.believed.delete(m.id);
      g.leave();
      this.free.push(g);
    } else if (m.t === 's' && m.v) this.onNote?.(m.id, m.v);
    else if (m.t === 's') {
      const g = this.guests.get(m.id);
      if (!g) return;
      this.learn(m.id, g, m);
      this.crew.hits(m.id, m);
      if (m.z) this.crew.hear(m.id, m.z);
    }
  }

  /** What someone says of themselves, or what is said of someone the game plays. */
  learn(id: number, g: Guest, m: Said) {
    const moment = understand(m);
    if (moment) {
      g.memory.hear(moment, this.clock());
      g.open = m.m === 1;
      if (!g.bot) g.joined = m.j === 1;
      const before = g.look?.camp ?? g.camp;
      this.dress(g, lookOf(m) ?? plainLook(g.place));
      g.camp = g.look?.camp ?? before;
      if (g.camp !== before && !g.bot) this.onSide?.(g.name, g.place, g.camp === this.look.camp, before === null);
      if (sound(m.o, 2)) this.site?.hear(m.o);
      if (sound(m.b)) this.tally?.hear(m.b);
      if (!g.bot) this.fleet?.convoy.hear(id, moment.ships);
      const owns_ = owns(m);
      this.pocket?.hear(id, owns_.turn, owns_.mine, owns_.known);
      g.armed = bears(m);
      this.fight(id, g, fights(m), moment, owns_);
      Object.assign(g.riches, { held: owns_.held, stored: owns_.stored });
    }
    const word = hearken(m);
    if (word) this.heed(id, g, word);
  }

  /** What someone says of their guns: they count what they do, one only takes what is new. */
  private fight(id: number, g: Guest, said: Fought, { craft, foot, rides, ships }: Moment, { dropped }: Riches) {
    const { fought } = g;
    const more = (now: number, before: number) => (now > before ? now - before : 0); // the first time: nothing
    const shots = more(said.shots, fought.shots);
    const [azimuth, pitch] = said.way;
    if (shots) this.onShots?.(id, shots, this.v.set(Math.sin(azimuth) * Math.cos(pitch), Math.sin(pitch), -Math.cos(azimuth) * Math.cos(pitch)));
    if (g.fought.arms !== undefined && g.armed) {
      const count = more(g.armed.shots, g.fought.arms);
      const [a, up] = g.armed.way;
      if (count && foot) this.onArms?.(id, g.armed.kind, count, this.v.set(Math.sin(a) * Math.cos(up), Math.sin(up), -Math.cos(a) * Math.cos(up)));
    }
    fought.arms = g.armed?.shots ?? NaN;
    const helm = ships.find((s) => s.held);
    const there = foot && !helm && (rides ? CANNONS[rides.kind].far : g.armed?.drawn ? RULES[g.armed.kind].far : 0);
    const shooter = helm ? BATTERIES[helm.which ? 'ray' : 'anvil'].far : there || (craft.stands ? 0 : GUNS.far);
    const [, on, body] = said.hits.find(([who]) => who === this.me) ?? [0, 0, 0];
    let [a, b] = [more(on, fought.craft), more(body, fought.body)];
    if ((a || b) && shooter) {
      const now = this.clock();
      const trust = this.believed.get(id) ?? { left: BELIEVED.most, at: now };
      trust.left = Math.min(BELIEVED.most, trust.left + (now - trust.at) * BELIEVED.rate);
      trust.at = now;
      this.believed.set(id, trust);
      a = Math.min(a, Math.floor(trust.left));
      b = Math.min(b, Math.floor(trust.left) - a);
      trust.left -= a + b;
      const from = helm ? this.v.fromArray(helm.ship.at) : there ? this.v.set(foot.at[0], this.land.height(...foot.at), foot.at[1]) : this.v.set(...craft.at);
      if ((a || b) && Math.min(from.distanceTo(this.craft.group.position), from.distanceTo(this.eye)) < BELIEVED.far * shooter + 20) {
        g.hostile = now + HOSTILE;
        this.onHit?.(a, b, id);
      }
    }
    if (more(said.falls, fought.falls)) {
      const mine = said.by === this.me;
      // those the game plays bring one another down all over the desert: only what one could see is told
      if (mine || !g.bot || said.by < FIRST || g.above.distanceTo(this.eye) < NEWS) this.onFall?.(g, mine ? 'me' : this.named(said.by));
      // nobody grows rich on their own side
      if (mine && dropped > 0 && !this.friend(g)) this.onSpoils?.(g, Math.min(dropped, MOST));
    }
    if (said.shame && !g.shame) this.onShame?.(g);
    Object.assign(fought, { shots: said.shots, craft: on, body, falls: said.falls });
    g.hurt = said.hurt;
    g.shame = said.shame;
  }

  /** Who that is, by their number. */
  named(id: number): Named {
    return this.guests.get(id) ?? this.crew.all.get(id) ?? null;
  }

  /** One's own bolt hit someone. */
  strike(id: number, what: 'craft' | 'body', worth = 1) {
    const hits = this.hits.get(id) ?? [0, 0];
    hits[what === 'craft' ? 0 : 1] += worth;
    this.hits.set(id, hits);
    if (id >= FIRST) this.crew.strike(this.me, id, what === 'craft' ? worth : 0, what === 'body' ? worth : 0);
  }

  /** They chose the same side; whoever shot their own is on none. */
  private friend(g: Guest) {
    return g.look !== null && g.look.camp === this.look.camp && !g.shame;
  }

  /** Who one may hit. */
  targets(): readonly Target[] {
    const all: Target[] = [];
    for (const [id, g] of this.everyone()) {
      if (!g.shown) continue;
      const { sails } = g;
      const ray = sails?.kind === 'ray' ? sails.ray.group : null;
      // whoever holds the helm of the Enclume is behind its iron
      all.push({ id, craft: ray ?? g.craft.group, going: g.going, swept: ray !== null || g.craft.power.swept, waist: g.onFoot && !sails ? g.figure.waist : null, walks: g.walks, rides: g.on, sails, friend: this.friend(g) });
    }
    return all;
  }

  /** What is told of one's own guns, and of what the others did. */
  private fighting({ guns, harm }: Journey): Partial<Said> {
    const two = (x: number) => Number(x.toFixed(2));
    const three = (x: number) => Number(x.toFixed(3));
    return {
      ...(guns?.shots && { g: [guns.shots, three(Math.atan2(guns.way.x, -guns.way.z)), three(Math.asin(guns.way.y))] }),
      ...(this.hits.size && { h: [...this.hits].map(([id, [craft, body]]) => [id, craft, body]) }),
      ...((harm.hurt > 0 || harm.falls > 0 || harm.shame > 0) && { d: [two(harm.hurt), harm.falls, harm.by, harm.shame > 0 ? 1 : 0] }),
    };
  }

  /** One says something to the others; false: nobody can hear it. */
  speak(word: Word) {
    if (!this.me || this.utters.length > 3) return false;
    this.utters.push(word);
    this.point(word);
    return true;
  }

  /** One shows a place, be it to nobody but oneself. */
  point({ at, call }: Word) {
    if (at) this.mean(this.me, '', 0, at, call);
  }

  private heed(id: number, { name, place, above, shown }: Guest, word: Word) {
    const now = this.clock();
    const times = (this.spoken.get(id)?.times ?? []).filter((t) => now - t < SHOUTS.within);
    if (times.length >= SHOUTS.most) return;
    times.push(now);
    this.spoken.set(id, { word, over: now + HEARD.over, shown: now + (GATHER.includes(word.call) ? HEARD.shown : HEARD.over), times });
    if (word.at) this.mean(id, name, place, word.at, word.call);
    const v = this.v.copy(above).sub(this.eye);
    const away = shown ? v.length() : 0;
    this.onHeard?.({ ...word, name, place, away, side: away > 1 ? v.dot(this.right) / away : 0 });
  }

  /** They mean that place. */
  private mean(id: number, name: string, place: number, [x, z]: [number, number], call: Call | null) {
    this.places.set(id, { name, place, call, at: new THREE.Vector3(x, this.land.height(x, z) + OVER, z), until: this.clock() + HEARD.shown });
  }

  /** Tells one of them how to open a line. */
  note(v: Note) {
    this.onSay?.({ t: 's', v });
  }

  /** Who one is here, 0: alone. */
  get self() {
    return this.me;
  }

  /** Both have opened their microphone, now or before: a line for their voices may be made. */
  agrees(id: number) {
    return this.joined && this.guests.get(id)?.joined === true;
  }

  /** One is about to stand there: nobody goes through anybody. Moves that place aside, and takes from one's pace what goes into them. */
  bump(at: THREE.Vector3, speed: THREE.Vector2, wants: Readonly<THREE.Vector2>) {
    this.touched = this.aside(at, speed, wants);
  }
  /** whom one goes round, on which side of them, 1 or -1, and which way one was walking */
  private readonly round = { who: null as Figure | null, side: 0, way: new THREE.Vector2() };
  /** The side one goes round them on, 0: none, one walks straight into them. `flat`: metres between the two; `off`: how far on one side of them one would go by. */
  private sideOf(who: Figure, flat: number, off: number, wx: number, wz: number) {
    const { round } = this;
    const same = round.who === who;
    if (!wx && !wz) return same ? round.side : 0;
    if (same && flat < ROUND.left && round.way.x * wx + round.way.y * wz > ROUND.turned) return round.side;
    if (same) round.who = null;
    const side = Math.abs(off) > ROUND.straight ? Math.sign(off) : 0;
    if (side && flat < ROUND.sees) {
      [round.who, round.side] = [who, side];
      round.way.set(wx, wz);
    }
    return side;
  }
  private aside(at: THREE.Vector3, speed: THREE.Vector2, wants: Readonly<THREE.Vector2> | null = null) {
    let mine: readonly Limb[] | null = null;
    let moved = false;
    for (const figure of this.standing(at)) {
      const { waist } = figure;
      if (Math.hypot(at.x - waist.x, at.z - waist.z) > NEAR || Math.abs(at.y + 0.9 - waist.y) > NEAR) continue;
      mine ??= this.own.limbs(at);
      const theirs = figure.limbs();
      // from heart to heart
      const [dx, dz] = [mine[0].a.x - theirs[0].a.x, mine[0].a.z - theirs[0].a.z];
      const flat = Math.hypot(dx, dz);
      // how far on their left or on their right one would go by
      const will = wants?.length() ?? 0;
      const [gx, gz] = will > 0.2 ? [wants!.x / will, wants!.y / will] : [0, 0];
      const off = dz * gx - dx * gz;
      const aims = -(dx * gx + dz * gz) / Math.max(flat, 1e-3);
      const side = this.sideOf(figure, flat, off, gx, gz);
      const round = (pace: number) => ([speed.x, speed.y] = [speed.x - gz * pace * side, speed.y + gx * pace * side]);
      if (aims > 0 && side) {
        const goes = (speed.y * gx - speed.x * gz) * side;
        const [near, slant] = [1 - THREE.MathUtils.smoothstep(flat, ROUND.near, ROUND.from), slantRound(mine, theirs, gx, gz, side)];
        const should = will * Math.max(ROUND.much * aims * near, Math.min(ROUND.much, slant) * THREE.MathUtils.smoothstep(slant, ...ROUND.soon));
        if (goes < should) round(should - goes);
      }
      const away = flat > 1e-3 ? this.a.set(dx / flat, dz / flat) : this.a.set(1, 0);
      const { way } = this.round;
      const aside = apart(mine, theirs, away, this.b, side ? this.c.set(-way.y * side, way.x * side) : null);
      const far = aside.length();
      if (far < 1e-4) continue;
      moved = true;
      at.x += aside.x;
      at.z += aside.y;
      for (const { a, b } of mine) for (const p of [a, b]) [p.x, p.z] = [p.x + aside.x, p.z + aside.y];
      const into = Math.min(0, speed.dot(aside.divideScalar(far)));
      speed.addScaledVector(aside, -into);
      if (aims > 0 && side) round(-into * ROUND.held);
    }
    return moved;
  }
  /** Everybody one could walk into there. */
  private *standing(at: Readonly<THREE.Vector3>) {
    for (const [, g] of this.everyone()) if (g.shown && g.onFoot) yield g.figure;
    if (this.folk) yield* this.folk.close(at, NEAR);
  }
  /** Everybody has moved an arm or a leg since: nothing of one's body is left in theirs. One's eyes go with it. */
  part({ mode, walker, eye }: Journey) {
    if (mode !== 'walking') return;
    const { x, z } = walker.position;
    if (!this.aside(walker.position, walker.speed)) return;
    this.touched = true;
    const [dx, dz] = [walker.position.x - x, walker.position.z - z];
    this.own.carry(dx, dz);
    [eye.x, eye.z] = [eye.x + dx, eye.z + dz];
  }
  /** someone is in one's way */
  touched = false;
  private readonly a = new THREE.Vector2();
  private readonly b = new THREE.Vector2();
  private readonly c = new THREE.Vector2();

  /** The craft of the others that stand on the sand, or nearly: one walks around them. */
  hulls(near: Readonly<THREE.Vector3>, long: number, wide: number, within = 3 * long): Obstacle[] {
    const all: Obstacle[] = [];
    for (const [, { shown, craft }] of this.everyone()) {
      const { x, y, z } = craft.group.position;
      if (!shown || Math.hypot(x - near.x, z - near.z) > within) continue;
      const over = 1 - THREE.MathUtils.smoothstep(y - this.land.height(x, z, y), 4, 8);
      if (over <= 0) continue;
      const ahead = this.v.set(0, 0, 1).applyQuaternion(craft.group.quaternion);
      all.push({ x, z, heading: Math.atan2(ahead.x, -ahead.z), long: long * over, wide: wide * over });
    }
    for (const g of this.guests.values()) for (const m of g.machines) if (m.shown && Math.hypot(m.drive.x - near.x, m.drive.z - near.z) < within) all.push(roomOf(m));
    return all;
  }

  /** Everyone else, for their voices, and where they are: from where one stands, not from the eye. Who is silent for a while is still there: their line is kept. */
  voiced(journey: Journey): Voiced[] {
    const from = this.stands(journey);
    const all: Voiced[] = [];
    for (const [id, { shown, above, open }] of this.guests) {
      const v = this.v.copy(above).sub(from);
      const away = shown ? v.length() : Infinity;
      all.push({ id, away, side: shown && away > 1 ? v.dot(this.right) / away : 0, open });
    }
    return all;
  }

  private stands({ mode, flight, walker }: Journey) {
    return mode === 'flying' || mode === 'boarding' || mode === 'waking' || mode === 'ready' ? flight.position : walker.position;
  }

  /** One leads the Gouffre from now on, or lets it go. */
  private lead(yes: boolean) {
    if (!this.me || (yes ? this.leads === this.me : this.leads !== this.me)) return;
    this.leads = yes ? this.me : 0;
    this.echo.forget();
    this.telling = -Infinity;
    this.onSay?.({ t: 'worm', take: yes });
  }

  /** What to say of the Gouffre now, if one leads it. */
  lore(hunt: Hunt | null, paused = false): Way | null {
    if (!hunt || !this.me || this.leads !== this.me || hunt.deed === 'away') return null;
    // one who only waits lets it go
    if (paused) return this.lead(false), null;
    const now = this.clock();
    if (now - this.telling < WORDS.moving - 0.004) return null;
    this.telling = now;
    return tellWay(hunt.tells, now);
  }

  /** The line is cut: nobody says anything any more. */
  cut() {
    this.rest();
  }

  /** Nobody is near enough to see whether one says it a moment later; whoever speaks for those the game plays always says it at once. */
  private remote({ eye }: Journey) {
    if (this.guests.size <= WORDS.many || this.crew.leads) return false;
    for (const g of this.guests.values()) if (!g.shown || g.above.distanceTo(eye) < WORDS.alone) return false;
    return true;
  }

  /** What to say of oneself now, if anything. */
  tell(journey: Journey, paused = false): Said | null {
    if (journey.mode === 'arriving') return null; // nobody sees them yet
    const now = this.clock();
    const word = this.utters.shift();
    if (!word && now - this.told.at < (this.remote(journey) ? WORDS.seldom : WORDS.moving) - 0.004) return null;
    const said: Said = { ...tell(journey, now, paused), l: tellLook(this.look), ...(this.open && { m: 1 as const }), ...(this.joined && { j: 1 as const }), ...this.fighting(journey), a: borne(journey), e: owned(journey), ...(this.site?.moved && { o: this.site.told }), b: journey.tally.told, z: this.crew.tells };
    if (word) return { ...said, w: utter(word) };
    const text = JSON.stringify([said.c, said.f, said.l, said.m, said.j, said.g, said.h, said.a, said.d, said.k, said.q, said.e, said.o, said.b, said.z, said.r, said.u, said.p]);
    if (text === this.told.text && now - this.told.at < WORDS.still) return null;
    this.told = { at: now, text };
    return said;
  }

  step(dt: number) {
    const now = this.clock();
    this.stirs = this.mirror.on;
    if (this.mirror.on) this.mirror.step(dt);
    for (const [id, g] of this.everyone()) {
      g.from.copy(this.eye);
      g.step(dt, now, this.garage, this.fleet);
      if (g.dropped) this.onDrop?.(g.figure.waist, id);
      g.dropped = false;
      // the lift of the sietch goes with whoever is in it
      if (g.shown && g.onFoot && g.figure.raised > 0) this.site?.follow(g.figure.goes);
      this.stirs ||= g.moved;
    }
    this.sift(dt);
  }

  /** Grains run through the fingers of whoever gathers close by. */
  private sift(dt: number) {
    let near: number = SIFTS.from;
    let who: Figure | null = null;
    for (const [, { shown, onFoot, figure }] of this.everyone()) {
      const away = shown && onFoot && figure.handful ? figure.waist.distanceTo(this.eye) : Infinity;
      if (away < near) [near, who] = [away, figure];
    }
    if (!who) return this.sifts.hide();
    const { uCraftShadow, uCraftMatrix, uCraftSoft } = who.shadow;
    this.sifted.uCraftShadow.value = uCraftShadow.value;
    this.sifted.uCraftMatrix.value = uCraftMatrix.value;
    this.sifted.uCraftSoft.value = uCraftSoft.value;
    const { x, y, z } = this.v.setFromMatrixPosition(who.palm(this.palm));
    this.sifts.step(dt, this.palm, who.handful!, SIFTS.rich, this.land.height(x, z, y));
  }

  /** `focal`: pixels drawn per radian; `fine`: those of the finished picture. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, focal: number, fine = focal) {
    this.bodies.length = 0;
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    for (const [, { shown, craft, figure, onFoot, shades, body, machines, on }] of this.everyone()) {
      craft.group.visible = shown;
      if (!shown) continue;
      const at = craft.group.position;
      const away = at.distanceTo(this.eye);
      craft.settle(this.land.height(at.x, at.z, at.y));
      if (away < SHADED || !craft.shadow.uCraftShadow.value) craft.update(renderer, sun);
      craft.choose(camera);
      for (const limb of craft.limbs) if (limb.stirs && away < WINGED) this.bodies.push(limb);
      const { x, y, z, w } = craft.shadow.uCraftAt.value;
      if (away < SHADED) shades.craft.lay(this.v.set(x, y, z), w, sun, this.land, this.eye);
      else shades.craft.mesh.visible = false;
      this.bodies.push(body);
      // they are seen in the shadow of what carries them: it must be there first
      if (on && !on.ride.shadow.uCraftShadow.value) on.ride.draw(renderer, this.eye, sun, null);
      // nobody is seen through the glass of their craft
      this.person(figure, shades.figure, onFoot, renderer, sun, fine);
      for (const m of machines) {
        if (!m.shown) continue;
        m.ride.draw(renderer, this.eye, sun, m === on && figure.dressed ? figure : null);
        this.bodies.push(m.ride);
        this.stirs ||= m.ride.stirs;
        m.ride.stirs = false;
      }
      if (onFoot && figure.arm?.group.visible) this.bodies.push(figure.arm);
    }
    const { mirror } = this;
    this.person(mirror.figure, mirror.shade, mirror.on, renderer, sun, fine);
    this.oneself(renderer, camera, sun, fine);
    const { whole, under, rides } = this.own;
    const parted = this.own.parted || rides;
    this.person(whole, under, parted, renderer, sun, fine);
    if (parted && whole.arm?.group.visible) this.bodies.push(whole.arm);
    this.stirs ||= parted;
    if (this.folk) this.stirs = this.folk.draw(this.lived, renderer, camera, sun, fine, this.light, this.bodies) || this.stirs;
    this.lived = 0;
    if (this.bodies.length > GUESTS) {
      const far = (b: Body) => this.v.setFromMatrixPosition(b.matrix).distanceTo(this.eye) / b.reach;
      this.bodies.sort((a, b) => far(a) - far(b));
    }
  }

  /** One's own body, when one looks down at it; its shadow, wherever that falls. */
  private oneself(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, fine: number) {
    const { on, figure, shade } = this.own;
    figure.group.visible = shade.mesh.visible = false;
    if (!on) return;
    const seen = this.own.seen(camera, sun);
    const { arm } = figure;
    if (arm) arm.group.visible = false;
    if (!seen.shadow) return;
    figure.see(0, fine);
    this.light?.(figure.waist, figure.glow.uGlow.value);
    figure.group.visible = true;
    if (arm) arm.group.visible = this.own.armed;
    const from = figure.sunward(sun);
    figure.shade(renderer, from);
    shade.lay(figure.waist, figure.reach, from, this.land, this.eye);
    figure.bare();
    figure.group.visible = seen.self;
    if (arm) arm.group.visible = seen.self && this.own.armed;
    if (!seen.self) return;
    this.bodies.push(figure);
    if (arm && this.own.armed) this.bodies.push(arm);
    this.stirs ||= this.own.moved;
    this.own.moved = false;
  }

  private person(figure: Figure, shade: Shade, there: boolean, renderer: THREE.WebGLRenderer, sun: THREE.Vector3, fine: number) {
    figure.group.visible = figure.dressed && there;
    shade.mesh.visible = false;
    if (!figure.group.visible) return;
    const far = figure.waist.distanceTo(this.eye);
    figure.see(far, fine);
    this.light?.(figure.waist, figure.glow.uGlow.value);
    if (far < UNSEEN.figure) {
      const from = figure.sunward(sun);
      figure.shade(renderer, from);
      // the shadow on the sand of whoever rides is in that of what carries them
      if (!figure.carried) shade.lay(figure.waist, figure.reach, from, this.land, this.eye);
    }
    this.bodies.push(figure);
  }

  /** Everyone who is here, oneself first, then as they came; oneself alone as long as the line is cut. */
  roll(journey: Journey, camera: THREE.PerspectiveCamera): Here[] {
    const { mode } = journey;
    const doing: Doing = mode === 'flying' ? 'flies' : mode === 'boarding' || mode === 'waking' || mode === 'ready' ? 'sits' : mode === 'kneeling' ? 'gathers' : mode === 'riding' ? 'rides' : mode === 'sailing' ? 'sails' : 'walks';
    const from = this.stands(journey);
    const ahead = camera.getWorldDirection(this.v);
    const azimuth = Math.atan2(ahead.x, -ahead.z);
    const all: Here[] = [{ id: this.me, place: this.mine, name: '', look: this.look, doing, held: journey.gather.held, stored: journey.gather.stored, away: null, turn: 0, at: null, open: this.open, speaks: this.speaks(0), friend: false, shame: journey.harm.shame > 0, bot: false }];
    for (const [id, g] of this.everyone()) {
      const { place, name, look, doing, riches, shown, above, open, shame } = g;
      const { x, y, z } = above;
      const turn = Math.atan2(x - from.x, from.z - z) - azimuth;
      all.push({ id, place, name, look, doing, ...riches, away: shown ? Math.hypot(x - from.x, y - from.y, z - from.z) : null, turn: Math.atan2(Math.sin(turn), Math.cos(turn)), at: shown ? above : null, open, speaks: this.speaks(id), friend: this.friend(g), shame, bot: g.bot });
    }
    return all;
  }

  /** Who is where in the picture. Out of sight, only those who speak, or just called one to them, and the places people mean. */
  marks(camera: THREE.PerspectiveCamera, tempest: Tempest | null = null): Mark[] {
    const marks: Mark[] = [];
    const now = this.clock();
    for (const [id, g] of this.everyone()) {
      if (!g.shown || (g.bot && !(g.named = this.close(g, camera.position, now)))) continue;
      const said = this.spoken.get(id);
      const speaks = this.speaks(id);
      const called = speaks || now < g.hostile || (said !== undefined && now < said.shown);
      // in a sandstorm one knows nobody any more, unless they call
      if (!called && tempest && tempest.between(camera.position, g.above) < 0.1) continue;
      this.mark(marks, camera, g.above, called, { id, place: g.place, name: g.name, says: said && now < said.over ? said.word : null, there: null, mine: false, speaks, friend: this.friend(g), foe: g.look !== null && g.look.camp !== this.look.camp, shame: g.shame, hostile: now < g.hostile });
    }
    for (const [id, { name, place, at, until, call }] of this.places) {
      if (now > until) this.places.delete(id);
      else this.mark(marks, camera, at, true, { id: -id, place, name, says: null, there: call ?? 'there', mine: id === this.me, speaks: false, friend: false, foe: false, shame: false, hostile: false });
    }
    return marks;
  }

  /** One of those the game plays is near enough, and in sight, for their name to be written. */
  private close(g: Guest, eye: Readonly<THREE.Vector3>, now: number) {
    const at = g.above;
    const far = now < g.hostile ? NAMED.hostile : g.onFoot ? NAMED.foot : NAMED.craft;
    const away = at.distanceTo(eye);
    if (away > far * (g.named ? NAMED.kept : 1)) return false;
    if (now < g.hostile) return true;
    for (let i = 1; i < 12; i++) {
      const k = i / 12;
      const y = THREE.MathUtils.lerp(eye.y, at.y, k);
      if (this.land.height(THREE.MathUtils.lerp(eye.x, at.x, k), THREE.MathUtils.lerp(eye.z, at.z, k), y) > y) return false;
    }
    return true;
  }

  private mark(marks: Mark[], camera: THREE.PerspectiveCamera, at: Readonly<THREE.Vector3>, called: boolean, who: Pick<Mark, 'id' | 'place' | 'name' | 'says' | 'there' | 'mine' | 'speaks' | 'friend' | 'foe' | 'shame' | 'hostile'>) {
    const p = this.v.copy(at);
    const away = p.distanceTo(camera.position);
    p.applyMatrix4(camera.matrixWorldInverse);
    const ahead = -p.z;
    if (ahead > 1) {
      const [x, y] = [p.x, p.y];
      p.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05) return void marks.push({ ...who, away, x: 0.5 + p.x / 2, y: 0.5 - p.y / 2, turn: null });
      p.set(x, y, 0);
    }
    if (!called) return;
    // behind the eye, it is on the side one turns to
    const turn = Math.atan2(ahead > 1 ? p.y : 0, p.x);
    const k = 1 / Math.hypot(Math.cos(turn) / BORDER[0], Math.sin(turn) / BORDER[1]);
    marks.push({ ...who, away, x: 0.5 + (k * Math.cos(turn)) / 2, y: 0.5 - (k * Math.sin(turn)) / 2, turn });
  }

  /** Alone again. */
  rest() {
    for (const g of this.guests.values()) {
      g.leave();
      this.free.push(g);
    }
    this.guests.clear();
    this.spoken.clear();
    this.places.clear();
    this.hits.clear();
    this.believed.clear();
    this.utters.length = 0;
    this.echo.forget();
    this.me = this.leads = 0;
    this.fleet?.convoy.cut();
    this.bodies.length = 0;
    this.stirs = false;
    this.folk?.rest();
    this.crew.rest();
    this.told = { at: -Infinity, text: '' };
  }

  dispose() {
    for (const g of [...this.guests.values(), ...this.free]) g.dispose();
    this.mirror.dispose();
    this.folk?.dispose();
    this.crew.dispose();
    this.own.dispose();
    this.sifts.dispose();
    this.box.dispose();
    this.cast.dispose();
  }
}
