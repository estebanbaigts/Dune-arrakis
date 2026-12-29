import { reliefPars } from './company.glsl';
import { lightPars } from './light.glsl';
import { skinPars } from './skin.glsl';

/** Tiling volume: three octaves of Perlin noise, eight cells of the first one a side. */
export const volumeFragment = /* glsl */ `
precision highp float;
precision highp int;
uniform float uLayer;
uniform float uSize;
uint mixed(ivec3 c) {
  uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(c.z) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h = (h ^ (h >> 15)) * 2654435761u;
  return h ^ (h >> 16);
}
float slope(uint h, vec3 p) {
  h &= 15u;
  float u = h < 8u ? p.x : p.y, w = (h == 12u || h == 14u) ? p.x : p.z, v = h < 4u ? p.y : w;
  return ((h & 1u) != 0u ? -u : u) + ((h & 2u) != 0u ? -v : v);
}
float perlin(vec3 p, int n) {
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 w = mix(1.0 - u, u, vec3(c));
    s += w.x * w.y * w.z * slope(mixed((i + c) % n + n * 131), f - vec3(c));
  }
  return 0.982 * s;
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / uSize;
  float s = perlin(p * 8.0, 8) + 0.6 * perlin(p * 16.0, 16) + 0.36 * perlin(p * 32.0, 32);
  gl_FragColor = vec4(0.5 + 0.4 * s, 0.0, 0.0, 1.0);
}`;

/** The world as the metal sees it: sky, haze, sunlit sand. The sun itself is added by the materials. */
export const mirrorFragment = /* glsl */ `
${lightPars}
uniform vec3 uRight, uUp, uAhead;
uniform float uDustHeight;
varying vec2 vUv;
void main() {
  vec3 d = normalize(uAhead + (2.0 * vUv.x - 1.0) * uRight + (2.0 * vUv.y - 1.0) * uUp);
  vec3 col;
  if (d.y > 0.0) {
    float floor_ = uDustHeight / 110000.0;
    float clear = exp(-uDustHeight / sqrt(d.y * d.y + floor_ * floor_) / uVisibility);
    col = mix(horizonDust(d), clearSky(asin(d.y), fromSun(d)), clear);
  } else {
    // dunes: three quarters of the sand in the sun, the rest in the shade of the next crest
    vec3 sand = vec3(0.50, 0.33, 0.19) / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + 0.75 * uSunE * uSunDir.y);
    col = mix(sand, horizonDust(normalize(vec3(d.x, 0.002, d.z))), exp(d.y * 55.0) * 0.9);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/** Its bones, out of a picture: three rows of a matrix each. Up to four of them carry a point. */
const bonesPars = /* glsl */ `
precision highp int;
attribute vec4 skinIndex;
attribute vec4 skinWeight;
uniform highp sampler2D uBones;
#ifdef WING
attribute vec3 bent;           // where its blades go under what they carry
uniform float uLoad;
#endif
mat4x3 boneOf(int b) {
  vec4 x = texelFetch(uBones, ivec2(3 * b, 0), 0), y = texelFetch(uBones, ivec2(3 * b + 1, 0), 0), z = texelFetch(uBones, ivec2(3 * b + 2, 0), 0);
  return mat4x3(x.x, y.x, z.x, x.y, y.y, z.y, x.z, y.z, z.z, x.w, y.w, z.w);
}
mat4x3 carried() {
  mat4x3 m = boneOf(int(skinIndex.x + 0.5)) * skinWeight.x;
  if (skinWeight.y > 0.0) m += boneOf(int(skinIndex.y + 0.5)) * skinWeight.y;
  if (skinWeight.z > 0.0) m += boneOf(int(skinIndex.z + 0.5)) * skinWeight.z;
  if (skinWeight.w > 0.0) m += boneOf(int(skinIndex.w + 0.5)) * skinWeight.w;
  return m;
}
vec3 written() {
#ifdef WING
  return position + bent * uLoad;
#else
  return position;
#endif
}`;

/** The martinet, moved by its bones. MARK: painted over its metal. */
export const craftVertex = /* glsl */ `
${bonesPars}
uniform vec4 uRest;            // from the numbers its points are written in to metres from its heart: how far, how large
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;
varying float vSide;           // 1 on its left, 0 on its right
void main() {
  mat4x3 m = carried();
  vec3 p = m * vec4(written(), 1.0);
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * (mat3(m) * normal));
  vAt = uv;
  vSide = step(0.0, uRest.x + uRest.w * position.x);
  vec4 seen = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * seen;
#ifdef MARK
  // a lighter version of the metal under it must not cover it
  vec4 over = projectionMatrix * vec4(seen.xyz * (1.0 - max(0.012 / length(seen.xyz), 0.0008)), 1.0);
  gl_Position.z = over.z / over.w * gl_Position.w;
