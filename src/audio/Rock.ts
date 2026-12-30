import type { Site } from '../experience/sietch/Site';
import type { Journey } from '../experience/play/Journey';
import { raw } from '../experience/core/files';
import gate from './sand/gate.mp3';

// The door is real iron and real stone, slowed down: production/web/make_sand_sound.py.

/** The great door, metres: as loud as it can be up to there, and half as loud every so often. */
const GATE = { loud: 0.9, near: 12, half: 26 } as const;
/** The lift of the court, real iron too: which part of it goes round, seconds, how fast, how loud, the highest note; what one hears as it stops. */
const LIFT = { from: 1.6, to: 5.4, rate: 1.55, loud: 0.42, high: 1500, near: 5, half: 18, stops: { rate: 2.3, loud: 0.7, long: 0.55 } } as const;
/** What the hall gives back: seconds, how loud, the highest note stone sends back, Hz. */
const ECHO = { long: 2.6, loud: 0.5, high: 2400 } as const;
/** The drops that fall into the basin: seconds between two of them, how loud from one step away, how far one hears them, metres. */
const DROPS = { every: [0.5, 3.2], loud: 0.16, far: 16 } as const;

/** The sietch: its great door, the drops that fall into its basin, and all that its hall sends back. */
export class Rock {
  /** what one hears of oneself in there, and of the drops: the hall answers it */
  hall!: GainNode;
  /** 0..1: how much of the wind is left between its walls */
  shelter = 0;
  private context: AudioContext | null = null;
  private master!: GainNode;
  private answers = false;
  private sound: Promise<AudioBuffer | null> | null = null;
  private turning: { source: AudioBufferSourceNode; gain: GainNode; side: StereoPannerNode } | null = null;
  private wanted = false;
  private wide: boolean | null = null;
  private winch: { source: AudioBufferSourceNode; gain: GainNode; side: StereoPannerNode } | null = null;
  private iron: AudioBuffer | null = null;
  private stops: number | null = null;
  private next = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.master = new GainNode(c, { gain: this.wanted ? 1 : 0 });
    this.master.connect(out);
    this.hall = new GainNode(c, { gain: 0 });
  }

  hear(on: boolean) {
    this.wanted = on;
    if (!on) this.shelter = 0;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.15 : 0.06);
  }

  /** The walls of the hall: a noise that dies away, made once. */
  private wall(c: AudioContext) {
    this.answers = true;
    const n = Math.floor(ECHO.long * c.sampleRate);
    const buffer = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: c.sampleRate });
    for (let ch = 0; ch < 2; ch++) {
      const d = buffer.getChannelData(ch);
      const dies = Math.exp(-5.5 / n);
      let [low, k, loud] = [0, 0, 1];
      for (let i = 0; i < n; i++, loud *= dies) {
        const t = i / c.sampleRate;
        // the farther it went, the duller it is
        if (i % 256 === 0) k = 1 - Math.exp((-2 * Math.PI * ECHO.high * Math.exp(-t / 1.1)) / c.sampleRate);
        low += (2 * Math.random() - 1 - low) * k;
        d[i] = low * Math.min(1, t / 0.018) * loud;
      }
    }
    this.hall.connect(new ConvolverNode(c, { buffer })).connect(new GainNode(c, { gain: ECHO.loud })).connect(this.master);
  }

  private load() {
    const c = this.context!;
    return (this.sound ??= raw(gate, true)
      .then((file) => c.decodeAudioData(file))
      .catch((e: unknown) => (console.warn('Not heard of the door:', e), null)));
  }

  /** Once per picture. */
  update({ site, walker, report }: Journey, ear: Readonly<{ x: number; y: number; z: number }>, right: Readonly<{ x: number; z: number }>) {
    const c = this.context;
    if (!c || !this.wanted || c.state !== 'running' || !site?.on) return void (this.shelter = 0);
    const { x, z } = site.gate;
    const [dx, dz] = [x - ear.x, z - ear.z];
    const far = Math.hypot(dx, dz);
    if (far < 260) void this.load();
    const t = c.currentTime;
    const loud = GATE.loud * 2 ** (-Math.max(far - GATE.near, 0) / GATE.half);
    const side = far > 1 ? (0.7 * (dx * right.x + dz * right.z)) / far : 0;
    if (this.wide !== null && this.wide !== site.wide) void this.turn(loud, side);
    this.wide = site.wide;
    this.turning?.gain.gain.setTargetAtTime(loud, t, 0.1);
    this.turning?.side.pan.setTargetAtTime(side, t, 0.1);
    this.lift(c, site, ear, right);
    // ---- the hall; the cave where craft land
    const vault = report.deck ? site.shelter(walker.position) : 0;
    const inside = report.home ? site.inside(walker.position) : 0.6 * vault;
    this.shelter = report.home ? 0.55 + 0.45 * inside : vault;
    if (inside > 0 && !this.answers) this.wall(c);
    this.hall.gain.setTargetAtTime(inside, t, 0.2);
    if (inside > 0 && report.home) this.drip(c, site, ear);
  }

  /** The lift goes, or stops. */
  private lift(c: AudioContext, { hoist, cage }: Site, ear: Readonly<{ x: number; y: number; z: number }>, right: Readonly<{ x: number; z: number }>) {
    const [dx, dy, dz] = [cage.x - ear.x, cage.y - ear.y, cage.z - ear.z];
    const far = Math.hypot(dx, dy, dz);
    const near = 2 ** (-Math.max(far - LIFT.near, 0) / LIFT.half);
    const pan = far > 1 ? (0.6 * (dx * right.x + dz * right.z)) / far : 0;
    const t = c.currentTime;
    const goes = Math.min(Math.abs(hoist.pace) / 4, 1);
    if (goes > 0 && near > 0.02 && !this.winch) {
      if (!this.iron) return void this.load().then((iron) => (this.iron = iron));
      const source = new AudioBufferSourceNode(c, { buffer: this.iron, loop: true, loopStart: LIFT.from, loopEnd: Math.min(LIFT.to, this.iron.duration), playbackRate: LIFT.rate });
      const gain = new GainNode(c, { gain: 0 });
      const side = new StereoPannerNode(c, { pan });
      source.connect(new BiquadFilterNode(c, { type: 'lowpass', frequency: LIFT.high })).connect(gain).connect(side).connect(this.master);
      side.connect(this.hall);
      source.start(0, LIFT.from);
      this.winch = { source, gain, side };
    }
    const { winch } = this;
    if (winch) {
      winch.gain.gain.setTargetAtTime(LIFT.loud * near * goes, t, 0.09);
      winch.side.pan.setTargetAtTime(pan, t, 0.1);
      if (goes === 0) {
        winch.source.stop(t + 0.6);
        winch.source.onended = () => winch.side.disconnect();
        this.winch = null;
      }
    }
    if (this.stops !== null && hoist.stops !== this.stops && this.iron && near > 0.02) {
      const { rate, loud, long } = LIFT.stops;
      const gain = new GainNode(c, { gain: loud * near });
      gain.gain.setTargetAtTime(0, t + 0.5 * long, 0.2 * long);
      const source = new AudioBufferSourceNode(c, { buffer: this.iron, playbackRate: rate });
      source.connect(gain).connect(this.master);
      gain.connect(this.hall);
      source.start(t, 0, long * rate * 1.6);
      source.onended = () => gain.disconnect();
    }
    this.stops = hoist.stops;
  }

  private async turn(loud: number, pan: number) {
    const buffer = await this.load();
    const c = this.context;
    if (!buffer || !c) return;
    this.turning?.gain.gain.setTargetAtTime(0, c.currentTime, 0.15);
    this.turning?.source.stop(c.currentTime + 0.8);
    const source = new AudioBufferSourceNode(c, { buffer });
    const gain = new GainNode(c, { gain: loud });
    const side = new StereoPannerNode(c, { pan });
    source.connect(gain).connect(side).connect(this.master);
    side.connect(this.hall);
    source.start();
    const now = (this.turning = { source, gain, side });
    source.onended = () => {
      side.disconnect();
      if (this.turning === now) this.turning = null;
    };
  }

  /** A drop: a bubble of air that closes, higher and higher. */
  private drip(c: AudioContext, site: Site, ear: Readonly<{ x: number; z: number }>) {
    const t = c.currentTime;
    if (t < this.next) return;
    this.next = t + DROPS.every[0] + (DROPS.every[1] - DROPS.every[0]) * Math.random() ** 1.6;
    const { x, z } = site.basin;
    const loud = (DROPS.loud * (0.5 + 0.5 * Math.random())) / (1 + Math.max(Math.hypot(x - ear.x, z - ear.z) - 6, 0) / DROPS.far);
    const note = 620 * 2 ** (1.1 * Math.random());
    const bubble = new OscillatorNode(c, { frequency: note });
    bubble.frequency.setValueAtTime(note, t);
    bubble.frequency.exponentialRampToValueAtTime(note * 1.9, t + 0.05);
    const gain = new GainNode(c, { gain: 0 });
    gain.gain.setValueAtTime(0, t);
    gain.gain.linearRampToValueAtTime(loud, t + 0.003);
    gain.gain.exponentialRampToValueAtTime(1e-4, t + 0.09);
    bubble.connect(gain);
    gain.connect(this.master);
    gain.connect(this.hall);
    bubble.start(t);
    bubble.stop(t + 0.1);
    bubble.onended = () => gain.disconnect();
  }
}
