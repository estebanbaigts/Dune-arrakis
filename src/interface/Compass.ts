import type { Bearings, Sought } from '../experience/play/Bearings';
import { far } from './Names';

/** The strip shows that much of the horizon, radians. */
const SPAN = (150 * Math.PI) / 180;
/** A tick every so often, radians. */
const TICK = Math.PI / 12;
/** Pixels from the top: how far, the mark, the line, the name of the direction. */
const ROW = { far: 11, mark: 26, line: 38, name: 54 };
/** What is farther aside waits past its ends, on its side, the first ones only: so far from the end and from one another, pixels; how many, on a strip that wide or narrower. */
const ASIDE = { from: 15, each: 19, narrow: 400, few: 2, many: 3 };
/** Two distances never closer than that, pixels. */
const APART = 8;
/** Who comes first when two would be written over one another. */
const FIRST: Sought[] = ['spice', 'craft', 'ride', 'foe', 'traitor', 'harvester', 'sietch', 'friend'];

const IVORY = '#fbeedb';
const AMBER = '#ffb45c';
const EMBER = '#ff8a2a';
const NIGHT = '#120a05';

/** The marks, drawn about their middle; `line`: an outline only. The others are dots. */
const SHAPES: Partial<Record<Sought, { d: string; ink: string; line?: boolean }>> = {
  spice: { d: 'M0 -7L6 0L0 7L-6 0Z', ink: EMBER },
  harvester: { d: 'M-7 5H7M-5 5V-1H5V5M-2 -1V-7H2V-1', ink: IVORY, line: true },
  sietch: { d: 'M-8 5L-3 -5L0 -1L3 -6L8 5Z', ink: IVORY },
  // bars, a saddle and a skate
  ride: { d: 'M-8 3L-6 5H7L9 2M-5 5L-1 0H5L7 5M-1 0L-3 -4M-6 -4H-1', ink: IVORY, line: true },
  craft: { d: 'M0 -7L2 -1L9 3L2 2L1 6L-1 6L-2 2L-9 3L-2 -1Z', ink: IVORY },
};
/** The same colours as the names over their heads. */
const DOTS: Partial<Record<Sought, string>> = { friend: '#a9e4d6', foe: AMBER, traitor: '#ff8a70' };

const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * A strip of the horizon at the top of the picture: which way one looks, and
 * over it what one may go to, where it is and how far.
 */
export class Compass {
  private wide = 0;
  private tall = 0;
  private readonly shapes = new Map<string, Path2D>();

  constructor(private readonly canvas: HTMLCanvasElement) {}

  /** `names`: the eight directions, from the north, the way the clock turns; `comma`: how a decimal is written. Nothing to show: null. */
  update(seen: Bearings | null, names: readonly string[], comma: string) {
    const { canvas } = this;
    canvas.style.visibility = seen ? 'visible' : 'hidden';
    if (!seen) return;
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const sharp = Math.min(devicePixelRatio, 3);
    if (w * sharp !== this.wide || h * sharp !== this.tall) [canvas.width, canvas.height] = [this.wide, this.tall] = [w * sharp, h * sharp];
    const c = canvas.getContext('2d')!;
    c.setTransform(sharp, 0, 0, sharp, 0, 0);
    c.clearRect(0, 0, w, h);
    const room = w < ASIDE.narrow ? ASIDE.few : ASIDE.many;
    const half = w / 2 - ASIDE.each * room;
    const across = (angle: number) => w / 2 + (angle / (SPAN / 2)) * half;
    /** the strip dies away towards its ends */
    const fade = (angle: number) => 1 - 0.7 * Math.min(Math.abs(angle) / (SPAN / 2), 1) ** 4;
    c.textAlign = 'center';
    c.fillStyle = c.strokeStyle = IVORY;
    c.lineWidth = 1.2;

    for (let i = 0; i < 24; i++) {
      const angle = turn(i * TICK - seen.heading);
      if (Math.abs(angle) > SPAN / 2) continue;
      const x = across(angle);
      const main = i % 3 === 0;
      c.globalAlpha = 0.8 * fade(angle);
      c.fillRect(x - 0.6, ROW.line, 1.2, main ? 6 : 4);
      if (!main) continue;
      c.globalAlpha = fade(angle) * (i % 6 ? 0.75 : 1);
      c.font = `700 ${i % 6 ? 10 : 13}px B612, sans-serif`;
      c.fillText(names[i / 3], x, ROW.name);
    }
    const line = c.createLinearGradient(w / 2 - half, 0, w / 2 + half, 0);
    for (const [at, much] of [[0, 0.15], [0.25, 0.7], [0.75, 0.7], [1, 0.15]]) line.addColorStop(at, `rgba(251,238,219,${much})`);
    c.globalAlpha = 1;
    c.fillStyle = line;
    c.fillRect(w / 2 - half, ROW.line - 0.5, 2 * half, 1);
    // one looks there
    c.fillStyle = AMBER;
    c.fillRect(w / 2 - 1.2, ROW.line - 5, 2.4, 13);

    const waits = { left: 0, right: 0 };
    const points = seen.points
      .map((p) => ({ ...p, angle: turn(p.azimuth - seen.heading) }))
      .sort((a, b) => FIRST.indexOf(a.kind) - FIRST.indexOf(b.kind) || a.away - b.away)
      .flatMap((p) => {
        if (Math.abs(p.angle) <= SPAN / 2) return [{ ...p, x: across(p.angle), aside: false }];
        const place = waits[p.angle < 0 ? 'left' : 'right']++;
        return place < room ? [{ ...p, x: w / 2 + Math.sign(p.angle) * (half + ASIDE.from + ASIDE.each * place), aside: true }] : [];
      });
    // the last drawn lies on top: the first of the list
    for (let i = points.length - 1; i >= 0; i--) this.mark(c, points[i].kind, points[i].x, points[i].aside ? 0.75 : 1);

    c.fillStyle = IVORY;
    c.font = '400 12px B612, sans-serif';
    const taken: [number, number][] = [];
    for (const { away, x, aside } of points) {
      const text = far(away, 0).replace('.', comma);
      const wide = c.measureText(text).width;
      const left = Math.max(0, Math.min(w - wide, x - wide / 2));
      if (taken.some(([a, b]) => left < b + APART && left + wide > a - APART)) continue;
      taken.push([left, left + wide]);
      c.globalAlpha = aside ? 0.8 : 1;
      c.fillText(text, left + wide / 2, ROW.far);
    }
    c.globalAlpha = 1;
  }

  private mark(c: CanvasRenderingContext2D, kind: Sought, x: number, much: number) {
    c.save();
    c.translate(x, ROW.mark);
    c.globalAlpha = much;
    c.strokeStyle = NIGHT;
    const shape = SHAPES[kind];
    if (shape) {
      let path = this.shapes.get(kind);
      if (!path) this.shapes.set(kind, (path = new Path2D(shape.d)));
      c.lineJoin = 'round';
      if (shape.line) {
        c.lineWidth = 4;
        c.stroke(path);
        c.strokeStyle = shape.ink;
        c.lineWidth = 1.8;
        c.stroke(path);
      } else {
        c.fillStyle = shape.ink;
        c.lineWidth = 1;
        c.fill(path);
        c.stroke(path);
      }
    } else {
      c.fillStyle = DOTS[kind]!;
      c.lineWidth = 1.2;
      c.beginPath();
      c.arc(0, 0, 4.5, 0, 7);
      c.fill();
      c.stroke();
    }
    c.restore();
  }
}
