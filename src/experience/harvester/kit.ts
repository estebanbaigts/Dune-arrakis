import { KIND } from '../shaders/harvester.glsl';

// The materials of the spice harvester, copied from Blender
// (production/blender/scripts/lib/harvester_shader.py of the branch blender).

type Rgb = readonly [number, number, number];
const GUN: Rgb = [0.128, 0.11, 0.092];
const SMOKED: Rgb = [0.082, 0.069, 0.057];
const UMBER: Rgb = [0.12, 0.076, 0.044];
const PRIMER: Rgb = [0.17, 0.066, 0.034];
const RUST: Rgb = [0.255, 0.062, 0.024];
const NONE: Rgb = [0, 0, 0];
/** alloys of the plates of the shell, then of the armour: share of the sheets below which each is used */
const TONES: readonly (readonly [number, Rgb])[] = [
  [0, GUN], [0.22, [0.15, 0.098, 0.06]], [0.4, SMOKED], [0.54, [0.17, 0.108, 0.06]], [0.68, [0.17, 0.142, 0.112]], [0.82, UMBER], [0.93, [0.27, 0.232, 0.188]],
  [0, SMOKED], [0.4, [0.06, 0.05, 0.041]], [0.72, UMBER],
];

/** Kind, roughness, metal, how well sand holds; then three colours, each with a number of its own. */
const brushed = (first: number, count: number, rough: number, sand: number, dents: number, painted: number) => [KIND.brushed, rough, 1, sand, first, count, painted, dents];
const coat = (color: Rgb, metal: number, rough: number, bare: Rgb, sand: number, worn: number, primer: Rgb, dents: number) => [KIND.coat, rough, metal, sand, ...color, worn, ...bare, dents, ...primer, 0];
const alloy = (color: Rgb, rough: number, patina: Rgb, polish: number, sand: number, relief = 1, heat = 0) => [KIND.alloy, rough, 1, sand, ...color, polish, ...patina, relief, ...NONE, heat];
const plain = (color: Rgb, rough: number, sand: number) => [KIND.plain, rough, 0, sand, ...color, 0];
const film = (color: Rgb) => [KIND.film, 0.55, 0, 0.75, ...color, 0];
const lamp = (color: Rgb, always: number, lit: number) => [KIND.lamp, 0.16, 0, 0, ...color, always, ...NONE, lit];

const KIT: Record<string, readonly number[]> = {
  paint: brushed(0, 7, 0.36, 0.8, 0.3, 0.66),
  armour: brushed(7, 3, 0.4, 0.72, 0.35, 0.45),
  paint_dark: coat([0.04, 0.032, 0.025], 0, 0.46, [0.42, 0.34, 0.26], 0.75, 1, PRIMER, 0.3),
  rust: coat(RUST, 0, 0.46, [0.6, 0.5, 0.39], 0.7, 1, PRIMER, 0.3),
  mark_rust: film(RUST),
  mark_dark: film([0.56, 0.475, 0.355]),
  frame: coat([0.07, 0.054, 0.041], 0.45, 0.42, [0.5, 0.41, 0.32], 0.75, 0.9, [0.09, 0.055, 0.035], 0.1),
  bronze: alloy([0.56, 0.335, 0.165], 0.31, [0.2, 0.11, 0.055], 1.35, 0.65),
  metal: alloy([0.33, 0.285, 0.235], 0.42, [0.15, 0.122, 0.095], 1.18, 0.65),
  steel: alloy([0.42, 0.37, 0.312], 0.3, [0.18, 0.148, 0.116], 1.18, 0.5),
  chrome: alloy([0.76, 0.715, 0.65], 0.08, [0.48, 0.41, 0.33], 1.1, 0.22, 0.25),
  titan: alloy([0.47, 0.4, 0.33], 0.34, [0.25, 0.2, 0.16], 1.18, 0.45, 1, 1),
  tread: alloy([0.3, 0.255, 0.205], 0.46, [0.11, 0.085, 0.062], 1.5, 0.62),
  rubber: plain([0.02, 0.0165, 0.014], 0.62, 0.75),
  inside: plain([0.03, 0.0235, 0.018], 0.85, 0.55),
  cloth: plain([0.115, 0.082, 0.054], 0.85, 0.6),
  glass: [KIND.glass, 0.025, 0, 0, 0.62, 0.42, 0.22, 0.8],
  glow: lamp([1, 0.5, 0.16], 95, 0),
  beacon: lamp([1, 0.085, 0.012], 2, 420),
  screen: lamp([1, 0.45, 0.12], 14, 0),
  lamp: [KIND.flood, 0.1, 0, 0, 1, 0.74, 0.4, 240],
};

/** Four rows of four numbers for each material of the model, in its order. */
export function kitOf(materials: readonly string[]): Float32Array {
  const out = new Float32Array(16 * 21);
  materials.forEach((name, i) => out.set(KIT[name], 16 * i));
  return out;
}

export const tones = new Float32Array(TONES.flatMap(([at, c]) => [...c, at]));
