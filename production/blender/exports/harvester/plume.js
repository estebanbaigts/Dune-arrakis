/**
 * The sand that the spice harvester throws in the air, in a Three.js scene: the breath of its six pipes, what its chains, its crown and its belts raise, and the
 * threads of sand that the wind drives over the plain. An example for whoever puts it in the site: it is not used by Blender, nor by any other file here.
 *
 *   const plume = await loadPlume('plume.bin', renderer);
 *   plume.light({ sun, sunE, haze, vis });               // as harvester.light(). haze: light of the dusty air, far away; vis: metres
 *   plume.dress(shader);                                 // in the onBeforeCompile of what stands in its shade: harvester.js does it by its option `also`
 *   plume.update(seconds, harvester);                    // every frame, after harvester.update()
 *   renderer.setRenderTarget(target); renderer.render(scene, camera);      // target: a WebGLRenderTarget with a depthTexture
 *   plume.draw(target, camera);                          // the dust that is in front of what was drawn; then, where the picture gets its tone:
 *   vec4 d = dustOver(vUv); colour = d.rgb + d.a * colour;                  // GLSL: plume.over, with the uniforms plume.uniforms
 *
 * It is the plume of the film: export_plume.py has counted its grains, 36 times in six seconds. What is finer than its cells is drawn here with the numbers and the
 * formulas of lib/sand_dust.py: the folds, laid on the air and carried by it, and the light in them. Tried with three 0.188.
 */
import * as T from 'three';

const num = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x)), vec = (a) => `vec${a.length}(${a.map(num).join(', ')})`;
const COLUMNS = 9;                                          // of slices, in the flat pictures that stand for a volume

/** From metres to the coordinates of a box, and back: the cells are not all as wide. */
function reading(name, sides) {
  const c = 'xyz', f = sides.map((s, i) => (s.kind === 0 ? `p.${c[i]}` : s.kind === 1 ? `sqrt(max(p.${c[i]} - ${num(s.middle)}, 0.0))` : `asinh((p.${c[i]} - ${num(s.middle)}) / ${num(s.over)})`));
  const k = sides.map((s) => (s.n - 1) / s.n / (s.hi - s.lo)), g = sides.map((s, i) => { const t = `t.${c[i]}`; return s.kind === 0 ? t : s.kind === 1 ? `${num(s.middle)} + ${t} * ${t}` : `${num(s.middle)} + ${num(s.over)} * sinh(${t})`; });
  return `
const vec3 LO_${name} = ${vec(sides.map((s) => s.a))}, HI_${name} = ${vec(sides.map((s) => s.b))}, N_${name} = ${vec(sides.map((s) => s.n))};
vec3 cells_${name}(vec3 p) { return vec3(${f.join(', ')}) * ${vec(k)} + ${vec(sides.map((s, i) => 0.5 / s.n - s.lo * k[i]))}; }
vec3 metres_${name}(vec3 q) { vec3 t = (q - ${vec(sides.map((s, i) => 0.5 / s.n - s.lo * k[i]))}) / ${vec(k)}; return vec3(${g.join(', ')}); }`;
}

const FLAT = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** The round bumps with sharp hollows between them: the same points as sand_dust._bumps. */
const FOLDS = `
in vec2 vUv; out vec4 o; uniform float uLayer; uniform vec3 uLevels;
float hash(ivec3 q, int s) { uint h = uint(q.x) * 374761393u + uint(q.y) * 668265263u + uint(q.z) * 2147483647u + uint(s) * 1274126177u; h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 16)) * 2246822519u; return float((h ^ (h >> 13)) & 0xFFFFFFu) / 16777216.0; }
float bumps(vec3 at, int cells, int s) {
  vec3 x = at * float(cells); ivec3 i = ivec3(x); float best = 9.0;
  for (int a = -1; a < 2; a++) for (int b = -1; b < 2; b++) for (int c = -1; c < 2; c++) {
    ivec3 q = i + ivec3(a, b, c), w = (q + cells) % cells; vec3 d = vec3(q) + vec3(hash(w, s), hash(w, s + 1), hash(w, s + 2)) - x; best = min(best, dot(d, d)); }
  return 1.0 - best; }
void main() { vec3 at = vec3(vUv, uLayer); float whole = 0.52 * bumps(at, 4, 1) + 0.30 * bumps(at, 9, 11);
  o = vec4(clamp((whole + vec2(0.18 * bumps(at, 21, 21), uLevels.z) - uLevels.x) / (uLevels.y - uLevels.x), 0.0, 1.0), 0.0, 1.0); }`;

/** Where the air that is in a cell comes from, and how much it was torn since: metres for a second, and for a second squared. */
const RIDE = `
in vec2 vUv; out vec4 o; uniform float uLayer, uLife; uniform bool uSecond;
void back(vec3 p, out vec3 half_, out vec3 all_) { float h = uLife / 16.0; for (int i = 0; i < 16; i++) { p -= h * speed(p - 0.5 * h * speed(p)); if (i == 7) half_ = p; } all_ = p; }
float torn(mat3 J) { mat3 m = transpose(J) * J; vec3 u = m[0][0] >= m[1][1] && m[0][0] >= m[2][2] ? m[0] : m[1][1] >= m[2][2] ? m[1] : m[2]; float l = 1.0; for (int i = 0; i < 6; i++) { vec3 w = m * u; l = length(w) / max(length(u), 1e-6); u = w / max(length(w), 1e-9); } return sqrt(l); }
void main() {
  vec3 p = metres_AIR(vec3(vUv, uLayer)), h0, h1; back(p, h0, h1); mat3 A, B;
  for (int e = 0; e < 3; e++) { vec3 d = vec3(0.0), a0, a1, b0, b1; d[e] = 1.75; back(p + d, a0, a1); back(p - d, b0, b1); A[e] = (a0 - b0) / 3.5; B[e] = (a1 - b1) / 3.5; }
  vec4 m = vec4(p - h0, torn(A) - 1.0), n = vec4(p - h1, torn(B) - 1.0);
  o = uSecond ? (2.0 * n - 4.0 * m) / (uLife * uLife) : (4.0 * m - n) / uLife; }`;

