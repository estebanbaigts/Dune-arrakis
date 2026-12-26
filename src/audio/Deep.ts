import type { Deed, Hunt } from '../experience/play/Hunt';
import type { Journey } from '../experience/play/Journey';
import type { Ride, Turn } from '../experience/play/Ride';
import { raw } from '../experience/core/files';
import burst from './sand/burst.mp3';
import call from './sand/call.mp3';
import hook from './sand/hook.mp3';
import mass from './sand/mass.mp3';
import pour from './sand/pour.mp3';
import ring from './sand/ring.mp3';
import roar from './sand/roar.mp3';
import shudder from './sand/shudder.mp3';
import shut from './sand/shut.mp3';
import slip from './sand/slip.mp3';
import song from './sand/song.mp3';

// Real sand, real avalanches, real beasts, slowed down until they are its size: production/web/make_sand_sound.py.

/** What lasts: it repeats itself exactly after so many seconds; how loud it gets. */
const LOOPS = {
  mass: { file: mass, turn: 12, loud: 1 },
  song: { file: song, turn: 9, loud: 0.2 },
  pour: { file: pour, turn: 9, loud: 0.24 },
} as const;
/** What is heard once. */
const ONCE = {
  burst: { file: burst, loud: 1.15 },
  shut: { file: shut, loud: 1.75 },
  roar: { file: roar, loud: 0.6 },
  call: { file: call, loud: 0.6 },
  ring: { file: ring, loud: 0.9 },
  hook: { file: hook, loud: 0.68 },
  slip: { file: slip, loud: 0.5 },
  shudder: { file: shudder, loud: 0.62 },
} as const;
type LoopName = keyof typeof LOOPS;
type OnceName = keyof typeof ONCE;
const NAMES = Object.keys(LOOPS) as LoopName[];
/** Where a loop starts in its file, seconds. */
const START = 0.2;

/** When it does this, one hears that: so many seconds after it started; how loud; how much faster, and higher, than it was made; what is left out of its start, seconds. */
interface Cue {
  at: number;
  what: OnceName;
  loud: number;
  rate: number;
  from?: number;
}
const fall = (at: number, loud: number, rate: number): Cue => ({ at, what: 'shut', loud, rate, from: 0.85 });
const CUES: Partial<Record<Deed, readonly Cue[]>> = {
  stands: [
    { at: 1.3, what: 'burst', loud: 1.1, rate: 0.9 },
    { at: 5.2, what: 'call', loud: 0.6, rate: 0.8 },
    { at: 14.2, what: 'roar', loud: 0.6, rate: 0.62 },
    // its arms, one after the other
    fall(18.85, 0.5, 0.8), fall(19.27, 0.42, 0.9), fall(19.7, 0.5, 0.74), fall(20.95, 0.55, 0.82), fall(21.4, 0.45, 0.92), fall(21.8, 0.55, 0.72), fall(22.2, 0.6, 0.78),
    { at: 27.8, what: 'roar', loud: 1.5, rate: 0.78 },
    { at: 28.4, what: 'call', loud: 0.9, rate: 0.72 },
    { at: 40, what: 'call', loud: 0.5, rate: 0.86 },
  ],
  leaves: [
    { at: 0.6, what: 'call', loud: 0.65, rate: 0.75 },
    { at: 13.3, what: 'burst', loud: 0.45, rate: 0.72 },
  ],
  takes: [
    { at: 0.62, what: 'slip', loud: 1.3, rate: 0.5 },
    { at: 2.75, what: 'burst', loud: 1.1, rate: 1 },
    { at: 6.2, what: 'roar', loud: 0.7, rate: 0.7 },
    fall(8.05, 0.8, 0.84), fall(8.4, 0.7, 0.92), fall(8.85, 0.85, 0.78), fall(9.2, 0.9, 0.86),
    fall(9.95, 1, 1.1),
    { at: 11, what: 'roar', loud: 1.1, rate: 0.9 },
    { at: 14.7, what: 'shut', loud: 1.1, rate: 0.96, from: 0.7 },
  ],
};
/** One of its arms strikes: seconds since it does. */
const STRIKES: readonly Cue[] = [{ at: 0.3, what: 'roar', loud: 0.9, rate: 0.86 }, fall(4.35, 1.3, 0.72), { at: 4.45, what: 'burst', loud: 0.5, rate: 1.15 }];
/** What whoever climbs on it hears, as it happens: how loud, how much faster than it was made. */
const TURNS: Partial<Record<Turn, readonly { what: OnceName; loud: number; rate: number }[]>> = {
  holds: [{ what: 'hook', loud: 1, rate: 1 }, { what: 'roar', loud: 0.42, rate: 0.74 }],
  slips: [{ what: 'slip', loud: 1, rate: 1 }],
  reins: [{ what: 'hook', loud: 0.6, rate: 1.12 }],
  stands: [{ what: 'call', loud: 0.7, rate: 1 }],
  plunges: [{ what: 'roar', loud: 0.75, rate: 0.86 }],
  yields: [{ what: 'call', loud: 0.45, rate: 1.12 }],
  throws: [{ what: 'roar', loud: 0.6, rate: 1 }],
};
/**
 * As it swims by. A ring is heard so many seconds before its edge goes by, no farther than that, metres. The sand it
 * pushes, 0..1: at its flank, on its flank, on its back; how much the distance takes away, metres.
 */
