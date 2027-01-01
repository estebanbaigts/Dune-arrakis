import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import type { Experience } from '../experience/core/Experience';
import type { Controls, Hold } from '../experience/play/Controls';
import { STICK } from '../experience/play/Controls';
import type { Journey, Report } from '../experience/play/Journey';
import { STARTUP, useWords, type Words } from '../content/words';
import { KINDS, RULES } from '../experience/arms/kinds';
import { GOAL, type Camp } from '../content/camps';
import type { Call } from '../content/calls';
import type { Heard } from '../experience/company/Company';
import type { Mic } from '../audio/Speech';
import { Compass } from './Compass';
import { Credits } from './Credits';
import { Score, Vigour, type Bearer } from './Gauges';
import { Microphone } from './Mouth';
import { Names } from './Names';
import { Plan } from './Plan';
import { Reticle, type ReticleHandle } from './Reticle';
import { Roll } from './Roll';
import { Invitation } from './Together';
import { SandLine } from './SandLine';
import { Sides } from './Wardrobe';
import { Sight } from './Sight';
import { Talk, type TalkHandle } from './Talk';

export interface CockpitHandle {
  update(journey: Journey, dt: number): void;
  /** something happens to the others */
  tell(text: string): void;
  /** one says something oneself; one of them does */
  say(call: Call | null, text: string): void;
  hear(heard: Heard): void;
  /** a key is pressed: true when it was for the others */
  key(code: string, at: number): boolean;
  letGo(code: string, at: number): void;
  /** the map is asked for */
  plan(): void;
}

interface Props {
  world: Experience;
  controls: Controls;
  /** names of the four walking keys on this keyboard */
  keys: string;
  touch: boolean;
  paused: boolean;
  /** the desert one shares */
  salon: string | null;
  /** or the open one one is in, where whoever wants comes: no link, and no voices */
  open: boolean;
  /** the name one gave */
  name: string;
  /** one says something to the others */
  onSay(call: Call | null, text: string): void;
  /** one's own microphone; its key goes down, comes up, or a thumb touches it */
  mic: Mic;
  onMic(what: 'down' | 'up' | 'tap', at?: number): void;
  /** the map is opened, or closed */
  onPlan(open: boolean): void;
  onResume(): void;
  onLeave(): void;
  /** the side one is on; one may go over to the other */
  camp: Camp;
  onCamp(camp: Camp): void;
  /** the other side has too many people already */
  packed: boolean;
}

interface Line {
  key?: string;
  text: string;
  /** what a tap on it does */
  tap?: 'act' | 'call' | 'swap' | 'jets' | 'look' | 'near' | 'land' | 'arm' | 'next' | 'load';
  /** one advice among others as good: they take turns */
  hint?: true;
  /** how one moves is said before it, as long as one does not know */
  mild?: true;
}

/** What is written at the bottom: one thing to know, one thing to do, never more. */
interface Said {
  tells: string | null;
  teaches: string | null;
  does: Line | null;
}
/** An advice stays for so many seconds, then the next one comes. */
const TURN = 6;
/** What no button does: on a phone, the words are the button. */
const ONLY = new Set<Line['tap']>(['act', 'call']);

/** One message and one action, out of all there is to say, the most useful first; `turn`: which of the hints is next. */
/** `news`: what the weather begins to do, said when nothing better is. */
function choose(all: readonly Line[], touch: boolean, turn: number, teach: string | null, news: string | null): Said {
  const says = all.filter((l) => !l.key);
  const told = says.find((l) => !l.mild) ?? (news ? { text: news } : says[0]);
  const can = all.filter((l) => l.key);
  let does: Line | undefined;
  if (touch) does = can.find((l) => ONLY.has(l.tap)) ?? can.find((l) => l.tap);
  else {
    const hints = can.filter((l) => l.hint);
    does = can[0]?.hint ? hints[turn % hints.length] : can[0];
  }
  // on a phone, what a button of its own does is told, and not another button
  const rest = touch ? can.filter((l) => l !== does && !ONLY.has(l.tap)) : [];
  const tells = told ?? rest[turn % Math.max(rest.length, 1)];
  const teaches = teach && (!told || told.mild) ? teach : null;
  return { tells: teaches ? null : (tells?.text ?? null), teaches, does: does ?? null };
}

/** Once the visitor has locked the wings and let them go by hand, or lit the jets or looked around as many times, nobody tells them any more. */
const LEARNT = 2;
/** Once they have shot so many times, nobody tells them how. */
const SHOT = 10;
/** The same on foot; and one is told how to load it from that share of what it holds. */
const FIRES = 6;
const EMPTIES = 0.34;
/** The key that shows who is here, as long as it is down. */
const LIST = 'Tab';
/** The key of the microphone: in the same place, with the same letter, on a French keyboard and on an English one. */
const SPEAK = 'KeyB';
/** Seconds for which one is told of it, once someone is there to hear, as long as one has not used it. */
const TOLD = 40;
/** a finger that moved less than this, pixels, has only tapped */
const TAP = 12;
/** below this height, metres, a craft that falls is told again what holds it up */
const LOW = 45;
/** above this one, there is room for a dive */
const HIGH = 90;
/** Farther than this, metres, one is told where the harvester is, once one has flown so many seconds, until so many. */
const FAR = 700;
const THERE = [9, 48];
/** then where the sietch is */
const THEN = [50, 86];
/** then the Enclume */
const LAST = [88, 124];
/** So near the landing of its rock, metres, one is told that it is there. */
const SHELF = 640;
/** A pocket of spice farther than this, metres, is told of for so many seconds. */
const POCKET = { far: 60, told: 40 };
/** From so many grams on one is told where to bring them; on foot, no farther than that, metres. */
const BRINGS = 40;
const WALKS = 500;
/** Once one has taken so many grams, one knows how, and is told what is left. */
const KNOWS = 4;
/** On a machine of the sand, slower than this, km/h, one is told how to get off. */
const SLOW = 12;
/** What one may be doing when one opens the map. */
const SPREADS = new Set<Report['mode']>(['walking', 'kneeling', 'riding', 'sailing', 'ready', 'flying']);
/** At a helm for so many seconds, one knows what each key does. */
const KNOWN = 60;
/** Seconds for which one is told who came, and who left. */
const NEWS = 5;