/** Of the sun, what the machine itself hides from each cell. */
const HIDDEN = `
in vec2 vUv; out vec4 o; uniform vec3 uSun; uniform highp sampler3D uBody; uniform vec3 uBodyLo, uBodySize;
void main() {
  vec3 p = metres_AIR(slice(vUv)); float shut = 0.0;
  for (int i = 0; i < 110; i++) { vec3 q = (p + uSun * (float(i) * 1.4 + 1.0) - uBodyLo) / uBodySize; if (all(greaterThan(q, vec3(0.0))) && all(lessThan(q, vec3(1.0)))) shut = max(shut, 1.0 - smoothstep(0.30, 0.62, texture(uBody, q).r)); }
  o = vec4(shut, 0.0, 0.0, 1.0); }`;

/** How much sand there is in each cell, fine and coarse: for the light, that does not need to see more. */
const CROWD = `
in vec2 vUv; out vec4 o;
void main() {
  vec3 q = slice(vUv), d = 0.25 / N_AIR; float s = 0.0;
  for (int i = 0; i < 4; i++) { vec3 p = metres_AIR(q + d * (i == 0 ? vec3(1, 1, 1) : i == 1 ? vec3(1, -1, -1) : i == 2 ? vec3(-1, 1, -1) : vec3(-1, -1, 1))); s += 0.25 * (p.y < 0.0 ? 0.0 : thickness(p, speed(p))); }
  o = vec4((s + coarse(texture(uAirB, q).r)) * raised(texture(uAirA, q).a), 0.0, 0.0, 1.0); }`;

/** What stops the light on its way to each cell: from the sun, from above, from the side of the eye. */
const LIGHT = `
in vec2 vUv; out vec4 o; uniform sampler2D uCrowd, uHidden; uniform vec3 uSun, uBeside;
float along(vec3 p, vec3 w) { float s = 0.0, at = 0.0, d = 1.1; for (int i = 0; i < 16; i++) { vec3 q = p + w * (at + 0.5 * d); if (any(lessThan(q, LO_AIR)) || any(greaterThan(q, HI_AIR))) break; s += d * flatly(uCrowd, cells_AIR(q)).r; at += d; d *= 1.22; } return 8.0 * s; }
void main() { vec3 p = metres_AIR(slice(vUv)); o = vec4(along(p, uSun), along(p, vec3(0.0, 1.0, 0.0)), along(p, uBeside), texture(uHidden, vUv).r); }`;

