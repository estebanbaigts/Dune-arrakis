/** The sounds of the two machines, from their real recordings: loops that come and go, never faster nor slower than they were taken, and one take for each moment. */
const LOOPS = { lame: { idle: 0.55, engine: 0.75, ride: 0.35 }, rafale: { idle: 0.6, flight: 0.5, glide: 0.45, skates: 0.5, wind: 0.35 } };
const ONCE = { lame: { start: 0.8, dig: 0.7, jump: 0.8 }, rafale: { start: 0.8, carve: 0.7, brake: 0.7 } };
const clamp = (x, a = 0, b = 1) => Math.min(Math.max(x, a), b);

export class Voice {
  constructor() { this.name = null; this.files = new Map(); this.playing = {}; this.wait = {}; }

  wake() {
    if (this.c) { if (this.c.state === 'suspended') this.c.resume(); return; }
    this.c = new AudioContext();
    this.out = new DynamicsCompressorNode(this.c, { threshold: -14, ratio: 4 });
    this.out.connect(this.c.destination);
    if (this.name) this.take(this.name, true);
  }

  async _file(name, what) {
    const key = `${name}/${what}`;
    if (!this.files.has(key)) this.files.set(key, fetch(new URL(`./sons/${name}_${what}.mp3`, import.meta.url)).then((r) => r.arrayBuffer()).then((b) => this.c.decodeAudioData(b)).catch(() => null));
    return this.files.get(key);
  }

  async take(name, again = false) {
    if (name === this.name && !again) return;
    this.name = name;
    if (!this.c) return;
    for (const p of Object.values(this.playing)) { p.g.gain.setTargetAtTime(0, this.c.currentTime, 0.15); p.s.stop(this.c.currentTime + 1); }
    this.playing = {};
    this._file(name, 'guns').then((b) => { (this.shots ??= {})[name] = b; });
    this.once('start');
    for (const what of Object.keys(ONCE[name])) this._file(name, what);
    for (const what of Object.keys(LOOPS[name])) {
      const b = await this._file(name, what);
      if (!b || this.name !== name) return;
      const s = new AudioBufferSourceNode(this.c, { buffer: b, loop: true }), g = new GainNode(this.c, { gain: 0 });
      s.connect(g).connect(this.out);
      s.start(0, Math.random() * b.duration);
      this.playing[what] = { s, g };
    }
  }

  async once(what, loud = 1) {
    const { name, c } = this, k = ONCE[name]?.[what];
    if (!c || !k || (this.wait[what] ?? 0) > c.currentTime) return;
    this.wait[what] = c.currentTime + 1.2;
    const b = await this._file(name, what);
    if (!b) return;
    const s = new AudioBufferSourceNode(c, { buffer: b }), g = new GainNode(c, { gain: k * loud });
    s.connect(g).connect(this.out);
    s.start();
  }

  /** The burst, whole; let go, it gives way to its own last echoes. */
  async fire(name) {
    const b = this.c && (this.shots ?? {})[name];
    if (!b) return;
    const s = new AudioBufferSourceNode(this.c, { buffer: b }), g = new GainNode(this.c, { gain: 0.8 });
    s.connect(g).connect(this.out);
    s.start();
    this.burst = { s, g };
  }

  cease(name, echo) {
    const { c, burst: old } = this, b = c && (this.shots ?? {})[name];
    if (!b || !old) return;
    const t = c.currentTime + 0.05, s = new AudioBufferSourceNode(c, { buffer: b }), g = new GainNode(c, { gain: 0 });
    old.g.gain.setTargetAtTime(0, t, 0.025);
    old.s.stop(t + 0.3);
    s.connect(g).connect(this.out);
    g.gain.setTargetAtTime(0.8, t, 0.02);
    s.start(t, echo);
    this.burst = null;
  }

  hear(ride) {
    if (!this.c || this.name !== ride.info.name) return;
    const { now } = ride, fast = clamp(now.v / 24), on = now.flying ? 0 : 1, side = clamp(Math.abs(now.v * now.v * now.bend) / 9);
    const want = this.name === 'lame' ? { idle: 1 - clamp(now.v / 5 + now.gas * 0.8), engine: clamp(0.25 * fast + now.gas * 0.9), ride: fast * on }
      : { idle: 1 - clamp(now.gale * 1.3 - 0.2), flight: clamp(now.gale - 0.2), glide: fast * on, skates: fast * on * (0.3 + 0.7 * side), wind: fast * fast };
    for (const [n, p] of Object.entries(this.playing)) p.g.gain.setTargetAtTime(LOOPS[this.name][n] * (want[n] ?? 0), this.c.currentTime, 0.12);
    if (now.landed > 1.5) this.once(this.name === 'lame' ? 'jump' : 'carve', clamp(now.landed / 5, 0.3));
    if (this.name === 'lame' && now.gas > 0.6 && now.v < 4 && now.v > 0.5) this.once('dig');
    if (this.name === 'rafale' && side > 0.85) this.once('carve', 0.8);
  }
}
