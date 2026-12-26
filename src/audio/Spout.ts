import type { Journey } from '../experience/play/Journey';
import { raw } from '../experience/core/files';
import spout from './sand/spout.mp3';

// An avalanche, a cannon, sand that rains on sand: production/web/make_sand_sound.py.

/** The blow comes that long after the start of the file, seconds: so much earlier it is heard, as the sand swells. */
const BLOW = 0.5;
/** How loud it is next to one's ear; metres at which half of that is lost; beyond which nobody hears it. */
const LOUD = { near: 1.1, half: 420, last: 4200 } as const;
/** It is heard late, metres per second, and dull: what the air lets through, Hz, from right here to that far, metres. */
const AIR = { speed: 343, through: [16000, 320], far: 2600 } as const;
/** It is asked for so many seconds before it is needed. */
const SOON = 14;

/** The spice that bursts out of the sand, from where it does. */
export class Spout {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private buffer: AudioBuffer | null = null;
  private loading: Promise<void> | null = null;
  private wanted = false;
  private turn = -1;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.out = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.out.connect(out);
  }

  /** The visitor is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (this.context) this.out.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, 0.08);
  }

  private load() {
    return (this.loading ??= raw(spout, true)
      .then((file) => this.context!.decodeAudioData(file))
      .then((buffer) => void (this.buffer = buffer), (e: unknown) => console.warn('Not heard of the pockets:', e)));
  }

  /** Once per picture. */
  update({ pocket, eye, azimuth }: Journey) {
    const c = this.context;
    if (!c || !this.wanted || !pocket || c.state !== 'running') return;
    const [x, z] = [pocket.at.x - eye.x, pocket.at.z - eye.z];
    const away = Math.hypot(x, z);
    if (pocket.age > -SOON && pocket.age < 0 && away < LOUD.last) void this.load();
    const late = away / AIR.speed - BLOW;
    if (this.turn === pocket.turn || pocket.age < late) return;
    this.turn = pocket.turn;
    // it was over before one came
    if (!this.buffer || away > LOUD.last || pocket.age > late + 0.5) return;
    const source = new AudioBufferSourceNode(c, { buffer: this.buffer });
    const [high, low] = AIR.through;
    const air = new BiquadFilterNode(c, { type: 'lowpass', frequency: high * (low / high) ** Math.min(away / AIR.far, 1), Q: 0.4 });
    const gain = new GainNode(c, { gain: LOUD.near / (1 + away / LOUD.half) });
    const side = new StereoPannerNode(c, { pan: 0.8 * Math.sin(Math.atan2(x, -z) - azimuth) * Math.min(away / 25, 1) });
    source.connect(air).connect(gain).connect(side).connect(this.out);
    source.start();
    source.onended = () => side.disconnect();
  }
}
