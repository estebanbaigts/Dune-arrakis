import * as THREE from 'three';
import { lightPars } from './light.glsl';

// The sietch, as it is made for the site on the `blender` branch (production/blender/exports/sietch/sietch.js):
// same light, same stone, same metal. Here it stands in the air and under the dunes of the site, and its pictures
// are gathered over several frames like all the rest (core/Temporal.ts).

/** Colour of its lamps; what the sun sends down the wells of the hall, and from where: always the same. */
export const LAMPS = [1, 0.68, 0.38];
export const WELL = [165, 149, 119];
export const WELL_SUN = new THREE.Vector3(-0.1, 1, 0.16).normalize();
/** The court has a sun of its own, that of its pictures: high, from the south. */
const RAD = Math.PI / 180;
export const COURT_SUN = new THREE.Vector3(Math.sin(194 * RAD) * Math.cos(70 * RAD), Math.sin(70 * RAD), -Math.cos(194 * RAD) * Math.cos(70 * RAD));
/** In the axes of the sietch: the wells of the hall (across, deep, how wide), its pool (the same twice), the hall itself. Metres. */
export const WELLS = [[-3, 137, 6.2], [-19, 124, 2.6], [17, 153, 3.3]] as const;
export const POOL = [-2, 138, 15, 19] as const;
/** How many lamps light a piece of stone. */
export const MANY = { computer: 5, phone: 3 } as const;

// ---- pictures drawn once by the card
const TILE = /* glsl */ `
precision highp float;
varying vec2 vUv;
float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float cells(vec2 uv, vec2 period, float seed) {
  vec2 q = uv * period, i = floor(q), f = q - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), j = mod(i + 1.0, period) + seed;
  i = mod(i, period) + seed;
  return mix(mix(rnd(i), rnd(vec2(j.x, i.y)), u.x), mix(rnd(vec2(i.x, j.y)), rnd(j), u.x), u.y);
}`;
/** The bites of the pick on a dressed wall, four metres of them: slope along, slope up, how high, which one. Long, leaning, none like its neighbour. */
export const BITES = `${TILE}
const vec2 N = vec2(26.0, 8.0);
vec2 bite(vec2 uv) {
  uv += 0.030 * vec2(cells(uv, vec2(5.0), 3.0) - 0.5, cells(uv, vec2(5.0), 40.0) - 0.5) + 0.010 * vec2(cells(uv, vec2(21.0), 90.0) - 0.5, 0.0);
  vec2 q = vec2(uv.x * N.x - uv.y * 11.0, uv.y * N.y), i = floor(q), f = q - i;
  float best = 9.0, who = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = i + vec2(x, y); float up = floor(c.y / N.y); vec2 id = vec2(mod(c.x + up * 11.0, N.x), mod(c.y, N.y)) + 11.0;
    vec2 o = vec2(x, y) + vec2(rnd(id), rnd(id + 57.0)) - f; float d = dot(o, o);
    if (d < best) { best = d; who = rnd(id + 131.0); }
  }
  return vec2(pow(min(sqrt(best) / 0.75, 1.0), 1.6), who);
}
void main() {
  float e = 1.0 / 1024.0; vec2 h = bite(vUv);
  vec2 s = vec2(bite(vUv + vec2(e, 0.0)).x - bite(vUv - vec2(e, 0.0)).x, bite(vUv + vec2(0.0, e)).x - bite(vUv - vec2(0.0, e)).x) * 0.036 / (2.0 * e * 4.0);
  gl_FragColor = vec4(clamp(s, -2.0, 2.0), h);
}`;
export const NOISE = `${TILE}
float field(float seed) { float a = 0.5, s = 0.0, t = 0.0, n = 8.0; for (int i = 0; i < 5; i++) { s += a * cells(vUv, vec2(n), seed + 61.0 * float(i)); t += a; a *= 0.5; n *= 2.0; } return s / t; }
void main() { gl_FragColor = vec4(field(0.0), field(1000.0), field(2000.0), field(3000.0)); }`;
/** Slopes of the grain of the stone, and its tone. */
export const GRAIN = `${TILE}
float relief(vec2 uv) { float h = 0.0, n = 24.0, a = 1.0; for (int k = 0; k < 5; k++) { h += a * (cells(uv, vec2(n), 71.0 * float(k)) - 0.5) / n; n *= 2.0; a *= 1.25; } return h; }
void main() { float e = 1.0 / 1024.0; vec2 s = vec2(relief(vUv + vec2(e, 0.0)) - relief(vUv - vec2(e, 0.0)), relief(vUv + vec2(0.0, e)) - relief(vUv - vec2(0.0, e))) / (2.0 * e);
  gl_FragColor = vec4(0.5 + 0.2 * s, 0.5 + 0.35 * (rnd(floor(vUv * 1024.0)) - 0.5) + 0.5 * (cells(vUv, vec2(90.0), 9.0) - 0.5), 1.0); }`;
/** The net of light that moving water throws: two layers of it are laid one over the other. */
export const NET = `${TILE}
float edge(vec2 uv, float n, float seed) {
  uv += 0.035 * vec2(cells(uv, vec2(6.0), seed + 5.0) - 0.5, cells(uv, vec2(6.0), seed + 25.0) - 0.5);
  vec2 q = uv * n, i = floor(q), f = q - i, m = vec2(0.0); float best = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = vec2(x, y), id = mod(i + c, n) + seed, o = c + vec2(rnd(id), rnd(id + 57.0)) - f; float d = dot(o, o); if (d < best) { best = d; m = o; } }
  float away = 9.0;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { vec2 c = vec2(x, y), id = mod(i + c, n) + seed, o = c + vec2(rnd(id), rnd(id + 57.0)) - f; vec2 d = o - m; if (dot(d, d) > 1e-5) away = min(away, dot(0.5 * (m + o), normalize(d))); }
  return pow(clamp(1.0 - away / 0.42, 0.0, 1.0), 2.0);
}
void main() { gl_FragColor = vec4(edge(vUv, 7.0, 3.0), edge(vUv, 11.0, 300.0), 0.0, 1.0); }`;