const MARCH = `
in vec2 vUv; layout(location = 0) out vec4 o; layout(location = 1) out vec4 oAway;                                                      // how far the dust is, and what stands behind it, metres
uniform sampler2D uDepth, uLight; uniform vec2 uWhole; uniform ivec2 uTurn; uniform int uEvery; uniform highp sampler3D uFolds, uRideA, uRideB, uNear, uChance;
uniform vec3 uEye, uRight, uUp, uBack, uSun, uE, uSky, uHaze, uSway, uShift0, uShift1; uniform vec2 uTan, uClip, uAge, uWay, uWind, uTexel; uniform float uKept[21], uVis, uFocal, uRough, uFrame, uClock, uFloor;
const vec3 SAND = vec3(0.64, 0.475, 0.285), SPICE = vec3(0.52, 0.25, 0.10); const float MEAN = 0.589;

float fold(vec3 g, float last) { vec2 q = texture(uFolds, g).rg; return mix(q.g, q.r, last); }
float rest(float c) { float q = c * 20.0; int i = int(q); return mix(uKept[i], uKept[i + 1], q - float(i)); }
float cutAt(float s, float deep) { return min(deep * clamp(log(WHOLE / s) / log(WHOLE / 0.006), 0.0, 1.0), uKept[20]); }
float cut(float n, float s, float deep) { float c = cutAt(s, deep); return max(n - c, 0.0) / ((1.0 - c) * rest(c)); }                       // what the folds leave: as much dust in all
float real(float n, float s, float deep, float edge) {
  float c = cutAt(s, deep), x = max(n - c, 0.0) / (1.0 - c), r = s * x / rest(c);
  if (x > 0.0 && s > 0.02) { float q = min((s - 0.02) / 0.10, 1.0); r = max(r, edge * q * q * (3.0 - 2.0 * q) * min(x / 0.12, 1.0)); }
  return r; }
vec3 sent(vec3 col, float through, float open, float glow, float shade) {                                                                    // light that met one grain, a few, many; and that of the sky
  vec3 y = 0.66 * glow * exp(-through) * pow(col, vec3(0.80)) + 0.27 * exp(-0.40 * through) * pow(col, vec3(1.15)) + 0.10 * exp(-0.12 * through) * pow(col, vec3(1.7));
  return y * open * uE + col * shade * (uSky + 0.10 * uE); }

float chance(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return texture(uChance, (i + f + 0.5) / 32.0).r; }
/** Threads of sand that the wind drives over the ground, no higher than a knee, in gusts. */
void threads(vec3 r, float reach, float far, float ground, float jot, inout vec3 c, inout float v) {
  float down = r.y, high = uEye.y - ground, t = uClock;
  if (down > -0.0015 || high <= 0.0 || high / -down > 338.0) return;
  float top = min(high, 0.85), was = (high - top) / -down;
  for (int k = 0; k < 12; k++) {
    float u = 1.0 - (float(k) + 1.0) / 12.0, z1 = (high - top * u * u) / -down, z = was + jot * (z1 - was), wide = z1 - was; was = z1;
    if (z >= min(far, 260.0) || v < 0.01) break;
    if (z < 1.0) continue;
    vec3 p = uEye + z * r; float up = max(high + z * down, 0.0), away = z * reach;
    vec2 q = vec2(p.z, p.x) + vec2(uGone, 0.0); float s = dot(q, uWind), a = q.y * uWind.x - q.x * uWind.y;
    float g = 0.65 * chance(vec3((s - 5.2 * t) / 34.0, a / 17.0, 0.06 * t)) + 0.35 * chance(vec3((s - 5.2 * t) / 11.0, a / 7.0, 0.15 * t + 7.3)); g = clamp((g - 0.47) * 5.0, 0.0, 1.0);
    if (g <= 0.0) continue;
    a += 2.6 * (chance(vec3((s - 1.5 * t) / 13.0, a / 9.0, 0.2 * t + 13.1)) - 0.5) + 0.8 * (chance(vec3((s - 2.5 * t) / 4.0, a / 3.0, 0.5 * t + 19.7)) - 0.5);
    float fine = clamp((130.0 - away) / 60.0, 0.0, 1.0), finer = clamp((45.0 - away) / 25.0, 0.0, 1.0), w = 0.42 * chance(vec3((s - 4.2 * t) / 9.0, a / 0.95, 0.3 * t + 3.9)) + 0.29;
    if (fine > 0.0) w += 0.36 * fine * (chance(vec3((s - 4.7 * t) / 4.2, a / 0.27, 0.6 * t + 11.4)) - 0.5);
    if (finer > 0.0) w += 0.22 * finer * (chance(vec3((s - 5.2 * t) / 1.7, a / 0.085, 1.1 * t + 23.8)) - 0.5);
    w = clamp((w - 0.47) * 4.4, 0.0, 1.0);
    float m = 0.34 * g * (0.05 + 0.95 * w) * exp(-up / (0.020 + 0.11 * w * g)) * clamp((230.0 - away) / 90.0, 0.0, 1.0) * clamp((away - 9.0) / 34.0, 0.03, 1.0);
    if (m < 1e-4) continue;
    vec4 L = all(greaterThan(p, LO_AIR - 1.0)) && all(lessThan(p, HI_AIR)) ? flatly(uLight, cells_AIR(p)) : vec4(0.0);
    float shade = (0.10 + 0.40 * exp(-0.26 * L.y) + 0.55 * exp(-0.36 * L.z)) * (0.62 + 0.30 * w); m = v * (1.0 - exp(-m * wide * reach)); float veil = exp(-away / uVis);
    vec3 y = 0.66 * exp(-L.x) * pow(SAND, vec3(0.80)) + 0.27 * exp(-0.40 * L.x) * pow(SAND, vec3(1.15)) + 0.10 * exp(-0.12 * L.x) * pow(SAND, vec3(1.7));
    c += m * ((y * (1.0 - L.w) * uE + SAND * shade * (0.9 * uSky + 0.05 * uE)) * veil + uHaze * (1.0 - veil)); v -= m; } }

void main() {
  vec2 on = (vec2(ivec2(gl_FragCoord.xy) * uEvery + uTurn) + 0.5) / uWhole, xy = (on * 2.0 - 1.0) * uTan; vec3 r = xy.x * uRight + xy.y * uUp - uBack; float reach = length(r);
  float raw = textureLod(uDepth, on, 0.0).r, far = raw >= 1.0 ? 1e6 : uClip.x * uClip.y / (uClip.y - raw * (uClip.y - uClip.x));
  float jot = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * uFrame, vec2(0.06711056, 0.00583715))));
  vec3 c = vec3(0.0); float left = 1.0, seen = uEye.y + far * r.y;
  threads(r, reach, far, abs(seen - uFloor) < 0.9 ? seen : uFloor, jot, c, left);
  // from here on, distances are counted in eighths of a metre, as in the film
  vec3 a_ = (LO_AIR - uEye) / r, b_ = (HI_AIR - uEye) / r, n_ = min(a_, b_), m_ = max(a_, b_);
  float z = max(8.0 * max(n_.x, max(n_.y, n_.z)), 0.5), end = min(8.0 * min(m_.x, min(m_.y, m_.z)), 8.0 * far), v = 1.0, dark = 1.0, gone = 0.0, back = 0.0, away = 0.0;
  float t = dot(r, uSun) / reach, glow = 0.72 + 0.55 * (0.5 + 0.5 * t) * (0.5 + 0.5 * t) + 1.5 * pow(max(t, 0.0), 9.0); vec3 d = vec3(0.0), l = vec3(0.0); bool first = true;
  vec3 ta = TURN * (uSun.zxy * TILES), sa = TURN * (uSway.zxy * TILES);
  for (int k = 0; k < STEPS && z < end; k++) {
    float least = clamp(z * PACE * (v * left > 0.35 ? 1.0 : 1.8), 0.28 + 0.22 * min(z / 160.0, 1.0), 2.2) * uRough, spent = float(k) / float(STEPS);
    least = max(least, smoothstep(0.45, 1.0, spent) * (end - z) / float(STEPS - k));                                                           // a ray that has much dust to cross goes faster in the end: it never stops half way
    vec3 p = uEye + 0.125 * z * r;
    float gap = texture(uNear, (p - NEAR_LO) / NEAR_SIZE).r * NEAR_FAR;
    if (gap > 0.4) { z += max(8.0 * gap / reach, least); if (first) { z += jot * least; first = false; } gone = least; continue; }                // nothing here
    if (first) { first = false; z += jot * least; continue; }                                                                                  // neighbours do not start at the same distance
    vec3 cell = cells_AIR(p); vec4 blown = texture(uAirA, cell), more = texture(uAirB, cell); vec3 air = (blown.rgb * 2.0 - 1.0) * FAST;
    float there = raised(blown.a), thick = there * thickness(p, air), grain = there * coarse(more.r);
    float stride = z >= back ? clamp(0.12 / (thick + 1e-6), least, max(2.6 * least, min(0.02 * z, 5.0) * uRough)) : least;
    thick *= 1.0 - clamp((600.0 - z) / 300.0, 0.0, 1.0) * CLEAR / (thick + CLEAR + 1e-9);
    if (thick < 3e-5 && grain < 1e-5) { z += stride; gone = stride; continue; }
    float body = 0.0, n = MEAN, fine0 = 0.0, fine1 = 0.0, fine = 0.0, deep = DEEP, edge = 0.0, deep0 = 0.0, deep1 = 0.0; vec2 last = vec2(0.0); vec3 g0 = vec3(0.0), g1 = vec3(0.0);
    if (thick >= 3e-5) {
      vec4 A = texture(uRideA, cell), B = texture(uRideB, cell); vec2 torn = (1.0 + A.w * uAge + B.w * uAge * uAge) / DRAWN;
      g0 = TURN * ((p - A.xyz * uAge.x - B.xyz * uAge.x * uAge.x).zxy * TILES + uShift0); g1 = TURN * ((p - A.xyz * uAge.y - B.xyz * uAge.y * uAge.y).zxy * TILES + uShift1);
      float q = clamp((450.0 - z) / 300.0, 0.0, 1.0); deep = mix(DEEP, DEEP_NEAR, q); fine = mix(SMALL, SMALL_NEAR, q) * min(0.30 + thick / 0.09, 1.0);
      deep0 = uWay.x * clamp((7.0 - torn.x) / 3.0, 0.0, 1.0); deep1 = uWay.y * clamp((7.0 - torn.y) / 3.0, 0.0, 1.0);
      q = min(1.0 / sqrt(deep0 * deep0 + deep1 * deep1 + 1e-9), 1.8); deep0 *= q; deep1 *= q; last = clamp((3.4 - torn) / 1.4, 0.0, 1.0);
      float tip = z < 260.0 && thick > 0.02 ? TINY * min((260.0 - z) / 120.0, 1.0) * min((thick - 0.02) / 0.20, 1.0) : 0.0;
      if (deep0 > 0.02) { n += deep0 * (1.0 - fine) * (fold(g0, last.x) - MEAN); fine0 = deep0 * fine * clamp((3.0 - torn.x) / 1.3, 0.0, 1.0); if (fine0 > 0.0) n += fine0 * (fold(g0 * 4.7, 1.0) - MEAN); q = deep0 * tip * min((2.6 - torn.x) / 1.1, 1.0); if (q > 0.0) n += q * (fold(g0 * 21.7, 1.0) - MEAN); }
      if (deep1 > 0.02) { n += deep1 * (1.0 - fine) * (fold(g1, last.y) - MEAN); fine1 = deep1 * fine * clamp((3.0 - torn.y) / 1.3, 0.0, 1.0); if (fine1 > 0.0) n += fine1 * (fold(g1 * 4.7, 1.0) - MEAN); q = deep1 * tip * min((2.6 - torn.y) / 1.1, 1.0); if (q > 0.0) n += q * (fold(g1 * 21.7, 1.0) - MEAN); }
      edge = min(uFocal / (SHARP * z), 3.0); body = real(n, thick, deep, edge);
    }
    float both = body + grain;
    if (both < 3e-5) { if (thick > 0.02) stride = min(stride, max((cutAt(thick, deep) - n) * 3.0, 0.4 * least)); z += stride; gone = stride; continue; }
    if (body > grain && gone > 1.3 * least) { back = z; z -= gone - least * (0.05 + 0.95 * jot); gone = 0.0; continue; }                          // a fold begins somewhere in this last step: back, to find where
    gone = 0.0;
    stride = thick > 0.02 && v > 0.3 ? min(stride, max(0.15 / max(edge, both), 0.40 * least)) : min(stride, max(0.25 / both, least));
    float k_ = v * (1.0 - exp(-both * stride * reach * min(z / CLOSE, 1.0))); dark += k_;
    if (dark * left >= LIT) {                                                                                                                 // enough since the last time to work out the light again
      dark = 0.0; float sun = 0.0, was = 0.0, hollow = 0.0, next = 0.0;
      if (body > 0.0) {
        for (int e = 0; e < 4; e++) { float s = e == 0 ? 2.2 : e == 1 ? 5.5 : e == 2 ? 11.5 : 21.0, q = there * thickness(p + 0.125 * s * uSun, air), m = MEAN;                          // towards the sun: the folds shade each other
          if (q > 3e-5) { if (deep0 > 0.05) m += deep0 * (fold(g0 + s * 0.125 * ta, last.x) - MEAN); if (deep1 > 0.05) m += deep1 * (fold(g1 + s * 0.125 * ta, last.y) - MEAN); sun += q * cut(m, q, deep) * (s * 1.27 - was); }
          was = s * 1.27; }
        was = 0.0;
        for (int e = 0; e < 3; e++) { float s = e == 0 ? 2.6 : e == 1 ? 7.5 : 17.0, q = there * thickness(p + 0.125 * s * uSway, air), m = MEAN;                                        // and towards the sky
          if (e == 0) next = q * (1.0 - clamp((600.0 - z) / 300.0, 0.0, 1.0) * CLEAR / (q + CLEAR + 1e-9));
          if (q > 3e-5) { if (deep0 > 0.05) m += deep0 * (fold(g0 + s * 0.125 * sa, last.x) - MEAN); if (deep1 > 0.05) m += deep1 * (fold(g1 + s * 0.125 * sa, last.y) - MEAN); hollow += q * cut(m, q, deep) * (s * 1.35 - was); }
          was = s * 1.35; }
      }
      vec4 L = flatly(uLight, cell), F = body > 0.0 ? flatly(uLight, cells_AIR(p + 0.125 * 26.67 * uSun)) : L;
      float near = (FLOOR + (1.0 - FLOOR) * exp(-HARD * hollow)) * (1.0 + KEEN * (n - 0.6));
      if (z < 320.0 && fine0 + fine1 > 0.02) {                                                                                                // close by, the small folds shade each other too
        float crease = 0.0; was = 0.0;
        for (int e = 0; e < 3; e++) { float s = e == 0 ? 0.55 : e == 1 ? 1.6 : 3.6, q = max(thick + (next - thick) * s / 2.6, 0.0), m = MEAN;
          if (q > 3e-4) { vec3 h0 = g0 + s * 0.125 * sa, h1 = g1 + s * 0.125 * sa;
            if (deep0 > 0.05) { m += deep0 * (1.0 - fine) * (fold(h0, last.x) - MEAN); if (fine0 > 0.0) m += fine0 * (fold(h0 * 4.7, 1.0) - MEAN); }
            if (deep1 > 0.05) { m += deep1 * (1.0 - fine) * (fold(h1, last.y) - MEAN); if (fine1 > 0.0) m += fine1 * (fold(h1 * 4.7, 1.0) - MEAN); }
            crease += real(m, q, deep, edge) * (s * 1.35 - was); }
          was = s * 1.35; }
        near *= 1.0 + min((320.0 - z) / 160.0, 1.0) * (1.55 * (0.10 + 0.90 * exp(-CREASED * crease)) - 1.0); }
      vec3 col = mix(SAND, SPICE, more.g);
      vec3 dusty = sent(col, sun + F.x, 1.0 - F.w, glow, 0.10 + near * (0.44 * exp(-0.26 * L.y) + 0.66 * exp(-0.36 * L.z))), sandy = grain > 0.0 ? sent(col, L.x, 1.0 - L.w, glow, 0.13 + 0.42 * exp(-0.30 * L.y) + 0.62 * exp(-0.42 * L.z)) : dusty;
      float veil = exp(-0.125 * z * reach / uVis); l = mix(dusty, sandy, grain / both) * veil + uHaze * (1.0 - veil);
    }
    d += k_ * l; v -= k_; away += k_ * z;
    if (v * left < 0.010) { v = 0.0; break; }
    z += stride;
  }
  o = vec4(c + left * d, max(left * v - 0.006, 0.0) / 0.994);
  oAway = vec4(mix(min(far, 900.0), 0.125 * away / max(1.0 - v, 1e-4), smoothstep(0.0, 0.02, 1.0 - v)), min(far, 6e4), 0.0, 1.0);
}`;

