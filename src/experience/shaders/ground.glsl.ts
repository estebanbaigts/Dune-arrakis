import { EVEN, REACH } from '../world/Whirl';
import { sietchWind } from './sietch.glsl';

// The ground of the open world: heights read in two pictures of whole numbers,
// the erg and the country around it (world/Ground.ts).

export const slopesFragment = /* glsl */ `
precision highp float;
precision highp usampler2D;
uniform highp usampler2D uFrom;
uniform float uScale;          // rise per metre for one step of height between two columns, weights included
float at(int i, int j) { return float(texelFetch(uFrom, clamp(ivec2(gl_FragCoord.xy) + ivec2(i, j), ivec2(0), textureSize(uFrom, 0) - 1), 0).r); }
void main() {
  float a = at(-1, 1), b = at(0, 1), c = at(1, 1), d = at(-1, 0), f = at(1, 0), g = at(-1, -1), h = at(0, -1), i = at(1, -1);
  gl_FragColor = vec4((c + 2.0 * f + i - a - 2.0 * d - g) * uScale, (a + 2.0 * b + c - g - 2.0 * h - i) * uScale, 0.0, 1.0);
}`;

/** Metres from one ring of the Gouffre to the next. */
export const RINGS = 95;
/** The picture of the sand it moved dies away between these shares of its side, from its middle. */
export const KEPT = [0.46, 0.496] as const;

/**
 * The sand the Gouffre turns (world/Whirl.ts; sand.js of the branch blender): a funnel whose relief slides round and round, what
 * its shell and its arms push up, and no dunes left around it. Its pictures are the last two of uRipples.
 */
