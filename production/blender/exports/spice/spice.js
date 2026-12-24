/**
 * The spice, grain by grain, in a Three.js scene: the bed of sand and amber that one sees kneeling in the desert, the grains that the wind carries over it, and what a
 * hand stirs up. An example for whoever puts it in the site: it is not used by Blender, nor by any other file here.
 *
 *   const spice = await loadSpice({ shapes: 'spice.glb', grains: 'grains.bin', ripples: 'ripples.webp' }, renderer, new GLTFLoader());
 *   scene.add(spice.group);                      // metres, y up, the wind towards +x; spice.group.position: where on the ground. Its ripples and its veins start there
 *   spice.light({ sun, sunE, sky });             // towards the sun; its light at right angles; sky(direction) -> [r, g, b]
 *   spice.update(seconds, camera, height);       // every frame. height: of the picture, in points
 *   spice.touch(x, z, dx, dz);                   // something passes over the sand: metres, metres per second
 *   lens.js draws the scene as a camera sees it, sharp at one distance only, then the powder (spice.veil) and the grains (spice.air) that the wind carries
 *
 * It is the scene of build_spice.py: the ripples, the veins (Ground.share) and the hops of the grains (flights) are the same formulas, noise included, worked out by the
 * graphics card. export_spice.py has dropped 61 000 grains on one another in a square of 48 mm that goes on without a seam; the 24 700 that can be seen are laid over the
 * ripples wherever the eye is. Whether a grain is sand or spice depends on the place. Tried with three 0.188.
 */
import * as T from 'three';

const NET = [42, 12], FACES = 12, SLOW = 1 / 20;            // points of a grain, near and far; faces that can flash; the wind is seen twenty times slower
const PUFFS = 8;                                            // gusts that a hand has raised

const HEAD = 'precision highp float; precision highp int; precision highp sampler2D; precision highp usampler2D;\n';
const FLAT = `${HEAD}in vec3 position; out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** lib/rock.py, bit for bit: what depends on it falls in the same places. */
const NOISE = `
float hash(ivec3 q, int s) { uint n = uint(q.x) * 374761393u + uint(q.y) * 668265263u + uint(q.z) * 1440662683u + uint(s) * 974634777u; n = (n ^ (n >> 13)) * 1274126177u; n = (n ^ (n >> 15)) * 2246822519u; return float((n ^ (n >> 16)) & 0xFFFFFFu) / 16777216.0; }
float noise(vec3 p, int s) {
  vec3 f = floor(p), u = p - f; ivec3 i = ivec3(f); u = u * u * u * (u * (u * 6.0 - 15.0) + 10.0); vec4 a = vec4(0.0);
  for (int k = 0; k < 4; k++) { ivec3 o = i + ivec3(0, k & 1, k >> 1); a[k] = mix(hash(o, s), hash(o + ivec3(1, 0, 0), s), u.x); }
  return mix(mix(a.x, a.y, u.y), mix(a.z, a.w, u.y), u.z); }