#endif
}`;

/** What the sun sees of it. */
export const craftCastVertex = /* glsl */ `
${bonesPars}
void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(carried() * vec4(written(), 1.0), 1.0); }`;

const surfacePars = /* glsl */ `
${skinPars}
uniform vec4 uGouffreAt;
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of it
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform float uGroundY;        // how high the sand is under it, metres
uniform vec4 uFlames[2];       // the fire behind its jets, left and right: where, how bright
varying vec2 vAt;
varying float vSide;
float sunOn(vec3 flat_) {
  float sun = dot(flat_, uSunDir) > -0.05 ? duneShadow(vWorld) : 0.0;
  if (sun > 0.0) sun *= stoneShadow(vWorld, flat_);
  if (sun > 0.0 && uGouffreAt.w > 0.0) sun *= shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_);
  return sun;
}
// its own fire on its metal
vec3 fired(vec3 n) {
  vec3 light = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    if (uFlames[i].w <= 0.0) continue;
    vec3 to = uFlames[i].xyz - vWorld;
    float far2 = dot(to, to) + 0.35;
    light += vec3(1.0, 0.36, 0.07) * uFlames[i].w * max(0.2 + 0.8 * dot(n, to) / sqrt(far2), 0.0) / far2;
  }
  return light;
}`;

/** Its metal, its worn paint and its embers, as Blender made them, in the light of the site. */
export const craftFragment = /* glsl */ `
${surfacePars}
#ifndef BARE
uniform sampler2D uColour;
#endif
uniform vec3 uTint;
uniform vec3 uGlows;           // what shines of it by itself
uniform vec2 uFire;            // how much of it does: on its left, on its right
#ifdef EMBER
uniform sampler2D uEmber;
#endif
#if !defined(MARK) && !defined(EMBER)
uniform sampler2D uShine;      // open air seen, roughness, metal
${reliefPars}
#endif
void main() {
  vec3 away = vWorld - cameraPosition, v = -normalize(away), flat_ = normalize(vNormalW);
  if (!gl_FrontFacing) flat_ = -flat_;
  float fire = mix(uFire.y, uFire.x, vSide);
#ifdef EMBER
  // nothing but its own light; put out, it is black glass
  vec3 n = flat_;
  float nv = max(dot(n, v), 0.03);
  vec2 ab = lobe(0.6, nv);
  vec3 light = around(reflect(-v, n), 0.6) * (0.04 * ab.x + ab.y) * 0.5 + texture2D(uEmber, vAt).rgb * uGlows * fire;
#else
  vec4 paint = texture2D(uColour, vAt);
#ifdef MARK
  // seen through where it is worn: a pixel in so many, never the same ones
  if (paint.a <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn)) discard;
  vec3 n = flat_, shine = vec3(1.0, 0.6, 0.0);
#else
  vec3 n = relief(flat_, away, vAt), shine = texture2D(uShine, vAt).rgb;
#endif
  vec3 rho = paint.rgb * uTint;
  // a relief finer than the pixels makes what shines duller
  vec3 dx = dFdx(n), dy = dFdy(n);
  float spread = min(0.35 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  // little comes from the sand it stands on, in its own shadow
  float open = (0.06 + 0.94 * shine.r) * (1.0 - 0.6 * (0.5 - 0.5 * n.y) * (1.0 - smoothstep(0.5, 4.5, vWorld.y - uGroundY))), rough = clamp(shine.g, 0.1, 1.0), metal = shine.b, nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0);
  float bright = max(rho.r, max(rho.g, rho.b)), f0 = mix(0.04, bright, metal);
  vec3 body = rho * (1.0 - metal) / PI, tint = mix(vec3(1.0), rho / max(bright, 1e-3), metal);
  vec2 ab = lobe(rough, nv);
  vec3 light = body * skyIrradiance(n) * open + around(reflect(-v, n), rough) * tint * (f0 * ab.x + ab.y) * open;
  float sun = nl > 0.0 ? sunOn(flat_) : 0.0;
  if (sun > 0.0) light += uSunE * sun * (body * nl + tint * glint(n, v, nl, nv, rough, f0, spread));
  light += (fired(n) + lampsOn(vWorld, n)) * (body + 0.12 * tint * f0) * shine.r + uGlows * fire;
#endif
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;

