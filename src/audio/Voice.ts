import { raw } from '../experience/core/files';
import type { Journey } from '../experience/play/Journey';
import { CRANK, FULL } from '../experience/craft/Startup';
import dive from './martinet/dive.mp3';
import legs from './martinet/legs.mp3';
import drag from './martinet/sand_drag.mp3';
import takeoff from './martinet/takeoff.mp3';
import talons from './martinet/talons.mp3';
import flight from './martinet/turbine_flight.mp3';
import idle from './martinet/turbine_idle.mp3';
import start from './martinet/turbine_start.mp3';
import stroke from './martinet/wing_beat.mp3';
import open from './martinet/wing_open.mp3';
import wings from './martinet/wings.mp3';
import slide from './sand/slide.mp3';
import steps from './sand/steps.mp3';

// The craft: real engines, real iron, real sand, put together by Blender and brought here by production/web/take_sounds.mjs;
// where each comes from is in martinet/SOURCES.md. The wind around it: public/assets/sound.

/** What lasts repeats itself exactly after so many seconds, from START of its file on. */
const TURNS = { wings: 4, idle: 191999 / 48000, flight: 191999 / 48000, air: 8.8 } as const;
const START = 0.2;
/** Beats per second in the file of the wings. */
const BEATS = 15;
/** Slower than that, beats per second, one hears each stroke, more and more; how loud; how fast it is played, the slowest and the quickest. */
const ONE = { by: [3.5, 8], loud: 0.6, quick: [1, 2.4] } as const;
/** How loud: the wings at full beat; the engines that drive them; the jets. */
const LOUD = { wings: 0.5, idle: 0.24, flight: 0.58 } as const;
/** How fast the engines still turn once woken, before they settle; and when nothing asks for them any more. */
const PACE = { woken: 1.42, let: 0.55 } as const;
/** Real steps in sand, one after the other in the file (production/web/make_sand_sound.py): how many, one for so many seconds, how loud. */
const STEPS = { count: 12, every: 0.6, loud: 0.34 };
/** On the steep side of a dune: how much deeper a step sounds, and how loud the sand that runs down after it. */
const SLIP = { deep: 0.16, loud: 0.17 };
/** The same foot on stone: louder, faster, and where it rings, Hz. */
const STONE = { loud: 1.25, rate: 1.42, rings: 1900 } as const;
/**
 * What speed makes of the air: it howls, higher and higher, between these two pitches, and throws sand at the hull, whose
 * hiss starts there: Hz. Between which speeds, metres per second.
 */
const GALE = { low: 430, high: 1650, hiss: 2600, from: 22, to: 114 };
/** How much of the craft is gone when nothing else is heard any more: it still flies. */
const HUSH = 0.7;
/** metres per second: how fast one hears it come */
const SOUND = 340;
const LOOPS = { wings, idle, flight } as const;
const ONCE = { start, open, stroke, takeoff, legs, talons, drag, dive, steps, slide } as const;
type LoopName = keyof typeof TURNS;
type OnceName = keyof typeof ONCE;

/** A piece of a recording: which one, seconds after the order, from which second of it, for how many of them, how loud, how fast. */
type Piece = readonly [name: OnceName, after: number, from: number, long: number, loud: number, rate: number];
/** Seconds in which a piece that stops before its recording does dies away, at most. */
const DIES = 0.12;

// The moments are those of the picture: craft/Startup, craft/Power, play/Flight.

