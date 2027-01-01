import * as THREE from 'three';
import type { Call } from '../../content/calls';
import { CALLS } from '../../content/calls';
import type { Camp } from '../../content/camps';
import { tellLook } from '../../content/looks';
import { AIRMEN } from '../../content/pilots';
import type { Guest } from '../company/Guest';
import { bears, fights, owns, tell, understand, type Said } from '../company/said';
import type { Craft } from '../craft/Craft';
import type { Harvester } from '../harvester/Harvester';
import type { Obstacle } from '../play/Walker';
import type { Journey } from '../play/Journey';
import type { Land } from '../world/Land';
import { Flyer, type Around, type Quarry } from './Flyer';

/** How many there are: on a computer, on a phone that leads them; never more than so many on one side, those who play counted: whoever comes takes the place of one of their own side. */
const MANY = { computer: 15, phone: 4, side: 10 } as const;
/**
 * Whoever plays is left alone for so many seconds at first, for so many once they were attacked, and once they died; nobody comes
 * from farther than that, metres. Whoever has more harm than that is spared, 0..1. Another one may join an attack that has just
 * begun: so many at once at most, within so many seconds, that often.
 */
const CALM = { first: 45, after: [35, 80], dead: 40, far: 2200, hurt: 0.3, most: 2, joins: 14, often: 0.3 } as const;
/** From how far they go for one another, metres, and how often one who could does, and when the other one is calm; the same for whoever attacks someone who plays, on the side of whoever is attacked. */
const RIVALS = { far: 900, often: 0.12, calm: 0.015, helps: { far: 1800, often: 0.4 } } as const;
/** So close to the great door of the sietch, metres, nobody is attacked on the sand. */
const HAVEN = 190;
/** They come from so far, metres, one every so many seconds. */
const COMES = { from: [2200, 3600], each: 2.5 } as const;
/** Seconds without a word of them after which somebody else leads them; between two words of them; after which someone nobody speaks of is gone. */
const SILENT = 3;
const EACH = 0.1;
const GONE = 5;
/** Their numbers among those of everyone; the one under which what they bring is counted. */
export const FIRST = 1001;
const COUNTED = 2_000_000;
/** One that makes room goes out of sight: so far from everyone, metres, or after so many seconds. */
const LEAVES = { far: 2400, long: 45 } as const;

const any = (a: number, b: number) => a + (b - a) * Math.random();

/** What they need of those who share the desert. */
interface Others {
  readonly guests: ReadonlyMap<number, Guest>;
  readonly self: number;
  readonly pocket: Journey['pocket'];
  clock: () => number;
  make(): Guest;
  /** as if one of them had said it */
  learn(id: number, guest: Guest, said: Said): void;
  hulls(near: Readonly<THREE.Vector3>, long: number, wide: number): Obstacle[];
}

/** Somewhere far from that eye, and the way to it. */
function afar({ x, z }: Readonly<THREE.Vector3>) {
  const [r, t] = [any(...COMES.from), 2 * Math.PI * Math.random()];
  const from = new THREE.Vector3(x + r * Math.sin(t), 0, z - r * Math.cos(t));
  if (Math.hypot(from.x, from.z) > 8000) from.multiplyScalar(0.5);
  return { from, heading: Math.atan2(x - from.x, from.z - z) };
}

/**
 * Those the game plays in the open desert. One machine leads them, the one that came first of those that do not wait: it
 * says what they do along with what it says of whoever plays on it, so the server knows nothing of them, and all the others
 * show them as they show anyone. When it falls silent the next one goes on from there.
 */
export class Crew {
  /** all there are, as one sees them */
  readonly all = new Map<number, Guest>();
  /** those one leads oneself */
  readonly minds = new Map<number, Flyer>();
  leads = false;
  /** what was last said of each, and by whom, our clock */
  private last = new Map<number, Said>();
  private readonly heard = new Map<number, number>();
  private since = 0;
  private told = -Infinity;
  private words: Said[] = [];
  private news = 0;
  /** how often each who plays hit each of them, as far as one was told */
  private readonly struck = new Map<number, Map<number, readonly [number, number]>>();
  /** seconds for which each who plays is still left alone */
  private readonly calm = new Map<number, number>();
  /** how many times each who plays had fallen */
  private readonly fell = new Map<number, number>();
  private readonly utters = new Map<number, NonNullable<Said['w']>>();
  private scared = false;
  private called = -1;
  readonly free: Guest[] = [];
  private readonly mouth = new THREE.Vector3();