// ---- the light
const SHADE = /* glsl */ `
uniform highp sampler2DShadow uSunNear, uSunFar, uSunWell, uSunCourt; uniform mat4 uSunNearAt, uSunFarAt, uSunWellAt, uSunCourtAt; uniform vec4 uSoft[4]; uniform float uCourtly;    // the map per metre (2), least blur, distance kept from the surface
float shadeIn(highp sampler2DShadow map, mat4 seen, vec4 soft, vec3 p, vec3 n, bool beyond) {
  vec3 q = (seen * vec4(p + n * soft.w, 1.0)).xyz;
  if (any(lessThan(q, vec3(0.006, 0.006, 0.0))) || any(greaterThan(q.xy, vec2(0.994)))) return -1.0;
  if (q.z > 1.0) { if (!beyond) return -1.0; q.z = 0.99999; }            // behind all there is: in its shade, however far that goes
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn), s = 0.0;
  for (int i = 1; i < 8; i += 2) { float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0); s += texture(map, vec3(q.xy + soft.xy * soft.z * r * vec2(cos(a), sin(a)), q.z)); }
  if (s < 0.01 || s > 3.99) return s / 4.0;
  for (int i = 0; i < 8; i += 2) { float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0); s += texture(map, vec3(q.xy + soft.xy * soft.z * r * vec2(cos(a), sin(a)), q.z)); }
  return s / 8.0;
}
// p, n: in the axes of the sietch
float sunOn(vec3 p, vec3 n) { float s = shadeIn(uSunNear, uSunNearAt, uSoft[0], p, n, false); if (s < 0.0) s = shadeIn(uSunFar, uSunFarAt, uSoft[1], p, n, true); return s < 0.0 ? 1.0 : s; }
float wellOn(vec3 p, vec3 n) { return max(shadeIn(uSunWell, uSunWellAt, uSoft[2], p, n, false), 0.0); }
// the court has a sun of its own, that of its pictures: high, from the south
const vec3 COURT_SUN_ = vec3(${COURT_SUN.toArray().map((x) => x.toFixed(5))}), COURT_ = vec3(1.25, 1.35, 1.48);                                      // what it brings, for one of the sun outside
float courtly(vec3 p) { return smoothstep(74.0, 62.0, length(vec2(p.x, p.z + 5.0))); }
float courtOn(vec3 p, vec3 n) { float s = shadeIn(uSunCourt, uSunCourtAt, uSoft[3], p, n, false); return s < 0.0 ? 1.0 : s; }`;


/** The sand around it, and from what height on the sun gets past the dunes: both are in the pictures of their shadows (lighting/Shades.ts). */
const place = /* glsl */ `
float laidAt(vec2 uv, float layer) {
  ivec2 n = textureSize(uShades, 0).xy;
  vec2 q = clamp(uv, 0.0, 1.0) * vec2(n) - 0.5, f = fract(q);
  ivec3 i = ivec3(clamp(ivec2(floor(q)), ivec2(0), n - 2), int(layer));
  vec4 a = vec4(dot(texelFetch(uShades, i, 0).zw, vec2(1.0)), dot(texelFetch(uShades, i + ivec3(1, 0, 0), 0).zw, vec2(1.0)),
                dot(texelFetch(uShades, i + ivec3(0, 1, 0), 0).zw, vec2(1.0)), dot(texelFetch(uShades, i + ivec3(1, 1, 0), 0).zw, vec2(1.0)));
  return mix(mix(a.x, a.y, f.x), mix(a.z, a.w, f.x), f.y);
}
// height of the sand there
float sandAt(vec3 world) {
  vec2 at = vec2(world.x, -world.z);
  vec3 near_ = uAround[uAroundAt.y > 4.5 ? 1 : 0];
  vec2 q = (at - near_.xy) / near_.z;
  return max(abs(q.x), abs(q.y)) < 0.49 ? laidAt(q + 0.5, uAroundAt.y) : laidAt(at / uErgExtent + 0.5, uErgAt.y);
}`;
/** Out of the sietch, through the air of the desert, to the picture: its distance in alpha. */
const written = 'float dist_; vec3 seen_ = throughAir(light, vWorld_, dist_); gl_FragColor = vec4(clamp(seen_, 0.0, 6e4), packDistance(dist_));';
const COMMON = /* glsl */ `
#define PI_ 3.14159265
${lightPars}
${place}
${SHADE}
uniform mat3 uTurned;                           // from the world to the axes of the sietch
uniform vec3 uSunAt, uSunLight;                 // towards the sun, in the axes of the sietch; what it brings
uniform mat3 uTurn_;                            // from those axes to the world
uniform vec3 uDay;                              // what is left of the light of the day, that falls through the wells
#define WELL_ (uDay * vec3(${WELL.map((x) => x.toFixed(1))}))
uniform vec2 uMost;                             // the brightest that is written on the points: of the sun, of the lamps
uniform sampler2D uNoise_; uniform samplerCube uRoom; uniform float uTime_;
varying vec3 vAt, vN, vWorld_;
const vec3 LAMP_ = vec3(${LAMPS.map((x) => x.toFixed(3))}), WELL_SUN_ = vec3(${WELL_SUN.toArray().map((x) => x.toFixed(5))});
const vec3 SENT = vec3(1.42, 0.95, 0.60);       // the colour that light takes from one wall to the next
vec3 skyOn(vec3 n_) { vec3 n = uTurn_ * n_; return skyIrradiance(n); }
// what the lamps bring: far from them, the light has gone from wall to wall, and has taken their colour
vec3 lampOn(float lamp) { return LAMP_ * lamp * mix(vec3(1.14, 0.88, 0.57), vec3(1.0), smoothstep(1.0, 14.0, lamp)); }
// what the hall looks like from there, towards d. The cube was drawn from its middle: it is read where the ray meets the walls
vec3 room(vec3 p, vec3 d, float lod) {
  const vec3 C = vec3(-1.0, 7.0, -132.0), LO = vec3(-39.0, -0.5, -178.0), HI = vec3(37.0, 48.0, -64.0);
  vec3 a = (LO - p) / d, b = (HI - p) / d, m = max(a, b); float t = max(min(min(m.x, m.y), m.z), 0.0);
  return textureLod(uRoom, p + d * t - C, lod).rgb * mix(0.45, 1.0, uDay.g);
}
float ggx(vec3 n, vec3 v, vec3 l, float rough, float f0) {
  vec3 h = normalize(v + l); float nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.02), a = rough * rough, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0;
  float vis = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4), f = f0 + (1.0 - f0) * pow(1.0 - max(dot(v, h), 0.0), 5.0);
  return a2 / (PI_ * d * d) * vis * f * nl;
}`;


