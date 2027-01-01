import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';
import { VOLUTES } from '../particles/Volutes';

/** What reaches sand that hangs in the air: the sun, the sky from three sides, what the air adds. After lightPars, in a vertex shader. */
export const litPars = /* glsl */ `
uniform highp sampler2DShadow uGouffreShadow;
uniform mat4 uGouffreMatrix;
uniform vec4 uGouffreSoft;
uniform vec4 uGouffreAt;
varying vec3 vSun;             // what each sends at most
varying vec3 vSkies[3];        // what comes from above, from the sides, from below
varying vec4 vHaze;            // what the air adds; distance
// at c, so many metres wide, seen from v; shade: share of the sun that gets there through the rest of the cloud
void litAt(vec3 c, float wide, vec3 v, vec3 rho, float shade) {
  float sun = duneShadow(c + vec3(0.0, 0.3 * wide, 0.0));
  if (sun > 0.0 && uGouffreAt.w > 0.0) sun *= shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, c, uSunDir * 20.0);
  // deep in a cloud the light has met many grains: there is less of it, never none, and it is redder
  vec3 inside = pow(vec3(sun * (0.13 + 0.87 * shade)), vec3(0.85, 1.0, 1.2));
  float d;
  vec3 none = throughAir(vec3(0.0), c, d);
  float clear_ = exp(-d / uVisibility), dim = (0.35 + 0.65 * shade) * clear_;
  vSun = rho / PI * uSunE * inside * clear_;
  vSkies[0] = rho / PI * skyIrradiance(vec3(0.0, 1.0, 0.0)) * dim;
  vSkies[1] = rho / PI * skyIrradiance(normalize(vec3(v.x, 0.0, v.z))) * dim;
  vSkies[2] = rho / PI * skyIrradiance(vec3(0.0, -1.0, 0.0)) * dim;
  vHaze = vec4(none, d);
}`;

/** Grains that fly side by side: one in each box of a lattice, round whatever the shape of the boxes. */
export const grainPars = /* glsl */ `
vec2 chance(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// box_, wide, pixel: metres; share: of the boxes that hold one; seed: another number, other grains
float grains(vec2 at, vec2 box_, float wide, float share, float pixel, float seed) {
  vec2 p = at / box_, i = floor(p), h = chance(i + 71.0 * fract(seed * 0.618));
  if (fract(h.x * 57.3 + h.y * 11.7) > share) return 0.0;
  float r = wide * (0.45 + 1.1 * h.y * h.y), seen = max(r, 0.75 * pixel);
  vec2 room = min(vec2(0.45), seen / box_), d = (p - i - mix(room, 1.0 - room, h)) * box_;
  // from so far that a box is hardly larger than a pixel, one would see the boxes: only what they hide is left
  float near_ = smoothstep(1.6, 4.0, min(box_.x, box_.y) / pixel);
  return mix(min(1.6 * r * r / (box_.x * box_.y), 1.0), smoothstep(seen, 0.35 * seen, length(d)) * min(r * r / (seen * seen), 1.0), near_);
}`;

