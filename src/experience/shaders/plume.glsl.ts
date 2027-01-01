import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';

// The sand the spice harvester throws in the air: real-time version of its
// Blender plume (exports/harvester/plume.js of the branch blender). Its grains
// were counted in boxes, 36 times in six seconds; what is finer than these is
// drawn with the numbers and the formulas of lib/sand_dust.py: the folds, laid on
// the air and carried by it, and the light in them. Metres, on the axes of the
// machine: x left, y up, z ahead; distances along a ray in eighths of a metre.

/** One side of a box: its cells are not all as wide. */
export interface Side {
  a: number;
  b: number;
  lo: number;
  hi: number;
  n: number;
  kind: 0 | 1 | 2;
  middle: number;
  over: number;
}
export interface Box {
  sides: [Side, Side, Side];
  at: number;
}
export interface PlumeFile {
  boxes: [Box, Box, Box, Box];
  air: Box;
  near: { lo: number[]; cell: number; n: [number, number, number]; far: number; at: number };
  body: { lo: number[]; cell: number; n: [number, number, number]; at: number };
  frames: number;
  rate: number;
  most: number;
  fast: number;
  old: number;
  unit: number;
  look: number[];
  kept: number[][];
  cut: number;
  folds: [number, number, number];
  turn: number[][];
  wide: number;
  life: number;
  lifted?: number;
}

/** Slices beside slices, in the flat pictures that stand for a volume. */
export const COLUMNS = 9;
export const NAMES = ['BIG', 'LOW', 'JETS', 'SPRAY'] as const;
/** One ray for so many points along each side, each point in its turn: the others keep what the last pictures knew. */
export const EVERY = 2;

const num = (x: number) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const vec = (a: readonly number[]) => `vec${a.length}(${a.map(num).join(', ')})`;

/** From metres to the coordinates of a box, and back. */
function reading(name: string, sides: readonly Side[]) {
  const to = sides.map((s, i) => {
    const p = `p.${'xyz'[i]}`;
    return s.kind === 0 ? p : s.kind === 1 ? `sqrt(max(${p} - ${num(s.middle)}, 0.0))` : `asinh((${p} - ${num(s.middle)}) / ${num(s.over)})`;
  });
  const back = sides.map((s, i) => {
    const t = `t.${'xyz'[i]}`;
    return s.kind === 0 ? t : s.kind === 1 ? `${num(s.middle)} + ${t} * ${t}` : `${num(s.middle)} + ${num(s.over)} * sinh(${t})`;
  });
  const k = sides.map((s) => (s.n - 1) / s.n / (s.hi - s.lo));
  const from = vec(sides.map((s, i) => 0.5 / s.n - s.lo * k[i]));
  return `
const vec3 LO_${name} = ${vec(sides.map((s) => s.a))}, HI_${name} = ${vec(sides.map((s) => s.b))}, N_${name} = ${vec(sides.map((s) => s.n))};
vec3 cells_${name}(vec3 p) { return vec3(${to.join(', ')}) * ${vec(k)} + ${from}; }
vec3 metres_${name}(vec3 q) { vec3 t = (q - ${from}) / ${vec(k)}; return vec3(${back.join(', ')}); }
bool in_${name}(vec3 p) { return all(greaterThan(p, LO_${name})) && all(lessThan(p, HI_${name})); }`;
}