/** The canopy: dark amber, a little of what is behind it, and the desert in it. Alpha: how much of that it hides. */
export const glassFragment = /* glsl */ `
${surfacePars}
uniform vec4 uGlass;           // its colour, how much it hides
void main() {
  vec3 v = normalize(cameraPosition - vWorld), n = normalize(vNormalW);
  if (!gl_FrontFacing) discard;
  float nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0), k = 1.0 - nv, k2 = k * k, mirror = 0.04 + 0.96 * k2 * k2 * k;
  float sun = nl > 0.0 ? sunOn(n) : 0.0;
  vec3 light = uGlass.rgb / PI * (skyIrradiance(n) + uSunE * sun * nl) * uGlass.a + around(reflect(-v, n), 0.07) * mirror;
  if (sun > 0.0) light += uSunE * sun * min(glint(n, v, nl, nv, 0.09, 0.04, 0.0), 40.0);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), mix(uGlass.a, 1.0, mirror));
}`;

/** Length of a flame, in lengths of the one at rest: all the work is for the jets, they burn far behind the craft. */
const flamePars = /* glsl */ `
float flameOf(float lit) { return (0.22 + 0.78 * lit) * (1.0 + 1.4 * lit * lit); }`;

/** The fire of its jets: two skins, one in the other, that leave each nozzle. */
export const plumeVertex = /* glsl */ `
attribute vec4 gas;            // along it, 0..1; the skin inside: 1; which jet: 1 the left one, -1 the right one; how wide it is there, in nozzles
uniform vec3 uNozzle;
uniform vec4 uWay;             // which way it leaves, how wide the nozzle is
uniform float uLong;           // metres, of the one at rest
uniform vec2 uJets;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;
varying vec2 vGas;
flat varying float vLit;
${flamePars}
void main() {
  vec3 side = vec3(gas.z, 1.0, 1.0), way = uWay.xyz * side;
  vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), way)), y = cross(way, x);
  vLit = gas.z > 0.0 ? uJets.x : uJets.y;
  vec3 out_ = x * position.x + y * position.y;
  float along = gas.x * uLong * flameOf(vLit);
  vec3 p = uNozzle * side + way * along + out_ * gas.w * uWay.w * (0.86 + 0.14 * vLit);
  vRest = p;
  vGas = gas.xy;
  vNormalW = mat3(modelMatrix) * out_;
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const plumePars = /* glsl */ `
${lightPars}
precision highp sampler3D;
uniform sampler3D uVolume;
uniform float uFlow;           // how far the gas has streamed, metres
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;
varying vec2 vGas;
flat varying float vLit;
${flamePars}
float mr(float x, float a, float b, float c, float d) { return mix(c, d, smoothstep(a, b, x)); }
// how much gas the look goes through
float gasSeen(out vec3 tint) {
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  float x = clamp(vGas.x, 0.0, 1.0), core = vGas.y;
  float deep = pow(clamp(abs(dot(n, v)), 0.0, 1.0), 1.8);
  vec3 q = vec3(vRest.x * 6.0, vRest.y * 6.0, (vRest.z + uFlow / 1.6) * 1.6);
  float turbulence = 0.5 + 0.6 * ((texture(uVolume, q / 8.0).r - 0.5) + 0.216 * (texture(uVolume, q + vec3(0.39, 0.71, 0.16)).r - 0.5));
  float fade = pow(1.0 - x, mix(2.2, 1.5, core));
  float diamond = pow(0.5 + 0.5 * cos(x * 6.2832 * 7.5 * sqrt(max(flameOf(vLit), 1.0))), 2.0) * core;
  vec3 sheath = mix(mix(vec3(1.0, 0.42, 0.030), vec3(1.0, 0.27, 0.010), clamp(x / 0.35, 0.0, 1.0)), vec3(0.80, 0.110, 0.002), clamp((x - 0.35) / 0.65, 0.0, 1.0));
  vec3 inner = mix(mix(vec3(1.0, 0.80, 0.34), vec3(1.0, 0.54, 0.09), clamp(x / 0.6, 0.0, 1.0)), vec3(1.0, 0.32, 0.02), clamp((x - 0.6) / 0.4, 0.0, 1.0));
  tint = mix(sheath, inner, core);
  return deep * fade * mr(turbulence, 0.30, 0.72, 0.45, 1.15) * (mix(0.34, 0.55, core) + 0.9 * diamond);
}`;
/** What is behind it is seen through amber gas ... */
export const plumeTintFragment = /* glsl */ `
${plumePars}
void main() {
  vec3 tint;
  float d = gasSeen(tint);
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.62, 0.22, 0.035), clamp(d * 2.0 * pow(max(vLit, 0.0), 0.6), 0.0, 1.0)), 1.0);
}`;
/** ... and it shines, with the diamonds of a gas that leaves faster than sound. */
export const plumeShineFragment = /* glsl */ `
${plumePars}
uniform float uFlame;
void main() {
  vec3 tint;
  float d = gasSeen(tint);
  gl_FragColor = vec4(clamp(tint * d * pow(max(vLit, 0.0), 1.4) * uFlame * exp(-distance(cameraPosition, vWorld) / uVisibility), 0.0, 6e4), 0.0);
}`;
