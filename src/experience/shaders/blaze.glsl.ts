import { behindPars } from './drift.glsl';
import { wallPars } from './tempest.glsl';

// The flame at the mouth of an arm. Two pictures of the same fire: a tongue along the barrel, for whoever stands beside it,
// and a flower around it, for whoever looks along it. Each kind has its own number of petals, and never twice the same.
// All of it is laid over the finished picture, as fine as the screen: its colours are those one sees.
export const blazeVertex = /* glsl */ `
${wallPars}
attribute vec4 at;             // the mouth, how large it is, metres
attribute vec4 way;            // where it goes; how old it is, 0..1
attribute vec4 like;           // chance; petals; how long the tongue is, next to its width; the flower, 1, or the tongue, 0
varying vec2 vUv;
flat varying vec4 vLike;    // the same all over: what chance gives must not change from one pixel to the next
varying float vAge;
varying float vDist;
varying float vSeen;
void main() {
  vUv = position.xy;
  vLike = like;
  vAge = way.w;
  vec3 m = (viewMatrix * vec4(at.xyz, 1.0)).xyz, a = normalize(mat3(viewMatrix) * way.xyz);
  vec3 look = normalize(m);
  float along = abs(dot(a, look));
  float size = at.w * (0.72 + 0.5 * vAge);
  vec3 p;
  if (like.w > 0.5) {
    // the flower faces the eye, a little turned towards where the barrel goes
    vec3 n = normalize(mix(-look, a * -sign(dot(a, look)), 0.35));
    vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), n)), y = cross(n, x);
    p = m + (x * position.x + y * position.y) * size;
    vSeen = 0.35 + 0.65 * along * along;
  } else {
    vec3 side = cross(a, look);
    side = length(side) > 1e-3 ? normalize(side) : vec3(1.0, 0.0, 0.0);
    p = m + a * (0.5 + 0.5 * position.x) * size * like.z + side * position.y * size * 0.55;
    vSeen = smoothstep(1.0, 0.75, along);
  }
  vSeen *= wallThrough(at.xyz);
  vDist = length(p);
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`;

export const blazeFragment = /* glsl */ `
precision highp float;
${behindPars}
uniform float uOpen;           // 0 black .. 1 the eyes are open
varying vec2 vUv;
flat varying vec4 vLike;    // the same all over: what chance gives must not change from one pixel to the next
varying float vAge;
varying float vDist;
varying float vSeen;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float soft(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float turbulent(vec2 p) { return 0.55 * soft(p) + 0.3 * soft(2.1 * p + 7.0) + 0.15 * soft(4.3 * p + 13.0); }
void main() {
  float chance = vLike.x, hot, ring = 0.0;
  if (vLike.w > 0.5) {
    float r = length(vUv), a = atan(vUv.y, vUv.x) + 6.2832 * chance;
    // each petal is longer or shorter than the next
    float k = vLike.y, one = floor(a * k / 6.2832 + 0.5);
    float petal = pow(abs(cos(0.5 * a * k)), 5.0) * (0.55 + 0.45 * hash(vec2(one, chance * 91.0)));
    float edge = 0.2 + 0.78 * petal + 0.2 * (turbulent(vec2(a * 2.2, 3.0 * r - 3.0 * vAge) + 40.0 * chance) - 0.5);
    hot = 1.0 - r / max(edge, 0.05);
    // threads of fire in each, from the mouth out
    hot *= 0.72 + 0.5 * soft(vec2(a * 9.0, 1.5 * r - 5.0 * vAge) + 70.0 * chance);
    // what it pushes away before it: a ring of air that shines a moment
    ring = vLike.z > 3.0 ? smoothstep(0.09, 0.0, abs(r - 0.25 - 0.75 * vAge)) * (1.0 - vAge) * 0.22 : 0.0;
  } else {
    float u = 0.5 + 0.5 * vUv.x;
    float torn = turbulent(vec2(5.0 * u - 4.0 * vAge, 2.4 * vUv.y) + 40.0 * chance);
    float wide = (0.16 + 0.75 * sqrt(u)) * smoothstep(1.02, 0.45, u + 0.5 * (torn - 0.5)) * (0.55 + 0.8 * torn);
    // it swells twice before it is torn off
    wide *= 1.0 + 0.3 * sin(14.0 * u + 6.0 * chance);
    hot = 1.0 - abs(vUv.y) / max(wide, 0.02);
    // nothing of it is cut where its picture ends
    hot *= smoothstep(0.0, 0.05, u) * smoothstep(1.0, 0.82, u);
  }
  hot = clamp(hot, 0.0, 1.0) * (1.0 - 0.75 * vAge);
  if (hot <= 0.0 && ring <= 0.0) discard;
  // white at its heart, gold, then the red of embers
  vec3 c = mix(vec3(0.62, 0.07, 0.01), vec3(0.98, 0.33, 0.05), smoothstep(0.02, 0.24, hot));
  c = mix(c, vec3(1.0, 0.68, 0.27), smoothstep(0.2, 0.5, hot));
  c = mix(c, vec3(1.0, 0.96, 0.86), smoothstep(0.45, 0.75, hot));
  float light = smoothstep(0.0, 0.2, hot) * (1.0 - 0.6 * vAge * vAge);
  float seen = vSeen * smoothstep(-0.2, 0.05, behind() - vDist) * uOpen;
  // what one aims at, in the middle of the picture, is never hidden by one's own
  vec2 mid = (gl_FragCoord.xy * uVeilTexel - 0.5) * vec2(uVeilTexel.y / uVeilTexel.x, 1.0);
  if (vDist < 3.0) seen *= 0.12 + 0.88 * smoothstep(0.05, 0.3, length(mid));
  gl_FragColor = vec4((c * light + vec3(0.9, 0.55, 0.3) * ring) * seen, 0.0);
}`;