  constructor(private readonly company: Others, private readonly craft: Craft, private readonly land: Land, private readonly phone: boolean) {}

  // ---- what others say

  /** Someone who leads them says what they do; what is not worth believing is left out. */
  hear(by: number, words: unknown) {
    if (!Array.isArray(words) || words.length > AIRMEN.length) return;
    const now = this.company.clock();
    this.heard.set(by, now);
    if (this.leads && by > this.company.self && now - this.told < SILENT) return; // they will hear that one does
    if (this.lower(now) < by) return;
    if (this.leads) this.lets();
    this.learn(words);
  }

  private learn(words: readonly unknown[]) {
    const now = this.company.clock();
    const there = new Set<number>();
    for (const said of words as Said[]) {
      const id = said?.id;
      if (typeof id !== 'number' || !AIRMEN[id - FIRST] || !understand(said)) continue;
      there.add(id);
      this.last.set(id, said);
      this.company.learn(id, this.guest(id), said);
    }
    for (const [id, g] of this.all) if (!there.has(id) && g.memory.silent(now) > GONE) this.drop(id);
  }

  /** The one who leads them, of those who said so lately; nobody: endless. */
  private lower(now: number) {
    let least = Infinity;
    for (const [id, at] of this.heard) if (now - at < SILENT && this.company.guests.has(id)) least = Math.min(least, id);
    return least;
  }

  private guest(id: number) {
    let g = this.all.get(id);
    if (g) return g;
    g = this.free.pop() ?? this.company.make();
    g.come(id - FIRST, AIRMEN[id - FIRST].name);
    g.bot = true;
    this.all.set(id, g);
    return g;
  }

  private drop(id: number) {
    const g = this.all.get(id);
    if (!g) return;
    g.leave();
    this.free.push(g);
    this.all.delete(id);
    this.last.delete(id);
    this.minds.delete(id);
  }

  /** What someone who plays says they hit; the first time it only tells where they are at. */
  hits(by: number, said: Said) {
    const now = new Map(fights(said).hits.map(([id, craft, body]) => [id, [craft, body] as const]));
    const before = this.struck.get(by);
    this.struck.set(by, now);
    if (!before || !this.leads) return;
    for (const [id, [craft, body]] of now) {
      const [a, b] = before.get(id) ?? [0, 0];
      if (id >= FIRST) this.strike(by, id, Math.min(Math.max(craft - a, 0), 6), Math.min(Math.max(body - b, 0), 6));
    }
  }

  /** So many bolts of someone hit one of them. */
  strike(by: number, id: number, craft: number, body: number) {
    if (craft + body > 0) this.minds.get(id)?.hit(craft, body, by, this.quarries());
  }

  // ---- those one leads

  /** `waits`: one has stopped the game. */
  step(dt: number, journey: Journey, machine: Harvester | null, waits: boolean) {
    const { company } = this;
    const now = company.clock();
    this.since += dt;
    if (waits || journey.mode === 'arriving' || !journey.gather.soil || !machine) return void (this.leads && this.lets());
    const { self } = company;
    // someone came earlier: they lead, if they do
    const first = [...company.guests.keys()].every((id) => id > self);
    if (this.lower(now) < self || (!first && !this.leads && this.since < SILENT)) return void (this.leads && this.lets());
    const around = this.around(journey, machine);
    if (!this.leads || (now - this.told > SILENT && this.lower(now) < Infinity)) this.takes();
    this.number(dt, journey);
    this.scared = around.worm !== null && (this.scared || Math.random() < dt);
    for (const flyer of this.minds.values()) flyer.step(dt, around);
    const after = new Set([...this.minds.values()].filter((f) => f.hunts).map((f) => f.prey?.id));
    for (const { id, real, flies, walks } of around.others) {
      if (!real) continue;
      const falls = id === self ? journey.harm.falls : (company.guests.get(id)?.fought.falls || 0);
      const left = (this.calm.get(id) ?? CALM.first) - ((flies || walks) && !after.has(id) ? dt : 0);
      this.calm.set(id, falls > (this.fell.get(id) ?? falls) ? Math.max(left, CALM.dead) : left);
      this.fell.set(id, falls);
    }
    if (now - this.told < EACH - 0.004) return;
    this.told = now;
    this.words = [...this.minds.values()].map((f) => this.say(f, now));
    this.news++;
    this.learn(this.words);
  }

