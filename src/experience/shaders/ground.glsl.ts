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

/** Metres from one ring of the worm to the next. */
export const RINGS = 95;
/** The picture of the sand it moved dies away between these shares of its side, from its middle. */
export const KEPT = [0.46, 0.496] as const;

/** The sand that something moves from below (world/Heave.ts): a swelling on its way, and what it leaves behind. */
export const heavePars = /* glsl */ `
uniform sampler2D uTracks;     // metres added, rise per metre east and north, share of it that was stirred
uniform vec4 uTracksAt;        // middle (east, south), one over its side, how much of it the wind has left
uniform vec4 uSwell;           // crest of the swelling (east, south), the way it goes
uniform vec4 uSwellAs;         // how high, how far it reaches ahead, behind and aside, metres
uniform vec2 uSwellMore;       // how much of the tracks that lie ahead of its crest is still to come; its rings, metres
bool heaving() { return uTracksAt.w > 0.0 || uSwellAs.x != 0.0; }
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
  return h;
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
  if (heaving()) h += heaved(xz, vec4(left(xz, max(lod - 1, 0)), 0.0, 0.0, 0.0)).x;
  return h - dot(xz, xz) * uBend;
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
uniform sampler2DArray uRipples;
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
  if (heaving()) vWind.z *= 1.0 - heaved(at, textureLod(uTracks, tracksAt(at), 0.0)).w;
#ifdef SIETCH
  vWind.z *= sietchWind(vWorld);
#endif
  float rise = 1.0 - smoothstep(0.55 * uReach, 0.95 * uReach, eye);
  if (rise > 0.0) vWorld.y += rise * longRipples(at, vWind, s);
  vec2 dug = abs(at - uPit.xy);
  if (uPit.w > 0.0 && max(dug.x, dug.y) < uPit.z - 1.02 * s) vWorld.y -= 0.3;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;