const whirlPars = /* glsl */ `
uniform sampler2DArray uRipples;
uniform vec4 uWhirlAt;         // its middle (east, south); cosine and sine of how it is turned
uniform vec4 uWhirlAs;         // second of what it does; 1 while there is anything to see; how high its plain is; how much of the dunes is gone
uniform vec4 uFunnel;          // how far its edge is, how steep it is, how far the sand has turned, how strong its traces are
uniform vec4 uPushed;          // the sand in front of the shell: how far from the middle, how high; how much of the last bank, of those of the arms
const vec3 WHIRL = vec3(0.10, 2.2, 1.6), BANKS = vec3(1.4, 1.4, 130.0);   // what one stands for in its pictures
const float KAPPA = 2.0, EDGE = 60.0, FROM = -1.2, LOGS = 5.12;
vec4 grade = vec4(8.0, 0.0, 0.0, 8.0);                 // what is drawn at once of the ground, two sides of it, metres (east, south)
float fresh_ = 0.0;                                    // 0..1: how much of the sand it pushed up lies there
bool coarse_ = false;                                  // its shape is enough, without what turns on it
vec2 ofWhirl(vec2 q) { return vec2(uWhirlAt.z * q.x - uWhirlAt.w * q.y, uWhirlAt.w * q.x + uWhirlAt.z * q.y); }   // to its left, ahead of it
bool whirling(vec2 xz) { return uWhirlAs.y > 0.0 && distance(xz, uWhirlAt.xy) < ${REACH}.0; }
// how much of the dunes is gone there, and how that grows to the east and to the south
vec3 evenAt(vec2 xz) {
  vec2 q = xz - uWhirlAt.xy;
  float r = max(length(q), 1.0), t = clamp((r - ${EVEN[0]}.0) / ${EVEN[1] - EVEN[0]}.0, 0.0, 1.0);
  return uWhirlAs.w * vec3(1.0 - t * t * (3.0 - 2.0 * t), q / r * -6.0 * t * (1.0 - t) / ${EVEN[1] - EVEN[0]}.0);
}
float turningAt(float r) { return uFunnel.w * smoothstep(1.02, 0.80, r / uFunnel.x) * smoothstep(0.0, 90.0, r); }
vec2 onWhirl(vec2 p, float r) { return vec2((atan(p.x, p.y) - uFunnel.z) / 6.2831853, (log(r / 100.0) + uFunnel.z / KAPPA - FROM) / LOGS); }
// metres to its left and ahead of it. How high, how steep to the east and to the north, how fresh the sand is there, 0..1
vec4 whirlAt(vec2 xz) {
  vec2 p = ofWhirl(xz - uWhirlAt.xy);
  float r = max(length(p), 6.0), x = (uFunnel.x - r) / EDGE;
  vec2 away = p / r, beside = vec2(away.y, -away.x);
  float h = -uFunnel.y * EDGE * (x < -1.0 ? 0.0 : x < 1.0 ? 0.25 * (x + 1.0) * (x + 1.0) : x);
  vec2 lean = away * uFunnel.y * clamp(0.5 * (x + 1.0), 0.0, 1.0);
  // the relief of what turns, drawn once on (angle, logarithm of the distance): it only slides there
  float w = coarse_ ? 0.0 : turningAt(r);
  if (w > 0.0) {
    vec2 a = ofWhirl(grade.xy), b = ofWhirl(grade.zw), k = vec2(1.0 / 6.2831853, 1.0 / LOGS) / r;
    vec3 t = (textureGrad(uRipples, vec3(onWhirl(p, r), 3.0), vec2(dot(a, beside), dot(a, away)) * k, vec2(dot(b, beside), dot(b, away)) * k).rgb - 0.5) * WHIRL;
    h += w * t.x * r;
    lean += w * (away * t.y + beside * t.z);
  }
  // what its shell pushes up in front of it as it comes out
  float fresh = 0.0;
  if (uPushed.y > 0.5) {
    float lobe = coarse_ ? 1.0 : 0.6 + 0.8 * textureLod(uRipples, vec3(atan(p.x, p.y) / 6.2831853, 0.5, 3.0), 6.0).x;
    float c = uPushed.y * lobe - 0.62 * max(r - uPushed.x, 0.0), s = sqrt(c * c + 60.0), up = 0.5 * (c + s) - 0.45;
    if (up > 0.0) { h += up; lean -= away * 0.31 * (1.0 + c / s) * step(uPushed.x, r); fresh = up; }
  }
  // and what is left round it, then round each arm once it has fallen
  vec2 at = p / 2640.0 + 0.5;
  if (uPushed.z + uPushed.w > 0.0 && all(greaterThan(at, vec2(0.002))) && all(lessThan(at, vec2(0.998)))) {
    float fell = 18.0 + 5.0 * textureLod(uRipples, vec3(0.5 * at + vec2(0.0, 0.5), 4.0), 0.0).r;
    for (int i = 0; i < 2; i++) {
      float much = i == 0 ? uPushed.z : uPushed.w * smoothstep(-0.3, 0.7, uWhirlAs.x - fell);
      if (much <= 0.0) continue;
      vec3 b = textureLod(uRipples, vec3(0.5 * at + vec2(0.5 * float(i), 0.0), 4.0), 0.0).rgb;
      b = vec3((b.rg - 0.5) * BANKS.xy, b.b * BANKS.z) * much;
      float all_ = b.z + (1.0 - much) * h, mine = smoothstep(-0.6, 0.6, all_ - h) * smoothstep(0.05, 0.6, b.z);
      h = mix(h, all_, mine);
      lean = mix(lean, b.xy + (1.0 - much) * lean, mine);
      fresh = max(fresh, b.z);
    }
  }
  return vec4(h, uWhirlAt.z * lean.x + uWhirlAt.w * lean.y, uWhirlAt.w * lean.x - uWhirlAt.z * lean.y, smoothstep(0.5, 9.0, fresh));
}
// how much the sand turns there, 0..1: nothing the wind made is left of it
float turned_(vec2 xz) { return uWhirlAs.y > 0.0 ? turningAt(max(distance(xz, uWhirlAt.xy), 6.0)) : 0.0; }
`;

