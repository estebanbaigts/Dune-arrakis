import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';

// The sand a strong wind tears from the crests: each crest sends one puff after the other downwind, that leaves it low
// and dense, stretches, rises a little and thins out. Drawn apart from the desert, as everything that flies.
export const spumeVertex = /* glsl */ `
#define gl_FragCoord vec4(0.0)
${lightPars}
#undef gl_FragCoord
attribute vec4 crest;          // where it leaves the sand; how sharp the crest is, 0: there is none
attribute vec2 seed;           // which puff of it, 0..1; which crest
uniform vec3 uGale;            // how hard it blows now; how far it has carried the sand, metres; without its gusts
varying vec2 vQ;
varying vec2 vAt;
varying vec4 vLight;
varying float vDist;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vQ = position.xy;
  vAt = vec2(0.0);
  vLight = vec4(0.0);
  vDist = 1.0;
  if (crest.w <= 0.0 || uGale.x < 0.03) return;
  float far_ = mix(34.0, 62.0, seed.y), run = uGale.y / far_ + seed.x + seed.y * 7.0, age = fract(run), turn = floor(run);
  float other = fract(sin(turn * 12.9898 + seed.y * 78.233) * 43758.5453);
  // it starts on the lee side of the crest, and the sand under it falls away
  float tall = mix(1.3, 9.0, sqrt(age)) * mix(0.7, 1.3, other), wide = mix(7.0, 26.0, age);
  vec3 p = crest.xyz + vec3(age * far_, tall * 0.42 + 2.2 * age * other - 0.25, (other - 0.5) * 7.0 * (0.4 + age));
  vec3 to = p - cameraPosition;
  vDist = length(to);
  to /= vDist;
  float a = smoothstep(0.0, 0.05, age) * pow(1.0 - age, 1.25) * crest.w * smoothstep(0.12, 0.85, uGale.x * (0.75 + 0.5 * other));
  a *= smoothstep(5.0, 26.0, vDist) * (1.0 - smoothstep(420.0, 520.0, vDist));
  if (a < 0.004) return;
  // long along the wind, as one sees it from here
  vec3 along = vec3(1.0, 0.06, 0.0), up = normalize(cross(cross(to, vec3(0.0, 1.0, 0.0)), to));
  along -= to * dot(along, to);
  float seen = length(along);
  along = seen > 0.05 ? along / seen : normalize(cross(to, up));
  vec3 side = normalize(cross(along, to));
  float long_ = max(wide * seen, 0.8 * tall);
  vAt = position.xy * vec2(long_, tall) / 46.0 + vec2(-0.25 * run, seed.y * 5.3 + 0.37 * turn);
  float mu = max(dot(to, uSunDir), 0.0);
  vec3 light = vec3(0.60, 0.44, 0.28) / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + uSunE * duneShadow(p + vec3(0.0, 1.0, 0.0)) * (0.46 + 0.9 * pow(mu, 6.0)));
  float d;
  vLight = vec4(throughAir(light, p, d), a * wallThrough(p));
  gl_Position = projectionMatrix * viewMatrix * vec4(p + along * position.x * long_ + side * position.y * tall, 1.0);
}`;

export const spumeFragment = /* glsl */ `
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
  float rags = 0.62 * texture2D(uNoise, vAt * vec2(1.0, 1.7)).g + 0.38 * texture2D(uNoise, vAt * vec2(2.7, 4.4) + 0.41).b;
  float a = vLight.a * smoothstep(0.20, 0.78, rags + 0.30 * (1.0 - r2) - 0.14) * (1.0 - r2);
  a *= smoothstep(0.0, 2.5 + 0.02 * vDist, behind() - vDist + 0.5);
  if (a < 0.003) discard;
  gl_FragColor = vec4(clamp(vLight.rgb, 0.0, 6e4), a);
}`;