/** All there is to say now, the most useful first; `kept`: they go on looking around without holding anything; `landed`: they have just been flying; `ahead`: the key one walks with, `trigger`: the one that shoots. */
function lines(r: Report, kept: boolean, landed: boolean, ahead: string, trigger: string, touch: boolean, words: Words): Line[] {
  if (kept && r.looking && !r.armed) return [{ key: 'V', text: r.mode === 'riding' || r.mode === 'sailing' ? words.rides.ahead : words.ahead, tap: 'look' }, ...lines(r, false, landed, ahead, trigger, touch, words)];
  if (r.felled) return [{ text: r.wrecked ? words.ships.crashed : words.guns.felled[r.felled] }];
  if (r.sails === 'falls') return [{ text: words.ships.hit }];
  if (r.down && r.mode === 'flying') return [{ text: words.guns.down }];
  if (r.stirs !== 'nothing' && r.mode !== 'boarding' && r.mode !== 'waking') {
    const { worm } = words;
    const who = r.mode === 'flying' ? 'fly' : r.mode === 'ready' ? 'stand' : r.mode === 'riding' ? 'ride' : r.mode === 'sailing' ? 'fly' : 'walk';
    const side = r.whence ? (r.whence > 0 ? 'right' : 'left') : null;
    if (r.stirs === 'comes')
      return [{ text: worm.comes(side) }, ...(wind(r, words).length ? [...wind(r, words, true), ...(r.mode === 'kneeling' ? [rise(words)] : [])] : lines({ ...r, stirs: 'nothing' }, false, landed, ahead, trigger, touch, words))];
    if (r.stirs === 'knows') return [{ text: worm.knows }];
    if (r.stirs === 'takes') return [{ text: worm.took[who] }];
    if (r.stirs === 'snaps') return [{ text: worm.took.rises }];
    // one may always step aboard, or out, and is told how to take off: on a phone, these words are the only way to do so
    const can = r.mode === 'kneeling' ? [rise(words)] : r.near || r.mounts || r.boards || r.mode === 'ready' || r.mode === 'riding' || r.mode === 'sailing' ? lines({ ...r, stirs: 'nothing' }, false, landed, ahead, trigger, touch, words) : [];
    if (r.stirs === 'shows') return can; // nothing else to say: one looks
    if (r.stirs === 'nears') return [{ text: worm.nears[who] }, ...can];
    return [{ text: r.stirs === 'listens' && r.height > 45 ? worm.under : worm[r.stirs] }, ...(r.stirs === 'listens' ? wind(r, words, true) : []), ...can];
  }
  if (r.mode === 'kneeling') {
    // how to get up; then, with a first handful, what else one may do there, one thing each time one kneels
    const more: Line[] = r.got > 0 && !r.closer && r.kneels === 1 ? [{ key: 'V', text: words.spice.closer, tap: 'near' }] : r.got > 0 && r.kneels === 2 ? wind(r, words) : [];
    return [{ text: r.spent ? words.spice.spent : r.onit && r.got > KNOWS ? words.spice.left(r.left) : words.spice[r.closer ? (touch ? 'slide' : 'rake') : touch ? 'touch' : 'dig'] }, ...more, rise(words)];
  }
  const spice: Line[] = r.eaten ? [{ text: words.spice.eaten(r.eaten) }] : r.burnt ? [{ text: words.spice.burnt(r.burnt) }] : r.stowed ? [{ text: words.spice.stowed(r.stowed) }] : r.pocket > POCKET.far && r.told < POCKET.told ? [{ text: words.spice.bursts(r.pocket < 1000 ? Math.round(r.pocket / 50) * 50 : Math.round(r.pocket / 100) * 100, Math.abs(r.whereto) > 0.45 ? (r.whereto > 0 ? 'right' : 'left') : null, r.bursts), ...(r.bursts ? {} : { mild: true as const }) }] : [];
  const way = (angle: number) => (Math.abs(angle) > 0.45 ? (angle > 0 ? 'right' : 'left') : null);
  const { camps, sietch } = words;
  // what one's side has won, or what one has just brought it
  const news: Line[] = r.won ? [{ text: camps.won(r.won, r.won === r.camp) }] : r.given ? [{ text: camps.given(r.given, camps.scores(...r.scores, GOAL)) }] : [];
  if (news.length) spice.splice(0, 1, ...news);
  if (r.mode === 'walking') {
    if (r.peace) return [{ text: words.arms.peace }];
    if (r.woke) return [...(r.eaten || r.burnt ? spice : []), { text: words.guns.woke[r.woke] }, ...(r.near ? [{ key: 'E', text: words.aboard, tap: 'act' } as const] : [])];
    if (r.gives) return [{ key: 'E', text: camps.give[r.camp], tap: 'act' }];
    const bring: Line[] = !news.length && r.spice >= BRINGS && r.brings > 0 && r.brings < WALKS ? [{ text: camps.bring[r.camp](r.spice, r.brings, way(r.toward)) }] : [];
    if (r.door === 'busy') return [{ text: sietch.busy }];
    if (r.door && !r.near) return [...news, ...(news.length ? [] : bring), { key: 'E', text: sietch[r.door], tap: 'act' }];
    // on the Enclume or at its foot, where one goes from there comes before what happens far away
    const bars: Line[] = r.blocked > 0 ? [{ text: words.guns.blocked(Math.ceil(r.blocked)) }] : [];
    const own = [...bars, ...(news.length || r.eaten || r.burnt || r.stowed ? spice : [])];
    if (r.boards) return [...(r.boards === 'helm' ? own : [...bars, ...spice]), ...(r.boards === 'helm' ? [{ text: words.ships.deck }] : []), { key: 'E', text: words.ships.on[r.boards], tap: 'act' }];
    if (r.rides || r.aloft) return news;
    if (r.lies) {
      const now = [...own, ...(r.coming ? [{ text: words.onItsWay(Math.round(r.away), null) }] : []), { text: r.lies === 'deck' ? words.ships.deck : words.ships.lift }];
      // inside, there is but one way to go
      return [...now, ...(r.lies === 'hold' || r.coming ? [] : [{ key: 'R', text: words.ships.call, tap: 'call', hint: true } as const])];
    }
    if (r.deck) return [...news, r.near ? { key: 'E', text: words.aboard, tap: 'act' } : r.coming ? { text: words.onItsWay(Math.round(r.away), null) } : { key: 'R', text: words.call, tap: 'call' }, { text: sietch.deck }];
    if (r.mounts) return [...spice, { key: 'E', text: words.rides.on[r.mounts], tap: 'act' }];
    if (r.home) return news.length ? news : bring;
    if (r.ramp && !bring.length && !r.coming && !own.length) spice.splice(0, spice.length, { text: words.ships.ramp });
    if (bring.length && !r.near && !(r.rich !== null && r.rich > 0)) return [...bring, { key: 'R', text: words.call, tap: 'call' }];
    if (r.near) return [...spice, { key: 'E', text: words.aboard, tap: 'act' }, ...(r.rideable && !r.ridden && !spice.length ? [{ text: words.rides.there, mild: true } as const] : [])];
    // news of the spice and of the craft on its way come before what one may do with an arm
    const arms = r.arms && !r.coming && !(r.rich !== null && r.rich > 0) && (r.armed || !spice.length) ? drill(r, ahead, trigger, touch, words) : [];
    if (arms.length) return [...spice, ...arms];
    // an ornithopter that waits far away can wait: what is at one's feet comes first
    if (r.rich !== null && !r.coming) return r.rich > 0 ? [{ key: 'E', text: words.spice.kneel, tap: 'act' }, ...(wind(r, words).length ? wind(r, words) : [{ key: 'R', text: words.call, tap: 'call' } as const])] : [{ text: words.spice.spent }, { key: 'R', text: words.call, tap: 'call' }];
    const away = r.away > 60 ? Math.round(r.away / 10) * 10 : Math.round(r.away);
    const side = Math.abs(r.bearing) > 1.1 ? (r.bearing > 0 ? 'right' : 'left') : null;
    // whoever called it waits for it: a pocket that bursts is seen and heard without being told of
    if (r.coming) return [...(news.length || r.eaten || r.burnt || r.stowed ? spice : []), { text: words.onItsWay(away, side) }];
    if (spice.length) return [...spice, { key: 'R', text: words.call, tap: 'call' }];
    return [r.down ? { text: words.guns.mends(Math.ceil(r.mends)) } : { key: 'R', text: words.call, tap: 'call' }, { text: words.away(away, side), mild: true }];
  }
  if (r.mode === 'riding') {
    const bring: Line[] = !spice.length && r.spice >= BRINGS && r.brings > 0 ? [{ text: camps.bring[r.camp](r.spice, r.brings, way(r.toward)) }] : [];
    if (r.blocked > 0) return [{ text: words.guns.blocked(Math.ceil(r.blocked)) }];
    if (r.hot) return [{ text: words.guns.hot }];
    const fire: Line[] = r.shots < SHOT ? [{ key: trigger, text: touch ? words.guns.hold : words.guns.fire, hint: true }] : [];
    // how to get off: until one knows, in turn with how to shoot, and whenever one goes slowly
    const slow = r.speed < SLOW;
    const off: Line[] = slow || r.ridden < LEARNT ? [{ key: 'E', text: words.rides.off, tap: 'act', ...(!slow && { hint: true }) }] : [];
    return [...spice, ...bring, ...(slow ? [...off, ...fire] : [...fire, ...off])];
  }
  if (r.mode === 'sailing') return sail(r, spice, trigger, touch, words);
  if (r.mode === 'boarding' || r.mode === 'waking') {
    const now = STARTUP.filter((at) => r.score >= at).length - 1;
    return r.stowed ? spice : now < 0 ? [] : [{ text: words.startup[now] }];
  }
  if (r.mode === 'ready') {
    const off: Line = { key: words.space, text: touch ? words.holdUp : words.takeOff };
    const out: Line = { key: 'E', text: words.stepOut, tap: 'act' };
    // whoever has just landed wants to step out, whoever has just come aboard to leave
    return r.down ? [{ text: words.guns.mends(Math.ceil(r.mends)) }, out] : [...spice, ...(landed ? [out, off] : [off, out])];
  }
  if (r.mode === 'flying') {
    if (r.blocked > 0) return [{ text: words.guns.blocked(Math.ceil(r.blocked)) }];
    if (r.hot) return [{ text: words.guns.hot }];
    if (r.landing) return [];
    if (r.pending) return [{ text: words.gathering }];
    if (!r.gliding && r.height < 22 && r.speed < 62) return [{ key: 'C', text: touch ? words.tapDown : words.land }];
    const say: Line[] = [];
    if (spice.length) say.push(...spice);
    else if (r.stored >= BRINGS && r.brings > 0) say.push({ text: camps.bring[r.camp](r.stored, r.brings, way(r.toward)) });
    else if (r.shelf > 0 && r.shelf < SHELF && r.opens && !r.perched) say.push({ text: sietch.shelf(Math.round(r.shelf / 20) * 20, way(r.shelfward)) });
    else if (r.works > FAR && !r.found && r.flown > THERE[0] && r.flown < THERE[1]) say.push({ text: words.harvester(Math.round(r.works / 100) * 100, Math.abs(r.whither) > 0.45 ? (r.whither > 0 ? 'right' : 'left') : null), mild: true });
    else if (r.rock > FAR && !r.rested && r.flown > THEN[0] && r.flown < THEN[1]) say.push({ text: sietch.far(Math.round(r.rock / 100) * 100, way(r.rockward)), mild: true });
    else if (r.stands > FAR && r.helms === 0 && r.flown > LAST[0] && r.flown < LAST[1]) say.push({ text: words.ships.far(Math.round(r.stands / 100) * 100, way(r.standward)), mild: true });
    if (r.gliding && (r.fires < LEARNT || (!r.jets && r.height < LOW))) say.push({ key: words.space, text: r.jets ? words.douse : words.ignite, tap: 'jets' });
    if (r.gliding && r.dives < LEARNT && r.height > HIGH) say.push({ text: words.dive });
    if (r.shots < SHOT) say.push({ key: trigger, text: touch ? words.guns.hold : words.guns.fire, hint: true });
    if (r.asks < LEARNT) say.push({ key: words.shift, text: r.gliding ? words.flap : words.glide, tap: 'swap', hint: true });
    if (!r.looking && r.looks < LEARNT) say.push({ key: 'V', text: touch ? words.slide : words.look, hint: true });
    return say;
  }
  return [];
}