const precise = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler3D;`;

/** The volumes laid out flat, slice beside slice, and how to read them. */
const flat = (t: PlumeFile) => /* glsl */ `
const vec2 SHEET = ${vec([COLUMNS, Math.ceil(t.air.sides[2].n / COLUMNS)])};
${reading('AIR', t.air.sides)}
vec3 slice(vec2 uv) { vec2 q = uv * SHEET, i = floor(q); return vec3(q - i, (i.y * SHEET.x + i.x + 0.5) / N_AIR.z); }
vec4 flatly(sampler2D a, vec3 c) {
  float z = c.z * N_AIR.z - 0.5, k = clamp(floor(z), 0.0, N_AIR.z - 2.0);
  vec2 q = clamp(c.xy, 0.5 / N_AIR.xy, 1.0 - 0.5 / N_AIR.xy);
  return mix(textureLod(a, (vec2(mod(k, SHEET.x), floor(k / SHEET.x)) + q) / SHEET, 0.0),
             textureLod(a, (vec2(mod(k + 1.0, SHEET.x), floor((k + 1.0) / SHEET.x)) + q) / SHEET, 0.0), clamp(z - k, 0.0, 1.0));
}`;

/** What every pass knows of the sand in the air. */
const common = (t: PlumeFile) => /* glsl */ `${precise}
const float OLD = ${num(t.old)}, FAST = ${num(t.fast)}, MOST = ${num(t.most)};
${flat(t)}
${t.boxes.map((b, i) => reading(NAMES[i], b.sides)).join('')}
uniform sampler3D uAirA, uAirB, ${NAMES.map((n) => `u${n}`).join(', ')};
uniform vec3 uTau;             // seconds since the last count, to the next one, share of the way
uniform vec2 uWorks;           // seconds since the machine last stopped, and since it started
// it stops: what it raised last goes away first, the rest follows the wind. It starts again: the plume grows from its mouths
float raised(float age) {
  age *= OLD;
  return max(smoothstep(uWorks.x - 2.5, uWorks.x + 2.5, age), 1.0 - smoothstep(uWorks.y - 2.5, uWorks.y + 2.5, age));
}
vec3 speed(vec3 p) { return (texture(uAirA, cells_AIR(p)).rgb * 2.0 - 1.0) * FAST; }
float mixed(float a, float b) { return MOST * mix(a * a * a, b * b * b, uTau.z); }
// how thick the dust is, for an eighth of a metre. Between two counts it goes with the air
float thickness(vec3 p, vec3 v) {
  float s = 0.0;
  vec3 a = p - v * uTau.x, b = p + v * uTau.y;
  if (in_BIG(p)) s += mixed(texture(uBIG, cells_BIG(a)).r, texture(uBIG, cells_BIG(b)).g) * smoothstep(0.0, 22.0, HI_BIG.x - p.x) * smoothstep(0.0, 22.0, p.z - LO_BIG.z);
${NAMES.slice(1).map((n) => `  if (in_${n}(p)) s += mixed(texture(u${n}, cells_${n}(a)).r, texture(u${n}, cells_${n}(b)).g);`).join('\n')}
  return s;
}
float coarse(float q) { return MOST * q * q * q; }
`;

/** The round bumps with sharp hollows between them: the same points as sand_dust._bumps. */
export const foldsFragment = /* glsl */ `${precise}
varying vec2 vUv;
uniform float uLayer;
uniform vec3 uLevels;
float hash(ivec3 q, int s) {
  uint h = uint(q.x) * 374761393u + uint(q.y) * 668265263u + uint(q.z) * 2147483647u + uint(s) * 1274126177u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h = (h ^ (h >> 16)) * 2246822519u;
  return float((h ^ (h >> 13)) & 0xFFFFFFu) / 16777216.0;
}
float bumps(vec3 at, int cells, int s) {
  vec3 x = at * float(cells);
  ivec3 i = ivec3(x);
  float best = 9.0;
  for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) {
    ivec3 q = i + ivec3(a, b, c), w = (q + cells) % cells;
    vec3 d = vec3(q) + vec3(hash(w, s), hash(w, s + 1), hash(w, s + 2)) - x;
    best = min(best, dot(d, d));
  }
  return 1.0 - best;
}
void main() {
  vec3 at = vec3(vUv, uLayer);
  float whole = 0.52 * bumps(at, 4, 1) + 0.30 * bumps(at, 9, 11);
  gl_FragColor = vec4(clamp((whole + vec2(0.18 * bumps(at, 21, 21), uLevels.z) - uLevels.x) / (uLevels.y - uLevels.x), 0.0, 1.0), 0.0, 1.0);
}`;

/** Where the air that is in a cell comes from, and how much it was torn since: metres for a second, and for a second squared. */
export const rideFragment = (t: PlumeFile) => /* glsl */ `${common(t)}
varying vec2 vUv;
uniform float uLayer, uLife;
uniform bool uSecond;
void back(vec3 p, out vec3 half_, out vec3 all_) {
  float h = uLife / 16.0;
  for (int i = 0; i < 16; i++) {
    p -= h * speed(p - 0.5 * h * speed(p));
    if (i == 7) half_ = p;
  }
  all_ = p;
}
float torn(mat3 J) {
  mat3 m = transpose(J) * J;
  vec3 u = m[0][0] >= m[1][1] && m[0][0] >= m[2][2] ? m[0] : m[1][1] >= m[2][2] ? m[1] : m[2];
  float l = 1.0;
  for (int i = 0; i < 6; i++) {
    vec3 w = m * u;
    l = length(w) / max(length(u), 1e-6);
    u = w / max(length(w), 1e-9);
  }
  return sqrt(l);
}
void main() {
  vec3 p = metres_AIR(vec3(vUv, uLayer)), h0, h1;
  back(p, h0, h1);
  mat3 A, B;
  for (int e = 0; e < 3; e++) {
    vec3 d = vec3(0.0), a0, a1, b0, b1;
    d[e] = 1.75;
    back(p + d, a0, a1);
    back(p - d, b0, b1);
    A[e] = (a0 - b0) / 3.5;
    B[e] = (a1 - b1) / 3.5;
  }
  vec4 m = vec4(p - h0, torn(A) - 1.0), n = vec4(p - h1, torn(B) - 1.0);
  gl_FragColor = uSecond ? (2.0 * n - 4.0 * m) / (uLife * uLife) : (4.0 * m - n) / uLife;
}`;

/** Of the sun, what the machine itself hides from each cell. */
export const hiddenFragment = (t: PlumeFile) => /* glsl */ `${common(t)}
varying vec2 vUv;
uniform vec3 uSun;
uniform sampler3D uBody;
uniform vec3 uBodyLo, uBodySize;
void main() {
  vec3 p = metres_AIR(slice(vUv));
  float shut = 0.0;
  for (int i = 0; i < 110; i++) {
    vec3 q = (p + uSun * (float(i) * 1.4 + 1.0) - uBodyLo) / uBodySize;
    if (all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0)))) shut = max(shut, 1.0 - smoothstep(0.30, 0.62, texture(uBody, q).r));
  }
  gl_FragColor = vec4(shut, 0.0, 0.0, 1.0);
}`;

/** How much sand there is in each cell, fine and coarse: for the light, that does not need to see more. */
export const crowdFragment = (t: PlumeFile) => /* glsl */ `${common(t)}
varying vec2 vUv;
void main() {
  vec3 q = slice(vUv), d = 0.25 / N_AIR;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    vec3 p = metres_AIR(q + d * (i == 0 ? vec3(1, 1, 1) : i == 1 ? vec3(1, -1, -1) : i == 2 ? vec3(-1, 1, -1) : vec3(-1, -1, 1)));
    s += 0.25 * (p.y < 0.0 ? 0.0 : thickness(p, speed(p)));
  }
  gl_FragColor = vec4((s + coarse(texture(uAirB, q).r)) * raised(texture(uAirA, q).a), 0.0, 0.0, 1.0);
}`;

/** What stops the light on its way to each cell: from the sun, from above, from the side of the eye. */
export const lightFragment = (t: PlumeFile) => /* glsl */ `${common(t)}
varying vec2 vUv;
uniform sampler2D uCrowd, uHidden;
uniform vec3 uSun, uBeside;
float along(vec3 p, vec3 w) {
  float s = 0.0, at = 0.0, d = 1.1;
  for (int i = 0; i < 16; i++) {
    vec3 q = p + w * (at + 0.5 * d);
    if (any(lessThan(q, LO_AIR)) || any(greaterThan(q, HI_AIR))) break;
    s += d * flatly(uCrowd, cells_AIR(q)).r;
    at += d;
    d *= 1.22;
  }
  return 8.0 * s;
}
void main() {
  vec3 p = metres_AIR(slice(vUv));
  gl_FragColor = vec4(along(p, uSun), along(p, vec3(0.0, 1.0, 0.0)), along(p, uBeside), texture(uHidden, vUv).r);
}`;

/** Numbers of the film, in the order of the file. */
function looks({ look: L, unit, wide, near, turn }: PlumeFile, steps: number, lit: number) {
  const all = {
    WHOLE: L[0], DEEP: L[1], HARD: L[2], LEAST: L[3], SMALL: L[4], PACE: L[5], KEEN: L[6], TINY: L[7], DRAWN: L[8], SHARP: L[10], CLEAR: L[11], CREASED: L[12],
    DEEP_NEAR: L[13], SMALL_NEAR: L[14], CLOSE: 2.5 * unit, TILES: 1 / wide, NEAR_FAR: near.far, LIT: lit,
  };
  return /* glsl */ `
