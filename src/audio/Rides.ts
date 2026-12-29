import type { Company } from '../experience/company/Company';
import type { Journey } from '../experience/play/Journey';
import { CANNONS } from '../experience/rides/Cannon';
import type { Drive, Kind } from '../experience/rides/Drive';
import type { Machine } from '../experience/rides/Garage';
import { raw } from '../experience/core/files';
import dig from './lame/dig.mp3';
import engine from './lame/engine.mp3';
import volley from './lame/guns.mp3';
import murmur from './lame/idle.mp3';
import ride from './lame/ride.mp3';
import kick from './lame/start.mp3';
import cut from './lame/stop.mp3';
import brake from './rafale/brake.mp3';
import carve from './rafale/carve.mp3';
import flight from './rafale/flight.mp3';
import glide from './rafale/glide.mp3';
import salvo from './rafale/guns.mp3';
import idle from './rafale/idle.mp3';
import skates from './rafale/skates.mp3';
import cough from './rafale/start.mp3';
import dies from './rafale/stop.mp3';
import wind from './rafale/wind.mp3';
import clang from './sand/clang.mp3';

// Real motorcycles, real propellers, real runners on ice and snow, real guns, each at its own speed, never faster nor slower: chosen by
// Blender and brought here by production/web/take_sounds.mjs; where each comes from is in lame/SOURCES.md and rafale/SOURCES.md.

/** What lasts: its file; it repeats itself exactly after so many seconds, from START of its file on; how loud. */
const LASTS = {
  lame: { murmur: [murmur, 5.6, 0.19], engine: [engine, 5, 0.6], ride: [ride, 9.95, 0.24] },
  rafale: { idle: [idle, 8.5, 0.3], flight: [flight, 9.5, 0.75], glide: [glide, 5.1, 0.4], skates: [skates, 8.2, 0.36], wind: [wind, 12.5, 0.2] },
} as const satisfies Record<Kind, Record<string, readonly [string, number, number]>>;
const START = 0.2;
/** A whole burst of its guns, and how loud: in one's own hands, in those of others next to one's ear. */
const BURSTS: Record<Kind, readonly [name: Moment, own: number, other: number]> = { lame: ['volley', 0.7, 1.1], rafale: ['salvo', 0.36, 0.6] };
/** Cut short, it makes way for its own echoes: seconds until it does, how fast it goes, how fast they come. */
const CUTS = { after: 0.05, dies: 0.025, comes: 0.02 } as const;
/** It carries farther than an engine: metres at which half of it is lost, beyond which one hears nothing; and one hears it late, metres per second. */
const BANGS = { half: 90, last: 1200, speed: 343 } as const;
const MOMENTS = { kick, cut, dig, cough, dies, brake, carve, clang, volley, salvo } as const;
type Moment = keyof typeof MOMENTS;