// The sand that the Gouffre throws in the air (particles/Storm.ts): billows, lit from the side the sun is on by the
// six lights worked out beforehand (volute.glsl.ts); jets, a million grains each, drawn grain by grain; clods.
export const stormVertex = /* glsl */ `
#define gl_FragCoord vec4(0.0)
${lightPars}
#undef gl_FragCoord
attribute vec4 one;            // a billow: where it is, how wide; a jet: where it starts, how wide there; metres
attribute vec4 two;            // a billow: turn, which picture, how flat; a jet: where it ends, how wide there
attribute vec4 look;           // opacity, share of the sun that gets there, share of spice, 0 a billow, 1 a jet, 2 a clod
attribute vec4 more;           // a jet: grains, dust; its number; how large its grains are drawn, 1 from afar
${litPars}
varying vec2 vAt;              // a billow: place in its picture; a jet: metres from its axis, share of its length
varying vec2 vQ;
varying vec4 vLook;            // opacity, dust, grains, jet
varying vec3 vSide;            // where the sun is, seen by the picture
varying vec4 vJet;             // half-width at both ends, length, number
varying float vMelt;
varying float vFine;
void main() {
  bool jet = look.w == 1.0, clod = look.w == 2.0;
  vec3 c = jet ? 0.5 * (one.xyz + two.xyz) : one.xyz, w;
  vec3 v = cameraPosition - c, right, up;
  float dist = length(v);
  v /= dist;
  float room = dist / max(one.w, 1.0);
  if (jet) {
    vec3 axis = two.xyz - one.xyz, from = cameraPosition - one.xyz;
    // the nearest place of it; one that comes straight at the eye would show that it is flat
    float by = clamp(dot(from, axis) / dot(axis, axis), 0.0, 1.0);
    room = 0.55 * length(from - by * axis) / max(mix(one.w, two.w, by), 1.0) * smoothstep(0.1, 0.4, length(cross(normalize(axis), v)));
    float k = position.y * 0.5 + 0.5, wide = mix(one.w, two.w, k);
    up = normalize(axis);
    right = normalize(cross(up, v));
    w = one.xyz + axis * k + right * position.x * wide;
    vAt = vec2(position.x * wide, k);
    vJet = vec4(one.w, two.w, length(axis), more.z);
    vSide = vec3(dot(uSunDir, right), dot(uSunDir, up), dot(uSunDir, cross(right, up)));
    vMelt = 0.6 * wide;
  } else {
    right = normalize(cross(vec3(0.0, 1.0, 0.0), v));
    up = cross(v, right);
    w = c + (right * position.x + up * position.y * two.z) * one.w;
    // the picture turns in its frame; so does the sun
    float s = sin(two.x), k = cos(two.x), flip = mod(floor(two.y / ${VOLUTES.across * VOLUTES.down}.0), 2.0) * 2.0 - 1.0, which = mod(two.y, ${VOLUTES.across * VOLUTES.down}.0);
    mat2 turn = mat2(k, s, -s, k);
    vec2 q = turn * position.xy;
    q.x *= flip;
    vAt = (vec2(mod(which, ${VOLUTES.across}.0), floor(which / ${VOLUTES.across}.0)) + 0.5 + 0.498 * q) / vec2(${VOLUTES.across}.0, ${VOLUTES.down}.0);
    vec2 sun = turn * vec2(dot(uSunDir, right), dot(uSunDir, up));
    vSide = vec3(sun.x * flip, sun.y, dot(uSunDir, v));
    vMelt = clod ? 1.0 : 0.55 * one.w;
    vJet = vec4(0.0, 0.0, 0.0, two.y);
    if (clod) vAt = q / flip;
  }
  vQ = position.xy;
  vFine = more.w;
  // nothing right in front of the eye
  vLook = vec4(look.x * smoothstep(0.25, 1.1, room) * wallThrough(c), more.y, more.x, look.w);
  vec3 rho = clod ? vec3(0.34, 0.20, 0.105) : mix(vec3(0.64, 0.475, 0.285), vec3(0.52, 0.25, 0.10), look.z);
  // a jet stands clear of the cloud: the desert in the sun lights it from everywhere
  litAt(c, one.w, v, rho, jet ? 0.3 + 0.7 * look.y : look.y);
  gl_Position = look.x > 0.0 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

export const stormFragment = /* glsl */ `
precision highp float;
${behindPars}
${grainPars}
uniform sampler2D uVolutes;    // right, left and top; what it hides
uniform sampler2D uVolutes2;   // bottom, front and back
uniform sampler2D uNoise;
uniform vec3 uSunDir;
varying vec2 vAt;
varying vec2 vQ;
varying vec4 vLook;
varying vec3 vSide;
varying vec3 vSun;
varying vec3 vSkies[3];
varying vec4 vHaze;
varying vec4 vJet;
varying float vMelt;
varying float vFine;
void main() {
  if (vLook.w > 1.5) {
    // ---- a clod: a block cut by a few planes
    float far_ = -1.0;
    vec2 n = vec2(0.0);
    for (float i = 0.0; i < 6.0; i++) {
      vec2 h = chance(vec2(vJet.w * 7.0, i));
      float a = (i + 0.7 * h.x) * 1.0472, d = dot(vAt, vec2(cos(a), sin(a))) - 0.34 - 0.3 * h.y;
      if (d > far_) { far_ = d; n = vec2(cos(a), sin(a)); }
    }
    float a = vLook.x * smoothstep(0.06, -0.06, far_) * step(vHaze.a, behind());
    if (a < 0.01) discard;
    float edge = smoothstep(-0.45, 0.0, far_);
    vec3 face = normalize(vec3(n * edge, 1.05 - 0.6 * edge));
    vec3 light = vSun * max(dot(face, vSide), 0.0) + vSkies[1] * 0.8 + vSkies[0] * 0.3 * max(face.y, 0.0);
    gl_FragColor = vec4(clamp(light + vHaze.rgb, 0.0, 6e4), a);
    return;
  }
  if (vLook.w > 0.5) {
    // ---- a jet: metres from its axis, share of its length
    float wide = mix(vJet.x, vJet.y, vAt.y), u = vAt.x / wide, k = vAt.y;
    if (abs(u) >= 1.0) discard;
    float pixel = length(vec2(dFdx(vAt.x), dFdy(vAt.x))) + 1e-3;
    float core = 1.0 - u * u, rags = texture2D(uNoise, vec2(0.16 * u + 0.37 * vJet.w, 0.42 * k + 0.13 * vJet.w)).g, thread = texture2D(uNoise, vec2(0.6 * u + 0.71 * vJet.w, 0.11 * k)).b;
    // thick where it starts, and only a few grains where it ends
    float ends = smoothstep(0.0, 0.05, k), thin_ = 1.0 - k;
    float dust = vLook.y * core * ends * thin_ * smoothstep(0.22, 0.78, 0.55 * rags + 0.55 * thread + 0.55 * core - 0.42 * k - 0.12);
    vec2 at = vec2(vAt.x + wide, k * vJet.z);
    vec2 box_ = vec2(2.0 * wide / 7.0, vJet.z / 46.0) * vFine;
    float share = vLook.z * ends * smoothstep(1.0, 0.55, k + 0.3 * abs(u)) * (0.35 + 0.65 * core);
    float dots = grains(at, box_, 2.6 * vFine, share, pixel, vJet.w);
    dots = max(dots, grains(at + 3.7, box_ / vec2(1.9, 2.3), 1.5 * vFine, share, pixel, vJet.w));
    dots = max(dots, 0.8 * grains(at + 9.1, box_ / vec2(3.7, 5.1), 0.9 * vFine, share, pixel, vJet.w));
    float a = 1.0 - (1.0 - dust) * (1.0 - dots);
    a *= vLook.x * smoothstep(0.0, 1.0, (behind() - vHaze.a) / vMelt + 0.5);
    if (a < 0.004) discard;
    float face = 0.5 + 0.5 * clamp(u * vSide.x + sqrt(core) * vSide.z, -1.0, 1.0);
    vec3 light = vSun * mix(0.16 + 0.60 * face, 0.95, dots * (1.0 - dust)) + 0.8 * vSkies[1] + 0.2 * vSkies[0] + 0.1 * vSkies[2];
    gl_FragColor = vec4(clamp(light + vHaze.rgb, 0.0, 6e4), a);
    return;
  }
  // ---- a billow, round: its picture stops there
  if (dot(vQ, vQ) >= 1.0) discard;
  vec4 first = texture2D(uVolutes, vAt);
  float a = first.a * vLook.x;
  a *= smoothstep(0.0, 1.0, (behind() - vHaze.a) / vMelt + 0.35);
  if (a < 0.004) discard;
  vec3 second = texture2D(uVolutes2, vAt).rgb / first.a;
  first.rgb /= first.a;
  // the sun, shared between the three sides it is on
  vec3 s = vSide * vSide, on = vec3(vSide.x > 0.0 ? first.r : first.g, vSide.y > 0.0 ? first.b : second.r, vSide.z > 0.0 ? second.g : second.b);
  float lit = dot(s, on);
  // through the thin edges a low sun behind the cloud shines much brighter
  lit *= 1.0 + 1.6 * pow(max(-vSide.z, 0.0), 6.0) * (1.0 - first.a * first.a);
  vec3 light = vSun * lit * 1.12 + vSkies[0] * first.b * 0.55 + vSkies[1] * (0.25 * (first.r + first.g) + 0.35 * second.g) + vSkies[2] * second.r * 0.5;
  gl_FragColor = vec4(clamp(light + vHaze.rgb, 0.0, 6e4), a);
}`;