/** The sand that something moves from below (world/Heave.ts): a swelling on its way, and what it leaves behind. */
export const heavePars = /* glsl */ `
${whirlPars}
uniform sampler2D uTracks;     // metres added, rise per metre east and north, share of it that was stirred
uniform vec4 uTracksAt;        // middle (east, south), one over its side, how much of it the wind has left
uniform vec4 uSwell;           // crest of the swelling (east, south), the way it goes
uniform vec4 uSwellAs;         // how high, how far it reaches ahead, behind and aside, metres
uniform vec2 uSwellMore;       // how much of the tracks that lie ahead of its crest is still to come; its rings, metres
bool heaving() { return uTracksAt.w > 0.0 || uSwellAs.x != 0.0 || uWhirlAs.y > 0.0; }
vec2 tracksAt(vec2 xz) { return vec2(xz.x, -xz.y) * uTracksAt.z; }   // it is the same again and again: see below
// the same four numbers with everything counted. left: what the picture says there
vec4 heaved(vec2 xz, vec4 left) {
  vec2 q = xz - uSwell.xy, way = uSwell.zw, side = vec2(-way.y, way.x);
  float along = dot(q, way);
  vec2 off = abs(xz - uTracksAt.xy) * uTracksAt.z;
  vec4 h = left * uTracksAt.w * (1.0 - smoothstep(${KEPT[0]}, ${KEPT[1]}, max(off.x, off.y)));
  if (uSwellMore.x > 0.0) {
    float t = clamp(1.0 + along / 200.0, 0.0, 1.0), k = 1.0 - uSwellMore.x * t * t * (3.0 - 2.0 * t);
    h.yz = h.yz * k - h.x * uSwellMore.x * 6.0 * t * (1.0 - t) / 200.0 * vec2(way.x, -way.y);
    h.xw *= k;
  }
  if (uSwellAs.x != 0.0) {
    float far = along > 0.0 ? uSwellAs.y : -uSwellAs.z, across = dot(q, side) / uSwellAs.w;
    float f = clamp(1.0 - along / far, 0.0, 1.0), c = max(1.0 - across * across, 0.0), a = f * f * (3.0 - 2.0 * f);
    vec2 g = -6.0 * f * (1.0 - f) / far * c * c * way - 4.0 * a * c * across / uSwellAs.w * side;
    h.x += uSwellAs.x * a * c * c;
    h.yz += uSwellAs.x * vec2(g.x, -g.y);
    // the rings of what goes underneath fold the sand; none of it lies still
    const float TURN = 6.2831853 / ${RINGS}.0;
    float much = 4.0 * a * (1.0 - a) * c * c, bow = along + 0.16 * across * across * uSwellAs.w;
    h.x += uSwellMore.y * much * cos(TURN * bow);
    g = uSwellMore.y * much * TURN * sin(TURN * bow) * (way + 0.32 * across * side);
    h.yz -= vec2(g.x, -g.y);
    h.w = max(h.w, min(3.0 * a * c * c, 1.0) * step(0.0, uSwellAs.x));
  }
  if (whirling(xz)) {
    vec4 t = whirlAt(xz);
    fresh_ = t.w;
    h = vec4(h.xyz + t.xyz, max(h.w, t.w));
  }
  return h;
}`;

/** The colours of what turns: long threads of beige, ochre, copper and ember. After heavePars, for the pixels. */
export const whirlTint = /* glsl */ `
float threadsAt(vec2 at, vec2 a, vec2 b) {             // the traces, drawn again and again away from the middle, without a seam
  float v = fract(at.y);
  float t = mix(textureGrad(uRipples, vec3(at.x + 0.5, fract(v + 0.5), 3.0), a, b).r, textureGrad(uRipples, vec3(at.x, v, 3.0), a, b).r, smoothstep(0.0, 0.14, min(v, 1.0 - v)));
  return clamp((t - 0.5) * 1.6 + 0.5, 0.0, 1.0);
}
vec3 whirlTint(vec2 xz, vec3 tint) {
  vec2 p = ofWhirl(xz - uWhirlAt.xy);
  float r = max(length(p), 6.0), runs = uFunnel.w * smoothstep(1.02, 0.66, r / uFunnel.x);
  if (runs > 0.001) {
    vec2 q = onWhirl(p, r), away = p / r, beside = vec2(away.y, -away.x), k = vec2(1.0 / 6.2831853, 1.0 / LOGS) / r, da = ofWhirl(grade.xy), db = ofWhirl(grade.zw);
    vec2 a = vec2(dot(da, beside), dot(da, away)) * k, b = vec2(dot(db, beside), dot(db, away)) * k;
    float broad = threadsAt(q + 0.37, a, b), veins = threadsAt(q * 4.0 + 0.11, a * 4.0, b * 4.0), fine = threadsAt(q * 13.0, a * 13.0, b * 13.0);
    vec3 c = mix(vec3(0.58, 0.385, 0.215), vec3(0.51, 0.29, 0.13), smoothstep(0.36, 0.64, broad));
    c = mix(c, vec3(0.38, 0.18, 0.075), 0.55 * smoothstep(0.48, 0.70, veins));
    c = mix(c, vec3(0.30, 0.085, 0.02), 0.5 * smoothstep(0.50, 0.70, broad) * smoothstep(0.42, 0.68, veins));
    c = mix(c, vec3(0.67, 0.51, 0.34), 0.40 * smoothstep(0.55, 0.8, fine)) * (1.0 - 0.30 * smoothstep(0.45, 0.2, fine));
    tint = mix(tint, c, runs);
  }
  return mix(tint, vec3(0.57, 0.395, 0.235), 0.72 * fresh_);
}`;