  private takes() {
    this.leads = true;
    this.minds.clear();
    const now = this.company.clock();
    for (const [id, said] of this.last) {
      const moment = understand(said);
      if (!moment || (this.all.get(id)?.memory.silent(now) ?? GONE) > 4 * GONE) continue;
      const flyer = this.hire(id - FIRST);
      const { hurt, falls, by, shots, hits } = fights(said);
      const { held, stored, turn, mine } = owns(said);
      flyer.resumes(moment, { held, stored, turn, grams: mine }, hurt, falls, by, shots, bears(said)?.shots ?? 0);
      for (const [who, craft, body] of hits) flyer.hits.set(who, [craft, body]);
      this.all.get(id)?.memory.forget(); // another clock from now on
    }
    // whoever was attacked a moment ago is not attacked again at once
    this.calm.clear();
  }

  private lets() {
    this.leads = false;
    for (const id of this.minds.keys()) this.all.get(id)?.memory.forget();
    this.minds.clear();
    this.words = [];
  }

  private hire(slot: number) {
    const flyer = new Flyer(slot, FIRST + slot, AIRMEN[slot], this.now!);
    this.minds.set(flyer.id, flyer);
    return flyer;
  }

  /** Fewer as more people play. */
  private number(dt: number, journey: Journey) {
    const free: Record<Camp, number> = { rock: MANY.side, machine: MANY.side };
    free[journey.tally.camp]--;
    for (const g of this.company.guests.values()) if (g.look) free[g.look.camp]--;
    const stay = new Set<number>();
    AIRMEN.forEach(({ look: { camp } }, slot) => stay.size < (this.phone ? MANY.phone : MANY.computer) && free[camp]-- > 0 && stay.add(slot));
    this.next -= dt;
    for (const flyer of this.minds.values()) {
      if (stay.has(flyer.slot)) continue;
      if (flyer.errand !== 'leaves') flyer.makeRoom();
      const near = [journey.eye, ...[...this.company.guests.values()].map((g) => g.above)];
      const away = Math.min(...near.map((p) => Math.hypot(p.x - flyer.at.x, p.z - flyer.at.z)));
      if (away > LEAVES.far || flyer.since > LEAVES.long) this.drop(flyer.id);
    }
    if (this.next > 0) return;
    for (const slot of stay) {
      if (this.minds.has(FIRST + slot)) continue;
      this.next = COMES.each;
      const flyer = this.hire(slot);
      const { from, heading } = afar(journey.eye);
      flyer.comes(from, heading, this.land);
      return;
    }
  }
  private next = 0;

  /** Everyone they may meet. */
  private quarries() {
    return this.now?.others ?? [];
  }
  private now: Around | null = null;