const float ${Object.entries(all).map(([k, v]) => `${k} = ${num(v)}`).join(', ')}, MEAN = 0.589;
const vec3 NEAR_LO = ${vec(near.lo)}, NEAR_SIZE = ${vec(near.n.map((q) => q * near.cell))};
const int STEPS = ${steps};
const mat3 TURN = mat3(${[0, 1, 2].map((c) => [0, 1, 2].map((r) => num(turn[r][c])).join(', ')).join(', ')});`;
}

/** The dust between the eye and what is behind it, and how far it is. `steps`: at most along a ray; `lit`: share of the dust after which the light is worked out again. */
export const marchFragment = (t: PlumeFile, steps: number, lit: number) => /* glsl */ `${common(t)}
layout(location = 1) out vec4 oAway;     // how far the dust is, and what stands behind it, metres
uniform sampler2D uBehind, uLight;
uniform sampler3D uFolds, uRideA, uRideB, uNear;
uniform vec3 uEye, uRight, uUp, uBack, uSun, uE, uSkyLight, uDusty, uSway, uShift0, uShift1;
uniform vec2 uTan, uAge, uWay;
uniform vec4 uPart;            // the part of the picture it is in: corner, size
uniform vec2 uWhole;           // how many points of dust there are
uniform ivec2 uTurn;           // which of them have a ray this time
uniform float uKept[21], uVisibility, uFocal, uRough, uFrame;
const vec3 SAND = vec3(0.64, 0.475, 0.285), SPICE = vec3(0.52, 0.25, 0.10);
${looks(t, steps, lit)}