/** The start-up, second by second: a relay for each eye and each lamp, the engines that catch, the wings let out, locked. */
const FIRE = 1.2;
const WAKE: readonly Piece[] = [
  ['talons', 0.8, 0, 0.08, 0.22, 1.5],
  ['talons', 1.02, 0, 0.08, 0.22, 1.4],
  ['start', FIRE, 0, 5, 0.6, 1],
  ['legs', 1.95, 0, 0.14, 0.45, 1.2],
  ['legs', 2.13, 0, 0.14, 0.45, 1.1],
  ['open', 3.06, 0, 3.19, 0.85, 1.125],
];
/** They go back to rest: let go, drawn in, locked. */
const REST: readonly Piece[] = [
  ['open', 0, 0, 0.6, 0.7, 1.08],
  ['open', 0.1, 0.5, 1.4, 0.65, 1.2],
  ['open', 1.21, 1.97, 1.22, 0.85, 1],
];
/** The leaves shut, and the three pairs lock, one after the other. */
const LOCK: readonly Piece[] = [
  ['open', 0, 1.45, 0.5, 0.5, 1.05],
  ['open', 0.47, 1.97, 0.28, 0.5, 1.14],
  ['open', 0.56, 1.97, 0.32, 0.6, 1.06],
  ['open', 0.65, 1.97, 1.22, 0.9, 0.97],
];
/** They slam open against the air, as one stroke does. */
const SPREAD: readonly Piece[] = [...LOCK, ['stroke', 0.3, 0.2, 1.3, 0.7, 1.1]];
/** Three bolts let go. */
const FREE: readonly Piece[] = [
  ['open', 0, 0, 0.26, 0.7, 1.12],
  ['open', 0.07, 0, 0.26, 0.55, 1.04],
  ['open', 0.14, 0, 0.55, 0.8, 0.95],
];
/** A dive: the leaves go back along the hull, and the engines are pushed far beyond what they are made for. */
const DIVE: readonly Piece[] = [
  ['open', 0, 0.5, 0.7, 0.7, 1.12],
  ['open', 0.6, 1.97, 0.5, 0.5, 1.2],
  ['dive', 0.1, 0, 2.2, 0.6, 1],
];
/** Three sparks, then one jet, then the other; the loop of the flames takes over. */
const IGNITE: readonly Piece[] = [
  ['legs', 0.04, 0, 0.07, 0.6, 1.6],
  ['legs', 0.16, 0, 0.07, 0.6, 1.6],
  ['legs', 0.28, 0, 0.07, 0.6, 1.6],
  ['start', 0.34, 0, 1.2, 1.1, 1.1],
  ['start', 0.36, 1.7, 2.9, 0.55, 1.2],
  ['start', 0.64, 0, 1, 0.9, 1],
];
/** The pawls of the winches, pair after pair, and the last pair that locks. */
const FOLD: readonly Piece[] = [
  ['legs', 0, 0, 0.98, 0.7, 1],
  ['legs', 0.86, 0.05, 0.93, 0.6, 0.94],
  ['legs', 1.84, 1, 1.07, 0.85, 1],
];
const UNFOLD: readonly Piece[] = [
  ['legs', 0, 0, 0.98, 0.7, 1.2],
  ['legs', 0.62, 0.05, 0.93, 0.6, 1.15],
  ['legs', 1.36, 1, 1.07, 0.85, 1.06],
];
/** The feet take hold; the sand they push aside. */
const TOUCH: readonly Piece[] = [
  ['talons', 0, 0, 1.2, 0.3, 0.62],
  ['legs', 0.03, 1, 1.07, 0.6, 0.86],
];
const SETTLES: readonly Piece[] = [['drag', 0, 0.25, 1.9, 0.45, 0.85]];
/** It leaves: the first real stroke, and all that it throws up, where there is sand. */
const LEAVES: readonly Piece[] = [['stroke', 0, 0.12, 1.4, 1, 1]];
const THROWS: readonly Piece[] = [['takeoff', 0.06, 0, 4.49, 0.85, 1]];
/** Low and fast, the air it tears along drags the sand: from which height down, and all of it, metres; how loud; seconds from one pass to the next. */
const SKIM = { from: 26, to: 9, loud: 0.5, every: 1.75 } as const;

