import { skinPars } from './worm.glsl';

/** What a hand holds of the sand (company/Handful.ts): in its hollow, and what runs out of it. x to the thumb, y out of the palm, z along the fingers. */
export const heapVertex = /* glsl */ `
uniform float uFull;           // 0..1
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vIn;
varying float vOut;
float lump(vec3 p) { return sin(p.x * 2.3 + 1.0) * sin(p.z * 1.9 + 0.4) + 0.5 * sin(p.x * 5.1 - p.z * 3.7); }
void main() {
  float grows = pow(max(uFull, 1e-3), 0.4);
  // a heap slides at its sides: more of a cone than of a ball
  vec3 p = position, half_ = vec3(0.037, 0.027, 0.05) * vec3(grows, grows * (0.45 + 0.55 * uFull), grows);
  float up = max(p.y, 0.0);
  p.y = p.y > 0.0 ? mix(up, 1.0 - length(p.xz), 0.5) : p.y;
  p *= 1.0 + 0.07 * lump(p * 2.0);
  vIn = p * half_;
  vec3 n = normalize(vec3(normal.x / half_.x, normal.y / half_.y, normal.z / half_.z));
  vWorld = (modelMatrix * vec4(vIn, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * n);
  vOut = 1.0;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

export const spillVertex = /* glsl */ `
attribute vec4 seed;           // 0..1: which part of the hand it leaves, when, how big it is
uniform vec3 uFrom;            // the hand, metres; how fast it goes, metres per second
uniform vec3 uGoing;
uniform float uSpills;         // 0..1
uniform float uBeat;           // seconds
uniform float uSand;           // how high the sand is under it
uniform vec2 uVeilTexel;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vIn;
varying float vOut;
const float LAST = 0.42;       // seconds
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vWorld = vNormalW = vIn = vec3(0.0);
  vOut = 0.0;
  float beat = uBeat / LAST + seed.w, u = fract(beat), t = u * LAST, turn = floor(beat);
  if (fract(seed.z * 7.31 + turn * 0.618) > uSpills) return;
  float a = 6.2831853 * fract(seed.x + turn * 0.377), r = 0.034 + 0.012 * seed.y;
  vec3 from = uFrom - uGoing * t + vec3(cos(a) * r, -0.018, sin(a) * r);
  vWorld = from + vec3(cos(a), 0.0, sin(a)) * 0.05 * t * seed.y - vec3(0.0, 4.905 * t * t, 0.0);
  if (vWorld.y < uSand) return;
  vNormalW = normalize(vec3(cos(a), 0.6, sin(a)));
  vIn = vec3(position.xy, seed.z);
  vec4 view = viewMatrix * vec4(vWorld, 1.0);
  float size = mix(0.0005, 0.0013, seed.z * seed.z), wide = max(size * projectionMatrix[1][1] / max(-view.z, 0.05), 1.1 * uVeilTexel.y);
  gl_Position = projectionMatrix * view;
  gl_Position.xy += position.xy * vec2(uVeilTexel.x / uVeilTexel.y, 1.0 + 3.0 * t) * wide * gl_Position.w;
}`;

export const handfulFragment = /* glsl */ `
${skinPars}
uniform sampler2D uGrain;      // tone, slope east, slope north, number of the grain
uniform float uRich;           // 0..1: how much of it is spice
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of whoever holds it
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
varying vec3 vIn;
varying float vOut;            // 1: in the hand
void main() {
  vec3 v = normalize(cameraPosition - vWorld), n = normalize(vNormalW);
  if (vOut < 0.5 && dot(vIn.xy, vIn.xy) > 1.0) discard;
  vec2 at = vOut > 0.5 ? vIn.xz + 0.4 * vIn.yy : vec2(vIn.z, 0.37 * vIn.z);
  // grains, and the crumbs they make
  vec4 g = texture2D(uGrain, at / 0.13), lumps = texture2D(uGrain, at.yx / 0.45 + 0.31);
  if (vOut > 0.5) n = normalize(n + 1.5 * vec3(g.g - 0.5, 0.0, g.b - 0.5) + 1.5 * vec3(lumps.g - 0.5, 0.0, lumps.b - 0.5));
  // grain by grain: sand, or spice
  vec3 rho = mix(vec3(0.52, 0.31, 0.15), vec3(0.42, 0.125, 0.026), smoothstep(-0.12, 0.12, clamp(0.3 + 0.32 * uRich, 0.0, 0.85) - g.a));
  rho *= (0.3 + 1.4 * g.r) * (0.55 + 0.9 * lumps.r);
  // it lies in a hollow
  float open = vOut > 0.5 ? mix(0.3, 1.0, smoothstep(0.0, 0.019, vIn.y)) : 1.0;
  float nl = max(dot(n, uSunDir), 0.0), sun = duneShadow(vWorld);
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld + 0.006 * uSunDir, n);
  vec3 light = rho / PI * (skyIrradiance(n) * open + uSunE * sun * mix(0.5, nl, vOut));
  // a flake now and then turns its flat side to the sun
  float flake = step(0.93, fract(g.a * 91.7)) * uRich;
  vec3 face = normalize(n + 0.9 * (fract(g.a * vec3(913.7, 2711.3, 5417.9)) - 0.5));
  light += uSunE * sun * flake * vec3(1.0, 0.55, 0.2) * 1.2 * smoothstep(0.95, 0.995, dot(face, normalize(uSunDir + v)));
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;