/** One ray for four points, in turn: the others keep what the last pictures knew, taken where the wind has carried it since, as long as the rays around do not say
 *  otherwise. The dust is as fine as with four times as many rays, and it does not flicker: what neighbouring pictures saw is joined. */
const STEADY = `
in vec2 vUv; out vec4 o;
uniform sampler2D uFresh, uAway, uPast, uDepth; uniform vec3 uEye, uRight, uUp, uBack, uEyeWas, uRightWas, uUpWas, uBackWas; uniform vec2 uTan, uTanWas, uClip; uniform ivec2 uTurn; uniform int uEvery; uniform float uShare, uSince; uniform bool uLost;
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy), last = textureSize(uFresh, 0) - 1, j = (i - uTurn + uEvery / 2) / uEvery; vec4 mean = vec4(0.0), square = vec4(0.0), beside = vec4(0.0); float all_ = 0.0, some = 0.0, away = 0.0;
  float raw = textureLod(uDepth, vUv, 0.0).r, here = min(raw >= 1.0 ? 6e4 : uClip.x * uClip.y / (uClip.y - raw * (uClip.y - uClip.x)), 6e4);
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) {
    ivec2 c = clamp(j + ivec2(x, y), ivec2(0), last); vec4 q = texelFetch(uFresh, c, 0); vec2 a = texelFetch(uAway, c, 0).rg, far_ = max(1.0 - abs(vec2(c * uEvery + uTurn - i)) / float(uEvery), 0.0);
    float w = 1.0 / (0.02 + abs(a.g - here) / min(a.g, here)), n = w * (far_.x * far_.y + 1e-3);                      // those that see as far as this one
    mean += w * q; square += w * q * q; all_ += w; beside += n * q; away += n * a.r; some += n; }
  mean /= all_; beside /= some; away /= some; square = 1.5 * sqrt(max(square / all_ - mean * mean, 0.0)) + 0.004;
  vec2 xy = (vUv * 2.0 - 1.0) * uTan; vec3 p = uEye + away * (xy.x * uRight + xy.y * uUp - uBack);
  if (all(greaterThan(p, LO_AIR)) && all(lessThan(p, HI_AIR))) p -= speed(p) * uSince;
  p -= uEyeWas; float z = -dot(p, uBackWas); vec2 q = vec2(dot(p, uRightWas), dot(p, uUpWas)) / max(z, 1e-3) / uTanWas * 0.5 + 0.5;
  bool own = j * uEvery + uTurn == i, known = !uLost && z > 0.0 && all(greaterThan(q, vec2(0.0))) && all(lessThan(q, vec2(1.0)));
  if (own) beside = texelFetch(uFresh, clamp(j, ivec2(0), last), 0);
  o = known ? mix(clamp(textureLod(uPast, q, 0.0), mean - square, mean + square), beside, own ? uShare : 0.12 * uShare) : beside; }`;

