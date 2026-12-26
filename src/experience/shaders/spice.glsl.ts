// The spice, grain by grain: what production/blender/scripts/build_spice.py makes in Blender, worked out by the graphics
// card (branch blender: exports/spice/spice.js). Ground: millimetres, x east, where the wind goes, y north, z up. World: metres, y up.
import { FACES } from '../spice/grains';

/** Gusts a hand has raised, at once. */
export const PUFFS = 8;
/** The wind is seen so many times slower than it blows. */
export const SLOW = 1 / 20;
/** Fingers that rake the sand; millimetres from one to the next, how wide the furrow of each is, how deep, and the banks it leaves. */
export const HAND = { fingers: 4, apart: 13.5, wide: 5.2, deep: 3.4, bank: 1.5 } as const;

const head = /* glsl */ `precision highp float;
precision highp int;
precision highp sampler2D;
precision highp usampler2D;
precision highp samplerCube;
#define PI 3.14159265
`;

export const flatVertex = /* glsl */ `${head}
in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// lib/rock.py, bit for bit (spice/Vein.ts does the same): what depends on it falls in the same places
const noisePars = /* glsl */ `
float hash(ivec3 q, int s) {
  uint n = uint(q.x) * 374761393u + uint(q.y) * 668265263u + uint(q.z) * 1440662683u + uint(s) * 974634777u;
  n = (n ^ (n >> 13)) * 1274126177u;
  n = (n ^ (n >> 15)) * 2246822519u;
  return float((n ^ (n >> 16)) & 0xFFFFFFu) / 16777216.0;
}
float noise(vec3 p, int s) {
  vec3 f = floor(p), u = p - f;
  ivec3 i = ivec3(f);
  u = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
  vec4 a = vec4(0.0);
  for (int k = 0; k < 4; k++) {
    ivec3 o = i + ivec3(0, k & 1, k >> 1);
    a[k] = mix(hash(o, s), hash(o + ivec3(1, 0, 0), s), u.x);
  }
  return mix(mix(a.x, a.y, u.y), mix(a.z, a.w, u.y), u.z);
}
float fbm(vec2 at, int s, int octaves) {
  vec3 p = vec3(at, 3.7);
  float a = 0.5, t = 0.0, r = 0.0;
  for (int o = 0; o < octaves; o++) {
    r += a * noise(p, s + o);
    t += a;
    p = p * 2.03 + vec3(17.1, 5.3, 9.7);
    a *= 0.5;
  }
  return r / t;
}
float ease(float v, float a, float b) {
  float t = clamp((v - a) / (b - a), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}`;

const ripplePars = /* glsl */ `
uniform sampler2D uFrom;
uniform sampler2D uSwell;
uniform ivec2 uWay;
out vec4 o;
float at(ivec2 q) { return texelFetch(uFrom, (q + 2048) % 1024, 0).r; }`;

/** The simulated ripples, three times over: the swell under them; what is left without it, millimetres; then the side that falls away downwind. */
export const ripplesFragments = {
  swell: /* glsl */ `${head}${ripplePars}
void main() {
  float s = 0.0, w = 0.0;
  for (int i = -56; i <= 56; i++) {
    float g = exp(-0.5 * float(i * i) / 196.0);
    s += g * at(ivec2(gl_FragCoord.xy) + i * uWay);
    w += g;
  }
  o = vec4(s / w);
}`,
  flat: /* glsl */ `${head}${ripplePars}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  o = vec4((at(q) - texelFetch(uSwell, q, 0).r) * 8.6);
}`,
  lee: /* glsl */ `${head}${ripplePars}
