import { PAIRS, type Blade, type Blades, type Gait, type Rig } from './Rig';

// How the wings move (production/blender/scripts/lib/flight.py). Three pairs
// beat a third of a stroke apart: their lifts add up to one that hardly
// changes, and the hull stays still while the wings are a blur around it.

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);
export const step = (x: number, a: number, b: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const FPS = 24;
/** Wings against the hull, pair after pair, degrees: rise, sweep, turn about the spar, bend, twist. */
const SWEPT = [
  [15.2, -87.8, 57.6, -21.5, -3.6],
  [5.4, -93.1, 4.9, -9.8, -0.9],
  [-7.2, -96.4, -8.2, -27.9, -8.8],
] as const;

export const mixGait = (a: Gait, b: Gait, k: number): Gait => {
  const m = (x: keyof Gait) => a[x] + (b[x] - a[x]) * k;
  return { beats: m('beats'), frames: m('frames'), down: m('down'), up: m('up'), bend: m('bend'), whip: m('whip'), twist: m('twist'), nose: m('nose'), tail: m('tail') };
};
/** Beats per second. */
export const rate = (g: Gait) => (g.beats * FPS) / g.frames;

export class Wings {
  readonly parked: Blades;
  readonly ready: Blades;
  /** laid back along the hull and the tail, one above the other: a falcon that stoops; as close as they go without touching anything */
  readonly swept: Blades;
  private readonly spread: Blades;

  constructor(private readonly rig: Rig) {
    const { wings, modes } = rig.file;
    this.parked = PAIRS.map((w) => ({ turn: rig.turnFor(wings[w].parked[0]), sweep: wings[w].parked[1], pitch: 0, bend: -2, twist: 0, open: 0 })) as Blades;
    this.ready = this.beat(modes.Hover, 0, 0).map((b) => ({ ...b, open: 0 })) as Blades;
    this.swept = SWEPT.map(([rise, sweep, pitch, bend, twist]) => ({ turn: rig.turnFor(rise), sweep, pitch, bend, twist, open: 0 })) as Blades;
    this.spread = PAIRS.map((w) => ({ turn: rig.turnFor(wings[w].rise), sweep: wings[w].sweep - 4, pitch: 2.5, bend: 5, twist: -3, open: 0 })) as Blades;
  }

  private read(table: number[], turn: number) {
    const t = ((turn % 360) + 360) % 360;
    const i = Math.floor(t);
    return table[i] + (table[(i + 1) % 360] - table[i]) * (t - i);
  }

  /** After `t` beats. `power`: how hard the air pushes back; a wing that turns slowly hardly bends. */
  beat(m: Gait, t: number, power = 1): Blades {
    const { wings } = this.rig.file;
    return PAIRS.map((w) => {
      const turn = 360 * (((t + wings[w].phase) % 1) + 1) % 360;
      const v = this.read(this.rig.speed, turn);
      const a = this.read(this.rig.pull, turn);
      const lead = this.read(this.rig.speed, turn + 20); // the wing starts to turn before the end of its stroke
      const k = 0.35 + 0.65 * power;
      return {
        turn,
        pitch: k * (m.down * step(-lead, -0.15, 0.75) - m.up * step(lead, -0.15, 0.75)),
        bend: power * (m.bend * (Math.max(-v, 0) - 0.4 * Math.max(v, 0)) - m.whip * a) - 1.5 * (1 - power),
        twist: power * m.twist * (Math.max(-v, 0) - 0.8 * Math.max(v, 0)),
        open: step(v, 0.05, 0.55),
        sweep: wings[w].sweep + 1.5 * a * power,
      };
    }) as Blades;
  }

  /**
   * Wings locked, spread, leaves shut: they do not beat any more, they only
   * steer. `load`: weights of the craft they carry; `lift`: -1..1, what this side
   * is asked to do, to sink or to rise.
   */
  locked(load: number, lift: number): Blades {
    return this.spread.map((b) => ({ ...b, pitch: b.pitch - 9 * lift, bend: b.bend + 1.1 * (load - 1) + 1.2 * lift, twist: b.twist - 7 * lift })) as Blades;
  }
}

export function mixBlade(a: Blade, b: Blade, k: number, crank = k): Blade {
  const m = (x: keyof Blade) => a[x] + (b[x] - a[x]) * k;
  const way = ((((b.turn - a.turn + 180) % 360) + 360) % 360) - 180; // cranks take the short way round
  return { turn: a.turn + way * crank, sweep: m('sweep'), pitch: m('pitch'), bend: m('bend'), twist: m('twist'), open: m('open') };
}
export const mixBlades = (a: Blades, b: Blades, k: number): Blades => a.map((x, i) => mixBlade(x, b[i], k)) as Blades;
