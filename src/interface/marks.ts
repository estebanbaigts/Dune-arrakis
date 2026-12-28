import type { Sought } from '../experience/play/Bearings';

export const IVORY = '#fbeedb';
export const AMBER = '#ffb45c';
export const EMBER = '#ff8a2a';
export const NIGHT = '#120a05';

/** The marks of the compass and of the map, drawn about their middle; `line`: an outline only. The others are dots. */
export const SHAPES: Partial<Record<Sought, { d: string; ink: string; line?: boolean }>> = {
  spice: { d: 'M0 -7L6 0L0 7L-6 0Z', ink: EMBER },
  harvester: { d: 'M-7 5H7M-5 5V-1H5V5M-2 -1V-7H2V-1', ink: IVORY, line: true },
  sietch: { d: 'M-8 5L-3 -5L0 -1L3 -6L8 5Z', ink: IVORY },
  // bars, a saddle and a skate
  ride: { d: 'M-8 3L-6 5H7L9 2M-5 5L-1 0H5L7 5M-1 0L-3 -4M-6 -4H-1', ink: IVORY, line: true },
  craft: { d: 'M0 -7L2 -1L9 3L2 2L1 6L-1 6L-2 2L-9 3L-2 -1Z', ink: IVORY },
  spot: { d: 'M0 8L-4.6 -0.6A5.4 5.4 0 1 1 4.6 -0.6Z', ink: AMBER },
};
/** The same colours as the names over their heads. */
export const DOTS: Partial<Record<Sought, string>> = { friend: '#a9e4d6', foe: AMBER, traitor: '#ff8a70' };

const paths = new Map<Sought, Path2D>();

/** One of them, its middle there, that much larger than on the compass. */
export function stamp(c: CanvasRenderingContext2D, kind: Sought, x: number, y: number, size = 1) {
  c.save();
  c.translate(x, y);
  c.scale(size, size);
  c.strokeStyle = NIGHT;
  const shape = SHAPES[kind];
  if (shape) {
    let path = paths.get(kind);
    if (!path) paths.set(kind, (path = new Path2D(shape.d)));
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
