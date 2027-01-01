// Light shared by every surface of the desert. Units and laws are those of the
// Blender scene (see Daylight.ts and export_light.py).
import { deckPars } from './cloud.glsl';
import { lampPars } from './lamp.glsl';
import { wallPars } from './tempest.glsl';

export const lightPars = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
${lampPars}
uniform vec3 uSunDir;          // towards what throws the shadows: the sun, the moon at night
uniform vec3 uSunE;            // its irradiance, W/m2, facing it
uniform vec3 uSkyTo;           // towards the sun, even behind the horizon: the sky is lit from there
uniform vec3 uSh[6];           // sky and ground light (Daylight.projectSky)
uniform vec3 uHaze;
uniform vec3 uHazeGlow;        // base, forward, power
uniform float uVisibility;
uniform float uSunRadius;
uniform vec3 uBright;          // what shines by itself is as bright as that: the same in the picture by day and by night
uniform highp sampler2DShadow uStoneShadow;   // the standing stones, all but the gate
uniform mat4 uStoneMatrix;
uniform vec4 uStoneSoft;                      // map per metre (2), least blur, distance kept from the surface (metres)
uniform highp sampler2DShadow uGateShadow;    // the gate and its fallen blocks, finer
uniform mat4 uGateMatrix;
uniform vec4 uGateSoft;
uniform vec4 uGatePlane;                      // distance to the gate, going towards the sun
uniform float uTurn;                          // changes with every picture drawn
#define PI 3.14159265

vec3 skyIrradiance(vec3 n) {
  vec2 s = normalize(uSkyTo.xz);
  vec3 m = vec3(dot(n.xz, s), n.y, dot(n.xz, vec2(-s.y, s.x)));
  return max(uSh[0] + uSh[1] * m.y + uSh[2] * m.x + uSh[3] * m.x * m.y
           + uSh[4] * (3.0 * m.y * m.y - 1.0) + uSh[5] * (m.x * m.x - m.z * m.z), vec3(0.0));
}
vec3 hazeRadiance(vec3 dir) {
  float towards = 0.5 + 0.5 * dot(dir, uSunDir);
  return uHaze * (uHazeGlow.x + uHazeGlow.y * pow(towards, uHazeGlow.z));
}
uniform highp sampler2DArray uSky;            // one picture per moment measured in Blender
uniform vec3 uSkyAt;                          // the two around now, share of the second
uniform float uSunEl;
uniform highp sampler2DArray uShades;         // the shadows of the dunes, and the map of the clouds
${deckPars}
${wallPars}
// Blender's sky without dust: elevation above the horizon, azimuth from the sun
vec3 clearSky(float el, float az) {
  float top = 0.5 * PI - uSunEl;
  float v = el < uSunEl ? 0.5 - 0.5 * sqrt(max(1.0 - el / uSunEl, 0.0)) : 0.5 + 0.5 * sqrt((el - uSunEl) / top);
  float u = sqrt(clamp(az / PI, 0.0, 1.0));
  vec2 size = vec2(textureSize(uSky, 0).xy);
  vec2 q = (vec2(u, v) * (size - 1.0) + 0.5) / size;
  return mix(texture(uSky, vec3(q, uSkyAt.x)).rgb, texture(uSky, vec3(q, uSkyAt.y)).rgb, uSkyAt.z);
}
float fromSun(vec3 d) {
  vec2 s = normalize(uSkyTo.xz);
  return abs(atan(dot(d.xz, vec2(-s.y, s.x)), dot(d.xz, s)));
}
// dust at the horizon: under the sun it is lit through and glows like the sky
// just above it, so that the horizon is never a grey line
vec3 horizonDust(vec3 dir) {
  float w = 0.9 * smoothstep(0.80, 0.985, 0.5 + 0.5 * dot(dir, uSkyTo)) * (1.0 - uOver.w);
  vec3 base = hazeRadiance(dir);
  if (w <= 0.0) return base;
  return mix(base, clearSky(max(asin(clamp(dir.y, 0.0, 1.0)), min(0.045, uSunEl)), fromSun(dir)), w);
}
// the sky a mirror sees: that of the hour, and what covers it
vec3 openSky(vec3 d) {
  vec3 c = uOver.w < 1.0 ? clearSky(asin(clamp(d.y, 0.0, 1.0)), fromSun(d)) : vec3(0.0);
  return mix(c, uOver.rgb * (1.0 + 2.0 * max(d.y, 0.0)) / 3.0, uOver.w);
}
// distance packed for the final pass (heat shimmer needs it): 0 near, 1 sky
float packDistance(float d) { return 1.0 - exp(-d / 1500.0); }