float fold(vec3 g, float last) { vec2 q = texture(uFolds, g).rg; return mix(q.g, q.r, last); }
float rest(float c) { float q = c * 20.0; int i = int(q); return mix(uKept[i], uKept[min(i + 1, 20)], q - float(i)); }
float cutAt(float s, float deep) { return min(deep * clamp(log(WHOLE / s) / log(WHOLE / 0.006), 0.0, 1.0), uKept[20]); }
// what the folds leave: as much dust in all
float cut(float n, float s, float deep) { float c = cutAt(s, deep); return max(n - c, 0.0) / ((1.0 - c) * rest(c)); }
float real(float n, float s, float deep, float edge) {
  float c = cutAt(s, deep), x = max(n - c, 0.0) / (1.0 - c), r = s * x / rest(c);
  if (x > 0.0 && s > 0.02) {
    float q = min((s - 0.02) / 0.10, 1.0);
    r = max(r, edge * q * q * (3.0 - 2.0 * q) * min(x / 0.12, 1.0));
  }
  return r;
}
// light that met one grain, a few, many; and that of the sky
vec3 sent(vec3 col, float through, float open, float glow, float shade) {
  vec3 y = 0.66 * glow * exp(-through) * pow(col, vec3(0.80)) + 0.27 * exp(-0.40 * through) * pow(col, vec3(1.15)) + 0.10 * exp(-0.12 * through) * pow(col, vec3(1.7));
  return y * open * uE + col * shade * (uSkyLight + 0.10 * uE);
}

