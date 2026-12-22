import { lightPars } from './light.glsl';

// Sand snakes: saltating grains gathered in thin sinuous streamers running
// over the ripples. Sheets draped on the relief around the camera, drawn apart
// from the desert and laid over it: they know what they pass in front of from
// its distances, and melt into it instead of cutting it.
export const behindPars = /* glsl */ `
uniform sampler2D uBehind;     // the finished desert, packed distance in alpha
uniform vec2 uVeilTexel;
float behind() { return -1500.0 * log(max(1.0 - texture2D(uBehind, gl_FragCoord.xy * uVeilTexel).a, 1e-5)); }`;

export const driftVertex = /* glsl */ `
uniform highp sampler2D uHeights;
uniform float uErgExtent;
uniform vec2 uFocus;
uniform float uLift;
varying vec3 vWorld;
varying float vRim;
vec4 cubic(float t) {
  float t2 = t * t, t3 = t2 * t;
  return 0.5 * vec4(-t3 + 2.0 * t2 - t, 3.0 * t3 - 5.0 * t2 + 2.0, -3.0 * t3 + 4.0 * t2 + t, t3 - t2);
}
float ground(vec2 xz) {
  ivec2 n = textureSize(uHeights, 0);
  vec2 q = clamp(vec2(xz.x + uErgExtent * 0.5, -xz.y + uErgExtent * 0.5) / uErgExtent * vec2(n) - 0.5, vec2(1.0), vec2(n) - 3.001);
  ivec2 i = ivec2(floor(q));
  vec4 wx = cubic(q.x - float(i.x)), wy = cubic(q.y - float(i.y));
  float h = 0.0;
  for (int r = 0; r < 4; r++)
    for (int c = 0; c < 4; c++) h += wy[r] * wx[c] * texelFetch(uHeights, i + ivec2(c - 1, r - 1), 0).r;
  return h;
}
void main() {
  vec2 xz = uFocus + position.xy;
  vRim = 1.0 - smoothstep(0.55, 1.0, length(position.xy) / 130.0);
  vWorld = vec3(xz.x, ground(xz) + uLift, xz.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

export const driftFragment = /* glsl */ `
${lightPars}
${behindPars}
uniform sampler2D uStreamers;  // R filaments, G haze: 36 m along the wind, 9 m across
uniform sampler2D uNoise;
uniform float uTime;
uniform float uWind;           // m/s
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
  vec2 g = vec2(vWorld.x - uTime * uWind * (0.46 - 0.06 * uLayer), -vWorld.z);
  float sway = (textureLod(uNoise, vec2(g.x, g.y * 1.3 + uTime * 0.4) / 150.0 + 0.21 * uLayer, 3.0).r - 0.5) * 10.0;
  vec2 q = vec2(g.x / 36.0, (g.y + sway) / 9.0) + uLayer * vec2(0.37, 0.61);
  float thread = texture2D(uStreamers, q).r;
  // a second pattern slides under the first: filaments open and close as they run
  float haze = texture2D(uStreamers, q * vec2(0.63, 0.71) + vec2(uTime * 0.016, 0.43)).g;
  float gust = smoothstep(0.40, 0.62, texture2D(uNoise, vec2(g.x * 0.8 + uTime * 1.3, g.y) / 230.0 + 0.13 * uLayer).b);
  float a = (thread * (0.25 + 1.0 * haze) + 0.13 * haze) * gust * uOpacity * vRim * uStrength * clear;
  if (a < 0.002) discard;
  vec3 rho = vec3(0.52, 0.36, 0.215);
  float mu = max(dot(-toEye / dist, uSunDir), 0.0);
  float through = 0.13 + 0.34 * pow(mu, 6.0);            // grains lit from behind glow
  vec3 light = rho / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) * 1.1 + uSunE * duneShadow(vWorld + vec3(0.0, 0.3, 0.0)) * through);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), a);
}`;
