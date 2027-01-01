import { lightPars } from './light.glsl';

// The spice harvester: real-time version of its Blender materials, node for node
// (production/blender/scripts/lib/harvester_shader.py of the branch blender, as
// exports/harvester/harvester.js reads it), in the light of the site. Lengths in
// metres; its axes at rest are those of the site, Blender's own where it is said.

/** Rows of the table of materials: kind, roughness, metal, sand; then colours and numbers of their own. */
export const KIND = { brushed: 0, coat: 1, alloy: 2, plain: 3, film: 4, lamp: 5, flood: 6, glass: 7 } as const;

const posed = /* glsl */ `
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>`;

/** LINK: a shoe of its tracks or a cutter of its chains; MARK: painted on a sheet; nothing: all the rest of it. */
export const harvesterVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
attribute vec4 _paint;         // tone of the sheet, distance to its border (its root), heat, open air
attribute vec4 _part;          // material, corner, tone again, on two bytes
uniform vec4 uBox;             // middle and half size of the box in which the positions are written
uniform vec4 uUv;              // the same for uv
uniform float uEdge;
uniform vec3 uSunAt;           // where the sun is, on the axes of the machine
uniform vec3 uSunE;
uniform vec3 uDeckAt;          // its last number: what the clouds leave of it
uniform vec3 uSh[6];
#ifdef LINK
attribute vec4 home;           // where this link stood when the machine left
attribute vec2 lit;            // the place it goes through: how open it is, how much sun there is on the sand it sees
#else
attribute vec4 _sight;         // which side of the point is open to the world
attribute vec4 _light;         // what comes back to it from around: of the sky, off the machine, then off the sand; of its lamps; the share of the sand in the next one
attribute vec4 _sun;           // of the sun, as in the film, and how that changes with where it stands
uniform vec3 uFilm;            // where the sun stands in the film
uniform vec3 uScale;           // how the light of the sun, its change and the lamps are written
#endif
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;
varying vec3 vRestN;
varying vec2 vOn;
varying vec4 vPaint;
varying vec4 vSight;
varying vec4 vBack;            // the light that comes back; the share of the machine in it
varying float vNook;
flat varying int vSlot;
// how dusty metal and the sand send light back, in the film; the colour of the lamps
const vec3 DUSTY = vec3(0.190, 0.141, 0.104), SANDY = vec3(0.525, 0.319, 0.189), AMBER = vec3(1.0, 0.52, 0.18);
void main() {
#ifdef LINK
  vec3 transformed = (instanceMatrix * vec4(position, 1.0)).xyz, objectNormal = mat3(instanceMatrix) * normal;
#else
  ${posed}
#endif
  mat3 turned = mat3(modelMatrix);
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vNormalW = turned * objectNormal;
  vOn = uUv.xy + uv * uUv.zw;
  vPaint = vec4((_part.z * 256.0 + _part.w) / 65535.0, _paint.y * _paint.y * uEdge, _paint.zw);
  vSlot = int(_part.x + 0.5);
  vNook = _part.y / 255.0;
  vec3 skyE = uSh[0] + uSh[1] + 2.0 * uSh[4], own;       // what the sky sends to flat ground
#ifdef LINK
  vRest = home.xyz + position;
  vRestN = objectNormal;
  float open = vPaint.w * lit.x, up = 0.5 + 0.5 * normalize(vNormalW).y;
  own = DUSTY * 0.2 * (1.0 - open) * (skyE + uSunAt.y * uDeckAt.z * uSunE);
  vBack.rgb = own + SANDY * open * (1.0 - up) * (0.7 * skyE + lit.y * uDeckAt.z * uSunE);
  vSight = vec4(0.0, 0.0, 0.0, open);
  vPaint.w = open * up;
#else
  float s = 0.5 + 0.5 * _sun.x, t = max(uScale.x * s * s + uScale.y * dot(_sun.yzw, uSunAt - uFilm), 0.0);
  own = DUSTY * (_light.x * skyE + t * (1.0 - _light.w) / 0.141 * uDeckAt.z * uSunE) + AMBER * uScale.z * _light.z * _light.z;
  vBack.rgb = own + SANDY * (_light.y * skyE + t * _light.w / 0.319 * uDeckAt.z * uSunE);
  vRest = uBox.xyz + position * uBox.w;
  vRestN = normal;
  vSight = vec4(turned * (skinMatrix * vec4(2.0 * _sight.xyz / uBox.w, 0.0)).xyz, 2.0 * _sight.w);
#endif
  vBack.a = dot(own, vec3(1.0)) / max(dot(vBack.rgb, vec3(1.0)), 1e-6);
  vec4 seen = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * seen;
#ifdef MARK
  // a lighter version of the sheet under it must not cover it
  vec4 over = projectionMatrix * vec4(seen.xyz * (1.0 - max(0.06 / length(seen.xyz), 0.0015)), 1.0);
  gl_Position.z = over.z / over.w * gl_Position.w;
#endif
}`;

export const harvesterCastVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
void main() {
#ifdef LINK
  vec3 transformed = (instanceMatrix * vec4(position, 1.0)).xyz;
#else
  ${posed}
#endif
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}`;
export const harvesterCastFragment = /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`;

const metalPars = /* glsl */ `
${lightPars}
precision highp int;
precision highp sampler3D;
uniform sampler3D uVolume;
uniform samplerCube uMirror;
uniform vec4 uKit[84];
uniform vec4 uTones[10];
uniform float uAlarm;          // the beacons, 0..1
uniform float uSharp;          // the finished pixel is that much smaller than the one drawn
uniform float uGroundY;        // the sand under the machine
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of it
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;
varying vec3 vRestN;
varying vec2 vOn;
varying vec4 vPaint;
varying vec4 vSight;
varying vec4 vBack;
varying float vNook;
flat varying int vSlot;
const vec3 SAND = vec3(0.52, 0.335, 0.175), SPICE = vec3(0.375, 0.135, 0.042);

