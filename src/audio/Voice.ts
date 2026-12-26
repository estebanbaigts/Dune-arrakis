import { raw } from '../experience/core/files';
import type { Journey } from '../experience/play/Journey';
import { CRANK, FULL } from '../experience/craft/Startup';
import slide from './sand/slide.mp3';
import steps from './sand/steps.mp3';

/** The loops repeat themselves exactly after this long (production/blender/scripts/make_flight_sound.py). */
const LOOP = 8.8;
const START = 0.2;
/** Seconds of the start-up score at which the loops take over from the recording of it. */
const HANDOVER = 10;
/** Beats per second in the recording of the wings. */
const BEATS = 15;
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
const LOOPS = ['beat', 'turbine', 'roar', 'air'] as const;
const ONCE = ['wake', 'lock', 'free', 'ignite', 'legs', 'fold', 'land'] as const;
/** The sand underfoot. */
const SAND = { steps, slide } as const;
type LoopName = (typeof LOOPS)[number];
type OnceName = (typeof ONCE)[number] | keyof typeof SAND;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/**
 * The ornithopter heard from where one stands: the start-up of the film, note
 * for note, then its wings and what drives them, or the air alone once the wings
 * are locked, and its jets for as long as they burn. Everything follows the craft itself.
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
  /** the recording of the start-up: when its first second would have been, and when it was last put back in step */
  private wake: { source: AudioBufferSourceNode; gain: GainNode; since: number; from: number } | null = null;
  /** the jets being lit: put out with them */
  private spark: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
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
      const files = [...[...LOOPS, ...ONCE].map((n) => [n, `${base}/${n}.mp3`]), ...Object.entries(SAND)];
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
    for (const name of LOOPS) this.aim(name, 0, 1);
    this.blow(0, 0);
    this.clock = 0;
  }

  /** The loops turn from the start, unheard. */
  private turn() {
    const c = this.context;
    if (!c || this.loops.size || !LOOPS.every((n) => this.sounds.has(n))) return;
    const spin = (name: LoopName) => {
      const source = c.createBufferSource();
      source.buffer = this.sounds.get(name)!;
      source.loop = true;
      source.loopStart = START;
      source.loopEnd = START + LOOP;
      source.start(0, START + Math.random() * LOOP);
      return source;
    };
    const mute = (from: AudioNode) => {
      const gain = c.createGain();
      gain.gain.value = 0;
      from.connect(gain).connect(this.craft);
      return gain;
    };
    for (const name of LOOPS) {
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

  /** Six legs that fold; they come out a little faster. */
  legs(folded: boolean) {
    this.once('legs', this.craft, 0.75, folded ? 1 : 1.3);
  }

  land() {
    this.once('land', this.craft, 1);
  }

  /** The wings lock, pair after pair; or they are let go. */
  lock(locked: boolean) {
    this.once(locked ? 'lock' : 'free', this.craft, locked ? 0.8 : 0.9);
  }

  /** A dive: the wings go back along the hull; one comes up again: they slam open. */
  sweep(swept: boolean) {
    this.once(swept ? 'free' : 'lock', this.craft, swept ? 0.7 : 1);
  }

  ignite() {
    this.douse(0.05);
    this.spark = this.once('ignite', this.craft, 0.95);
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
    // ---- the start-up: the recording runs with the score; a picture that comes late does not part them for long
    const waking = f.engines === 'waking' || (f.engines === 'running' && t < HANDOVER);
    if (waking) {
      const at = this.wake ? c.currentTime - this.wake.since : -9;
      if (Math.abs(at - t) > 0.14 && (!this.wake || c.currentTime - this.wake.from > 1.2)) {
        this.quiet(0.05);
        const w = this.once('wake', this.craft, 1, 1, t);
        if (w) this.wake = { ...w, since: c.currentTime - t, from: c.currentTime };
      }
    } else if (this.wake) this.quiet(f.engines === 'running' ? 0.35 : 0.12);

    // ---- from where one stands
    const rides = r.mode === 'riding';
    const aboard = r.mode !== 'walking' && r.mode !== 'kneeling' && r.mode !== 'arriving' && !rides;
    const { position: p, velocity: v } = f;
    const here = journey.walker.position;
    const [x, y, z] = [p.x - here.x, p.y - here.y, p.z - here.z];
    const far = Math.hypot(x, y, z);
    const away = aboard ? 0 : Math.max(far - 6, 0);
    this.shift = aboard || f.grounded ? 1 : SOUND / (SOUND + (x * v.x + y * v.y + z * v.z) / far);

    // ---- what lasts
    const running = f.engines === 'running';
    const { speed, thrust, power } = f;
    const beating = f.beating / BEATS;
    this.aim('beat', waking ? 0 : running ? power.beaten : clamp(beating) ** 1.4, clamp(beating, 0.12, 1.6));
    const turbine = running ? 1 : clamp(t / CRANK) ** 1.5;
    // wings locked and jets out, nothing works any more: one glides, and hears the air
    const { beaten, lit } = power;
    const still = running ? (1 - beaten) * (1 - lit) : 0;
    this.aim('turbine', waking ? 0 : 1.5 * turbine * (0.12 + 0.88 * beaten + 0.38 * lit * (1 - beaten)), running ? 1 + 0.16 * thrust + 0.0012 * speed : 0.35 + 0.65 * clamp(t / FULL));
    // the recording of the ignition holds the first second of the flames
    const burning = power.jets ? clamp((power.burning - 0.8) / 1.6) : 0;
    this.aim('roar', burning * (0.95 + 1.0 * thrust), 0.86 + 0.24 * thrust);
    // the rush of the air belongs to high speed, and to the silence of a glide
    const carried = Math.max(0.95 * clamp(speed / 105) ** 2.4, (0.6 + 0.4 * (1 - power.spread)) * still * clamp(speed / 60) ** 1.5);
    this.aim('air', carried + 0.7 * f.rush * clamp(speed / 105) ** 2, 0.8 + 0.42 * clamp(speed / 118));
    if (rides) this.blow(1.5 * journey.rush, journey.velocity.length());
    else this.blow(running ? f.rush : 0, speed);
    if (f.engines === 'dozing' && this.clock > 4.9 && t <= 4.9) this.once('fold', this.craft, 0.9, 1.15);
    this.clock = t;

    const near = 1 / (1 + (away / 22) ** 1.2);
    this.cover = near * (waking ? clamp(t / CRANK) : turbine) * (1 - 0.6 * still);
    this.craft.gain.setTargetAtTime(near * (1 - HUSH * hush), c.currentTime, 0.2);
    this.far.frequency.setTargetAtTime(20000 / (1 + away / 40), c.currentTime, 0.2);
    this.side.pan.setTargetAtTime(aboard ? 0 : 0.7 * Math.sin(r.bearing) * clamp(away / 6), c.currentTime, 0.1);
  }

  private quiet(seconds: number) {
    if (this.wake) this.fade(this.wake, seconds);
    this.wake = null;
  }

  /** The jets go out, and with them what is left of their ignition. */
  douse(seconds: number) {
    if (this.spark) this.fade(this.spark, seconds);
    this.spark = null;
  }

  private fade({ source, gain }: { source: AudioBufferSourceNode; gain: GainNode }, seconds: number) {
    gain.gain.setTargetAtTime(0, this.context!.currentTime, seconds / 2);
    source.stop(this.context!.currentTime + 3 * seconds);
  }
}
