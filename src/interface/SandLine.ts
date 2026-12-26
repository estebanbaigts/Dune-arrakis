import type { Journey } from '../experience/play/Journey';
import type { Ride } from '../experience/play/Ride';

/** Grains of the line, and pixels of the window: how far they lie from it, how high the loudest noise makes them jump. */
const GRAINS = 300;
const SIZE = { lie: 1.7, jump: 27 };
/** What goes underneath lifts the sand. Grains; pixels it is high, and long in front, from far away and close by; how much longer it is behind; how fast the sand runs off it, per second. */
const MOUND = { grains: 130, high: [11, 21], front: [9, 14], behind: 3.4, runs: 0.55 } as const;
/** And itself: how deep it swims, how long it is. */
const BODY = { deep: 10, long: 26 };
/**
 * The great rings that go by, seen from the side as they are: they rise towards their edge, and fall. Grains of each;
 * pixels long, high; seconds before one goes by at which it comes into the line. Around the visitor, the reach of the
 * hook, pixels: it lights up while it would hold. Behind all that the picture darkens, for it to be read on the hide.
 */
const RING = { grains: 90, long: 46, high: 25, from: 3.6, hook: 12, dark: 0.62 };
/** The worm that shakes itself: that runs along the line from both ends, and meets in the middle when it does. Pixels high; how long, share of the line. */
const SHUDDER = { high: 21, long: 0.09 };
/** The noise one makes runs along the line: shares of it per second; how much of it is left at the end; after how many seconds nothing is left of a step; a small one still shows. */
const WAVE = { speed: 1.15, left: 0.4, step: 0.1, small: 0.6 };
/** Seconds of noise that are remembered, and how many times per second. */
const MEMORY = { time: 0.95, rate: 60 };
/** Noise from which the line shows, and shows whole; how fast it comes and goes, per second. */
const SHOWS = { from: 0.05, whole: 0.16, comes: 5, goes: 0.9 };
const IVORY = [251, 238, 219];
const AMBER = [255, 158, 58];
const EARTH = [176, 88, 26];

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ink = (from: readonly number[], to: readonly number[], k: number, much: number) => `rgba(${from.map((v, i) => Math.round(mix(v, to[i], k))).join()},${much.toFixed(3)})`;

interface Grain {
  /** along the line, -1..1; pixels under it; pixels wide; how strong its colour is, 0..1 */
  x: number;
  y: number;
  size: number;
  much: number;
  /** how fast it dances, radians per second, and where it was at the start; how light it is, 0..1 */
  beat: number;
  at: number;
  light: number;
}

const strew = (n: number): Grain[] =>
  Array.from({ length: n }, (_, i) => {
    const r = Math.random();
    return {
      x: (2 * (i + Math.random())) / n - 1,
      y: SIZE.lie * (r * r * 2.6 - 0.5),
      size: 0.9 + 1.2 * Math.random() ** 2,
      much: 0.45 + 0.55 * Math.random(),
      beat: 9 + 11 * Math.random(),
      at: 6.3 * Math.random(),
      light: 0.2 + 0.8 * Math.random(),
    };
  });

/**
 * A line of sand seen from the side. The visitor is in the middle: every step
 * makes the grains jump, and runs along the line. What lives below lifts it
 * where it is, and comes closer. All one needs to know: do they hear me, and
 * how far are they.
 */