// ---- the stone
export const stoneVertex = /* glsl */ `
attribute vec4 _rock, _shade;          // height in the bedding on two bytes, cut by hand, lamps; crease, nook, open sky, sun that comes back
uniform mat4 uOwn; uniform mat3 uOwnTurn;
#ifdef USE_INSTANCING
attribute vec4 fallen;                 // of a fallen block: its size, the light on it (sky, sun, lamps)
#endif
varying vec3 vAt, vN, vWorld_; varying float vBed, vCut, vLamp; varying vec4 vShade; varying vec3 vStone;
uniform vec4 uLamps[LAMPS_];
// the shape of the light of the nearest lamps: what is written on the points is only what stands in its way
float glow(vec3 p, vec3 n) { float s = 0.3; for (int i = 0; i < LAMPS_; i++) { vec3 d = uLamps[i].xyz - p; float r2 = max(dot(d, d), 1e-3); s += uLamps[i].w * (max(dot(n, d) / sqrt(r2) + 0.25, 0.0) / 1.25 + 0.03) / (r2 + 0.12); } return s; }
#ifdef USE_INSTANCING
flat varying mat3 vAxes;
#endif
void main() {
  mat4 m = modelMatrix; vec4 shade = _shade; float lamp = _rock.w;
  vBed = (_rock.x * 65280.0 + _rock.y * 255.0) / 200.0 - 40.0;
#ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix; shade.zw = vec2(fallen.y, sqrt(fallen.z)); lamp = sqrt(fallen.w / 240.0);
  vStone = position * fallen.x + fract(instanceMatrix[3].xyz * 0.137) * 60.0; vBed = vBed * fallen.x + 20.0 * fract(instanceMatrix[3].x * 0.31);
  vAxes = uOwnTurn * mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz)); vN = vAxes * normal;
#else
  vN = uOwnTurn * mat3(m) * normal;
#endif
  vec4 w = m * vec4(position, 1.0); vWorld_ = w.xyz; vAt = (uOwn * w).xyz;
#ifndef USE_INSTANCING
  vStone = vAt;
#endif
  vCut = _rock.z; vLamp = lamp * lamp * 240.0 / glow(vAt, normalize(vN)); vShade = shade;
  // the cave behind the place where craft land: Blender left it without lamps (sietch/Deck.ts)
  vLamp = max(vLamp, step(43.5, vAt.y) * step(vAt.y, 61.0) * step(102.0, vAt.z) * smoothstep(158.0, 144.0, vAt.z) * smoothstep(27.0, 24.0, abs(vAt.x - 112.0)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const stoneFragment = /* glsl */ `