/** What plays now, and may be put out before its end. */
interface Take {
  out: GainNode;
  sources: AudioBufferSourceNode[];
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/**
 * The craft heard from where one stands: its start-up, then its wings and the
 * engines that drive them, or the air alone once the wings are locked, and its
 * jets for as long as they burn. Everything follows the craft itself.
 */
export class Voice {
  private context: AudioContext | null = null;
  private readonly sounds = new Map<string, AudioBuffer>();
  private readonly loops = new Map<LoopName, { source: AudioBufferSourceNode; gain: GainNode }>();
  private gale: { howl: BiquadFilterNode; loud: GainNode; hiss: GainNode } | null = null;
  private craft!: GainNode;
  private far!: BiquadFilterNode;
  private side!: StereoPannerNode;
  private master!: GainNode;
  private stone!: BiquadFilterNode;
  private ground!: GainNode;
  /** the engines being woken; the jets being lit, put out with them; the howl of a dive, which ends with it */
  private wake: Take | null = null;
  private spark: Take | null = null;
  private howl: Take | null = null;
  /** it stood on something a moment ago; there is stone under it, not sand */
  private stood = true;
  private hard = false;
  /** beats so far, and when they were last counted; when it may next be heard to drag the sand along: the clock of the sound */
  private beats = 0;
  private told = 0;
  private skims = 0;
  private wanted = false;
  private clock = 0;
  private foot = 0;
  /** on foot, how much higher it sounds as it comes, how much lower as it goes */
  private shift = 1;
  private loading: Promise<void> | null = null;
  /** how much of everything else the craft covers from where one stands, 0..1 */
  cover = 0;

  /** To call early: nothing is heard, nothing asks for the loudspeakers yet. */
  load(base: string) {
    return (this.loading ??= (async () => {
      const reader = new OfflineAudioContext(2, 1, 48000);
      const files = Object.entries({ ...LOOPS, ...ONCE, air: `${base}/air.mp3` });
      await Promise.all(files.map(async ([n, file]) => this.sounds.set(n, await reader.decodeAudioData(await raw(file)))));
    })().catch((e: unknown) => {
      this.loading = null; // may be asked for again
      throw e;
    }));
  }

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    const gain = (to: AudioNode, value = 1) => {
      const g = c.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    };
    this.master = gain(out, 0);
    this.side = c.createStereoPanner();
    this.side.connect(this.master);
    this.far = c.createBiquadFilter();
    this.far.type = 'lowpass';
    this.far.frequency.value = 20000;
    this.far.Q.value = 0.3;
    this.far.connect(this.side);
    this.craft = gain(this.far, 1);
    this.ground = gain(this.master, 1);
    this.stone = c.createBiquadFilter();
    Object.assign(this.stone, { type: 'peaking' });
    this.stone.frequency.value = STONE.rings;
    this.stone.gain.value = 9;
    this.stone.connect(this.ground);
  }

  /** The visitor goes into the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.15 : 0.08);
    if (on) this.turn();
  }

  /** The craft sleeps, back at its place: nothing of it is left to hear. */
  rest() {
    this.hear(false);
    if (!this.context) return;
    this.quiet(0.1);
    this.douse(0.1);
    this.calm(0.1);
    for (const name of this.loops.keys()) this.aim(name, 0, 1);
    this.blow(0, 0);
    this.clock = 0;
    this.stood = true;
  }