/** At the helm of a ship: what it does, then what one may ask of it. */
function sail(r: Report, spice: Line[], trigger: string, touch: boolean, words: Words): Line[] {
  const { ships } = words;
  if (r.blocked > 0) return [{ text: words.guns.blocked(Math.ceil(r.blocked)) }];
  if (r.hot) return [{ text: words.guns.hot }];
  const known = r.sailed > KNOWN;
  const up: Line = { key: words.space, text: touch ? words.holdUp : words.takeOff };
  const fire: Line[] = r.shots < SHOT ? [{ key: trigger, text: touch ? words.guns.hold : words.guns.fire, hint: true }] : [];
  if (r.helm === 'anvil') {
    const off: Line = { key: 'E', text: ships.leave, tap: 'act' };
    if (r.sails === 'stands') return [...spice, up, off];
    if (r.sails === 'closing') return [{ text: ships.closing }];
    if (r.sails === 'rises') return [{ text: ships.rises }];
    if (r.sails === 'comes') return [{ text: ships.comes }];
    if (known) return spice;
    return [...spice, ...fire, { key: 'C', text: touch ? words.tapDown : words.land, hint: true }, { key: words.shift, text: ships.lower, hint: true }, { ...off, hint: true }];
  }
  if (r.sails === 'wakes' || r.sails === 'lies') return [{ text: ships.wakes }];
  if (r.sails === 'comes') return [];
  if (r.berths) return [...spice, { key: 'C', text: ships.berth, tap: 'land' }];
  if (known) return spice;
  return [...spice, ...fire, { key: words.shift, text: touch ? ships.tapSting : ships.sting, tap: 'swap', hint: true }, { key: 'E', text: ships.out, tap: 'act', hint: true }];
}

