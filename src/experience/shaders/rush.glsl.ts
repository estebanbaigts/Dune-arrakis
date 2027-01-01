import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';

// What hangs in the air of the erg and goes by when one rushes through it: grains of sand, each drawn along the way it
// takes across the picture while a shutter would stay open; veils of dust, large and thin. None of them moves but with
// the wind: they are found again and again in a box that goes with the eye.
const boxPars = /* glsl */ `
#define gl_FragCoord vec4(0.0)
${lightPars}
#undef gl_FragCoord
attribute vec4 seed;           // where it hangs, 0..1; what it is like, 0..1
uniform vec3 uBox;             // metres
uniform vec3 uDrift;           // how far the wind has taken the air, metres
uniform float uRush;           // 0..1
varying float vDist;
// where it is, seen from the eye; how much of it is left at the edge of the box
vec3 around(out float inside) {
  vec3 ahead = -0.36 * uBox * vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 q = fract(seed.xyz + (uDrift - cameraPosition - ahead) / uBox) - 0.5, e = abs(q);
  inside = 1.0 - smoothstep(0.34, 0.5, max(e.x, max(e.y, e.z)));
  return q * uBox + ahead;
}
const vec3 SAND = vec3(0.52, 0.36, 0.215);`;

export const grainVertex = /* glsl */ `
${boxPars}
uniform vec3 uFlow;            // how far the eye goes while the shutter is open, metres
uniform vec2 uVeilTexel;
varying vec2 vQ;
varying vec4 vLight;           // light it sends, opacity
const float LAST = 2.3;        // the eye keeps a bright grain for longer than the film does
void main() {
  float inside;
  vec3 p = around(inside);
  vDist = length(p);
  vec3 a = (viewMatrix * vec4(p, 0.0)).xyz, b = (viewMatrix * vec4(p + LAST * uFlow, 0.0)).xyz;
  const float LENS = -0.7;
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vQ = position.xy;
  vLight = vec4(0.0);
  if (min(a.z, b.z) > LENS || inside <= 0.0) return;
  // only what is in front of the lens
  if (a.z > LENS) a = mix(b, a, (b.z - LENS) / (b.z - a.z));
  if (b.z > LENS) b = mix(a, b, (a.z - LENS) / (a.z - b.z));
  vec2 lens = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vec2 from = a.xy * lens / -a.z, to = b.xy * lens / -b.z;
  vec2 round_ = vec2(lens.y / lens.x, 1.0), way = (to - from) * round_;
  float run = length(way);
  way = run > 1e-5 ? way / run : vec2(1.0, 0.0);
  // a few are large, soft and close to nothing: out of focus
  float kind = fract(seed.w * 17.0), soft = step(0.93, kind);
  float size = mix(0.010 + 0.022 * kind * kind, 0.075, soft);
  // never thinner than the picture can show, nor than so much of its height: then it is only fainter; never a beam either
  float z = mix(-a.z, -b.z, 0.5 + 0.5 * position.x), wide = size * lens.y / z, least = max(1.5 * uVeilTexel.y, 0.0026);
  float drawn = clamp(wide, least, 0.024);
  vec2 at = mix(from, to, 0.5 + 0.5 * position.x) + (vec2(-way.y, way.x) * position.y + way * position.x) * drawn / round_;
  gl_Position = vec4(at, 0.0, 1.0);
  vec3 world = cameraPosition + p;
  // in the light of a low sun a grain in the air is brighter than the sand under it, and it glows against the light
  float mu = max(dot(p / vDist, uSunDir), 0.0);
  vec3 light = SAND / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + uSunE * duneShadow(world) * (0.8 + 1.2 * pow(mu, 4.0)));
  float d;
  vLight.rgb = throughAir(light, world, d);
  // most of them hardly show, a few shine; they come one after the other as the craft gathers speed. One feels it by the
  // sides of the picture: ahead, where they hardly seem to move yet, they leave the desert as clear as it was
  float shine = fract(seed.w * 5.0), late = 0.75 * fract(seed.w * 29.0);
  vLight.a = mix(0.06 + 0.85 * pow(shine, 3.2), 0.16, soft) * smoothstep(late, late + 0.25, uRush);
  vLight.a *= inside * smoothstep(0.9, 3.4, vDist) * pow(min(wide / drawn, 1.0), 0.6) * smoothstep(0.05, 0.3, run);
}`;

export const grainFragment = /* glsl */ `
precision highp float;
${behindPars}
varying vec2 vQ;
varying vec4 vLight;
varying float vDist;
void main() {
  float a = vLight.a * (1.0 - vQ.y * vQ.y) * smoothstep(1.0, 0.25, abs(vQ.x));
  a *= smoothstep(0.0, 0.5, behind() - vDist);
  if (a < 0.003) discard;
  gl_FragColor = vec4(clamp(vLight.rgb, 0.0, 6e4), a);
}`;

export const veilVertex = /* glsl */ `
${boxPars}
varying vec2 vQ;
varying vec2 vAt;
varying vec4 vLight;
void main() {
  float inside;
  vec3 p = around(inside);
  vDist = length(p);
  vec3 v = -p / vDist;
  // flat sheets, longer than they are high: from above one sees how far they reach
  float k = fract(seed.w * 11.0), wide = mix(55.0, 135.0, fract(seed.w * 5.0)), high = wide * mix(0.1, 0.2, k);
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), v)), up = cross(v, right);
  float tall = length(vec2(high * length(v.xz), 0.5 * wide * v.y));
  vQ = position.xy;
  vAt = position.xy * vec2(0.11, 0.2 * tall / wide) * mix(0.8, 1.3, k) + seed.xy;
  float mu = max(dot(-v, uSunDir), 0.0);
  vec3 world = cameraPosition + p;
  vec3 light = SAND / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + uSunE * duneShadow(world) * (0.3 + 0.75 * pow(mu, 5.0)));
  float d;
  vLight = vec4(throughAir(light, world, d), uRush * inside * smoothstep(5.0, 45.0, vDist) * mix(0.14, 0.3, fract(seed.w * 3.0)) * wallThrough(world));
  gl_Position = vLight.a > 0.0 ? projectionMatrix * viewMatrix * vec4(world + right * position.x * wide + up * position.y * tall, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

export const veilFragment = /* glsl */ `
precision highp float;
${behindPars}
uniform sampler2D uNoise;
varying vec2 vQ;
varying vec2 vAt;
varying vec4 vLight;
varying float vDist;
void main() {
  float r2 = dot(vQ, vQ);
  if (r2 >= 1.0) discard;
  float rags = 0.74 * texture2D(uNoise, vAt).g + 0.26 * texture2D(uNoise, vAt * 2.6 + 0.37).b;
  // rags, not ovals: the closer to its edge, the more of it is torn away
  float a = vLight.a * smoothstep(0.0, 0.5, rags * (1.0 - 0.5 * r2) - 0.22 - 0.2 * r2) * (1.0 - r2);
  a *= smoothstep(0.0, 14.0, behind() - vDist);
  if (a < 0.003) discard;
  gl_FragColor = vec4(clamp(vLight.rgb, 0.0, 6e4), a);
}`;