float mr(float x, float a, float b, float c, float d) { return mix(c, d, smoothstep(a, b, x)); }

// ---- Blender's noise, out of the volume. x: its value; y: how much of it is too small for this pixel, as a variance.
// A threshold then becomes as soft as what it hides: from afar the machine keeps its colour, and does not sparkle
vec3 gDx, gDy;                 // one pixel, in metres of the machine
const vec3 OCTAVES = vec3(1.0, 0.36, 0.13);
float hidden(float w) { return dot(0.0712 * smoothstep(vec3(0.35), vec3(1.6), w * vec3(1.0, 2.0, 4.0)), OCTAVES); }
float volume(vec3 q, float w) {
  float lod = log2(max(w * 16.0, 1.0));
  return lod > 6.0 ? 0.0 : (textureLod(uVolume, q / 8.0, lod).r - 0.5) * 2.5;
}
float wideOf(vec3 k) { return max(length(gDx * k), length(gDy * k)); }
vec2 noise1(vec3 p, vec3 k, float gain) {
  float w = wideOf(k);
  return vec2(0.5 + gain * volume(p * k, w), gain * gain * hidden(w));
}
vec2 noise2(vec3 p, vec3 k, float gain) {
  float w = wideOf(k);
  vec3 q = p * k;
  return vec2(0.5 + gain * (volume(q, w) + 0.216 * volume(q * 8.0 + vec3(3.1, 5.7, 1.3), w * 8.0)), gain * gain * (hidden(w) + 0.0467 * hidden(w * 8.0)));
}
float over(float a, float b, vec2 n) {
  float m = 0.5 * (a + b), h = sqrt(0.25 * (b - a) * (b - a) + 3.0 * n.y);
  return smoothstep(m - h, m + h, n.x);
}
float mr(vec2 n, float a, float b, float c, float d) { return mix(c, d, over(a, b, n)); }
// share of the pixel that lies within r of the border of its sheet; soft: at least so wide
float band(float e, float r, float soft, float px) {
  float p = max(px, soft);
  return clamp((min(e + 0.5 * p, r) - max(e - 0.5 * p, -r)) / p, 0.0, 1.0);
}

