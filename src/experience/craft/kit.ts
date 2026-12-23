import { KIND } from '../shaders/craft.glsl';

// The materials of the ornithopter, copied from Blender
// (production/blender/scripts/lib/thopter_shader.py, livery "military").

type Rgb = readonly [number, number, number];
const GUN: Rgb = [0.128, 0.11, 0.092];
const SMOKED: Rgb = [0.082, 0.069, 0.057];
/** alloys of the hull plates, then of the armour: share of the sheets below which each is used */
const TONES: readonly (readonly [number, Rgb])[] = [
  [0, GUN], [0.34, SMOKED], [0.54, [0.17, 0.142, 0.112]], [0.76, [0.15, 0.102, 0.066]], [0.9, [0.27, 0.232, 0.188]],
  [0, SMOKED], [0.45, [0.06, 0.05, 0.041]], [0.75, GUN], [2, GUN], [2, GUN],
];
const BARE: Rgb = [0.6, 0.5, 0.39];
const PRIMER: Rgb = [0.17, 0.066, 0.034];
const EARTH: Rgb = [0.09, 0.055, 0.035];
const NONE: Rgb = [0, 0, 0];
const RUST: Rgb = [0.255, 0.062, 0.024];

/** kind, roughness, metal, sand | colour, number | colour, number | colour, number */
type Cell = readonly [Rgb, number];
type Row = readonly [first: readonly [number, number, number, number], second: Cell, third?: Cell, fourth?: Cell];

const brushed = (first: number, rough: number, dents: number): Row => [[KIND.brushed, rough, 1, 0.28], [NONE, first], [NONE, dents]];
const coat = (color: Rgb, metal: number, rough: number, bare: Rgb, sand: number, worn = 1, primer = PRIMER, dents = 1): Row =>
  [[KIND.coat, rough, metal, sand], [color, worn], [bare, dents], [primer, 0]];
const alloy = (color: Rgb, rough: number, patina: Rgb, polish = 1.18, sand = 0.4, relief = 1, heat = 0): Row =>
  [[KIND.alloy, rough, 1, sand], [color, polish], [patina, relief], [NONE, heat]];
const plain = (color: Rgb, rough: number, sand: number): Row => [[KIND.plain, rough, 0, sand], [color, 0], [NONE, 0.0003]];
const leather = (color: Rgb, weave: number): Row => [[KIND.leather, 0.7, 0, 0.28], [color, weave]];
const lamp = (color: Rgb, always: number, lit: number): Row => [[KIND.lamp, 0.16, 0, 0], [NONE, always], [color, lit]];
const film = (color: Rgb): Row => [[KIND.film, 0.55, 0, 0.5], [color, 0]];

const KIT: Record<string, Row> = {
  Shell: brushed(0, 0.33, 0.6),
  Armour: brushed(5, 0.36, 0.9),
  Shell_Dark: coat([0.04, 0.032, 0.025], 0, 0.46, [0.42, 0.34, 0.26], 0.55),
  Rust: coat(RUST, 0, 0.46, BARE, 0.55),
  Mark_Rust: film(RUST),
  Mark_Dark: film([0.56, 0.475, 0.355]),
  Frame: coat([0.07, 0.054, 0.041], 0.45, 0.42, [0.5, 0.41, 0.32], 0.5, 0.75, EARTH, 0.2),
  Bar: coat([0.04, 0.031, 0.024], 0, 0.72, [0.36, 0.29, 0.22], 0.45, 0.7, EARTH, 0.2),
  Spar: coat([0.092, 0.066, 0.046], 0.55, 0.38, [0.58, 0.44, 0.3], 0.3, 1.1, [0.1, 0.06, 0.036], 0.2),
  Bronze: alloy([0.56, 0.335, 0.165], 0.31, [0.2, 0.11, 0.055], 1.35),
  Cast: alloy([0.4, 0.35, 0.295], 0.42, [0.17, 0.14, 0.11]),
  Steel: alloy([0.52, 0.47, 0.41], 0.28, [0.23, 0.19, 0.15]),
  Chrome: alloy([0.76, 0.715, 0.65], 0.08, [0.48, 0.41, 0.33], 1.1, 0.18, 0.25),
  Titan: alloy([0.47, 0.4, 0.33], 0.34, [0.25, 0.2, 0.16], 1.18, 0.15, 1, 1),
  Rubber: plain([0.02, 0.0165, 0.014], 0.62, 0.45),
  Inside: plain([0.03, 0.0235, 0.018], 0.85, 0.25),
  Tread: plain([0.045, 0.036, 0.028], 0.6, 0.9),
  Leather: leather([0.215, 0.098, 0.04], 0.0032),
  Belt: leather([0.15, 0.092, 0.045], 0.005),
  Lamp: lamp([1, 0.74, 0.42], 0.6, 0),
  Glow: lamp([1, 0.7, 0.36], 0.05, 520),
  Eye: lamp([1, 0.4, 0.095], 0.02, 72),
  Fire: [[KIND.fire, 0.7, 0, 0], [NONE, 420]],
  Dial: [[KIND.dial, 0.35, 0, 0], [NONE, 0]],
};

/** Four rows of four numbers for each material of the model, in its order. */
export function kitOf(materials: string[]): Float32Array {
  const out = new Float32Array(16 * 28);
  materials.forEach((name, i) => {
    const row = KIT[name.replace('Thopter_', '')];
    if (!row) return; // glass, leaves and flames have shaders of their own
    const [a, b, c, d] = row;
    out.set(a, 16 * i);
    [b, c, d].forEach((r, k) => r && out.set([...r[0], r[1]], 16 * i + 4 * (k + 1)));
  });
  return out;
}

export const tones = new Float32Array(TONES.flatMap(([at, c]) => [...c, at]));
