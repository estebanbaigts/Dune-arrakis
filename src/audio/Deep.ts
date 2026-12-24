import type { Journey } from '../experience/play/Journey';

/** Dunes that slide do sing: one low note, Hz, that a small loudspeaker only gives by its overtones; how loud each of these is. */
const NOTE = 74;
const OVERTONES = [1, 0.85, 0.5, 0.42, 0.24, 0.17, 0.09];
/** seconds: what is computed once, and turns */
const LOOP = 8;
/** metres: from where one hears it half as loud as right above it; and where the sand it pushes aside is heard */
const HEARD = 230;
const CLOSE = 95;
/** how loud each part is, when it is as close as can be */
const LOUD = { song: 0.17, sub: 0.95, body: 1.9, sand: 0.6 };
/** in the air one hears nothing of it: metres over the sand */
const HIGH = [8, 110] as const;

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/**
 * What moves under the sand, synthesised: the dunes it goes through hum, the
 * ground shakes, the sand it pushes aside pours. It comes from where it is, in
 * long surges, and the wind falls as it draws near.
 */
export class Deep {
  private context: AudioContext | null = null;
  private master!: GainNode;
  private side!: StereoPannerNode;
  private surge!: GainNode;
  private voice: AudioBufferSourceNode | null = null;
  private parts: Record<keyof typeof LOUD, GainNode> | null = null;
  private wanted = false;
  /** how much of the wind it takes away, 0..1 */
  cover = 0;

  connect(c: AudioContext, out: AudioNode) {
    this.context = c;
    const gain = (to: AudioNode, value = 0) => {
      const g = c.createGain();
      g.gain.value = value;
      g.connect(to);
      return g;
    };
    this.master = gain(out, this.wanted ? 1 : 0);
    this.side = c.createStereoPanner();
    this.side.connect(this.master);
    this.surge = gain(this.side, 1);
  }

  /** The visitor is in the open desert; pauses, or goes back to the guided visit. */
  hear(on: boolean) {
    this.wanted = on;
    if (this.context) this.master.gain.setTargetAtTime(on ? 1 : 0, this.context.currentTime, on ? 0.3 : 0.1);
    if (!on) this.cover = 0;
  }

  /** Made the first time there is something to hear. */
  private turn() {
    const c = this.context!;
    const n = Math.round(LOOP * c.sampleRate);
    const [song, noise] = [c.createBuffer(1, n, c.sampleRate), c.createBuffer(1, n, c.sampleRate)];
    const [s, d] = [song.getChannelData(0), noise.getChannelData(0)];
    // each overtone is three voices a little apart, which beat against one another; all of them end where they start
    OVERTONES.forEach((loud, k) => {
      for (const off of [-0.9, 0, 1.1]) {
        const w = (2 * Math.PI * Math.round((NOTE + off) * (k + 1) * LOOP)) / n;
        const [a, b] = [Math.random() * 6.3, Math.random() * 6.3];
        const breath = (2 * Math.PI * (2 + Math.floor(Math.random() * 6))) / n;
        for (let i = 0; i < n; i++) s[i] += 0.16 * loud * (0.65 + 0.35 * Math.sin(breath * i + b)) * Math.sin(w * i + a);
      }
    });
    let low = 0;
    for (let i = 0; i < n; i++) {
      low = (low + 0.024 * (2 * Math.random() - 1)) / 1.018;
      d[i] = 3.4 * low + 0.12 * (2 * Math.random() - 1);
    }
    for (let i = 0; i < 2400; i++) d[i] = (d[i] * i + d[n - 2400 + i] * (2400 - i)) / 2400; // no click where it starts again
    const loop = (buffer: AudioBuffer) => {
      const source = c.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopEnd = buffer === noise ? LOOP - 2400 / c.sampleRate : LOOP;
      source.start(0, Math.random() * (LOOP - 0.1));
      return source;
    };
    const part = (source: AudioNode, type: BiquadFilterType, frequency: number, q: number) => {
      const filter = c.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      const g = c.createGain();
      g.gain.value = 0;
      source.connect(filter).connect(g).connect(this.surge);
      return g;
    };
    this.voice = loop(song);
    const rumble = loop(noise);
    this.parts = { song: part(this.voice, 'lowpass', 460, 0.5), sub: part(rumble, 'lowpass', 58, 0.9), body: part(rumble, 'bandpass', 140, 0.6), sand: part(rumble, 'bandpass', 1150, 0.35) };
  }

  /** Once per picture. */
  update(journey: Journey) {
    const c = this.context;
    if (!c || !this.wanted) return;
    const { tremor, report: r } = journey;
    const high = clamp((r.height - HIGH[0]) / (HIGH[1] - HIGH[0]));
    const heard = tremor.stirring * (1 - high) ** 2;
    if (!this.parts) {
      if (heard < 0.02) return;
      this.turn();
    }
    const far = heard / (1 + (tremor.away / HEARD) ** 1.7);
    const near = heard / (1 + (tremor.away / CLOSE) ** 2);
    this.cover = far;
    const t = c.currentTime;
    const parts = this.parts!;
    const aim = (name: keyof typeof LOUD, volume: number) => parts[name].gain.setTargetAtTime(LOUD[name] * volume, t, 0.25);
    aim('song', far ** 0.5); // the first thing one hears, from far away
    aim('sub', far);
    aim('body', near);
    aim('sand', near ** 1.4);
    // it pushes forward in long surges
    this.surge.gain.setTargetAtTime(0.72 + 0.2 * Math.sin(1.7 * t) + 0.14 * Math.sin(2.9 * t + 1) + 0.1 * (Math.random() - 0.5), t, 0.12);
    this.voice!.playbackRate.setTargetAtTime(0.88 + 0.2 * clamp(Math.abs(tremor.pace) / 28), t, 0.6);
    const { at, away } = tremor;
    const here = r.mode === 'walking' || r.mode === 'arriving' ? journey.walker.position : journey.flight.position;
    this.side.pan.setTargetAtTime(0.85 * Math.sin(Math.atan2(at.x - here.x, here.z - at.z) - journey.azimuth) * clamp(away / 60), t, 0.15);
  }
}