struct Weather { float edge, px, tone, heat, up, front, dust, nook; vec2 cloud, fleck, grain, streak, wind; vec3 soil; };
// edge, px (what a pixel covers of it): units of five metres, as in Blender
Weather weather(float sand) {
  Weather W;
  vec3 at = vec3(vRest.x, -vRest.z, vRest.y);            // axes of Blender: left, back, up
  gDx = dFdx(at) * uSharp;
  gDy = dFdy(at) * uSharp;
  W.edge = max(vPaint.y, 0.0) / 5.0;
  W.px = length(vec2(dFdx(vPaint.y), dFdy(vPaint.y))) * uSharp / 5.0;
  W.tone = clamp(vPaint.x, 0.0, 1.0);
  W.heat = clamp(vPaint.z, 0.0, 1.0);
  W.nook = clamp(vNook, 0.0, 1.0);
  vec3 n = normalize(vRestN) * (gl_FrontFacing ? 1.0 : -1.0);
  W.up = n.y;
  W.front = n.z;
  vec2 broad = noise1(at, vec3(0.28), 0.242), patch_ = noise1(at, vec3(1.25), 0.2321), comb = noise2(at, vec3(1.7, 0.2, 1.7), 0.20086);
  W.fleck = noise2(at, vec3(3.0), 0.20086);
  W.streak = noise2(at, vec3(3.4, 3.4, 0.16), 0.21641);
  W.cloud = vec2(0.42 * broad.x + 0.34 * patch_.x + 0.12, 0.1764 * broad.y + 0.1156 * patch_.y);
  W.grain = noise1(at, vec3(32.0), 0.23332);
  float v = vOn.y / 5.0, high = at.z;
  W.streak.x += 0.17 * mr(v, 0.0, 0.46, 1.0, 0.0) - 0.07;
  W.wind = noise1(at, vec3(9.0, 0.5, 9.0), 0.23332);
  // where the sand lies
  vec2 slid_ = noise2(at, vec3(5.2, 5.2, 0.2), 0.21641);
  vec2 laid = vec2(0.55 * comb.x + 0.30 * W.fleck.x + 0.15 * W.grain.x, 0.3025 * comb.y + 0.09 * W.fleck.y + 0.0225 * W.grain.y);
  float flat_ = smoothstep(0.42, 0.97, W.up) * mr(laid, 0.42, 0.60, 0.22, 1.0);
  float seam = band(W.edge, 0.025, 0.050, W.px) * mr(W.fleck, 0.36, 0.66, 0.05, 0.60) * mr(W.up, -0.30, 0.30, 0.30, 1.0);
  float corner = W.nook * mr(W.up, -0.45, 0.25, 0.10, 0.95) * mr(W.fleck, 0.30, 0.60, 0.40, 1.0);
  vec2 reach = vec2(0.90 * (1.0 - clamp(high / 8.5, 0.0, 1.0)) + (W.fleck.x - 0.5) * 1.15 + (W.grain.x - 0.5) * 0.55, 1.3225 * W.fleck.y + 0.3025 * W.grain.y);
  float low = over(0.56, 1.06, reach) * mr(W.up, -0.95, 0.25, 0.45, 1.0);
  float slid = over(0.52, 0.72, slid_) * mr(v, 0.0, 0.62, 1.0, 0.10) * mr(W.up, -0.55, 0.40, 0.10, 0.62);
  W.dust = clamp(max(max(max(flat_, seam), max(corner, low)), slid) * sand, 0.0, 1.0);
  // what it is made of: spice below, round the snout, in the works and where the plume falls back; pale sand everywhere else
  float works = mr(abs(at.x), 3.4, 4.8, 1.0, 0.0) * smoothstep(-15.0, -12.0, at.y) * mr(at.y, 23.0, 27.0, 1.0, 0.0) * 0.85;
  float where_ = max(max(mr(high, 4.0, 12.5, 1.0, 0.12), mr(at.y, -60.0, -52.0, 1.0, 0.0)), max(works, mr(at.y, 18.0, 36.0, 0.0, 0.62)));
  where_ *= mr(vec2(W.cloud.x + (W.fleck.x - 0.5) * 0.6, W.cloud.y + 0.36 * W.fleck.y), 0.34, 0.62, 0.55, 1.0);
  W.soil = mix(SAND * mix(0.80, 1.14, W.fleck.x), SPICE * mix(0.72, 1.18, W.fleck.x), where_);
  return W;
}

