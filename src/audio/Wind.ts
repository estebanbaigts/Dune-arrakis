/** A gust: when it starts, how long it takes to rise, to last and to fall, how strong it is, seconds and 0..1. */
interface Gust {
  at: number;
  rise: number;
  hold: number;
  fall: number;
  force: number;
}

/** What is left between two gusts: the desert is quiet, never dead. */
const STILL = 0.045;
/** Seconds of calm between two gusts, and after a landing. */
const CALM = { least: 6, most: 16, landed: 14 };
/** The sand and its wind stay near the ground: a third of it is left this high, metres. */
const REACH = 17;

const between = (a: number, b: number) => a + (b - a) * Math.random();
const swell = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * The sound of the erg, synthesised: no recording, nothing to download. The
 * wind comes in gusts: filtered noise that brightens as it strengthens, sand
 * that hisses at the height of it, the low hum of the dunes. Then it falls, and
 * for a while there is hardly anything to hear.
 */
export class Wind {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private air: BiquadFilterNode | null = null;
  private airGain: GainNode | null = null;
  private hiss: GainNode | null = null;
  private hum: GainNode | null = null;
  private timer = 0;
  private exposure = 0;
  /** share of the wind of the ground that reaches the listener */
  private near = 1;
  private gust: Gust = { at: 0, rise: 1.8, hold: 1.6, fall: 5, force: 0.9 };

  /** 0 sheltered on the valley floor .. 1 out on the pass, in the open wind. */
  setExposure(x: number) {
    this.exposure = x;
  }

  /** Where the listener is: metres over the sand; 0..1 how much something else covers it, and how much of it has fallen silent. */
  surround(height: number, covered: number, hush = 0) {
    this.near = Math.exp(-Math.max(height, 0) / REACH) * (1 - 0.7 * covered) * (1 - hush);
  }

  /** The craft has just landed: the air it stirred falls back, and all is quiet. */
  rest() {
    if (!this.context) return;
    this.gust = { ...this.gust, at: this.context.currentTime + CALM.landed };
  }

  /** The air one runs through for that many seconds: it rises at once, and falls as one arrives. */
  sweep(seconds: number) {
    if (!this.context) return;
    this.gust = { at: this.context.currentTime, rise: 0.36 * seconds, hold: 0.2 * seconds, fall: 0.6 * seconds, force: Math.min(0.8, seconds / 9) };
  }

  /** How hard it blows now, 0..1; when a gust is over the next one is chosen. */
  private force(t: number) {
    const g = this.gust;
    const s = t - g.at;
    if (s > g.rise + g.hold + g.fall) this.gust = { at: t + between(CALM.least, CALM.most), rise: between(1.6, 3.4), hold: between(0.4, 2.6), fall: between(3.5, 7), force: between(0.35, 1) };
    return g.force * swell(s / g.rise) * (1 - swell((s - g.rise - g.hold) / g.fall));
  }

  private blow() {
    const c = this.context!;
    const t = c.currentTime;
    const f = (STILL + (1 - STILL) * this.force(t)) * (0.55 + 0.45 * this.exposure);
    const flutter = 0.82 + 0.36 * Math.random();
    this.master!.gain.setTargetAtTime(2.1 * this.near, t, 0.35);
    this.air!.frequency.setTargetAtTime(230 + 560 * f * flutter, t, 0.5);
    this.airGain!.gain.setTargetAtTime(0.34 * f * flutter, t, 0.4);
    this.hiss!.gain.setTargetAtTime(0.05 * f * f * flutter, t, 0.3);
    this.hum!.gain.setTargetAtTime(0.11 * f, t, 0.9);
  }

  /** It rises as the visitor comes in. */
  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    this.gust.at = c.currentTime;
    // pink noise, eight seconds, looped
    const n = c.sampleRate * 8;
    const buffer = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buffer.getChannelData(ch);
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      }
    }
    const noise = () => {
      const s = c.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.start(0, Math.random() * 8);
      return s;
    };
    const master = c.createGain();
    master.gain.value = 0;
    master.connect(out);
    const air = c.createBiquadFilter();
    air.type = 'bandpass';
    air.frequency.value = 230;
    air.Q.value = 0.8;
    const airGain = c.createGain();
    airGain.gain.value = 0;
    noise().connect(air).connect(airGain).connect(master);
    const high = c.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 3200;
    const hiss = c.createGain();
    hiss.gain.value = 0;
    noise().connect(high).connect(hiss).connect(master);
    const low = c.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 85;
    const hum = c.createGain();
    hum.gain.value = 0;
    noise().connect(low).connect(hum).connect(master);
    Object.assign(this, { master, air, airGain, hiss, hum });
    this.timer = window.setInterval(() => this.blow(), 250);
    this.blow();
  }

  dispose() {
    window.clearInterval(this.timer);
  }
}