export const groundPars = /* glsl */ `
precision highp usampler2D;
${heavePars}
uniform highp usampler2D uFineHeights;
uniform highp usampler2D uFarHeights;
uniform vec4 uFineScale;       // lowest height, metres per step, side of the picture (metres, points)
uniform vec4 uFarScale;
uniform vec2 uSeam;            // where the country around takes over from the erg
uniform float uBend;           // the planet is round
// between its points the relief is as smooth as a dune: a cubic spline, whose slopes are those of the pictures of slopes
vec4 spline(float t) {
  float t2 = t * t, t3 = t2 * t;
  return vec4(1.0 - 3.0 * t + 3.0 * t2 - t3, 4.0 - 6.0 * t2 + 3.0 * t3, 1.0 + 3.0 * t + 3.0 * t2 - 3.0 * t3, t3) / 6.0;
}
float sheet(highp usampler2D map, vec4 scale, vec2 xz, int lod) {
  lod = min(lod, int(log2(scale.w) + 0.5) - 3);
  ivec2 n = textureSize(map, lod);
  vec2 q = clamp(vec2(xz.x / scale.z + 0.5, 0.5 - xz.y / scale.z) * vec2(n) - 0.5, vec2(1.0), vec2(n) - 3.01);
  ivec2 i = ivec2(q);
  vec2 f = q - vec2(i);
  float h = 0.0;
  if (lod == 0) {
    vec4 a = spline(f.x), b = spline(f.y);
    for (int r = 0; r < 4; r++)
      for (int c = 0; c < 4; c++) h += a[c] * b[r] * float(texelFetch(map, i + ivec2(c - 1, r - 1), 0).r);
  } else {
    vec4 v = vec4(texelFetch(map, i, lod).r, texelFetch(map, i + ivec2(1, 0), lod).r, texelFetch(map, i + ivec2(0, 1), lod).r, texelFetch(map, i + ivec2(1, 1), lod).r);
    h = mix(mix(v.x, v.y, f.x), mix(v.z, v.w, f.x), f.y);
  }
  return scale.x + scale.y * h;
}
// the same spline between the points of the sand that moved: sixteen of them in four readings
float left(vec2 xz, int lod) {
  if (lod > 0) return textureLod(uTracks, tracksAt(xz), float(lod)).x;
  float n = float(textureSize(uTracks, 0).x);
  vec2 q = tracksAt(xz) * n - 0.5, i = floor(q), f = q - i;
  vec4 a = spline(f.x), b = spline(f.y);
  vec2 low = vec2(a.x + a.y, b.x + b.y), high = 1.0 - low;
  vec2 p = (i - 0.5 + vec2(a.y, b.y) / low) / n, r = (i + 1.5 + vec2(a.w, b.w) / high) / n;
  return low.y * (low.x * textureLod(uTracks, p, 0.0).x + high.x * textureLod(uTracks, vec2(r.x, p.y), 0.0).x)
    + high.y * (low.x * textureLod(uTracks, vec2(p.x, r.y), 0.0).x + high.x * textureLod(uTracks, r, 0.0).x);
}
float groundHeight(vec2 xz, int lod) {
  float k = smoothstep(uSeam.x, uSeam.y, max(abs(xz.x), abs(xz.y)));
  float h = k < 1.0 ? sheet(uFineHeights, uFineScale, xz, lod) : 0.0;
  if (k > 0.0) h = mix(h, sheet(uFarHeights, uFarScale, xz, max(lod - 3, 0)), k);
  float round_ = dot(xz, xz) * uBend;
  if (whirling(xz)) h = mix(h, uWhirlAs.z + round_, evenAt(xz).x);
  if (heaving()) h += heaved(xz, vec4(left(xz, max(lod - 1, 0)), 0.0, 0.0, 0.0)).x;
  return h - round_;
}`;

