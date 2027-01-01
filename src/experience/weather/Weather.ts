import * as THREE from 'three';
import { flags } from '../../content/flags';
import type { Kind, Turn } from '../../content/weather';
import { DAY } from '../lighting/Heavens';
import { Tempest } from './Tempest';

/** What each of them is made of: how much of the sky the clouds take, and how hard the wind blows, 0..1. */
const MADE: Record<Kind, { cover: number; wind: number }> = {
  clear: { cover: 0, wind: 0 },
  clouds: { cover: 0.31, wind: 0.22 },
  wind: { cover: 0.16, wind: 1 },
  overcast: { cover: 1, wind: 0.34 },
  // a clear sky, and nearly no wind, until it comes
  storm: { cover: 0, wind: 0.14 },
};
/** Every day has each of these, in an order of its own. */
const HAND: readonly Kind[] = ['clear', 'clouds', 'wind', 'overcast', 'storm'];
/** How long each lasts, seconds. */
export const SPELL = DAY.lasts / HAND.length;
/** From one to the next, seconds: the wind rises faster than the sky closes. */
const COMES = { cover: 110, wind: 55 } as const;
/** It has just changed, for so many seconds: one is told then, not before it can be seen. */
const NEWS = { from: 6, to: 16 } as const;
/**
 * The wind never blows evenly: how much a gust adds to it and takes from it; how many of the slow and of the quick ones there are in a day, how many
 * times what makes them uneven comes back, whole numbers so that one day follows the other without a leap, and the share of each.
 */
const GUST = { much: 0.36, waves: [[104, 28, 0.5], [212, 57, 0.3], [470, 127, 0.2]] } as const;

/** How fast the sand goes along the ground in the strongest wind, metres a second. */
const CARRIES = 17;

const MIDDLE = new THREE.Vector3();

/** Always the same number for the same two. */
function dice(day: number, card: number) {
  let h = Math.imul(day ^ 0x5bd1e995, 0x27d4eb2d) ^ Math.imul(card + 1, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The hand of a day, shuffled: nothing but the day says how. */
function dealt(day: number) {
  const hand = [...HAND];
  for (let i = hand.length - 1; i > 0; i--) {
    const j = Math.floor(dice(day, i) * (i + 1));
    [hand[i], hand[j]] = [hand[j], hand[i]];
  }
  // never one storm right after that of the day before: there is only one wall
  if (hand[0] === 'storm') [hand[0], hand[2]] = [hand[2], hand[0]];
  return hand;
}

const turned = (was: Kind, is: Kind): Turn | null =>
  is === 'wind' ? 'rises' : is === 'overcast' ? 'closes' : was === 'wind' ? 'falls' : MADE[is].cover > MADE[was].cover ? 'gathers' : MADE[is].cover < MADE[was].cover ? 'clears' : null;

/** What the weather is in that spell, counted since the first day. */
export function spell(n: number): Kind {
  const day = Math.floor(n / HAND.length);
  return dealt(day)[n - day * HAND.length];
}

/**
 * The weather over Ocrane. Nothing but the hour says what it is, so it is the
 * same for everyone, without a word from the server. One spell after the other,
 * eight minutes each, all of them in a day.
 */
export class Weather {
  /** what it is now, or is becoming */
  kind: Kind = 'clear';
  /** 0..1: how much of the sky the clouds take; how hard the wind blows, without its gusts, and with them: harder than that in a sandstorm */
  cover = 0;
  wind = 0;
  gust = 0;
  /** what it has just begun to do */
  turns: Turn | null = null;
  /** one kind only, whatever the hour: someone asked for it, or a test did */
  forced: Kind | null = flags.weather;
  /** how hard it blows, gusts and all; how far it has carried the sand that flies, metres; how hard without its gusts */
  /** the sandstorm, wherever it is */
  readonly tempest = new Tempest();
  readonly uniforms = { uGale: { value: new THREE.Vector3() }, ...this.tempest.uniforms };

  /** `hour`: seconds since the first day; `share`: how far one is on the way from the light of the visit, that has none; `where`: where one is: a sandstorm is not everywhere at once. */
  at(hour: number, share = 1, where: Readonly<THREE.Vector3> = MIDDLE) {
    const n = Math.floor(hour / SPELL);
    const into = hour - n * SPELL;
    const [was, is] = this.forced ? [this.forced, this.forced] : [spell(n - 1), spell(n)];
    const [a, b] = [MADE[was], MADE[is]];
    const { smoothstep, lerp } = THREE.MathUtils;
    this.kind = is;
    this.cover = share * lerp(a.cover, b.cover, smoothstep(into, 0, COMES.cover));
    this.wind = share * lerp(a.wind, b.wind, smoothstep(into, 0, COMES.wind));
    this.turns = was !== is && share === 1 && into > NEWS.from && into < NEWS.to ? turned(was, is) : null;
    const { tempest } = this;
    if (this.forced !== 'storm') tempest.forget();
    const age = this.forced ? (is === 'storm' ? tempest.asked(hour) : null) : is === 'storm' ? into : was === 'storm' ? into + SPELL : null;
    tempest.at(age, share);
    const [hard, left] = tempest.wind(where);
    this.wind = Math.max(this.wind * left, hard);
    if (share === 1 && age !== null) this.turns = tempest.news(where, age) ?? this.turns;
    // small numbers keep their precision: the part of the day, not the hour
    let beat = 0;
    const turn = (2 * Math.PI * (hour % DAY.lasts)) / DAY.lasts;
    for (const [many, uneven, much] of GUST.waves) beat += much * Math.sin(many * turn + 1.7 * Math.sin(uneven * turn));
    // a sandstorm never lets go
    this.gust = Math.max(0, this.wind * (1 + GUST.much * beat * (1 - 0.65 * THREE.MathUtils.smoothstep(this.wind, 1, 1.4))));
    return this;
  }

  /** The visit has none. */
  still() {
    this.kind = 'clear';
    this.turns = null;
    this.cover = this.wind = this.gust = 0;
    this.tempest.at(null);
    this.tempest.forget();
    return this;
  }

  /** What flies goes on, for so many seconds. */
  carry(dt: number) {
    const { value } = this.uniforms.uGale;
    value.set(this.gust, value.y + dt * this.gust * CARRIES, this.wind);
  }
}
