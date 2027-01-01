import { groundPars } from './ground.glsl';
import { lightPars } from './light.glsl';

// Sand snakes: saltating grains gathered in thin sinuous streamers running
// over the ripples. Sheets draped on the relief around the camera, drawn apart
// from the desert and laid over it: they know what they pass in front of from
// its distances, and melt into it instead of cutting it.
export const behindPars = /* glsl */ `
uniform sampler2D uBehind;     // the finished desert, packed distance in alpha
uniform vec2 uVeilTexel;
// one point, not an average: next to the craft or the Gouffre, whose distances are below zero, that would be anything
float behind() {
  ivec2 n = textureSize(uBehind, 0);
  return -1500.0 * log(max(1.0 - abs(texelFetch(uBehind, min(ivec2(gl_FragCoord.xy * uVeilTexel * vec2(n)), n - 1), 0).a), 1e-5));
}`;

export const driftVertex = /* glsl */ `
uniform vec2 uFocus;
uniform float uLift;
varying vec3 vWorld;
varying float vRim;
${groundPars}
void main() {
  vec2 xz = uFocus + position.xy;
  vRim = 1.0 - smoothstep(0.55, 1.0, length(position.xy) / 130.0);
  vWorld = vec3(xz.x, groundHeight(xz, 0) + uLift, xz.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

export const driftFragment = /* glsl */ `
${lightPars}
${behindPars}
uniform sampler2D uStreamers;  // R filaments, G haze: 36 m along the wind, 9 m across
uniform sampler2D uNoise;
uniform float uTime;
uniform float uRun;            // how far the wind has taken the grains, metres
uniform vec3 uGale;            // how hard it blows, 0: as it always does
uniform float uOpacity;
uniform float uLayer;
uniform float uStrength;
varying vec3 vWorld;
varying float vRim;
void main() {
  if (vRim < 0.003) discard;
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  // soft where it meets the ground or a stone; no sheet right in front of the lens
  float clear = smoothstep(0.0, 0.2 + 0.015 * dist, behind() - dist) * smoothstep(0.6, 3.5, dist);
  if (clear <= 0.0) discard;
  vec2 g = vec2(vWorld.x - uRun * (0.46 - 0.06 * uLayer), -vWorld.z);
  float sway = (textureLod(uNoise, vec2(g.x, g.y * 1.3 + uTime * 0.4) / 150.0 + 0.21 * uLayer, 3.0).r - 0.5) * 10.0;
  vec2 q = vec2(g.x / 36.0, (g.y + sway) / 9.0) + uLayer * vec2(0.37, 0.61);
  float thread = texture2D(uStreamers, q).r;
  // a second pattern slides under the first: filaments open and close as they run
  float haze = texture2D(uStreamers, q * vec2(0.63, 0.71) + vec2(uTime * 0.016, 0.43)).g;
  float gust = smoothstep(0.40 - 0.24 * uGale.x, 0.62 - 0.16 * uGale.x, texture2D(uNoise, vec2(g.x * 0.8 + uTime * 1.3, g.y) / 230.0 + 0.13 * uLayer).b);
  float a = (thread * (0.25 + 1.0 * haze) + (0.13 + 0.26 * uGale.x) * haze) * gust * uOpacity * vRim * uStrength * clear;
  if (a < 0.002) discard;
  vec3 rho = vec3(0.52, 0.36, 0.215);
  float mu = max(dot(-toEye / dist, uSunDir), 0.0);
  // grains lit from behind glow; where the wind lifts many of them, each is lit by the others too
  float through = 0.13 + 0.34 * pow(mu, 6.0) + uGale.x * (0.13 + 0.20 * pow(mu, 3.0));
  vec3 light = rho / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) * 1.1 + uSunE * duneShadow(vWorld + vec3(0.0, 0.3, 0.0)) * through);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), a * wallThrough(vWorld));
}`;
