import { groundPars, windPars } from './ground.glsl';
import { pitPars } from './pit.glsl';
import { sietchWind } from './sietch.glsl';

/** What a boot leaves in the sand, metres, from the middle of its sole: half as wide, half as long, with the sand around it that moved. */
export const PATCH = { wide: 0.2, long: 0.28 } as const;

/** One print after the other, each a small piece of the ground laid over it (world/Prints.ts). */
export const printVertex = /* glsl */ `
precision highp int;
${groundPars}
${windPars}
#ifdef PIT
${pitPars}
#endif
#ifdef SIETCH
${sietchWind}
#endif
attribute vec4 place;          // the middle of the sole, east and south; the way it points, sine and cosine
attribute vec4 shape;          // 1 a right foot, -1 a left one; how deep, how far it was dragged, metres; when, seconds
uniform vec3 uLasts;           // the time it is, seconds; from what age the wind closes it, and when it has
varying vec3 vWorld;
varying vec4 vWind;
varying vec2 vSole;            // from the middle of the sole: outwards, ahead, metres
varying vec4 vStep;            // how deep it is still, how far it was dragged, metres; its axis ahead, east and north
varying float vSide;
varying vec2 vSlope;           // of the country far away, which the light has no picture of here: east, north
void main() {
  float age = uLasts.x - shape.w, left_ = 1.0 - smoothstep(uLasts.y, uLasts.z, age);
  vec2 ahead = vec2(place.z, -place.w), right = vec2(place.w, place.z);
  vec2 q = vec2(position.x * ${PATCH.wide.toFixed(3)} * (1.0 + 0.5 * step(0.01, shape.z)), position.z > 0.0 ? position.z * ${PATCH.long.toFixed(3)} : position.z * (${PATCH.long.toFixed(3)} + shape.z));
  vec2 at = place.xy + right * q.x + ahead * q.y;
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
#ifdef PIT
  if (uPit.w > 0.0) w.y += pitHigh(clamp(pitAt(at), 0.0, 1.0));
#endif
  vWorld = w;
  vSole = vec2(q.x * shape.x, q.y);
  vSide = shape.x;
  vSlope = vec2(0.0);
  if (max(abs(at.x), abs(at.y)) > uSeam.x) vSlope = 0.25 * vec2(groundHeight(at + vec2(2.0, 0.0), 0) - groundHeight(at - vec2(2.0, 0.0), 0), groundHeight(at - vec2(0.0, 2.0), 0) - groundHeight(at + vec2(0.0, 2.0), 0));
  vStep = vec4(shape.y * left_, shape.z, ahead.x, -ahead.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
  // the triangles of the desert are not exactly there: only as far as what hides what is concerned, it is a little nearer
  vec3 eye = cameraPosition - w;
  float far = length(eye);
  vec4 near_ = projectionMatrix * viewMatrix * vec4(w + eye / far * min(0.012 + 0.012 * far, 0.5 * far), 1.0);
  gl_Position.z = near_.z / near_.w * gl_Position.w;
  if (left_ < 0.02) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;

/** What it does to the light, where the sand is drawn: see sand.glsl.ts. */
export const printLight = /* glsl */ `
varying vec2 vSole;
varying vec4 vStep;
varying float vSide;
varying vec2 vSlope;
struct Print { vec2 lean; float high, trod, sun; };
// metres to the edge of the sole; inside it: below zero
float soleAt(vec2 q) {
  const vec2 HEEL = vec2(0.002, -0.094), BALL = vec2(0.006, 0.066), TOE = vec2(-0.004, 0.112);
  float k = clamp((q.y - HEEL.y) / (BALL.y - HEEL.y), 0.0, 1.0);
  float d = distance(q, mix(HEEL, BALL, k)) - mix(0.036, 0.047, k) + 4.0 * k * (1.0 - k) * (q.x < 0.0 ? 0.013 : 0.004);
  k = clamp((q.y - BALL.y) / (TOE.y - BALL.y), 0.0, 1.0);
  float t = distance(q, mix(BALL, TOE, k)) - mix(0.047, 0.037, k);
  k = clamp(0.5 + (t - d) / 0.03, 0.0, 1.0);
  return mix(t, d, k) - 0.03 * k * (1.0 - k);
}
// metres the sand rose there, or fell. edge: how far from the sole, metres
float printHigh(vec2 q, float deep, float seed, out float edge) {
  // dry sand keeps no sharp edge, and no two steps leave the same one
  float rough = sin(dot(q, vec2(41.0, 27.0)) + seed) * sin(dot(q, vec2(-23.0, 36.0)) + 1.7 * seed) + 0.3 * sin(dot(q, vec2(97.0, -58.0)) + 2.3 * seed) * sin(dot(q, vec2(52.0, 103.0)) + 0.6 * seed);
  edge = soleAt(q) + 0.005 * rough;
  float press = deep * (0.78 + 0.34 * smoothstep(0.02, 0.12, q.y) + 0.16 * smoothstep(-0.05, -0.12, q.y));
  float h = -press * smoothstep(0.036, -0.042, edge);
  // what it pushed away stands around it, more of it behind the toes and beside
  h += deep * (0.2 + 0.09 * rough) * (0.8 + 0.5 * smoothstep(0.0, 0.16, q.y)) * exp(-sq((edge - 0.052) / 0.026));
  if (vStep.y > 0.01) {        // a foot that is dragged: a shallow furrow that comes from outside
    float back = -0.07 - q.y, k = clamp(back / vStep.y, 0.0, 1.0), off = q.x - 0.1 * k * k, a = abs(off) - 0.036 + 0.005 * rough;
    float in_ = smoothstep(-0.03, 0.06, back) * (1.0 - smoothstep(0.0, 1.0, back / vStep.y));
    h = min(h, mix(h, -0.5 * deep * smoothstep(0.034, -0.04, a), in_)) + 0.3 * deep * exp(-sq((a - 0.036) / 0.022)) * in_ * (off > 0.0 ? 1.3 : 0.6) * smoothstep(0.03, 0.06, edge);
    edge = min(edge, a + 0.2 * (1.0 - in_));
  }
  vec2 rim = vec2(${PATCH.wide.toFixed(3)} * (1.0 + 0.5 * step(0.01, vStep.y)) - abs(q.x), min(${PATCH.long.toFixed(3)} - q.y, q.y + ${PATCH.long.toFixed(3)} + vStep.y));
  return h * smoothstep(0.0, 0.05, min(rim.x, rim.y));
}
// slope: rise per metre of the ground there, east and north. v: towards the eye. footprint: metres in a pixel
Print printOf(vec2 slope, vec3 v, float footprint, float deep) {
  Print p;
  vec2 ahead = vStep.zw, right = vec2(ahead.y, -ahead.x), out_ = right * vSide;
  float seed = 17.0 * fract(dot(floor(vStep.zw * 512.0), vec2(0.37, 0.71))), edge, e = max(0.0025, 0.5 * footprint);
  // what is low hides behind what is high
  vec2 see = vec2(v.x, -v.z) / max(v.y - dot(slope, vec2(v.x, -v.z)), 0.2);
  see = vec2(dot(see, out_), dot(see, ahead)) / max(1.0, length(see) / 1.4);
  float near_ = 1.0 - smoothstep(0.006, 0.02, footprint), h = 0.0, other;
  if (near_ > 0.0) for (int i = 0; i < 4; i++) h = mix(h, printHigh(vSole + see * h * near_, deep, seed, edge), 0.7);
  vec2 q = vSole + see * h * near_;
  h = printHigh(q, deep, seed, edge);
  vec2 g = vec2(printHigh(q + vec2(e, 0.0), deep, seed, other), printHigh(q + vec2(0.0, e), deep, seed, other)) - h;
  float fine = 1.0 - smoothstep(0.03, 0.09, footprint);
  p.lean = (out_ * g.x + ahead * g.y) / e * fine;
  p.high = h;
  p.trod = (1.0 - smoothstep(0.03, 0.075, edge)) * smoothstep(0.002, 0.012, deep);
  // the sun is low: most of a step is in its own shade
  float flat_ = length(uSunDir.xz);
  vec2 sun = vec2(uSunDir.x, -uSunDir.z) / flat_;
  float climb = uSunDir.y / flat_ - dot(slope, sun);
  sun = vec2(dot(sun, out_), dot(sun, ahead));
  p.sun = 1.0;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
  for (int i = 0; i < 6; i++) {
    float d = 0.009 * exp2(0.72 * (float(i) + turn));
    p.sun = min(p.sun, (h + climb * d - printHigh(q + sun * d, deep, seed, other)) / (0.15 * d + 0.004) + 0.5);
  }
  p.sun = clamp(p.sun, 0.0, 1.0);
  return p;
}`;