/** Blender's noise texture, bit for bit: what depends on it falls in the same places here. */
export const blenderNoise = /* glsl */ `
uint turned(uint x, int k) { return (x << k) | (x >> (32 - k)); }
uint shuffled(uvec3 k) {
  uvec3 s = k + 0xdeadbeefu + 25u;
  s.z ^= s.y; s.z -= turned(s.y, 14);
  s.x ^= s.z; s.x -= turned(s.z, 11);
  s.y ^= s.x; s.y -= turned(s.x, 25);
  s.z ^= s.y; s.z -= turned(s.y, 16);
  s.x ^= s.z; s.x -= turned(s.z, 4);
  s.y ^= s.x; s.y -= turned(s.x, 14);
  s.z ^= s.y; s.z -= turned(s.y, 24);
  return s.z;
}
float leaning(uint h, vec3 p) {
  h &= 15u;
  float u = h < 8u ? p.x : p.y, w = (h == 12u || h == 14u) ? p.x : p.z, v = h < 4u ? p.y : w;
  return ((h & 1u) != 0u ? -u : u) + ((h & 2u) != 0u ? -v : v);
}
float perlin(vec3 p) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  uvec3 c = uvec3(ivec3(i));
  float s = 0.0;
  for (int k = 0; k < 8; k++) {
    uvec3 o = uvec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 w = mix(1.0 - u, u, vec3(o));
    s += w.x * w.y * w.z * leaning(shuffled(c + o), f - vec3(o));
  }
  return 0.982 * s;
}
float cloudy(vec3 p) { return 0.5 + (perlin(p) + 0.5 * perlin(2.0 * p)) / 3.0; }   // detail 1
`;

/** What the wind did to the sand of a place: lib/sand_shader.py, "Wind Turns", "Patches", "Mega Places". */
export const windPars = /* glsl */ `
${blenderNoise}
uniform vec3 uCalm;            // east, south, radius: around the craft the wind of its wings leaves no long ripples
uniform sampler2DArray uLand;
uniform sampler2D uFineSlopes;
uniform sampler2D uFarSlopes;
uniform float uErgExtent;
uniform float uFarExtent;
uniform float uRippleTile;
uniform float uRippleRange;
vec4 wind(vec3 w) {            // how far the crests are carried (metres), where they are long, which patch of the tile
  vec3 q = vec3(w.x, -w.z, w.y);
  float slow = cloudy(q * 0.022);
  float side = cloudy(q * 0.022 + vec3(165.44527757, 162.76821379, 193.40840410));
  float calm = uCalm.z > 0.0 ? smoothstep(0.55 * uCalm.z, uCalm.z, distance(w.xz, uCalm.xy)) : 1.0;
  return vec4((slow - 0.5) * 9.0, (side - 0.5) * 3.0, smoothstep(0.42, 0.60, slow) * calm, cloudy(q * 0.13));
}
// height of the long ripples, metres: they are high enough to hide one another
float longRipples(vec2 xz, vec4 wind, float spacing) {
  float edge = max(abs(xz.x), abs(xz.y));
  if (wind.z < 0.004) return 0.0;
  float beyond = smoothstep(uSeam.x, uSeam.y, edge);
  vec2 lean = mix(textureLod(uFineSlopes, vec2(xz.x, -xz.y) / uErgExtent + 0.5, 0.0).rg, textureLod(uFarSlopes, vec2(xz.x, -xz.y) / uFarExtent + 0.5, 0.0).rg, beyond);
  float up = 1.0 / sqrt(1.0 + dot(lean, lean));
  vec3 relief = mix(textureLod(uLand, vec3(xz / uErgExtent + 0.5, 1.0), 0.0).rgb, vec3(0.157, 0.118, 0.078), beyond);
  float high = 0.6 * smoothstep(0.950, 0.990, up) * (1.0 - max(relief.r, relief.b)) * wind.z;
  if (high < 0.004) return 0.0;
  float size = uRippleTile * 38.0, pick = wind.w * 5.0, i = floor(pick), f = pick - i;
  float lod = log2(max(spacing * float(textureSize(uRipples, 0).x) / size, 1.0));
  vec2 at = (vec2(xz.x, -xz.y) + wind.xy) / size;
  const vec2 hop = vec2(0.754877666, 0.569840291);
  float a = textureLod(uRipples, vec3(at + fract(hop * i), 0.0), lod).a, b = textureLod(uRipples, vec3(at + fract(hop * (i + 1.0)), 0.0), lod).a;
  return mix(a, b, smoothstep(0.52, 0.88, f + 0.9 * f * (1.0 - f) * (b - a))) * uRippleRange * 38.0 * high;
}`;