export class SandLine {
  private readonly grains = strew(GRAINS);
  private readonly mound = strew(MOUND.grains);
  private readonly ring = strew(RING.grains);
  /** the noise of the last moments, the newest first */
  private readonly heard = new Float32Array(Math.ceil(MEMORY.time * MEMORY.rate));
  private owed = 0;
  private clock = 0;
  private steps = 0;
  /** seconds since the last step */
  private since = 9;
  private seen = 0;
  /** the way the rings go along the line: 1 to the right */
  private goes = 1;
  private wide = 0;
  private tall = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly calm: boolean) {}

  update(journey: Journey, dt: number) {
    const { tremor, walker, hunt, mode } = journey;
    this.clock += dt;
    this.since += dt;
    if (walker.steps !== this.steps) {
      this.steps = walker.steps;
      this.since = 0;
    }
    // on foot the noise comes step by step, a voice all along
    const noise = Math.min(Math.max(tremor.noise * (mode === 'walking' ? 1.4 * Math.exp(-this.since / WAVE.step) : mode === 'kneeling' ? 1 : 0.75), 0.9 * tremor.speech), 1) ** WAVE.small;
    for (this.owed += dt * MEMORY.rate; this.owed >= 1; this.owed--) {
      this.heard.copyWithin(1, 0);
      this.heard[0] = noise;
    }
    const { near = 0, side = 1, shown = 0, wakes = 0, edges = 0 } = hunt?.gauge ?? {};
    const ride = hunt?.ride;
    const holds = ride?.grip === 'climbs' ? 1 : ride?.grip === 'rides' ? Math.max(ride.warns, ride.shakes) : 0;
    const goal = hunt ? Math.max(smooth(SHOWS.from, SHOWS.whole, tremor.noise) * (1 - hunt.dark), shown, edges, holds) : 0;
    this.seen += (goal - this.seen) * (1 - Math.exp(-dt * (goal > this.seen ? SHOWS.comes : SHOWS.goes)));
    const { canvas } = this;
    canvas.style.opacity = this.seen.toFixed(3);
    if (ride) {
      const across = Math.sin(ride.way - journey.azimuth);
      if (across * this.goes < -0.3) this.goes = -this.goes;
    }
    if (this.seen >= 0.01) this.draw(near, side, shown, wakes, edges, ride ?? null);
  }

  private draw(near: number, side: number, shown: number, wakes: number, edges: number, ride: Ride | null) {
    const { canvas, clock, heard } = this;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const sharp = Math.min(devicePixelRatio, 3);
    if (w * sharp !== this.wide || h * sharp !== this.tall) [canvas.width, canvas.height] = [this.wide, this.tall] = [w * sharp, h * sharp];
    const c = canvas.getContext('2d')!;
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    c.clearRect(0, 0, w, h);
    const half = w / 2 - 6;
    const line = h * 0.64;
    for (const g of this.grains) {
      const far = Math.abs(g.x);
      const loud = heard[Math.min(Math.floor((far / WAVE.speed) * MEMORY.rate), heard.length - 1)] * mix(1, WAVE.left, far);
      const dances = this.calm ? 0.3 : 0.75 + 0.25 * Math.sin(g.beat * clock + g.at);
      const shudder = ride ? Math.max(Math.exp(-(((far - ride.soon) / SHUDDER.long) ** 2)), ride.shakes * (this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(2.6 * g.beat * clock + g.at))) : 0;
      const lift = SIZE.jump * loud * g.light * dances + SHUDDER.high * shudder * Math.sqrt(g.light);
      // where it will come from, the sand warms up before it does
      const warm = wakes * smooth(0.62, 1, far);
      c.fillStyle = ink(IVORY, AMBER, warm, g.much * mix(0.3, 1, Math.max(smooth(1, 0.7, far), warm)));
      c.fillRect(w / 2 + g.x * half - g.size / 2, line + g.y - lift - g.size / 2, g.size, g.size);
    }
    // ---- the rings that go by; the hook holds while the edge of one is there
    let holds = false;
    if (edges > 0.02 && ride) {
      c.globalCompositeOperation = 'destination-over';
      const [cx, cy] = [w / 2, line - 0.3 * RING.high];
      c.save();
      c.translate(cx, cy);
      c.scale(half, h - cy);
      const dark = c.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (const [at, much] of [[0, 1], [0.45, 0.8], [1, 0]] as const) dark.addColorStop(at, `rgba(24,10,4,${(RING.dark * edges * much).toFixed(3)})`);
      c.fillStyle = dark;
      c.fillRect(-1, -1, 2, 2);
      c.restore();
      c.globalCompositeOperation = 'source-over';
      for (const t of ride.edges) {
        if (t > RING.from || t < -0.9) continue;
        holds ||= ride.bites(t);
        const edge = w / 2 - this.goes * (t / RING.from) * half;
        const much = edges * smooth(RING.from, 0.75 * RING.from, t) * smooth(-0.9, -0.2, t);
        const back = edge + this.goes * RING.long;
        const body = c.createLinearGradient(back, 0, edge, 0);
        body.addColorStop(0, ink(EARTH, EARTH, 0, 0));
        body.addColorStop(1, ink(EARTH, AMBER, 0.55, 0.62 * much));
        c.fillStyle = body;
        c.beginPath();
        c.moveTo(back, line);
        for (let s = 0.1; s < 1.01; s += 0.1) c.lineTo(back - this.goes * s * RING.long, line - RING.high * s ** 1.7);
        c.lineTo(edge, line);
        c.fill();
        for (const g of this.ring) {
          const s = (g.x + 1) / 2;
          const up = Math.sqrt(g.light);
          c.fillStyle = ink(EARTH, AMBER, 0.35 + 0.65 * s * up, much * g.much);
          c.fillRect(edge + this.goes * (1 - s) * RING.long - g.size / 2, line + g.y - RING.high * s ** 1.7 * up - g.size / 2, g.size + 0.3, g.size + 0.3);
        }
      }
      c.lineWidth = holds ? 3 : 1.5;
      c.strokeStyle = ink(IVORY, AMBER, holds ? 0.6 : 0, (holds ? 1 : 0.55) * edges);
      c.beginPath();
      c.arc(w / 2, line - 0.5, RING.hook, 0, 7);
      c.stroke();
    }
    // ---- the visitor
    c.fillStyle = ink(IVORY, IVORY, 0, 1);
    c.beginPath();
    c.arc(w / 2, line - 0.5, 3, 0, 7);
    c.fill();
    if (shown < 0.02) return;
    // ---- what comes: the sand it lifts, steep in front, long behind
    const x = w / 2 + side * (1 - near) * 0.95 * half;
    const [high, front] = [mix(MOUND.high[0], MOUND.high[1], near), mix(MOUND.front[0], MOUND.front[1], near)];
    for (const g of this.mound) {
      const run = ((g.x + 1) / 2 + clock * MOUND.runs * (0.6 + 0.4 * g.light)) % 1;
      const s = run * (1 + MOUND.behind) - 1;
      const top = s < 0 ? smooth(-1, 0, s) : (1 - s / MOUND.behind) ** 1.7;
      const up = Math.sqrt(g.light);
      const shake = this.calm ? 0 : 1.6 * near * Math.sin(3 * g.beat * clock + g.at);
      c.fillStyle = ink(EARTH, AMBER, up, shown * g.much * smooth(MOUND.behind, 0.4 * MOUND.behind, s));
      c.fillRect(x + side * s * front - g.size / 2, line + g.y - (high * top + shake) * up - g.size / 2, g.size + 0.3, g.size + 0.3);
    }
    // ---- and itself, under it: its heart beats faster as it draws near
    const beat = this.calm ? 0 : 0.5 + 0.5 * Math.sin(clock * mix(4, 13, near));
    const tail = c.createLinearGradient(x, 0, x + side * BODY.long, 0);
    tail.addColorStop(0, ink(AMBER, AMBER, 0, shown));
    tail.addColorStop(1, ink(AMBER, AMBER, 0, 0));
    c.lineCap = 'round';
    c.lineWidth = 5.5;
    c.strokeStyle = tail;
    c.beginPath();
    c.moveTo(x, line + BODY.deep);
    c.lineTo(x + side * BODY.long, line + BODY.deep);
    c.stroke();
    c.fillStyle = ink(AMBER, AMBER, 0, 0.26 * shown);
    c.beginPath();
    c.arc(x, line + BODY.deep, 6.5 + 3 * beat * near, 0, 7);
    c.fill();
  }
}