/** The dust was worked out for fewer points than the picture has: each pixel takes it from those, close by, that see as far as it does. */
const OVER = `
uniform sampler2D uDust, uFar; uniform vec2 uDustSize, uFarClip;
float farAt(vec2 q) { float z = textureLod(uFar, q, 0.0).r; return uFarClip.x * uFarClip.y / (uFarClip.y - min(z, 0.9999999) * (uFarClip.y - uFarClip.x)); }
vec4 dustOver(vec2 at) {
  vec2 q = at * uDustSize - 0.5, i = floor(q), f = q - i; float here = farAt(at), all_ = 0.0; vec4 s = vec4(0.0);
  for (int e = 0; e < 4; e++) { vec2 a = vec2(e & 1, e >> 1), c = (clamp(i + a, vec2(0.0), uDustSize - 1.0) + 0.5) / uDustSize; float w = (a.x > 0.5 ? f.x : 1.0 - f.x) * (a.y > 0.5 ? f.y : 1.0 - f.y) + 0.02, z = farAt(c); w /= 1e-3 + abs(z - here) / min(z, here); all_ += w; s += w * textureLod(uDust, c, 0.0); }
  return s / all_; }`;

/** What is left of the sun and of the sky on whatever stands in the shade of the sand. */
const SHADE = `
uniform sampler2D uAirLight; uniform mat4 uAirFrom; uniform vec3 uAirSun;
vec2 underDust(vec3 world) {
  vec3 p = (uAirFrom * vec4(world, 1.0)).xyz, q = p + 2.75 * uAirSun; vec2 s = vec2(1.0);
  if (all(greaterThan(q, LO_AIR)) && all(lessThan(q, HI_AIR))) s.x = exp(-0.9 * flatly(uAirLight, cells_AIR(q)).x);
  p.y = max(p.y, 0.0) + 2.5; if (all(greaterThan(p, LO_AIR)) && all(lessThan(p, HI_AIR))) s.y = 0.45 + 0.55 * exp(-0.35 * flatly(uAirLight, cells_AIR(p)).y);
  return s; }`;

async function unpacked(buffer) {
  const b = new Uint8Array(buffer);
  return b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : b;
}

