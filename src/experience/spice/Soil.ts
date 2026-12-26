import { FIELD, LAP } from '../harvester/Rows';

/** The part of the map that has spice: its middle and half its side, metres (production/blender: the plain of the harvester). */
const PLAIN = { x: -1430, z: -2080, half: 1240 } as const;
/** What the harvester took: how far to each side of its way, metres; how much it left; metres behind it over which the wind brings some back; how far ahead of its middle its chains bite. */
const TOOK = { half: 15.5, left: 0.12, back: [220, 900], nose: 84 } as const;
const BEND = LAP / 2 - FIELD.row;

const clamp = (x: number, a: number, b: number) => Math.min(Math.max(x, a), b);

/** How much spice there is in the sand: the same map as the one the sand is drawn from (world/sand.ts), for whoever walks on it. */
export class Soil {
  private readonly shares: Uint8Array;
  private readonly side: number;
  private readonly cell: number;

  /** `masks`: the picture of the erg, first row at the north, `extent` metres across: spice in its third colour. */
  constructor(masks: CanvasImageSource & { width: number }, extent: number) {
    this.cell = extent / masks.width;
    this.side = Math.ceil((2 * PLAIN.half) / this.cell);
    const sheet = document.createElement('canvas');
    sheet.width = sheet.height = this.side;
    const pen = sheet.getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(masks, -this.first(PLAIN.x, extent), -this.first(PLAIN.z, extent));
    const { data } = pen.getImageData(0, 0, this.side, this.side);
    this.shares = Uint8Array.from({ length: this.side ** 2 }, (_, i) => data[4 * i + 2]);
    this.x0 = this.first(PLAIN.x, extent) * this.cell - extent / 2;
    this.z0 = this.first(PLAIN.z, extent) * this.cell - extent / 2;
  }
  private readonly x0: number;
  private readonly z0: number;

  private first(middle: number, extent: number) {
    return Math.round((middle - PLAIN.half + extent / 2) / this.cell);
  }

  /** 0..1; `along`: how far the harvester is on its way, metres, null: there is none. */
  at(x: number, z: number, along: number | null = null) {
    const { side, cell, shares } = this;
    const [u, v] = [(x - this.x0) / cell - 0.5, (z - this.z0) / cell - 0.5];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    if (i < 0 || j < 0 || i >= side - 1 || j >= side - 1) return 0;
    const [a, b, k] = [u - i, v - j, j * side + i];
    const share = ((shares[k] * (1 - a) + shares[k + 1] * a) * (1 - b) + (shares[k + side] * (1 - a) + shares[k + side + 1] * a) * b) / 255;
    return share > 0 && along !== null ? share * left(x, z, along) : share;
  }
}

/** Which part of the spice the harvester left there (shaders/dug.glsl.ts, without its finest lines). */
function left(x: number, z: number, along: number) {
  const [qx, qz] = [x - FIELD.x, z - FIELD.z];
  if (Math.abs(qz) > FIELD.row / 2) return 1; // it does not dig as it turns
  const side = qx < 0 ? -1 : 1;
  if (Math.abs(side * qx - FIELD.turn) > TOOK.half) return 1;
  const at = FIELD.row / 2 - side * qz + (side > 0 ? FIELD.row + BEND : 0);
  const past = ((((along - at + 110) % LAP) + LAP) % LAP) - 110;
  if (past < -TOOK.nose) return 1;
  const back = clamp((past - TOOK.back[0]) / (TOOK.back[1] - TOOK.back[0]), 0, 1);
  return TOOK.left + (1 - TOOK.left) * back * back * (3 - 2 * back);
}