  private around(journey: Journey, machine: Harvester): Around {
    const { company, land, craft } = this;
    const { flight, harm, hunt, site, tally, solids } = journey;
    const others: Quarry[] = [];
    const flies = journey.mode === 'flying';
    const at = flies || journey.mode === 'ready' ? flight.position : journey.walker.position;
    // nobody is shot at within the sietch, nor before its door, nor on the Enclume or below it
    const { fleet } = journey;
    const safe = (p: Readonly<THREE.Vector3>) => (!!site?.on && (site.holds(p) || p.distanceTo(site.mouth) < HAVEN)) || !!fleet?.haul.holds(p) || !!fleet?.haul.covers(p);
    const foot = journey.mode === 'walking' || journey.mode === 'kneeling' || journey.mode === 'riding';
    // in a ray one is fair game as in one's own craft
    const ray = journey.mode === 'sailing' && fleet?.at?.kind === 'ray' ? fleet.at : null;
    if (ray) others.push({ id: company.self, real: true, camp: tally.camp, at: ray.at, going: journey.velocity, flies: ray.state === 'flies' && harm.safe === 0, hurt: harm.ship, aloft: ray.flying, walks: false, after: null, calm: false });
    else others.push({ id: company.self, real: true, camp: tally.camp, at, going: foot ? this.paces(journey) : flight.velocity, flies: flies && !harm.down && harm.safe === 0 && !flight.landing, hurt: harm.hurt, aloft: flies, walks: foot && harm.out === null && harm.safe === 0 && !hunt?.takes && !safe(at), after: null, calm: false });
    for (const [id, g] of company.guests)
      if (g.shown && g.look && g.sails?.kind === 'ray') others.push({ id, real: true, camp: g.look.camp, at: g.sails.at, going: g.going, flies: g.sails.state === 'flies', hurt: g.sails.hurt, aloft: g.sails.flying, walks: false, after: null, calm: false });
      else if (g.shown && g.look) others.push({ id, real: true, camp: g.look.camp, at: g.onFoot ? g.feet : g.craft.group.position, going: g.onFoot ? g.walks : g.going, flies: g.doing === 'flies' && g.hurt < 0.999, hurt: g.hurt, aloft: g.doing === 'flies', walks: g.onFoot && !g.sails && g.dying === null && !safe(g.feet), after: null, calm: false });
    for (const f of this.minds.values()) others.push({ id: f.id, real: false, camp: f.camp, at: f.at, going: f.outside ? f.pace : f.flight.velocity, flies: !f.outside && !f.flight.grounded && !f.harm.down && !f.flight.landing, hurt: f.harm.hurt, aloft: !f.flight.grounded, walks: f.outside && f.harm.out === null && !safe(f.at), after: f.hunts ? (f.prey?.id ?? null) : null, calm: !f.fierce });
    const { pocket } = company;
    if (site?.on) this.mouth.copy(site.mouth);
    const clear = (a: Readonly<THREE.Vector3>, b: Readonly<THREE.Vector3>) => journey.weather?.tempest.between(a, b) ?? 1;
    const around: Around = {
      land, solids, craft, others,
      soil: (x, z) => journey.gather.soil!(x, z),
      pocket: pocket?.open && pocket.left > 0 ? pocket : null,
      field: { at: machine.heart, way: machine.post.way },
      home: { rock: site?.on ? this.mouth : null, machine: machine.heart },
      worm: hunt && hunt.deed !== 'away' ? hunt.at : null,
      hulls: (near) => company.hulls(near, 7.4, 2.3),
      clear,
      prey: (who) => this.prey(who, others.filter((o) => clear(who.flight.position, o.at) > 0.1)),
      haunt: (who) => this.haunt(who, others, machine, pocket),
      strikes: (by, id, craft, body) => this.strike(by, id, craft, body),
      brings: (who, grams) => grams >= 0.5 && tally.bring(grams, who.camp, COUNTED + who.slot),
      afar: () => afar(journey.eye),
      calls: (who, call, at) => this.calls(who, call, at),
    };
    // a pocket that has just opened: whoever sees it first tells their own
    if (around.pocket && pocket!.turn !== this.called && pocket!.age > 6) {
      this.called = pocket!.turn;
      const one = [...this.minds.values()].find((f) => !f.outside && others.some((o) => o.real && o.camp === f.camp));
      if (one && pocket!.age < 60) this.calls(one, 'there', pocket!.at);
    }
    return (this.now = around);
  }

  private paces({ mode, walker, garage }: Journey) {
    const d = mode === 'riding' ? garage?.on?.drive : null;
    // on a machine: as fast as it goes, whichever way
    return d ? this.pace.set(d.v * Math.sin(d.turn), 0, d.v * Math.cos(d.turn)) : this.pace.set(walker.speed.x, 0, walker.speed.y);
  }
  private readonly pace = new THREE.Vector3();

