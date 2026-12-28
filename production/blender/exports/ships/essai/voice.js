/** The sounds of the ray and of the Enclume, from their real recordings, never faster nor slower than they were taken: loops that come and go, one take for each moment. */
const LOUD = { ray: { start: 0.7, rise: 0.7, skim: 0.6, guns: 0.7, sting: 0.8, leave: 0.55, stop: 0.6 }, anvil: { horn: 0.8, ramp: 0.7, door: 0.7, start: 0.8, leave: 0.8, land: 0.7, legs: 0.7, touch: 0.9, crane: 0.6, turrets: 0.6, cannon: 0.9 } };

export class Voice {
  constructor() { this.files = new Map(); this.playing = new Map(); }

  wake() {
    this.c = new AudioContext();
    this.out = new DynamicsCompressorNode(this.c, { threshold: -14, ratio: 4 });
    this.out.connect(this.c.destination);
    for (const [ship, all] of Object.entries(LOUD)) for (const what of Object.keys(all)) this._file(ship, what);
  }

  _file(ship, what) {
    const key = `${ship}_${what}`;
    if (!this.files.has(key)) this.files.set(key, fetch(new URL(`./sons/${key}.mp3`, import.meta.url)).then((r) => r.arrayBuffer()).then((b) => this.c.decodeAudioData(b)).catch(() => null));
    return this.files.get(key);
  }

  async once(ship, what, later = 0) {
    if (!this.c) return;
    const at = this.c.currentTime + later, b = await this._file(ship, what);
    if (!b) return;
    const s = new AudioBufferSourceNode(this.c, { buffer: b }), g = new GainNode(this.c, { gain: LOUD[ship][what] ?? 0.7 });
    s.connect(g).connect(this.out);
    s.start(Math.max(at, this.c.currentTime));
  }

  async loop(ship, what, loud) {
    if (!this.c) return;
    const key = `${ship}_${what}`;
    if (!this.playing.has(key)) {
      if (loud <= 0) return;
      this.playing.set(key, null);
      const b = await this._file(ship, what);
      if (!b) return;
      const s = new AudioBufferSourceNode(this.c, { buffer: b, loop: true }), g = new GainNode(this.c, { gain: 0 });
      s.connect(g).connect(this.out);
      s.start();
      this.playing.set(key, g);
    }
    this.playing.get(key)?.gain.setTargetAtTime(loud, this.c.currentTime, 0.25);
  }
}