const SWIMS = { ring: 0.6, near: 80, beside: 0.5, hangs: 0.42, stands: 0.26, far: 420 };
/** Its mouth closes on someone as it swims by: that, and nothing after it. Those who asked for less movement only hear it close. */
const SNAPS: readonly Cue[] = [{ at: 0.02, what: 'shut', loud: 1, rate: 1.06, from: 0.85 }];
const GENTLY: readonly Cue[] = [{ at: 0.1, what: 'shut', loud: 0.4, rate: 0.9 }];
/** A cue one comes to later than that, seconds, is let go. */
const LATE = 0.6;
/** Metres: from where one starts to hear it, and where it goes under; at what distance it is as loud as it was made. */
const WAY = { from: 4600, to: 1500, made: 2700 };
/** The mass of sand it pushes: decibels, from where one starts to hear it to where it goes under; and what the air lets through, Hz. */
const COMES = { level: [-40, -3.5], through: [150, 11000] } as const;
/** As it dives, seconds: all of that is still there; it is swallowed; not a sound. */
const DIVES = [0.9, 2.3] as const;
/** In the air one hears nothing of what is under the sand: metres over it. */
const HIGH = [12, 120] as const;
/** How low its song falls as it goes under. */
const SINKS = 0.55;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const between = ([a, b]: readonly [number, number], k: number) => a * (b / a) ** k;

/**
 * What lives under the sand. A hill of sand comes from afar, louder and
 * louder; it dives, and there is nothing at all to hear; the desert bursts.
 * Every sound comes from where it is.
 */
