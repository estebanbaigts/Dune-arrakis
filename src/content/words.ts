import type { ArmKind } from '../experience/arms/kinds';
import type { Camp } from './camps';
import { createContext, useContext } from 'react';
import type { Doing } from '../experience/company/Guest';
import type { Kind } from '../experience/rides/Drive';
import type { Sought } from '../experience/play/Bearings';
import type { Boards } from '../experience/play/Journey';
import type { ShipKind } from '../experience/ships/guns';
import type { Call } from './calls';
import { flags } from './flags';
import type { Cloak, Who } from './looks';
import type { Turn } from './weather';

/** Everything the site says, in the two languages one chooses from. */
export type Lang = 'fr' | 'en';

type Side = 'left' | 'right' | null;
type Rows = readonly (readonly [string, string])[];

/** A distance, as one says it. */
const road = (metres: number) => (metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`);

export interface Words {
  signature: string;
  cue: string;
  /** the pass, then the foot of the ornithopter */
  second: { title: string; line: string };
  third: { title: string; line: string };
  notice: string;
  /** who measured the dunes */
  credits: string;
  dunes: string;
  close: string;
  loading(percent: number): string;
  film: { tap: string; click: string; skip: string };
  noWebgl: string;
  failed: string;
  again: string;
  /** from the guided visit to the open desert, or on with the visit */
  enter: string;
  goOn: string;
  /** the planet, seen from space */
  chart: {
    open: string;
    comes: string;
    lost: string;
    line: string;
    /** what the marks beside the names say: one can go down there, or only look */
    down: string;
    look: string;
    turn: { mouse: string; touch: string };
    land: string;
    nears: string;
    up: string;
    /** a region did not arrive */
    failed: string;
    measured: string;
  };
  coming(percent: number): string;
  lost: string;
  away(metres: number, side: Side): string;
  /** on foot, far from it: it comes by itself */
  call: string;
  onItsWay(metres: number, side: Side): string;
  /** what the noise one makes wakes under the sand */
  worm: {
    /** from far away, on that side */
    comes(side: Side): string;
    /** on foot, in a craft on the ground, in a craft that flies low */
    nears: { walk: string; ride: string; stand: string; fly: string };
    /** it has gone under: one that is near hears every step, one that flies high only sees it go */
    listens: string;
    under: string;
    /** it stands there, and someone makes a noise */
    hears: string;
    /** it has lost the trail */
    strays: string;
    /** the sand goes down under someone's feet: too late */
    knows: string;
    /** what to remember, in the dark, once it took one; the last: one stood where it came out */
    took: { walk: string; ride: string; stand: string; fly: string; rises: string };
  };
  /** with others, in the same desert */
  together: {
    title: string;
    /** the open deserts: their name; what they are; how many people are in them; into one of them */
    open: string;
    anyone: string;
    crowd(here: number): string;
    join: string;
    /** why one may be on the other side there; one asked for the other side and may not; one was put there; nobody else yet */
    fair: string;
    packed: string;
    placed(camp: Camp): string;
    empty: string;
    /** what the link does, for who sends it; for who came by it */
    how: string;
    invited: string;
    link: string;
    copy: string;
    copied: string;
    send: string;
    name: string;
    /** someone who gave no name, in that place, 1 to 20 */
    nobody: string;
    unnamed(place: number): string;
    enter: string;
    reaching: string;
    lost: string;
    back: string;
    full: string;
    /** someone comes, someone goes; who is there */
    came(name: string): string;
    left(name: string): string;
    here(names: readonly string[]): string;
    alone: string;
    /** what the others will see of one: which of the three, in which cloak */
    who: string;
    names: Record<Who, string>;
    cloak: string;
    cloaks: Record<Cloak, string>;
    /** which side one is on, and what for; someone is, or goes over to the other; which side they are on, what whoever shot their own is */
    camp: string;
    side: string;
    sided(name: string, ours: boolean, first: boolean): string;
    sides: Record<'friend' | 'foe' | 'shame', string>;
    turn: string;
    /** the list of who is here: how many, out of how many; oneself; what each does */
    count(here: number, most: number): string;
    you: string;
    /** nobody plays them but the game */
    bot: string;
    doing: Record<Doing, string>;
    people: string;
    controls: Rows;
    controlsTouch: Rows;
  };
  /** what one says to the others */
  talk: {
    open: string;
    write: string;
    send: string;
    close: string;
    /** each call, by its name in content/calls.ts */
    calls: Record<Call, string>;
    /** what is on the wheel, as one opens it, points at something to say, at a place to show */
    points: string;
    says: string;
    shows: string;
    /** a place one shows, by the call that does it; and who shows it */
    spots: Partial<Record<Call, string>>;
    there(what: string, name: string): string;
    you: string;
    /** the keys, for the pause */
    controls: Rows;
    controlsTouch: Rows;
  };
  /** the voices: what the microphone does, why it does not */
  voice: {
    open: string;
    shut: string;
    /** what is written beside it as it is open; as the browser asks */
    on: string;
    asks: string;
    refused: string;
    none: string;
    controls: Rows;
    controlsTouch: Rows;
  };
  /** the button of the mouse that shoots; what one is told of the guns */
  click: string;
  guns: {
    fire: string;
    /** how a thumb does it */
    hold: string;
    hot: string;
    blocked(seconds: number): string;
    /** the craft was brought down; empty, on the sand, it mends; one was hit on foot; it hit the sand; one opens one's eyes again, there */
    down: string;
    mends(seconds: number): string;
    felled: Record<'foot' | 'craft', string>;
    woke: Record<'hollow' | 'start', string>;
    /** what is said to everyone: by whom, null: nobody knows; someone shoots their own, or one does */
    youFell(by: string | null): string;
    youHit(who: string): string;
    fell(who: string, by: string | null): string;
    shame(who: string): string;
    yours: string;
    /** what the one one shot was carrying */
    spoils(who: string, grams: number): string;
  };
  /** the button of the mouse that aims */
  rightClick: string;
  /** the arms one carries on foot: their names; how one takes one, how a thumb does it, puts it away, takes the next, aims, holds one's breath, loads it; where it stays on one's back */
  arms: {
    names: Record<ArmKind, string>;
    draw: string;
    tapDraw: string;
    away: string;
    next: string;
    aim: string;
    tapAim: string;
    breath: string;
    load: string;
    peace: string;
  };
  /** the spice at one's feet */
  spice: {
    kneel: string;
    /** what the hand does then: with a mouse, with a finger; closer to the sand, and back */
    dig: string;
    touch: string;
    closer: string;
    back: string;
    /** and through the lens */
    rake: string;
    slide: string;
    rise: string;
    /** nothing is left of it there */
    spent: string;
    /** what one carries */
    carried(grams: number): string;
    /** a pocket of it bursts open, or did: so far, metres, on that side; what is left in it; what one has just put aboard, and has there */
    bursts(metres: number, side: 'left' | 'right' | null, now: boolean): string;
    left(grams: number): string;
    stowed(grams: number): string;
    /** the Gouffre took it */
    eaten(grams: number): string;
    /** it burnt with the craft */
    burnt(grams: number): string;
    stored(grams: number): string;
    /** in the list of who is here: what someone has aboard, and carries */
    owns(stored: number, held: number): string;
  };
  /** the rock the Fremen live in, and its great door */
  sietch: {
    opens: string;
    shuts: string;
    /** the lift of its court: from the place where craft land, back to it, when it is up there, when someone is in it */
    descends: string;
    rises: string;
    calls: string;
    busy: string;
    /** that place: one stands on it; one flies in front of it */
    deck: string;
    shelf(metres: number, side: 'left' | 'right' | null): string;
    far(metres: number, side: 'left' | 'right' | null): string;
  };
  /** two sides want the spice; where each brings it */
  /** so many bolts more, out of so many, before the craft falls, or oneself */
  vigour: Record<'craft' | 'body', (left: number, all: number) => string>;
  camps: {
    names: Record<Camp, string>;
    /** what each does with it */
    aim: Record<Camp, string>;
    /** so much of it is to be brought there, so far, on that side; one stands there; it is done */
    bring: Record<Camp, (grams: number, metres: number, side: 'left' | 'right' | null) => string>;
    give: Record<Camp, string>;
    given(grams: number, scores: string): string;
    scores(rock: number, machine: number, goal: number): string;
    won(camp: Camp, ours: boolean): string;
  };
  /** what digs the spice: so far, on that side; null: ahead */
  harvester(metres: number, side: 'left' | 'right' | null): string;
  /** the weather has just begun to change */
  weather: Record<Turn, string>;
  /** the machines of the sand: their names; they are there, beside the craft; one gets on, and off; back behind it once one has looked around */
  rides: {
    names: Record<Kind, string>;
    there: string;
    on: Record<Kind, string>;
    off: string;
    ahead: string;
  };
  /** the two ships of Blender: what one does where one stands, then at their helm; what they are doing meanwhile */
  ships: {
    names: Record<ShipKind, string>;
    /** seen from afar, metres */
    far(metres: number, side: 'left' | 'right' | null): string;
    on: Record<NonNullable<Boards>, string>;
    /** on the sand near its gangway, inside it, on its deck: where one goes from there */
    ramp: string;
    lift: string;
    deck: string;
    /** at its helm */
    wakes: string;
    berth: string;
    out: string;
    sting: string;
    tapSting: string;
    leave: string;
    closing: string;
    rises: string;
    lower: string;
    comes: string;
    hit: string;
    crashed: string;
    call: string;
  };
  aboard: string;
  stepOut: string;
  space: string;
  takeOff: string;
  holdUp: string;
  land: string;
  tapDown: string;
  up: string;
  down: string;
  /** the key that locks the wings or lets them beat, and what it does; waiting for the speed it takes */
  shift: string;
  glide: string;
  flap: string;
  gathering: string;
  /** wings locked: what the key that climbs does then */
  ignite: string;
  douse: string;
  /** wings locked: what the gaze does then */
  dive: string;
  /** look around without leading the craft, how a thumb does it, and look ahead again */
  look: string;
  slide: string;
  ahead: string;
  run: string;
  /** the wind's step: its name, and what it is for */
  soft: { name: string; near: string; hunted: string };
  pause: string;
  paused: string;
  resume: string;
  leave: string;
  above(metres: number): string;
  /** the compass: the eight directions, from the north, the way the clock turns; how a decimal is written */
  compass: readonly string[];
  comma: string;
  /** the map: what is on it, the round, where one goes, and how one says so with a mouse or a finger */
  plan: {
    name: string;
    title: string;
    open: string;
    close: string;
    you: string;
    kinds: Record<Exclude<Sought, 'ride' | 'ship' | 'friend' | 'foe' | 'traitor'>, string>;
    round(goal: number): string;
    /** the side one is on */
    ours(camp: string): string;
    goal: string;
    none: string;
    kept: string;
    forget: string;
    choose: string;
    /** what the mouse does, then what two fingers do */
    drag: Rows;
    touch: string;
    controls: Rows;
    controlsTouch: Rows;
  };
  teach(keys: string): Record<'walk' | 'fly' | 'ride' | ShipKind, string>;
  teachTouch: Record<'walk' | 'fly' | 'ride' | ShipKind, string>;
  controls(keys: string): Rows;
  controlsTouch: Rows;
  /** what wakes up on board; the moments are in STARTUP */
  startup: readonly string[];
}

/** When each part of the martinet wakes up, seconds of the score: same numbers as Startup.ts and as the sound. */
export const STARTUP = [0.8, 1.35, 1.95, 3.9, 5.6] as const;

export const WORDS: Record<Lang, Words> = {
  en: {
    signature: 'The sand listens.',
    cue: 'Scroll to walk in',
    second: { title: 'The endless dunes', line: 'Nothing here stays still.' },
    third: { title: 'The swift', line: 'It is waiting for you.' },
    notice: 'The next scenes are being built.',
    credits: 'Credits',
    dunes: 'The dunes have the shape of real ones: the Great Sand Dunes in Colorado, and Liwa in the Rub al Khali.',
    close: 'Close',
    loading: (percent) => `Loading ${percent}%`,
    film: { tap: 'Tap for the sound', click: 'Click for the sound', skip: 'Skip' },
    noWebgl: 'This journey is drawn live in 3D, and this browser cannot do it. Open it in a recent version of Chrome, Safari, Firefox or Edge.',
    failed: 'Part of the desert did not arrive. Check your connection, then try again.',
    again: 'Try again',
    enter: 'Enter',
    goOn: 'Continue the journey',
    chart: {
      open: 'The planet',
      comes: 'The planet is coming',
      lost: 'The planet did not arrive. Try again',
      line: 'Seven regions. Choose where to go down.',
      down: 'One can go down there',
      look: 'Only seen from above for now',
      turn: { mouse: 'Drag to turn it, scroll to come closer', touch: 'Drag to turn it, pinch to come closer' },
      land: 'Go down here',
      nears: 'The ground is coming closer',
      up: 'Back to the planet',
      failed: 'This region did not arrive. Try again.',
      measured: 'The relief of the planet comes from real measurements of the Earth.',
    },
    coming: (percent) => `The swift is on its way, ${percent}%`,
    lost: 'The swift did not arrive. Call it again',
    away: (metres, side) => `The swift is ${metres} m ${side ? `to your ${side}` : 'away'}`,
    call: 'Call the swift',
    onItsWay: (metres, side) => `The swift is coming, ${metres} m ${side ? `to your ${side}` : 'away'}`,
    worm: {
      comes: (side) => `Something is coming under the sand${side ? `, from your ${side}` : ''}`,
      nears: { walk: 'It is following your steps. Stand still', ride: 'It is following the noise of the engine. Stop here', stand: 'It is following the beat of the wings. Take off', fly: 'It is following the noise. Climb' },
      listens: 'Not a sound',
      under: 'It has gone under',
      hears: 'It heard. Not a sound',
      strays: 'It has lost the trail',
      knows: 'It has heard you',
      took: { walk: 'It comes to steady steps.\nStop, and it loses the trail', ride: 'It comes to an engine at full speed.\nStop, and it loses the trail', stand: 'It comes to wings that beat close to the sand', fly: 'It comes to wings that beat close to the sand', rises: 'The sand was turning under your feet.\nWhen it turns, get out of it' },
    },
    together: {
      title: 'Play with friends',
      open: 'Join a game',
      anyone: 'Straight into an open game, no link needed: up to ten against ten. Pilots of the game take the places nobody has.',
      crowd: (here) => (here === 0 ? 'Nobody is there yet: you open the game' : here === 1 ? 'One person is playing now' : `${here} people are playing now`),
      join: 'Join',
      fair: 'Both sides stay about equal: you may be put on the other one',
      packed: 'The other side has enough people for now: you stay on this one',
      placed: (camp) => `To keep the sides equal, you play with ${camp === 'rock' ? 'the Watchers' : 'the Reapers'}`,
      empty: 'Nobody else is here yet. Whoever joins a game comes here',
      how: 'Send this link: whoever opens it comes to the same desert as you. Up to twenty people.',
      invited: 'Someone is waiting for you in their desert. Up to twenty people can be there.',
      link: 'Link to this desert',
      copy: 'Copy the link',
      copied: 'Link copied',
      send: 'Send the link',
      name: 'Your name, for the others',
      nobody: 'Nomad',
      unnamed: (place) => `Nomad ${place}`,
      enter: 'Enter together',
      reaching: 'Looking for the others',
      lost: 'The others cannot be reached for now. Trying again',
      back: 'Back with the others',
      full: 'This desert is full: twenty people at most',
      came: (name) => `${name} is here`,
      left: (name) => `${name} has left`,
      here: (names) => `With you: ${names.join(', ')}`,
      alone: 'Nobody else is here yet. Send the link',
      who: 'Your nomad',
      names: { sentinel: 'The Spires', bearer: 'The Sails', elder: 'The Silent' },
      cloak: 'Colour of the cloth',
      cloaks: { natural: 'Undyed', bone: 'Ivory', ochre: 'Ochre', rust: 'Rust', wine: 'Wine', plum: 'Plum', indigo: 'Indigo', teal: 'Teal', olive: 'Olive', soot: 'Soot' },
      camp: 'Your side',
      side: 'To fight a friend, take a side each',
      sided: (name, ours, first) => `${name} ${first ? 'is here, on' : 'goes over to'} ${ours ? 'your side' : 'the other side'}`,
      sides: { friend: 'your side', foe: 'the other side', shame: 'shoots their own' },
      turn: 'Drag to turn around',
      count: (here, most) => `In this desert: ${here} of ${most}`,
      you: 'you',
      doing: { comes: 'on the way', walks: 'on foot', gathers: 'gathering ember', rides: 'riding', sails: 'at the helm', sits: 'aboard', flies: 'flying' },
      bot: 'played by the game',
      people: 'Who is here',
      controls: [['Tab', 'hold it to see who is here']],
      controlsTouch: [['The three heads', 'see who is here']],
    },
    talk: {
      open: 'Talk to the others',
      write: 'Write to the others',
      send: 'Send',
      close: 'Close',
      calls: { come: 'Come here!', follow: 'Follow me', there: 'Go over there', board: 'Get your swift', worm: 'The Maw is coming!', still: 'Don’t move', yes: 'OK', wait: 'Wait for me', spice: 'Ember here', foe: 'Enemy there' },
      points: 'Point at what to say',
      says: 'Let go to say it',
      shows: 'Let go to show the place you look at',
      spots: { there: 'Over there', spice: 'Ember', foe: 'Enemy' },
      there: (what, name) => `${what}, says ${name}`,
      you: 'You',
      controls: [['T', 'write to the others']],
      controlsTouch: [['The bubble', 'the wheel: call the others, show them a place, write to them']],
    },
    voice: {
      open: 'Speak into the microphone',
      shut: 'Close the microphone',
      on: 'Microphone open',
      asks: 'Your browser asks: allow the microphone',
      refused: 'The browser refuses the microphone. Allow it in the settings of this site',
      none: 'No microphone can be heard',
      controls: [['B', 'hold it to speak; press it once to leave the microphone open. Those nearby hear you, and so does the Maw. You only hear those who speak once you have opened yours too; you then see each other’s internet address']],
      controlsTouch: [['The microphone', 'open it, close it. Those nearby hear you, and so does the Maw. You only hear those who speak once you have opened yours too; you then see each other’s internet address']],
    },
    click: 'Click',
    guns: {
      fire: 'Fire',
      hold: 'Hold the sight to fire',
      hot: 'The guns are too hot',
      blocked: (seconds) => `You shot at your own side. Guns blocked, ${seconds} s.\nOne changes sides in the pause`,
      down: 'It is hit: it goes down',
      mends: (seconds) => `The swift is being repaired, ${seconds} s`,
      felled: { foot: 'You were hit', craft: 'Your swift has crashed' },
      woke: { hollow: 'You open your eyes in the Hollow.\nA swift waits for you', start: 'You open your eyes where it all began.\nA swift waits for you' },
      youFell: (by) => (by ? `${by} shot you down` : 'You were shot down'),
      youHit: (who) => `You shot down ${who}`,
      fell: (who, by) => (by ? `${by} shot down ${who}` : `${who} is down`),
      shame: (who) => `${who} shoots at their own side`,
      yours: 'You shoot at your own side: everyone knows',
      spoils: (who, grams) => `You shot down ${who}: ${Math.round(grams)} g of ember for you`,
    },
    rightClick: 'Right click',
    arms: {
      names: { breaker: 'The Breaker', needle: 'The Needle', rattle: 'The Rattle' },
      draw: 'Take your weapon in hand',
      tapDraw: 'Take your weapon in hand: the button on the right',
      away: 'Put it on your back',
      next: 'Another weapon',
      aim: 'Hold to aim',
      tapAim: 'Tap the eye to aim',
      breath: 'Hold your breath: it stops swaying',
      load: 'Load it again',
      peace: 'A place of peace: weapons stay on the back',
    },
    spice: {
      kneel: 'Take some of the ember',
      dig: 'Hold the button, move the hand, let go: it is yours',
      touch: 'Slide a finger through the sand, lift it: it is yours',
      closer: 'See the grains',
      back: 'Back to the hand',
      rake: 'Rake the sand to gather the ember',
      slide: 'Slide a finger through the sand to gather the ember',
      rise: 'Get up',
      spent: 'Nothing is left here. Look a little farther',
      carried: (grams) => `${grams < 9.95 ? grams.toFixed(1) : Math.round(grams)} g of ember`,
      bursts: (metres, side, now) => `${now ? 'Ember bursts out of the sand' : 'Ember lies open on the sand'}, ${metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`} ${side ? `to your ${side}` : 'ahead'}`,
      left: (grams) => `${Math.ceil(grams)} g left here, for everyone`,
      stowed: (grams) => `${Math.round(grams)} g of ember aboard. Only the Maw can take it now`,
      eaten: (grams) => `The Maw swallowed your ${Math.round(grams)} g of ember`,
      burnt: (grams) => `${Math.round(grams)} g of ember burnt with your swift`,
      stored: (grams) => `${Math.round(grams)} g aboard`,
      owns: (stored, held) => `${Math.round(stored)} g of ember${held >= 0.5 ? `, ${Math.round(held)} g in hand` : ''}`,
    },
    sietch: {
      opens: 'Open the great door',
      shuts: 'Shut the great door',
      descends: 'Take the lift down to the court',
      rises: 'Take the lift up to the landing',
      calls: 'Call the lift',
      busy: 'Someone is in the lift',
      deck: 'At the back of the cave, a door leads down into the Hollow',
      shelf: (metres, side) => `A landing in the rock, ${metres} m ${side ? `to your ${side}` : 'ahead'}: one can land on it`,
      far: (metres, side) => `A rock in the desert: the Hollow, where the Watchers live, ${(metres / 1000).toFixed(1)} km ${side ? `to your ${side}` : 'ahead'}`,
    },
    vigour: { craft: (left, all) => `Your swift can take ${left} more of ${all} hits`, body: (left, all) => `You can take ${left} more of ${all} hits` },
    camps: {
      names: { rock: 'Watchers', machine: 'Reapers' },
      aim: { rock: 'They bring the ember to the basin of the Hollow', machine: 'They bring the ember to the harvester' },
      bring: {
        rock: (grams, metres, side) => `${Math.round(grams)} g for the basin of the Hollow, ${road(metres)} ${side ? `to your ${side}` : 'ahead'}`,
        machine: (grams, metres, side) => `${Math.round(grams)} g for the harvester, ${road(metres)} ${side ? `to your ${side}` : 'ahead'}`,
      },
      give: { rock: 'Leave the ember at the basin', machine: 'Throw the ember into the machine' },
      given: (grams, scores) => `${Math.round(grams)} g brought home. ${scores}`,
      scores: (rock, machine, goal) => `Watchers ${Math.round(rock)} g, Reapers ${Math.round(machine)} g, first to ${goal} g`,
      won: (camp, ours) => `The ${camp === 'rock' ? 'Watchers' : 'Reapers'} win this round${ours ? ': well done' : ''}. Another one begins`,
    },
    weather: {
      rises: 'The wind is rising: it covers the sound of your steps',
      falls: 'The wind is falling',
      gathers: 'Clouds are coming',
      closes: 'The sky is closing over',
      clears: 'The sky is clearing',
      looms: 'A sandstorm is coming from the west',
      strikes: 'The storm is upon you: nothing will hear your steps',
      leaves: 'The storm is moving away',
    },
    harvester: (metres, side) => `Dust in the distance: an ember harvester, ${(metres / 1000).toFixed(1)} km ${side ? `to your ${side}` : 'ahead'}`,
    rides: {
      names: { lame: 'The Blade', rafale: 'The Gale' },
      there: 'Two machines wait beside it: the Blade and the Gale',
      on: { lame: 'Get on the Blade', rafale: 'Get on the Gale' },
      off: 'Get off',
      ahead: 'Look ahead again',
    },
    ships: {
      names: { ray: 'The Ray', anvil: 'The Anvil' },
      far: (metres, side) => `A ship as tall as a cliff stands in the sand: the Anvil, ${(metres / 1000).toFixed(1)} km ${side ? `to your ${side}` : 'ahead'}`,
      on: { ray: 'Get into the Ray', helm: 'Take the helm of the Anvil', up: 'Go up to the deck', down: 'Go down to the hold' },
      ramp: 'The Anvil is open: walk up its ramp',
      lift: 'The lift is at the back: it goes up to the deck, the helm and the Rays',
      deck: 'The helm, under the amber lamp, flies the Anvil. The Rays fly too: walk up to one',
      wakes: 'The Ray wakes up',
      berth: 'Land on the Anvil',
      out: 'Land and get out',
      sting: 'Strike with the sting',
      tapSting: 'Strike with the sting',
      leave: 'Let go of the helm',
      closing: 'The gates are closing',
      rises: 'The Anvil lifts off the sand',
      lower: 'Hold to go lower',
      comes: 'The Anvil looks for flat sand and comes down',
      hit: 'The Ray is hit: it goes down',
      crashed: 'The Ray has crashed',
      call: 'Call the swift down to the sand',
    },
    aboard: 'Step aboard',
    stepOut: 'Step out',
    space: 'Space',
    takeOff: 'Take off',
    holdUp: 'Hold the up arrow to take off',
    land: 'Land here',
    tapDown: 'Touch the down arrow to land',
    up: 'Climb',
    down: 'Land',
    shift: 'Shift',
    glide: 'Lock the wings and glide',
    flap: 'Back to the wings',
    gathering: 'Gathering speed',
    ignite: 'Light the jets',
    douse: 'Put out the jets',
    dive: 'Look down to dive, up to glide again',
    look: 'Look around',
    slide: 'Slide from the eye to look around',
    ahead: 'Back behind the swift',
    run: 'Run',
    soft: { name: 'Wind step', near: 'Wind step: the Maw hears nothing', hunted: 'Wind step: walk on without a sound' },
    pause: 'Pause',
    paused: 'Paused',
    resume: 'Carry on',
    leave: 'Back to the journey',
    above: (metres) => `${metres} m above the sand`,
    compass: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
    comma: '.',
    plan: {
      name: 'Map',
      title: 'The desert',
      open: 'Open the map',
      close: 'Close the map',
      you: 'You',
      kinds: { spice: 'Ember pocket', craft: 'Your swift', harvester: 'The harvester', sietch: 'The Hollow', spot: 'The place you chose' },
      round: (goal) => `Round · ${goal} g`,
      ours: (camp) => `${camp} · you`,
      goal: 'Where you are going',
      none: 'Nowhere yet',
      kept: 'It stays marked on the compass.',
      forget: 'Forget it',
      choose: 'Choose where to go',
      drag: [['Wheel', 'Closer, farther'], ['Drag', 'Move the map']],
      touch: 'Touch the map to choose where to go',
      controls: [['M', 'The map: click on it to choose where to go']],
      controlsTouch: [['The folded map', 'See the desert, choose where to go']],
    },
    teach: (keys) => ({
      walk: `${keys} to walk, the mouse to look around, Shift to run`,
      fly: `${keys} to fly, the mouse to steer, Space to climb, C to land, Shift to glide`,
      ride: `${keys[0]} to go, ${keys[2]} to brake, the mouse to steer`,
      ray: `The mouse to steer, ${keys[0]} to go faster, Space to climb, C to land`,
      anvil: `Space to climb, ${keys[0]} to go faster, the mouse to turn, C to land`,
    }),
    teachTouch: {
      walk: 'Left thumb to walk, right thumb to look around',
      fly: 'Left thumb to fly, right thumb to steer',
      ride: 'Left thumb up to go, down to brake, right thumb to steer',
      ray: 'Right thumb to steer, left thumb up to go faster, the arrows to climb and land',
      anvil: 'The arrows to climb and land, left thumb up to go faster, right thumb to turn',
    },
    controls: (keys) => [
      [keys, 'Walk, fly, ride'],
      ['Click or F', 'Hold to fire'],
      ['Mouse', 'Look, steer; in a glide, down to dive, up to glide again'],
      ['V or right click', 'Hold to look around; on foot, to aim'],
      [`1, 2, 3, ${keys[0] === 'Z' ? 'A' : 'Q'}`, 'Your three weapons, the same key puts it away; load it'],
      ['N', 'Hold for the wheel: call the others, show a place'],
      ['Shift', 'Run, glide; in the Ray, strike; in the Anvil, go lower'],
      ['Space', 'Take off, climb; in a glide, light or put out the jets'],
      ['C', 'Land where you are; on foot, the wind step: not a sound'],
      ['E', 'Step aboard, step out; get on a machine; take the helm, ember'],
      ['R', 'Call the swift'],
      ['Wheel', 'Closer, farther'],
    ],
    controlsTouch: [
      ['Left thumb', 'Walk, fly, ride: go, brake, turn'],
      ['Right thumb', 'Look, steer; in a glide, down to dive'],
      ['Sight', 'Hold to fire, slide from it to aim'],
      ['Eye', 'Slide from it to look around without steering; on foot, tap to aim'],
      ['Weapon', 'In hand, or on your back; two arrows: another one; the rounds: load it'],
      ['Arrows', 'Climb, land'],
      ['Footprints', 'On foot, the wind step: slow, but the Maw hears nothing'],
      ['Double arrow', 'Run, glide; in the Ray, strike; in the Anvil, go lower'],
      ['Flame', 'In a glide, light or put out the jets'],
    ],
    startup: ['Sensors', 'Engines', 'Embers', 'Wings unfolding', 'Wings beating'],
  },
  fr: {
    signature: 'Le sable écoute.',
    cue: 'Faire défiler pour entrer',
    second: { title: 'Les dunes sans fin', line: 'Ici, rien ne tient en place.' },
    third: { title: 'Le martinet', line: 'Il n’attend que vous.' },
    notice: 'Les scènes suivantes sont en construction.',
    credits: 'Crédits',
    dunes: 'Ces dunes ont la forme de vraies dunes : les Great Sand Dunes, au Colorado, et Liwa, dans le Rub al-Khali.',
    close: 'Fermer',
    loading: (percent) => `Chargement ${percent} %`,
    film: { tap: 'Toucher pour le son', click: 'Cliquer pour le son', skip: 'Passer' },
    noWebgl: 'Ce voyage est dessiné en direct, en 3D, et ce navigateur ne sait pas le faire. Il s’ouvre dans une version récente de Chrome, Safari, Firefox ou Edge.',
    failed: 'Une partie du désert n’est pas arrivée. Vérifiez la connexion, puis réessayez.',
    again: 'Réessayer',
    enter: 'Entrer',
    goOn: 'Continuer la visite',
    chart: {
      open: 'La planète',
      comes: 'La planète arrive',
      lost: 'La planète n’est pas arrivée. Réessayer',
      line: 'Sept régions. Choisissez où descendre.',
      down: 'On peut y descendre',
      look: 'À voir d’en haut pour l’instant',
      turn: { mouse: 'Faire glisser pour la tourner, molette pour s’approcher', touch: 'Faire glisser pour la tourner, écarter deux doigts pour s’approcher' },
      land: 'Descendre ici',
      nears: 'Le sol approche',
      up: 'Revenir à la planète',
      failed: 'Cette région n’est pas arrivée. Réessayez.',
      measured: 'Le relief de la planète vient de vraies mesures de la Terre.',
    },
    coming: (percent) => `Le martinet arrive, ${percent} %`,
    lost: 'Le martinet n’est pas arrivé. Le rappeler',
    away: (metres, side) => `Le martinet est à ${metres} m${side ? `, sur la ${side === 'left' ? 'gauche' : 'droite'}` : ''}`,
    call: 'Rappeler le martinet',
    onItsWay: (metres, side) => `Le martinet arrive, ${metres} m${side ? `, sur la ${side === 'left' ? 'gauche' : 'droite'}` : ''}`,
    worm: {
      comes: (side) => `Quelque chose vient sous le sable${side ? `, sur la ${side === 'left' ? 'gauche' : 'droite'}` : ''}`,
      nears: { walk: 'Il suit vos pas. Ne bougez plus', ride: 'Il suit le bruit du moteur. Arrêtez-vous', stand: 'Il suit le battement des ailes. Décollez', fly: 'Il suit le bruit. Prenez de la hauteur' },
      listens: 'Plus un bruit',
      under: 'Il a plongé',
      hears: 'Il a entendu. Plus un bruit',
      strays: 'Il a perdu la trace',
      knows: 'Il vous a entendu',
      took: { walk: 'Il vient aux pas réguliers.\nArrêtez-vous, et il perd la trace', ride: 'Il vient au bruit des moteurs.\nArrêtez-vous, et il perd la trace', stand: 'Il vient aux ailes qui battent près du sable', fly: 'Il vient aux ailes qui battent près du sable', rises: 'Le sable tournait sous vos pieds.\nQuand il tourne, sortez-en' },
    },
    together: {
      title: 'Jouer entre amis',
      open: 'Rejoindre une partie',
      anyone: 'Droit dans une partie ouverte, sans lien : jusqu’à dix contre dix. Des pilotes du jeu prennent les places libres.',
      crowd: (here) => (here === 0 ? 'Personne pour l’instant : vous ouvrez la partie' : here === 1 ? 'Une personne joue en ce moment' : `${here} personnes jouent en ce moment`),
      join: 'Rejoindre',
      fair: 'Les deux camps restent à peu près égaux : on peut vous placer dans l’autre',
      packed: 'L’autre camp a assez de monde pour l’instant : vous restez dans celui-ci',
      placed: (camp) => `Pour garder les camps égaux, vous jouez avec les ${camp === 'rock' ? 'Veilleurs' : 'Moissonneurs'}`,
      empty: 'Personne d’autre pour l’instant. Qui rejoint une partie arrive ici',
      how: 'Envoyez ce lien : qui l’ouvre arrive dans le même désert que vous. Jusqu’à vingt personnes.',
      invited: 'On vous attend dans ce désert. Il peut accueillir jusqu’à vingt personnes.',
      link: 'Lien vers ce désert',
      copy: 'Copier le lien',
      copied: 'Lien copié',
      send: 'Envoyer le lien',
      name: 'Votre nom, pour les autres',
      nobody: 'Nomade',
      unnamed: (place) => `Nomade ${place}`,
      enter: 'Entrer ensemble',
      reaching: 'Recherche des autres',
      lost: 'Impossible de joindre les autres pour l’instant. Nouvel essai',
      back: 'De nouveau avec les autres',
      full: 'Ce désert est plein : vingt personnes au plus',
      came: (name) => `${name} est là`,
      left: (name) => `${name} n’est plus là`,
      here: (names) => `Avec vous : ${names.join(', ')}`,
      alone: 'Personne d’autre pour l’instant. Envoyez le lien',
      who: 'Votre nomade',
      names: { sentinel: 'Les Spires', bearer: 'Les Voiles', elder: 'Les Muets' },
      cloak: 'Couleur des tissus',
      cloaks: { natural: 'Naturelle', bone: 'Ivoire', ochre: 'Ocre', rust: 'Rouille', wine: 'Vin', plum: 'Prune', indigo: 'Indigo', teal: 'Turquoise', olive: 'Olive', soot: 'Suie' },
      camp: 'Votre camp',
      side: 'Pour vous battre entre amis, un camp chacun',
      sided: (name, ours, first) => `${name} ${first ? 'est là, dans' : 'passe dans'} ${ours ? 'votre camp' : 'l’autre camp'}`,
      sides: { friend: 'même camp', foe: 'autre camp', shame: 'tire sur les siens' },
      turn: 'Faites glisser pour tourner autour',
      count: (here, most) => `Dans ce désert : ${here} sur ${most}`,
      you: 'vous',
      doing: { comes: 'en chemin', walks: 'à pied', gathers: 'ramasse la braise', rides: 'roule', sails: 'aux commandes', sits: 'à bord', flies: 'en vol' },
      bot: 'joué par le jeu',
      people: 'Qui est là',
      controls: [['Tab', 'maintenir pour voir qui est là']],
      controlsTouch: [['Les trois têtes', 'voir qui est là']],
    },
    talk: {
      open: 'Parler aux autres',
      write: 'Écrire aux autres',
      send: 'Envoyer',
      close: 'Fermer',
      calls: { come: 'Viens !', follow: 'Suis-moi', there: 'Va là-bas', board: 'Prends ton martinet', worm: 'Le Gouffre arrive !', still: 'Ne bouge plus', yes: 'D’accord', wait: 'Attends-moi', spice: 'Braise ici', foe: 'Ennemi là-bas' },
      points: 'Visez ce que vous voulez dire',
      says: 'Relâchez pour le dire',
      shows: 'Relâchez pour montrer l’endroit que vous regardez',
      spots: { there: 'Là-bas', spice: 'Braise', foe: 'Ennemi' },
      there: (what, name) => `${what}, dit ${name}`,
      you: 'Vous',
      controls: [['T', 'écrire aux autres']],
      controlsTouch: [['La bulle', 'la roue : appeler les autres, leur montrer un endroit, leur écrire']],
    },
    voice: {
      open: 'Parler au micro',
      shut: 'Couper le micro',
      on: 'Micro ouvert',
      asks: 'Le navigateur demande : autorisez le micro',
      refused: 'Le navigateur refuse le micro. Autorisez-le dans les réglages de ce site',
      none: 'Aucun micro ne répond',
      controls: [['B', 'maintenir pour parler ; un appui laisse le micro ouvert. On vous entend de près, et le Gouffre aussi. Vous n’entendez les autres qu’après avoir ouvert le vôtre ; vous voyez alors l’adresse internet l’un de l’autre']],
      controlsTouch: [['Le micro', 'l’ouvrir, le couper. On vous entend de près, et le Gouffre aussi. Vous n’entendez les autres qu’après avoir ouvert le vôtre ; vous voyez alors l’adresse internet l’un de l’autre']],
    },
    click: 'Clic',
    guns: {
      fire: 'Tirer',
      hold: 'Maintenir le viseur pour tirer',
      hot: 'Les canons sont trop chauds',
      blocked: (seconds) => `Vous avez tiré sur votre camp. Canons bloqués, ${seconds} s.\nOn change de camp en pause`,
      down: 'Le martinet est touché : il tombe',
      mends: (seconds) => `Le martinet se répare, ${seconds} s`,
      felled: { foot: 'Un tir vous a eu', craft: 'Votre martinet s’est écrasé' },
      woke: { hollow: 'Vous rouvrez les yeux au Creux.\nUn martinet vous attend', start: 'Vous rouvrez les yeux là où tout commence.\nUn martinet vous attend' },
      youFell: (by) => (by ? `Tir de ${by} : vous êtes à terre` : 'Vous êtes à terre'),
      youHit: (who) => `Vous avez abattu ${who}`,
      fell: (who, by) => (by ? `${by} a abattu ${who}` : `${who} est à terre`),
      shame: (who) => `${who} tire sur son camp`,
      yours: 'Vous tirez sur votre camp : tout le monde le sait',
      spoils: (who, grams) => `Vous avez abattu ${who} : ${Math.round(grams)} g de braise pour vous`,
    },
    rightClick: 'Clic droit',
    arms: {
      names: { breaker: 'Le Ressac', needle: 'L’Aiguille', rattle: 'La Crécelle' },
      draw: 'Prendre son arme en main',
      tapDraw: 'Prendre son arme en main : le bouton à droite',
      away: 'La remettre dans le dos',
      next: 'Changer d’arme',
      aim: 'Maintenir pour viser',
      tapAim: 'Toucher l’œil pour viser',
      breath: 'Retenir son souffle : elle ne bouge plus',
      load: 'Recharger',
      peace: 'Ici, on est en paix : les armes restent dans le dos',
    },
    spice: {
      kneel: 'Prendre de la braise',
      dig: 'Clic tenu : la main creuse. Lâchez : c’est à vous',
      touch: 'Glissez le doigt dans le sable, levez\u2060-\u2060le : c’est à vous',
      closer: 'Voir les grains',
      back: 'Revenir à la main',
      rake: 'Passer la main dans le sable pour ramasser la braise',
      slide: 'Glisser le doigt dans le sable pour ramasser la braise',
      rise: 'Se relever',
      spent: 'Il n’y en a plus ici. Cherchez un peu plus loin',
      carried: (grams) => `${grams < 9.95 ? grams.toFixed(1).replace('.', ',') : Math.round(grams)} g de braise`,
      bursts: (metres, side, now) => `${now ? 'La braise jaillit du sable' : 'Une poche de braise est ouverte'}, à ${metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1).replace('.', ',')} km`} ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant'}`,
      left: (grams) => `Il reste ${Math.ceil(grams)} g ici, pour tout le monde`,
      stowed: (grams) => `${Math.round(grams)} g de braise à bord. Seul le Gouffre peut encore les prendre`,
      eaten: (grams) => `Le Gouffre a avalé vos ${Math.round(grams)} g de braise`,
      burnt: (grams) => `${Math.round(grams)} g de braise ont brûlé avec le martinet`,
      stored: (grams) => `${Math.round(grams)} g à bord`,
      owns: (stored, held) => `${Math.round(stored)} g de braise${held >= 0.5 ? `, ${Math.round(held)} g sur soi` : ''}`,
    },
    sietch: {
      opens: 'Ouvrir la grande porte',
      shuts: 'Fermer la grande porte',
      descends: 'Prendre le monte-charge jusqu’à la cour',
      rises: 'Prendre le monte-charge jusqu’à la plateforme',
      calls: 'Appeler le monte-charge',
      busy: 'Quelqu’un est dans le monte-charge',
      deck: 'Au fond de la grotte, une porte descend dans le Creux',
      shelf: (metres, side) => `Une plateforme dans la roche, à ${metres} m ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant'} : on peut s’y poser`,
      far: (metres, side) => `Un rocher dans le désert : le Creux, refuge des Veilleurs, à ${(metres / 1000).toFixed(1).replace('.', ',')} km ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant'}`,
    },
    vigour: { craft: (left, all) => `Votre martinet tient encore ${left} balle${left > 1 ? 's' : ''} sur ${all}`, body: (left, all) => `Vous tenez encore ${left} balle${left > 1 ? 's' : ''} sur ${all}` },
    camps: {
      names: { rock: 'Veilleurs', machine: 'Moissonneurs' },
      aim: { rock: 'Ils portent la braise au bassin du Creux', machine: 'Ils portent la braise à la moissonneuse' },
      bring: {
        rock: (grams, metres, side) => `${Math.round(grams)} g à porter au bassin du Creux, à ${road(metres).replace('.', ',')} ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant'}`,
        machine: (grams, metres, side) => `${Math.round(grams)} g à porter à la moissonneuse, à ${road(metres).replace('.', ',')} ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant'}`,
      },
      give: { rock: 'Laisser la braise au bord du bassin', machine: 'Jeter la braise dans la machine' },
      given: (grams, scores) => `${Math.round(grams)} g livrés. ${scores}`,
      scores: (rock, machine, goal) => `Veilleurs ${Math.round(rock)} g, Moissonneurs ${Math.round(machine)} g, premiers à ${goal} g`,
      won: (camp, ours) => `Les ${camp === 'rock' ? 'Veilleurs' : 'Moissonneurs'} gagnent la manche${ours ? ' : bravo' : ''}. Une autre commence`,
    },
    weather: {
      rises: 'Le vent se lève : il couvre le bruit de vos pas',
      falls: 'Le vent retombe',
      gathers: 'Des nuages arrivent',
      closes: 'Le ciel se couvre',
      clears: 'Le ciel se dégage',
      looms: 'Une tempête de sable arrive de l’ouest',
      strikes: 'La tempête est sur vous : plus rien n’entendra vos pas',
      leaves: 'La tempête s’éloigne',
    },
    harvester: (metres, side) => `De la poussière au loin : une moissonneuse de braise, à ${(metres / 1000).toFixed(1).replace('.', ',')} km ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant'}`,
    rides: {
      names: { lame: 'La Lame', rafale: 'La Rafale' },
      there: 'Deux machines attendent à côté : la Lame et la Rafale',
      on: { lame: 'Monter sur la Lame', rafale: 'Monter sur la Rafale' },
      off: 'Descendre',
      ahead: 'Regarder devant',
    },
    ships: {
      names: { ray: 'La Raie', anvil: 'L’Enclume' },
      far: (metres, side) => `Un vaisseau haut comme une falaise est posé dans le sable : l’Enclume, à ${(metres / 1000).toFixed(1).replace('.', ',')} km ${side ? `sur la ${side === 'left' ? 'gauche' : 'droite'}` : 'devant vous'}`,
      on: { ray: 'Monter dans la Raie', helm: 'Prendre la barre de l’Enclume', up: 'Monter sur le pont', down: 'Descendre dans la cale' },
      ramp: 'L’Enclume est ouverte : montez par la rampe',
      lift: 'Le monte-charge est au fond : il mène au pont, à la barre et aux Raies',
      deck: 'La barre, sous la lampe ambre, pilote l’Enclume. Les Raies volent aussi : approchez-en une',
      wakes: 'La Raie s’éveille',
      berth: 'Se poser sur l’Enclume',
      out: 'Se poser et sortir',
      sting: 'Frapper avec le dard',
      tapSting: 'Frapper avec le dard',
      leave: 'Lâcher la barre',
      closing: 'Les portes se ferment',
      rises: 'L’Enclume quitte le sable',
      lower: 'Maintenir pour descendre',
      comes: 'L’Enclume cherche un sol plat et se pose',
      hit: 'La Raie est touchée : elle tombe',
      crashed: 'La Raie s’est écrasée',
      call: 'Appeler le martinet au pied du vaisseau',
    },
    aboard: 'Monter à bord',
    stepOut: 'Sortir',
    space: 'Espace',
    takeOff: 'Décoller',
    holdUp: 'Maintenir la flèche du haut pour décoller',
    land: 'Se poser ici',
    tapDown: 'Toucher la flèche du bas pour se poser',
    up: 'Monter',
    down: 'Se poser',
    shift: 'Maj',
    glide: 'Bloquer les ailes et planer',
    flap: 'Reprendre les ailes',
    gathering: 'Prise de vitesse',
    ignite: 'Allumer les réacteurs',
    douse: 'Éteindre les réacteurs',
    dive: 'Regarder en bas pour plonger, en haut pour planer',
    look: 'Regarder autour',
    slide: 'Glisser depuis l’œil pour regarder autour',
    ahead: 'Revenir derrière le martinet',
    run: 'Courir',
    soft: { name: 'Pas du vent', near: 'Pas du vent : le Gouffre n’entend rien', hunted: 'Pas du vent : avancer sans un bruit' },
    pause: 'Pause',
    paused: 'En pause',
    resume: 'Reprendre',
    leave: 'Revenir à la visite',
    above: (metres) => `${metres} m au-dessus du sable`,
    compass: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
    comma: ',',
    plan: {
      name: 'Carte',
      title: 'Le désert',
      open: 'Ouvrir la carte',
      close: 'Fermer la carte',
      you: 'Vous',
      kinds: { spice: 'Poche de braise', craft: 'Votre martinet', harvester: 'La moissonneuse', sietch: 'Le Creux', spot: 'Le lieu choisi' },
      round: (goal) => `Manche · ${goal} g`,
      ours: (camp) => `${camp} · vous`,
      goal: 'Votre destination',
      none: 'Aucune pour l’instant',
      kept: 'Elle reste marquée sur la boussole.',
      forget: 'L’effacer',
      choose: 'Choisir où aller',
      drag: [['Molette', 'S’approcher, s’éloigner'], ['Glisser', 'Déplacer la carte']],
      touch: 'Touchez la carte pour choisir où aller',
      controls: [['M', 'La carte : un clic dessus choisit où aller']],
      controlsTouch: [['La carte pliée', 'Voir le désert, choisir où aller']],
    },
    teach: (keys) => ({
      walk: `${keys} pour marcher, la souris pour regarder, Maj pour courir`,
      fly: `${keys} pour voler, la souris pour diriger, Espace pour monter, C pour se poser, Maj pour planer`,
      ride: `${keys[0]} pour avancer, ${keys[2]} pour freiner, la souris pour tourner`,
      ray: `La souris pour diriger, ${keys[0]} pour accélérer, Espace pour monter, C pour se poser`,
      anvil: `Espace pour monter, ${keys[0]} pour accélérer, la souris pour tourner, C pour se poser`,
    }),
    teachTouch: {
      walk: 'Pouce gauche pour marcher, pouce droit pour regarder',
      fly: 'Pouce gauche pour voler, pouce droit pour diriger',
      ride: 'Pouce gauche vers le haut pour avancer, vers le bas pour freiner, pouce droit pour tourner',
      ray: 'Pouce droit pour diriger, pouce gauche vers le haut pour accélérer, les flèches pour monter et se poser',
      anvil: 'Les flèches pour monter et se poser, pouce gauche vers le haut pour accélérer, pouce droit pour tourner',
    },
    controls: (keys) => [
      [keys, 'Marcher, voler, rouler'],
      ['Clic ou F', 'Maintenir pour tirer'],
      ['Souris', 'Regarder, diriger ; en plané, vers le bas pour plonger, vers le haut pour planer'],
      ['V ou clic droit', 'Maintenir pour regarder autour ; à pied, pour viser'],
      [`1, 2, 3, ${keys[0] === 'Z' ? 'A' : 'Q'}`, 'Vos trois armes, la même touche la range ; recharger'],
      ['N', 'Maintenir pour la roue : appeler les autres, montrer un endroit'],
      ['Maj', 'Courir, planer ; la Raie frappe, l’Enclume descend'],
      ['Espace', 'Décoller, monter ; en plané, allumer ou éteindre les réacteurs'],
      ['C', 'Se poser là où l’on est ; à pied, le pas du vent : sans un bruit'],
      ['E', 'Monter à bord, sortir ; monter sur une machine ; prendre la barre, la braise'],
      ['R', 'Rappeler le martinet'],
      ['Molette', 'Plus près, plus loin'],
    ],
    controlsTouch: [
      ['Pouce gauche', 'Marcher, voler ; sur une machine : avancer, freiner, tourner'],
      ['Pouce droit', 'Regarder, diriger ; en plané, vers le bas pour plonger'],
      ['Viseur', 'Maintenir pour tirer, glisser depuis lui pour viser'],
      ['Œil', 'Glisser depuis lui pour regarder autour sans tourner ; à pied, toucher pour viser'],
      ['Arme', 'En main ou dans le dos ; deux flèches : en changer ; les balles : recharger'],
      ['Flèches', 'Monter, se poser'],
      ['Traces de pas', 'À pied, le pas du vent : lent, mais le Gouffre n’entend rien'],
      ['Double flèche', 'Courir, planer ; la Raie frappe, l’Enclume descend'],
      ['Flamme', 'En plané, allumer ou éteindre les réacteurs'],
    ],
    startup: ['Capteurs', 'Moteurs', 'Braises', 'Déploiement des ailes', 'Battement des ailes'],
  },
};

export const NAMES: Record<Lang, string> = { fr: 'Français', en: 'English' };

const KEPT = 'arrakis-lang';

/** The language of the last visit, or the one of the browser. */
export function likely(): Lang {
  if (flags.lang) return flags.lang;
  try {
    const kept = localStorage.getItem(KEPT);
    if (kept === 'fr' || kept === 'en') return kept;
  } catch {
    // a page shown inside another one may have no memory
  }
  return navigator.language.toLowerCase().startsWith('fr') ? 'fr' : 'en';
}

export function keep(lang: Lang) {
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(KEPT, lang);
  } catch {
    // not remembered: it will be asked again
  }
}

export const Spoken = createContext<Words>(WORDS.en);
export const useWords = () => useContext(Spoken);