uniform float uErgExtent;
vec2 ergTexel(vec3 p) { return vec2(p.x + uErgExtent * 0.5, -p.z + uErgExtent * 0.5) / uErgExtent; }

// Shadows of the dunes (lighting/Shades.ts): the erg, the country around it and, finer, the surroundings of the eye.
// How far above the sand the sun starts to be seen, distance of the crest that hides it, height of the sand in two
// parts; each in two pictures, the one before and the last one, between which the light glides
uniform float uFarExtent;
uniform vec3 uErgAt;           // layer of the one before, layer of the last one, how far from one to the other
uniform vec3 uCountryAt;
uniform vec3 uAroundAt;
uniform vec3 uAround[2];       // the surroundings: middle (east, north) and side in metres
float raised = 0.0;            // metres something has just added to the sand there: the shadows know nothing of it
// metres above the first rays of the sun (below zero: in the shade), distance of the crest that hides it;
// on the sand itself or in the air
vec2 firstRays(vec2 uv, float layer, float y, bool air) {
  if (any(lessThan(uv, vec2(0.002))) || any(greaterThan(uv, vec2(0.998)))) return vec2(1e3, 0.0);
  vec4 s;
  if (!air) {
    s = textureLod(uShades, vec3(uv, layer), 0.0);
    return vec2(raised - s.x, s.y);
  }
  ivec2 n = textureSize(uShades, 0).xy;                  // heights must be exact: not left to the graphics chip
  vec2 q = uv * vec2(n) - 0.5;
  ivec3 i = ivec3(clamp(ivec2(floor(q)), ivec2(0), n - 2), int(layer));
  vec2 f = clamp(q - vec2(i.xy), 0.0, 1.0);
  s = mix(mix(texelFetch(uShades, i, 0), texelFetch(uShades, i + ivec3(1, 0, 0), 0), f.x),
          mix(texelFetch(uShades, i + ivec3(0, 1, 0), 0), texelFetch(uShades, i + ivec3(1, 1, 0), 0), f.x), f.y);
  return vec2(y - s.x - s.z - s.w, s.y);
}
vec2 raysNow(vec2 uv, vec3 at, float y, bool air) {
  vec2 r = firstRays(uv, at.y, y, air);
  return at.z < 1.0 ? mix(firstRays(uv, at.x, y, air), r, at.z) : r;
}
// share of the sun's disc one sees from there. cell: metres between two points of the relief
float discSeen(vec2 r, float cell, bool air) {
  float least = 0.04 * cell;
  if (cell > 5.0) {
    // a crest is finer than the coarse reliefs: right behind it, how the sand is turned tells better where the shade begins
    r.x += (air ? 0.0 : 0.12) + 0.11 * cell * exp(-r.y / (2.2 * cell));
    least = 0.22;
  }
  float half_ = max(r.y * uSunRadius, least);
  return smoothstep(-half_, half_, r.x);
}
float dunesOver(vec3 p, bool air) {
  vec2 at = vec2(p.x, -p.z);
  float points = float(textureSize(uShades, 0).x), s = 0.0;
  float k = smoothstep(0.450, 0.494, max(abs(at.x), abs(at.y)) / uErgExtent);
  if (k < 1.0) {
    vec2 q1 = (at - uAround[1].xy) / uAround[1].z, q0 = (at - uAround[0].xy) / uAround[0].z;
    bool second = uAroundAt.y > 4.5;                     // which of the two is the last one
    float w1 = 1.0 - smoothstep(0.40, 0.46, max(abs(q1.x), abs(q1.y))), w0 = 1.0 - smoothstep(0.40, 0.46, max(abs(q0.x), abs(q0.y)));
    w1 *= second ? uAroundAt.z : 1.0 - uAroundAt.z;
    w0 *= second ? 1.0 - uAroundAt.z : uAroundAt.z;
    float w = w0 + w1;
    if (w > 0.0) {
      vec2 r = vec2(0.0);
      if (w1 > 0.0) r += w1 * firstRays(q1 + 0.5, 5.0, p.y, air);
      if (w0 > 0.0) r += w0 * firstRays(q0 + 0.5, 4.0, p.y, air);
      s = w * discSeen(r / w, (second ? uAround[1].z : uAround[0].z) / points, air);
    }
    if (w < 1.0) s += (1.0 - w) * discSeen(raysNow(at / uErgExtent + 0.5, uErgAt, p.y, air), uErgExtent / points, air);
  }
  return k > 0.0 ? mix(s, discSeen(raysNow(at / uFarExtent + 0.5, uCountryAt, p.y, air), uFarExtent / points, air), k) : s;
}
// nothing stands between the sun and that point, neither a dune nor a cloud, nor a wall of sand
float shadeOf(vec3 p, bool air) { float s = dunesOver(p, air); return s > 0.0 ? s * deckShade(p, uSunDir) * wallShade(p, uSunDir) : 0.0; }
float sandShadow(vec3 p) { return shadeOf(p, false); }
float duneShadow(vec3 p) { return shadeOf(p, true); }