/** One may go as the wind does: said as long as it is not known; to whoever is `hunted`, always. */
const wind = (r: Report, words: Words, hunted = false): Line[] =>
  !r.soft && (r.mode === 'walking' || r.mode === 'kneeling') && !r.near && !r.home && !r.deck && (hunted || r.softs < LEARNT) ? [{ key: 'C', text: hunted ? words.soft.hunted : words.soft.near, tap: 'land' }] : [];

/** How the arm one carries is used, as long as one does not know. */
function drill(r: Report, ahead: string, trigger: string, touch: boolean, words: Words): Line[] {
  const { arms } = words;
  if (!r.armed) return r.drill.draws < 1 && !r.coming && !r.down ? [{ key: '1 2 3', text: touch ? arms.tapDraw : arms.draw, tap: 'arm', hint: true }, { key: 'R', text: words.call, tap: 'call', hint: true }] : [];
  if (r.blocked > 0) return [{ text: words.guns.blocked(Math.ceil(r.blocked)) }];
  const say: Line[] = [];
  if (!r.loads && r.drill.loads < LEARNT && r.rounds <= EMPTIES * RULES[r.armed].holds) say.push({ key: ahead === 'Z' ? 'A' : 'Q', text: arms.load, tap: 'load' });
  if (r.armed === 'needle' && r.aims && r.volley < SHOT) say.push({ ...(touch ? {} : { key: words.shift }), text: touch ? arms.tapAim : arms.breath });
  if (r.volley < FIRES) say.push({ key: trigger, text: touch ? words.guns.hold : words.guns.fire, hint: true });
  if (r.drill.aims < LEARNT && !r.aims) say.push({ key: words.rightClick, text: touch ? arms.tapAim : arms.aim, hint: true });
  if (r.drill.swaps < LEARNT) say.push({ key: '1 2 3', text: arms.next, tap: 'next', hint: true });
  if (r.drill.draws < 3 && r.volley >= FIRES) say.push({ key: `${KINDS.indexOf(r.armed) + 1}`, text: arms.away, tap: 'arm', hint: true });
  return say;
}

