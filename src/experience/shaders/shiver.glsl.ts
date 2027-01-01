import { behindPars } from './drift.glsl';
import { groundPars } from './ground.glsl';
import { lightPars } from './light.glsl';

// Sand that trembles: its grains hop where they lie, each to its own beat, a few centimetres high. They belong to the
// ground: one finds the same ones again and again in a square that goes with the eye.
export const shiverVertex = /* glsl */ `
#define gl_FragCoord vec4(0.0)
${lightPars}
#undef gl_FragCoord
${groundPars}
attribute vec4 seed;           // where it lies, 0..1; what it is like, 0..1
uniform float uSide;           // side of the square, metres
uniform float uQuake;          // 0..1
uniform float uBeat;           // seconds
uniform float uLit;            // 0..1: how much of the sun nothing large hides from the eye
uniform vec2 uVeilTexel;
varying vec2 vQ;
varying vec4 vLight;           // light it sends, opacity
varying float vDist;
float chance(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vQ = position.xy;
  vLight = vec4(0.0);
  vDist = 1.0;
  vec2 ahead = -0.4 * uSide * vec2(viewMatrix[0][2], viewMatrix[2][2]);
  vec2 q = fract(seed.xy - (cameraPosition.xz + ahead) / uSide) - 0.5, e = abs(q);
  float inside = 1.0 - smoothstep(0.32, 0.5, max(e.x, e.y)), late = 0.55 * seed.w;
  float awake = smoothstep(late, late + 0.3, uQuake) * inside;
  if (awake <= 0.0) return;
  vec2 xz = cameraPosition.xz + ahead + q * uSide;
  float beat = uBeat * mix(2.4, 4.4, seed.z) + 31.0 * seed.w, hop = floor(beat), u = beat - hop;
  float a = 6.2832 * chance(hop + 91.7 * seed.z), high = chance(hop * 1.7 + 57.3 * seed.w);
  high = mix(0.014, 0.15, high * high * high) * (0.35 + 0.65 * uQuake);
  xz += vec2(cos(a), sin(a)) * (u - 0.5) * 0.9 * high;
  vec3 world = vec3(xz.x, groundHeight(xz, 0) + 0.006 + high * 4.0 * u * (1.0 - u), xz.y);
  vec4 view = viewMatrix * vec4(world, 1.0);
  vDist = length(view.xyz);
  if (view.z > -0.5) return;
  float size = mix(0.0018, 0.0056, chance(seed.z * 77.1)), wide = size * projectionMatrix[1][1] / -view.z;
  // never thinner than the picture can show: then it is only fainter
  float drawn = max(wide, 1.4 * uVeilTexel.y);
  gl_Position = projectionMatrix * view;
  gl_Position.xy += position.xy * drawn * vec2(uVeilTexel.x / uVeilTexel.y, 1.0) * gl_Position.w;
  gl_Position.z = 0.0;
  // lit from behind us it shows the side the sun is on; against the light it glows
  float mu = dot(normalize(world - cameraPosition), uSunDir), shown = 0.25 + 0.55 * pow(0.5 - 0.5 * mu, 1.5) + 0.75 * pow(max(mu, 0.0), 3.0);
  vec3 light = vec3(0.52, 0.36, 0.215) / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + uSunE * uLit * duneShadow(world) * shown);
  float d;
  vLight = vec4(throughAir(light, world, d), awake * min(pow(wide / drawn, 0.8), 1.0) * smoothstep(0.0, 0.12, u * (1.0 - u) * 4.0) * wallThrough(world));
}`;

export const shiverFragment = /* glsl */ `
precision highp float;
${behindPars}
varying vec2 vQ;
varying vec4 vLight;
varying float vDist;
void main() {
  float a = vLight.a * (1.0 - smoothstep(0.3, 1.0, dot(vQ, vQ)));
  a *= smoothstep(-0.12, 0.02, behind() - vDist);
  if (a < 0.003) discard;
  gl_FragColor = vec4(clamp(vLight.rgb, 0.0, 6e4), a);
}`;