/** A piece of a recording: which one, from which second of it, for how many of them, how loud. */
type Piece = readonly [name: Moment, from: number, long: number, loud: number];
/** Each moment, or one of several that sound alike: the engine that catches, and that one stops; the sand thrown behind as it springs forward; the brakes; it comes down, or turns hard. */
const PLAYS: Record<Kind, Record<'wakes' | 'stops' | 'digs' | 'brakes' | 'lands', readonly Piece[]>> = {
  lame: {
    wakes: [['kick', 0, 4, 0.5]],
    stops: [['cut', 0, 1.5, 0.7]],
    digs: [['dig', 0.3, 1.9, 0.5]],
    brakes: [['dig', 0.45, 1.2, 0.3]],
    lands: [['dig', 0.5, 1.1, 0.75], ['dig', 0.7, 1.1, 0.75]],
  },
  rafale: {
    wakes: [['cough', 0, 5.6, 0.7]],
    stops: [['dies', 0, 4, 0.8]],
    digs: [],
    brakes: [['brake', 0, 1.5, 0.45]],
    lands: [['carve', 0, 1.2, 0.8], ['carve', 1.5, 1.2, 0.7], ['carve', 3.1, 1.1, 0.75]],
  },
};
/** Seconds after which the engine that wakes has caught, and after which what lasts has taken over from it. */
const CAUGHT: Record<Kind, readonly [number, number]> = { lame: [0.8, 2.6], rafale: [1.3, 4.2] };
/** Not the same moment twice in so many seconds; how fast one goes when the brakes are heard, metres per second, and how hard they are pressed; how hard it comes down for one to hear it, metres per second, and for all of it; into something. */
const RULES = { again: 1.3, brakes: 7, hard: 5, lands: [1.6, 6], hits: [1.5, 11] } as const;
/** How fast each goes before one hears all of what it slides on, or the air, metres per second. */
const FAST = 24;
/** Those of the others: metres at which half of it is lost, beyond which one hears nothing; how many at once; what the air lets through, Hz, from right here to that far. */
const FAR = { half: 32, last: 460, most: 3, through: [18000, 700] } as const;
/** How much of it is gone when nothing else is heard any more. */
const HUSH = 0.6;
/** Seconds in which a piece that stops before its recording does dies away, at most. */
const DIES = 0.25;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (x: number, a: number, b: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** One machine that somebody rides, as one hears it. */
interface Heard {
  from: Machine;
  drive: Drive;
  kind: Kind;
  out: GainNode;
  /** its guns, which are heard farther; the burst one hears now; how many of them, and of those cut short, one has heard */
  guns: GainNode;
  burst: { source: AudioBufferSourceNode; gain: GainNode } | null;
  bursts: number;
  cuts: number;
  air: BiquadFilterNode;
  side: StereoPannerNode;
  loops: Map<string, { source: AudioBufferSourceNode; gain: GainNode }>;
  /** when its engine was woken, when each of its moments was last heard: on the clock of the sound */
  woken: number;
  last: Map<string, number>;
  /** how fast it went a moment ago, metres per second */
  went: number;
}

/** The machines of the sand: one's own, and those of the others close by. */
export class Rides {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private readonly sounds = new Map<string, AudioBuffer>();
  private loading: Promise<void> | null = null;
  private wanted = false;
  private readonly heard = new Map<Drive, Heard>();
  private clock = 0;
  private mine: Machine | null = null;
  /** how much of the wind it covers from where one is, 0..1 */
  cover = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.master.connect(out);
  }

  /** One is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (!on) {
      this.cover = 0;
      // what is heard of a burst would no longer be what one sees
      for (const h of this.heard.values()) h.burst?.source.stop();
    }
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.2 : 0.08);
  }

  /** One goes back to the guided visit: nothing of them is left to hear. */
  rest() {
    this.hear(false);
    for (const h of [...this.heard.values()]) this.leave(h, 0.1);
  }

  private load() {
    return (this.loading ??= (async () => {
      const files = [...Object.values(LASTS).flatMap((of) => Object.entries(of).map(([name, [file]]) => [name, file] as const)), ...Object.entries(MOMENTS)];
      const all = files.map(async ([name, file]) => this.sounds.set(name, await this.context!.decodeAudioData(await raw(file, true))));
      for (const one of await Promise.allSettled(all)) if (one.status === 'rejected') console.warn('Not heard of the machines:', one.reason);
    })());
  }

  /** Once per picture. `hush`: 0..1, how much of the world holds its breath. */
  update({ eye, azimuth, garage, report: r }: Journey, company: Company | null, hush: number) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running') return;
    const now = c.currentTime;
    const dt = clamp(now - this.clock, 1e-3, 0.2);
    this.clock = now;
    const mine = garage?.on ?? null;
    this.mine = mine;
    const others = [...(company?.driven() ?? [])]
      .map((from) => ({ from, drive: from.drive, away: Math.hypot(from.drive.x - eye.x, from.drive.y - eye.y, from.drive.z - eye.z) }))
      .filter((o) => o.away < (o.from.cannon.busy || this.heard.get(o.drive)?.burst ? BANGS.last : FAR.last))
      .sort((a, b) => a.away - b.away)
      .slice(0, FAR.most);
    if (r.rideable || mine || others.length) void this.load();
    const there = new Set<Drive>(others.map((o) => o.drive));
    if (mine) there.add(mine.drive);
    for (const h of [...this.heard.values()])
      if (!there.has(h.drive)) {
        if (!h.drive.runs) this.moment(h, 'stops', 1, h.out, 0);
        this.leave(h, h.drive.runs ? 0.6 : 0.12);
      }
    this.cover = 0;
    const [cos, sin] = [Math.cos(azimuth), Math.sin(azimuth)];
    if (mine) {
      const h = this.heard.get(mine.drive) ?? this.meet(mine, now);
      this.follow(h, 0, 0, hush, now, dt);
      const hit = garage!.hit;
      if (hit > RULES.hits[0] && this.due(h, 'hits', now)) this.play(['clang', 0, 1.2, 0.8 * smooth(hit, ...RULES.hits)], h.out);
      this.cover = (0.35 + 0.5 * Math.max(mine.drive.gas, clamp(Math.abs(mine.drive.v) / FAST))) * (1 - hush);
    }
    for (const { from, drive, away } of others) {
      const h = this.heard.get(drive) ?? this.meet(from, -Infinity);
      const pan = (0.8 * ((drive.x - eye.x) * cos + (drive.z - eye.z) * sin) * Math.min(away / 12, 1)) / Math.max(away, 1);
      this.follow(h, away, pan, hush, now, dt);
    }
  }

  /** `woken`: when its engine was, on the clock of the sound; one that was running already: long ago. */
  private meet(from: Machine, woken: number): Heard {
    const c = this.context!;
    const { drive, cannon } = from;
    const side = new StereoPannerNode(c);
    side.connect(this.master);
    const air = new BiquadFilterNode(c, { type: 'lowpass', frequency: FAR.through[0], Q: 0.3 });
    air.connect(side);
    const out = new GainNode(c, { gain: 0 });
    out.connect(air);
    const guns = new GainNode(c, { gain: 0 });
    guns.connect(air);
    // a burst that has begun already is heard from where it is
    const h: Heard = { from, drive, kind: drive.rules.name, out, guns, burst: null, bursts: cannon.bursts - (cannon.at >= 0 ? 1 : 0), cuts: cannon.cuts, air, side, loops: new Map(), woken, last: new Map(), went: Math.abs(drive.v) };
    this.heard.set(drive, h);
    return h;
  }

  /** What lasts turns from the start, unheard. */
  private turn(h: Heard) {
    const c = this.context!;
    for (const [name, [, turn]] of Object.entries(LASTS[h.kind])) {
      const buffer = this.sounds.get(name);
      if (!buffer || h.loops.has(name)) continue;
      const source = new AudioBufferSourceNode(c, { buffer, loop: true, loopStart: START, loopEnd: START + turn });
      const gain = new GainNode(c, { gain: 0 });
      source.connect(gain).connect(h.out);
      source.start(0, START + Math.random() * turn);
      h.loops.set(name, { source, gain });
    }
  }

  private follow(h: Heard, away: number, pan: number, hush: number, now: number, dt: number) {
    this.turn(h);
    const { drive, kind } = h;
    const v = Math.abs(drive.v);
    const [fast, on] = [clamp(v / FAST), drive.flying ? 0 : 1];
    // how hard it turns, of what it can hold
    const side = clamp(Math.abs(v * v * drive.bend) / 9);
    const { gas, gale } = drive;
    const want: Record<string, number> =
      kind === 'lame'
        ? { murmur: 1 - clamp(v / 5 + 0.8 * gas), engine: clamp(0.25 * fast + 0.9 * gas), ride: fast * on }
        : { idle: 1 - clamp(1.3 * gale - 0.2), flight: clamp(gale - 0.2), glide: fast * on, skates: fast * on * (0.3 + 0.7 * side), wind: fast * fast };
    const since = now - h.woken;
    const caught = smooth(since, ...CAUGHT[kind]);
    for (const [name, [, , loud]] of Object.entries(LASTS[kind])) {
      const asks = name === 'murmur' || name === 'idle' ? caught : Math.max(caught, clamp(since - CAUGHT[kind][0]) * gas, name === 'engine' || name === 'flight' ? 0 : 1);
      h.loops.get(name)?.gain.gain.setTargetAtTime(loud * (want[name] ?? 0) * asks, now, 0.12);
    }
    if (since < 1 && since >= 0) this.moment(h, 'wakes', 1, h.out, now);
    const landed = drive.landed;
    if (landed > RULES.lands[0]) this.moment(h, 'lands', 0.35 + 0.65 * smooth(landed, ...RULES.lands), h.out, now);
    else if (kind === 'rafale' && side > 0.85 && on) this.moment(h, 'lands', 0.55, h.out, now);
    if (gas > 0.6 && v > 0.5 && v < 4 && on) this.moment(h, 'digs', 1, h.out, now);
    if (h.went > RULES.brakes && (h.went - v) / dt > RULES.hard && on) this.moment(h, 'brakes', smooth(h.went, 5, 20), h.out, now);
    h.went = v;
    const near = 1 / (1 + (away / FAR.half) ** 1.35) * clamp((FAR.last - away) / 80);
    h.out.gain.setTargetAtTime(near * (1 - HUSH * hush), now, 0.12);
    const [, own, other] = BURSTS[kind];
    // the first round is as loud as the others
    const bang = ((h.from === this.mine ? own : other) / (1 + away / BANGS.half)) * clamp((BANGS.last - away) / 200) * (1 - HUSH * hush);
    if (h.burst) h.guns.gain.setTargetAtTime(bang, now, 0.12);
    else h.guns.gain.setValueAtTime(bang, now);
    this.shoots(h, now + away / BANGS.speed);
    h.side.pan.setTargetAtTime(pan, now, 0.08);
    h.air.frequency.setTargetAtTime(FAR.through[0] * (FAR.through[1] / FAR.through[0]) ** clamp(away / FAR.last), now, 0.15);
  }

  /** Its guns: the whole recording from the round they are at, or, once somebody lets go, what is left of it. `when` it gets here. */
  private shoots(h: Heard, when: number) {
    const { cannon } = h.from;
    const [begun, cut] = [cannon.bursts > h.bursts, cannon.cuts > h.cuts];
    [h.bursts, h.cuts] = [cannon.bursts, cannon.cuts];
    if (cut && h.burst) {
      const { source, gain } = h.burst;
      gain.gain.setTargetAtTime(0, when + CUTS.after, CUTS.dies);
      source.stop(when + CUTS.after + 0.3);
      h.burst = this.burst(h, when + CUTS.after, CANNONS[h.kind].echo, CUTS.comes);
    }
    if (begun && cannon.at >= 0) h.burst = this.burst(h, when, cannon.at, 0);
  }

  private burst(h: Heard, at: number, from: number, comes: number) {
    const c = this.context!;
    const buffer = this.sounds.get(BURSTS[h.kind][0]);
    if (!buffer) return null;
    const source = new AudioBufferSourceNode(c, { buffer });
    const gain = new GainNode(c, { gain: comes ? 0 : 1 });
    if (comes) gain.gain.setTargetAtTime(1, at, comes);
    source.connect(gain).connect(h.guns);
    source.start(at, from);
    const one = { source, gain };
    source.onended = () => {
      gain.disconnect();
      if (h.burst === one) h.burst = null;
    };
    return one;
  }

  /** It has not been heard to do so for a while. */
  private due(h: Heard, what: string, now: number) {
    if (now - (h.last.get(what) ?? -Infinity) < RULES.again) return false;
    h.last.set(what, now);
    return true;
  }

  private moment(h: Heard, what: keyof (typeof PLAYS)[Kind], loud: number, to: AudioNode, now: number) {
    const all = PLAYS[h.kind][what];
    if (!all.length || (what === 'stops' ? false : !this.sounds.has(all[0][0]) || !this.due(h, what, now))) return;
    const [name, from, long, much] = all[Math.floor(Math.random() * all.length)];
    // the engine that stops is heard once what lasted has gone
    this.play([name, from, long, much * loud], what === 'stops' ? h.side : to, what === 'stops' ? h.out.gain.value : 1);
  }

  private play([name, from, long, loud]: Piece, to: AudioNode, share = 1) {
    const c = this.context!;
    const buffer = this.sounds.get(name);
    if (!buffer) return;
    const [at, lasts] = [c.currentTime, Math.min(long, buffer.duration - from)];
    const source = new AudioBufferSourceNode(c, { buffer });
    const gain = new GainNode(c, { gain: 0 });
    gain.gain.setValueAtTime(0, at).linearRampToValueAtTime(loud * share, at + (from > 0 ? 0.03 : 0.005));
    gain.gain.setValueAtTime(loud * share, at + lasts - Math.min(DIES, 0.4 * lasts)).linearRampToValueAtTime(0, at + lasts);
    source.connect(gain).connect(to);
    source.start(at, from, lasts);
    source.onended = () => gain.disconnect();
  }

  /** Nobody rides it any more, or it is too far. */
  private leave(h: Heard, seconds: number) {
    this.heard.delete(h.drive);
    const now = this.context!.currentTime;
    h.out.gain.setTargetAtTime(0, now, seconds / 2);
    // one gets off, and what the desert answers to its guns is still in the air
    if (seconds > 0.12) h.guns.gain.setTargetAtTime(0, now, seconds / 2);
    else this.shoots(h, now);
    for (const { source } of h.loops.values()) source.stop(now + 4 * seconds);
    // whatever still dies away does so first
    setTimeout(() => h.side.disconnect(), 5000);
  }
}
