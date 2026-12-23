import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';

// The ornithopter: real-time version of its Blender materials, node for node
// (production/blender/scripts/lib/thopter_shader.py): same colours, same noises
// at the same scales, same thresholds, same brushed-metal reflection.

/** Tiling volume: three octaves of Perlin noise, eight cells of the first one a side. */
export const volumeFragment = /* glsl */ `
precision highp float;
precision highp int;
uniform float uLayer;
uniform float uSize;
uint mixed(ivec3 c) {
  uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(c.z) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h = (h ^ (h >> 15)) * 2654435761u;
  return h ^ (h >> 16);
}
float slope(uint h, vec3 p) {
  h &= 15u;
  float u = h < 8u ? p.x : p.y, w = (h == 12u || h == 14u) ? p.x : p.z, v = h < 4u ? p.y : w;
  return ((h & 1u) != 0u ? -u : u) + ((h & 2u) != 0u ? -v : v);
}
float perlin(vec3 p, int n) {
  ivec3 i = ivec3(floor(p));
  vec3 f = p - vec3(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s = 0.0;
  for (int k = 0; k < 8; k++) {
    ivec3 c = ivec3(k & 1, (k >> 1) & 1, k >> 2);
    vec3 w = mix(1.0 - u, u, vec3(c));
    s += w.x * w.y * w.z * slope(mixed((i + c) % n + n * 131), f - vec3(c));
  }
  return 0.982 * s;
}
void main() {
  vec3 p = vec3(gl_FragCoord.xy, uLayer + 0.5) / uSize;
  float s = perlin(p * 8.0, 8) + 0.6 * perlin(p * 16.0, 16) + 0.36 * perlin(p * 32.0, 32);
  gl_FragColor = vec4(0.5 + 0.4 * s, 0.0, 0.0, 1.0);
}`;

/** The world as the metal sees it: sky, haze, sunlit sand. The sun itself is added by the materials. */
export const mirrorFragment = /* glsl */ `
${lightPars}
uniform vec3 uRight, uUp, uAhead;
uniform float uDustHeight;
varying vec2 vUv;
void main() {
  vec3 d = normalize(uAhead + (2.0 * vUv.x - 1.0) * uRight + (2.0 * vUv.y - 1.0) * uUp);
  vec3 col;
  if (d.y > 0.0) {
    float floor_ = uDustHeight / 110000.0;
    float clear = exp(-uDustHeight / sqrt(d.y * d.y + floor_ * floor_) / uVisibility);
    col = mix(horizonDust(d), clearSky(asin(d.y), fromSun(d)), clear);
  } else {
    // dunes: three quarters of the sand in the sun, the rest in the shade of the next crest
    vec3 sand = vec3(0.50, 0.33, 0.19) / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + 0.75 * uSunE * uSunDir.y);
    col = mix(sand, horizonDust(normalize(vec3(d.x, 0.002, d.z))), exp(d.y * 55.0) * 0.9);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/** Length of a flame, in lengths of the one Blender shows at full thrust: with the wings still the jets have all the work, they burn far behind the craft. */
const flamePars = /* glsl */ `
float flameOf(float lit) { return (0.22 + 0.78 * lit) * (1.0 + 1.4 * lit * lit); }`;

const skinPars = /* glsl */ `
precision highp int;
attribute vec2 _turn;          // direction of the surface, on an octahedron
attribute vec4 _paint;         // tone of the sheet, distance to its border, heat, open sky
attribute vec4 _part;          // bone, material, then: share of the next two bones of a wing, or number of the lamp
attribute vec4 _sight;         // which side of the point is open to the world: see sight() below
uniform highp sampler2D uBones;
uniform float uSide;           // 1 the left side as it was modelled, -1 its mirror image
uniform float uReach;          // metres of the unit the positions are written in
vec3 direction(vec2 e) {
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
  return normalize(n);
}
void bone(int b, int row, inout vec3 p, inout vec3 n, inout vec3 s) {
  vec4 x = texelFetch(uBones, ivec2(3 * b, row), 0), y = texelFetch(uBones, ivec2(3 * b + 1, row), 0), z = texelFetch(uBones, ivec2(3 * b + 2, row), 0);
  vec4 q = vec4(p, 1.0);
  p = vec3(dot(x, q), dot(y, q), dot(z, q));
  n = vec3(dot(x.xyz, n), dot(y.xyz, n), dot(z.xyz, n));
  s = vec3(dot(x.xyz, s), dot(y.xyz, s), dot(z.xyz, s));
}
// from the pose it was modelled in to the one it holds now. Row 0: this moment, and the right side has a row of its own
void follow(int row, inout vec3 p, inout vec3 n, inout vec3 s) {
  int b = int(_part.x + 0.5);
  if (b < 2) return;
  if (row == 0 && b > 8 && uSide < 0.0) row = 33;
  if (b < 9) {                 // the tail is no pair: it turns after the mirror
    p.x *= uSide; n.x *= uSide; s.x *= uSide;
    bone(b, row, p, n, s);
    p.x *= uSide; n.x *= uSide; s.x *= uSide;
  } else if (b < 33 && (b - 9) % 8 == 5) {
    vec2 w = _part.zw / 255.0;
    vec3 p0 = p, n0 = n, s0 = s, p1 = p, n1 = n, s1 = s, p2 = p, n2 = n, s2 = s;
    bone(b, row, p0, n0, s0);
    bone(b + 1, row, p1, n1, s1);
    bone(b + 2, row, p2, n2, s2);
    float k = 1.0 - w.x - w.y;
    p = p0 * k + p1 * w.x + p2 * w.y;
    n = n0 * k + n1 * w.x + n2 * w.y;
    s = s0 * k + s1 * w.x + s2 * w.y;
  } else bone(b, row, p, n, s);
}`;

export const craftVertex = /* glsl */ `
${skinPars}
uniform vec4 uUv;              // origin and step of the whole numbers uv is written in
uniform float uEdge;           // metres
uniform vec2 uLamps[5];        // nothing, jets, eyes, landing lights, beacons: left, right
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;            // where the point was modelled, and which way it faced: wear and dust are written there
varying vec3 vRestN;
varying vec2 vAt;
varying vec4 vPaint;           // tone, metres to the border of the sheet, heat, open sky
varying vec4 vSight;
flat varying int vSlot;
flat varying float vLit;
#ifdef LEAF
uniform float uOpen[3];        // leaves of the three pairs of wings
#endif
#ifdef PLUME
uniform vec3 uNozzle;
${flamePars}
#endif
#ifdef FILM
uniform float uLift;           // metres
#endif
void main() {
  vec3 p = position * uReach, n = direction(_turn), s = 2.0 * _sight.xyz;
  vAt = uUv.xy + uv * uUv.zw;
  vPaint = vec4(_paint.x, _paint.y * uEdge, _paint.zw);
  vSlot = int(_part.y + 0.5);
  vRest = vec3(uSide * p.x, p.yz);
  vRestN = vec3(uSide * n.x, n.yz);
  int b = int(_part.x + 0.5);
  vec2 lit = uLamps[b == 1 ? int(_part.z + 0.5) : 0];
  vLit = uSide > 0.0 ? lit.x : lit.y;
#ifdef LEAF
  p.y -= sin(0.5585 * uOpen[(b - 9) / 8]) * vAt.y;      // each leaf turns about its front edge
#endif
#ifdef PLUME
  p = uNozzle + (p - uNozzle) * vec3(0.86 + 0.14 * vLit, 0.86 + 0.14 * vLit, flameOf(vLit));
#endif
  follow(0, p, n, s);
  vSight = vec4(mat3(modelMatrix) * s, 2.0 * _sight.w);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormalW = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
#ifdef FILM
  // the sheet under a painted mark is drawn in a lighter version of itself: the mark must not sink into it
  vec4 near_ = projectionMatrix * viewMatrix * vec4(vWorld + normalize(cameraPosition - vWorld) * uLift, 1.0);
  gl_Position.z = near_.z / near_.w * gl_Position.w;
#endif
}`;

/** What the sun sees of the craft. */
export const castVertex = /* glsl */ `
${skinPars}
varying float vLeaf;
void main() {
  vec3 p = position * uReach, n = direction(_turn), s = n;
  vLeaf = _part.y;
  follow(0, p, n, s);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(p, 1.0);
}`;
export const castFragment = /* glsl */ `
uniform float uLeaf;
varying float vLeaf;
void main() {
  // some of the sun passes through the leaves of the wings
  if (abs(vLeaf - uLeaf) < 0.5 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) < 0.24) discard;
  gl_FragColor = vec4(1.0);
}`;

const surfacePars = /* glsl */ `
${lightPars}
precision highp int;
precision highp sampler3D;
uniform sampler3D uVolume;
uniform samplerCube uMirror;
uniform highp sampler2DShadow uCraftShadow;
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform vec4 uCraftHull[6];
uniform float uDays;           // sand left by days in the desert, 0..1
uniform float uSharp;          // the finished pixel is that much smaller than the one drawn
uniform float uGroundY;        // the sand under the craft
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;
varying vec3 vRestN;
varying vec2 vAt;
varying vec4 vPaint;
varying vec4 vSight;
flat varying int vSlot;
flat varying float vLit;
const vec3 SAND = vec3(0.52, 0.335, 0.175);

