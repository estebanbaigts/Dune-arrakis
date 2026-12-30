import { groundPars, windPars } from './ground.glsl';
import { sietchWind } from './sietch.glsl';

/** Half widths of what pressed the sand, on each side of its middle, that a piece of furrow covers: with the sand thrown up beside it. */
const REACH = '2.05';
/** Half as wide as that, metres, and more: no furrow, but the hole a round leaves, as large as what is over it. */
export const PIT = 10;
const HOLE = '10.0';

/** One piece of furrow after the other, each a strip of the ground laid over it (world/Furrows.ts). */
export const furrowVertex = /* glsl */ `
precision highp int;
${groundPars}
${windPars}
#ifdef SIETCH
${sietchWind}
#endif
attribute vec4 from;           // where it begins, east and south; the way it goes there, sine and cosine
attribute vec4 to;             // where it ends
attribute vec4 shape;          // half as wide as what pressed it, metres: a wheel below zero; metres run where it begins; how long it is; when, seconds
attribute vec4 load;           // how deep where it begins and where it ends, metres; how far it slipped to its left, there and there
uniform vec3 uLasts;           // the time it is, seconds; from what age the wind closes it, and when it has
varying vec3 vWorld;
varying vec4 vWind;
varying vec2 vSole;            // from its middle: to its right, metres; metres run
varying vec4 vStep;            // how deep it is still, metres; how far it slipped; its axis ahead, east and north
varying float vSide;
varying vec2 vSlope;           // of the country far away, which the light has no picture of here: east, north
void main() {
  float age = uLasts.x - shape.w, left_ = 1.0 - smoothstep(uLasts.y, uLasts.z, age);
  float t = position.z, t2 = t * t, t3 = t2 * t, hole = shape.x > 5.0 ? ${HOLE} : 0.0, half_ = abs(shape.x) - hole;
  vec2 a = vec2(from.z, -from.w), b = vec2(to.z, -to.w), gap = to.xy - from.xy;
  // from one end to the other as it was driven: the next piece takes over exactly there
  vec2 mid = from.xy + (3.0 * t2 - 2.0 * t3) * gap + shape.z * ((t3 - 2.0 * t2 + t) * a + (t3 - t2) * b);
  vec2 ahead = normalize(mix(a, b, t)), right = vec2(-ahead.y, ahead.x);
  float slip = mix(load.z, load.w, t), wide = half_ * (1.0 + 0.55 * abs(slip));
  vec2 at = mid + right * position.x * ${REACH} * wide;
  vec3 w = vec3(at.x, groundHeight(at, 0), at.y);
  vWind = wind(w);
  if (heaving()) {
    float moved = heaved(at, textureLod(uTracks, tracksAt(at), 0.0)).w;
    vWind.z *= 1.0 - moved;
    left_ *= 1.0 - smoothstep(0.02, 0.2, moved);
  }
#ifdef SIETCH
  vWind.z *= sietchWind(w);
#endif
  w.y += longRipples(at, vWind, 0.5);
  vWorld = w;
  vSole = vec2(position.x * ${REACH} * wide, shape.y + t * shape.z);
  vSide = sign(shape.x) * wide + hole;
  vSlope = vec2(0.0);
  if (max(abs(at.x), abs(at.y)) > uSeam.x) vSlope = 0.25 * vec2(groundHeight(at + vec2(2.0, 0.0), 0) - groundHeight(at - vec2(2.0, 0.0), 0), groundHeight(at - vec2(0.0, 2.0), 0) - groundHeight(at + vec2(0.0, 2.0), 0));
  vStep = vec4(mix(load.x, load.y, t) * left_, slip, ahead.x, -ahead.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  // the triangles of the desert are not exactly there: only as far as what hides what is concerned, it lies a little higher
  vec3 eye = cameraPosition - w;
  float far = length(eye);
  vec3 n = normalize(vec3(groundHeight(at - vec2(0.6, 0.0), 0) - groundHeight(at + vec2(0.6, 0.0), 0), 1.2, groundHeight(at - vec2(0.0, 0.6), 0) - groundHeight(at + vec2(0.0, 0.6), 0)));
  float lift = (0.025 + 0.0016 * far) / max(dot(n, eye / far), 0.08);
  vec4 near_ = projectionMatrix * viewMatrix * vec4(w + eye / far * min(0.01 + 0.008 * far + lift, 0.5 * far), 1.0);
  gl_Position.z = near_.z / near_.w * gl_Position.w;
  if (left_ < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

/** What it does to the light, where the sand is drawn: see sand.glsl.ts. The shapes are those of Blender (rides/furrows.js, branch blender). */
export const furrowLight = /* glsl */ `
varying vec2 vSole;
varying vec4 vStep;
varying float vSide;
varying vec2 vSlope;
struct Print { vec2 lean; float high, trod, sun; };
// dry sand keeps no sharp edge
float crumbled(vec2 q) { return sin(dot(q, vec2(9.1, 5.3))) * sin(dot(q, vec2(-4.7, 8.2)) + 1.1) + 0.45 * sin(dot(q, vec2(31.0, -17.0)) + 0.6) * sin(dot(q, vec2(19.0, 27.0)) + 2.0); }
// the hole a round has left, from its middle: a bowl, and the rim thrown up around it
float holeHigh(vec2 q, float deep, out float pressed) {
  float r = length(q) / (vSide - ${HOLE}) * (1.0 + 0.13 * crumbled(0.8 * q)), rim = exp(-sq((r - 1.25) / 0.28)) * (0.9 + 0.25 * crumbled(1.4 * q)), bowl = smoothstep(1.15, 0.75, r);
  pressed = max(bowl, 0.8 * clamp(rim, 0.0, 1.0));
  return deep * (0.42 * max(rim, 0.0) - (1.0 - 0.8 * min(r * r, 1.0)) * bowl) * smoothstep(2.0, 1.7, r);
}
// metres the sand rose there, or fell; pressed: 1 under what went over it, less in what it threw up
float furrowHigh(vec2 q, float deep, out float pressed) {
  if (vSide > 5.0) return holeHigh(q, deep, pressed);
  float rough = crumbled(q), half_ = abs(vSide), b = q.x / half_ + 0.07 * rough, a = abs(b), low, crest;
  float under = smoothstep(1.22, 0.92, a);
  if (vSide > 0.0) {                                       // a skate: its keel cuts a line in the middle
    float l = b * half_;
    low = -deep * (1.0 - 0.25 * b * b) - min(0.4 * deep, 0.02) * exp(-l * l / 0.0005);
    crest = 1.1 * deep;
  } else {                                                 // a wheel: the steps its paddles have cut
    float w = fract((q.y + 0.045 * pow(a, 1.5)) / 0.19);
    low = -deep * (0.55 + 0.75 * (w < 0.7 ? w / 0.7 : (1.0 - w) / 0.3));
    crest = 0.95 * deep;
  }
  // it is thrown to the outside of the turn: the ridge is higher there
  float pile = exp(-sq((a - 1.45) / 0.3)) * (1.0 + sign(b) * sign(vStep.y) * min(1.5 * abs(vStep.y), 0.9)) * (0.85 + 0.4 * rough);
  pressed = max(under, clamp(pile, 0.0, 1.0));
  return (low * under + crest * max(pile, 0.0)) * smoothstep(2.05, 1.8, a);
}
// slope: rise per metre of the ground there, east and north. v: towards the eye. footprint: metres in a pixel
Print printOf(vec2 slope, vec3 v, float footprint, float deep) {
  Print p;
  // where it threw nothing, or hardly touched the sand, what is under it is seen: another furrow, maybe
  float reach = vSide > 5.0 ? length(vSole) / (vSide - ${HOLE}) : abs(vSole.x / vSide);
  if (deep < 0.004 || reach > 1.9 + 0.12 * crumbled(vSole * 2.3)) discard;
  vec2 ahead = vStep.zw, right = vec2(ahead.y, -ahead.x);
  float e = max(0.004, 0.5 * footprint), pressed, other;
  // what is low hides behind what is high
  vec2 see = vec2(v.x, -v.z) / max(v.y - dot(slope, vec2(v.x, -v.z)), 0.2);
  see = vec2(dot(see, right), dot(see, ahead)) / max(1.0, length(see) / 1.4);
  float near_ = 1.0 - smoothstep(0.012, 0.035, footprint), h = 0.0;
  if (near_ > 0.0) for (int i = 0; i < 4; i++) h = mix(h, furrowHigh(vSole + see * h * near_, deep, other), 0.7);
  vec2 q = vSole + see * h * near_;
  h = furrowHigh(q, deep, pressed);
  vec2 g = vec2(furrowHigh(q + vec2(e, 0.0), deep, other), furrowHigh(q + vec2(0.0, e), deep, other)) - h;
  float fine = 1.0 - smoothstep(0.06, 0.16, footprint);
  p.lean = (right * g.x + ahead * g.y) / e * fine;
  p.high = h;
  p.trod = pressed * smoothstep(0.003, 0.018, deep);
  float flat_ = length(uSunDir.xz);
  vec2 sun = vec2(uSunDir.x, -uSunDir.z) / flat_;
  float climb = uSunDir.y / flat_ - dot(slope, sun);
  sun = vec2(dot(sun, right), dot(sun, ahead));
  p.sun = 1.0;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
  for (int i = 0; i < 6; i++) {
    float d = 0.012 * exp2(0.85 * (float(i) + turn));
    p.sun = min(p.sun, (h + climb * d - furrowHigh(q + sun * d, deep, other)) / (0.15 * d + 0.004) + 0.5);
  }
  p.sun = clamp(p.sun, 0.0, 1.0);
  return p;
}`;
