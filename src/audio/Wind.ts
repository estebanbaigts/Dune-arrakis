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
/** A strong wind: how much of its own strength is always there, whatever the gusts of the erg; how much louder and higher everything gets; how much of it is heard high over the ground; the howl it makes, and between which notes, Hz. */
const GALE = { least: 0.62, louder: 0.9, higher: 260, aloft: 0.65, howl: 0.16, from: 300, to: 620 } as const;
/** The wall of a sandstorm: how loud it growls, how it swells, Hz; the sand that lashes inside it; what is left of both between walls. */
const WALL = { growl: 0.62, notes: [75, 240], lash: 0.34, walls: 0.3 } as const;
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
  private throat: BiquadFilterNode | null = null;
  private howl: GainNode | null = null;
  private depth: BiquadFilterNode | null = null;
  private growl: GainNode | null = null;
  private lash: GainNode | null = null;
  /** 0..1: how loud a sandstorm is there; how deep in it one is */
  private storm = { heard: 0, within: 0 };
  /** 0..1: how hard a strong wind blows there, with its gusts */
  private gale = 0;
  private timer = 0;
  private exposure = 0;
  /** share of the wind of the ground that reaches the listener */
  private near = 1;
  private gust: Gust = { at: 0, rise: 1.8, hold: 1.6, fall: 5, force: 0.9 };

  /** 0 sheltered on the valley floor .. 1 out on the pass, in the open wind. */
  setExposure(x: number) {
    this.exposure = x;
  }

  /** Where the listener is: metres over the sand; 0..1 how much something else covers it, and how much of it has fallen silent; how hard a strong wind blows. */
  surround(height: number, covered: number, hush = 0, gale = 0) {
    this.gale = gale;
    this.near = Math.max(Math.exp(-Math.max(height, 0) / REACH), GALE.aloft * Math.min(gale, 1)) * (1 - 0.7 * covered) * (1 - hush);
  }

  /** A sandstorm: 0..1, how loud it is there, how deep in it one is, and how much of it walls keep out. */
  loom(heard: number, within: number, walls: number) {
    const left = 1 - (1 - WALL.walls) * walls;
    this.storm.heard = heard * left;
    this.storm.within = within * left * left;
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
    const g = Math.min(this.gale, 1.3);
    const f = (STILL + (1 - STILL) * Math.max(this.force(t), GALE.least * g)) * (0.55 + 0.45 * Math.max(this.exposure, g));
    const flutter = 0.82 + 0.36 * Math.random();
    this.master!.gain.setTargetAtTime(2.1 * this.near, t, 0.35);
    this.air!.frequency.setTargetAtTime(230 + 560 * f * flutter + GALE.higher * g * flutter, t, 0.5);
    this.airGain!.gain.setTargetAtTime(0.34 * f * flutter * (1 + GALE.louder * g), t, 0.4);
    this.hiss!.gain.setTargetAtTime(0.05 * f * f * flutter * (1 + 2 * GALE.louder * g), t, 0.3);
    this.hum!.gain.setTargetAtTime(0.11 * f, t, 0.9);
    // it howls around the crests, higher as it blows harder
    this.throat!.frequency.setTargetAtTime(GALE.from + (GALE.to - GALE.from) * Math.min(g, 1) * (0.7 + 0.6 * (flutter - 0.82) / 0.36), t, 0.7);
    this.howl!.gain.setTargetAtTime(GALE.howl * g * g * flutter, t, 0.5);
    // the wall growls, and rolls; inside, the sand lashes by handfuls
    const { heard, within } = this.storm;
    const rolls = 0.75 + 0.5 * Math.random();
    this.growl!.gain.setTargetAtTime(WALL.growl * heard * rolls, t, 0.45);
    this.depth!.frequency.setTargetAtTime(WALL.notes[0] + (WALL.notes[1] - WALL.notes[0]) * heard * rolls, t, 0.8);
    this.lash!.gain.setTargetAtTime(WALL.lash * within * (0.35 + 0.9 * Math.random() ** 2), t, 0.11);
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
    const throat = c.createBiquadFilter();
    throat.type = 'bandpass';
    throat.frequency.value = GALE.from;
    throat.Q.value = 9;
    const howl = c.createGain();
    howl.gain.value = 0;
    noise().connect(throat).connect(howl).connect(master);
    // these are heard however high one is
    const depth = c.createBiquadFilter();
    depth.type = 'lowpass';
    depth.frequency.value = WALL.notes[0];
    depth.Q.value = 1.1;
    const growl = c.createGain();
    growl.gain.value = 0;
    noise().connect(depth).connect(growl).connect(out);
    const fine = c.createBiquadFilter();
    fine.type = 'bandpass';
    fine.frequency.value = 5200;
    fine.Q.value = 0.7;
    const lash = c.createGain();
    lash.gain.value = 0;
    noise().connect(fine).connect(lash).connect(out);
    Object.assign(this, { master, air, airGain, hiss, hum, throat, howl, depth, growl, lash });
    this.timer = window.setInterval(() => this.blow(), 250);
    this.blow();
  }

  dispose() {
    window.clearInterval(this.timer);
  }
}