float mr(float x, float a, float b, float c, float d) { return mix(c, d, smoothstep(a, b, x)); }

vec3 gN;                       // the side of the sheet one looks at
vec4 gSight;                   // share of the world open towards d: w + dot(xyz, d)
void face(bool thin) {
  gN = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
  gSight = thin || !gl_FrontFacing ? vec4(0.0, 0.0, 0.0, vPaint.w) : vSight;
}
float sight(vec3 d) { return clamp(gSight.w + dot(gSight.xyz, d), 0.0, 1.0); }

// ---- Blender's noise texture, out of the volume. Scale: cells per metre
vec3 gDx, gDy;                 // one pixel, in metres of the craft
float volume(vec3 q, float wide) {
  float lod = log2(max(wide * 16.0, 1.0));
  return lod > 6.0 ? 0.0 : (textureLod(uVolume, q / 8.0, lod).r - 0.5) * 2.5;
}
float wideOf(vec3 scale) { return max(length(gDx * scale), length(gDy * scale)); }
float noise1(vec3 p, vec3 scale, float gain) { return 0.5 + gain * volume(p * scale, wideOf(scale)); }
float noise2(vec3 p, vec3 scale, float gain) {
  float w = wideOf(scale);
  vec3 q = p * scale;
  return 0.5 + gain * (volume(q, w) + 0.216 * volume(q * 8.0 + vec3(3.1, 5.7, 1.3), w * 8.0));
}

struct Weather { float edge, tone, heat, up, front, cloud, fleck, grain, streak, wind, dust, lying; vec3 rest; };
Weather weather(float sand) {
  Weather W;
  W.rest = vec3(vRest.x, -vRest.z, vRest.y);             // axes of the Blender scene: left, back, up
  gDx = dFdx(W.rest) * uSharp;
  gDy = dFdy(W.rest) * uSharp;
  W.edge = vPaint.y;
  W.tone = vPaint.x;
  W.heat = vPaint.z;
  vec3 n = normalize(vRestN) * (gl_FrontFacing ? 1.0 : -1.0);
  W.up = n.y;
  W.front = n.z;
  W.cloud = noise2(W.rest, vec3(1.15), 0.22687);
  W.fleck = noise2(W.rest, vec3(15.0), 0.20086);
  W.grain = noise1(W.rest, vec3(150.0), 0.23332);
  W.streak = noise2(W.rest, vec3(15.0, 15.0, 1.5), 0.21641);
  W.wind = noise1(W.rest, vec3(52.0, 2.4, 52.0), 0.23332);
  float flow = noise2(W.rest, vec3(8.5, 0.75, 8.5), 0.19602);
  float laid = W.cloud * 0.45 + flow * 0.80 + W.grain * 0.22;
  float top = smoothstep(0.25, 0.97, W.up) * mr(laid, 0.66, 0.92, 0.06, 1.0);
  float seam = mr(W.edge, 0.0, 0.045, 1.0, 0.0) * mr(W.fleck, 0.36, 0.66, 0.05, 0.55);
  float low = mr(W.rest.z, -3.55, -1.2, 1.0, 0.0) * mr(W.fleck, 0.30, 0.62, 0.15, 0.85);
  float film = mr(W.up, -0.40, 0.85, 0.06, 0.80) * mr(W.cloud + 0.5 * W.fleck, 0.55, 0.95, 0.35, 1.0);
  float slid = smoothstep(0.45, 0.68, W.streak) * mr(W.up, -0.55, 0.35, 0.10, 0.75);
  W.lying = clamp(max(max(film, slid), seam * 1.6) * uDays, 0.0, 1.0);
  W.dust = max(clamp(max(top, max(seam, low)) * sand, 0.0, 1.0), W.lying);
  return W;
}