void main() {
  vec2 at = uPart.xy + (vec2(ivec2(gl_FragCoord.xy) * ${EVERY} + uTurn) + 0.5) / uWhole * uPart.zw, xy = (at * 2.0 - 1.0) * uTan;
  vec3 r = xy.x * uRight + xy.y * uUp - uBack;
  float reach = length(r);
  ivec2 n2 = textureSize(uBehind, 0);
  float far = -1500.0 * log(max(1.0 - abs(texelFetch(uBehind, min(ivec2(at * vec2(n2)), n2 - 1), 0).a), 1e-5)) / reach;
  float jot = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
  vec3 a_ = (LO_AIR - uEye) / r, b_ = (HI_AIR - uEye) / r, n_ = min(a_, b_), m_ = max(a_, b_);
  float z = max(8.0 * max(n_.x, max(n_.y, n_.z)), 0.5), end = min(8.0 * min(m_.x, min(m_.y, m_.z)), 8.0 * far), v = 1.0, dark = 1.0, gone = 0.0, back = 0.0;
  float away = 0.0, middle = 0.5 * (z + max(end, z)), t = dot(r, uSun) / reach, glow = 0.72 + 0.55 * (0.5 + 0.5 * t) * (0.5 + 0.5 * t) + 1.5 * pow(max(t, 0.0), 9.0);
  vec3 d = vec3(0.0), l = vec3(0.0);
  bool first = true;
  vec3 ta = TURN * (uSun.zxy * TILES), sa = TURN * (uSway.zxy * TILES);
  for (int k = 0; k < STEPS && z < end; k++) {
    float least = clamp(z * PACE * (v > 0.35 ? 1.0 : 1.8), 0.28 + 0.22 * min(z / 160.0, 1.0), 2.2) * uRough, spent = float(k) / float(STEPS);
    // a ray that has much dust to cross goes faster in the end: it never stops half way
    least = max(least, smoothstep(0.45, 1.0, spent) * (end - z) / float(STEPS - k));
    vec3 p = uEye + 0.125 * z * r;
    float gap = texture(uNear, (p - NEAR_LO) / NEAR_SIZE).r * NEAR_FAR;
    if (gap > 0.4) {                                     // nothing here
      z += max(8.0 * gap / reach, least);
      if (first) { z += jot * least; first = false; }
      gone = least;
      continue;
    }
    if (first) { first = false; z += jot * least; continue; }                    // neighbours do not start at the same distance
    vec3 cell = cells_AIR(p);
    vec4 blown = texture(uAirA, cell), more = texture(uAirB, cell);
    vec3 air = (blown.rgb * 2.0 - 1.0) * FAST;
    float there = raised(blown.a), thick = there * thickness(p, air), grain = there * coarse(more.r);
    float stride = z >= back ? clamp(0.12 / (thick + 1e-6), least, max(2.6 * least, min(0.02 * z, 5.0) * uRough)) : least;
    thick *= 1.0 - clamp((600.0 - z) / 300.0, 0.0, 1.0) * CLEAR / (thick + CLEAR + 1e-9);
    if (thick < 3e-5 && grain < 1e-5) { z += stride; gone = stride; continue; }
    float body = 0.0, n = MEAN, fine0 = 0.0, fine1 = 0.0, fine = 0.0, deep = DEEP, edge = 0.0, deep0 = 0.0, deep1 = 0.0;
    vec2 last = vec2(0.0);
    vec3 g0 = vec3(0.0), g1 = vec3(0.0);
    if (thick >= 3e-5) {
      vec4 A = texture(uRideA, cell), B = texture(uRideB, cell);
      vec2 torn = (1.0 + A.w * uAge + B.w * uAge * uAge) / DRAWN;
      g0 = TURN * ((p - A.xyz * uAge.x - B.xyz * uAge.x * uAge.x).zxy * TILES + uShift0);
      g1 = TURN * ((p - A.xyz * uAge.y - B.xyz * uAge.y * uAge.y).zxy * TILES + uShift1);
      float q = clamp((450.0 - z) / 300.0, 0.0, 1.0);
      deep = mix(DEEP, DEEP_NEAR, q);
      fine = mix(SMALL, SMALL_NEAR, q) * min(0.30 + thick / 0.09, 1.0);
      deep0 = uWay.x * clamp((7.0 - torn.x) / 3.0, 0.0, 1.0);
      deep1 = uWay.y * clamp((7.0 - torn.y) / 3.0, 0.0, 1.0);
      q = min(1.0 / sqrt(deep0 * deep0 + deep1 * deep1 + 1e-9), 1.8);
      deep0 *= q;
      deep1 *= q;
      last = clamp((3.4 - torn) / 1.4, 0.0, 1.0);
      float tip = z < 260.0 && thick > 0.02 ? TINY * min((260.0 - z) / 120.0, 1.0) * min((thick - 0.02) / 0.20, 1.0) : 0.0;
      if (deep0 > 0.02) {
        n += deep0 * (1.0 - fine) * (fold(g0, last.x) - MEAN);
        fine0 = deep0 * fine * clamp((3.0 - torn.x) / 1.3, 0.0, 1.0);
        if (fine0 > 0.0) n += fine0 * (fold(g0 * 4.7, 1.0) - MEAN);
        q = deep0 * tip * min((2.6 - torn.x) / 1.1, 1.0);
        if (q > 0.0) n += q * (fold(g0 * 21.7, 1.0) - MEAN);
      }
      if (deep1 > 0.02) {
        n += deep1 * (1.0 - fine) * (fold(g1, last.y) - MEAN);
        fine1 = deep1 * fine * clamp((3.0 - torn.y) / 1.3, 0.0, 1.0);
        if (fine1 > 0.0) n += fine1 * (fold(g1 * 4.7, 1.0) - MEAN);
        q = deep1 * tip * min((2.6 - torn.y) / 1.1, 1.0);
        if (q > 0.0) n += q * (fold(g1 * 21.7, 1.0) - MEAN);
      }
      edge = min(uFocal / (SHARP * z), 3.0);
      body = real(n, thick, deep, edge);
    }
    float both = body + grain;
    if (both < 3e-5) {
      if (thick > 0.02) stride = min(stride, max((cutAt(thick, deep) - n) * 3.0, 0.4 * least));
      z += stride;
      gone = stride;
      continue;
    }
    // a fold begins somewhere in this last step: back, to find where
    if (body > grain && gone > 1.3 * least) { back = z; z -= gone - least * (0.05 + 0.95 * jot); gone = 0.0; continue; }
    gone = 0.0;
    stride = thick > 0.02 && v > 0.3 ? min(stride, max(0.15 / max(edge, both), 0.40 * least)) : min(stride, max(0.25 / both, least));
    float seen = v * (1.0 - exp(-both * stride * reach * min(z / CLOSE, 1.0)));
    dark += seen;
    if (dark >= LIT) {                                   // enough since the last time to work out the light again
      dark = 0.0;
      float sun = 0.0, was = 0.0, hollow = 0.0, next = 0.0;
      if (body > 0.0) {
        for (int e = 0; e < 4; e++) {                    // towards the sun: the folds shade each other
          float s = e == 0 ? 2.2 : e == 1 ? 5.5 : e == 2 ? 11.5 : 21.0, q = there * thickness(p + 0.125 * s * uSun, air), m = MEAN;
          if (q > 3e-5) {
            if (deep0 > 0.05) m += deep0 * (fold(g0 + s * 0.125 * ta, last.x) - MEAN);
            if (deep1 > 0.05) m += deep1 * (fold(g1 + s * 0.125 * ta, last.y) - MEAN);
            sun += q * cut(m, q, deep) * (s * 1.27 - was);
          }
          was = s * 1.27;
        }
        was = 0.0;
        for (int e = 0; e < 3; e++) {                    // and towards the sky
          float s = e == 0 ? 2.6 : e == 1 ? 7.5 : 17.0, q = there * thickness(p + 0.125 * s * uSway, air), m = MEAN;
          if (e == 0) next = q * (1.0 - clamp((600.0 - z) / 300.0, 0.0, 1.0) * CLEAR / (q + CLEAR + 1e-9));
          if (q > 3e-5) {
            if (deep0 > 0.05) m += deep0 * (fold(g0 + s * 0.125 * sa, last.x) - MEAN);
            if (deep1 > 0.05) m += deep1 * (fold(g1 + s * 0.125 * sa, last.y) - MEAN);
            hollow += q * cut(m, q, deep) * (s * 1.35 - was);
          }
          was = s * 1.35;
        }
      }
      vec4 L = flatly(uLight, cell), F = body > 0.0 ? flatly(uLight, cells_AIR(p + 0.125 * 26.67 * uSun)) : L;
      float near_ = (LEAST + (1.0 - LEAST) * exp(-HARD * hollow)) * (1.0 + KEEN * (n - 0.6));
#ifdef CREASES
      if (z < 320.0 && fine0 + fine1 > 0.02) {           // close by, the small folds shade each other too
        float crease = 0.0;
        was = 0.0;
        for (int e = 0; e < 3; e++) {
          float s = e == 0 ? 0.55 : e == 1 ? 1.6 : 3.6, q = max(thick + (next - thick) * s / 2.6, 0.0), m = MEAN;
          if (q > 3e-4) {
            vec3 h0 = g0 + s * 0.125 * sa, h1 = g1 + s * 0.125 * sa;
            if (deep0 > 0.05) { m += deep0 * (1.0 - fine) * (fold(h0, last.x) - MEAN); if (fine0 > 0.0) m += fine0 * (fold(h0 * 4.7, 1.0) - MEAN); }
            if (deep1 > 0.05) { m += deep1 * (1.0 - fine) * (fold(h1, last.y) - MEAN); if (fine1 > 0.0) m += fine1 * (fold(h1 * 4.7, 1.0) - MEAN); }
            crease += real(m, q, deep, edge) * (s * 1.35 - was);
          }
          was = s * 1.35;
        }
        near_ *= 1.0 + min((320.0 - z) / 160.0, 1.0) * (1.55 * (0.10 + 0.90 * exp(-CREASED * crease)) - 1.0);
      }
#endif
      vec3 col = mix(SAND, SPICE, more.g);
      vec3 dusty = sent(col, sun + F.x, 1.0 - F.w, glow, 0.10 + near_ * (0.44 * exp(-0.26 * L.y) + 0.66 * exp(-0.36 * L.z)));
      vec3 sandy = grain > 0.0 ? sent(col, L.x, 1.0 - L.w, glow, 0.13 + 0.42 * exp(-0.30 * L.y) + 0.62 * exp(-0.42 * L.z)) : dusty;
      float veil = exp(-0.125 * z * reach / uVisibility);
      l = mix(dusty, sandy, grain / both) * veil + uDusty * (1.0 - veil);
    }
    d += seen * l;
    away += seen * z;
    v -= seen;
    if (v < 0.010) { v = 0.0; break; }
    z += stride;
  }
  gl_FragColor = vec4(d, max(v - 0.006, 0.0) / 0.994);
  oAway = vec4(0.125 * mix(middle, away / max(1.0 - v, 1e-4), smoothstep(0.0, 0.02, 1.0 - v)), min(far, 6e4), 0.0, 1.0);
}`;

/**
 * The rays never start twice from the same place, nor go through the same points: what they saw is added to what the last
 * pictures knew, where the wind has carried it since, as long as the rays around do not say otherwise.
 */
export const steadyFragment = (t: PlumeFile) => /* glsl */ `${precise}
${reading('AIR', t.air.sides)}
varying vec2 vUv;
uniform sampler2D uFresh, uAway, uPast, uBehind;
uniform sampler3D uAirA;
uniform vec3 uEye, uRight, uUp, uBack, uEyeBefore, uRightBefore, uUpBefore, uBackBefore;
uniform vec2 uTan, uTanBefore;
uniform vec4 uPart, uPartBefore;
uniform float uShare;          // of what is new
uniform float uSince;          // seconds since the last picture
uniform bool uLost;            // nothing is known yet
uniform ivec2 uTurn;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy), last = textureSize(uFresh, 0) - 1, j = (i - uTurn + ${EVERY / 2}) / ${EVERY}, n2 = textureSize(uBehind, 0);
  vec2 at = uPart.xy + vUv * uPart.zw, xy = (at * 2.0 - 1.0) * uTan;
  vec3 r = xy.x * uRight + xy.y * uUp - uBack;
  float here = min(-1500.0 * log(max(1.0 - abs(texelFetch(uBehind, min(ivec2(at * vec2(n2)), n2 - 1), 0).a), 1e-5)) / length(r), 6e4);
  vec4 fresh = vec4(0.0), sum = vec4(0.0), square = vec4(0.0);
  float all_ = 0.0, some = 0.0, away = 0.0;
  for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) {
    ivec2 e = clamp(j + ivec2(x, y), ivec2(0), last);
    vec4 c = texelFetch(uFresh, e, 0);
    vec2 a = texelFetch(uAway, e, 0).rg, by = max(1.0 - abs(vec2(e * ${EVERY} + uTurn - i)) / ${num(EVERY)}, 0.0);
    // those that see as far as this one
    float w = 1.0 / (0.02 + abs(a.g - here) / max(min(a.g, here), 1e-3)), q = w * (by.x * by.y + 1e-3);
    sum += w * c;
    square += w * c * c;
    all_ += w;
    fresh += q * c;
    away += q * a.r;
    some += q;
  }
  sum /= all_;
  fresh /= some;
  square = 1.5 * sqrt(max(square / all_ - sum * sum, 0.0)) + 0.004;
  bool own = j * ${EVERY} + uTurn == i && all(lessThanEqual(j, last));
  if (own) fresh = texelFetch(uFresh, j, 0);
  vec3 p = uEye + away / some * r;
  if (in_AIR(p)) p -= (texture(uAirA, cells_AIR(p)).rgb * 2.0 - 1.0) * ${num(t.fast)} * uSince;
  p -= uEyeBefore;
  float z = -dot(p, uBackBefore);
  vec2 q = ((vec2(dot(p, uRightBefore), dot(p, uUpBefore)) / max(z, 1e-3) / uTanBefore * 0.5 + 0.5) - uPartBefore.xy) / uPartBefore.zw;
  bool known = !uLost && z > 0.0 && all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)));
  gl_FragColor = known ? mix(clamp(textureLod(uPast, q, 0.0), sum - square, sum + square), fresh, own ? uShare : 0.12 * uShare) : fresh;
}`;

export const flatVertex = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
export const plumeVertex = /* glsl */ `
uniform vec4 uPart;
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4((uPart.xy + vUv * uPart.zw) * 2.0 - 1.0, 0.0, 1.0);
}`;

/**
 * The dust, laid over the finished desert. It was worked out for fewer points than the picture has: each pixel takes it
 * from those, close by, that see as far as it does. And its own shade on whatever stands under it.
 */
export const plumeFragment = (t: PlumeFile) => /* glsl */ `
${lightPars}
${behindPars}
${flat(t)}
uniform sampler2D uDust;
uniform sampler2D uLight;
uniform vec3 uSun, uEye, uRight, uUp, uBack;            // on the axes of the machine
uniform vec2 uTan;
uniform vec4 uPart;
uniform vec3 uMiddle;          // where the machine is
varying vec2 vUv;
float farAt(vec2 q) { ivec2 n = textureSize(uBehind, 0); return -1500.0 * log(max(1.0 - abs(texelFetch(uBehind, min(ivec2(q * vec2(n)), n - 1), 0).a), 1e-5)); }
void main() {
  vec2 size = vec2(textureSize(uDust, 0)), q = vUv * size - 0.5, i = floor(q), f = q - i;
  float here = farAt(uPart.xy + vUv * uPart.zw), all_ = 0.0;
  vec4 s = vec4(0.0);
  for (int e = 0; e < 4; e++) {
    vec2 a = vec2(e & 1, e >> 1), c = (clamp(i + a, vec2(0.0), size - 1.0) + 0.5) / size;
    float w = (a.x > 0.5 ? f.x : 1.0 - f.x) * (a.y > 0.5 ? f.y : 1.0 - f.y) + 0.02, z = farAt(uPart.xy + c * uPart.zw);
    w /= 1e-3 + abs(z - here) / min(z, here);
    all_ += w;
    s += w * textureLod(uDust, c, 0.0);
  }
  s /= all_;
  // what is left of the sun and of the sky on what stands there
  vec2 xy = ((uPart.xy + vUv * uPart.zw) * 2.0 - 1.0) * uTan;
  vec3 p = uEye + here * normalize(xy.x * uRight + xy.y * uUp - uBack), there = p + 2.75 * uSun;
  float left = 1.0;
  if (in_AIR(there)) left = exp(-0.9 * flatly(uLight, cells_AIR(there)).x);
  p.y = max(p.y, 0.0) + 2.5;
  float over = in_AIR(p) ? 0.45 + 0.55 * exp(-0.35 * flatly(uLight, cells_AIR(p)).y) : 1.0;
  float sun = uDeckAt.z * uSunE.g * uSunDir.y, sky = uSh[0].g + uSh[1].g + 2.0 * uSh[4].g;
  gl_FragColor = vec4(s.rgb, 1.0 - s.a * (sun * left + sky * over) / (sun + sky)) * wallThrough(uMiddle);
}`;
