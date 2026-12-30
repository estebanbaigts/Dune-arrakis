import type { Journey } from '../experience/play/Journey';
import { raw } from '../experience/core/files';
import horn from './sand/horn.mp3';
import works from './sand/works.mp3';

// Thunder, iron on iron, sand: production/web/make_sand_sound.py.

/** It repeats itself exactly after so many seconds, from that second of its file on. */
const LOOP = { turn: 12, start: 0.2 } as const;
/** How loud it is next to one's ear; metres at which half of that is lost, and beyond which one hears nothing; from here on the file arrives. */
const LOUD = { works: 0.85, half: 85, last: 2400, load: 3200 } as const;
/** What stops as it turns at the end of a row: the chains, not the engines. */
const IDLE = 0.55;
/** The horn, when the Gouffre comes: how loud, metres at which half of that is lost, seconds between two calls. */
const HORN = { loud: 0.9, half: 520, every: 11 } as const;
/** What the air lets through, Hz, from right here to that far, metres; how much more of it there is in the sky. */
const AIR = { through: [15000, 170], far: 2000 } as const;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/** The harvester: its engines, its iron and the sand that runs through it, from where it is; its horn, once the Gouffre comes. */
export class Works {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private air!: BiquadFilterNode;
  private side!: StereoPannerNode;
  private loop: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private call: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private wanted = false;
  /** seconds, on the clock of the sound: the next call of its horn */
  private next = 0;
  /** how much of the wind it takes away, 0..1 */
  cover = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.side = new StereoPannerNode(c);
    this.air = new BiquadFilterNode(c, { type: 'lowpass', frequency: AIR.through[1], Q: 0.4 });
    this.air.connect(this.side).connect(this.master).connect(out);
  }

  /** The visitor is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (!on) this.cover = 0;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.3 : 0.08);
  }

  private load() {
    return (this.loading ??= (async () => {
      const c = this.context!;
      const read = async (file: string) => c.decodeAudioData(await raw(file, true));
      const [buffer, call] = await Promise.all([read(works), read(horn)]);
      this.call = call;
      const source = new AudioBufferSourceNode(c, { buffer, loop: true, loopStart: LOOP.start, loopEnd: LOOP.start + LOOP.turn });
      const gain = new GainNode(c, { gain: 0 });
      source.connect(gain).connect(this.air);
      source.start(0, LOOP.start);
      this.loop = { source, gain };
    })().catch((e: unknown) => console.warn('Not heard of the harvester:', e)));
  }

  /** Once per picture. `hush`: 0..1, how much of everything the Gouffre has silenced. */
  update({ machine, report: r, eye, azimuth }: Journey, hush: number) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running' || !machine) return;
    const [x, y, z] = [machine.heart.x - eye.x, machine.heart.y - eye.y, machine.heart.z - eye.z];
    const away = Math.hypot(x, y, z);
    if (away < LOUD.load) void this.load();
    const t = c.currentTime;
    const [low, high] = [AIR.through[1], AIR.through[0]];
    this.air.frequency.setTargetAtTime(high * (low / high) ** clamp(away / AIR.far) ** 0.7, t, 0.15);
    this.side.pan.setTargetAtTime(0.75 * Math.sin(Math.atan2(x, -z) - azimuth) * clamp((Math.hypot(x, z) - 20) / 90), t, 0.12);
    // aboard, the hull keeps some of it out
    const heard = (r.mode === 'flying' || r.mode === 'ready' ? 0.7 : 1) * (1 - hush);
    const near = (1 / (1 + (away / LOUD.half) ** 1.35)) * clamp((LOUD.last - away) / 900);
    this.cover = clamp(1.6 * near * heard);
    if (this.loop) {
      const { digs } = machine.post;
      this.loop.gain.gain.setTargetAtTime(LOUD.works * near * heard * (IDLE + (1 - IDLE) * digs), t, 0.25);
      this.loop.source.playbackRate.setTargetAtTime(0.86 + 0.14 * digs, t, 0.9);
    }
    if (!machine.alarm) this.next = Math.min(this.next, t);
    else if (this.call && t >= this.next) {
      this.next = t + HORN.every;
      const gain = new GainNode(c, { gain: (HORN.loud * heard) / (1 + (away / HORN.half) ** 1.35) });
      const source = new AudioBufferSourceNode(c, { buffer: this.call });
      source.connect(gain).connect(this.air);
      source.start(t + Math.min(away / 343, 6));
      source.onended = () => gain.disconnect();
    }
  }
}
