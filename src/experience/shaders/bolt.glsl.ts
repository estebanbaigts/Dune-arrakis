import { behindPars } from './drift.glsl';
import { wallPars } from './tempest.glsl';

// What burns in the air: a bolt that flies, a spark, the flame at the mouth of a gun. Each is a line of light between two
// points, a hot thread in a soft glow; both ends in one place, it is a ball. It adds its light to what is behind it.
export const boltVertex = /* glsl */ `
${wallPars}
attribute vec4 tail;           // where it ends, how far its glow goes, metres; below zero: it is lightning, not fire
attribute vec4 head;           // where it starts, how bright it is
uniform vec2 uVeilTexel;
varying float vAlong;          // from its tail, across it, its length, how far the glow goes there: heights of the picture
varying float vAcross;
varying float vLong;
varying float vReach;
varying float vLight;
varying float vDist;
varying float vCold;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vCold = step(tail.w, 0.0);
  vAlong = vAcross = vLong = vLight = vDist = 0.0;
  vReach = 1.0;
  if (head.w <= 0.0) return;
  vec3 a = (viewMatrix * vec4(tail.xyz, 1.0)).xyz, b = (viewMatrix * vec4(head.xyz, 1.0)).xyz;
  const float LENS = -0.3;
  if (min(a.z, b.z) > LENS) return;
  // only what is in front of the lens
  if (a.z > LENS) a = mix(b, a, (b.z - LENS) / (b.z - a.z));
  if (b.z > LENS) b = mix(a, b, (a.z - LENS) / (a.z - b.z));
  vec2 lens = vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  vec2 from = a.xy * lens / -a.z, to = b.xy * lens / -b.z;
  vec2 round_ = vec2(lens.y / lens.x, 1.0), way = (to - from) * round_;
  vLong = length(way);
  way = vLong > 1e-5 ? way / vLong : vec2(1.0, 0.0);
  float end = 0.5 + 0.5 * position.x;
  // never thinner than the picture can show
  float real = abs(tail.w) * lens.y / mix(-a.z, -b.z, end);
#ifdef FINE
  vReach = clamp(real, 3.0 * uVeilTexel.y, 0.9);
#else
  vReach = clamp(real, 7.0 * uVeilTexel.y, 0.9);
#endif
  vAlong = end * vLong + position.x * vReach;
  vAcross = position.y * vReach;
  vLight = head.w * mix(0.55, 1.0, min(real / vReach, 1.0)) * wallThrough(mix(tail.xyz, head.xyz, end));
  vDist = mix(length(a), length(b), end);
  gl_Position = vec4(from + (way * vAlong + vec2(-way.y, way.x) * vAcross) / round_, 0.0, 1.0);
}`;

export const boltFragment = /* glsl */ `
precision highp float;
${behindPars}
#ifdef FINE
uniform float uOpen;           // laid over the finished picture: 0 black .. 1 the eyes are open
#else
uniform float uGlare;          // light that is white in the picture, however open the eye is
#endif
varying float vAlong;
varying float vAcross;
varying float vLong;
varying float vReach;
varying float vLight;
varying float vDist;
varying float vCold;
void main() {
  float past = max(max(-vAlong, vAlong - vLong), 0.0);
  float d = length(vec2(past, vAcross)) / vReach;
  if (d >= 1.0) discard;
  float front = vLong > 1e-4 ? clamp(vAlong / vLong, 0.0, 1.0) : 1.0;
  float glow = pow(1.0 - d, 3.0), core = smoothstep(0.36, 0.1, d);
  float seen = vLight * mix(0.12, 1.0, front * front) * smoothstep(0.0, 0.8, behind() - vDist);
#ifdef FINE
  vec3 fire = mix(vec3(1.0, 0.36, 0.06), vec3(0.22, 0.42, 1.0), vCold) * pow(1.0 - d, 2.2) * 0.85;
  fire = mix(fire, mix(vec3(1.0, 0.93, 0.76), vec3(0.86, 0.93, 1.0), vCold), smoothstep(0.42, 0.12, d) * min(1.6 * vLight, 1.0));
  gl_FragColor = vec4(fire * min(seen, 1.0) * uOpen, 0.0);
  return;
#else
  vec3 c = vec3(1.0, 0.33, 0.06) * glow * 3.4 + vec3(1.0, 0.62, 0.25) * core * 5.0;
  gl_FragColor = vec4(min(c * seen * uGlare, 6e4), 0.0);
#endif
}`;