float fbm(vec2 at, int s, int octaves) { vec3 p = vec3(at, 3.7); float a = 0.5, t = 0.0, r = 0.0; for (int o = 0; o < octaves; o++) { r += a * noise(p, s + o); t += a; p = p * 2.03 + vec3(17.1, 5.3, 9.7); a *= 0.5; } return r / t; }
float step_(float v, float a, float b) { float t = clamp((v - a) / (b - a), 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }`;

/** simulate_spice.Ground: height of the ripples (mm) and share of spice, for a square of ground. */
const PLACE = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uTile; uniform vec3 uAt; uniform vec2 uSpot; uniform float uPoint, uLine; uniform bool uPlain;
const int SEED = 4;
${NOISE}
vec2 ground(vec2 p) {                                       // the simulated tile, read as smoothly as Blender does
  vec2 q = vec2(uSpot.x + p.x / uPoint, uSpot.y - p.y / uPoint), i = floor(q), f = q - i; ivec2 n = textureSize(uTile, 0); vec2 s = vec2(0.0);
  vec4 a = vec4(((-0.5 * f.x + 1.0) * f.x - 0.5) * f.x, (1.5 * f.x - 2.5) * f.x * f.x + 1.0, ((-1.5 * f.x + 2.0) * f.x + 0.5) * f.x, (0.5 * f.x - 0.5) * f.x * f.x);
  vec4 b = vec4(((-0.5 * f.y + 1.0) * f.y - 0.5) * f.y, (1.5 * f.y - 2.5) * f.y * f.y + 1.0, ((-1.5 * f.y + 2.0) * f.y + 0.5) * f.y, (0.5 * f.y - 0.5) * f.y * f.y);
  for (int r = 0; r < 4; r++) for (int c = 0; c < 4; c++) { ivec2 k = (ivec2(i) + ivec2(c - 1, r - 1)) % n; k += n * ivec2(lessThan(k, ivec2(0))); s += a[c] * b[r] * texelFetch(uTile, k, 0).rg; }
  return s; }
float share(vec2 p, vec2 g) {
  float bend = 420.0 * (fbm(p / 700.0, SEED + 7, 3) - 0.5), warp = 60.0 * (fbm(p / 110.0, SEED + 9, 3) - 0.5);
  float ridge = abs(2.0 * fbm(vec2((p.x + bend + warp) / 1500.0, (p.y - bend - warp) / 760.0), SEED, 2) - 1.0);
  float vein = step_(ridge, 0.42, 0.04) * step_(fbm(p / 900.0, SEED + 3, 2), 0.30, 0.55);
  float line = 20.0 + 150.0 * (fbm(vec2(p.y / 420.0, 0.0), SEED + 5, 2) - fbm(vec2(0.0), SEED + 5, 2)) + 0.05 * p.y, wide = p.y > 0.0 ? 40.0 + 0.13 * p.y : 40.0, off = (p.x - line + 0.9 * warp) / wide;
  float own = exp(-off * off) * step_(p.y + 1.4 * warp, -95.0, -25.0) * step_(p.y, 6000.0, 2500.0);                 // the richest one starts at the spot itself
  vein = max(vein * step_(length(p), 200.0, 900.0), own);
  float thread = fbm(vec2((p.x + 0.4 * warp) / 42.0, (p.y + 0.6 * warp) / 15.0), SEED + 1, 4), fine = fbm(vec2(p.x / 5.0, p.y / 3.2), SEED + 2, 2);
  float rest = clamp(0.24 + 0.66 * step_(g.y, -0.05, 0.85) + 0.26 * step_(g.x, 0.2, 2.6), 0.0, 1.0);                 // sheltered side, then the brink
  return clamp(0.025 + 0.95 * vein * rest * (0.42 + 1.15 * (thread - 0.12)) * (0.72 + 0.56 * fine), 0.0, 0.86); }
void main() { vec2 p = uAt.xy + (vUv - 0.5) * uAt.z, g = ground(p); o = vec4(g.x, share(p, g), 1.0, 1.0); }`;

/** Which of it the sun reaches: a crest of a few millimetres shades the whole hollow behind it. */
const SUNNY = `${HEAD}
in vec2 vUv; out vec4 o; uniform sampler2D uFrom; uniform vec3 uAt, uSun; uniform vec2 uSpan;
void main() {
  vec4 here = textureLod(uFrom, vUv, 0.0); vec2 way = normalize(vec2(uSun.x, -uSun.z)); float tall = -0.4, open_ = 0.0, d = uSpan.x;
  for (int i = 0; i < 34; i++) { tall = max(tall, (textureLod(uFrom, vUv + way * d / uAt.z, 0.0).r - here.r) / d); d *= uSpan.y; }
  for (int k = 0; k < 8; k++) { float a = float(k) * 0.785398, up = 0.0; vec2 w = vec2(cos(a), sin(a)); for (int i = 0; i < 9; i++) { float e = uSpan.x * 2.0 * exp2(0.62 * float(i)); up = max(up, (textureLod(uFrom, vUv + w * e / uAt.z, 0.0).r - here.r) / e); } open_ += 1.0 - up / sqrt(1.0 + up * up); }
  float e = uSun.y / length(uSun.xz); o = vec4(here.rg, smoothstep(-0.030, 0.034, e - tall), open_ / 8.0); }`;

/** Light on a grain, whatever draws it. */
const LIGHT = `
uniform vec3 uSun, uSunE, uSoft[4], uBed[2]; uniform sampler2D uAround;
const float PI = 3.14159265;
vec3 soft(vec3 n) { return max(uSoft[0] + uSoft[1] * n.x + uSoft[2] * n.y + uSoft[3] * n.z, vec3(0.0)); }                 // what the sky and the desert send
vec3 mirror(vec3 d, float rough) { return textureLod(uAround, vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, asin(clamp(d.y, -1.0, 1.0)) / PI + 0.5), 1.0 + 9.0 * rough).rgb; }
float gloss(float nl, float nv, float nh, float rough) { float a = rough * rough, q = a * a, d = nh * nh * (q - 1.0) + 1.0; return q / (PI * d * d) * 0.5 / max(nl * sqrt(nv * nv * (1.0 - q) + q) + nv * sqrt(nl * nl * (1.0 - q) + q), 1e-5); }
vec2 sent(float rough, float nv) { vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; return vec2(-1.04, 1.04) * a + r.zw; }
vec3 ramp(float t, vec4 a[6], int n) { vec3 c = a[0].rgb; for (int i = 1; i < n; i++) c = mix(c, a[i].rgb, clamp((t - a[i - 1].w) / (a[i].w - a[i - 1].w), 0.0, 1.0)); return c; }
const vec4 QUARTZ[6] = vec4[6](vec4(0.77, 0.515, 0.240, 0.0), vec4(0.865, 0.665, 0.385, 0.30), vec4(0.925, 0.775, 0.520, 0.64), vec4(0.955, 0.855, 0.670, 0.93), vec4(0.64, 0.34, 0.145, 0.965), vec4(0.12, 0.085, 0.06, 0.992));
const vec4 AMBER[6] = vec4[6](vec4(0.28, 0.078, 0.023, 0.0), vec4(0.53, 0.188, 0.048, 0.28), vec4(0.76, 0.365, 0.097, 0.60), vec4(0.89, 0.565, 0.180, 0.86), vec4(0.95, 0.76, 0.40, 1.0), vec4(1.0));
const vec4 GOLD[6] = vec4[6](vec4(0.42, 0.130, 0.032, 0.0), vec4(0.74, 0.340, 0.095, 0.45), vec4(0.88, 0.520, 0.180, 0.80), vec4(0.94, 0.67, 0.33, 1.0), vec4(1.0), vec4(1.0));
vec3 hue(int kind, float tone) { return kind == 0 ? ramp(tone, QUARTZ, 6) : kind == 1 ? ramp(tone, AMBER, 5) : ramp(tone, GOLD, 4); }
float polish(int kind, float tone) { float f = fract(tone * 53.0); return kind == 0 ? 0.44 : kind == 1 ? mix(0.08, 0.16, f) : mix(0.17, 0.25, f); }`;

/** One grain of the bed: where it lies, what it is. */
const GRAIN = `
uniform usampler2D uGrains; uniform sampler2D uMore, uShapes, uNear, uWide; uniform vec3 uNearAt, uWideAt, uEye, uAhead; uniform vec4 uBedAs; uniform float uFar;
struct Grain { vec3 at; float r, tone, sun, open_, line, share, facing; int kind, shape; vec4 turn; };
vec4 placeAt(vec2 p) { vec2 q = (p - uNearAt.xy) / uNearAt.z; return max(abs(q.x), abs(q.y)) < 0.49 ? textureLod(uNear, q + 0.5, 0.0) : textureLod(uWide, (p - uWideAt.xy) / uWideAt.z + 0.5, 0.0); }
uint stir(uint n) { n = n * 747796405u + 2891336453u; n = ((n >> ((n >> 28u) + 4u)) ^ n) * 277803737u; return (n >> 22u) ^ n; }
float part(inout uint s) { s = stir(s); return float(s) / 4294967296.0; }
vec4 anySide(inout uint s) { float a = part(s), b = 6.2831853 * part(s), c = 6.2831853 * part(s); return vec4(sqrt(1.0 - a) * vec2(sin(b), cos(b)), sqrt(a) * vec2(sin(c), cos(c))); }
vec3 turned(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
Grain grain(int g, vec2 middle, out bool none) {
  ivec2 at = ivec2(g & 255, g >> 8); uvec4 d = texelFetch(uGrains, at, 0); vec4 m = texelFetch(uMore, at, 0); Grain s;
  vec2 p = middle + (vec2(d.xy) / 65535.0 * 2.0 - 1.0) * uBedAs.x; vec4 place = placeAt(p);
  uint seed = uint(g) + stir(uint(int(floor(middle.x / 48.0)) * 73 + int(floor(middle.y / 48.0)) * 9151 + 70000));       // the square repeats, its grains do not
  float r = float(d.w >> 8u) / 255.0 * uBedAs.w, chance = fract(m.x + part(seed)), other = part(seed), which = part(seed);
  bool spice = chance < place.y, thin = other < (spice ? 0.21 : 0.007);
  s.kind = thin ? 2 : spice ? 1 : 0; s.shape = thin ? 15 + int(which * 3.999) : spice ? 7 + int(which * 7.999) : int(which * 6.999);
  s.r = r * (thin ? 1.39 : spice ? 1.12 : 0.965) * (1.0 - smoothstep(0.80, 1.0, distance(p, uEye.xy) / uFar)); none = s.r < 0.01;
  s.at = vec3(p, place.x + mix(uBedAs.y, uBedAs.z, float(d.z) / 65535.0)); s.tone = part(seed); s.turn = anySide(seed);
  float rise = (placeAt(p + uAhead.xy * 1.6).x - place.x) / 1.6;                                      // a slope that turns its back to a low sun takes next to nothing of it
  s.sun = place.z; s.open_ = place.w * m.y; s.line = m.z * m.z * 2.2 - 0.2 + rise; s.share = place.y; s.facing = place.z * clamp(1.0 - rise / uAhead.z, 0.0, 2.0); return s; }
vec3 world(vec3 p) { return vec3(p.x, p.z, -p.y) * 0.001; }`;

const BED_VERTEX = `${HEAD}
in float aId; in vec4 aBlock; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition, uOptics;
${GRAIN}
out vec3 vPos, vNormal, vOff; flat out vec4 vGrain; flat out vec4 vPlace; flat out int vKind;
void main() {
  int id = int(aId + 0.5), k = id / POINTS_; bool none; Grain s = grain(int(aBlock.z) * 128 + k, aBlock.xy, none);
  if (none) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
#ifdef FLAT_
  vPos = (modelMatrix * vec4(world(s.at), 1.0)).xyz; vOff = vec3(0.0); vNormal = vec3(part_(s.tone, 3.0), part_(s.tone, 5.0), part_(s.tone, 7.0));
#else
  int row = 2 * s.shape; vec3 p = texelFetch(uShapes, ivec2(id - k * POINTS_, row), 0).xyz, n = texelFetch(uShapes, ivec2(id - k * POINTS_, row + 1), 0).xyz;
  vOff = turned(s.turn, p); vNormal = turned(s.turn, n); vOff = vec3(vOff.x, vOff.z, -vOff.y); vNormal = vec3(vNormal.x, vNormal.z, -vNormal.y);
  vPos = (modelMatrix * vec4(world(s.at) + vOff * s.r * 0.001, 1.0)).xyz;
#endif
  vKind = s.kind; vGrain = vec4(s.tone, s.line, s.open_, s.share); vPlace = vec4(s.sun, s.r, s.facing, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0);
#ifdef FLAT_
  gl_PointSize = max(s.r * 0.00208 * uOptics.z / gl_Position.w, 1.0);
#endif
}`.replace('out vec3 vPos', 'float part_(float t, float k) { return fract(t * 1000.0 * k) * 2.0 - 1.0; }\nout vec3 vPos');

const BED_FRAGMENT = `${HEAD}
in vec3 vPos, vNormal, vOff; flat in vec4 vGrain; flat in vec4 vPlace; flat in int vKind; layout(location = 0) out vec4 o; uniform vec3 cameraPosition; uniform float uMost;
${LIGHT}
void main() {
  vec3 v = normalize(cameraPosition - vPos), n, off = vOff;
#ifdef FLAT_
  vec2 q = vec2(gl_PointCoord.x * 2.0 - 1.0, 1.0 - gl_PointCoord.y * 2.0); float d = dot(q, q); if (d > (vKind == 2 ? 0.55 : 1.0)) discard;
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), v)), up = cross(v, side); n = normalize(side * q.x + up * q.y + v * sqrt(max(1.0 - d, 0.0))); off = n;
  if (vKind > 0) n = normalize(mix(n, normalize(vNormal + 0.001), vKind == 2 ? 0.95 : 0.45)); if (dot(n, v) < 0.0) n = -n;
#else
  n = vKind == 0 ? normalize(vNormal) : normalize(cross(dFdx(vPos), dFdy(vPos))); if (dot(n, v) < 0.0) n = vKind == 0 ? normalize(n - 1.02 * dot(n, v) * v) : -n;
#endif
  float tone = vGrain.x, nl = dot(n, uSun), nv = max(dot(n, v), 0.06), flat_ = length(uSun.xz), rough = polish(vKind, tone);
  // the neighbours hide the sun from its foot, not from its head: they are about two radii away
  float high = uSun.y / flat_, near_ = (2.0 * vGrain.y - off.y) / max(2.0 - dot(off.xz, uSun.xz / flat_), 0.6), lit = vPlace.x * smoothstep(-0.10, 0.10, high - near_), some = vPlace.x * clamp(0.55 + 0.9 * (high - vGrain.y), 0.0, 1.0);
  float open_ = clamp(vGrain.z * (0.70 + 0.45 * off.y), 0.0, 1.0);
  vec3 rho = hue(vKind, tone), sunE = uSunE * lit, bed = mix(uBed[0], uBed[1], vGrain.w) * (0.30 + 0.70 * vPlace.z), around = soft(n) * open_ + bed * (1.0 - open_) * (0.08 + 0.26 * vGrain.z), c;
  float ahead = max(-dot(v, uSun), 0.0);
  vec3 h = normalize(uSun + v); float shine = nl > 0.0 ? gloss(nl, nv, max(dot(n, h), 0.0), rough) * nl : 0.0, f5 = pow(1.0 - max(dot(v, h), 0.0), 5.0); vec2 env = sent(rough, nv);
  vec3 back = reflect(-v, n), seen = mix(bed / PI * 0.3, mirror(vec3(back.x, max(back.y, 0.0), back.z), rough), smoothstep(-0.15, 0.35, back.y) * open_);
  if (vKind == 0) {                                         // quartz frosted by the wind: a shell that lets 0.42 of the light in, and out again
    vec3 through = 0.1764 * rho * rho / (1.0 - 0.58 * rho);
    c = (0.58 * rho * (sunE * max(nl, 0.0) + around) + through * (uSunE * 0.25 * some + around)) / PI;
    if (fract(tone * 37.0) < 0.10) c = mix(c, vec3(1.0, 0.90, 0.72) * (uSunE * some * 0.10 * pow(ahead, 10.0) + (around + bed * 0.2) / PI), 0.75);      // one in ten is clear
    c += sunE * shine * 0.7 * (0.044 + 0.956 * f5) + seen * (0.044 * env.x + env.y);
  } else if (vKind == 1) {                                  // amber: part of what one sees is what lies behind it
    float clear_ = mix(0.25, 0.70, tone);
    c = rho / PI * (1.0 - clear_) * (sunE * max(nl, 0.0) + around) + rho * clear_ * (around * 0.42 / PI + uSunE * some * 0.05 * pow(ahead, 10.0));
    c += vec3(1.0, 0.80, 0.55) * (sunE * shine * (0.047 + 0.953 * f5) + seen * (0.047 * env.x + env.y));
  } else {                                                  // a scale: a small mirror, thin enough to glow
    c = rho / PI * (0.25 * 0.82 * (sunE * max(nl, 0.0) + around) + 0.18 * (sunE * max(-nl, 0.0) + around));
    c += 0.82 * (0.01 + 0.75 * rho) * (sunE * shine + seen * (env.x + env.y));
  }
  o = vec4(min(c, vec3(uMost)), 1.0); }`;

/** The ground under the grains and, further away, the ground without them: Spice_Ground of lib/spice_shader.py. */
const LAND_VERTEX = `${HEAD}
in vec2 aRing; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
${GRAIN}
out vec3 vPos; out vec2 vP; out float vUnder;
void main() {
  vP = uEye.xy + aRing.x * vec2(cos(aRing.y), sin(aRing.y)); float near_ = clamp((2600.0 - aRing.x) / 1400.0, 0.0, 1.0); vUnder = 1.0 - smoothstep(0.80, 0.97, aRing.x / uFar);
  float h = placeAt(vP).x * near_ * near_ * (3.0 - 2.0 * near_) + mix(0.9, -0.15, vUnder);
  vPos = (modelMatrix * vec4(world(vec3(vP, h)), 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.0); }`;
const LAND_FRAGMENT = `${HEAD}
in vec3 vPos; in vec2 vP; in float vUnder; layout(location = 0) out vec4 o; uniform vec3 cameraPosition, uHaze; uniform float uVis, uPoint; uniform vec2 uSpot; uniform sampler2D uTile;
${GRAIN}
${LIGHT}
${NOISE}
float rough_(float c) { float s = sqrt(1.0 - c * c), a = acos(c); return 0.2472 * (PI + s * (a - 0.6666667 - s * c) + 0.6666667 * s / max(c, 0.01) * (1.0 - s * s * s)); }
const vec3 SAND = vec3(0.655, 0.395, 0.190), SPICE = vec3(0.355, 0.142, 0.040);      // many grains together, measured on them
void main() {
  vec3 to = cameraPosition - vPos; float away = length(to), r = distance(vP, uEye.xy); vec3 v = to / away; vec4 place = placeAt(vP);
  float step_mm = r < 0.45 * uNearAt.z ? 1.3 : 6.0, beyond = smoothstep(0.40, 0.48, max(abs(vP.x - uWideAt.x), abs(vP.y - uWideAt.y)) / uWideAt.z);
  vec2 slope = vec2(placeAt(vP - vec2(step_mm, 0.0)).x - placeAt(vP + vec2(step_mm, 0.0)).x, placeAt(vP - vec2(0.0, step_mm)).x - placeAt(vP + vec2(0.0, step_mm)).x) / (2.0 * step_mm);
  if (beyond > 0.0) { vec2 q = vec2(uSpot.x + vP.x / uPoint, uSpot.y - vP.y / uPoint) / 1024.0, e = vec2(2.0 / 1024.0, 0.0);
    slope = mix(slope, vec2(texture(uTile, q - e.xy).x - texture(uTile, q + e.xy).x, texture(uTile, q + e.yx).x - texture(uTile, q - e.yx).x) / (4.0 * uPoint) * smoothstep(90000.0, 20000.0, r), beyond); }
  vec3 n = normalize(vec3(slope.x, 1.0, -slope.y)); float share = mix(place.y, 0.10, beyond), sunny = mix(place.z, 0.9, beyond), wide = length(fwidth(vP));
  float speck = mix(0.5, 0.65 * noise(vec3(vP * 2.3, 1.0), 3) + 0.35 * noise(vec3(vP * 4.7, 5.0), 4), clamp(1.4 - wide * 1.6, 0.0, 1.0));
  vec3 dune = mix(vec3(0.58, 0.385, 0.215), vec3(0.51, 0.29, 0.13), smoothstep(0.35, 0.65, fbm(vP / 625000.0, 9, 3)));
  vec3 rho = mix(mix(SAND, dune, smoothstep(1500.0, 60000.0, r)), SPICE, share) * mix(0.72, 1.28, smoothstep(0.2, 0.8, speck)) * mix(1.0, 0.68, smoothstep(-0.3, 0.9, dot(v, uSun)));
  float nl = max(dot(n, uSun), 0.0), nv = max(dot(n, v), 0.02), t = dot(uSun, v) - nl * nv; if (t > 0.0) t /= max(nl, nv); vec3 h = normalize(uSun + v);
  vec3 c = rho * (uSunE * nl * sunny * ((1.0 + t) * 0.2472 + 1.56 * rho / (1.0 - 0.167 * rho) * (1.0 - rough_(nl)) * (1.0 - rough_(nv))) + soft(n) * mix(place.w, 1.0, beyond) / PI);
  c += uSunE * nl * sunny * gloss(max(nl, 0.02), nv, max(dot(n, h), 0.0), 0.92) * (0.008 + 0.992 * pow(1.0 - max(dot(v, h), 0.0), 5.0));
  c *= mix(1.0, 0.09, vUnder);                              // under the grains: what one sees between them is deep in the shade
  float metres = away * 1.0; c = mix(uHaze, c, exp(-metres / uVis)); o = vec4(c, 1.0); }`;

/** The grains in the air: simulate_spice.flown at any instant, drawn as wide as they are blurred. */
const AIR_VERTEX = `${HEAD}
in float aId; in vec4 aStart, aSpeed, aLife, aLook; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition, uOptics; uniform vec2 uSize, uClip; uniform sampler2D uDepth; uniform float uTime, uNow, uWorldBox, uWind;
uniform vec4 uPuff[${PUFFS}], uPuffWay[${PUFFS}];
${GRAIN}
${LIGHT}
out vec2 vAt; flat out vec4 vColour; flat out vec3 vShape; flat out float vDepth;
void main() {
  float weight = aLife.z, soft_ = aLife.w, t, life = aStart.w, kind = aLook.x; vec2 begin; bool thrown = aLook.w >= 0.0; float up0 = 0.0; vec3 leave = aSpeed.xyz; float breeze = aSpeed.w, drag = aLife.y;
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vec4 puff = vec4(0.0), way = vec4(0.0);
  if (thrown) { puff = uPuff[int(aLook.w)]; way = uPuffWay[int(aLook.w)]; float age = uNow - puff.z; if (puff.w <= 0.0 || age < 0.0) return; t = age * ${SLOW} * 1.25 - aLife.x; if (t < 0.0 || t > life) return;
    begin = puff.xy + aStart.xy * 9.0 + way.xy * aStart.z * 14.0; leave *= 0.45 + 0.75 * puff.w; leave.xy += way.xy * (0.35 + 0.4 * puff.w); }
  else { float turn_ = uTime / aLife.x + aStart.z, round_ = floor(turn_); t = (turn_ - round_) * aLife.x; if (t > life) return;
    uint s = uint(round_) * 7919u + uint(gl_InstanceID) * 104729u; begin = fract(aStart.xy + vec2(part(s), part(s))); begin = uEye.xy + uWorldBox * (fract(begin - uEye.xy / uWorldBox) - 0.5); }
  vec4 place = placeAt(begin); float k = 1000.0 * drag * (1.0 - exp(-t / drag)), fall = 9.81 * drag * weight, w = thrown ? 0.35 : uWind;
  vec3 p = vec3(begin, place.x + 0.9 + aLook.z) + vec3(1000.0 * breeze * w * t + (leave.x - breeze * w) * k, leave.y * k, (leave.z + fall) * k - 1000.0 * fall * t);
  float decay = exp(-t / drag); vec3 speed = vec3(breeze * w + (leave.x - breeze * w) * decay, leave.y * decay, (leave.z + fall) * decay - fall) * ${(SLOW * 1000).toFixed(1)};      // mm for a second of the visitor's
  if (!thrown) for (int i = 0; i < ${PUFFS}; i++) if (uPuff[i].w > 0.0) { float age = uNow - uPuff[i].z; vec2 d = p.xy - uPuff[i].xy - uPuffWay[i].xy * 20.0 * age; float g = uPuff[i].w * exp(-dot(d, d) / 700.0) * (1.0 - exp(-5.0 * age)) * exp(-0.7 * age); p += vec3(uPuffWay[i].xy * 26.0 + normalize(d + 0.01) * 12.0, 16.0) * g; }
  float a = t / life, size = aSpeed.w > -1.0 ? aLook.y * smoothstep(0.0, soft_, min(a, 1.0 - a)) : 0.0; if (size <= 0.004) return;
  int family = int(kind + 0.5); uint s = uint(gl_InstanceID) * 2654435761u; float tone = part(s);
  vec3 mid = (modelMatrix * vec4(world(p), 1.0)).xyz, v = cameraPosition - mid; float far = length(v); v /= far;
  vec4 c0 = projectionMatrix * viewMatrix * vec4(mid, 1.0); if (c0.w < 0.004) return;
  vec4 c1 = projectionMatrix * viewMatrix * vec4(mid + world(speed) / 96.0, 1.0); vec2 go = (c1.xy / c1.w - c0.xy / c0.w) * 0.5 * uSize;          // the shutter stays open for a 48th of a second
  float r = size * 0.001 * uOptics.z / c0.w, blur = 0.5 * uOptics.x * abs(c0.w - uOptics.y) / (c0.w * uOptics.y) * uOptics.z, wide = max(r + blur, 0.75), length_ = min(length(go), 90.0);
  vec2 dir = length_ > 0.01 ? go / length(go) : vec2(1.0, 0.0), q = vec2(int(aId) == 1 || int(aId) == 2 ? 1.0 : -1.0, aId > 1.5 ? 1.0 : -1.0); vec2 at = q * (vec2(length_, 0.0) + wide + 1.0);
  float cover = min(r * r / (wide * (wide + 1.27 * length_)), 1.0), ahead = max(-dot(v, uSun), 0.0); if (cover < 0.0015 && family < 2) return;
  // tumbling: a scale flashes when it passes the right way
  float turn_ = uNow * 13.8 * (part(s) * 2.0 - 1.0) + 6.2831853 * part(s); vec4 any = anySide(s); vec3 n = turned(any, vec3(cos(turn_), 0.0, sin(turn_))), h = normalize(uSun + v); if (dot(n, h) < 0.0) n = -n;
  vec3 rho = hue(family, tone), lit = uSunE * mix(1.0, place.z, exp(-max(p.z - place.x, 0.0) / 6.0)); float nl = max(dot(n, uSun), 0.0), nv = max(dot(n, v), 0.08);
  vec3 body = rho / PI * (family == 0 ? 0.9 : 0.42) * (lit * (0.10 + 0.50 * nl + 0.3 * pow(ahead, 3.0)) + soft(v) * 0.8), flash = family > 0 ? (family == 2 ? 0.8 * rho : vec3(0.05, 0.04, 0.028)) * lit * gloss(nl, nv, max(dot(n, h), 0.0), 0.20) * nl * nv * 0.5 : vec3(0.0);
  vec2 seenAt = c0.xy / c0.w * 0.5 + 0.5; float z = textureLod(uDepth, clamp(seenAt, 0.0, 1.0), 0.0).r, there = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)), whole = smoothstep(1.5, 4.0, blur); if (blur > 4.0 && there < c0.w - 0.0006) return;
  cover *= 1.0 - smoothstep(40.0, 90.0, wide); if (thrown) { body *= 1.6; flash *= 2.5; } vColour = vec4(body * cover + flash * cover, cover); vShape = vec3(length_, wide, whole); vAt = at; vDepth = c0.w;
  gl_Position = vec4(c0.xy + (dir * at.x + vec2(-dir.y, dir.x) * at.y) / uSize * 2.0 * c0.w, c0.z, c0.w); }`;
const AIR_FRAGMENT = `${HEAD}
in vec2 vAt; flat in vec4 vColour; flat in vec3 vShape; flat in float vDepth; out vec4 o; uniform sampler2D uDepth; uniform vec2 uClip, uSize;
void main() {
  vec2 q = vec2(max(abs(vAt.x) - vShape.x, 0.0), vAt.y); float d = length(q), a = clamp(vShape.y - d + 0.5, 0.0, 1.0); if (a <= 0.0) discard;
  float z = textureLod(uDepth, gl_FragCoord.xy / uSize, 0.0).r, far = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); a *= max(vShape.z, smoothstep(-0.0012, 0.0002, far - vDepth));
  o = vColour * a; }`;

/** Faces that send the sun straight to the eye: where they are out of focus they are discs of light. */
const GLINT_VERTEX = `${HEAD}
in float aId; in vec4 aBlock; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; uniform vec3 cameraPosition, uOptics; uniform vec2 uSize, uClip; uniform sampler2D uFaces, uDepth; uniform float uMost, uPointMost;
${GRAIN}
${LIGHT}
flat out vec4 vColour;
void main() {
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vColour = vec4(0.0); bool none; Grain s = grain(int(aBlock.z) * 128 + int(aId), aBlock.xy, none); if (none || s.kind == 0 || s.sun < 0.02) return;
  vec3 mid = (modelMatrix * vec4(world(s.at), 1.0)).xyz, v = cameraPosition - mid; float far = length(v); v /= far; vec3 h = normalize(uSun + v), sum = vec3(0.0), rho = hue(s.kind, s.tone); float rough = polish(s.kind, s.tone), vh = max(dot(v, h), 0.0);
  vec4 back = vec4(-s.turn.xyz, s.turn.w); vec3 b = turned(back, vec3(h.x, -h.z, h.y)); vec3 off = vec3(0.0); float best = 0.0;
  for (int i = 0; i < ${FACES}; i++) { vec4 f = texelFetch(uFaces, ivec2(i, s.shape), 0); float nh = dot(f.xyz, b); if (nh < 0.90 || f.w <= 0.0) continue;
    vec3 n = turned(s.turn, f.xyz); n = vec3(n.x, n.z, -n.y); float nl = dot(n, uSun), nv = dot(n, v); if (nl <= 0.0 || nv <= 0.0) continue;
    float lit = smoothstep(-0.10, 0.10, uSun.y / length(uSun.xz) - (2.0 * s.line - 0.7 * n.y) / max(2.0 - 0.7 * dot(n.xz, normalize(uSun.xz)), 0.6)), g = gloss(nl, nv, nh, rough) * nl * nv * f.w * lit; sum += g; if (g > best) { best = g; off = n; } }
  if (best <= 0.0) return;
  vec3 light = sum * uSunE * s.sun * (s.kind == 2 ? 0.8 * rho : vec3(1.0, 0.80, 0.55) * (0.047 + 0.953 * pow(1.0 - vh, 5.0)));       // times the area it is seen under, in squares of its radius
  vec4 c = projectionMatrix * viewMatrix * vec4(mid + off * s.r * 0.0008, 1.0); if (c.w < 0.004) return;
  float r = s.r * 0.001 * uOptics.z / c.w, blur = 0.5 * uOptics.x * abs(c.w - uOptics.y) / (c.w * uOptics.y) * uOptics.z, wide = max(sqrt(blur * blur + 0.3 * r * r), 0.7);
  vec3 radiance = light * r * r / (PI * wide * wide) * smoothstep(0.8, 2.2, blur / max(r, 0.5) + 0.35 * blur); if (max(radiance.r, radiance.g) < 0.35) return;
  vec2 at = c.xy / c.w * 0.5 + 0.5; if (at.x < -0.1 || at.x > 1.1 || at.y < -0.1 || at.y > 1.1) return;
  float z = textureLod(uDepth, clamp(at, 0.0, 1.0), 0.0).r, there = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x)); if (there < c.w - s.r * 0.0004) return;
  vColour = vec4(radiance, wide); gl_PointSize = min(2.0 * wide + 2.0, uPointMost); gl_Position = c; }`;
const GLINT_FRAGMENT = `${HEAD}
flat in vec4 vColour; out vec4 o;
void main() {                                               // seven blades, as the camera in Blender
  vec2 q = (gl_PointCoord - 0.5) * (2.0 * vColour.w + 2.0); float d = length(q), a = mod(atan(q.y, q.x) + 0.3, 0.8975979) - 0.4487990, edge = vColour.w * mix(1.0, 0.92 / cos(a), smoothstep(3.0, 9.0, vColour.w));
  float k = clamp(edge - d + 0.5, 0.0, 1.0); if (k <= 0.0) discard; o = vec4(vColour.rgb * k * (0.86 + 0.22 * smoothstep(0.4, 1.0, d / edge)), 0.0); }`;

/** The finest powder, carried just above the ground in threads along the wind: lib/spice_shader.veil, walked through in a few steps. */
const VEIL = `${HEAD}precision highp sampler3D;
in vec2 vUv; out vec4 o; uniform sampler3D uCloud; uniform sampler2D uDepth; uniform vec2 uClip; uniform vec3 uEye, uSun, uSunE, uSoft[4]; uniform mat4 uBack; uniform float uTime, uNow, uWind, uPowder; uniform vec4 uPuff[${PUFFS}], uPuffWay[${PUFFS}];
void main() {
  vec4 a = uBack * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); vec3 d = normalize(a.xyz / a.w); float z = textureLod(uDepth, vUv, 0.0).r; vec4 e = uBack * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
  float far = length(e.xyz / e.w) * 1000.0, top = 52.0, from = 6.0, to = min(far, 520.0); vec3 way = vec3(d.x, -d.z, d.y);                                     // millimetres, z up
  if (uEye.z > top) from = max(from, (top - uEye.z) / min(way.z, -1e-4)); else if (way.z > 0.0) to = min(to, (top - uEye.z) / way.z);
  o = vec4(0.0, 0.0, 0.0, 1.0); if (to <= from) return;
  float c = dot(d, uSun), phase = 0.6156 / (12.566 * pow(1.3844 - 1.24 * c, 1.5)), dt = (to - from) / float(STEPS_); vec3 lit = uSunE * phase + max(uSoft[0], vec3(0.0)) / 3.14159;
  for (int i = 0; i < STEPS_; i++) {
    vec3 p = uEye + way * (from + (float(i) + 0.5) * dt); float x = p.x - uTime * 1300.0; vec3 q = vec3(x / 85.0, p.y / 17.0, p.z / 13.0 + uTime * 9.0) / 32.0;
    float fine = 0.53 * textureLod(uCloud, q, 0.0).r + 0.27 * textureLod(uCloud, q * 2.0 + 0.31, 0.0).r + 0.20 * textureLod(uCloud, q * 4.0 + 0.67, 0.0).r, gust = textureLod(uCloud, vec3(x / 340.0, p.y / 160.0, p.z / 300.0 + uTime * 3.0) / 32.0 + 0.5, 0.0).r;
    float k = smoothstep(0.44, 0.74, fine) * smoothstep(0.36, 0.64, gust) * exp(-max(p.z, 0.0) / 8.5) * 0.019 * uPowder * uWind * (1.0 - smoothstep(300.0, 520.0, from + float(i) * dt));
    for (int j = 0; j < ${PUFFS}; j++) if (uPuff[j].w > 0.0) {                              // what a hand has raised: it swells, rises and goes with the wind
      float age = uNow - uPuff[j].z, R = 9.0 + 24.0 * (1.0 - exp(-1.6 * age)); vec3 c_ = vec3((p.xy - uPuff[j].xy - uPuffWay[j].xy * 30.0 * (1.0 - exp(-1.5 * age)) - vec2(26.0 * uWind * age, 0.0)) / R, (p.z - 3.0 - 13.0 * (1.0 - exp(-1.3 * age))) / (0.62 * R));
      k += uPuff[j].w * 0.030 * exp(-dot(c_, c_)) * (1.0 - exp(-9.0 * age)) * exp(-0.85 * age) * (0.25 + 1.5 * smoothstep(0.36, 0.66, fine)); }
    float t = exp(-k * smoothstep(52.0, 34.0, p.z) * dt);
    o.rgb += lit * vec3(0.98, 0.64, 0.30) * (1.0 - t) * o.a; o.a *= t; } }`;

export async function loadSpice(files, renderer, loader, { phone = false, spot = [706, 548], reach = 300 } = {}) {
  const get = async (f) => (f instanceof ArrayBuffer ? f : (await fetch(f)).arrayBuffer());
  const [model, bin, picture] = await Promise.all([get(files.shapes), get(files.grains), files.ripples instanceof ImageBitmap ? files.ripples : get(files.ripples).then((b) => createImageBitmap(new Blob([b]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }))]);
  const gltf = await loader.parseAsync(model, ''), U = (o) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }]));
  renderer.extensions.get('EXT_color_buffer_float'); renderer.extensions.get('EXT_color_buffer_half_float');

  // -------------------------------------------------------------- the grains
  const size = new DataView(bin).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(bin, 4, size))), N = head.grains, ROWS = Math.ceil(N / 256), BLOCK = head.block;
  const place = new Uint16Array(256 * ROWS * 4); place.set(new Uint16Array(bin, 4 + size, N * 4));
  const line = new Uint8Array(bin, 4 + size + N * 8, N * head.suns), more = new Uint8Array(bin, 4 + size + N * (8 + head.suns), N * 2);
  const grains = Object.assign(new T.DataTexture(place, 256, ROWS, T.RGBAIntegerFormat, T.UnsignedShortType), { internalFormat: 'RGBA16UI', needsUpdate: true });
  const rest = new T.DataTexture(new Uint8Array(256 * ROWS * 4), 256, ROWS, T.RGBAFormat);
  for (let i = 0; i < N; i++) { rest.image.data[4 * i] = more[2 * i]; rest.image.data[4 * i + 1] = more[2 * i + 1]; }
  // their shapes, all on the same net
  const names = [...Array(7)].map((_, i) => `Quartz_${i + 1}`).concat([...Array(8)].map((_, i) => `Spice_${i + 1}`), [...Array(4)].map((_, i) => `Flake_${i + 1}`)), mesh = {};
  gltf.scene.traverse((o) => { if (o.isMesh) mesh[o.name] = o.geometry; });
  const nets = NET.map((n, k) => {
    const px = new Float32Array(n * names.length * 2 * 4);
    names.forEach((name, s) => { const g = mesh[k ? `${name}_far` : name]; for (const [row, a] of [[0, g.attributes.position], [1, g.attributes.normal]]) for (let i = 0; i < n; i++) px.set([a.getX(i), -a.getZ(i), a.getY(i), 0], ((2 * s + row) * n + i) * 4); });      // back to the axes of Blender
    return { map: Object.assign(new T.DataTexture(px, n, names.length * 2, T.RGBAFormat, T.FloatType), { needsUpdate: true }), index: [...mesh[k ? 'Quartz_1_far' : 'Quartz_1'].index.array] };
  });
  // the faces of the clear ones: the triangles that lean the same way, together
  const faces = new Float32Array(FACES * names.length * 4), A = new T.Vector3(), B = new T.Vector3(), C = new T.Vector3();
  names.forEach((name, s) => {
    if (s < 7) return;
    const g = mesh[name], p = g.attributes.position, list = [], at = (v, i) => v.set(p.getX(i), -p.getZ(i), p.getY(i));
    for (let t = 0; t < g.index.count; t += 3) { at(A, g.index.array[t]); at(B, g.index.array[t + 1]).sub(A); at(C, g.index.array[t + 2]).sub(A); const n = B.clone().cross(C), area = n.length() / 2; if (area > 1e-5) list.push([n.normalize(), area]); }
    list.sort((a, b) => b[1] - a[1]);
    const sets = [];
    for (const [n, area] of list) { const f = sets.find((q) => q.n.dot(n) > 0.965); if (f) { f.sum.addScaledVector(n, area); f.area += area; f.n.copy(f.sum).normalize(); } else sets.push({ n: n.clone(), sum: n.clone().multiplyScalar(area), area }); }
    sets.sort((a, b) => b.area - a.area).slice(0, FACES).forEach((f, i) => faces.set([f.n.x, f.n.y, f.n.z, f.area], (s * FACES + i) * 4));
  });

  // -------------------------------------------------------------- the ground: worked out for the place where the eye is
  const flat = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3))), one = new T.Camera(), sheet = new T.Scene().add(flat); flat.frustumCulled = false;
  const pass = (material, target) => { const was = renderer.getRenderTarget(); flat.material = material; renderer.setRenderTarget(target); renderer.render(sheet, one); renderer.setRenderTarget(was); };
  const raw = (fragmentShader, uniforms, vertexShader = FLAT, more_ = {}) => new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...more_ });
  const target = (n, o = {}) => new T.WebGLRenderTarget(n, n, { type: T.HalfFloatType, format: T.RGBAFormat, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, ...o });
  const image = new T.Texture(picture); Object.assign(image, { flipY: false, generateMipmaps: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter, needsUpdate: true });
  const RIPPLES = 4335 / 1024, tile = target(1024, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
  { // Ground.__init__: the ripples without the swell under them, and the side that falls away downwind
    const a = target(1024, { minFilter: T.NearestFilter, magFilter: T.NearestFilter }), b = a.clone(), read = 'float at(ivec2 q) { q = (q + 2048) % 1024; return texelFetch(uFrom, q, 0).r; }';
    const wide = raw(`${HEAD}out vec4 o; uniform sampler2D uFrom; uniform ivec2 uWay; ${read} void main() { float s = 0.0, w = 0.0; for (int i = -56; i <= 56; i++) { float g = exp(-0.5 * float(i * i) / 196.0); s += g * at(ivec2(gl_FragCoord.xy) + i * uWay); w += g; } o = vec4(s / w); }`, U({ uFrom: image, uWay: new T.Vector2(1, 0) }));
    wide.uniforms.uWay.value = [1, 0]; pass(wide, a); wide.uniforms.uFrom.value = a.texture; wide.uniforms.uWay.value = [0, 1]; pass(wide, b);
    pass(raw(`${HEAD}out vec4 o; uniform sampler2D uFrom, uSwell; ${read} void main() { ivec2 q = ivec2(gl_FragCoord.xy); o = vec4((at(q) - texelFetch(uSwell, q, 0).r) * 8.6); }`, U({ uFrom: image, uSwell: b.texture })), a);
    pass(raw(`${HEAD}out vec4 o; uniform sampler2D uFrom; ${read} void main() { ivec2 q = ivec2(gl_FragCoord.xy); float s = 0.0, w = 0.0; for (int j = -3; j < 4; j++) for (int i = -3; i < 4; i++) { float g = exp(-0.5 * float(i * i + j * j)); s += g * (at(q + ivec2(i - 3, j)) - at(q + ivec2(i + 3, j))); w += g; } o = vec4(at(q), s / w / 3.0, 0.0, 1.0); }`, U({ uFrom: a.texture })), tile);
    a.dispose(); b.dispose();
  }
  const levels = [[640, phone ? 640 : 1024], [6400, 1024]].map(([wide, n]) => ({ wide, n, at: new T.Vector3(1e9, 0, wide), first: target(n), done: target(n) }));
  const find = raw(PLACE, U({ uTile: tile.texture, uAt: new T.Vector3(), uSpot: new T.Vector2(...spot), uPoint: RIPPLES, uLine: 0, uPlain: false })), shine = raw(SUNNY, U({ uFrom: null, uAt: new T.Vector3(), uSun: new T.Vector3(0, 1, 0), uSpan: new T.Vector2() }));
  const settle = (l) => { find.uniforms.uAt.value.copy(l.at); pass(find, l.first); sunny(l); }, sunny = (l) => { const u = shine.uniforms; u.uFrom.value = l.first.texture; u.uAt.value.copy(l.at); u.uSpan.value.set(1.6 * l.wide / l.n, l.wide > 1000 ? 1.09 : 1.135); pass(shine, l.done); };

  // -------------------------------------------------------------- what is drawn
  const shared = U({ uGrains: grains, uMore: rest, uNear: levels[0].done.texture, uWide: levels[1].done.texture, uNearAt: levels[0].at, uWideAt: levels[1].at, uEye: new T.Vector3(), uAhead: new T.Vector3(1, 0, 1), uBedAs: new T.Vector4(head.reach, head.low, head.high, head.radius), uFar: reach,
    uSun: new T.Vector3(0, 1, 0), uSunE: new T.Vector3(1, 1, 1), uSoft: [0, 1, 2, 3].map(() => new T.Vector3()), uBed: [new T.Vector3(), new T.Vector3()], uAround: null, uMost: 60, uHaze: new T.Vector3(), uVis: 14000,
    uTile: tile.texture, uSpot: new T.Vector2(...spot), uPoint: RIPPLES, uOptics: new T.Vector3(0.002, 0.14, 1000), uSize: new T.Vector2(1, 1), uClip: new T.Vector2(0.002, 60000), uDepth: null, uTime: 0, uNow: 0, uWind: 1, uWorldBox: 420,
    uPuff: [...Array(PUFFS)].map(() => new T.Vector4(0, 0, 0, 0)), uPuffWay: [...Array(PUFFS)].map(() => new T.Vector4(0, 0, 0, 0)), uFaces: Object.assign(new T.DataTexture(faces, FACES, names.length, T.RGBAFormat, T.FloatType), { needsUpdate: true }), uPointMost: 200 });
  const group = new T.Group(), air = new T.Group();
  const MOST = 5200, bed = [0, 1, 2].map((k) => {
    const n = k < 2 ? NET[k] : 1, tri = k < 2 ? nets[k].index : [0], g = new T.InstancedBufferGeometry(), index = new Uint16Array(BLOCK * tri.length);
    for (let i = 0; i < BLOCK; i++) for (let j = 0; j < tri.length; j++) index[i * tri.length + j] = i * n + tri[j];
    g.setIndex(new T.BufferAttribute(index, 1)); g.setAttribute('aId', new T.BufferAttribute(new Float32Array(BLOCK * n).map((_, i) => i), 1));
    const blocks = new T.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(T.DynamicDrawUsage); g.setAttribute('aBlock', blocks); g.instanceCount = 0;
    const defines = k < 2 ? { POINTS_: n } : { POINTS_: n, FLAT_: 1 }, m = new T[k < 2 ? 'Mesh' : 'Points'](g, raw(BED_FRAGMENT, { ...shared, ...(k < 2 ? U({ uShapes: nets[k].map }) : {}) }, BED_VERTEX, { defines, depthTest: true, depthWrite: true, side: T.DoubleSide }));
    m.frustumCulled = false; m.renderOrder = k; group.add(m);
    return { mesh: m, blocks, tri: tri.length, count: 0 };
  });
  { // rings around the eye, closer together near by
    const R = phone ? 150 : 210, W = phone ? 288 : 432, at = new Float32Array((R + 1) * W * 2), index = [];
    for (let i = 0; i <= R; i++) for (let j = 0; j < W; j++) { at.set([4 * (60000 / 4) ** ((i / R) ** 1.25), j / W * 2 * Math.PI], (i * W + j) * 2); if (i < R) { const a = i * W + j, b = i * W + (j + 1) % W; index.push(a, a + W, b, b, a + W, b + W); } }
    const g = new T.BufferGeometry().setAttribute('aRing', new T.BufferAttribute(at, 2)); g.setIndex(index);
    const land = new T.Mesh(g, raw(LAND_FRAGMENT, shared, LAND_VERTEX, { depthTest: true, depthWrite: true, side: T.DoubleSide })); land.frustumCulled = false; land.renderOrder = 5; group.add(land);
  }

  // -------------------------------------------------------------- the wind: hop after hop (simulate_spice.flights)
  let seed = 2;
  const any = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const bell = () => Math.sqrt(-2 * Math.log(1 - any())) * Math.cos(2 * Math.PI * any()), gamma = (k, s) => { const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d); for (;;) { const x = bell(), v = (1 + c * x) ** 3; if (v > 0 && Math.log(1 - any()) < 0.5 * x * x + d - d * v + d * Math.log(v)) return d * v * s; } };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), hops = phone ? 2600 : 7000, scales = phone ? 2200 : 6000, lifted = phone ? 260 : 800, thrown = PUFFS * lifted, all = hops + scales + thrown;
  const start = new Float32Array(all * 4), speed = new Float32Array(all * 4), life = new Float32Array(all * 4), look = new Float32Array(all * 4);
  const flight = (up, fall, drag) => { let a = 0.004, b = 0.6; const z = (t) => (up + fall) * drag * (1 - Math.exp(-t / drag)) - fall * t; if (z(b) > 0) return b; for (let i = 0; i < 24; i++) { const m = (a + b) / 2; if (z(m) > 0) a = m; else b = m; } return (a + b) / 2; };
  for (let i = 0; i < all; i++) {
    const q = 4 * i, hop = i < hops, mine = i >= hops + scales;
    if (hop || mine) {
      const up = Math.min(gamma(2.6, 0.16), 1.25) * (mine ? 1.1 : 1), spice = any() < (mine ? 0.62 : 0.34), thin = spice && any() < (mine ? 0.55 : 0.34), r = (thin ? 0.26 : spice ? 0.21 : 0.18) * Math.exp(-0.10 + 0.22 * bell()), drag = (thin ? 0.12 : 0.26) * r / 0.22, last = flight(up, 9.81 * drag, drag);
      const w = 2 * Math.PI * any(), d = Math.sqrt(any());
      start.set(mine ? [Math.cos(w) * d, Math.sin(w) * d, any(), last] : [any(), any(), any(), last], q);
      speed.set(mine ? [Math.cos(w) * d * 0.30, Math.sin(w) * d * 0.30, up, 4.2 * clamp(0.30 + 0.4 * up, 0.2, 0.75)] : [clamp(up * (0.75 + 0.30 * bell()), 0.05, 1.2), 0.10 * bell(), up, 4.2 * clamp(0.30 + 0.4 * up, 0.2, 0.75)], q);
      life.set([mine ? 0.010 * any() * any() : last + 0.30 * any(), drag, 1, 0.02], q); look.set([thin ? 2 : spice ? 1 : 0, mine ? 1.25 * r : r, 0, mine ? Math.floor((i - hops - scales) / lifted) : -1], q);
    } else {                                                                              // tiny scales adrift above the ground
      const last = 0.10 + 0.14 * any(); start.set([any(), any(), any(), last], q); speed.set([0.2 + 0.7 * any(), 0.08 * bell(), 0.02 + 0.05 * bell(), 0.35 + 0.65 * any()], q); life.set([last * 1.04, 0.05, 0.04, 0.25], q);
      look.set([any() < 0.75 ? 2 : 1, clamp(Math.exp(Math.log(0.075) + 0.36 * bell()), 0.03, 0.16), 0.8 + 48 * any() ** 1.7, -1], q);
    }
  }
  { const g = new T.InstancedBufferGeometry(); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aId', new T.BufferAttribute(new Float32Array([0, 1, 2, 3]), 1));
    for (const [k, v] of Object.entries({ aStart: start, aSpeed: speed, aLife: life, aLook: look })) g.setAttribute(k, new T.InstancedBufferAttribute(v, 4)); g.instanceCount = all;
    const over = { transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendEquation: T.AddEquation, side: T.DoubleSide };
    const m = new T.Mesh(g, raw(AIR_FRAGMENT, shared, AIR_VERTEX, over)); m.frustumCulled = false; air.add(m);
    const s = new T.InstancedBufferGeometry(), n = phone ? 48 : 80; s.setIndex([...Array(n).keys()]); s.setAttribute('aId', new T.BufferAttribute(new Float32Array(n).map((_, i) => i), 1)); s.setAttribute('aBlock', new T.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(T.DynamicDrawUsage)); s.instanceCount = 0;
    const p = new T.Points(s, raw(GLINT_FRAGMENT, shared, GLINT_VERTEX, over)); p.frustumCulled = false; air.add(p); air.glints = s; }

  // -------------------------------------------------------------- and its powder
  const cloud = new Uint8Array(32 ** 3).map(() => 256 * any()), smoke = Object.assign(new T.Data3DTexture(cloud, 32, 32, 32), { format: T.RedFormat, wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, wrapR: T.RepeatWrapping, minFilter: T.LinearFilter, magFilter: T.LinearFilter, unpackAlignment: 1, needsUpdate: true });
  const mist = new T.Mesh(flat.geometry, raw(VEIL, { ...shared, ...U({ uCloud: smoke, uBack: new T.Matrix4(), uPowder: 0.65 }) }, FLAT, { defines: { STEPS_: phone ? 8 : 18 } })), veil = new T.Scene().add(mist); mist.frustumCulled = false;
  mist.onBeforeRender = (_, __, camera) => { const m = camera.matrixWorld.clone().setPosition(0, 0, 0); mist.material.uniforms.uBack.value.copy(camera.projectionMatrixInverse).premultiply(new T.Matrix4().copy(group.matrixWorld).setPosition(0, 0, 0).invert().multiply(m)); mist.material.uniformsNeedUpdate = true; };

  const spice = {
    group, air, veil, powder: mist.material.uniforms.uPowder, uniforms: shared, head, levels, bed, share: 1, reach, wind: 1, optics: shared.uOptics.value,
    /** Which of the blocks can be seen, and how finely: near and sharp ones have all their faces. */
    update(dt, camera, height) {
      const u = shared; u.uNow.value += dt; for (const p of u.uPuff.value) if (u.uNow.value - p.z > 6) p.w = 0; u.uWind.value = this.wind; u.uTime.value += dt * SLOW * (0.35 + 0.65 * this.wind); group.updateMatrixWorld(true); camera.updateMatrixWorld(); air.matrixAutoUpdate = false; air.matrix.copy(group.matrixWorld);
      const m = new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(group.matrixWorld), eye = camera.position.clone().applyMatrix4(group.matrixWorld.clone().invert()).multiplyScalar(1000), ex = eye.x, ey = -eye.z, ez = eye.y;
      for (const l of levels) if (Math.max(Math.abs(ex - l.at.x), Math.abs(ey - l.at.y)) > 0.13 * l.wide) { const s = l.wide / l.n * 16; l.at.set(Math.round(ex / s) * s, Math.round(ey / s) * s, l.wide); settle(l); }
      u.uEye.value.set(ex, ey, ez); u.uFar.value = this.reach; u.uClip.value.set(camera.near, camera.far); u.uOptics.value.z = height / 2 * camera.projectionMatrix.elements[5];
      const e = m.elements, S = head.side, K = u.uOptics.value.z, [ap, f] = [this.optics.x * 1000, this.optics.y * 1000], lists = bed.map((b) => b.blocks.array), glint = air.glints.attributes.aBlock.array; let n = [0, 0, 0], g = 0;
      const planes = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => { const v = [0, 1, 2, 3].map((c) => e[4 * c + 3] + a * e[4 * c] + b * e[4 * c + 1]), l = Math.hypot(v[0], v[1], v[2]) || 1; return v.map((x) => x / l); });
      const inside = (x, y, z, r) => { const X = x * 0.001, Y = z * 0.001, Z = -y * 0.001, R = r * 0.001; for (const p of planes) if (p[0] * X + p[1] * Y + p[2] * Z + p[3] < -R) return false; return true; };
      const x0 = Math.floor((ex - this.reach) / S), x1 = Math.floor((ex + this.reach) / S), y0 = Math.floor((ey - this.reach) / S), y1 = Math.floor((ey + this.reach) / S), found = [];
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
        const mx = (i + 0.5) * S, my = (j + 0.5) * S, d = Math.hypot(mx - ex, my - ey) - S * 0.75; if (d > this.reach || !inside(mx, my, 0, S * 0.75 + 8)) continue;
        for (let b = 0; b < head.blocks.length; b++) { const q = head.blocks[b], x = i * S + q[0], y = j * S + q[1], away = Math.hypot(x - ex, y - ey); if (away > this.reach || !inside(x, y, 0, q[2] + 6)) continue; found.push([Math.hypot(away, ez), x, y, b]); }
      }
      found.sort((a, b) => a[0] - b[0]);                                                    // near ones first: they hide the others
      for (const [d, x, y, b] of found) {
        const wide = 0.38 * K / Math.max(d, 3), blur = 0.5 * ap * Math.abs(d - f) / (Math.max(d, 3) * f) * K, k = wide / (1 + 0.16 * blur) > 6.5 ? 0 : wide / (1 + 0.16 * blur) > 2.4 ? 1 : 2; if (n[k] < MOST) { lists[k].set([x, y, b, 1], 4 * n[k]++); }
        if (blur > 0.8 && g < MOST) glint.set([x, y, b, 1], 4 * g++);
      }
      bed.forEach((b, k) => { const geometry = b.mesh.geometry; geometry.instanceCount = b.count = n[k]; b.mesh.visible = n[k] > 0; geometry.setDrawRange(0, Math.round(BLOCK * this.share * (k === 2 ? 0.8 : 1)) * b.tri); b.blocks.clearUpdateRanges(); b.blocks.addUpdateRange(0, 4 * n[k]); b.blocks.needsUpdate = true; });
      const a = air.glints.attributes.aBlock; a.clearUpdateRanges(); a.addUpdateRange(0, 4 * g); a.needsUpdate = true; air.glints.instanceCount = g;
    },
    light({ sun, sunE, sky, haze = [0, 0, 0], vis = 14000 }) {
      const u = shared; u.uSun.value.copy(sun).normalize(); const flat_ = Math.max(Math.hypot(sun.x, sun.z), 1e-6); u.uAhead.value.set(sun.x / flat_, -sun.z / flat_, Math.max(sun.y / flat_, 0.02)); u.uSunE.value.set(...sunE); u.uHaze.value.set(...haze); u.uVis.value = vis; shine.uniforms.uSun.value.copy(u.uSun.value); for (const l of levels) if (l.at.x < 1e8) sunny(l);
      // the neighbours towards the sun: between the two nearest of the directions that are known
      const w = Math.atan2(-sun.z, sun.x) / (2 * Math.PI) * head.suns, i = Math.floor(w), f = w - i, a = ((i % head.suns) + head.suns) % head.suns, b = (a + 1) % head.suns;
      for (let k = 0; k < N; k++) rest.image.data[4 * k + 2] = line[k * head.suns + a] * (1 - f) + line[k * head.suns + b] * f; rest.needsUpdate = true;
      // the sky, and the sand that sends it back
      const W = 128, H = 64, px = new Float32Array(W * H * 4), d = new T.Vector3(), up = [0, 0, 0], soft = [0, 1, 2, 3].map(() => [0, 0, 0]), cell = (2 * Math.PI / W) * (Math.PI / H), rows = [];
      for (let j = H / 2; j < H; j++) for (let i_ = 0; i_ < W; i_++) { const t = (j + 0.5) / H * Math.PI - Math.PI / 2, p = ((i_ + 0.5) / W - 0.5) * 2 * Math.PI; d.set(Math.cos(t) * Math.cos(p), Math.sin(t), Math.cos(t) * Math.sin(p)); const c = sky(d); rows.push(c); for (let k = 0; k < 3; k++) up[k] += c[k] * d.y * Math.cos(t) * cell; }
      const S0 = [0.655, 0.395, 0.190], S1 = [0.355, 0.142, 0.040], e = sunE.map((v, k) => v * u.uSun.value.y * 0.86 + up[k]);
      u.uBed.value[0].set(...e.map((v, k) => v * S0[k])); u.uBed.value[1].set(...e.map((v, k) => v * S1[k]));
      for (let j = 0; j < H; j++) for (let i_ = 0; i_ < W; i_++) {
        const t = (j + 0.5) / H * Math.PI - Math.PI / 2, p = ((i_ + 0.5) / W - 0.5) * 2 * Math.PI, n = [1, Math.cos(t) * Math.cos(p), Math.sin(t), Math.cos(t) * Math.sin(p)], c = j < H / 2 ? e.map((v, k) => v * S0[k] / Math.PI) : rows[(j - H / 2) * W + i_];
        px.set([...c, 1], (j * W + i_) * 4);
        if (j >= H / 2) for (let q = 0; q < 4; q++) for (let k = 0; k < 3; k++) soft[q][k] += c[k] * n[q] * Math.cos(t) * cell * (q ? 0.5 : 0.25);              // what a face receives from it: two terms
      }
      soft.forEach((c, q) => u.uSoft.value[q].set(...c)); u.uAround.value?.dispose();
      const half = new Uint16Array(px.length).map((_, k) => T.DataUtils.toHalfFloat(Math.min(px[k], 60000)));
      u.uAround.value = Object.assign(new T.DataTexture(half, W, H, T.RGBAFormat, T.HalfFloatType), { wrapS: T.RepeatWrapping, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, needsUpdate: true });
    },
    puff: 0, last: -1,
    touch(x, z, dx = 0, dz = 0) {
      const p = new T.Vector3(x, 0, z).applyMatrix4(group.matrixWorld.clone().invert()).multiplyScalar(1000), v = Math.hypot(dx, dz) * 1000, now = shared.uNow.value; if (now - this.last < 0.11) return; this.last = now;
      shared.uPuff.value[this.puff].set(p.x, -p.z, now, Math.min(1, 0.25 + v / 500)); shared.uPuffWay.value[this.puff].set(v > 1 ? dx * 1000 / v : 0, v > 1 ? -dz * 1000 / v : 0, 0, 0); this.puff = (this.puff + 1) % PUFFS;
    },
    dispose() { for (const o of [...group.children, ...air.children]) { o.geometry.dispose(); o.material.dispose(); } for (const l of levels) { l.first.dispose(); l.done.dispose(); } tile.dispose(); grains.dispose(); rest.dispose(); smoke.dispose(); mist.material.dispose(); for (const n of nets) n.map.dispose(); },
  };
  return spice;
}