/** data: the address of plume.bin, or what is in it. fine: for how many points the dust is worked out, beside the picture (0.5: one for four pixels), and most of them; rough: 1 as in the film, more: longer steps. woven: one ray for four points at each picture. */
export async function loadPlume(data, renderer, { fine = 0.5, most = 6e5, rough = 2.4, steps = 110, lit = 0.05, woven = true } = {}) {
  const bytes = await unpacked(typeof data === 'string' ? await (await fetch(data)).arrayBuffer() : data), line = bytes.indexOf(10), told = JSON.parse(new TextDecoder().decode(bytes.subarray(0, line))), cells = bytes.subarray(line + 1);
  const sizes = (box) => box.sides.map((s) => s.n), count = (box) => sizes(box).reduce((a, b) => a * b), names = ['BIG', 'LOW', 'JETS', 'SPRAY'], [nx, ny, nz] = sizes(told.air), rows = Math.ceil(nz / COLUMNS);
  const volume = (d, [x, y, z], format, wrap = T.ClampToEdgeWrapping) => Object.assign(new T.Data3DTexture(d, x, y, z), { format, type: T.UnsignedByteType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: wrap, wrapT: wrap, wrapR: wrap, unpackAlignment: 1, needsUpdate: true });
  const counts = told.boxes.map((b) => volume(new Uint8Array(2 * count(b)), sizes(b), T.RGFormat)), n = count(told.air), S = told.unit, L = told.look;
  const airA = volume(cells.slice(told.air.at, told.air.at + 4 * n), sizes(told.air), T.RGBAFormat), airB = volume(cells.slice(told.air.at + 4 * n, told.air.at + 8 * n), sizes(told.air), T.RGBAFormat);
  const near = volume(cells.slice(told.near.at, told.near.at + told.near.n.reduce((a, b) => a * b)), told.near.n, T.RedFormat), body = volume(cells.slice(told.body.at, told.body.at + told.body.n.reduce((a, b) => a * b)), told.body.n, T.RedFormat);
  const luck = new Uint8Array(32 ** 3); for (let i = 0, s = 7; i < luck.length; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; luck[i] = s >>> 24; }

  // ---- what every pass knows
  const half = (to) => `max(max(LO_${to}.x - p.x, p.x - HI_${to}.x), max(max(LO_${to}.y - p.y, p.y - HI_${to}.y), max(LO_${to}.z - p.z, p.z - HI_${to}.z))) < 0.0`;
  const COMMON = `precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D;
const float OLD = ${num(told.old)}, FAST = ${num(told.fast)}, MOST = ${num(told.most)}; const vec2 SHEET = ${vec([COLUMNS, rows])};
${told.boxes.map((b, i) => reading(names[i], b.sides)).join('')}${reading('AIR', told.air.sides)}
uniform sampler3D uAirA, uAirB${names.map((n) => `, u${n}`).join('')}; uniform vec3 uTau; uniform vec2 uWorks;
/** The machine stops: what it raised last goes away first, the rest follows the wind. It starts again: the plume grows from its mouths. */
float raised(float age) { age *= OLD; return max(smoothstep(uWorks.x - 2.5, uWorks.x + 2.5, age), 1.0 - smoothstep(uWorks.y - 2.5, uWorks.y + 2.5, age)); }
vec3 speed(vec3 p) { return (texture(uAirA, cells_AIR(p)).rgb * 2.0 - 1.0) * FAST; }
float mixed(float a, float b) { return MOST * mix(a * a * a, b * b * b, uTau.z); }
/** How thick the dust is, for an eighth of a metre. Between two counts it goes with the air. */
float thickness(vec3 p, vec3 v) {
  float s = 0.0; vec3 a = p - v * uTau.x, b = p + v * uTau.y;
  if (${half('BIG')}) s += mixed(texture(uBIG, cells_BIG(a)).r, texture(uBIG, cells_BIG(b)).g) * smoothstep(0.0, 22.0, HI_BIG.x - p.x) * smoothstep(0.0, 22.0, p.z - LO_BIG.z);
  if (${half('LOW')}) s += mixed(texture(uLOW, cells_LOW(a)).r, texture(uLOW, cells_LOW(b)).g);
  if (${half('JETS')}) s += mixed(texture(uJETS, cells_JETS(a)).r, texture(uJETS, cells_JETS(b)).g);
  if (${half('SPRAY')}) s += mixed(texture(uSPRAY, cells_SPRAY(a)).r, texture(uSPRAY, cells_SPRAY(b)).g);
  return s; }
float coarse(float q) { return MOST * q * q * q; }
/** A volume laid out flat, slice beside slice. */
vec3 slice(vec2 uv) { vec2 q = uv * SHEET, i = floor(q); return vec3(q - i, (i.y * SHEET.x + i.x + 0.5) / N_AIR.z); }
vec4 flatly(sampler2D a, vec3 c) {
  float z = c.z * N_AIR.z - 0.5, k = clamp(floor(z), 0.0, N_AIR.z - 2.0); vec2 q = clamp(c.xy, 0.5 / N_AIR.xy, 1.0 - 0.5 / N_AIR.xy);
  return mix(textureLod(a, (vec2(mod(k, SHEET.x), floor(k / SHEET.x)) + q) / SHEET, 0.0), textureLod(a, (vec2(mod(k + 1.0, SHEET.x), floor((k + 1.0) / SHEET.x)) + q) / SHEET, 0.0), clamp(z - k, 0.0, 1.0)); }
`;
  const turn = told.turn, TURN = `const mat3 TURN = mat3(${[0, 1, 2].map((c) => [0, 1, 2].map((r) => num(turn[r][c])).join(', ')).join(', ')});`;
  const LOOK = { WHOLE: L[0], DEEP: L[1], HARD: L[2], FLOOR: L[3], SMALL: L[4], PACE: L[5], KEEN: L[6], TINY: L[7], DRAWN: L[8], SHARP: L[10], CLEAR: L[11], CREASED: L[12], DEEP_NEAR: L[13], SMALL_NEAR: L[14], CLOSE: 2.5 * S, TILES: 1 / told.wide, NEAR_FAR: told.near.far, LIT: lit };
  const consts = `const float ${Object.entries(LOOK).map(([k, v]) => `${k} = ${num(v)}`).join(', ')}; const vec3 NEAR_LO = ${vec(told.near.lo)}, NEAR_SIZE = ${vec(told.near.n.map((q) => q * told.near.cell))}; const int STEPS = ${steps};`;
  const V = (v = 0) => ({ value: v }), v3 = () => ({ value: new T.Vector3() }), v2 = () => ({ value: new T.Vector2() });
  const know = { uAirA: V(airA), uAirB: V(airB), uTau: v3(), uWorks: { value: new T.Vector2(-10, 1e3) }, ...Object.fromEntries(names.map((n, i) => [`u${n}`, V(counts[i])])) };
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2)), stage = new T.Scene().add(quad), flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  const pass = (fragmentShader, uniforms, common = true) => new T.ShaderMaterial({ glslVersion: T.GLSL3, depthTest: false, depthWrite: false, uniforms: common ? { ...know, ...uniforms } : uniforms, vertexShader: FLAT, fragmentShader: (common ? COMMON : 'precision highp float; precision highp int;') + fragmentShader });
  const paint = (material, target, layer = 0) => { const was = renderer.getRenderTarget(), auto = renderer.autoClear; renderer.autoClear = false; quad.material = material; renderer.setRenderTarget(target, layer); renderer.render(stage, flat); renderer.setRenderTarget(was); renderer.autoClear = auto; };
  const soft = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false };
  const solid = (x, y, z, format, wrap) => { const t = new T.WebGL3DRenderTarget(x, y, z, soft); Object.assign(t.texture, { format, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: wrap, wrapT: wrap, wrapR: wrap, generateMipmaps: false }); return t; };
  const layers = (material, target, z) => { for (let i = 0; i < z; i++) { material.uniforms.uLayer.value = (i + 0.5) / z; paint(material, target, i); } material.dispose(); };

  // ---- once: the pattern of the folds, and how the air carries it
  const folds = solid(128, 128, 128, T.RGFormat, T.RepeatWrapping), rideA = solid(nx, ny, nz, T.RGBAFormat, T.ClampToEdgeWrapping), rideB = solid(nx, ny, nz, T.RGBAFormat, T.ClampToEdgeWrapping);
  layers(pass(FOLDS, { uLayer: V(), uLevels: { value: new T.Vector3(...told.folds) } }, false), folds, 128);
  layers(pass(RIDE, { uLayer: V(), uLife: V(told.life), uSecond: V(false) }), rideA, nz); layers(pass(RIDE, { uLayer: V(), uLife: V(told.life), uSecond: V(true) }), rideB, nz);
  const sheet = (type = T.HalfFloatType) => new T.WebGLRenderTarget(nx * COLUMNS, ny * rows, { ...soft, type }), crowd = sheet(), hidden = sheet(T.UnsignedByteType), fresh = new T.WebGLRenderTarget(4, 4, { ...soft, minFilter: T.NearestFilter, magFilter: T.NearestFilter, count: 2 });
  let light = sheet(), next = sheet(), dust = new T.WebGLRenderTarget(4, 4, soft), past = new T.WebGLRenderTarget(4, 4, soft);
  const sun = new T.Vector3(0, 1, 0), here = new T.Vector3(), from = new T.Matrix4(), spin = new T.Matrix4(), size = new T.Vector3();
  const hide = pass(HIDDEN, { uSun: v3(), uBody: V(body), uBodyLo: { value: new T.Vector3(...told.body.lo).subScalar(told.body.cell / 2) }, uBodySize: { value: new T.Vector3(...told.body.n).multiplyScalar(told.body.cell) } });
  const gather = pass(CROWD, {}), shine = pass(LIGHT, { uCrowd: V(crowd.texture), uHidden: V(hidden.texture), uSun: hide.uniforms.uSun, uBeside: v3() });
  const M = pass(TURN + consts + 'uniform float uGone;' + MARCH, {
    uDepth: V(null), uLight: V(light.texture), uFolds: V(folds.texture), uRideA: V(rideA.texture), uRideB: V(rideB.texture), uNear: V(near), uChance: V(volume(luck, [32, 32, 32], T.RedFormat, T.RepeatWrapping)), uEye: v3(), uRight: v3(), uUp: v3(), uBack: v3(), uSun: hide.uniforms.uSun,
    uE: v3(), uSky: v3(), uHaze: v3(), uSway: v3(), uShift0: v3(), uShift1: v3(), uTan: v2(), uClip: v2(), uAge: v2(), uWay: v2(), uWind: { value: new T.Vector2(...told.wind) }, uTexel: v2(), uKept: V(new Array(21).fill(0)), uVis: V(14000), uFocal: V(1000), uRough: V(rough), uFrame: V(), uClock: V(), uFloor: V(), uGone: V(), uWhole: v2(), uTurn: { value: new T.Vector2() }, uEvery: V(woven ? 2 : 1) });
  const K = M.uniforms, was = { uEyeWas: v3(), uRightWas: v3(), uUpWas: v3(), uBackWas: v3(), uTanWas: v2() };
  const steady = pass(STEADY, { ...Object.fromEntries(['uDepth', 'uEye', 'uRight', 'uUp', 'uBack', 'uTan', 'uClip', 'uTurn', 'uEvery'].map((k) => [k, K[k]])), ...was, uFresh: V(fresh.textures[0]), uAway: V(fresh.textures[1]), uPast: V(null), uShare: V(1), uSince: V(0), uLost: V(true) });
  const uniforms = { uDust: V(dust.texture), uFar: V(null), uDustSize: v2(), uFarClip: v2() }, shade = { uAirLight: V(light.texture), uAirFrom: { value: from }, uAirSun: hide.uniforms.uSun };

  const plume = {
    told, uniforms, over: OVER, fine, most, time: 0, frame: 0, root: null, shown: -1, skip: {}, part: 0, since: 0, times: 1,
    shift: [0, 1].map(() => new T.Vector3()), laps: [-1, -1], material: M, crowd, get dust() { return dust; }, get lightAt() { return light; },
    /** sun: towards it; sunE: its light; both as in harvester.light(). */
    light(o) {
      Object.assign(plume, { from: o }); sun.copy(o.sun).normalize(); const E = o.sunE.isVector3 ? o.sunE : new T.Vector3(...o.sunE), H = o.haze.isVector3 ? o.haze : new T.Vector3(...o.haze);
      M.uniforms.uE.value.copy(E).divideScalar(Math.PI); M.uniforms.uHaze.value.copy(H); M.uniforms.uSky.value.copy(H).multiplyScalar(0.62); M.uniforms.uVis.value = o.vis; plume.hid = false;
    },
    /** In onBeforeCompile of a built-in material that stands in the shade of the dust. */
    dress(shader) {
      Object.assign(shader.uniforms, shade);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${plume.shade}`).replace('#include <opaque_fragment>', `
        { vec2 left_ = underDust((vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition); outgoingLight = outgoingLight * left_.y + (reflectedLight.directDiffuse + reflectedLight.directSpecular) * (left_.x - left_.y); }\n#include <opaque_fragment>`);
    },
    shade: `const vec2 SHEET = ${vec([COLUMNS, rows])};${reading('AIR', told.air.sides)}\n${COMMON.slice(COMMON.indexOf('vec4 flatly'))}${SHADE}`, shades: shade,
    update(dt, harvester) {
      const u = M.uniforms, life = told.life;
      plume.time += dt; plume.since += dt; plume.root = harvester.root; u.uGone.value = harvester.work?.run ?? 0; u.uClock.value = plume.time + 60; plume.frame++;
      const on = harvester.works !== false, w_ = know.uWorks.value; if (on !== plume.on) { if (plume.on !== undefined) w_.setComponent(on ? 1 : 0, 0); if (!on) w_.y = -10; plume.on = on; }
      w_.x += dt * (w_.x > -5); if (on) w_.y += dt;
      const t = plume.time * told.rate, k = ((Math.floor(t) % told.frames) + told.frames) % told.frames, f = told.still ? 0 : t - Math.floor(t);
      know.uTau.value.set(f / told.rate, (1 - f) / told.rate, f);
      if (k !== plume.shown) {                                                             // the next count
        plume.shown = k; const next = (k + 1) % told.frames;
        told.boxes.forEach((b, i) => { const n = count(b), a = cells.subarray(b.at + n * k, b.at + n * (k + 1)), c = cells.subarray(b.at + n * next, b.at + n * (next + 1)), d = counts[i].image.data; for (let q = 0; q < n; q++) { d[2 * q] = a[q]; d[2 * q + 1] = c[q]; } counts[i].needsUpdate = true; });
      }
      for (let e = 0; e < 2; e++) {
        const q = plume.time / life + 0.5 * e, lap = Math.floor(q); u.uAge.value.setComponent(e, told.ages ? told.ages[e] : (q - lap) * life);
        if (lap !== plume.laps[e]) { plume.laps[e] = lap; if (told.shift) plume.shift[e].set(...told.shift[e]).multiplyScalar(1 / 176); else plume.shift[e].set(Math.random(), Math.random(), Math.random()); }
        u[`uShift${e}`].value.copy(plume.shift[e]);
      }
      const much = 1 - Math.abs(2 * u.uAge.value.y / life - 1), a = 0.5 * Math.PI * much, i = Math.min(7, Math.floor(8 * much)), w = 8 * much - i;
      u.uWay.value.set(Math.cos(a), Math.sin(a)); for (let q = 0; q < 20; q++) u.uKept.value[q] = told.kept[i][q] * (1 - w) + told.kept[i + 1][q] * w; u.uKept.value[20] = told.cut;
      // where the machine stands, its lean left out
      const m = harvester.root.matrixWorld; harvester.root.updateWorldMatrix(true, false); here.setFromMatrixPosition(m); here.y += told.lifted ?? 0.12;
      spin.extractRotation(m); const ahead = new T.Vector3(0, 0, 1).applyMatrix4(spin), yaw = Math.atan2(ahead.x, ahead.z); from.makeRotationY(-yaw).multiply(new T.Matrix4().makeTranslation(-here.x, -here.y, -here.z));
      hide.uniforms.uSun.value.copy(sun).transformDirection(from);
      if (!plume.hid && plume.from) { paint(hide, hidden); plume.hid = true; plume.part = 0; }
    },
    /** target: what the scene was drawn in, with its depthTexture. */
    draw(target, camera) {
      const u = M.uniforms, e = camera.matrixWorld.elements, way = (x, y, z) => new T.Vector3(x, y, z).transformDirection(from);
      u.uRight.value.copy(way(e[0], e[1], e[2])); u.uUp.value.copy(way(e[4], e[5], e[6])); u.uBack.value.copy(way(e[8], e[9], e[10])); u.uEye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(from);
      const tan = Math.tan(camera.fov * Math.PI / 360); u.uTan.value.set(tan * camera.aspect, tan); u.uClip.value.set(camera.near, camera.far); u.uDepth.value = target.depthTexture;
      const fine_ = Math.min(plume.fine, Math.sqrt(plume.most / (target.width * target.height))), w = 2 * Math.max(1, Math.round(target.width * fine_ / 2)), h = 2 * Math.max(1, Math.round(target.height * fine_ / 2)), every = u.uEvery.value;
      let lost = plume.since > 0.5 || was.uEyeWas.value.distanceTo(u.uEye.value) > 40;
      if (dust.width !== w || dust.height !== h) { for (const t of [dust, past]) t.setSize(w, h); fresh.setSize(w / every, h / every); lost = true; }
      u.uFocal.value = Math.max(h, 540) / 2 / tan;
      // the light in it, a sixth of the work at each picture: it changes slowly
      if (!plume.skip.light) for (let all_ = plume.part === 0 && !plume.lit; ; ) {
        if (plume.part === 0) { const b = u.uBack.value, flat_ = Math.hypot(b.x, b.z) || 1; shine.uniforms.uBeside.value.set(0.8 * b.x / flat_, 0.6, 0.8 * b.z / flat_); }      // the sky behind the camera, half way up
        const [m, t, k, n] = plume.part < 2 ? [gather, crowd, plume.part, 2] : [shine, next, plume.part - 2, 4], a = Math.round(t.height * k / n), b = Math.round(t.height * (k + 1) / n);
        t.scissorTest = true; t.scissor.set(0, a, t.width, b - a); paint(m, t); plume.part = (plume.part + 1) % 6;
        if (plume.part === 0) { [light, next] = [next, light]; u.uLight.value = shade.uAirLight.value = light.texture; plume.lit = true; const e = shine.uniforms.uBeside.value; u.uSway.value.set(0.6 * e.x, 1.11, 0.6 * e.z).normalize(); }
        if (!all_ || plume.part === 0) break; }
      if (!plume.skip.rays) for (let i = 0; i < plume.times; i++) {                                                                               // times: more for a picture that stays
        const k = plume.frame + i; u.uFrame.value = k % 64; u.uWhole.value.set(w, h); u.uTurn.value.set(...(every === 2 ? [[0, 0], [1, 1], [1, 0], [0, 1]][k % 4] : [0, 0]));
        paint(M, fresh);
        const y = steady.uniforms, dt = i ? 0 : plume.since; y.uPast.value = dust.texture; y.uSince.value = dt; y.uLost.value = lost && !i; y.uShare.value = i ? Math.max(1 / (1 + Math.floor(i / every ** 2)), 0.05) : Math.min(0.7, Math.max(0.25, 1 - Math.exp(-8 * every ** 2 * dt)));
        paint(steady, past); [dust, past] = [past, dust];
        for (const k of ['Eye', 'Right', 'Up', 'Back']) was[`u${k}Was`].value.copy(u[`u${k}`].value); was.uTanWas.value.copy(u.uTan.value); }
      plume.since = 0; uniforms.uDust.value = dust.texture;
      uniforms.uFar.value = target.depthTexture; uniforms.uDustSize.value.set(w, h); uniforms.uFarClip.value.copy(u.uClip.value);
    },
    dispose() { for (const t of [...counts, airA, airB, near, body]) t.dispose(); for (const t of [folds, rideA, rideB, crowd, light, next, hidden, dust, past, fresh]) t.dispose(); quad.geometry.dispose(); for (const m of [hide, gather, shine, M, steady]) m.dispose(); },
  };
  return plume;
}
