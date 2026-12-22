/**
 * The sound of the erg, synthesised: no recording, nothing to download. Wind
 * is filtered noise whose colour and strength follow slow gusts; under it, the
 * low hum of moving sand. Nothing plays before the visitor asks for it.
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

  get playing() {
    return this.context !== null && this.context.state === 'running' && this.timer !== 0;
  }

  async start() {
    if (!this.context) this.build();
    const c = this.context!;
    await c.resume();
    this.master!.gain.cancelScheduledValues(c.currentTime);
    this.master!.gain.setTargetAtTime(0.55, c.currentTime, 1.2);
    if (!this.timer) this.timer = window.setInterval(() => this.gust(), 700);
    this.gust();
  }

  stop() {
    if (!this.context) return;
    this.master!.gain.setTargetAtTime(0, this.context.currentTime, 0.35);
    window.clearInterval(this.timer);
    this.timer = 0;
    const c = this.context;
    window.setTimeout(() => !this.timer && c.suspend(), 1800);
  }

  /** 0 sheltered on the valley floor .. 1 out on the pass, in the open wind. */
  setExposure(x: number) {
    this.exposure = x;
  }

  private gust() {
    const c = this.context!;
    const t = c.currentTime;
    const g = 0.35 + 0.65 * Math.random();
    const e = 0.5 + 0.5 * this.exposure;
    this.air!.frequency.setTargetAtTime(240 + 520 * g * e, t, 1.1);
    this.airGain!.gain.setTargetAtTime(0.35 * g * e, t, 1.3);
    this.hiss!.gain.setTargetAtTime(0.05 * g * e, t, 0.7);
    this.hum!.gain.setTargetAtTime(0.10 + 0.10 * (1 - g), t, 2.0);
  }

  private build() {
    const c = new AudioContext();
    this.context = c;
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
    master.connect(c.destination);
    const air = c.createBiquadFilter();
    air.type = 'bandpass';
    air.frequency.value = 380;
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
  }

  dispose() {
    window.clearInterval(this.timer);
    void this.context?.close();
    this.context = null;
  }
}
