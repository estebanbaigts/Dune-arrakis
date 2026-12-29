/** The sounds of the three arms, from their real recordings: one take for each moment, at its own speed. */
const LOUD = { shot_breaker: 0.75, shot_needle: 0.95, shot_rattle: 0.6, cloth: 0.35, draw: 0.5, away: 0.5 };
export class Voice {
  constructor() { this.files = {}; }

  async wake(names) {
    if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; }
    this.c = new AudioContext();
    this.out = new DynamicsCompressorNode(this.c, { threshold: -12, ratio: 5 });
    this.out.connect(this.c.destination);
    await Promise.all(names.map(async (n) => { this.files[n] = await fetch(new URL(`./sons/${n}.mp3`, import.meta.url)).then((r) => r.arrayBuffer()).then((b) => this.c.decodeAudioData(b)).catch(() => null); }));
  }

  play(name, late = 0) {
    const buffer = this.c && this.files[name];
    if (!buffer) return;
    const s = new AudioBufferSourceNode(this.c, { buffer }), g = new GainNode(this.c, { gain: LOUD[name] ?? 0.6 });
    s.connect(g).connect(this.out);
    s.start(this.c.currentTime + late);
  }
}