  /** The loops turn from the start, unheard. */
  private turn() {
    const c = this.context;
    if (!c || this.loops.size || !this.sounds.has('air')) return;
    const spin = (name: LoopName) => {
      const source = c.createBufferSource();
      source.buffer = this.sounds.get(name)!;
      source.loop = true;
      source.loopStart = START;
      source.loopEnd = START + TURNS[name];
      source.start(0, START + Math.random() * TURNS[name]);
      return source;
    };
    const mute = (from: AudioNode) => {
      const gain = c.createGain();
      gain.gain.value = 0;
      from.connect(gain).connect(this.craft);
      return gain;
    };
    for (const name of Object.keys(TURNS) as LoopName[]) {
      const source = spin(name);
      this.loops.set(name, { source, gain: mute(source) });
    }
    // the same air once more, of which speed only lets the high notes through
    const air = spin('air');
    const sift = (type: BiquadFilterType, frequency: number, q: number) => {
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      air.connect(filter);
      return filter;
    };
    const howl = sift('bandpass', GALE.low, 2.6);
    this.gale = { howl, loud: mute(howl), hiss: mute(sift('highpass', GALE.hiss, 0.5)) };
  }

  /** `rush`: 0..1, how much of the speed one feels; `speed`: metres per second. It comes in gusts. */
  private blow(rush: number, speed: number) {
    if (!this.gale) return;
    const t = this.context!.currentTime;
    const { howl, loud, hiss } = this.gale;
    const fast = clamp((speed - GALE.from) / (GALE.to - GALE.from));
    const gust = () => 0.8 + 0.4 * Math.random();
    howl.frequency.setTargetAtTime(GALE.low * (GALE.high / GALE.low) ** fast * (0.95 + 0.1 * Math.random()), t, 0.14);
    loud.gain.setTargetAtTime(7 * rush ** 1.3 * (0.35 + 0.65 * fast) * gust(), t, 0.12);
    hiss.gain.setTargetAtTime(4 * rush ** 2 * (0.3 + 0.7 * fast) * gust(), t, 0.1);
  }

  private once(name: OnceName, to: AudioNode, volume = 1, rate = 1, from = 0, length?: number) {
    const buffer = this.sounds.get(name);
    if (!buffer || !this.context) return null;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.context.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(to);
    source.start(0, from, length);
    source.onended = () => gain.disconnect();
    return { source, gain };
  }

  /** What stands around one sends one's steps back there. */
  answer(hall: AudioNode) {
    this.stone.connect(hall);
  }

  /** A pouch one empties. */
  give() {
    this.once('slide', this.ground, 0.55, 1.25);
  }

  /** `steep`: 0..1, how much sand runs down after the foot; `stone`: one walks on stone, with a little sand on it. */
  step(strength: number, steep = 0, stone = false) {
    this.foot = (this.foot + 1 + Math.floor(Math.random() * (STEPS.count - 1))) % STEPS.count;
    const at = this.foot * STEPS.every;
    if (stone) return void this.once('steps', this.stone, STEPS.loud * STONE.loud * strength, STONE.rate * (0.95 + 0.1 * Math.random()), at, STEPS.every - 0.02);
    this.once('steps', this.ground, STEPS.loud * strength, (0.94 + 0.12 * Math.random()) * (1 - SLIP.deep * steep), at, STEPS.every - 0.02);
    if (steep > 0.1) this.once('slide', this.ground, SLIP.loud * steep, 0.85 + 0.3 * Math.random());
  }

  /** `late`: seconds of it that are already over. */
  private play(score: readonly Piece[], late = 0): Take | null {
    const c = this.context;
    if (!c) return null;
    const out = c.createGain();
    out.connect(this.craft);
    const sources: AudioBufferSourceNode[] = [];
    for (const [name, after, from, long, loud, rate] of score) {
      const buffer = this.sounds.get(name);
      const over = Math.max(late - after, 0) * rate;
      if (!buffer || over >= long) continue;
      const at = c.currentTime + Math.max(after - late, 0);
      const [begin, lasts] = [from + over, Math.min(long - over, buffer.duration - from - over)];
      const end = at + lasts / rate;
      const source = new AudioBufferSourceNode(c, { buffer, playbackRate: rate });
      const gain = new GainNode(c, { gain: loud });
      if (over) gain.gain.setValueAtTime(0, at).linearRampToValueAtTime(loud, at + 0.05);
      gain.gain.setValueAtTime(loud, Math.max(end - Math.min(DIES, 0.4 * (end - at)), at + 0.05 * Math.sign(over))).linearRampToValueAtTime(0, end);
      source.connect(gain).connect(out);
      source.start(at, begin, lasts);
      sources.push(source);
    }
    let left = sources.length;
    for (const s of sources) s.onended = () => --left || out.disconnect();
    if (!left) out.disconnect();
    return { out, sources };
  }