  /** Where that one goes to look for the other side: where somebody who plays is, or where there is spice. */
  private haunt(who: Flyer, others: readonly Quarry[], machine: Harvester, pocket: Others['pocket']) {
    const foes = others.filter((o) => o.camp !== who.camp && !o.calm && (o.flies || o.walks));
    const real = foes.filter((o) => o.real);
    const from = Math.random() < 0.55 && real.length ? real : foes;
    if (from.length && Math.random() < 0.75) return from[Math.floor(from.length * Math.random())].at;
    return pocket?.open && pocket.left > 0 && Math.random() < 0.5 ? pocket.at : machine.heart;
  }

  /** Whom that one may go for. Those who play: by two of them at most, and not all the time. */
  private prey(who: Flyer, others: readonly Quarry[]): Quarry | null {
    for (const o of others) {
      if (o.camp === who.camp || !(o.walks || (o.flies && o.hurt <= CALM.hurt))) continue;
      const far = o.at.distanceTo(who.flight.position);
      if (o.real) {
        if (far > CALM.far) continue;
        const on = [...this.minds.values()].filter((f) => f.hunts && f.prey?.id === o.id);
        if (on.length) {
          if (on.length < CALM.most && on.every((f) => f.camp === who.camp && f.since < CALM.joins) && Math.random() < CALM.often) return o;
          continue;
        }
        if ((this.calm.get(o.id) ?? CALM.first) > 0) continue;
        this.calm.set(o.id, any(CALM.after[0], CALM.after[1]));
        return o;
      }
      const helps = o.after !== null && others.some((q) => q.real && q.id === o.after && q.camp === who.camp);
      const { far: most, often } = helps ? RIVALS.helps : { far: RIVALS.far, often: o.calm ? RIVALS.calm : RIVALS.often };
      if (far < most && Math.random() < often) return o;
    }
    return null;
  }

  private calls(who: Flyer, call: Call, at: Readonly<THREE.Vector3> | null) {
    if (call === 'worm' && this.scared) return; // once is enough
    this.scared ||= call === 'worm';
    this.utters.set(who.id, [CALLS.indexOf(call), ...(at ? [Math.round(at.x), Math.round(at.z)] : [])] as NonNullable<Said['w']>);
  }

  /** What one of them would say, if they played as the others do. */
  private say(f: Flyer, now: number): Said {
    const { pocket } = this.company;
    if (pocket && f.took.turn !== pocket.told) f.took = { turn: pocket.told, grams: 0 };
    const w = this.utters.get(f.id);
    this.utters.delete(f.id);
    const { harm, gather, way } = f;
    const [one, three] = [1, 3].map((d) => (x: number) => Number(x.toFixed(d)));
    return {
      ...tell(f, now),
      id: f.id,
      l: tellLook(f.told.look),
      e: [one(gather.held), one(gather.stored), f.took.turn < 0 ? 0 : f.took.turn, one(f.took.grams), 0, one(gather.dropped)],
      ...(f.shots && { g: [f.shots, three(Math.atan2(way.x, -way.z)), three(Math.asin(THREE.MathUtils.clamp(way.y, -1, 1)))] }),
      ...(f.borne && { a: f.borne }),
      ...(f.hits.size && { h: [...f.hits].map(([id, [craft, body]]) => [id, craft, body]) }),
      ...((harm.hurt > 0 || harm.falls > 0) && { d: [three(harm.hurt), harm.falls, harm.by, 0] }),
      ...(w && { w }),
    };
  }

  /** What to tell the others of them, once each time; nothing when somebody else leads them. */
  get tells(): Said[] | undefined {
    if (!this.leads || this.news === this.sent) return undefined;
    this.sent = this.news;
    return this.words;
  }
  private sent = 0;

  // ----

  /** Another desert. */
  rest() {
    for (const id of [...this.all.keys()]) this.drop(id);
    this.minds.clear();
    this.last.clear();
    this.heard.clear();
    this.struck.clear();
    this.calm.clear();
    this.fell.clear();
    this.utters.clear();
    this.leads = this.scared = false;
    this.words = [];
    this.since = this.next = 0;
    this.told = -Infinity;
    this.called = -1;
    this.now = null;
  }

  dispose() {
    for (const g of [...this.all.values(), ...this.free]) g.dispose();
  }
}