void main() {
  ivec2 q = ivec2(gl_FragCoord.xy);
  float s = 0.0, w = 0.0;
  for (int j = -3; j < 4; j++)
    for (int i = -3; i < 4; i++) {
      float g = exp(-0.5 * float(i * i + j * j));
      s += g * (at(q + ivec2(i - 3, j)) - at(q + ivec2(i + 3, j)));
      w += g;
    }
  o = vec4(at(q), s / w / 3.0, 0.0, 1.0);
}`,
};

/** A square of ground: how high it stands, millimetres, and its share of spice (simulate_spice.Ground). */
export const placeFragment = /* glsl */ `${head}
in vec2 vUv;
out vec4 o;
uniform sampler2D uTile;       // the ripples: height, how much they fall away downwind
uniform vec3 uAt;              // middle of the square, its side
uniform vec2 uSpot;            // where in the tile one kneels, points
uniform float uPoint;          // millimetres between two of them
uniform int uSeed;
uniform float uRich;           // how much spice there is around
${noisePars}
// the tile, read as smoothly as Blender does
vec4 cubic(float f) {
  return vec4(((-0.5 * f + 1.0) * f - 0.5) * f, (1.5 * f - 2.5) * f * f + 1.0, ((-1.5 * f + 2.0) * f + 0.5) * f, (0.5 * f - 0.5) * f * f);
}
vec2 ground(vec2 p) {
  vec2 q = vec2(uSpot.x + p.x / uPoint, uSpot.y - p.y / uPoint), i = floor(q), f = q - i, s = vec2(0.0);
  ivec2 n = textureSize(uTile, 0);
  vec4 a = cubic(f.x), b = cubic(f.y);
  for (int r = 0; r < 4; r++)
    for (int c = 0; c < 4; c++) {
      ivec2 k = (ivec2(i) + ivec2(c - 1, r - 1)) % n;
      k += n * ivec2(lessThan(k, ivec2(0)));
      s += a[c] * b[r] * texelFetch(uTile, k, 0).rg;
    }
  return s;
}
float share(vec2 p, vec2 g) {
  int s = uSeed;
  float bend = 420.0 * (fbm(p / 700.0, s + 7, 3) - 0.5), warp = 60.0 * (fbm(p / 110.0, s + 9, 3) - 0.5);
  float ridge = abs(2.0 * fbm(vec2((p.x + bend + warp) / 1500.0, (p.y - bend - warp) / 760.0), s, 2) - 1.0);
  float vein = ease(ridge, 0.42, 0.04) * ease(fbm(p / 900.0, s + 3, 2), 0.30, 0.55);
  // the richest one starts at the spot itself
  float line = 20.0 + 150.0 * (fbm(vec2(p.y / 420.0, 0.0), s + 5, 2) - fbm(vec2(0.0), s + 5, 2)) + 0.05 * p.y;
  float wide = p.y > 0.0 ? 40.0 + 0.13 * p.y : 40.0, off = (p.x - line + 0.9 * warp) / wide;
  float own = exp(-off * off) * ease(p.y + 1.4 * warp, -95.0, -25.0) * ease(p.y, 6000.0, 2500.0);
  vein = max(vein * ease(length(p), 200.0, 900.0), own);
  float thread = fbm(vec2((p.x + 0.4 * warp) / 42.0, (p.y + 0.6 * warp) / 15.0), s + 1, 4), fine = fbm(vec2(p.x / 5.0, p.y / 3.2), s + 2, 2);
  float rest = clamp(0.24 + 0.66 * ease(g.y, -0.05, 0.85) + 0.26 * ease(g.x, 0.2, 2.6), 0.0, 1.0);   // sheltered side, then the brink
  return clamp(0.025 + 0.95 * uRich * vein * rest * (0.42 + 1.15 * (thread - 0.12)) * (0.72 + 0.56 * fine), 0.0, 0.86);
}
void main() {
  vec2 p = uAt.xy + (vUv - 0.5) * uAt.z, g = ground(p);
  o = vec4(g.x, share(p, g), 1.0, 1.0);
}`;

/** What the fingers leave behind them, from one place to the next: how deep, how high the banks, how much of the spice is gone. The most of each stays. */
export const furrowVertex = /* glsl */ `${head}
in vec3 position;
uniform vec3 uAt;
uniform vec4 uStroke;          // from, to
uniform float uAround;         // millimetres around both
out vec2 vP;
void main() {
  vP = mix(min(uStroke.xy, uStroke.zw) - uAround, max(uStroke.xy, uStroke.zw) + uAround, position.xy * 0.5 + 0.5);
  gl_Position = vec4((vP - uAt.xy) / uAt.z * 2.0, 0.0, 1.0);
}`;
export const furrowFragment = /* glsl */ `${head}
in vec2 vP;
out vec4 o;
uniform vec4 uStroke;
uniform vec4 uAcross;          // across the hand, from and to
uniform float uPress;          // 0..1
${noisePars}
void main() {
  float dug = 0.0, bank = 0.0, gone = 0.0;
  float ragged = 0.8 * (noise(vec3(vP / 3.1, 2.0), 11) - 0.5) + 0.5 * (noise(vec3(vP / 1.3, 2.0), 12) - 0.5);
  for (int i = 0; i < ${HAND.fingers}; i++) {
    float k = float(i) - ${((HAND.fingers - 1) / 2).toFixed(1)}, bend = abs(k) - 0.5;
    vec2 a = uStroke.xy + uAcross.xy * k * ${HAND.apart.toFixed(2)}, b = uStroke.zw + uAcross.zw * k * ${HAND.apart.toFixed(2)};
    a -= vec2(-uAcross.y, uAcross.x) * bend * 5.0;       // the fingers in the middle are the longest
    b -= vec2(-uAcross.w, uAcross.z) * bend * 5.0;
    vec2 d = b - a;
    float t = clamp(dot(vP - a, d) / max(dot(d, d), 1e-4), 0.0, 1.0), l = distance(vP, a + t * d) / ${HAND.wide.toFixed(2)} + 0.3 * ragged;
    dug = max(dug, 1.0 - smoothstep(0.25, 1.15, l));
    bank = max(bank, smoothstep(0.7, 1.35, l) * (1.0 - smoothstep(1.35, 2.3, l)));
    gone = max(gone, 1.0 - smoothstep(0.85, 1.45, l));
  }
  o = vec4(dug * uPress, bank * uPress, gone * uPress, 0.0);
}`;

/** The ground as the hand leaves it. */
export const rakedFragment = /* glsl */ `${head}
in vec2 vUv;
out vec4 o;
uniform sampler2D uFrom;
uniform sampler2D uFurrow;
void main() {
  vec4 g = textureLod(uFrom, vUv, 0.0), f = textureLod(uFurrow, vUv, 0.0);
  g.r += ${HAND.bank.toFixed(2)} * f.g * (1.0 - f.r) - ${HAND.deep.toFixed(2)} * f.r;
  g.g = mix(g.g * (1.0 + 0.25 * f.g), 0.02, 0.96 * f.b);
  o = g;
}`;

/** Which of it the sun reaches: a crest of a few millimetres shades the whole hollow behind it. Then how open it is to the sky. */
export const sunnyFragment = /* glsl */ `${head}
in vec2 vUv;
out vec4 o;
uniform sampler2D uFrom;
uniform vec3 uAt, uSun;
uniform vec2 uSpan;            // first step, millimetres, and how much longer each is
void main() {
  vec4 here = textureLod(uFrom, vUv, 0.0);
  vec2 way = normalize(vec2(uSun.x, -uSun.z));
  float tall = -0.4, wide = 0.0, d = uSpan.x;
  for (int i = 0; i < 34; i++) {
    tall = max(tall, (textureLod(uFrom, vUv + way * d / uAt.z, 0.0).r - here.r) / d);
    d *= uSpan.y;
  }
  for (int k = 0; k < 8; k++) {
    float a = float(k) * 0.785398, up = 0.0;
    vec2 w = vec2(cos(a), sin(a));
    for (int i = 0; i < 9; i++) {
      float e = uSpan.x * 2.0 * exp2(0.62 * float(i));
      up = max(up, (textureLod(uFrom, vUv + w * e / uAt.z, 0.0).r - here.r) / e);
    }
    wide += 1.0 - up / sqrt(1.0 + up * up);
  }
  o = vec4(here.rg, smoothstep(-0.030, 0.034, uSun.y / length(uSun.xz) - tall), wide / 8.0);
}`;

/** Light on a grain, whatever draws it. */
const lightPars = /* glsl */ `
uniform vec3 uSun, uSunE;
uniform vec3 uSoft[4];         // what the sky sends to a face: everywhere, then for each axis
uniform vec3 uBed[2];          // what the ground gives back: sand, spice
uniform samplerCube uAround;
vec3 soft(vec3 n) { return max(uSoft[0] + uSoft[1] * n.x + uSoft[2] * n.y + uSoft[3] * n.z, vec3(0.0)); }
vec3 mirror(vec3 d, float rough) { return textureLod(uAround, d, 2.2 + 8.0 * rough).rgb; }
float gloss(float nl, float nv, float nh, float rough) {
  float a = rough * rough, q = a * a, d = nh * nh * (q - 1.0) + 1.0;
  return q / (PI * d * d) * 0.5 / max(nl * sqrt(nv * nv * (1.0 - q) + q) + nv * sqrt(nl * nl * (1.0 - q) + q), 1e-5);
}
vec2 sent(float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
vec3 ramp(float t, vec4 a[6], int n) {
  vec3 c = a[0].rgb;
  for (int i = 1; i < n; i++) c = mix(c, a[i].rgb, clamp((t - a[i - 1].w) / (a[i].w - a[i - 1].w), 0.0, 1.0));
  return c;
}
const vec4 QUARTZ[6] = vec4[6](vec4(0.77, 0.515, 0.240, 0.0), vec4(0.865, 0.665, 0.385, 0.30), vec4(0.925, 0.775, 0.520, 0.64), vec4(0.955, 0.855, 0.670, 0.93), vec4(0.64, 0.34, 0.145, 0.965), vec4(0.12, 0.085, 0.06, 0.992));
const vec4 AMBER[6] = vec4[6](vec4(0.28, 0.078, 0.023, 0.0), vec4(0.53, 0.188, 0.048, 0.28), vec4(0.76, 0.365, 0.097, 0.60), vec4(0.89, 0.565, 0.180, 0.86), vec4(0.95, 0.76, 0.40, 1.0), vec4(1.0));
const vec4 GOLD[6] = vec4[6](vec4(0.42, 0.130, 0.032, 0.0), vec4(0.74, 0.340, 0.095, 0.45), vec4(0.88, 0.520, 0.180, 0.80), vec4(0.94, 0.67, 0.33, 1.0), vec4(1.0), vec4(1.0));
// 0 quartz, 1 amber, 2 a thin scale
vec3 hue(int kind, float tone) { return kind == 0 ? ramp(tone, QUARTZ, 6) : kind == 1 ? ramp(tone, AMBER, 5) : ramp(tone, GOLD, 4); }
float polish(int kind, float tone) {
  float f = fract(tone * 53.0);
  return kind == 0 ? 0.44 : kind == 1 ? mix(0.08, 0.16, f) : mix(0.17, 0.25, f);
}`;

/** One grain of the bed: where it lies, what it is. */
const grainPars = /* glsl */ `
uniform usampler2D uGrains;
uniform sampler2D uMore, uShapes, uNear, uWide;
uniform vec3 uNearAt, uWideAt; // the two squares of ground: middle, side
uniform vec3 uEye;             // millimetres
uniform vec3 uAhead;           // towards the sun on the ground, how steeply it shines
uniform vec4 uBedAs;           // GrainsFile: reach, low, high, radius
uniform float uFar;            // no grain beyond
struct Grain { vec3 at; float r, tone, sun, wide, line, share, facing; int kind, shape; vec4 turn; };
vec4 placeAt(vec2 p) {
  vec2 q = (p - uNearAt.xy) / uNearAt.z;
  return max(abs(q.x), abs(q.y)) < 0.49 ? textureLod(uNear, q + 0.5, 0.0) : textureLod(uWide, (p - uWideAt.xy) / uWideAt.z + 0.5, 0.0);
}
uint stir(uint n) {
  n = n * 747796405u + 2891336453u;
  n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u;
  return (n >> 22u) ^ n;
}
float part(inout uint s) { s = stir(s); return float(s) / 4294967296.0; }
vec4 anySide(inout uint s) {
  float a = part(s), b = 2.0 * PI * part(s), c = 2.0 * PI * part(s);
  return vec4(sqrt(1.0 - a) * vec2(sin(b), cos(b)), sqrt(a) * vec2(sin(c), cos(c)));
}
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
Grain grain(int g, vec2 middle, out bool none) {
  ivec2 at = ivec2(g & 255, g >> 8);
  uvec4 d = texelFetch(uGrains, at, 0);
  vec4 m = texelFetch(uMore, at, 0);
  Grain s;
  vec2 p = middle + (vec2(d.xy) / 65535.0 * 2.0 - 1.0) * uBedAs.x;
  vec4 place = placeAt(p);
  uint seed = uint(g) + stir(uint(int(floor(middle.x / 48.0)) * 73 + int(floor(middle.y / 48.0)) * 9151 + 70000));   // the square repeats, its grains do not
  float r = float(d.w >> 8u) / 255.0 * uBedAs.w, chance = fract(m.x + part(seed)), other = part(seed), which = part(seed);
  bool spice = chance < place.y, thin = other < (spice ? 0.21 : 0.007);
  s.kind = thin ? 2 : spice ? 1 : 0;
  s.shape = thin ? 15 + int(which * 3.999) : spice ? 7 + int(which * 7.999) : int(which * 6.999);
  s.r = r * (thin ? 1.39 : spice ? 1.12 : 0.965) * (1.0 - smoothstep(0.80, 1.0, distance(p, uEye.xy) / uFar));
  none = s.r < 0.01;
  s.at = vec3(p, place.x + mix(uBedAs.y, uBedAs.z, float(d.z) / 65535.0));
  s.tone = part(seed);
  s.turn = anySide(seed);
  float rise = (placeAt(p + uAhead.xy * 1.6).x - place.x) / 1.6;   // a slope that turns its back to a low sun takes next to nothing of it
  s.sun = place.z;
  s.wide = place.w * m.y;
  s.line = m.z * m.z * 2.2 - 0.2 + rise;
  s.share = place.y;
  s.facing = place.z * clamp(1.0 - rise / uAhead.z, 0.0, 2.0);
  return s;
}
vec3 world(vec3 p) { return vec3(p.x, p.z, -p.y) * 0.001; }`;

const seenPars = /* glsl */ `
uniform mat4 viewMatrix, projectionMatrix;
uniform vec3 cameraPosition;
uniform vec3 uOptics;          // opening of the lens, distance of what is sharp, metres; points of the picture one metre away, for a metre`;

/** POINTS: how many a grain has; DOTS: it has none, it is a round point. */
export const bedVertex = /* glsl */ `${head}
in float aId;
in vec4 aBlock;                // where the block lies, which it is
${seenPars}
${grainPars}
out vec3 vPos, vNormal, vOff;
flat out vec4 vGrain;
flat out vec3 vPlace;
flat out int vKind;
float odd(float t, float k) { return fract(t * 1000.0 * k) * 2.0 - 1.0; }
void main() {
  int id = int(aId + 0.5), k = id / POINTS;
  bool none;
  Grain s = grain(int(aBlock.z) * 128 + k, aBlock.xy, none);
  if (none) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
#ifdef DOTS
  vPos = world(s.at);
  vOff = vec3(0.0);
  vNormal = vec3(odd(s.tone, 3.0), odd(s.tone, 5.0), odd(s.tone, 7.0));
#else
  int row = 2 * s.shape;
  vec3 p = texelFetch(uShapes, ivec2(id - k * POINTS, row), 0).xyz, n = texelFetch(uShapes, ivec2(id - k * POINTS, row + 1), 0).xyz;
  vOff = turned(s.turn, p);
  vNormal = turned(s.turn, n);
  vOff = vec3(vOff.x, vOff.z, -vOff.y);
  vNormal = vec3(vNormal.x, vNormal.z, -vNormal.y);
  vPos = world(s.at) + vOff * s.r * 0.001;
#endif
  vKind = s.kind;
  vGrain = vec4(s.tone, s.line, s.wide, s.share);
  vPlace = vec3(s.sun, s.r, s.facing);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
#ifdef DOTS
  gl_PointSize = max(s.r * 0.00208 * uOptics.z / gl_Position.w, 1.0);
#endif
}`;

export const bedFragment = /* glsl */ `${head}
in vec3 vPos, vNormal, vOff;
flat in vec4 vGrain;           // tone, what its neighbours hide, open sky, share of spice around it
flat in vec3 vPlace;           // sun on the ground there, radius, how much that ground faces it
flat in int vKind;
out vec4 o;
uniform vec3 cameraPosition;
uniform float uMost;
${lightPars}
void main() {
  vec3 v = normalize(cameraPosition - vPos), n, off = vOff;
#ifdef DOTS
  vec2 q = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y * 2.0);
  float d = dot(q, q);
  if (d > (vKind == 2 ? 0.55 : 1.0)) discard;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), v)), up = cross(v, side);
  n = normalize(side * q.x + up * q.y + v * sqrt(max(1.0 - d, 0.0)));
  off = n;
  if (vKind > 0) n = normalize(mix(n, normalize(vNormal + 0.001), vKind == 2 ? 0.95 : 0.45));
  if (dot(n, v) < 0.0) n = -n;
#else
  n = vKind == 0 ? normalize(vNormal) : normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (dot(n, v) < 0.0) n = vKind == 0 ? normalize(n - 1.02 * dot(n, v) * v) : -n;
#endif
  float tone = vGrain.x, nl = dot(n, uSun), nv = max(dot(n, v), 0.06), flat_ = length(uSun.xz), rough = polish(vKind, tone);
  // the neighbours hide the sun from its foot, not from its head: they are about two radii away
  float high = uSun.y / flat_, near_ = (2.0 * vGrain.y - off.y) / max(2.0 - dot(off.xz, uSun.xz / flat_), 0.6);
  float lit = vPlace.x * smoothstep(-0.10, 0.10, high - near_), some = vPlace.x * clamp(0.55 + 0.9 * (high - vGrain.y), 0.0, 1.0);
  float open_ = clamp(vGrain.z * (0.56 + 0.54 * off.y), 0.0, 1.0);
  vec3 rho = hue(vKind, tone), sunE = uSunE * lit, c;
  vec3 bed = mix(uBed[0], uBed[1], vGrain.w) * (0.30 + 0.70 * vPlace.z), around = soft(n) * open_ + bed * (1.0 - open_) * (0.08 + 0.26 * vGrain.z);
  float ahead = max(-dot(v, uSun), 0.0);
  vec3 h = normalize(uSun + v);
  float shine = nl > 0.0 ? gloss(nl, nv, max(dot(n, h), 0.0), rough) * nl : 0.0, f5 = pow(1.0 - max(dot(v, h), 0.0), 5.0);
  vec2 env = sent(rough, nv);
  vec3 back = reflect(-v, n), seen = mix(bed / PI * 0.3, mirror(vec3(back.x, max(back.y, 0.0), back.z), rough), smoothstep(-0.15, 0.35, back.y) * open_);
  if (vKind == 0) {
    // quartz frosted by the wind: a shell that lets 0.42 of the light in, and out again; one in ten is clear
    vec3 through = 0.1764 * rho * rho / (1.0 - 0.58 * rho);
    vec3 again = around * rho * 0.9;                     // what comes from its neighbours has their colour
    c = (0.62 * rho * (sunE * max(nl, 0.0) + again) + through * (uSunE * vec3(0.27, 0.23, 0.17) * some + again)) / PI;
    if (fract(tone * 37.0) < 0.10) c = mix(c, vec3(1.0, 0.90, 0.72) * (uSunE * some * 0.10 * pow(ahead, 10.0) + (around + bed * 0.2) / PI), 0.75);
    c += sunE * shine * 0.7 * (0.044 + 0.956 * f5) + 0.35 * seen * rho * (0.044 * env.x + env.y);
  } else if (vKind == 1) {
    // amber: part of what one sees is what lies behind it
    float clear_ = mix(0.25, 0.70, tone);
    rho *= vec3(1.12, 0.78, 0.55);
    c = 1.2 * rho / PI * (1.0 - clear_) * (sunE * max(nl, 0.0) + around) + rho * clear_ * (around * 0.42 / PI + uSunE * some * 0.05 * (pow(ahead, 10.0) + pow(ahead, 3.0)));
    c += vec3(1.0, 0.80, 0.55) * (sunE * shine * (0.047 + 0.953 * f5) + 0.6 * seen * (0.047 * env.x + env.y));
  } else {
    // a scale: a small mirror, thin enough to glow
    rho *= vec3(1.08, 0.84, 0.66);
    c = rho / PI * (0.25 * 0.82 * (sunE * max(nl, 0.0) + around) + 0.18 * (sunE * max(-nl, 0.0) + around));
    c += 0.82 * (0.01 + 0.75 * rho) * (sunE * shine + seen * (env.x + env.y));
  }
  o = vec4(min(c, vec3(uMost)), 1.0);
}`;

/** The ground under the grains and, farther away, the ground without them (lib/spice_shader.py, Spice_Ground). */
export const landVertex = /* glsl */ `${head}
in vec2 aRing;                 // millimetres from the eye, radians
${seenPars}
${grainPars}
out vec3 vPos;
out vec2 vP;
out float vUnder;
void main() {
  vP = uEye.xy + aRing.x * vec2(cos(aRing.y), sin(aRing.y));
  float near_ = clamp((2600.0 - aRing.x) / 1400.0, 0.0, 1.0);
  vUnder = 1.0 - smoothstep(0.80, 0.97, aRing.x / uFar);
  float h = placeAt(vP).x * near_ * near_ * (3.0 - 2.0 * near_) + mix(0.9, -0.15, vUnder);
  vPos = world(vec3(vP, h));
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
}`;
export const landFragment = /* glsl */ `${head}
in vec3 vPos;
in vec2 vP;
in float vUnder;
out vec4 o;
uniform vec3 cameraPosition;
uniform float uPoint;
uniform vec2 uSpot;
uniform sampler2D uTile;
${grainPars}
${lightPars}
${noisePars}
float eonOf(float c) {
  float s = sqrt(1.0 - c * c), a = acos(c);
  return 0.2472 * (PI + s * (a - 0.6666667 - s * c) + 0.6666667 * s / max(c, 0.01) * (1.0 - s * s * s));
}
const vec3 SAND = vec3(0.655, 0.395, 0.190), SPICE = vec3(0.355, 0.142, 0.040);   // many grains together, measured on them
void main() {
  vec3 to = cameraPosition - vPos, v = normalize(to);
  float r = distance(vP, uEye.xy);
  vec4 place = placeAt(vP);
  float d = r < 0.45 * uNearAt.z ? 1.3 : 6.0, beyond = smoothstep(0.40, 0.48, max(abs(vP.x - uWideAt.x), abs(vP.y - uWideAt.y)) / uWideAt.z);
  vec2 slope = vec2(placeAt(vP - vec2(d, 0.0)).x - placeAt(vP + vec2(d, 0.0)).x, placeAt(vP - vec2(0.0, d)).x - placeAt(vP + vec2(0.0, d)).x) / (2.0 * d);
  if (beyond > 0.0) {
    vec2 q = vec2(uSpot.x + vP.x / uPoint, uSpot.y - vP.y / uPoint) / 1024.0, e = vec2(2.0 / 1024.0, 0.0);
    vec2 far = vec2(texture(uTile, q - e.xy).x - texture(uTile, q + e.xy).x, texture(uTile, q + e.yx).x - texture(uTile, q - e.yx).x) / (4.0 * uPoint);
    slope = mix(slope, far * smoothstep(90000.0, 20000.0, r), beyond);
  }
  vec3 n = normalize(vec3(slope.x, 1.0, -slope.y));
  float share = mix(place.y, 0.10, beyond), sunny = mix(place.z, 0.9, beyond), wide = length(fwidth(vP));
  float speck = mix(0.5, 0.65 * noise(vec3(vP * 2.3, 1.0), 3) + 0.35 * noise(vec3(vP * 4.7, 5.0), 4), clamp(1.4 - wide * 1.6, 0.0, 1.0));
  vec3 rho = mix(mix(SAND, vec3(0.545, 0.338, 0.172), smoothstep(1500.0, 60000.0, r)), SPICE, share);
  rho *= mix(0.72, 1.28, smoothstep(0.2, 0.8, speck)) * mix(1.0, 0.68, smoothstep(-0.3, 0.9, dot(v, uSun)));
  float nl = max(dot(n, uSun), 0.0), nv = max(dot(n, v), 0.02), t = dot(uSun, v) - nl * nv;
  if (t > 0.0) t /= max(nl, nv);
  vec3 h = normalize(uSun + v);
  vec3 c = rho * (uSunE * nl * sunny * ((1.0 + t) * 0.2472 + 1.56 * rho / (1.0 - 0.167 * rho) * (1.0 - eonOf(nl)) * (1.0 - eonOf(nv))) + soft(n) * mix(place.w, 1.0, beyond) / PI);
  c += uSunE * nl * sunny * gloss(max(nl, 0.02), nv, max(dot(n, h), 0.0), 0.92) * (0.008 + 0.992 * pow(1.0 - max(dot(v, h), 0.0), 5.0));
  c *= mix(1.0, 0.09, vUnder);                             // what one sees between the grains is deep in the shade
  o = vec4(c, 1.0);
}`;

/** The sky, and the country that is out of focus behind it all. */
export const beyondVertex = /* glsl */ `${head}
in vec3 position;
uniform mat4 projectionMatrixInverse_, cameraWorld;
out vec3 vDir;
void main() {
  vec4 p = projectionMatrixInverse_ * vec4(position.xy, 1.0, 1.0);
  vDir = mat3(cameraWorld) * (p.xyz / p.w);
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}`;
export const beyondFragment = /* glsl */ `${head}
in vec3 vDir;
out vec4 o;
uniform samplerCube uAround;
void main() { o = vec4(textureLod(uAround, normalize(vDir), 1.5).rgb, 1.0); }`;

const airPars = /* glsl */ `
uniform vec2 uSize, uClip;
uniform sampler2D uDepth;
float metres(float z) { return uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); }
float blurred(float d) { return 0.5 * uOptics.x * abs(d - uOptics.y) / (d * uOptics.y) * uOptics.z; }`;

const puffPars = /* glsl */ `
uniform float uTime, uNow, uWind;      // of the wind, slowed down; of the visitor; how hard it blows
uniform vec4 uPuff[${PUFFS}];          // where a hand raised a gust, when, how strong
uniform vec4 uPuffWay[${PUFFS}];`;

/** The grains in the air: where simulate_spice.flown puts them at any instant, drawn as wide as they are blurred. */
export const airVertex = /* glsl */ `${head}
in float aId;
in vec4 aStart, aSpeed, aLife, aLook;
${seenPars}
uniform float uBox;            // the hops repeat over so many millimetres
${airPars}
${puffPars}
${grainPars}
${lightPars}
out vec2 vAt;
flat out vec4 vColour;
flat out vec3 vShape;          // half the length of its trace, how wide it is, 1: too blurred to be cut by what is before it
flat out float vDepth;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  float life = aStart.w, breeze = aSpeed.w, drag = aLife.y, weight = aLife.z, t;
  bool thrown = aLook.w >= 0.0;
  vec3 leave = aSpeed.xyz;
  vec2 begin;
  if (thrown) {
    vec4 puff = uPuff[int(aLook.w)], way = uPuffWay[int(aLook.w)];
    float age = uNow - puff.z;
    if (puff.w <= 0.0 || age < 0.0) return;
    t = age * ${(SLOW * 1.25).toFixed(4)} - aLife.x;
    if (t < 0.0 || t > life) return;
    begin = puff.xy + aStart.xy * 9.0 + way.xy * aStart.z * 14.0;
    leave *= 0.45 + 0.75 * puff.w;
    leave.xy += way.xy * (0.35 + 0.4 * puff.w);
  } else {
    float turn = uTime / aLife.x + aStart.z, round_ = floor(turn);
    t = (turn - round_) * aLife.x;
    if (t > life) return;
    uint s = uint(round_) * 7919u + uint(gl_InstanceID) * 104729u;
    begin = fract(aStart.xy + vec2(part(s), part(s)));
    begin = uEye.xy + uBox * (fract(begin - uEye.xy / uBox) - 0.5);
  }
  vec4 place = placeAt(begin);
  float k = 1000.0 * drag * (1.0 - exp(-t / drag)), fall = 9.81 * drag * weight, w = thrown ? 0.35 : uWind;
  vec3 p = vec3(begin, place.x + 0.9 + aLook.z) + vec3(1000.0 * breeze * w * t + (leave.x - breeze * w) * k, leave.y * k, (leave.z + fall) * k - 1000.0 * fall * t);
  float decay = exp(-t / drag);
  vec3 speed = vec3(breeze * w + (leave.x - breeze * w) * decay, leave.y * decay, (leave.z + fall) * decay - fall) * ${(SLOW * 1000).toFixed(1)};   // millimetres for a second of the visitor's
  if (!thrown)
    for (int i = 0; i < ${PUFFS}; i++)
      if (uPuff[i].w > 0.0) {
        float age = uNow - uPuff[i].z;
        vec2 d = p.xy - uPuff[i].xy - uPuffWay[i].xy * 20.0 * age;
        float g = uPuff[i].w * exp(-dot(d, d) / 700.0) * (1.0 - exp(-5.0 * age)) * exp(-0.7 * age);
        p += vec3(uPuffWay[i].xy * 26.0 + normalize(d + 0.01) * 12.0, 16.0) * g;
      }
  float a = t / life, size = aLook.y * smoothstep(0.0, aLife.w, min(a, 1.0 - a));
  if (size <= 0.004) return;
  int family = int(aLook.x + 0.5);
  uint s = uint(gl_InstanceID) * 2654435761u;
  float tone = part(s);
  vec3 mid = world(p), v = normalize(cameraPosition - mid);
  vec4 c0 = projectionMatrix * viewMatrix * vec4(mid, 1.0), c1 = projectionMatrix * viewMatrix * vec4(mid + world(speed) / 96.0, 1.0);
  if (c0.w < 0.004) return;
  // the shutter stays open for a 48th of a second
  vec2 go = (c1.xy / c1.w - c0.xy / c0.w) * 0.5 * uSize;
  float r = size * 0.001 * uOptics.z / c0.w, blur = blurred(c0.w), wide = max(r + blur, 0.75), long_ = min(length(go), 90.0);
  vec2 dir = long_ > 0.01 ? go / length(go) : vec2(1.0, 0.0), q = vec2(int(aId) == 1 || int(aId) == 2 ? 1.0 : -1.0, aId > 1.5 ? 1.0 : -1.0);
  vec2 at = q * (vec2(long_, 0.0) + wide + 1.0);
  float cover = min(r * r / (wide * (wide + 1.27 * long_)), 1.0), ahead = max(-dot(v, uSun), 0.0);
  if (cover < 0.0015 && family < 2) return;
  // tumbling: a scale flashes when it passes the right way
  float spin = uNow * 13.8 * (part(s) * 2.0 - 1.0) + 2.0 * PI * part(s);
  vec4 side = anySide(s);
  vec3 n = turned(side, vec3(cos(spin), 0.0, sin(spin))), h = normalize(uSun + v);
  if (dot(n, h) < 0.0) n = -n;
  vec3 rho = hue(family, tone), lit = uSunE * mix(1.0, place.z, exp(-max(p.z - place.x, 0.0) / 6.0));
  float nl = max(dot(n, uSun), 0.0), nv = max(dot(n, v), 0.08);
  vec3 body = rho / PI * (family == 0 ? 0.9 : 0.42) * (lit * (0.10 + 0.50 * nl + 0.3 * pow(ahead, 3.0)) + soft(v) * 0.8);
  vec3 flash = family > 0 ? (family == 2 ? 0.8 * rho : vec3(0.05, 0.04, 0.028)) * lit * gloss(nl, nv, max(dot(n, h), 0.0), 0.20) * nl * nv * 0.5 : vec3(0.0);
  float there = metres(textureLod(uDepth, clamp(c0.xy / c0.w * 0.5 + 0.5, 0.0, 1.0), 0.0).r);
  if (blur > 4.0 && there < c0.w - 0.0006) return;
  cover *= 1.0 - smoothstep(40.0, 90.0, wide);
  if (thrown) {
    body *= 1.6;
    flash *= 2.5;
  }
  vColour = vec4((body + flash) * cover, cover);
  vShape = vec3(long_, wide, smoothstep(1.5, 4.0, blur));
  vAt = at;
  vDepth = c0.w;
  gl_Position = vec4(c0.xy + (dir * at.x + vec2(-dir.y, dir.x) * at.y) / uSize * 2.0 * c0.w, c0.z, c0.w);
}`;
export const airFragment = /* glsl */ `${head}
in vec2 vAt;
flat in vec4 vColour;
flat in vec3 vShape;
flat in float vDepth;
out vec4 o;
uniform vec3 uOptics;
${airPars}
void main() {
  float d = length(vec2(max(abs(vAt.x) - vShape.x, 0.0), vAt.y)), a = clamp(vShape.y - d + 0.5, 0.0, 1.0);
  if (a <= 0.0) discard;
  a *= max(vShape.z, smoothstep(-0.0012, 0.0002, metres(textureLod(uDepth, gl_FragCoord.xy / uSize, 0.0).r) - vDepth));
  o = vColour * a;
}`;

/** Faces that send the sun straight to the eye: out of focus they are discs of light. */
export const glintVertex = /* glsl */ `${head}
in float aId;
in vec4 aBlock;
${seenPars}
uniform sampler2D uFaces;
${airPars}
${grainPars}
${lightPars}
const float WIDEST = 200.0;    // points
flat out vec4 vColour;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  gl_PointSize = 1.0;
  vColour = vec4(0.0);
  bool none;
  Grain s = grain(int(aBlock.z) * 128 + int(aId), aBlock.xy, none);
  if (none || s.kind == 0 || s.sun < 0.02 || uSunE.r <= 0.0) return;
  vec3 mid = world(s.at), v = normalize(cameraPosition - mid), h = normalize(uSun + v), rho = hue(s.kind, s.tone);
  float rough = polish(s.kind, s.tone), vh = max(dot(v, h), 0.0), sum = 0.0, best = 0.0;
  vec3 b = turned(vec4(-s.turn.xyz, s.turn.w), vec3(h.x, -h.z, h.y)), off = vec3(0.0);
  for (int i = 0; i < ${FACES}; i++) {
    vec4 f = texelFetch(uFaces, ivec2(i, s.shape), 0);
    float nh = dot(f.xyz, b);
    if (nh < 0.90 || f.w <= 0.0) continue;
    vec3 n = turned(s.turn, f.xyz);
    n = vec3(n.x, n.z, -n.y);
    float nl = dot(n, uSun), nv = dot(n, v);
    if (nl <= 0.0 || nv <= 0.0) continue;
    float lit = smoothstep(-0.10, 0.10, uSun.y / length(uSun.xz) - (2.0 * s.line - 0.7 * n.y) / max(2.0 - 0.7 * dot(n.xz, normalize(uSun.xz)), 0.6));
    float g = gloss(nl, nv, nh, rough) * nl * nv * f.w * lit;
    sum += g;
    if (g > best) { best = g; off = n; }
  }
  if (best <= 0.0) return;
  vec3 light = sum * uSunE * s.sun * (s.kind == 2 ? 0.8 * rho : vec3(1.0, 0.80, 0.55) * (0.047 + 0.953 * pow(1.0 - vh, 5.0)));   // times the area it is seen under, in squares of its radius
  vec4 c = projectionMatrix * viewMatrix * vec4(mid + off * s.r * 0.0008, 1.0);
  if (c.w < 0.004) return;
  float r = s.r * 0.001 * uOptics.z / c.w, blur = blurred(c.w), wide = max(sqrt(blur * blur + 0.3 * r * r), 0.7);
  vec3 radiance = light * r * r / (PI * wide * wide) * smoothstep(0.8, 2.2, blur / max(r, 0.5) + 0.35 * blur);
  float strong = max(radiance.r, radiance.g);
  if (strong < 1.2) return;                             // too faint, it would only be a stain
  radiance *= smoothstep(1.2, 6.0, strong) * min(1.0, 40.0 / strong);
  vec2 at = c.xy / c.w * 0.5 + 0.5;
  if (any(lessThan(at, vec2(-0.1))) || any(greaterThan(at, vec2(1.1)))) return;
  if (metres(textureLod(uDepth, clamp(at, 0.0, 1.0), 0.0).r) < c.w - s.r * 0.0004) return;
  vColour = vec4(radiance, wide);
  gl_PointSize = min(2.0 * wide + 2.0, WIDEST);
  gl_Position = c;
}`;
export const glintFragment = /* glsl */ `${head}
flat in vec4 vColour;
out vec4 o;
void main() {
  // seven blades, as the camera in Blender
  vec2 q = (gl_PointCoord - 0.5) * (2.0 * vColour.w + 2.0);
  float d = length(q), a = mod(atan(q.y, q.x) + 0.3, 0.8975979) - 0.4487990;
  float edge = vColour.w * mix(1.0, 0.92 / cos(a), smoothstep(3.0, 9.0, vColour.w)), k = clamp(edge - d + 0.5, 0.0, 1.0);
  if (k <= 0.0) discard;
  o = vec4(vColour.rgb * k * (0.86 + 0.22 * smoothstep(0.4, 1.0, d / edge)), 0.0);
}`;

/** The finest powder, carried just above the ground in threads along the wind (lib/spice_shader.veil), walked through in STEPS. */
export const powderFragment = /* glsl */ `${head}
precision highp sampler3D;
in vec2 vUv;
out vec4 o;
uniform sampler3D uCloud;
uniform sampler2D uDepth;
uniform vec3 uEye, uSun, uSunE;
uniform vec3 uSoft[4];
uniform mat4 uBack;            // from the picture to the ways one looks
uniform float uPowder;
${puffPars}
void main() {
  vec4 a = uBack * vec4(vUv * 2.0 - 1.0, 1.0, 1.0), e = uBack * vec4(vUv * 2.0 - 1.0, textureLod(uDepth, vUv, 0.0).r * 2.0 - 1.0, 1.0);
  vec3 d = normalize(a.xyz / a.w), way = vec3(d.x, -d.z, d.y);
  float far = length(e.xyz / e.w) * 1000.0, top = 52.0, from = 6.0, to = min(far, 520.0);
  if (uEye.z > top) from = max(from, (top - uEye.z) / min(way.z, -1e-4));
  else if (way.z > 0.0) to = min(to, (top - uEye.z) / way.z);
  o = vec4(0.0, 0.0, 0.0, 1.0);
  if (to <= from) return;
  float phase = 0.6156 / (12.566 * pow(1.3844 - 1.24 * dot(d, uSun), 1.5)), dt = (to - from) / float(STEPS);
  vec3 lit = uSunE * phase + max(uSoft[0], vec3(0.0)) / PI;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = uEye + way * (from + (float(i) + 0.5) * dt);
    float x = p.x - uTime * 1300.0;
    vec3 q = vec3(x / 85.0, p.y / 17.0, p.z / 13.0 + uTime * 9.0) / 32.0;
    float fine = 0.53 * textureLod(uCloud, q, 0.0).r + 0.27 * textureLod(uCloud, q * 2.0 + 0.31, 0.0).r + 0.20 * textureLod(uCloud, q * 4.0 + 0.67, 0.0).r;
    float gust = textureLod(uCloud, vec3(x / 340.0, p.y / 160.0, p.z / 300.0 + uTime * 3.0) / 32.0 + 0.5, 0.0).r;
    float k = smoothstep(0.44, 0.74, fine) * smoothstep(0.36, 0.64, gust) * exp(-max(p.z, 0.0) / 8.5) * 0.019 * uPowder * uWind * (1.0 - smoothstep(300.0, 520.0, from + float(i) * dt));
    for (int j = 0; j < ${PUFFS}; j++)
      if (uPuff[j].w > 0.0) {
        // what a hand has raised: it swells, rises and goes with the wind
        float age = uNow - uPuff[j].z, R = 9.0 + 24.0 * (1.0 - exp(-1.6 * age));
        vec3 c = vec3((p.xy - uPuff[j].xy - uPuffWay[j].xy * 30.0 * (1.0 - exp(-1.5 * age)) - vec2(26.0 * uWind * age, 0.0)) / R, (p.z - 3.0 - 13.0 * (1.0 - exp(-1.3 * age))) / (0.62 * R));
        k += uPuff[j].w * 0.012 * exp(-dot(c, c)) * (1.0 - exp(-9.0 * age)) * exp(-1.15 * age) * (0.25 + 1.5 * smoothstep(0.36, 0.66, fine));
      }
    float t = exp(-k * smoothstep(52.0, 34.0, p.z) * dt);
    o.rgb += lit * vec3(0.98, 0.64, 0.30) * (1.0 - t) * o.a;
    o.a *= t;
  }
}`;