// ---- light
float craftSun(vec3 p, vec3 n) {
  float s = duneShadow(p);
  if (s > 0.0) s *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, p, n);
  return s > 0.0 ? s * stoneShadow(p, n) : 0.0;
}
// what one part of the craft sends to another: dark metal in the light of the sky
const vec3 KIN = vec3(0.105, 0.082, 0.062);
// the sand seen from the craft towards d, over a cone of \`wide\`: the craft stands in its light and hides the sky from it.
// 1: the open desert, as the mirror shows it
vec3 underfoot(vec3 d, float wide) {
  if (d.y > -0.02) return vec3(1.0);
  float t = max(vWorld.y - uGroundY, 0.05) / -d.y;
  if (t > 45.0) return vec3(1.0);
  vec3 p = vWorld + d * t, up = vec3(0.0, 1.0, 0.0);
  float hidden = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 q = uCraftHull[i].xyz - p;
    float r2 = uCraftHull[i].w * uCraftHull[i].w, l2 = max(dot(q, q), 1.05 * r2);
    hidden += max(q.y, 0.0) / sqrt(l2) * r2 / l2;
  }
  float s = shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, max(wide * t, 0.02), p, up);
  vec3 sky = skyIrradiance(up), sun = uSunE * uSunDir.y;
  return mix((sky * exp(-1.15 * hidden) + s * sun) / (sky + 0.75 * sun), vec3(1.0), smoothstep(18.0, 45.0, t));
}
// light of the sky and of the sand on a point that sees \`open\` of them
vec3 ambient(vec3 n, float open) {
  float k = dot(gSight.xyz, n);
  vec3 b = normalize(n * max(0.667 * gSight.w + 0.5 * k, 0.05) + 0.25 * (gSight.xyz - n * k));   // where that light comes from
  float down = smoothstep(0.25, -0.75, b.y);
  vec3 light = skyIrradiance(b);
  if (down > 0.0) light *= mix(vec3(1.0), underfoot(normalize(b - vec3(0.0, 0.6, 0.0)), 0.7), down);
  return light * open + KIN * skyIrradiance(n) * (1.0 - open);
}
// what a lobe of width alpha brings back from the world around
vec3 around(vec3 d, float alpha) {
  float lod = clamp(log2(max(alpha * 170.0, 1.0)), 0.0, 5.0);
  float flat_ = smoothstep(0.24, 0.62, alpha);
  vec3 c = flat_ < 1.0 ? textureLod(uMirror, d, lod).rgb : vec3(0.0);
  return flat_ > 0.0 ? mix(c, skyIrradiance(d) / PI, flat_) : c;
}
vec2 lobe(float rough, float nv) {                       // Karis: scale and offset of the reflection at normal incidence
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
vec3 schlick(vec3 f0, float u) { float k = 1.0 - u, k2 = k * k; return f0 + (1.0 - f0) * k2 * k2 * k; }

struct Surface { vec3 color; float metal, rough, height, aniso; vec3 glow; };

// Cycles' Principled surface: metal or paint, brushed along t
vec3 lit(Surface S, vec3 n, vec3 t, vec3 v, float open) {
  float nv = max(dot(n, v), 0.02);
  vec3 f0 = mix(vec3(0.04), S.color, S.metal);
  vec3 diffuse = S.color * (1.0 - S.metal);
  float a2 = S.rough * S.rough;
  float aspect = sqrt(1.0 - 0.9 * S.aniso);
  // facets too small to be drawn scatter the light like roughness does
  vec3 dx = dFdx(vNormalW), dy = dFdy(vNormalW);
  float spread = min(0.22 * (dot(dx, dx) + dot(dy, dy)) * uSharp * uSharp, 0.12);
  float ax = sqrt(a2 * a2 / (aspect * aspect) + spread + 8e-6), ay = sqrt(a2 * a2 * aspect * aspect + spread + 8e-6);
  t = normalize(t - n * dot(n, t));
  vec3 b = cross(n, t);
  vec2 ab = lobe(S.rough, nv);
  vec3 bounce = 1.0 + f0 * (1.0 / (ab.x + ab.y) - 1.0);  // light that leaves after several facets
  // the world around
  vec3 r = reflect(-v, n), env;
  if (S.aniso > 0.05) {
    vec3 side = t * ax * 1.1;
    float fine = max(ay, 0.55 * ax);
    env = 0.44 * around(r, fine) + 0.28 * (around(reflect(-v, normalize(n + side)), fine) + around(reflect(-v, normalize(n - side)), fine));
  } else env = around(r, ax);
  env = mix(KIN / PI * skyIrradiance(r), env * underfoot(r, ax), sight(r));
  vec3 light = env * (f0 * ab.x + ab.y) * bounce;
  if (S.metal < 0.999) light += diffuse / PI * ambient(n, open);
  // the sun
  float nl = dot(n, uSunDir);
  if (nl > 0.0) {
    float sun = craftSun(vWorld, gN);
    if (sun > 0.0) {
      vec3 h = normalize(uSunDir + v);
      vec3 q = vec3(dot(h, t) / ax, dot(h, b) / ay, dot(h, n));
      float d = 1.0 / (PI * ax * ay * pow(dot(q, q), 2.0));
      float g = 0.5 / max(nl * length(vec3(ax * dot(t, v), ay * dot(b, v), nv)) + nv * length(vec3(ax * dot(t, uSunDir), ay * dot(b, uSunDir), nl)), 1e-5);
      vec3 f = schlick(f0, max(dot(v, h), 0.0));
      light += uSunE * sun * nl * (diffuse / PI * (1.0 - schlick(f0, nl)) + d * g * f * bounce);
    }
  }
  return light + S.glow;
}
// the relief h (metres) bends the surface: Mikkelsen's bump, from the neighbouring pixels
vec3 bumped(vec3 n, float h) {
  vec3 sx = dFdx(vWorld), sy = dFdy(vWorld);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1);
  vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
  return normalize(abs(det) * n - clamp(length(g), 0.0, 0.6 * abs(det)) * (g / max(length(g), 1e-20)));
}
// direction in which the first number of uv grows
vec3 alongSheet(vec3 n) {
  vec3 px = dFdx(vWorld), py = dFdy(vWorld);
  vec2 ux = dFdx(vAt), uy = dFdy(vAt);
  vec3 t = (px * uy.y - py * ux.y) * (ux.x * uy.y - uy.x * ux.y < 0.0 ? -1.0 : 1.0);
  t -= n * dot(n, t);
  float l = length(t);
  return l > 1e-12 ? t / l : normalize(cross(n, vec3(0.31, 0.95, 0.07)));
}
vec4 finished(vec3 c) {
  float d;
  vec3 col = throughAir(c, vWorld, d);
  return vec4(clamp(col, 0.0, 6e4), -packDistance(d));   // below zero: this point travels with the craft
}
`;

/** Rows of the table of materials: kind, roughness, metal, sand; then colours and numbers of their own. */
export const KIND = { brushed: 0, coat: 1, alloy: 2, plain: 3, leather: 4, lamp: 5, fire: 6, dial: 7, film: 8 } as const;

export const hullFragment = /* glsl */ `
${surfacePars}
uniform vec4 uKit[112];        // four rows per material
uniform vec4 uTones[10];       // alloys of the plates: colour, share of the sheets below which it is used
uniform vec2 uLamps[5];
uniform vec3 uNozzle;
${flamePars}
// what the two flames send to a point of the craft: lines of fire, hidden by the pods from what is ahead of them
vec3 firelight(vec3 n) {
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    float burn = i == 0 ? uLamps[1].x : uLamps[1].y;
    if (burn < 0.02) continue;
    float long_ = 2.2 * flameOf(burn), back = uNozzle.z - vRest.z, along = clamp(back, 0.1, long_);
    vec3 d = vec3(i == 0 ? uNozzle.x : -uNozzle.x, uNozzle.y, uNozzle.z - along) - vRest;
    float l2 = dot(d, d), face = max(0.12 + 0.88 * dot(n, d) * inversesqrt(l2), 0.0);
    sum += face * pow(burn, 1.4) * (1.0 - 0.75 * along / long_) / (l2 + 0.2) * smoothstep(-1.1, 0.1, back);
  }
  return vec3(1.0, 0.47, 0.13) * sum;
}
vec3 burnt(float heat, vec3 a, vec3 b, vec3 c, vec3 d, vec3 e, vec4 at) {
  vec3 t = mix(vec3(1.0), a, clamp(heat / at.x, 0.0, 1.0));
  t = mix(t, b, clamp((heat - at.x) / (at.y - at.x), 0.0, 1.0));
  t = mix(t, c, clamp((heat - at.y) / (at.z - at.y), 0.0, 1.0));
  t = mix(t, d, clamp((heat - at.z) / (at.w - at.z), 0.0, 1.0));
  return mix(t, e, clamp((heat - at.w) / (1.0 - at.w), 0.0, 1.0));
}
void main() {
  vec4 K0 = uKit[4 * vSlot], K1 = uKit[4 * vSlot + 1], K2 = uKit[4 * vSlot + 2], K3 = uKit[4 * vSlot + 3];
  int kind = int(K0.x + 0.5);
  float rough = K0.y;
  face(false);
  Weather W = weather(K0.w);
  vec3 n = gN;
  vec3 v = normalize(cameraPosition - vWorld);
  vec3 t = alongSheet(n);
  Surface S = Surface(vec3(0.0), K0.z, rough, 0.0, 0.0, vec3(0.0));
  vec3 color = K1.rgb;
  float front = smoothstep(0.15, 0.95, W.front);
  if (kind == ${KIND.brushed}) {
    // bare sheet metal: each sheet has its own alloy and its own grain
    float alloy = fract(W.tone * 7.31), lean = (fract(W.tone * 23.7) - 0.5) * 0.10;
    bool across = fract(W.tone * 13.9) < 0.24;
    vec2 at = across ? vAt.yx : vAt.xy;
    at.y += at.x * lean;
    vec2 ax = dFdx(at) * uSharp, ay = dFdy(at) * uSharp;
    float w = W.tone * 91.0;
    vec3 q = vec3(at.x * 3.2, at.y * 520.0, w);
    float wide = max(length(ax * vec2(3.2, 520.0)), length(ay * vec2(3.2, 520.0)));
    float fine = 0.5 + 0.18608 * (volume(q, wide) + 0.216 * volume(q * 8.0 + 2.3, wide * 8.0));
    float broad = 0.5 + 0.23332 * volume(vec3(at.x * 0.9, at.y * 34.0, w + 3.7), max(length(ax * vec2(0.9, 34.0)), length(ay * vec2(0.9, 34.0))));
    float scratch = 0.5 + 0.26816 * volume(vec3(at.x * 2.1, at.y * 95.0, w + 5.1), max(length(ax * vec2(2.1, 95.0)), length(ay * vec2(2.1, 95.0))));
    float deep = smoothstep(0.735, 0.765, scratch);
    int first = int(K1.w + 0.5);
    vec3 c = uTones[first].rgb;
    for (int i = 1; i < 5; i++) if (alloy >= uTones[first + i].w) c = uTones[first + i].rgb;
    c *= mix(vec3(0.80, 0.78, 0.75), vec3(1.14, 1.12, 1.08), clamp((fine - 0.30) / 0.40, 0.0, 1.0));
    c *= mix(vec3(1.0), vec3(0.72, 0.68, 0.62), mr(broad, 0.38, 0.66, 0.0, 0.40));
    c *= mix(vec3(1.0), vec3(0.70, 0.59, 0.46), mr(W.cloud, 0.42, 0.74, 0.0, 0.52));
    float run = smoothstep(0.50, 0.74, W.streak) * mr(W.edge, 0.0, 0.34, 0.62, 0.04);
    c *= mix(vec3(1.0), vec3(0.42, 0.32, 0.23), run);
    float grime = mr(W.edge, 0.0, 0.030, 1.0, 0.0) * mr(W.fleck, 0.32, 0.70, 0.25, 0.90);
    c *= mix(vec3(1.0), vec3(0.30, 0.22, 0.15), grime);
    c *= burnt(W.heat, vec3(1.0, 0.86, 0.62), vec3(0.86, 0.55, 0.30), vec3(0.52, 0.34, 0.30), vec3(0.36, 0.31, 0.31), vec3(0.22, 0.19, 0.17), vec4(0.35, 0.55, 0.72, 0.86));
    float bright = mr(W.edge, 0.0010, 0.0075, 1.0, 0.0) * mr(W.fleck, 0.36, 0.60, 0.25, 1.0);
    float blast = smoothstep(0.855, 0.875, W.fleck + 0.22 * W.grain + 0.04 * front);
    float shine = max(max(bright, 0.8 * deep), blast);
    S.color = mix(c, vec3(0.66, 0.58, 0.48), shine);
    float r = rough + mix(-0.07, 0.10, clamp((fine - 0.25) / 0.50, 0.0, 1.0)) + mr(W.cloud, 0.3, 0.75, 0.0, 0.10) + front * smoothstep(0.45, 0.78, W.wind) * 0.18;
    float soiled = max(run, grime);
    S.rough = mix(mix(r, 0.62, soiled), 0.30, shine);
    S.metal = 1.0 - 0.45 * soiled;
    S.height = W.cloud * 0.010 * K2.w + W.fleck * 0.00022 + fine * 0.000035 - deep * 0.00010;
    S.aniso = 0.78 * (1.0 - W.dust);
    if (across) t = cross(n, t);
  } else if (kind == ${KIND.coat}) {
    // paint over metal: runs, chips with their primer, scouring, dents
    float worn = K1.w;
    vec3 bare = K2.rgb;
    vec3 c = mix(0.86 * color, min(1.09 * color, 1.0), W.tone);
    c *= mix(vec3(1.0), vec3(0.86, 0.78, 0.66), mr(W.cloud, 0.30, 0.72, 0.0, 0.55));
    c *= mix(vec3(1.0), vec3(0.30, 0.21, 0.13), smoothstep(0.50, 0.74, W.streak) * mr(W.edge, 0.0, 0.32, 0.62, 0.10));
    c *= mix(vec3(1.0), vec3(0.36, 0.26, 0.17), mr(W.edge, 0.0, 0.028, 1.0, 0.0) * mr(W.fleck, 0.32, 0.70, 0.25, 0.85));
    float reach = (mr(W.fleck, 0.50, 0.74, 0.0, 0.0125) + front * 0.0035) * worn;
    float edge = W.edge + (W.grain - 0.5) * 0.0030;
    float blur = 0.0006 + 0.5 * max(length(gDx), length(gDy));
    float chip = 1.0 - smoothstep(-blur, blur, edge - reach);
    float rim = 1.0 - smoothstep(-blur, blur, edge - 1.22 * reach - 0.0004);
    float hit = W.fleck + 0.22 * W.grain + 0.050 * front, off = 0.03 * (1.0 - worn);
    chip = max(chip, smoothstep(0.845 + off, 0.853 + off, hit));
    rim = max(rim, smoothstep(0.828 + off, 0.836 + off, hit));
    float scour = smoothstep(0.54, 0.80, W.wind) * mr(W.front, -0.5, 0.8, 0.18, 0.75);
    c = mix(c, min(1.25 * color + 0.05, 1.0), 0.55 * scour);
    c = mix(c, K3.rgb, rim);
    S.color = mix(c, mix(0.72 * bare, bare, W.fleck), chip);
    S.metal = mix(mix(K0.z, 0.0, rim), 1.0, chip);
    S.rough = mix(mix(rough + mix(-0.06, 0.10, clamp((W.cloud - 0.25) / 0.5, 0.0, 1.0)) + 0.16 * scour, 0.72, rim), 0.36, chip);
    S.height = W.cloud * 0.010 * K2.w + W.fleck * 0.00030 + W.grain * 0.000022 - chip * 0.00022 - rim * 0.00010;
  } else if (kind == ${KIND.alloy}) {
    // bare cast metal: tarnish in patches, bright edges
    float relief = K2.w, p = smoothstep(0.36, 0.68, W.cloud + 0.8 * (W.fleck - 0.5));
    vec3 c = mix(0.94 * color, K2.rgb, p);
    c *= mix(vec3(1.0), vec3(0.80, 0.78, 0.76), W.tone);
    float bright = mr(W.edge, 0.0008, 0.0065, 1.0, 0.0) * mr(W.fleck, 0.40, 0.62, 0.20, 1.0);
    c = mix(c, min(K1.w * color, 1.0), bright);
    if (K3.w > 0.5) c *= burnt(W.heat, vec3(0.98, 0.84, 0.60), vec3(0.80, 0.48, 0.24), vec3(0.42, 0.24, 0.21), vec3(0.34, 0.27, 0.27), vec3(0.20, 0.17, 0.15), vec4(0.30, 0.52, 0.70, 0.84));
    S.color = c;
    S.rough = mix(mix(rough, min(rough + 0.20, 1.0), p) + 0.08 * smoothstep(0.45, 0.75, W.wind), max(rough - 0.10, 0.05), bright);
    S.metal = K0.z - 0.12 * p;
    S.height = (W.fleck * 0.00035 + W.grain * 0.000030) * relief;
  } else if (kind == ${KIND.plain}) {
    S.color = mix(0.70 * color, 1.25 * color, W.fleck);
    S.height = K2.w * (W.fleck + 0.12 * W.grain);
  } else if (kind == ${KIND.leather}) {
    vec2 k = 6.2832 * vAt / K1.w;
    float woven = 1.0 - smoothstep(0.6, 2.2, length(fwidth(k)));
    S.color = mix(mix(0.82 * color, 1.12 * color, W.tone), 1.7 * color, mr(W.fleck, 0.40, 0.72, 0.0, 0.6));
    S.rough = 0.70;
    S.height = sin(k.x) * sin(k.y) * 0.00012 * woven + W.fleck * 0.0008;
  } else if (kind == ${KIND.lamp}) {
    S.color = vec3(0.78, 0.56, 0.32);
    S.rough = 0.16;
    S.glow = K2.rgb * (K1.w + vLit * mix(1.0, 0.12, smoothstep(0.0, 1.0, W.heat)) * K2.w);
    W.dust = 0.0;
  } else if (kind == ${KIND.fire}) {
    // hot metal and gas inside the jets: soot when they are cold, white amber at full thrust
    float hot = W.heat * mix(0.25, 1.0, vLit);
    vec3 c = mix(vec3(0.60, 0.040, 0.001), vec3(1.0, 0.200, 0.004), clamp(hot / 0.22, 0.0, 1.0));
    c = mix(mix(c, vec3(1.0, 0.50, 0.040), clamp((hot - 0.22) / 0.33, 0.0, 1.0)), vec3(1.0, 0.80, 0.34), clamp((hot - 0.55) / 0.45, 0.0, 1.0));
    S.color = vec3(0.030, 0.023, 0.018);
    S.rough = 0.7;
    S.glow = c * pow(max(W.heat, 0.0), 3.4) * pow(max(vLit, 0.0), 1.2) * K1.w;
    W.dust = 0.0;
  } else if (kind == ${KIND.dial}) {
    float r = length(vAt), a = (atan(vAt.y, vAt.x) + PI) / (2.0 * PI);
    float ink = max(step(abs(fract(a * 48.0 + 0.5) - 0.5), 0.10) * step(0.70, r) * step(r, 0.80), step(abs(fract(a * 12.0 + 0.5) - 0.5), 0.05) * step(0.56, r) * step(r, 0.80));
    vec2 k = vec2(cos(5.2 * W.tone), sin(5.2 * W.tone));
    float along = dot(vAt, k), off = abs(vAt.y * k.x - vAt.x * k.y);
    vec3 c = mix(vec3(0.012, 0.009, 0.007), vec3(0.80, 0.66, 0.44), ink);
    c = mix(c, vec3(0.85, 0.26, 0.07), step(off, mix(0.040, 0.012, clamp(along / 0.72, 0.0, 1.0))) * step(-0.16, along) * step(along, 0.72));
    S.color = c;
    S.rough = 0.25;
    S.glow = 0.7 * c;
    W.dust = 0.0;
  } else {
    // a painted mark: worn from its edges, scratched by the sand
    float edge = W.edge + (W.grain - 0.5) * 0.0024;
    float reach = mr(W.fleck, 0.50, 0.78, 0.0, 0.0085) + front * 0.0020;
    float keep = smoothstep(-0.0005, 0.0005, edge - reach);
    keep *= mr(W.wind * 0.62 + W.fleck * 0.42 + front * 0.06, 0.655, 0.700, 1.0, 0.0);
    keep *= mr(W.fleck + 0.22 * W.grain, 0.800, 0.812, 1.0, 0.0);
#ifdef FILM
    if (keep < fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn)) discard;
#endif
    S.color = mix(0.84 * color, min(1.10 * color, 1.0), W.tone) * mix(vec3(1.0), vec3(0.80, 0.70, 0.60), mr(W.cloud, 0.30, 0.72, 0.0, 0.55));
    S.rough = rough + mix(-0.05, 0.10, clamp((W.cloud - 0.25) / 0.5, 0.0, 1.0));
    S.height = W.fleck * 0.00030 + W.grain * 0.000022;
  }
  // dust over everything
  S.color = mix(S.color, mix(0.80 * SAND, 1.16 * SAND, W.fleck), W.dust);
  S.metal *= 1.0 - W.dust;
  S.rough = clamp(mix(S.rough, 0.94, W.dust), 0.03, 1.0);
  n = bumped(n, S.height);
  if (dot(n, v) < 0.0) n = normalize(n - 1.02 * v * dot(n, v));
  if (uLamps[1].x + uLamps[1].y > 0.02) S.glow += 9.0 * S.color * firelight(normalize(vRestN) * (gl_FrontFacing ? 1.0 : -1.0));
  gl_FragColor = finished(lit(S, n, t, v, vPaint.w));
}`;

/** Leaves of the wings: beaten bronze, thin enough for the sun to glow through. */
export const leafFragment = /* glsl */ `
${surfacePars}
void main() {
  face(true);
  Weather W = weather(0.0);
  vec3 n = gN, v = normalize(cameraPosition - vWorld);
  vec3 flat_ = normalize(cross(dFdx(vWorld), dFdy(vWorld)));   // the leaves turn: their true direction is the drawn one
  if (dot(flat_, v) < 0.0) flat_ = -flat_;
  if (dot(n, v) < 0.0) n = -n;
  n = normalize(mix(flat_, n, smoothstep(0.90, 0.99, dot(n, flat_))));
  float tone = W.tone;
  vec3 c = mix(vec3(0.120, 0.052, 0.022), vec3(0.200, 0.098, 0.042), clamp(tone / 0.18, 0.0, 1.0));
  c = mix(c, vec3(0.300, 0.165, 0.076), clamp((tone - 0.18) / 0.37, 0.0, 1.0));
  c = mix(c, vec3(0.420, 0.255, 0.125), clamp((tone - 0.55) / 0.33, 0.0, 1.0));
  c = mix(c, vec3(0.56, 0.38, 0.21), clamp((tone - 0.88) / 0.12, 0.0, 1.0));
  float beaten = noise2(W.rest, vec3(9.0), 0.23480);
  float hem = mr(W.edge, 0.0015, 0.0040, 1.0, 0.0);
  vec3 c2 = c * mix(vec3(1.0), vec3(0.52, 0.36, 0.24), mr(beaten, 0.42, 0.72, 0.0, 0.62));
  c2 = mix(c2, vec3(0.86, 0.62, 0.36), 0.6 * hem);
  float folds = 6.2832 * vAt.x / 0.021, seen = 1.0 - smoothstep(0.8, 2.4, fwidth(folds));
  vec3 k = bumped(n, sin(folds) * 0.00022 * seen + beaten * 0.0030);
  if (dot(k, v) < 0.02) k = n;
  Surface S = Surface(c2, 0.92, mr(beaten, 0.35, 0.70, 0.26, 0.50), 0.0, 0.0, vec3(0.0));
  float open = vPaint.w;
  vec3 front = lit(S, k, alongSheet(n), v, open);
  // the light that comes from behind
  float nl = dot(-n, uSunDir);
  vec3 through = ambient(-n, open);
  if (nl > 0.0) through += uSunE * nl * craftSun(vWorld, -n);
  vec3 light = mix(front, mix(c, vec3(0.95, 0.50, 0.17), 0.55) / PI * through, 0.36);
  vec3 sand = SAND / PI * ambient(n, open);
  if (nl < 0.0) sand -= SAND / PI * uSunE * nl * craftSun(vWorld, n);
  gN = n;
  gl_FragColor = finished(mix(light, sand, 0.75 * W.lying));      // the open weave lets a sixth of the background through: see the blending
}`;

const glassPars = /* glsl */ `
${surfacePars}
uniform float uLens;           // slot of the clear glass of the lamps
// share of the pane hidden by dust
float filmOf(Weather W, float dusty) {
  float rim = mr(W.edge, 0.004, 0.125, 1.0, 0.0) * mr(W.fleck, 0.30, 0.66, 0.25, 1.0);
  float film = rim * 0.30 + mr(W.streak, 0.50, 0.78, 0.0, 0.07) + mr(W.cloud, 0.45, 0.75, 0.006, 0.030);
  return clamp((film + W.lying * mr(W.up, -0.2, 0.9, 0.35, 0.95)) * dusty, 0.0, 1.0);
}
float mirrorShare(float c) {                             // dielectric, 1.62
  float g = sqrt(1.62 * 1.62 - 1.0 + c * c), a = (g - c) / (g + c), b = (c * (g + c) - 1.0) / (c * (g - c) + 1.0);
  return 0.5 * a * a * (1.0 + b * b);
}`;

/** Panes, first what they let through ... */
export const glassTintFragment = /* glsl */ `
${glassPars}
void main() {
  bool lens = abs(float(vSlot) - uLens) < 0.5;
  face(false);
  Weather W = weather(0.0);
  vec3 n = gN, v = normalize(cameraPosition - vWorld);
  vec3 tint = lens ? vec3(0.96, 0.92, 0.84) : vec3(0.50, 0.345, 0.190);
  vec3 c = mix(0.88 * tint, min(1.08 * tint, 1.0), W.tone);
  c *= mix(vec3(1.0), vec3(0.42, 0.33, 0.24), mr(W.up, 0.35, 1.0, 0.0, lens ? 0.0 : 0.6));
  float pass = (1.0 - mirrorShare(max(dot(n, v), 0.02))) * (1.0 - filmOf(W, lens ? 0.6 : 1.0));
  gl_FragColor = vec4(c * pass, 1.0);
}`;
/** ... then what they send back: the world around, dust, the light of the eyes. */
export const glassShineFragment = /* glsl */ `
${glassPars}
float hash1(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 seed(vec3 c) { return 0.5 + 0.55 * (vec3(hash1(c), hash1(c + 71.3), hash1(c + 137.9)) - 0.5); }
// distance to the border of the nearest cell, as in the eye of an insect
float cells(vec3 p) {
  vec3 i = floor(p), f = p - i, near_ = vec3(0.0);
  float best = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 c = vec3(x, y, z), d = c + seed(i + c) - f;
    float l = dot(d, d);
    if (l < best) { best = l; near_ = d; }
  }
  best = 9.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 c = vec3(x, y, z), d = c + seed(i + c) - f, e = d - near_;
    if (dot(e, e) > 1e-4) best = min(best, dot(0.5 * (near_ + d), normalize(e)));
  }
  return best;
}
void main() {
  bool lens = abs(float(vSlot) - uLens) < 0.5;
  face(false);
  Weather W = weather(0.0);
  vec3 n = gN, v = normalize(cameraPosition - vWorld);
  float nv = max(dot(n, v), 0.02), film = filmOf(W, lens ? 0.6 : 1.0), open = vPaint.w;
  float mirror = mirrorShare(nv);
  vec3 r = reflect(-v, n);
  float sun = craftSun(vWorld, n), nl = dot(n, uSunDir);
  vec3 light = mix(KIN / PI * skyIrradiance(r), around(r, 0.0006) * underfoot(r, 0.0), sight(r)) * mirror;
  // the sun in the pane: its disc, spread by a surface that is not quite flat
  float away = length(cross(r, uSunDir)) + (dot(r, uSunDir) < 0.0 ? 2.0 : 0.0);
  light += uSunE * sun * mirror * exp(-away * away / 0.00016) / (PI * 0.00016);
  vec3 dust = 0.55 * ambient(n, open) + 0.45 * ambient(-n, open) + uSunE * sun * (nl > 0.0 ? 0.55 * nl : -0.45 * nl);
  light = light * (1.0 - film) + SAND / PI * dust * film;
  if (!lens && vLit > 0.0) {
    float k = mr(cells(W.rest * 15.0), 0.02, 0.16, 0.30, 1.0) * mr(W.edge, 0.0, 0.10, 0.25, 1.0) * mr(W.rest.z, -0.55, -0.32, 0.06, 1.0);
    light += vec3(1.0, 0.33, 0.040) * k * vLit * 4.5;
  }
  gl_FragColor = vec4(clamp(light * exp(-distance(cameraPosition, vWorld) / uVisibility), 0.0, 6e4), 0.0);
}`;

const plumePars = /* glsl */ `
${surfacePars}
${flamePars}
uniform float uFlow;           // how far the gas has streamed
// how much gas the look goes through
float gas(out vec3 tint) {
  vec3 rest = vec3(vRest.x, -vRest.z, vRest.y);
  gDx = dFdx(rest) * uSharp;
  gDy = dFdy(rest) * uSharp;
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  float x = clamp(vAt.x, 0.0, 1.0), core = vAt.y;
  float deep = pow(clamp(abs(dot(n, v)), 0.0, 1.0), 1.8);
  float turbulence = noise2(rest - vec3(0.0, uFlow / 1.6, 0.0), vec3(6.0, 1.6, 6.0), 0.23850);
  float fade = pow(1.0 - x, mix(2.2, 1.5, core));
  float diamond = pow(0.5 + 0.5 * cos(x * 6.2832 * 7.5 * sqrt(max(flameOf(vLit), 1.0))), 2.0) * core;
  vec3 sheath = mix(mix(vec3(1.0, 0.42, 0.030), vec3(1.0, 0.27, 0.010), clamp(x / 0.35, 0.0, 1.0)), vec3(0.80, 0.110, 0.002), clamp((x - 0.35) / 0.65, 0.0, 1.0));
  vec3 inner = mix(mix(vec3(1.0, 0.80, 0.34), vec3(1.0, 0.54, 0.09), clamp(x / 0.6, 0.0, 1.0)), vec3(1.0, 0.32, 0.02), clamp((x - 0.6) / 0.4, 0.0, 1.0));
  tint = mix(sheath, inner, core);
  return deep * fade * mr(turbulence, 0.30, 0.72, 0.45, 1.15) * (mix(0.34, 0.55, core) + 0.9 * diamond);
}`;
/** The exhaust: what is behind it is seen through amber gas ... */
export const plumeTintFragment = /* glsl */ `
${plumePars}
void main() {
  vec3 tint;
  float d = gas(tint);
  gl_FragColor = vec4(mix(vec3(1.0), vec3(0.62, 0.22, 0.035), clamp(d * 2.0 * pow(max(vLit, 0.0), 0.6), 0.0, 1.0)), 1.0);
}`;
/** ... and it shines, with the diamonds of a gas that leaves faster than sound. */
export const plumeShineFragment = /* glsl */ `
${plumePars}
uniform float uFlame;
void main() {
  vec3 tint;
  float d = gas(tint);
  gl_FragColor = vec4(clamp(tint * d * pow(max(vLit, 0.0), 1.4) * uFlame, 0.0, 6e4), 0.0);
}`;

/** Wings that beat too fast to be seen: one moment of the beat per instance, each a light veil. */
export const blurVertex = /* glsl */ `
${skinPars}
attribute float moment;        // row of the bones at that moment; the opening of the leaves is kept in the place of the hull
uniform vec4 uUv;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vRest;
varying vec3 vRestN;
varying vec2 vAt;
varying vec4 vPaint;
varying vec4 vSight;
flat varying int vSlot;
flat varying float vLit;
uniform float uLeaf;
void main() {
  vec3 p = position * uReach, n = direction(_turn), s = vec3(0.0);
  vAt = uUv.xy + uv * uUv.zw;
  vPaint = _paint;
  vSlot = int(_part.y + 0.5);
  vRest = p;
  vRestN = n;
  vSight = vec4(0.0);
  vLit = 0.0;
  int row = int(moment + 0.5), b = int(_part.x + 0.5);
  if (abs(_part.y - uLeaf) < 0.5) p.y -= sin(0.5585 * texelFetch(uBones, ivec2(0, row), 0)[(b - 9) / 8]) * vAt.y;
  follow(row, p, n, s);
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz;
  vNormalW = mat3(modelMatrix) * n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const blurFragment = /* glsl */ `
${surfacePars}
${behindPars}
uniform float uWeight;
uniform float uLeaf;
uniform vec4 uKit[112];
void main() {
  bool leaf = abs(float(vSlot) - uLeaf) < 0.5;
  if (!leaf && !gl_FrontFacing) discard;                 // what is solid hides what is behind it once, not twice
  float dist = distance(cameraPosition, vWorld);
  float clear = smoothstep(-0.03, 0.15, behind() - dist);
  if (clear <= 0.0) discard;
  face(true);
  vec3 n = gN, v = (cameraPosition - vWorld) / dist;
  vec3 c = uKit[4 * vSlot + 1].rgb;
  float metal = uKit[4 * vSlot].z, rough = uKit[4 * vSlot].y, cover = 1.0, through = 0.0;
  if (leaf) {
    if (dot(n, v) < 0.0) n = -n;
    c = mix(vec3(0.200, 0.098, 0.042), vec3(0.420, 0.255, 0.125), vPaint.x);
    metal = 0.92; rough = 0.40; cover = 0.83; through = 0.36;
  } else if (uKit[4 * vSlot].x < 0.5) c = vec3(0.150, 0.125, 0.100);
  float a = rough * rough, nv = max(dot(n, v), 0.05), nl = dot(n, uSunDir), sun = duneShadow(vWorld);
  vec3 f0 = mix(vec3(0.04), c, metal), diffuse = c * (1.0 - metal);
  vec2 ab = lobe(rough, nv);
  vec3 light = around(reflect(-v, n), a) * (f0 * ab.x + ab.y) + diffuse / PI * skyIrradiance(n);
  if (nl > 0.0) {
    vec3 h = normalize(uSunDir + v);
    float nh = dot(n, h), d = a * a / (PI * pow(nh * nh * (a * a - 1.0) + 1.0, 2.0));
    light += uSunE * sun * nl * (diffuse / PI + d * 0.25 / max(nl * nv, 0.05) * schlick(f0, max(dot(v, h), 0.0)) * min(nl * nv * 4.0, 1.0));
  }
  if (leaf) light = mix(light, mix(c, vec3(0.95, 0.50, 0.17), 0.55) / PI * (skyIrradiance(-n) + uSunE * sun * max(-nl, 0.0)), through);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 200.0), 1.0) * (cover * clear * uWeight);
}`;