${COMMON}
uniform sampler2D uFace, uStrata, uBedsMap, uBites, uGrain_, uThin, uNet; uniform float uFaceTile, uFaceRange, uSharp; uniform vec2 uBeds;
varying float vBed, vCut, vLamp; varying vec4 vShade; varying vec3 vStone;
uniform vec4 uLamps[LAMPS_];
// the shape of the light of the nearest lamps: what is written on the points is only what stands in its way
float glow(vec3 p, vec3 n) { float s = 0.3; for (int i = 0; i < LAMPS_; i++) { vec3 d = uLamps[i].xyz - p; float r2 = max(dot(d, d), 1e-3); s += uLamps[i].w * (max(dot(n, d) / sqrt(r2) + 0.25, 0.0) / 1.25 + 0.03) / (r2 + 0.12); } return s; }
#ifdef USE_INSTANCING
flat varying mat3 vAxes;
#endif
const float WIDE = 4.3, WIDE_SLOPE = 0.35, STEEP = 0.42;
float mr(float x, float a, float b, float c, float d) { return mix(c, d, clamp((x - a) / (b - a), 0.0, 1.0)); }
vec3 bounced(float open, vec3 rho) { vec3 a = 2.0404 * rho - 0.3324, b = -4.7951 * rho + 0.6417, c = 2.7552 * rho + 0.6903; return max(vec3(open), ((open * a + b) * open + c) * open); }
float streaks(float along, float up, float lod) { return 0.6 * textureLod(uNoise_, vec2(along / 61.0, up / 330.0), lod).r + 0.4 * textureLod(uNoise_, vec2(along / 23.0, up / 150.0), lod + 2.5).g; }
float skyline(vec2 at, vec2 to, float h, float deep, float lod) {
  float top = -1.0, r = 0.03;
  for (int i = 0; i < 6; i++) { top = max(top, (textureLod(uFace, at + to * r, max(lod, float(i) - 0.5)).a - h) * deep / r); r *= 2.1; }
  return top;
}
void main() {
  vec3 n = normalize(vN), flat_ = n;
#ifdef USE_INSTANCING
  vec3 local = n * vAxes;
#else
  vec3 local = n;
#endif
  float cut = smoothstep(0.15, 0.75, vCut), rough_ = 1.0 - cut;
  vec3 share = pow(abs(local), vec3(5.0)); share = max(share / (share.x + share.y + share.z) - 0.04, 0.0); share /= share.x + share.y + share.z;

  // ---- its skin: the laminae of the rock, laid along the beds; on a dressed face, the bites of the pick
  vec3 q = vec3(vStone.x, -vBed, vStone.z), dx = dFdx(q) * uSharp, dy = dFdy(q) * uSharp, sx = dFdx(vStone) * uSharp, sy = dFdy(vStone) * uSharp;
  vec2 across = vec2(vStone.x, -vStone.z), ax = vec2(dx.x, -dx.z), ay = vec2(dy.x, -dy.z);
  float footprint = max(length(dx), length(dy)), k = 1.0 / uFaceTile, kw = k / WIDE, slowLod = log2(max(footprint * 27.0, 1.0)), at = (vBed - uBeds.x) / (uBeds.y - uBeds.x);
  vec3 skin = textureLod(uBedsMap, vec2(at, 0.5), 0.0).rgb;
  float depth = skin.b * 1.5 * (1.0 - 0.72 * cut), wide = WIDE_SLOPE * (1.0 - 0.6 * cut), open = 0.0, height = 0.0, broad = 0.0, runs = 0.0;
  vec3 slope = vec3(0.0), bites = vec3(0.0); float hollow = 0.0, blow = 0.0;                      // bites: a slope too
  if (share.z > 0.0) {
    vec4 a = textureGrad(uFace, q.xy * k + skin.rg, dx.xy * k, dy.xy * k), b = textureGrad(uFace, q.xy * kw + 0.37, dx.xy * kw, dy.xy * kw);
    slope.xy += share.z * (depth * a.xy + wide * b.xy); open += share.z * mix(1.0, a.b, min(depth, 1.0)) * mix(1.0, b.b, 0.35); height += share.z * a.a; broad += share.z * b.a; runs += share.z * streaks(vStone.x + skin.r * 19.0, vStone.y, slowLod);
    if (cut > 0.0) { vec4 c = textureGrad(uBites, vStone.xy / 4.0, sx.xy / 4.0, sy.xy / 4.0); bites.xy += share.z * c.xy; hollow += share.z * c.z; blow += share.z * c.w; }
  }
  if (share.x > 0.0) {
    vec4 a = textureGrad(uFace, q.zy * k + skin.rg + 0.21, dx.zy * k, dy.zy * k), b = textureGrad(uFace, q.zy * kw + 0.63, dx.zy * kw, dy.zy * kw);
    slope.zy += share.x * (depth * a.xy + wide * b.xy); open += share.x * mix(1.0, a.b, min(depth, 1.0)) * mix(1.0, b.b, 0.35); height += share.x * a.a; broad += share.x * b.a; runs += share.x * streaks(vStone.z + skin.g * 19.0, vStone.y, slowLod);
    if (cut > 0.0) { vec4 c = textureGrad(uBites, vStone.zy / 4.0 + 0.4, sx.zy / 4.0, sy.zy / 4.0); bites.zy += share.x * c.xy; hollow += share.x * c.z; blow += share.x * c.w; }
  }
  if (share.y > 0.0) {
    vec4 a = textureGrad(uFace, across * k * 0.6, ax * k * 0.6, ay * k * 0.6), b = textureGrad(uFace, across.yx * kw, ax.yx * kw, ay.yx * kw);
    slope.xz += share.y * (1.0 - 0.6 * cut) * (0.6 * a.xy - wide * b.yx); open += share.y * mix(1.0, a.b, 0.7) * mix(1.0, b.b, 0.35); height += share.y * a.a; broad += share.y * b.a; runs += share.y * 0.42;
    if (cut > 0.0) { vec4 c = textureGrad(uBites, vStone.xz / 4.0, sx.xz / 4.0, sy.xz / 4.0); bites.xz += share.y * mix(0.2, 1.0, step(local.y, 0.0)) * c.xy; hollow += share.y * c.z; blow += share.y * c.w; }
  }
  vec3 grain = vec3(0.5); float near_ = 1.0 - smoothstep(0.004, 0.022, footprint);
  if (near_ > 0.0) {
    vec2 g = share.z > share.x ? vStone.xy : vStone.zy; if (share.y > 0.5) g = vStone.xz;
    grain = mix(grain, texture(uGrain_, g / 1.1).rgb, near_);
    vec3 s = vec3(0.0); vec2 d = (grain.xy - 0.5) * 1.5; if (share.y > 0.5) s.xz = d; else if (share.z > share.x) s.xy = d; else s.zy = d; slope += s;
  }
  vec4 thin = textureGrad(uThin, vec2(vBed / 64.0, 0.5), vec2(dx.y / 64.0, 0.0), vec2(dy.y / 64.0, 0.0));                                 // soft beds stand back, even on a wall that was once flat
  slope.y -= 0.050 * (thin.g - 0.5) * 24.0 * (1.0 - share.y);
  bool up_ = local.y > 0.0;
  slope += cut * 0.85 * bites;

  // ---- sand on the ledges; where hands and feet pass
  float sand = smoothstep(0.62, 0.90, local.y + 0.25 * (0.5 - height)) * 0.85 * rough_, dust = 0.0;
#ifndef HALL_
  { float above = vWorld_.y - sandAt(vWorld_), edge = textureLod(uNoise_, (vStone.xz + vec2(0.0, vStone.y)) / 38.0, slowLod).g;
    dust = (1.0 - smoothstep(0.0, 9.0, above)) * mix(0.10, 0.50, smoothstep(0.3, 0.7, edge)) * smoothstep(-0.7, 0.2, local.y) * (1.0 - 0.6 * cut);
    sand = max(sand, 1.0 - smoothstep(-2.0, -1.0, 2.2 * above - 5.0 * edge + 0.7 * height + 1.2 * max(-local.y, 0.0)));
    float out_ = smoothstep(-58.0, -50.0, vAt.z); dust *= out_; sand *= max(out_, step(0.9, flat_.y)); }
#endif
  slope *= 1.0 - sand; open = mix(open, 1.0, max(sand, 0.55 * cut));
  float worn = 0.0, wet = 0.0;
  if (cut > 0.0) {
    float place = textureLod(uNoise_, vStone.xz / 14.0, max(slowLod - 1.0, 0.0)).b, feet = smoothstep(0.86, 0.97, flat_.y) * smoothstep(0.42, 0.60, place), hands = smoothstep(0.5, 1.0, vAt.y) * smoothstep(1.9, 1.4, vAt.y) * 0.7;
    worn = cut * max(feet, hands);
#ifdef HALL_
    float e = length(vec2((vAt.x - ${POOL[0].toFixed(1)}) / ${POOL[2].toFixed(1)}, (-vAt.z - ${POOL[1].toFixed(1)}) / ${POOL[3].toFixed(1)})), far_ = (e - 1.0) * 17.0 + 5.0 * (texture(uNoise_, vStone.xz / 11.0).g - 0.5);
    wet = smoothstep(3.6, 1.2, far_) * smoothstep(3.0, 1.0, vAt.y);
#endif
    slope *= 1.0 - 0.55 * max(worn, wet);
  }
#ifdef USE_INSTANCING
  slope = vAxes * slope;
#endif
  n = normalize(n - slope + n * dot(slope, n));

  // ---- colour
  vec3 beds = texture(uStrata, vec2(at, 0.5)).rgb, stone = beds * beds * mix(0.74, 1.12, clamp((height - 0.25) / 0.6, 0.0, 1.0)) * (0.86 + 0.28 * broad);
  float place_ = textureLod(uNoise_, vec2(vStone.x + vStone.z, vStone.y) / 160.0, max(slowLod - 3.0, 0.0)).b;
  stone = mix(stone, vec3(0.052, 0.030, 0.021), 0.42 * rough_ * smoothstep(0.46, 0.64, runs) * smoothstep(0.44, 0.62, place_) * smoothstep(0.35, 0.65, skin.g));
  stone *= (0.55 + 0.9 * grain.z) * mr(thin.r, 0.32, 0.66, 0.80, 1.10) * mix(1.0, mr(blow, 0.0, 1.0, 0.68, 1.20) * mr(hollow, 0.0, 0.8, 0.80, 1.10), cut);
  stone = mix(stone, vec3(0.40, 0.245, 0.135), 0.34 * cut);                      // freshly dressed, it is more even
  stone = mix(stone, vec3(0.36, 0.225, 0.130), 0.62 * worn);
  stone = mix(stone, stone * vec3(0.36, 0.33, 0.31), wet);
  float shade = mr(vShade.x, 0.015, 0.34, 1.0, 0.36) * mr(vShade.y, 0.22, 0.85, 1.0, 0.60);                                                       // dust and smoke stay in the hollows
  stone = mix(stone * vec3(0.30, 0.22, 0.17), stone, shade);
  vec3 rho = mix(stone, vec3(0.53, 0.33, 0.175), max(sand, dust));

  // ---- light
  vec3 v = normalize(uTurned * (cameraPosition - vWorld_)), light;
  float seen = clamp(vShade.z / max(0.5 + 0.5 * flat_.y, 0.2), 0.0, 1.0), back = vShade.w * vShade.w * uMost.x, lamp = min(vLamp * glow(vAt, flat_), 400.0), relief = mix(1.0, open, 0.8);
  vec3 lamps = lampOn(lamp) * mix(0.85, 1.15, clamp(0.5 + 2.0 * dot(n - flat_, normalize(vec3(-vAt.x, 4.0, -vAt.z - ${POOL[1].toFixed(1)}))), 0.0, 1.0));      // the relief catches the light of the lamps from the side of the room
#ifdef HALL_
  float nl = dot(n, WELL_SUN_), sun = 0.0; vec3 sunE_ = WELL_, sunAt_ = WELL_SUN_;
  if (vAt.z > -84.0) { sunE_ = uSunLight * uDeckAt.z * COURT_; sunAt_ = COURT_SUN_; nl = dot(n, sunAt_); if (nl > 0.0) sun = courtOn(vAt, flat_) * uCourtly; } else if (nl > 0.0) sun = wellOn(vAt, flat_);
  light = rho / PI_ * ((skyOn(n) * bounced(seen * open, rho) + WELL_ * SENT * back + lamps) * relief + sunE_ * max(nl, 0.0) * sun);
  // what the water throws back to the vault
  float thrown = 0.0;
  if (vAt.y > 1.0 && flat_.y < 0.3) {
    vec2 g = vec2(vAt.x, -vAt.z);
    for (int i = 0; i < 2; i++) { vec3 w = i == 0 ? vec3(${WELLS[0]}) : vec3(${WELLS[1]}); vec2 from_ = w.xy + vec2(6.0, 9.6) + vec2(0.10, 0.16) * vAt.y; thrown = max(thrown, smoothstep(w.z * 3.4, w.z * 0.3, length(g - from_)) * min(1.0, w.z / 5.0)); }
    if (thrown > 0.0) { vec2 a = texture(uNet, g / 15.0 + vec2(0.011, 0.007) * uTime_).rg, b = texture(uNet, g.yx / 13.0 - vec2(0.008, 0.012) * uTime_).rg; thrown *= (a.r * b.g * 1.6 + 0.22 * (a.r + b.g)) * smoothstep(0.25, -0.6, flat_.y) * smoothstep(1.0, 6.0, vAt.y); }
  }
  light += rho * vec3(1.0, 0.93, 0.80) * 2.1 * thrown;
  // polished by feet, or wet: it shows the hall
  if (max(worn, wet) > 0.01) {
    float rough = 0.88 - 0.40 * worn - 0.62 * wet; vec3 m = normalize(mix(flat_, n, 0.5)), r = reflect(-v, m); float f = (0.04 + 0.96 * pow(1.0 - max(dot(m, v), 0.0), 5.0)) * max(0.5 * worn, wet) * (1.0 - 0.6 * rough);
    light += room(vAt, r, 1.6 + 6.0 * rough) * f * 0.7 + sunE_ * sun * ggx(m, v, sunAt_, max(rough, 0.2), 0.04);
  }
#else
  float nl = dot(n, uSunAt), sun = 0.0, court = courtly(vAt), lit_ = court * uCourtly; back *= mix(1.0, 0.3 + 1.7 * uCourtly, court * smoothstep(-60.0, -42.0, vAt.z));
  if (nl > 0.0 && lit_ < 1.0) {
    sun = sunOn(vAt + normalize(vN) * (0.8 * smoothstep(40.0, 60.0, distance(vWorld_, cameraPosition))), flat_) * duneShadow(vWorld_);        // from afar there are fewer triangles than in the map: a little further from the stone
    if (sun > 0.0 && sand < 1.0) {                              // the relief shades itself: exactly up close, on average from afar
      float up = dot(flat_, uSunAt), rise = up / sqrt(max(1.0 - up * up, 1e-4)), past = rise > 0.0 ? 1.0 - exp(-1.3 * pow(rise / (STEEP * max(depth, 0.3) * (1.0 - sand)), 1.3)) : 0.0, exact = (1.0 - smoothstep(0.10, 0.45, footprint)) * rough_;
      if (exact > 0.0) {
        vec3 way = uSunAt - flat_ * up; way /= max(length(way), 1e-3);
#ifdef USE_INSTANCING
        way = way * vAxes;
#endif
        bool front = share.z > share.x; vec2 to = vec2(front ? way.x : way.z, -way.y) * k, from_ = front ? q.xy * k + skin.rg : q.zy * k + skin.rg + 0.21; float lod = log2(max(footprint * k * 1024.0, 1.0));
        past = mix(past, smoothstep(-0.05, 0.05, rise - skyline(from_, to, textureLod(uFace, from_, lod).a, uFaceRange * depth * (1.0 - sand), lod)), exact);
      }
      sun *= mix(past, 1.0, 0.75 * cut) * (1.0 - lit_);
    }
  }
  float high = lit_ > 0.0 && dot(n, COURT_SUN_) > 0.0 ? lit_ * dot(n, COURT_SUN_) * courtOn(vAt, flat_) * mix(open, 1.0, 0.5) : 0.0;
  light = rho / PI_ * ((skyOn(n) * bounced(seen * open, rho) + uSunLight * uDeckAt.z * SENT * back + lamps) * relief + uSunLight * (max(nl, 0.0) * sun + uDeckAt.z * COURT_ * high));
  if (uLampsLit > 0) light += rho / PI_ * lampsOn(vWorld_, uTurn_ * n);
  if (worn > 0.01 && sun > 0.0) light += uSunLight * sun * worn * ggx(n, v, uSunAt, 0.5, 0.04);
#endif
  ${written}
}`;


// ---- metal and cloth
/** colour, how rough it is; what lies in its hollows, how well sand holds; 1 bare metal, 0 paint */
export const KIT = {
  Shell: [0.150, 0.110, 0.078, 0.40, 0.085, 0.060, 0.040, 0.80, 1], Armour: [0.085, 0.070, 0.056, 0.42, 0.120, 0.076, 0.044, 0.72, 1], Dark: [0.040, 0.032, 0.025, 0.48, 0.42, 0.34, 0.26, 0.75, 0], Frame: [0.070, 0.054, 0.041, 0.44, 0.50, 0.41, 0.32, 0.75, 0.4],
  Bronze: [0.560, 0.335, 0.165, 0.33, 0.200, 0.110, 0.055, 0.65, 1], Cast: [0.330, 0.285, 0.235, 0.44, 0.150, 0.122, 0.095, 0.65, 1], Steel: [0.420, 0.370, 0.312, 0.32, 0.180, 0.148, 0.116, 0.50, 1], Chrome: [0.760, 0.715, 0.650, 0.14, 0.480, 0.410, 0.330, 0.22, 1],
  Shoes: [0.300, 0.255, 0.205, 0.48, 0.110, 0.085, 0.062, 0.62, 1], Cloth_Rust: [0.170, 0.030, 0.010, 0.9, 0.30, 0.17, 0.09, 0, 0], Cloth_Ochre: [0.460, 0.205, 0.045, 0.9, 0.30, 0.17, 0.09, 0, 0], Cloth_Night: [0.040, 0.034, 0.040, 0.9, 0.30, 0.17, 0.09, 0, 0],
};
export const thingVertex = /* glsl */ `
attribute vec4 _thing, _shade;         // which metal, tone of the sheet, how near its border, sun; open sky, sun that comes back, lamps
uniform mat4 uOwn; uniform mat3 uOwnTurn; uniform vec4 uKit_[${3 * Object.keys(KIT).length}]; uniform float uTime_;
#ifdef USE_INSTANCING
attribute vec4 fallen;
#endif
varying vec3 vAt, vN, vWorld_, vRest; varying vec4 vThing, vLit; flat varying vec4 vKitA, vKitB; flat varying float vBare;
void main() {
  mat4 m = modelMatrix; vec4 lit = _shade;
#ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix; lit = vec4(fallen.y, sqrt(fallen.z), sqrt(fallen.w / 240.0), 0.0);
#endif
  vec4 w = m * vec4(position, 1.0); vRest = (uOwn * w).xyz; vN = normalize(uOwnTurn * mat3(m) * normal);
#ifdef CLOTH_
  { float s = _thing.z * _thing.z, t = uTime_; vec3 d = 0.30 * s * (vN * (sin(1.1 * t + 0.21 * vRest.y + 0.5 * vRest.x) + 0.5 * sin(2.3 * t + 0.5 * vRest.y)) + vec3(0.25, 0.0, 0.0) * sin(0.7 * t + vRest.x));
    vN = normalize(vN + 0.10 * s * vec3(0.0, cos(1.1 * t + 0.21 * vRest.y + 0.5 * vRest.x), 0.0)); w.xyz += transpose(uOwnTurn) * d; }
#endif
  int i = int(_thing.x * 255.0 + 0.5) * 3; vKitA = uKit_[i]; vKitB = uKit_[i + 1]; vBare = uKit_[i + 2].x;
  vThing = _thing; vLit = lit; vWorld_ = w.xyz; vAt = (uOwn * w).xyz; gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const thingFragment = /* glsl */ `
${COMMON}
uniform sampler2D uGrain_;
varying vec3 vRest; varying vec4 vThing, vLit; flat varying vec4 vKitA, vKitB; flat varying float vBare;
void main() {
  vec3 n = normalize(vN), v = normalize(uTurned * (cameraPosition - vWorld_)); if (!gl_FrontFacing) n = -n;
  float seen = clamp(vLit.x / max(0.5 + 0.5 * n.y, 0.2), 0.0, 1.0), back = vLit.y * vLit.y * uMost.x, lamp = vLit.z * vLit.z * uMost.y; bool hall = vAt.z < -61.0;
  float court = courtly(vAt) * uCourtly; bool high = hall ? vAt.z > -84.0 : court > 0.5;
  vec3 sunE = high ? uSunLight * uDeckAt.z * COURT_ * (hall ? uCourtly : 1.0) : hall ? WELL_ : uSunLight, l = high ? COURT_SUN_ : hall ? WELL_SUN_ : uSunAt; if (!hall) back *= mix(1.0, 0.3 + 1.7 * uCourtly, courtly(vAt) * smoothstep(-60.0, -42.0, vAt.z)); float nl = dot(n, l);
  vec2 g = abs(n.y) > 0.7 ? vRest.xz : abs(n.x) > abs(n.z) ? vRest.zy : vRest.xy;
  vec4 wide = texture(uNoise_, g / 9.0 + vThing.y * 7.0), fine = texture(uNoise_, g / 1.7 + vThing.y * 3.0);
#ifdef CLOTH_
  float weave = texture(uGrain_, g / 0.5).b;
  // dyed, faded by the sun in long runs, and woven across: a broad band with its lozenges between two thin ones, every few metres
  float faded = 0.5 * (texture(uNoise_, vec2(g.x * 0.8 - 0.6 * g.y, 0.6 * g.x + 0.8 * g.y) / vec2(17.0, 41.0) + vThing.y * 7.0).r + texture(uNoise_, g / vec2(5.0, 23.0) + vThing.y * 3.0).g);
  float up = vRest.y / 4.6 + vThing.y * 3.0, s_ = fract(up) - 0.5, soft = max(fwidth(up), 0.004), across_ = abs(fract(g.x / 0.9) - 0.5) * 2.0;
  float broad = smoothstep(0.075 + soft, 0.075 - soft, abs(s_)), thin_ = smoothstep(0.012 + soft, 0.012 - soft, abs(abs(s_) - 0.115)) * min(1.0, 0.012 / soft + 0.2);
  float lozenge = smoothstep(-0.12, 0.12, across_ + abs(s_) / 0.075 - 1.0) * smoothstep(0.30, 0.10, fwidth(g.x / 0.9));
  vec3 rho = mix(vKitA.rgb, vKitB.rgb, 0.62 * max(broad * mix(0.75, lozenge, smoothstep(0.30, 0.10, fwidth(g.x / 0.9))), thin_));
  rho = mix(rho, vec3(dot(rho, vec3(0.4))) + 0.5 * rho, 0.35 * smoothstep(0.42, 0.60, faded)) * (0.75 + 0.5 * weave);
  float s = high ? courtOn(vAt, n) : sunOn(vAt, n) * duneShadow(vWorld_); sunE = high ? sunE : uSunLight;
  vec3 light = rho / PI_ * (0.62 * (skyOn(n) * seen + uSunLight * uDeckAt.z * SENT * back + lampOn(lamp) + sunE * max(nl, 0.0) * s) + 0.38 * (skyOn(-n) * seen + sunE * max(-nl, 0.0) * s + lampOn(lamp)));
#else
  // brushed sheets: each its own tone; the border is rubbed bare, dust lies on what faces the sky
  float worn = vThing.z * smoothstep(0.30, 0.62, fine.g + 0.25 * vThing.z), stain = smoothstep(0.42, 0.68, wide.g) * 0.5, streak = texture(uGrain_, vec2(g.x / 0.35, g.y / 6.0)).b - 0.5;
  vec3 base = vKitA.rgb * (0.72 + 0.56 * vThing.y) * (0.9 + 0.35 * streak); base = mix(base, vKitB.rgb, vBare > 0.5 ? stain * (1.0 - worn) : 0.75 * worn);
  float metal = vBare > 0.5 ? 1.0 : max(0.6 * worn, vBare), rough = clamp(vKitA.a + 0.10 * (fine.b - 0.5) + 0.18 * stain - 0.10 * worn, 0.1, 0.9);
  float dust = clamp(smoothstep(0.15, 0.95, n.y) * 0.85 + 0.20, 0.0, 1.0) * vKitB.a * smoothstep(0.30, 0.66, 0.5 * (wide.b + fine.r) + 0.22 * max(n.y, 0.0)) * (1.0 - 0.7 * vThing.z);
  if (hall) dust *= 0.4;
  base = mix(base, vec3(0.44, 0.29, 0.165), dust); metal *= 1.0 - dust; rough = mix(rough, 0.95, dust);
  n = normalize(n + 0.05 * (1.0 - dust) * vec3(streak, 0.4 * streak, -streak));
  float s = nl > 0.0 ? (high ? courtOn(vAt, n) : hall ? wellOn(vAt, n) : sunOn(vAt, n) * duneShadow(vWorld_)) : 0.0, nv = max(dot(n, v), 0.02);
  vec3 around = skyOn(n) * seen + (hall ? WELL_ : uSunLight * uDeckAt.z) * SENT * back + lampOn(lamp), r = reflect(-v, n), f0 = mix(vec3(0.04), base, metal), f = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - nv, 5.0);
  vec3 mirror = hall ? room(vAt, r, 2.6 + 5.5 * rough) : (skyOn(r) * seen * (0.35 + 0.65 * smoothstep(-0.2, 0.7, r.y)) + uSunLight * uDeckAt.z * SENT * back + lampOn(lamp) * 0.45) / PI_;
  vec3 light = base * (1.0 - metal) / PI_ * (around + sunE * max(nl, 0.0) * s) + mirror * f * (hall ? 1.15 : 0.62);
  if (s > 0.0) light += sunE * s * mix(vec3(1.0), base / max(max(base.r, base.g), 1e-3), metal) * ggx(n, v, l, max(rough, 0.18), mix(0.04, max(base.r, base.g), metal));
#endif
  ${written}
}`;


// ---- water, lamps, light in the dust
export const waterFragment = /* glsl */ `
${COMMON}
uniform sampler2D uNet; uniform vec4 uDrops[7];     // place, delay
void main() {
  vec2 p = vec2(vAt.x, -vAt.z), s = vec2(0.0); float t = uTime_;
  for (int i = 0; i < 7; i++) { vec2 d = p - uDrops[i].xy; float r = max(length(d), 1e-3), age = fract(t * 0.21 + uDrops[i].z) * 4.8, front = r - age * 1.15, a = smoothstep(0.85, 0.0, abs(front)) * smoothstep(4.6, 0.6, age); s += d / r * cos(front * 17.0) * a * 0.10; }
  vec2 a = texture(uNoise_, p / 7.0 + 0.012 * t).rg - 0.5, b = texture(uNoise_, p.yx / 5.0 - 0.010 * t).gr - 0.5; s += 0.045 * (a + b);
  vec3 n = normalize(vec3(-s.x, 1.0, s.y)), v = normalize(uTurned * (cameraPosition - vWorld_)); float nv = max(dot(n, v), 0.0), f = 0.02 + 0.98 * pow(1.0 - nv, 5.0);
  vec3 r = reflect(-v, n); r.y = abs(r.y);
  float net = texture(uNet, p / 6.8 + vec2(0.021, 0.013) * t).r * texture(uNet, p.yx / 6.1 - vec2(0.017, 0.022) * t).g * 1.5, sun = wellOn(vAt, vec3(0.0, 1.0, 0.0));
  vec3 deep = mix(vec3(0.0035, 0.0062, 0.0052), vec3(0.030, 0.040, 0.026), net), light = (1.0 - f) * deep / PI_ * (WELL_ * (sun * (1.0 + 2.0 * net) + 0.03) + LAMP_ * 3.0) + room(vAt, r, 0.4) * f + WELL_ * sun * min(ggx(n, v, WELL_SUN_, 0.10, 0.02), 40.0);
  ${written}
}`;
export const plainVertex = `uniform mat4 uOwn; varying vec3 vAt, vN, vWorld_; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWorld_ = w.xyz; vAt = (uOwn * w).xyz; vN = vec3(0.0, 1.0, 0.0); gl_Position = projectionMatrix * viewMatrix * w; }`;
/** The sun of a well in the dust of the hall: how much of its way a glance spends inside. */
export const shaftFragment = /* glsl */ `
precision highp float;
uniform mat3 uTurned; uniform vec3 uDay; uniform vec4 uWell; uniform float uTime_; uniform sampler2D uNoise_; uniform vec3 uEyeAt; varying vec3 vAt;
const vec3 D = vec3(${WELL_SUN.toArray().map((x) => x.toFixed(5))});
void main() {
  vec3 o = uEyeAt - vec3(uWell.x, 60.0, -uWell.y), d = normalize(vAt - uEyeAt), a = d - D * dot(d, D), b = o - D * dot(o, D);
  float A = max(dot(a, a), 1e-5), B = dot(a, b), C = dot(b, b) - uWell.z * uWell.z, q = B * B - A * C; if (q <= 0.0) discard;
  float t1 = max((-B - sqrt(q)) / A, 0.0), t2 = min((-B + sqrt(q)) / A, length(vAt - uEyeAt) + 0.5);
  if (d.y < 0.0) t2 = min(t2, (0.0 - uEyeAt.y) / d.y); else if (d.y > 0.0) t2 = min(t2, (56.0 - uEyeAt.y) / d.y);
  if (t2 <= t1) discard;
  float s = 0.0, w = 0.0; for (int i = 0; i < 5; i++) { vec3 p = uEyeAt + d * mix(t1, t2, (float(i) + 0.5) / 5.0); float r = length((p - vec3(uWell.x, 60.0, -uWell.y)) - D * dot(p - vec3(uWell.x, 60.0, -uWell.y), D)) / uWell.z; float n = texture(uNoise_, vec2(p.x + p.z, p.y * 0.6) / 34.0 + vec2(0.0012, -0.0018) * uTime_).r; s += smoothstep(1.0, 0.72, r) * smoothstep(0.25, 0.75, n + 0.12) * mix(1.25, 0.65, smoothstep(0.0, 50.0, p.y)); w += 1.0; }
  float phase = 0.75 + 1.5 * pow(max(dot(d, D), 0.0), 6.0);
  gl_FragColor = vec4(vec3(1.0, 0.88, 0.68) * uDay * uWell.w * phase * (s / w) * (t2 - t1), 0.0);
}`;


/** A flame in its globe, and the light the eye sees around it. */
export const flameVertex = /* glsl */ `
varying vec3 vN, vWorld_;
void main() { vN = normalMatrix * normal; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vWorld_ = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const flameFragment = /* glsl */ `
precision highp float;
varying vec3 vN, vWorld_;
void main() { gl_FragColor = vec4(vec3(1.0, 0.68, 0.38) * 150.0 * (0.55 + 0.45 * normalize(vN).z), 1.0 - exp(-distance(vWorld_, cameraPosition) / 1500.0)); }`;
export const haloVertex = /* glsl */ `
uniform float uTall;           // half the height of the picture, pixels
varying float vFar;
void main() {
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  vFar = -p.z;
  p.xyz *= 1.0 - 0.45 / max(length(p.xyz), 1.0);
  gl_Position = projectionMatrix * p;
  gl_PointSize = clamp(projectionMatrix[1][1] * uTall * 1.5 / max(-p.z, 0.4), 2.0, 420.0);
}`;
export const haloFragment = /* glsl */ `
precision highp float;
varying float vFar;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  if (r > 1.0) discard;
  float g = (1.0 - r) * (1.0 - r);
  gl_FragColor = vec4(vec3(1.0, 0.62, 0.30) * (0.9 * g * g + 3.5 * exp(-r * 16.0)) * smoothstep(0.6, 3.0, vFar) * (1.0 - smoothstep(250.0, 700.0, vFar)), 0.0);
}`;
/** The drops on the strings of the harp. */
export const dewVertex = /* glsl */ `
varying vec3 vN, vE;
void main() { vec4 p = modelViewMatrix * instanceMatrix * vec4(position, 1.0); vN = normalize(mat3(modelViewMatrix) * normal); vE = -p.xyz; gl_Position = projectionMatrix * p; }`;
export const dewFragment = /* glsl */ `
precision highp float;
varying vec3 vN, vE;
void main() {
  vec3 n = normalize(vN);
  float e = 1.0 - max(dot(n, normalize(vE)), 0.0);
  gl_FragColor = vec4(vec3(1.0, 0.86, 0.66) * (0.35 + 5.0 * e * e * e + 18.0 * smoothstep(0.93, 0.99, dot(n, normalize(vec3(0.2, 0.9, 0.35))))), 1.0 - exp(-length(vE) / 1500.0));
}`;

/** Between its walls the wind does not blow: 0; around it: 1. */
export const sietchWind = /* glsl */ `
uniform mat4 uOwn;
float sietchWind(vec3 world) {
  vec3 p = (uOwn * vec4(world, 1.0)).xyz;
  return min(smoothstep(66.0, 86.0, abs(p.x + 1.0)) + smoothstep(178.0, 215.0, p.z) + smoothstep(-80.0, -110.0, p.z), 1.0);
}`;

/** For the sand: what the rock leaves of each sun there (world, how the sand is turned), and what the walls and the lamps send to it. */
export const sietchPars = /* glsl */ `
${sietchWind}
uniform mat3 uOwnTurn;
${SHADE}
// the sun of the desert, then that of the court
vec2 sietchSuns(vec3 world, vec3 n) {
  vec3 p = (uOwn * vec4(world, 1.0)).xyz, m = uOwnTurn * n;
  float w = courtly(p) * uCourtly;
  return vec2(w < 1.0 ? (1.0 - w) * sunOn(p, m) : 0.0, w > 0.0 ? w * courtOn(p, m) : 0.0);
}
uniform sampler2D uCourt_, uAround_;
// share of the sky one sees from there; the light that comes from the walls and the lamps
vec4 sietchAround(vec3 world) {
  vec2 q = (uOwn * vec4(world, 1.0)).xz * vec2(1.0, -1.0), a = (q + vec2(0.0, 110.0)) / 2.5 / 89.0 + 0.5, b = q / 9.0 / 121.0 + 0.5;
  float k = smoothstep(0.42, 0.485, max(abs(a.x - 0.5), abs(a.y - 0.5))), f = smoothstep(0.40, 0.485, max(abs(b.x - 0.5), abs(b.y - 0.5)));
  vec4 v = k < 1.0 ? textureLod(uCourt_, a, 0.0) : vec4(0.0);
  if (k > 0.0) v = mix(v, textureLod(uAround_, b, 0.0), k);
  v = mix(v, vec4(1.0, 0.0, 0.0, 1.0), f);
  return vec4(v.x, uSunE * uDeckAt.z * vec3(1.42, 0.95, 0.60) * v.y * v.y * (3.2 - 2.2 * max(k, smoothstep(42.0, 60.0, q.y))) + vec3(1.0, 0.68, 0.38) * v.z * v.z * 240.0);
}`;