/** On one's knees. */
const rise = (words: Words): Line => ({ key: 'E', text: words.spice.rise, tap: 'act' });

function Key({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

interface ThumbProps {
  ref?: Ref<HTMLButtonElement>;
  controls: Controls;
  hold: Hold;
  place: 'high' | 'middle' | 'low' | 'aside';
  name: string;
  lit?: boolean;
  children: ReactNode;
}

/** A button for a thumb: it holds for as long as one lies on it, or until it goes. */
function Thumb({ ref, controls, hold, place, name, lit = false, children }: ThumbProps) {
  useEffect(() => () => controls.hold(hold, false), [controls, hold]);
  return (
    <button
      ref={ref}
      type="button"
      aria-label={name}
      className={lit ? `${place} is-lit` : place}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        controls.touch = true;
        controls.hold(hold, true);
      }}
      onPointerUp={() => controls.hold(hold, false)}
      onPointerCancel={() => controls.hold(hold, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </button>
  );
}

/** Everything written over the open desert: what one can do, how fast and how high one is. */
export const Cockpit = forwardRef<CockpitHandle, Props>(function Cockpit({ world, controls, keys, touch, paused, salon, name, mic, onSay, onMic, onPlan, onResume, onLeave, camp, onCamp, packed, open }, ref) {
  const words = useWords();
  const [said, setSaid] = useState<Said>({ tells: null, teaches: null, does: null });
  const [mode, setMode] = useState<Report['mode']>('arriving');
  const [helm, setHelm] = useState<Report['helm']>(null);
  const [gliding, setGliding] = useState(false);
  const [jets, setJets] = useState(false);
  const [looking, setLooking] = useState(false);
  const [soft, setSoft] = useState(false);
  /** one sees the grains */
  const [closer, setCloser] = useState(false);
  const speed = useRef<HTMLSpanElement>(null);
  const height = useRef<HTMLSpanElement>(null);
  const spice = useRef<HTMLSpanElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLElement>(null);
  const resume = useRef<HTMLButtonElement>(null);
  const trace = useRef<HTMLCanvasElement>(null);
  const sand = useRef<SandLine | null>(null);
  const strip = useRef<HTMLCanvasElement>(null);
  const compass = useRef<Compass | null>(null);
  const memory = useRef({ key: '', wait: 0, hints: '', since: 0, landed: false, used: { walk: 0, fly: 0, ride: 0, ray: 0, anvil: 0 } });
  const names = useRef<HTMLDivElement>(null);
  const over = useRef<Names | null>(null);
  const aim = useRef<SVGSVGElement>(null);
  const sight = useRef<Sight | null>(null);
  const reticle = useRef<ReticleHandle>(null);
  const [arms, setArms] = useState({ there: false, armed: false, aims: false });
  const [vigour, setVigour] = useState<{ of: Bearer; left: number } | null>(null);
  const [brought, setBrought] = useState({ rock: 0, machine: 0 });
  const [news, setNews] = useState('');
  const talk = useRef<TalkHandle>(null);
  const [alone, setAlone] = useState(true);
  /** one looks at who is here */
  const [roll, setRoll] = useState(false);
  /** one looks at the map: not while one is on one's way, nor while one dies */
  const [chart, setChart] = useState(false);
  const spread = () => {
    const r = world.journey?.report;
    if (chart || paused || !r || r.felled || !SPREADS.has(r.mode)) return;
    setRoll(false);
    setChart(true);
    onPlan(true);
  };
  const latest = useRef(onPlan);
  latest.current = onPlan;
  const fold = useCallback(() => {
    setChart(false);
    latest.current(false);
  }, []);
  const here = useCallback(() => world.roll(), [world]);
  const scores = useCallback(() => world.journey?.tally.totals ?? ([0, 0] as const), [world]);
  /** the microphone, which swells as one speaks; one knows its key */
  const mouth = useRef<HTMLElement | null>(null);
  const [spoke, setSpoke] = useState(false);
  useEffect(() => {
    if (mic === 'open') setSpoke(true);
  }, [mic]);
  useEffect(() => {
    if (alone) return;
    const id = window.setTimeout(() => setSpoke(true), 1000 * TOLD);
    return () => window.clearTimeout(id);
  }, [alone]);
  const tap = useRef({ id: -1, x: 0, y: 0 });

  useEffect(() => {
    if (!news) return;
    const id = window.setTimeout(() => setNews(''), 1000 * NEWS);
    return () => window.clearTimeout(id);
  }, [news]);

  useImperativeHandle(ref, () => ({
    tell: setNews,
    say: (call, text) => talk.current?.hear(null, call, text),
    hear: ({ name, place, call, text }) => talk.current?.hear(name || words.together.unnamed(place + 1), call, text),
    key(code, at) {
      if (code === LIST) setRoll(true);
      if (salon && code === SPEAK) onMic('down', at);
      return code === LIST || (salon !== null && code === SPEAK) || (talk.current?.key(code, at) ?? false);
    },
    letGo(code, at) {
      if (code === LIST) setRoll(false);
      if (code === SPEAK) onMic('up', at);
      talk.current?.letGo(code, at);
    },
    plan: spread,
    update(journey, dt) {
      const r = journey.report;
      if (chart && (r.felled || r.stirs === 'takes' || r.stirs === 'snaps')) fold(); // among others, nothing waits
      const m = memory.current;
      controls.kneels = r.mode === 'kneeling';
      controls.armed = r.armed !== null && r.mode === 'walking';
      reticle.current?.update(journey);
      // not over one's own hand, nor over someone who is dying
      if (strip.current) (compass.current ??= new Compass(strip.current)).update(r.felled || r.mode === 'kneeling' ? null : world.bearings(), words.compass, words.comma);
      if (trace.current) (sand.current ??= new SandLine(trace.current, journey.calm)).update(journey, dt);
      if (names.current) (over.current ??= new Names(names.current)).update(world.marks(), words);
      if (aim.current) (sight.current ??= new Sight(aim.current)).update(world, journey, dt, world.company?.empty ?? true);
      mouth.current?.style.setProperty('--loud', journey.tremor.voice.toFixed(2));
      if (controls.stick && ring.current && knob.current) {
        const { x0, y0, x, y } = controls.stick;
        const d = Math.hypot(x - x0, y - y0);
        const k = d > STICK ? STICK / d : 1;
        ring.current.style.transform = `translate(${x0}px, ${y0}px)`;
        knob.current.style.transform = `translate(${(x - x0) * k}px, ${(y - y0) * k}px)`;
      }
      ring.current?.classList.toggle('is-held', controls.stick !== null);
      if (r.mode === 'walking') m.used.walk += (r.speed * dt) / 3.6;
      if (r.mode === 'flying') m.used.fly += dt;
      if (r.mode === 'riding') m.used.ride += dt;
      if (r.helm) m.used[r.helm] += dt;
      if (r.mode === 'flying') m.landed = true;
      else if (r.mode !== 'ready') m.landed = false;
      m.since += dt;
      m.wait -= dt;
      if (m.wait > 0) return;
      m.wait = 0.09;
      setMode(r.mode);
      setHelm(r.helm);
      setGliding(r.gliding);
      setJets(r.jets);
      setLooking(r.looking);
      setSoft(r.soft);
      setCloser(r.closer);
      setArms((a) => (a.there === r.arms && a.armed === controls.armed && a.aims === r.aims ? a : { there: r.arms, armed: controls.armed, aims: r.aims }));
      setAlone(!world.company?.guests.size);
      const { bears } = r;
      const left = bears ? Math.round(10 * bears.left) / 10 : 0;
      setVigour((v) => (bears ? (v && v.of === bears.of && v.left === left ? v : { of: bears.of, left }) : null));
      const [rock, machine] = r.scores.map(Math.round);
      setBrought((b) => (b.rock === rock && b.machine === machine ? b : { rock, machine }));
      const all = lines(r, controls.kept, m.landed, keys[0], controls.refused ? 'F' : words.click, touch, words);
      const hints = all.filter((l) => l.hint).map((l) => l.text).join('|');
      if (hints !== m.hints) [m.hints, m.since] = [hints, 0];
      // how one moves: until one has for a while, and not while something comes
      const { walk, fly, ride } = m.used;
      const steers = r.helm && r.sails !== 'closing' && r.sails !== 'comes' && m.used[r.helm] < 14 ? r.helm : false;
      const moves = r.stirs !== 'nothing' || r.felled ? null : r.mode === 'sailing' ? steers : r.mode === 'riding' ? ride < 12 && 'ride' : r.mode === 'walking' ? walk < 14 && 'walk' : (r.mode === 'ready' || r.mode === 'flying') && fly < 16 && 'fly';
      const now = choose(all, touch, Math.floor(m.since / TURN), moves ? (touch ? words.teachTouch : words.teach(keys))[moves] : null, r.turns && words.weather[r.turns]);
      const key = [now.tells, now.teaches, now.does?.key, now.does?.text].join('|');
      if (key !== m.key) {
        m.key = key;
        setSaid(now);
      }
      if (speed.current) speed.current.textContent = [r.soft ? words.soft.name : '', r.mode === 'kneeling' ? '' : `${Math.round(r.speed)} km/h`].filter(Boolean).join(' · ');
      if (spice.current) spice.current.textContent = r.spice > 0.05 ? words.spice.carried(r.spice) : r.stored > 0.5 && r.mode !== 'walking' && r.mode !== 'riding' && r.mode !== 'sailing' ? words.spice.stored(r.stored) : '';
      if (height.current) height.current.textContent = r.height > 1.5 ? words.above(Math.round(r.height)) : '';
    },
  }));

  useEffect(() => {
    if (paused) setRoll(false);
    if (paused) setChart(false);
    if (paused) resume.current?.focus({ preventScroll: true });
  }, [paused]);

  const others = paused && (salon || open) ? [...(world.company?.guests.values() ?? [])].map((g) => g.name || words.together.unnamed(g.place + 1)) : [];
  const kneeling = mode === 'kneeling';
  const walking = mode === 'walking' || mode === 'arriving' || mode === 'leaving' || kneeling;
  const riding = mode === 'riding';
  /** at the controls of the craft */
  const flies = !walking && !riding;
  const sails = mode === 'sailing';

  return (
    <div className={`cockpit${touch ? ' is-touch' : ''}${paused ? ' is-paused' : ''}${chart ? ' is-mapped' : ''}${kneeling ? ' is-kneeling' : ''}`}>
      <Reticle ref={reticle} touch={touch} onLoad={() => controls.press('load')} />
      <canvas ref={strip} className="compass" aria-hidden="true" />
      <div className="say" aria-live="polite">
        {said.teaches && <p className="teach">{said.teaches}</p>}
        {said.tells && (
          <p className="say-line">
            {said.tells.split('\n').map((s, k) => (
              <span key={k}>{s}</span>
            ))}
          </p>
        )}
        {said.does &&
          (touch && said.does.tap ? (
            // it lies where a thumb walks: a finger that slides from it walks too, only a tap presses it. Browsers
            // make no click of a second finger, the one that is free while the other steers: the tap is known without them
            <button
              key={said.does.text}
              type="button"
              className="say-line say-do"
              onPointerDown={(e) => {
                tap.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
                controls.down(e.nativeEvent);
              }}
              onPointerUp={(e) => {
                const { id, x, y } = tap.current;
                if (id === e.pointerId && Math.hypot(e.clientX - x, e.clientY - y) < TAP) controls.press(said.does!.tap!);
              }}
              onClick={(e) => e.detail === 0 && controls.press(said.does!.tap!)}
            >
              {said.does.text}
            </button>
          ) : (
            <p className="say-line say-do">
              {!touch && <Key>{said.does.key}</Key>}
              <span>{said.does.text}</span>
            </p>
          ))}
      </div>
      <div ref={names} className="names" />
      <svg ref={aim} className="sight" viewBox="-24 -24 48 48" aria-hidden="true">
        <path d="M-13 -6.5A14.5 14.5 0 0 0 -13 6.5M13 -6.5A14.5 14.5 0 0 1 13 6.5" />
        <circle className="dot" r="1.5" />
        <circle className="heat" r="19.5" pathLength="1" />
        <path className="hit" d="M-10 -10L-5 -5M10 -10L5 -5M-10 10L-5 5M10 10L5 5" />
      </svg>
      <p className="news" role="status">{news}</p>
      <Talk
        ref={talk}
        controls={controls}
        solo={!salon && !open}
        touch={touch}
        alone={alone}
        paused={paused}
        onSay={onSay}
      >
        {salon && !touch && (mic !== 'off' || (!spoke && !alone)) && (
          <p ref={(el) => void (mouth.current = el)} className={`talk-key speak is-${mic}`} role="status">
            <kbd>B</kbd> {mic === 'open' ? words.voice.on : mic === 'asks' ? words.voice.asks : words.voice.open}
            {mic !== 'off' && <Microphone open />}
          </p>
        )}
      </Talk>
      {salon && touch && (
        <button
          ref={(el) => void (mouth.current = el)}
          type="button"
          className={`bubble speak is-${mic}`}
          aria-label={mic === 'off' ? words.voice.open : words.voice.shut}
          aria-pressed={mic !== 'off'}
          onClick={() => onMic('tap')}
        >
          <Microphone open={mic !== 'off'} />
        </button>
      )}
      {touch && (
        <button type="button" className="bubble people" aria-label={words.together.people} aria-expanded={roll} onClick={() => setRoll((r) => !r)}>
          <svg viewBox="-12 -12 24 24" aria-hidden="true">
            <path d="M-3.2 -3.6A3.2 3.2 0 0 0 3.2 -3.6A3.2 3.2 0 0 0 -3.2 -3.6M-6 8C-6 3 -3.5 1.6 0 1.6S6 3 6 8M-7.4 -5.4A2.4 2.4 0 1 0 -6.6 -1M7.4 -5.4A2.4 2.4 0 1 1 6.6 -1M-10.6 6C-10.6 3.4 -9.4 2 -7.6 1.7M10.6 6C10.6 3.4 9.4 2 7.6 1.7" />
          </svg>
        </button>
      )}
      {!paused && (
        <button
          type="button"
          className={touch ? 'bubble plan-button' : 'plan-key'}
          aria-label={words.plan.open}
          onClick={(e) => {
            e.currentTarget.blur(); // the keys are for the desert
            spread();
          }}
        >
          {touch ? (
            <svg viewBox="-12 -12 24 24" aria-hidden="true">
              <path d="M-9 -6L-3 -8.5L3 -6L9 -8.5V6L3 8.5L-3 6L-9 8.5ZM-3 -8.5V6M3 -6V8.5" />
            </svg>
          ) : (
            <>
              <kbd>M</kbd> {words.plan.name}
            </>
          )}
        </button>
      )}
      {chart && <Plan world={world} touch={touch} onClose={fold} />}
      {roll && <Roll name={name} here={here} scores={scores} />}
      <canvas ref={trace} className="sand-line" aria-hidden="true" />
      <Score camp={camp} {...brought} />
      {vigour && <Vigour {...vigour} />}
      <p className="flight">
        <span ref={spice} />
        <span ref={height} />
        <span ref={speed} />
      </p>
      {touch && !paused && !chart && (
        <>
          <div ref={ring} className="stick" aria-hidden="true">
            <i ref={knob} />
          </div>
          <div className="thumbs">
            {flies && (
              <Thumb controls={controls} hold="up" place="high" name={gliding && !sails ? (jets ? words.douse : words.ignite) : words.up} lit={gliding && jets && !sails}>
                {gliding && !sails ? <Flame /> : <Arrow turn={0} />}
              </Thumb>
            )}
            {(mode === 'walking' || kneeling) && (
              <Thumb controls={controls} hold="down" place="aside" name={words.soft.name} lit={soft}>
                <Tracks />
              </Thumb>
            )}
            {kneeling && (
              <button type="button" aria-label={closer ? words.spice.back : words.spice.closer} className={closer ? 'low is-lit' : 'low'} onClick={() => controls.press('near')}>
                <Lens />
              </button>
            )}
            {flies && (
              <Thumb controls={controls} hold="down" place="middle" name={words.down}>
                <Arrow turn={180} />
              </Thumb>
            )}
            {!kneeling && !riding && (
              <Thumb controls={controls} hold="fast" place="low" name={walking ? words.run : sails ? words.ships[helm === 'ray' ? 'sting' : 'lower'] : gliding ? words.flap : words.glide} lit={!walking && !sails && gliding}>
                <Arrow turn={90} twice />
              </Thumb>
            )}
            {mode === 'walking' && arms.there && (
              <button type="button" aria-label={arms.armed ? words.arms.away : words.arms.draw} className={arms.armed ? 'high is-lit' : 'high'} onClick={() => controls.press('arm')}>
                <Weapon />
              </button>
            )}
            {arms.armed && (
              <button type="button" aria-label={words.arms.next} className="middle" onClick={() => controls.press('next')}>
                <Next />
              </button>
            )}
            {(mode === 'flying' || mode === 'riding' || mode === 'sailing' || arms.armed) && (
              <button
                type="button"
                aria-label={words.guns.fire}
                className="fire"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  controls.touch = true;
                  controls.trigger(true, e.nativeEvent);
                }}
                onPointerUp={(e) => controls.trigger(false, e.nativeEvent)}
                onPointerCancel={(e) => controls.trigger(false, e.nativeEvent)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <Cross />
              </button>
            )}
            {(!walking || arms.armed) && (
              <button
                type="button"
                aria-label={arms.armed ? words.arms.aim : words.look}
                className={(arms.armed ? arms.aims : looking) ? 'eye is-lit' : 'eye'}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  controls.touch = true;
                  controls.look(true, e.nativeEvent);
                }}
                onPointerUp={(e) => controls.look(false, e.nativeEvent)}
                onPointerCancel={(e) => controls.look(false, e.nativeEvent)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <Eye />
              </button>
            )}
          </div>
        </>
      )}
      {touch && !paused && (
        <button type="button" className="halt" aria-label={words.pause} onClick={() => controls.onRelease?.()}>
          <i />
          <i />
        </button>
      )}
      {paused && (
        <div className="pause" role="dialog" aria-label={words.paused}>
          <h2>{words.paused}</h2>
          <p className="pause-choices">
            <button ref={resume} type="button" className="again" onClick={onResume}>{words.resume}</button>
            <button type="button" className="again" onClick={onLeave}>{words.leave}</button>
          </p>
          <Sides camp={camp} says={open ? (packed ? words.together.packed : words.together.fair) : undefined} onCamp={onCamp} />
          {(salon || open) && (
            <div className="with">
              <p>{others.length ? words.together.here(others) : open ? words.together.empty : words.together.alone}</p>
              {salon && <Invitation code={salon} />}
            </div>
          )}
          <dl>
            {[...(touch ? words.controlsTouch : words.controls(keys)), ...(touch ? words.plan.controlsTouch : words.plan.controls), ...(salon ? (touch ? words.voice.controlsTouch : words.voice.controls) : []), ...(salon || open ? (touch ? words.talk.controlsTouch : words.talk.controls) : []), ...(touch ? words.together.controlsTouch : words.together.controls)].map(([k, what]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
          <Credits lines={world.desert.land.credits} />
        </div>
      )}
    </div>
  );
});

/** Two footprints, one after the other. */
function Tracks() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M-6.6 2.4C-7.8 -0.2 -7.2 -3 -5 -3S-2.4 -0.2 -3.4 2.4M-6.2 4.6C-6.4 7.4 -3.6 7.4 -3.8 4.6M3.4 -3.4C2.2 -6 2.8 -8.8 5 -8.8S7.6 -6 6.6 -3.4M3.8 -1.2C3.6 1.6 6.4 1.6 6.2 -1.2" />
    </svg>
  );
}

/** Closer to the grains. */
function Lens() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M-8 -2A6 6 0 1 0 4 -2A6 6 0 1 0 -8 -2M2.4 2.4L8.5 8.5M-4.6 -2H0.6M-2 -4.6V0.6" />
    </svg>
  );
}

