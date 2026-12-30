import type { Call } from '../content/calls';

/** A whistle glides from one note to the next: half tones over its lowest one, how long it stays there, seconds; a rest: null. */
type Tune = readonly (readonly [note: number | null, stays: number])[];
/** One can tell them apart without reading: it calls, it leads on, it points, it goes up, it warns, it hushes, it nods, it holds back. */
const TUNES: Record<Call | 'text', Tune> = {
  come: [[2, 0.09], [9, 0.3]],
  follow: [[4, 0.1], [null, 0.05], [4, 0.1], [null, 0.05], [9, 0.26]],
  there: [[9, 0.12], [4, 0.1], [11, 0.32]],
  board: [[0, 0.09], [4, 0.09], [7, 0.09], [12, 0.24]],
  worm: [[12, 0.11], [7, 0.11], [12, 0.11], [7, 0.11], [12, 0.11], [7, 0.2]],
  still: [[7, 0.1], [0, 0.42]],
  yes: [[5, 0.07], [null, 0.05], [9, 0.12]],
  wait: [[9, 0.2], [5, 0.3]],
  spice: [[4, 0.08], [7, 0.08], [11, 0.3]],
  foe: [[11, 0.08], [null, 0.04], [11, 0.08], [null, 0.04], [3, 0.24]],
  text: [[7, 0.06]],
};
/** Its lowest note, Hz; how soon it gets to a note, seconds; its breath, how loud next to it; how much it trembles, half tones, times per second. */
const LIPS = { low: 1020, glides: 0.022, breath: 0.16, trembles: [0.22, 6.2] } as const;
/** How loud: one's own; someone near; someone at the other end of the desert; metres at which half of that is lost. */
const LOUD = { own: 0.1, near: 0.3, far: 0.12, half: 500 };
/** The dunes give it back: seconds later, how loud. */
const DUNES = [[0.31, 0.24], [0.55, 0.13], [0.92, 0.06]] as const;

/** Whistles, from one to the other across the desert. */
export class Calls {
  private context: AudioContext | null = null;
  private out!: GainNode;
  private air!: AudioBuffer;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.out = c.createGain();
    this.out.connect(out);
    for (const [late, loud] of DUNES) {
      const [delay, gain, dull] = [new DelayNode(c, { delayTime: late, maxDelayTime: 1 }), new GainNode(c, { gain: loud }), new BiquadFilterNode(c, { type: 'lowpass', frequency: 2300 })];
      this.out.connect(delay).connect(dull).connect(gain).connect(out);
    }
    this.air = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = this.air.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = 2 * Math.random() - 1;
  }

  /** `side`: where from, -1..1; `away`: metres; null: it is one's own. */
  whistle(what: Call | null, side = 0, away: number | null = null) {
    const c = this.context;
    if (!c || c.state !== 'running') return;
    const tune = TUNES[what ?? 'text'];
    const loud = away === null ? LOUD.own : LOUD.far + (LOUD.near - LOUD.far) * 0.5 ** (away / LOUD.half);
    const mouth = new OscillatorNode(c, { type: 'sine', frequency: LIPS.low });
    const breath = new AudioBufferSourceNode(c, { buffer: this.air, loop: true });
    const lips = new BiquadFilterNode(c, { type: 'bandpass', frequency: LIPS.low, Q: 5 });
    const blows = new GainNode(c, { gain: 0 });
    const place = new StereoPannerNode(c, { pan: 0.75 * side });
    const [depth, rate] = LIPS.trembles;
    const trembles = new OscillatorNode(c, { frequency: rate });
    const much = new GainNode(c, { gain: 100 * depth });
    trembles.connect(much).connect(mouth.detune);
    mouth.connect(blows);
    breath.connect(lips).connect(new GainNode(c, { gain: LIPS.breath * 4 })).connect(blows);
    blows.connect(place).connect(this.out);
    let t = c.currentTime + 0.01;
    const start = t;
    for (const [note, stays] of tune) {
      if (note === null) blows.gain.setTargetAtTime(0, t, 0.012);
      else {
        const f = LIPS.low * 2 ** (note / 12);
        for (const p of [mouth.frequency, lips.frequency]) t === start ? p.setValueAtTime(0.94 * f, t) : null, p.setTargetAtTime(f, t, LIPS.glides);
        blows.gain.setTargetAtTime(loud, t, 0.016);
      }
      t += stays;
    }
    blows.gain.setTargetAtTime(0, t, 0.045);
    for (const s of [mouth, breath, trembles]) {
      s.start(start);
      s.stop(t + 0.4);
    }
    mouth.onended = () => place.disconnect();
  }
}
