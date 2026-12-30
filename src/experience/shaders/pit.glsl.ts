import { groundPars, windPars } from './ground.glsl';

/** The sand one digs in (spice/Pit.ts): metres it rose or fell, times ten; which part of its spice was taken. */
export const pitPars = /* glsl */ `
uniform sampler2D uPitOf;
uniform float uPitWide;        // metres
uniform vec4 uPit;             // its middle, east and south; how far it goes; 0: there is none
vec2 pitAt(vec2 xz) { return (xz - uPit.xy) / uPitWide + 0.5; }
float pitHigh(vec2 at) { return textureLod(uPitOf, at, 0.0).r * 0.1; }`;

/** The ground around it, laid where the desert makes room for it. */
export const pitVertex = /* glsl */ `
precision highp int;
${groundPars}
${windPars}
${pitPars}
varying vec3 vWorld;
varying vec4 vWind;
void main() {
  vec2 at = uPit.xy + position.xz;
  vec3 w = vec3(at.x, groundHeight(at, 0), at.y);
  vWind = wind(w);
  if (heaving()) vWind.z *= 1.0 - heaved(at, textureLod(uTracks, tracksAt(at), 0.0)).w;
  w.y += longRipples(at, vWind, 0.5) + pitHigh(pitAt(at));
  vWorld = w;
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;

/** What it does to the light, where the sand of the desert is drawn: see sand.glsl.ts. */
export const pitLight = /* glsl */ `
${pitPars}
struct Pit { vec2 lean; float high, taken, stirred, sun; };
Pit pitOf(vec2 xz) {
  Pit p;
  vec2 at = pitAt(xz), off = abs(at - 0.5);
  float e = 1.0 / float(textureSize(uPitOf, 0).x), in_ = uPit.w > 0.0 && max(off.x, off.y) < 0.5 - e ? 1.0 : 0.0;
  vec2 here = textureLod(uPitOf, clamp(at, 0.0, 1.0), 0.0).rg * in_;
  p.high = here.r * 0.1;
  p.taken = here.g;
  float k = in_ / (2.0 * e * uPitWide);
  // east, north
  p.lean = vec2(pitHigh(at + vec2(e, 0.0)) - pitHigh(at - vec2(e, 0.0)), pitHigh(at - vec2(0.0, e)) - pitHigh(at + vec2(0.0, e))) * k;
  p.stirred = clamp(smoothstep(0.0004, 0.004, abs(p.high)) + smoothstep(0.02, 0.2, length(p.lean)) + smoothstep(0.02, 0.2, p.taken), 0.0, 1.0);
  p.sun = 1.0;
  if (in_ > 0.0) {
    float flat_ = length(uSunDir.xz), climb = uSunDir.y / flat_;
    vec2 way = uSunDir.xz / flat_;
    float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
    for (int i = 0; i < 9; i++) {
      float d = 0.006 * exp2(0.62 * (float(i) + turn));
      vec2 q = pitAt(xz + way * d);
      if (max(abs(q.x - 0.5), abs(q.y - 0.5)) > 0.5) break;
      p.sun = min(p.sun, (p.high + climb * d - pitHigh(q)) / (0.05 * d + 0.0012) + 0.5);
    }
    p.sun = clamp(p.sun, 0.0, 1.0);
  }
  return p;
}`;