function Arrow({ turn, twice = false }: { turn: number; twice?: boolean }) {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true" style={{ transform: `rotate(${turn}deg)` }}>
      {twice ? <path d="M-6 1L0 -5L6 1M-6 8L0 2L6 8" /> : <path d="M-7 4L0 -4L7 4" />}
    </svg>
  );
}

function Eye() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M-10.5 0C-6 -7.4 6 -7.4 10.5 0C6 7.4 -6 7.4 -10.5 0Z" />
      <circle r="2.9" />
    </svg>
  );
}

function Cross() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M-6.5 0A6.5 6.5 0 0 0 6.5 0A6.5 6.5 0 0 0 -6.5 0M0 -10.5V-3.6M0 10.5V3.6M-10.5 0H-3.6M10.5 0H3.6" />
    </svg>
  );
}

function Weapon() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M10.5 -5L-3 1.6M8.6 -7.6L-4.6 -1.2L-10.5 5.6L-8 8.4L-3 1.6M-1.4 1L0.6 6M4 -1.4L5.4 2" />
    </svg>
  );
}

function Next() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M8 -2.5A8.3 8.3 0 0 0 -7 -4.5M-8 2.5A8.3 8.3 0 0 0 7 4.5M8.6 -7.4V-2.4H3.6M-8.6 7.4V2.4H-3.6" />
    </svg>
  );
}

function Flame() {
  return (
    <svg viewBox="-12 -12 24 24" aria-hidden="true">
      <path d="M0 -9C1 -4 6 -2 6 3A6 6 0 0 1 -6 3C-6 0 -4 -1 -3 -4C-1 -3 0 -5 0 -9Z" />
    </svg>
  );
}
