import { glowPars, nearly } from './company.glsl';
import { noisePars } from './light.glsl';
import { skinPars } from './skin.glsl';

export const armVertex = /* glsl */ `
attribute vec4 made;           // what it is made of; how much it is worn there, how much open air it sees; how far along the piece, millimetres
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vAt;
varying vec3 vTurned;
varying vec4 vMade;
varying float vLit;
#ifdef USE_INSTANCING
attribute float lit;           // what is left of a round: how hot it still is
#endif
void main() {
  vAt = position * 1e3;
  vTurned = normal;
  vMade = made;
  vLit = 0.0;
  mat4 there = modelMatrix;
#ifdef USE_INSTANCING
  there = modelMatrix * instanceMatrix;
  vLit = lit;
#endif
  vWorld = (there * vec4(position, 1.0)).xyz;
  vNormalW = mat3(there) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  ${nearly()}
}`;

/** Metal, cloth and hide that have seen years of sand, in the light of the site: the same laws as whoever holds them. */
export const armFragment = /* glsl */ `
${skinPars}
${noisePars}
${glowPars}
uniform vec4 uGouffreAt;
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of whoever holds it
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform vec2 uHot;             // from there to there it glows once it is hot, millimetres
uniform float uHeat;           // 0..1: how hot the last shots left it
uniform vec4 uBeat;            // the ember in it: how much is left, 0..1; where it runs, millimetres; a clock, seconds; how it jumps, 0..1
uniform vec3 uFlash;           // the light of the shot itself: how much, and none
varying vec3 vAt;              // millimetres
varying vec3 vTurned;
varying vec4 vMade;
varying float vLit;

// watered steel: folded a hundred times, then etched; the lines lie like the ripples of the sand
float watered(vec3 p) {
  vec2 q = vec2(p.z, p.y + 0.6 * p.x) * 0.05;
  q += 0.9 * vec2(vnoise(vec3(q * 0.9, 3.0)), vnoise(vec3(q * 0.9, 9.0)));
  float s = sin(6.2832 * (q.y * 3.1 + 0.55 * q.x + 1.1 * vnoise(vec3(q * 2.2, 5.0))));
  return 0.5 + 0.5 * s;
}
float height(vec3 p, float stuff) {
  // hammered and cast, never flat
  if (stuff < 0.5) return 0.10 * vnoise(p * 0.16) + 0.035 * vnoise(p * 0.7);
  if (stuff < 1.5) return 0.05 * vnoise(p * 0.22) + 0.05 * vnoise(p * vec3(1.1, 1.1, 0.35));
  if (stuff > 6.5) return 0.03 * smoothstep(0.3, 0.75, watered(p)) + 0.015 * vnoise(p * 0.9);
  return 0.0;
}
void main() {
  vec3 away = vWorld - cameraPosition, v = -normalize(away), flat_ = normalize(vNormalW);
  if (!gl_FrontFacing) flat_ = -flat_;
  float stuff = floor(vMade.x + 0.5), worn = vMade.y, open = vMade.z;
  float pixel = max(length(dFdx(vAt)), length(dFdy(vAt)));             // millimetres
  float near_ = 1.0 - smoothstep(0.5, 1.8, pixel), fine = 1.0 - smoothstep(0.12, 0.5, pixel);
  float broad = fbm(vAt * 0.045 + 3.0, 3), grain = near_ > 0.0 ? mix(0.5, fbm(vAt * 0.5, 3), near_) : 0.5;
  // long scratches, in no hurry to be straight
  float scratch = 0.0;
  if (fine > 0.0 && stuff < 1.5) {
    vec2 q = vec2(vAt.y * 1.9 + 0.35 * vAt.z, 0.035 * vAt.z + 0.05 * vAt.x), r = vec2(vAt.z * 0.9 - 1.3 * vAt.y, 0.04 * vAt.y);
    scratch = fine * max(smoothstep(0.86, 0.95, noise2(q)), 0.7 * smoothstep(0.88, 0.96, noise2(r + 40.0)));
  }
  vec3 rho, bump = vec3(0.0);
  float rough, metal;
  float rubbed = smoothstep(0.42, 0.95, worn + 0.7 * (grain - 0.5) + 0.35 * (broad - 0.5));
  if (stuff < 0.5) {
    // bronze: brown where nobody touches it, green in its hollows, bright on its edges
    vec3 old = mix(vec3(0.115, 0.060, 0.026), vec3(0.21, 0.115, 0.048), smoothstep(0.3, 0.7, broad));
    old = mix(old, vec3(0.075, 0.095, 0.066), 0.55 * smoothstep(0.56, 0.74, fbm(vAt * 0.09 + 11.0, 3)) * (1.0 - rubbed));
    rho = mix(old, vec3(0.74, 0.46, 0.20), max(0.85 * rubbed, 0.55 * scratch));
    metal = mix(0.72, 1.0, max(rubbed, scratch));
    rough = mix(0.52 + 0.22 * grain, 0.27 + 0.12 * grain, max(rubbed, 0.8 * scratch));
  } else if (stuff < 1.5) {
    // iron, oiled and burnt; bare on its edges
    rho = mix(vec3(0.034, 0.031, 0.029), vec3(0.062, 0.050, 0.041), broad);
    rho = mix(rho, vec3(0.085, 0.044, 0.026), 0.35 * smoothstep(0.66, 0.84, fbm(vAt * 0.12 + 5.0, 3)) * (1.0 - rubbed));
    rho = mix(rho, vec3(0.42, 0.39, 0.35), max(0.8 * rubbed, 0.5 * scratch));
    metal = mix(0.6, 1.0, max(rubbed, scratch));
    rough = mix(0.48 + 0.2 * grain, 0.3 + 0.12 * grain, max(rubbed, scratch));
  } else if (stuff < 2.5) {
    // cloth: threads over and under; the edges of the strip are frayed, hands have darkened it
    vec2 w = vec2(vMade.w * 0.11, dot(vAt, vec3(0.7, 1.0, 1.0)) * 1.15);
    float weave = fine > 0.0 ? mix(0.5, 0.5 + 0.25 * sin(6.2832 * w.y) + 0.25 * sin(6.2832 * (w.x * 10.0)), fine) : 0.5;
    rho = mix(vec3(0.24, 0.165, 0.095), vec3(0.40, 0.295, 0.18), 0.55 * broad + 0.45 * grain) * (0.72 + 0.56 * weave);
    rho *= mix(1.0, 0.62, smoothstep(0.5, 0.75, fbm(vAt * 0.03 + 23.0, 2)));
    rho = mix(rho, vec3(0.50, 0.39, 0.26), 0.35 * worn * grain);
    metal = 0.0;
    rough = 0.93;
    if (fine > 0.0) bump = fine * 0.22 * vec3(cos(6.2832 * w.x * 10.0), cos(6.2832 * w.y), cos(6.2832 * w.y));
  } else if (stuff < 3.5) {
    rho = mix(vec3(0.060, 0.032, 0.018), vec3(0.12, 0.066, 0.036), 0.6 * broad + 0.4 * grain);
    rho = mix(rho, vec3(0.25, 0.155, 0.09), 0.5 * rubbed);
    metal = 0.0;
    rough = mix(0.66, 0.44, rubbed);
  } else if (stuff < 4.5) {
    rho = vec3(0.010, 0.012, 0.020);
    metal = 0.0;
    rough = 0.13;
  } else if (stuff > 6.5) {
    float line = mix(0.5, watered(vAt), near_);
    rho = mix(vec3(0.115, 0.118, 0.128), vec3(0.30, 0.295, 0.29), smoothstep(0.35, 0.7, line));
    rho = mix(rho, vec3(0.50, 0.47, 0.43), max(0.75 * rubbed * worn, 0.45 * scratch));
    metal = 1.0;
    rough = mix(0.34 + 0.12 * grain, 0.22 + 0.1 * grain, max(line * 0.6, rubbed * worn));
  } else if (stuff > 5.5) {
    // a drop of glass over the ember
    rho = vec3(0.05, 0.016, 0.006);
    metal = 0.0;
    rough = 0.1;
  } else {
    rho = mix(vec3(0.05, 0.030, 0.022), vec3(0.16, 0.07, 0.035), broad);
    metal = 0.6;
    rough = 0.5;
  }
  // the sand it lies in stays in its corners, and on whatever looks up
  float dust = (stuff > 3.5 && stuff < 6.5 ? 0.0 : stuff > 6.5 ? 0.6 : 1.0) * clamp((1.0 - open) * 1.1 + 0.55 * smoothstep(0.25, 1.0, vTurned.y) * smoothstep(0.42, 0.7, broad) + 0.16 * grain * (1.0 - rubbed), 0.0, 0.8) * smoothstep(0.32, 0.62, grain + 0.35 * (1.0 - open));
  rho = mix(rho, vec3(0.42, 0.25, 0.125), 0.7 * dust);
  metal *= 1.0 - 0.85 * dust;
  rough = mix(rough, 0.95, 0.8 * dust);
  vec3 n = flat_;
  if (near_ > 0.0 && (stuff < 1.5 || stuff > 6.5)) {
    // how the hammer left it
    vec3 px = dFdx(vWorld), py = dFdy(vWorld);
    float h = height(vAt, stuff) * near_ - 0.05 * scratch;
    vec3 a = cross(py, flat_), b = cross(flat_, px);
    float d = dot(px, a);
    vec3 up = sign(d) * (dFdx(h) * a + dFdy(h) * b) * 1e-3;
    n = normalize(abs(d) * flat_ - clamp(up, -0.5 * abs(d), 0.5 * abs(d)));
  } else if (stuff > 1.5 && stuff < 2.5) n = normalize(flat_ + bump);
  vec3 dx = dFdx(n), dy = dFdy(n);
  float spread = min(0.3 * (dot(dx, dx) + dot(dy, dy)), 0.16);
  rough = clamp(rough, 0.12, 1.0);
  float nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0);
  float bright = max(rho.r, max(rho.g, rho.b)), f0 = mix(0.04, bright, metal);
  vec3 body = rho * (1.0 - metal) / PI, tint = mix(vec3(1.0), rho / max(bright, 1e-3), metal);
  vec2 ab = lobe(rough, nv);
  vec3 sky = skyIrradiance(n), mirror = around(reflect(-v, n), rough);
  float in_ = uGlow[0].w;
  if (in_ > 0.0) {
    vec3 even = 0.5 * (uGlow[0].rgb + uGlow[1].rgb);
    mirror = mix(mirror, even / PI, in_);
    sky = mix(sky, within(n), in_);
  }
  float seen = 0.25 + 0.75 * open;
  vec3 light = body * sky * seen + mirror * tint * (f0 * ab.x + ab.y) * seen;
  float high = in_ > 0.5 ? uGlow[1].w * max(dot(n, uGlow[4].xyz), 0.0) : 0.0;
  if (high > 0.0) light += body * uGlow[5].rgb * (in_ * high * shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_));
  float sun = nl > 0.0 && dot(flat_, uSunDir) > -0.05 ? duneShadow(vWorld) * uGlow[2].w * (in_ > 0.5 ? 0.0 : 1.0 - in_) : 0.0;
  if (sun > 0.0) sun *= stoneShadow(vWorld, flat_);
  if (sun > 0.0 && uGouffreAt.w > 0.0) sun *= shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) light += uSunE * sun * (body * nl + tint * glint(n, v, nl, nv, rough, f0, spread));
// ---- the ember: it smoulders and runs behind the slits, brighter at each shot. Behind its little windows, what is left of it
  vec3 burns = vec3(0.0);
  if (stuff > 4.5 && stuff < 5.5) {
    vec3 q = vAt * vec3(0.09, 0.09, 0.035) - vec3(0.0, 0.0, 1.3 * uBeat.z);
    float cells = smoothstep(0.3, 0.8, vnoise(q) * 0.65 + 0.35 * vnoise(q * 2.7 + 5.0));
    float heat = (0.12 + 0.62 * uBeat.x) * (0.35 + cells) + (0.25 + 0.75 * cells) * (0.8 * uBeat.w + 0.7 * uHeat * uHeat);
    burns = mix(vec3(1.0, 0.13, 0.015), vec3(1.0, 0.42, 0.1), clamp(heat, 0.0, 1.0)) * heat;
  } else if (stuff > 5.5 && stuff < 6.5) {
    float share = vMade.w, lit;
    if (vLit > 0.0) lit = 2.2 * vLit;
    else if (share > 1.0) {
      // the thread of the needle: the light runs from ring to ring, and leaves them warm
      float d = share - uBeat.y;
      lit = 0.16 + 0.3 * uBeat.x + 2.6 * exp(-d * d / 5000.0) + (d < 0.0 ? 1.3 * uBeat.w : 0.0);
    } else lit = share < 0.0 ? 0.15 + 0.9 * uBeat.x : smoothstep(-0.03, 0.03, uBeat.x - share) * (0.85 + 0.5 * uBeat.w) + 0.02;
    lit *= 0.8 + 0.3 * nv * nv + 0.12 * sin(5.0 * uBeat.z + 40.0 * share);
    burns = mix(vec3(1.0, 0.16, 0.02), vec3(1.0, 0.5, 0.16), clamp(0.5 * lit, 0.0, 1.0)) * lit * 0.85;
  } else if (stuff < 1.5 && uHeat > 0.35) {
    // the mouth of the barrels, when they have shot too much
    burns = vec3(1.0, 0.11, 0.01) * 0.5 * pow(uHeat, 4.0) * smoothstep(uHot.x, uHot.y, vAt.z) * (0.5 + grain);
  }
  if (uLampsLit > 0) light += lampsOn(vWorld, n) * (body + 0.12 * tint * f0);
  light += uBright * burns * 0.42;
  if (uFlash.x > 0.0) light += uBright * vec3(1.0, 0.55, 0.22) * uFlash.x * (body + 0.12 * tint * f0) * smoothstep(-200.0, 700.0, vAt.z);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;