  /** Six legs that fold; they come out a little faster. */
  legs(folded: boolean) {
    this.play(folded ? FOLD : UNFOLD);
  }

  land() {
    this.play(this.hard ? TOUCH : [...TOUCH, ...SETTLES]);
  }

  /** The wings lock, pair after pair; or they are let go. */
  lock(locked: boolean) {
    if (!locked) this.calm(0.3);
    this.play(locked ? LOCK : FREE);
  }

  /** A dive: the wings go back along the hull; one comes up again: they slam open. */
  sweep(swept: boolean) {
    this.calm(0.25);
    const heard = this.play(swept ? DIVE : SPREAD);
    if (swept) this.howl = heard;
  }

  ignite() {
    this.douse(0.05);
    this.spark = this.play(IGNITE);
  }

  private aim(name: LoopName, volume: number, rate: number) {
    const l = this.loops.get(name);
    if (!l) return;
    const t = this.context!.currentTime;
    l.gain.gain.setTargetAtTime(volume, t, 0.07);
    l.source.playbackRate.setTargetAtTime(rate * this.shift, t, 0.05);
  }

  /** Once per picture. `hush`: 0..1, how much of the world holds its breath. */
  update(journey: Journey, hush = 0) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running') return;
    if (this.master.gain.value === 0) this.hear(true); // the first touch came after the visitor walked in
    this.turn();
    const f = journey.flight;
    const r = journey.report;
    const t = f.clock;
    const running = f.engines === 'running';
    // ---- the start-up: each thing at its second, whatever the pictures do; what was to last is taken up where it would be
    const waking = f.engines === 'waking';
    if (waking) {
      for (const piece of WAKE)
        if (piece[0] === 'start' ? !this.wake && t >= piece[1] : this.clock < piece[1] && t >= piece[1]) {
          const heard = this.play([piece], t - piece[1] > 0.25 ? t : piece[1]);
          if (piece[0] === 'start') this.wake = heard;
        }
    } else if (!running) this.quiet(0.25);
    else if (t > 12) this.wake = null;

    // ---- from where one stands
    const aboard = r.mode !== 'walking' && r.mode !== 'kneeling' && r.mode !== 'riding' && r.mode !== 'arriving';
    const { position: p, velocity: v } = f;
    const here = journey.walker.position;
    const [x, y, z] = [p.x - here.x, p.y - here.y, p.z - here.z];
    const far = Math.hypot(x, y, z);
    const away = aboard ? 0 : Math.max(far - 6, 0);
    this.shift = aboard || f.grounded ? 1 : SOUND / (SOUND + (x * v.x + y * v.y + z * v.z) / far);