// shadow of the standing stones on a point of a surface facing n. blur: metres
float shadowOf(highp sampler2DShadow map, mat4 seen, vec4 soft, float blur, vec3 p, vec3 n) {
  vec4 c = seen * vec4(p + n * soft.w, 1.0);
  vec3 q = c.xyz / c.w * 0.5 + 0.5;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  vec2 wide = soft.xy * max(blur, soft.z);
  // each picture looks elsewhere in the disc of the sun; Temporal averages them
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
  // the outer half of them first: when they agree, one is far from the edge of the shadow
  float s = 0.0;
  for (int i = 1; i < 8; i += 2) {
    float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0);
    s += texture(map, vec3(q.xy + wide * r * vec2(cos(a), sin(a)), q.z));
  }
  if (s < 0.01 || s > 3.99) return s / 4.0;
  for (int i = 0; i < 8; i += 2) {
    float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0);
    s += texture(map, vec3(q.xy + wide * r * vec2(cos(a), sin(a)), q.z));
  }
  return s / 8.0;
}
float stoneShadow(vec3 p, vec3 n) {
  // the sun is half a degree wide: far from what casts it, a shadow has no edge
  float away = dot(uGatePlane.xyz, p) + uGatePlane.w;
  float s = shadowOf(uGateShadow, uGateMatrix, uGateSoft, away * uSunRadius, p, n);
  return s > 0.0 ? s * shadowOf(uStoneShadow, uStoneMatrix, uStoneSoft, 0.0, p, n) : 0.0;
}
vec3 throughAir(vec3 radiance, vec3 world, out float dist) {
  vec3 v = world - cameraPosition;
  dist = length(v);
  v /= dist;
  vec3 dust = hazeRadiance(v);
  float beyond = smoothstep(4000.0, 26000.0, dist);
  if (beyond > 0.0) dust = mix(dust, horizonDust(v), beyond);
  return mix(radiance, dust, 1.0 - exp(-dist / uVisibility));
}
`;

export const noisePars = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec3 p, int octaves) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < octaves; i++) {
    s += a * vnoise(p);
    t += a;
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / t;
}
float fbm2(vec2 p, int octaves) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < octaves; i++) {
    s += a * noise2(p);
    t += a;
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / t;
}
`;