export class Deep {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private side!: StereoPannerNode;
  /** what the distance leaves of the mass of sand */
  private far!: BiquadFilterNode;
  private readonly parts = new Map<LoopName, { source: AudioBufferSourceNode; gain: GainNode }>();
  private readonly sounds = new Map<OnceName, AudioBuffer>();
  private readonly playing = new Set<{ source: AudioBufferSourceNode; gain: GainNode }>();
  private loading: Promise<void> | null = null;
  private wanted = false;
  /** what it was doing, and which of the cues of that have been given */
  private deed: Deed = 'away';
  private given = 0;
  private struck = 0;
  /** seconds of sound already heard at the last picture; one feels it is about to shake itself */
  private before = 0;
  private warned = false;
  /** how much of the wind it takes away, 0..1 */
  cover = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = c.createGain();
    this.master.gain.value = this.wanted ? 1 : 0;
    this.master.connect(out);
    this.side = c.createStereoPanner();
    this.side.connect(this.master);
    this.far = c.createBiquadFilter();
    this.far.type = 'lowpass';
    this.far.frequency.value = COMES.through[0];
    this.far.Q.value = 0.5;
    this.far.connect(this.side);
  }

  /** The visitor is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.3 : 0.08);
    if (on) return;
    this.cover = 0;
    this.quiet();
  }

  /** What was heard once is over. */
  private quiet() {
    for (const { source, gain } of this.playing) {
      gain.gain.setTargetAtTime(0, this.context!.currentTime, 0.08);
      source.stop(this.context!.currentTime + 0.5);
    }
  }

  /** All of it, as soon as there is something to be heard one day. A sound that never arrives leaves the others alone. */
  load() {
    return (this.loading ??= (async () => {
      const c = this.context!;
      const read = async (file: string) => c.decodeAudioData(await raw(file, true));
      const once = Object.entries(ONCE).map(async ([name, { file }]) => this.sounds.set(name as OnceName, await read(file)));
      const loops = Object.entries(LOOPS).map(async ([name, { file, turn }]) => {
        const source = c.createBufferSource();
        source.buffer = await read(file);
        source.loop = true;
        source.loopStart = START;
        source.loopEnd = START + turn;
        const gain = c.createGain();
        gain.gain.value = 0;
        source.connect(gain).connect(name === 'mass' ? this.far : this.side);
        source.start(0, START);
        this.parts.set(name as LoopName, { source, gain });
      });
      for (const one of await Promise.allSettled([...once, ...loops])) if (one.status === 'rejected') console.warn('Not heard under the sand:', one.reason);
    })());
  }

  /** `from`: what is left out of its start, seconds. */
  private once(name: OnceName, loud: number, rate: number, from = 0) {
    const buffer = this.sounds.get(name);
    if (!buffer) return;
    const c = this.context!;
    const source = c.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = c.createGain();
    gain.gain.value = ONCE[name].loud * loud;
    source.connect(gain).connect(this.side);
    source.start(0, from);
    const one = { source, gain };
    this.playing.add(one);
    source.onended = () => {
      gain.disconnect();
      this.playing.delete(one);
    };
  }

  /** Gives those cues, from that one on, as far as that second; returns how many have been given. */
  private play(cues: readonly Cue[], given: number, second: number, near: number) {
    for (; given < cues.length && second >= cues[given].at; given++) {
      const { at, what, loud, rate, from } = cues[given];
      if (second - at < LATE) this.once(what, loud * near, rate, from);
    }
    return given;
  }

  /** What just happened to whoever climbs on it. */
  turn(turn: Turn) {
    if (!this.context || !this.wanted) return;
    for (const { what, loud, rate } of TURNS[turn] ?? []) this.once(what, loud, rate);
  }

  /** The rings that go by, the growl before it shakes itself. */
  private rides(ride: Ride, seconds: number) {
    if (ride.grip === 'none' && ride.away < SWIMS.near)
      for (const t of ride.edges) if (t <= SWIMS.ring && t > SWIMS.ring - seconds) this.once('ring', (1 - ride.away / SWIMS.near) ** 1.5, 0.94 + 0.12 * Math.random());
    const warned = ride.soon <= 1;
    if (warned && !this.warned) this.once(ride.grip === 'climbs' ? 'shudder' : 'call', ride.grip === 'climbs' ? 1 : 0.55, ride.grip === 'climbs' ? 1 : 0.8);
    this.warned = warned;
  }

  /** Once per picture. */
  update(journey: Journey) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running') return;
    const { hunt, report: r } = journey;
    if (!hunt) return;
    void this.load();
    const { deed, clock, away } = hunt;
    if (deed !== this.deed) {
      this.deed = deed;
      this.given = this.struck = 0;
    }
    // ---- what is heard once
    const near = clamp(WAY.made / Math.max(away, 1), 0.25, 1.4);
    const cues = deed !== 'takes' ? (CUES[deed] ?? []) : hunt.calm ? GENTLY : hunt.snapped ? SNAPS : CUES.takes!;
    this.given = this.play(cues, this.given, clock, hunt.takes ? 1 : near);
    if (deed === 'stands' && hunt.strikes) this.struck = this.play(STRIKES, this.struck, clock - hunt.strikes, near);
    if (deed === 'passes') this.rides(hunt.ride, Math.min(c.currentTime - this.before, 0.2));
    this.before = c.currentTime;
    // ---- what lasts
    const { through, ...volumes } = this.volumes(hunt, near, 1 - clamp((r.height - HIGH[0]) / (HIGH[1] - HIGH[0])));
    const t = c.currentTime;
    const soon = deed === 'listens' || deed === 'takes' ? 0.04 : 0.2;
    for (const name of NAMES) this.parts.get(name)?.gain.gain.setTargetAtTime(LOOPS[name].loud * volumes[name], t, soon);
    this.far.frequency.setTargetAtTime(between(COMES.through, through), t, 0.12);
    this.cover = clamp(4 * volumes.mass);
    const sinks = deed === 'dives' ? clamp(clock / DIVES[1]) : 0;
    this.parts.get('song')?.source.playbackRate.setTargetAtTime((0.9 + 0.1 * clamp(hunt.pace / 108)) * (1 - SINKS * sinks), t, 0.2);
    const here = r.mode === 'walking' || r.mode === 'kneeling' || r.mode === 'arriving' || r.mode === 'riding' ? journey.walker.position : journey.flight.position;
    const around = hunt.takes ? 0 : 0.7 * Math.sin(Math.atan2(hunt.at.x - here.x, here.z - hunt.at.z) - journey.azimuth) * clamp(away / 400);
    this.side.pan.setTargetAtTime(around, t, 0.15);
  }

  /** How loud each loop is now, 0..1, and how much of the mass the air lets through; `low`: 1 on the sand, 0 in the sky. */
  private volumes({ deed, clock, away, slides, dark, ride }: Hunt, near: number, low: number): Record<LoopName | 'through', number> {
    const none = { mass: 0, song: 0, pour: 0, through: 0 };
    if (deed === 'passes') {
      const moves = clamp(ride.swim.pace / 40);
      if (ride.grip === 'climbs') return { ...none, mass: SWIMS.hangs * (0.75 + 0.6 * ride.shakes) * moves, pour: 0.5 * moves, through: 0.55 };
      if (ride.grip === 'rides') return { ...none, mass: SWIMS.stands * moves * (1 + 1.6 * ride.warns), pour: 0.35 * moves * (1 + ride.warns), through: 0.42 + 0.2 * ride.warns };
      const [close, out] = [Math.exp(-away / SWIMS.far), 0.35 + 0.65 * ride.out];
      return { song: low * low * 0.8 * (1 - ride.out) * clamp(1.4 - away / 2300), mass: SWIMS.beside * low * out * (0.12 + 0.88 * close) * clamp(1.5 - away / 1700), pour: 0.8 * ride.out * close * close, through: 0.18 + 0.74 * close };
    }
    if (deed === 'comes' || deed === 'strays' || deed === 'dives') {
      const swallowed = deed === 'dives' ? clamp((clock - DIVES[0]) / (DIVES[1] - DIVES[0])) : 0;
      const left = low * low * (deed === 'strays' ? (1 - clamp(clock / 7)) ** 2 : 1 - swallowed ** 2);
      const close = clamp((WAY.from - away) / (WAY.from - WAY.to));
      const [from, to] = COMES.level;
      return { ...none, song: left * (0.3 + 0.7 * close), mass: left * 10 ** ((from + (to - from) * close) / 20), through: close ** 1.2 * (1 - 0.9 * swallowed) };
    }
    if (deed === 'stands') return { ...none, mass: 0.3 * Math.min(near, 1) * slides, pour: near * clamp(clock / 1.5) * (0.8 * slides + 0.8 * Math.exp(-Math.max(clock - 6, 0) / 8)), through: 0.45 };
    if (deed === 'leaves') return { ...none, mass: 0.45 * Math.min(near, 1) * slides, pour: near * slides, through: 0.5 };
    if (deed === 'takes') return { ...none, mass: (1 - dark) * 0.22 * clamp((clock - 1) / 1.5), pour: (1 - dark) * clamp((clock - 1) / 1), through: 0.6 };
    return none;
  }
}