    // ---- what lasts
    const { speed, thrust, power } = f;
    // wings locked and jets out, nothing works any more: one glides, and hears the air
    const { beaten, lit } = power;
    const still = running ? (1 - beaten) * (1 - lit) : 0;
    const beating = f.beating / BEATS;
    const many = clamp((f.beating - ONE.by[0]) / (ONE.by[1] - ONE.by[0]));
    this.aim('wings', LOUD.wings * many * (running ? beaten : clamp(beating) ** 0.7), clamp(beating, 0.4, 1.6));
    // slower than that, one hears each of them
    const before = Math.floor(this.beats);
    this.beats += f.beating * clamp(c.currentTime - this.told, 0, 0.1);
    this.told = c.currentTime;
    if (many < 1 && Math.floor(this.beats) > before) {
      const quick = ONE.quick[0] + (ONE.quick[1] - ONE.quick[0]) * clamp(f.beating / ONE.by[1]);
      this.play([['stroke', 0, 0.12, 1.4, ONE.loud * (1 - many) * (running ? beaten : 1), quick * (0.96 + 0.08 * Math.random())]]);
    }
    // the engines: the recording of their waking dies away as these take over, which then settle
    const turbine = running ? 1 : clamp(t / CRANK) ** 1.5;
    const taken = this.wake ? clamp((t - FIRE - 4.1) / 0.8) : running ? 1 : turbine;
    const settled = running || !waking ? 1 : clamp((t - FIRE - 4.1) / (FULL - FIRE - 4.1));
    const pace = running ? (PACE.let + (1 - PACE.let) * beaten) * (1 + 0.16 * thrust + 0.0012 * speed) : waking ? PACE.woken + (1 - PACE.woken) * settled : 0.35 + 0.65 * clamp(t / FULL);
    this.aim('idle', LOUD.idle * taken * (running ? beaten : 1), pace);
    // the recording of the ignition holds the first second of the flames
    const burning = power.jets ? clamp((power.burning - 0.8) / 1.6) : 0;
    this.aim('flight', LOUD.flight * burning * (0.6 + 0.4 * thrust), 0.9 + 0.14 * thrust + 0.0006 * speed);
    // ---- it leaves the ground; it skims it
    this.hard = !!journey.site?.on && (journey.site.above(p) || journey.site.inside(p) > 0.3);
    if (this.stood && !f.grounded && running) this.play(this.hard ? LEAVES : [...LEAVES, ...THROWS]);
    this.stood = f.grounded;
    const low = f.rush * clamp((SKIM.from - f.height) / (SKIM.from - SKIM.to)) * (this.hard ? 0 : 1);
    if (low > 0.12 && c.currentTime > this.skims) {
      const rate = 0.95 + 0.25 * Math.random();
      this.skims = c.currentTime + SKIM.every / rate;
      this.play([['drag', 0, 0, 2.4, SKIM.loud * low, rate]]);
    }
    // the rush of the air belongs to high speed, and to the silence of a glide
    const carried = Math.max(0.95 * clamp(speed / 105) ** 2.4, (0.6 + 0.4 * (1 - power.spread)) * still * clamp(speed / 60) ** 1.5);
    this.aim('air', carried + 0.7 * f.rush * clamp(speed / 105) ** 2, 0.8 + 0.42 * clamp(speed / 118));
    this.blow(running ? f.rush : 0, speed);
    if (f.engines === 'dozing' && this.clock > 4.9 && t <= 4.9) this.play(REST);
    this.clock = t;

    const near = 1 / (1 + (away / 22) ** 1.2);
    this.cover = near * (waking ? clamp(t / CRANK) : turbine) * (1 - 0.6 * still);
    this.craft.gain.setTargetAtTime(near * (1 - HUSH * hush), c.currentTime, 0.2);
    this.far.frequency.setTargetAtTime(20000 / (1 + away / 40), c.currentTime, 0.2);
    this.side.pan.setTargetAtTime(aboard ? 0 : 0.7 * Math.sin(r.bearing) * clamp(away / 6), c.currentTime, 0.1);
  }

  private quiet(seconds: number) {
    this.wake = this.fade(this.wake, seconds);
  }

  /** The jets go out, and with them what is left of their ignition. */
  douse(seconds: number) {
    this.spark = this.fade(this.spark, seconds);
  }

  /** The dive is over. */
  private calm(seconds: number) {
    this.howl = this.fade(this.howl, seconds);
  }

  private fade(take: Take | null, seconds: number) {
    if (!take) return null;
    const now = this.context!.currentTime;
    take.out.gain.setTargetAtTime(0, now, seconds / 2);
    for (const s of take.sources) s.stop(now + 3 * seconds);
    return null;
  }
}