// ---- light
float sunAt(vec3 p, vec3 n) {
  float s = duneShadow(p);
  return s > 0.0 ? s * shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, p, n) : 0.0;
}
// share of the world open towards d; the back of a sheet looks into the machine
float sight(vec3 d) { return gl_FrontFacing ? clamp(vSight.w + dot(vSight.xyz, d), 0.0, 1.0) : 0.04; }
float open_() { return gl_FrontFacing ? clamp(vPaint.w, 0.0, 1.0) : 0.04; }
// what the sky alone sends to a surface that sees all of its half of the world there: the light of the site has that of the ground in it
vec3 skyE() { return uSh[0] + uSh[1] + 2.0 * uSh[4]; }
vec3 skyOver(vec3 n) {
  vec3 ground = vec3(0.5, 0.33, 0.19) * (skyE() + uSunDir.y * uDeckAt.z * uSunE);
  return max(skyIrradiance(n) - 0.5 * ground * (1.0 - n.y), vec3(0.0)) / max(0.5 + 0.5 * n.y, 0.12);
}
// what a lobe of width alpha brings back from the world around: where the sand it sees is in the shade of the machine, less
vec3 around(vec3 d, float alpha) {
  float flat_ = smoothstep(0.24, 0.62, alpha);
  vec3 c = flat_ < 1.0 ? textureLod(uMirror, d, clamp(log2(max(alpha * 170.0, 1.0)), 0.0, 5.0)).rgb : vec3(0.0);
  return flat_ > 0.0 ? mix(c, skyIrradiance(d) / PI, flat_) : c;
}
vec3 underfoot(vec3 d, float wide) {
  float down = clamp(0.5 - 0.5 * d.y / max(wide, 0.03), 0.0, 1.0), t = max(vWorld.y - uGroundY, 0.0) / max(-d.y, 0.06);
  if (down <= 0.0) return vec3(1.0);
  float s = shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, max(wide * t, 0.05), vWorld + d * t, vec3(0.0, 1.0, 0.0));
  vec3 sky = skyE(), sun = uDeckAt.z * uSunE * uSunDir.y;
  return mix(vec3(1.0), (sky + s * sun) / (sky + sun), down);
}
vec2 lobe(float rough, float nv) {                       // Karis: scale and offset of the reflection at normal incidence
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
vec3 schlick(vec3 f0, float u) { float k = 1.0 - u, k2 = k * k; return f0 + (1.0 - f0) * k2 * k2 * k; }
vec4 finished(vec3 c) {
  float d;
  vec3 col = throughAir(c, vWorld, d);
  return vec4(clamp(col, 0.0, 6e4), -packDistance(d));   // below zero: this point travels with the machine
}`;

export const harvesterFragment = /* glsl */ `
${metalPars}
struct Surface { vec3 color; float metal, rough, height, brushed, keep; bool across; vec3 glow; };
vec3 burnt(float h, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec4 at) {
  vec3 t = mix(vec3(1.0), a, clamp(h / at.x, 0.0, 1.0));
  t = mix(t, b, clamp((h - at.x) / (at.y - at.x), 0.0, 1.0));
  t = mix(t, c, clamp((h - at.y) / (at.z - at.y), 0.0, 1.0));
  t = mix(t, d, clamp((h - at.z) / (at.w - at.z), 0.0, 1.0));
  return mix(t, e, clamp((h - at.w) / (1.0 - at.w), 0.0, 1.0));
}
vec3 ramp4(float x, vec3 a, vec3 b, vec3 c, vec3 d, vec3 at) {
  return x < at.x ? mix(a, b, x / at.x) : x < at.y ? mix(b, c, (x - at.x) / (at.y - at.x)) : mix(c, d, clamp((x - at.y) / (at.z - at.y), 0.0, 1.0));
}
vec3 dirty(vec3 c, vec3 by, float k) { return c * mix(vec3(1.0), by, k); }

Surface surface() {
  vec4 K0 = uKit[4 * vSlot], K1 = uKit[4 * vSlot + 1], K2 = uKit[4 * vSlot + 2], K3 = uKit[4 * vSlot + 3];
  int kind = int(K0.x + 0.5);
  float rough = K0.y, heat = clamp(vPaint.z, 0.0, 1.0);
  Surface S = Surface(K1.rgb, K0.z, rough, 0.0, 0.0, 1.0, false, vec3(0.0));
  if (kind == ${KIND.lamp}) {
    S.color = vec3(0.78, 0.56, 0.32);
    S.glow = K1.rgb * (K1.w + K2.w * uAlarm * mix(1.0, 0.12, heat));
    return S;
  }
  if (kind == ${KIND.flood}) {
    S.color = vec3(0.42, 0.29, 0.16);
    S.glow = mix(K1.rgb, vec3(1.0, 0.36, 0.07), smoothstep(0.15, 0.80, heat)) * pow(mix(1.0, 0.22, heat), 3.0) * K1.w;
    return S;
  }
  Weather W = weather(K0.w);
  float front = smoothstep(0.15, 0.95, W.front);
  if (kind == ${KIND.brushed}) {    // bare sheets, each with its own alloy and grain, and what is left of their paint
    float alloy = fract(W.tone * 7.31), tilt = (fract(W.tone * 23.7) - 0.5) * 0.10, seed = W.tone * 91.0;
    S.across = fract(W.tone * 13.9) < 0.24;
    vec2 at = (S.across ? vOn.yx : vOn) / 5.0;
    at.y += at.x * tilt;
    vec2 ax = dFdx(at) * uSharp, ay = dFdy(at) * uSharp;
    #define WIDE(k) max(length(ax * k), length(ay * k))
    vec2 kf = vec2(3.2, 520.0), kb = vec2(0.9, 34.0), ks = vec2(2.1, 95.0);
    float fine = 0.5 + 0.18608 * volume(vec3(at * kf, seed), WIDE(kf)), wb = WIDE(kb), ws = WIDE(ks);
    vec2 broad = vec2(0.5 + 0.23332 * volume(vec3(at * kb, seed + 3.7), wb), 0.0544 * hidden(wb));
    vec2 scratch = vec2(0.5 + 0.26816 * volume(vec3(at * ks, seed + 5.1), ws), 0.0719 * hidden(ws));
    float deep = over(0.735, 0.765, scratch);
    int first = int(K1.x + 0.5), count = int(K1.y + 0.5);
    vec3 c = uTones[first].rgb;
    for (int i = 1; i < count; i++) if (alloy >= uTones[first + i].w) c = uTones[first + i].rgb;
    c *= mix(vec3(0.80, 0.78, 0.75), vec3(1.14, 1.12, 1.08), clamp((fine - 0.30) / 0.40, 0.0, 1.0));
    c = dirty(c, vec3(0.72, 0.68, 0.62), mr(broad, 0.38, 0.66, 0.0, 0.40));
    c = dirty(c, vec3(0.70, 0.59, 0.46), mr(W.cloud, 0.42, 0.74, 0.0, 0.52));
    // the paint: eaten from the edges of the sheet
    vec2 eaten = vec2(W.edge - (fract(W.tone * 41.7) * 0.17 + 0.012 + (W.fleck.x - 0.5) * 0.50 + (W.wind.x - 0.5) * 0.30 + (W.cloud.x - 0.5) * 0.62),
                      0.25 * W.fleck.y + 0.09 * W.wind.y + 0.384 * W.cloud.y + 0.083 * W.px * W.px);
    float paint = 0.0, any_ = fract(W.tone * 5.9);
    if (fract(W.tone * 17.13) < K1.z)
      paint = over(-0.0012, 0.0012, eaten) * mr(vec2(W.fleck.x + 0.24 * W.grain.x, W.fleck.y + 0.0576 * W.grain.y), 0.775, 0.785, 1.0, 0.0);
    if (paint > 0.0) {
      vec3 p = count > 3 ? ramp4(any_, vec3(0.168, 0.098, 0.050), vec3(0.122, 0.077, 0.045), vec3(0.205, 0.138, 0.082), vec3(0.098, 0.062, 0.037), vec3(0.40, 0.70, 0.90))
                         : mix(vec3(0.090, 0.060, 0.038), vec3(0.128, 0.080, 0.045), min(any_ / 0.6, 1.0));
      p = mix(p, vec3(0.34, 0.245, 0.150), smoothstep(0.05, 0.95, W.up) * 0.26);
      p = dirty(p, vec3(0.72, 0.62, 0.50), mr(W.cloud, 0.36, 0.66, 0.0, 0.45));
      c = mix(c, mix(p, vec3(0.075, 0.048, 0.032), mr(eaten, 0.0040, 0.0110, 1.0, 0.0)), paint);
    }
    float run = over(0.50, 0.74, W.streak) * mr(W.edge, 0.0, 0.34, 0.62, 0.04), grime = band(W.edge, 0.015, 0.030, W.px) * mr(W.fleck, 0.32, 0.70, 0.25, 0.90);
    c = dirty(dirty(c, vec3(0.42, 0.32, 0.23), run), vec3(0.30, 0.22, 0.15), grime);
    c *= burnt(W.heat, vec3(1.0, 0.86, 0.62), vec3(0.86, 0.55, 0.30), vec3(0.52, 0.34, 0.30), vec3(0.36, 0.31, 0.31), vec3(0.22, 0.19, 0.17), vec4(0.35, 0.55, 0.72, 0.86));
    float bright = band(W.edge, 0.00425, 0.0065, W.px) * mr(W.fleck, 0.36, 0.60, 0.25, 1.0);
    float blast = over(0.855, 0.875, vec2(W.fleck.x + 0.22 * W.grain.x + 0.04 * front, W.fleck.y + 0.0484 * W.grain.y));
    float shine = max(max(bright, 0.8 * deep), blast), soiled = max(run, grime);
    S.color = mix(c, vec3(0.66, 0.58, 0.48), shine);
    float r = rough + mix(-0.07, 0.10, clamp((fine - 0.25) / 0.50, 0.0, 1.0)) + mr(W.cloud, 0.3, 0.75, 0.0, 0.10) + front * over(0.45, 0.78, W.wind) * 0.18;
    r = mix(r, mr(W.cloud, 0.3, 0.7, 0.45, 0.62), paint);
    S.rough = mix(mix(r, 0.62, soiled), 0.30, shine);
    S.metal = (1.0 - 0.45 * soiled) * (1.0 - paint * (1.0 - shine));
    S.height = W.cloud.x * 0.010 * K1.w + W.fleck.x * 0.00022 + fine * 0.000035 - deep * 0.00010 + paint * 0.00016;
    S.brushed = 0.78 * (1.0 - W.dust);
  } else if (kind == ${KIND.coat}) {                                 // paint over metal: runs, chips with their primer, scouring
    float worn = K1.w;
    vec3 color = K1.rgb, c = mix(0.86 * color, min(1.09 * color, 1.0), W.tone);
    c = dirty(c, vec3(0.86, 0.78, 0.66), mr(W.cloud, 0.30, 0.72, 0.0, 0.55));
    c = dirty(c, vec3(0.30, 0.21, 0.13), over(0.50, 0.74, W.streak) * mr(W.edge, 0.0, 0.32, 0.62, 0.10));
    c = dirty(c, vec3(0.36, 0.26, 0.17), band(W.edge, 0.014, 0.028, W.px) * mr(W.fleck, 0.32, 0.70, 0.25, 0.85));
    float far = (mr(W.fleck, 0.50, 0.74, 0.0, 0.0125) + front * 0.0035) * worn, edge = max(W.edge + (W.grain.x - 0.5) * 0.0030, 0.0), off = 0.03 * (1.0 - worn);
    vec2 hit = vec2(W.fleck.x + 0.22 * W.grain.x + 0.050 * front, W.fleck.y + 0.0484 * W.grain.y);
    float chip = max(band(edge, far, 0.0012, W.px), over(0.845 + off, 0.853 + off, hit));
    float rim = max(band(edge, 1.22 * far + 0.0004, 0.0012, W.px), over(0.828 + off, 0.836 + off, hit));
    float scour = over(0.54, 0.80, W.wind) * mr(W.front, -0.5, 0.8, 0.18, 0.75);
    c = mix(mix(c, min(1.25 * color + 0.05, 1.0), 0.55 * scour), K3.rgb, rim);
    S.color = mix(c, mix(0.72 * K2.rgb, K2.rgb, W.fleck.x), chip);
    S.metal = mix(mix(K0.z, 0.0, rim), 1.0, chip);
    S.rough = mix(mix(rough + mix(-0.06, 0.10, clamp((W.cloud.x - 0.25) / 0.5, 0.0, 1.0)) + 0.16 * scour, 0.72, rim), 0.36, chip);
    S.height = W.cloud.x * 0.010 * K2.w + W.fleck.x * 0.00030 + W.grain.x * 0.000022 - chip * 0.00022 - rim * 0.00010;
  } else if (kind == ${KIND.alloy}) {                                // cast metal: tarnish in patches, bright edges
    float p = over(0.36, 0.68, vec2(W.cloud.x + 0.8 * (W.fleck.x - 0.5), W.cloud.y + 0.64 * W.fleck.y)), bright = band(W.edge, 0.00365, 0.0057, W.px) * mr(W.fleck, 0.40, 0.62, 0.20, 1.0);
    vec3 c = dirty(mix(0.94 * K1.rgb, K2.rgb, p), vec3(0.80, 0.78, 0.76), W.tone);
    c = mix(c, min(K1.w * K1.rgb, 1.0), bright);
    if (K3.w > 0.5) c *= burnt(W.heat, vec3(0.98, 0.84, 0.60), vec3(0.80, 0.48, 0.24), vec3(0.42, 0.24, 0.21), vec3(0.34, 0.27, 0.27), vec3(0.20, 0.17, 0.15), vec4(0.30, 0.52, 0.70, 0.84));
    S.color = c;
    S.metal = K0.z - 0.12 * p;
    S.rough = mix(mix(rough, min(rough + 0.20, 1.0), p) + 0.08 * over(0.45, 0.75, W.wind), max(rough - 0.10, 0.05), bright);
    S.height = (W.fleck.x * 0.00035 + W.grain.x * 0.000030) * K2.w;
  } else if (kind == ${KIND.film}) {                                 // a painted mark: worn from its edges, gone where the sheet under it lost its paint
    float edge = W.edge + (W.grain.x - 0.5) * 0.0024, far = mr(W.fleck, 0.50, 0.78, 0.0, 0.0085) + front * 0.0020;
    vec2 rub = vec2(0.62 * W.wind.x + 0.42 * W.fleck.x + 0.06 * front, 0.384 * W.wind.y + 0.176 * W.fleck.y);
    S.keep = (1.0 - band(edge, far, 0.0010, W.px)) * mr(rub, 0.655, 0.700, 1.0, 0.0) * mr(vec2(W.fleck.x + 0.22 * W.grain.x, W.fleck.y + 0.0484 * W.grain.y), 0.800, 0.812, 1.0, 0.0);
    S.color = dirty(mix(0.84 * K1.rgb, min(1.10 * K1.rgb, 1.0), W.tone), vec3(0.80, 0.70, 0.60), mr(W.cloud, 0.30, 0.72, 0.0, 0.55));
    S.rough = rough + mix(-0.05, 0.10, clamp((W.cloud.x - 0.25) / 0.5, 0.0, 1.0));
  } else {
    S.color = K1.rgb * mix(0.70, 1.25, W.fleck.x);
    S.height = W.fleck.x * 0.0003;
  }
  S.color = mix(dirty(S.color, vec3(0.34, 0.25, 0.17), W.nook), W.soil, W.dust);
  S.metal *= 1.0 - W.dust;
  S.rough = mix(S.rough, 0.94, W.dust);
  S.height *= 5.0;
  return S;
}
// the relief h (metres) bends the surface: Mikkelsen's bump, from the neighbouring pixels
vec3 bumped(vec3 n, float h) {
  vec3 sx = dFdx(vWorld), sy = dFdy(vWorld), r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  vec3 b = abs(det) * n - min(length(g), 0.6 * abs(det)) * (g / max(length(g), 1e-20));
  float l = length(b);
  return l > 1e-12 ? b / l : n;
}
// direction in which the first number of uv grows
vec3 alongSheet(vec3 n) {
  vec3 px = dFdx(vWorld), py = dFdy(vWorld);
  vec2 ux = dFdx(vOn), uy = dFdy(vOn);
  vec3 t = (px * uy.y - py * ux.y) * (ux.x * uy.y - uy.x * ux.y < 0.0 ? -1.0 : 1.0);
  t -= n * dot(n, t);
  float l = length(t);
  return l > 1e-12 ? t / l : normalize(cross(n, vec3(0.31, 0.95, 0.07)));
}
void main() {
  Surface S = surface();
#ifdef MARK
  // seen through where it is worn: a pixel in so many, never the same ones
  if (S.keep <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn)) discard;
#endif
  vec3 flat_ = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0), n = bumped(flat_, S.height), v = normalize(cameraPosition - vWorld);
  float nv = max(dot(n, v), 0.02), a2 = S.rough * S.rough, aspect = sqrt(1.0 - 0.9 * S.brushed);
  vec3 f0 = mix(vec3(0.04), S.color, S.metal), diffuse = S.color * (1.0 - S.metal);
  // facets too small to be drawn scatter the light like roughness does
  vec3 dx = dFdx(vNormalW), dy = dFdy(vNormalW);
  float spread = min(0.22 * (dot(dx, dx) + dot(dy, dy)) * uSharp * uSharp, 0.12);
  float ax = sqrt(a2 * a2 / (aspect * aspect) + spread + 8e-6), ay = sqrt(a2 * a2 * aspect * aspect + spread + 8e-6);
  vec3 t = alongSheet(n), b = cross(n, t);
  if (S.across) { vec3 u = t; t = b; b = -u; }
  vec2 ab = lobe(S.rough, nv);
  vec3 bounce = 1.0 + f0 * (1.0 / (ab.x + ab.y) - 1.0);  // light that leaves after several facets
  // the machine hides a part of the world from itself, and light comes back to it from what is around: its own sheets, and the sand
  vec3 r = reflect(-v, n), env, back = (gl_FrontFacing ? 1.0 : 0.3) * max(vBack.rgb, 0.0);
  if (S.brushed > 0.05) {
    vec3 side = t * ax * 1.1;
    float fine = max(ay, 0.55 * ax);
    env = 0.44 * around(r, fine) + 0.28 * (around(reflect(-v, normalize(n + side)), fine) + around(reflect(-v, normalize(n - side)), fine));
  } else env = around(r, ax);
  vec3 own = back * clamp(vBack.a, 0.0, 1.0) / PI / max(1.0 - vSight.w - 0.667 * dot(vSight.xyz, n), 0.15);
  env = mix(own, env * underfoot(r, ax), sight(r));
  vec3 light = env * (f0 * ab.x + ab.y) * bounce + S.glow;
  if (uLampsLit > 0) light += lampsOn(vWorld, n) * (diffuse / PI + 0.12 * f0);
  if (S.metal < 0.999) light += diffuse / PI * (skyOver(n) * open_() + back);
  float nl = dot(n, uSunDir), sun = nl > 0.0 && dot(flat_, uSunDir) > -0.05 ? sunAt(vWorld, flat_) : 0.0;
  if (sun > 0.0) {
    vec3 h = normalize(uSunDir + v), q = vec3(dot(h, t) / ax, dot(h, b) / ay, dot(h, n));
    float d = 1.0 / (PI * ax * ay * pow(dot(q, q), 2.0));
    float g = 0.5 / max(nl * length(vec3(ax * dot(t, v), ay * dot(b, v), nv)) + nv * length(vec3(ax * dot(t, uSunDir), ay * dot(b, uSunDir), nl)), 1e-5);
    vec3 f = schlick(f0, max(dot(v, h), 0.0));
    light += uSunE * sun * nl * (diffuse / PI * (1.0 - schlick(f0, nl)) + d * g * f * bounce);
  }
  gl_FragColor = finished(light);
}`;

/** The panes of its bridge. TINT: what they let through; else what they send back: the world around, and the dust on them. */
export const paneFragment = /* glsl */ `
${metalPars}
void main() {
  if (!gl_FrontFacing) discard;
  Weather W = weather(0.0);
  vec4 K1 = uKit[4 * vSlot + 1];
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  float film = clamp(K1.w * (0.30 * mr(W.edge, 0.004, 0.125, 1.0, 0.0) * mr(W.fleck, 0.30, 0.66, 0.25, 1.0) + mr(W.streak, 0.50, 0.78, 0.0, 0.07) + mr(W.cloud, 0.45, 0.75, 0.006, 0.030)), 0.0, 1.0);
  float mirror = schlick(vec3(0.056), clamp(dot(n, v), 0.0, 1.0)).x;
#ifdef TINT
  vec3 tint = mix(0.88 * K1.rgb, min(1.08 * K1.rgb, 1.0), W.tone) * mix(vec3(1.0), vec3(0.42, 0.33, 0.24), 0.6 * smoothstep(0.35, 1.0, W.up));
  gl_FragColor = vec4((1.0 - film) * (1.0 - mirror) * tint, 1.0);
#else
  vec3 r = reflect(-v, n), back = max(vBack.rgb, 0.0);
  float nl = max(dot(n, uSunDir), 0.0), sun = nl > 0.0 ? sunAt(vWorld, n) : 0.0;
  vec3 own = back * clamp(vBack.a, 0.0, 1.0) / PI / max(1.0 - vSight.w - 0.667 * dot(vSight.xyz, n), 0.15);
  vec3 light = mix(own, around(r, 0.0006) * underfoot(r, 0.0), sight(r)) * mirror;
  // the sun in the pane: its disc, spread by a surface that is not quite flat
  float away = length(cross(r, uSunDir)) + (dot(r, uSunDir) < 0.0 ? 2.0 : 0.0);
  light += uSunE * sun * mirror * exp(-away * away / 0.00016) / (PI * 0.00016);
  light = light * (1.0 - film) + SAND / PI * film * (skyOver(n) * open_() + back + uSunE * sun * nl);
  gl_FragColor = vec4(clamp(light * exp(-distance(cameraPosition, vWorld) / uVisibility), 0.0, 6e4), 0.0);
#endif
}`;