export const groundVertex = /* glsl */ `
precision highp int;
${groundPars}
${windPars}
#ifdef SIETCH
${sietchWind}
#endif
attribute vec4 square;         // corner (x, z), side in metres, rank: 0 the smallest
uniform float uCells;          // triangles along a side, by two
uniform float uReach;          // squares of rank 0 are used up to this distance
uniform vec4 uPit;             // where someone digs (spice/Pit.ts): that ground is drawn on its own, this one passes under it
varying vec3 vWorld;
varying vec4 vWind;
void main() {
  float s = square.z / uCells;
  grade = vec4(s, 0.0, 0.0, s);
  float cell = uFineScale.z / uFineScale.w;
  int coarse = max(int(floor(log2(s / cell) + 0.5)), 0), next = max(int(floor(log2(s / cell) + 1.5)), 0);
  // the corners of the triangles fall on the points of the relief
  vec2 at = square.xy + position.xz * s + 0.5 * cell;
  float y = groundHeight(at, coarse);
  float eye = distance(vec3(at.x, y, at.y), cameraPosition), away = eye / (uReach * exp2(square.w));
  // before the next rank takes over, one point in two slides onto its neighbour. Late enough: a larger square may
  // touch smaller ones as far as 0.83 of its own distance, and along that side its points must not have moved yet
  float melt = clamp(away * 8.0 - 7.0, 0.0, 1.0);
  if (melt > 0.0) {
    at -= fract(position.xz * 0.5) * 2.0 * s * melt;
    y = next > coarse ? mix(groundHeight(at, coarse), groundHeight(at, next), melt) : groundHeight(at, coarse);
  }
  vWorld = vec3(at.x, y, at.y);
  // squares whose points are farther apart than the patches of the wind have no use for them
  vWind = square.w < 5.5 ? wind(vWorld) : vec4(0.0, 0.0, 0.45, 0.5);
  if (heaving()) vWind.z *= (1.0 - heaved(at, textureLod(uTracks, tracksAt(at), 0.0)).w) * (1.0 - min(2.5 * turned_(at), 1.0)) * (whirling(at) ? 1.0 - evenAt(at).x : 1.0);
#ifdef SIETCH
  vWind.z *= sietchWind(vWorld);
#endif
  float rise = 1.0 - smoothstep(0.55 * uReach, 0.95 * uReach, eye);
  if (rise > 0.0) vWorld.y += rise * longRipples(at, vWind, s);
  vec2 dug = abs(at - uPit.xy);
  if (uPit.w > 0.0 && max(dug.x, dug.y) < uPit.z - 1.02 * s) vWorld.y -= 0.3;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;
