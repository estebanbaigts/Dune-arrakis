import { lightPars, noisePars } from './light.glsl';

/** Where a point of the skin is: the mouth as open as it stands, the bones where they are. */
const placed = /* glsl */ `
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>
  #include <skinning_vertex>
  vec4 world = modelMatrix * vec4(transformed, 1.0);`;

const placedPars = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
#include <morphtarget_pars_vertex>`;

export const wormVertex = /* glsl */ `
${placedPars}
uniform float uSince[BONES];   // seconds since each joint came out of the sand
uniform mat4 uRest;            // where a point is at rest, metres: to its left, towards its back, towards its head
varying vec3 vRest;
varying vec3 vWorld;
varying vec3 vNormalW;
varying float vSince;
attribute vec4 tangent;
varying vec3 vTangentW;
varying vec3 vBitangentW;
varying vec2 vAt;
void main() {
${placed}
  vRest = (uRest * vec4(position, 1.0)).xyz;
  vWorld = world.xyz;
  mat3 turned = mat3(modelMatrix);
  vNormalW = normalize(turned * objectNormal);
  ivec4 joint = ivec4(skinIndex);
  vSince = dot(skinWeight, vec4(uSince[joint.x], uSince[joint.y], uSince[joint.z], uSince[joint.w]));
  vTangentW = normalize(turned * (skinMatrix * vec4(tangent.xyz, 0.0)).xyz);
  vBitangentW = cross(vNormalW, vTangentW) * tangent.w;
  vAt = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const wormCastVertex = /* glsl */ `
${placedPars}
void main() {
${placed}
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const skinPars = /* glsl */ `
${lightPars}
uniform samplerCube uMirror;   // the open desert all around, sharper to blurrier
uniform float uSharp;          // the finished pixel is that much smaller than the one drawn
uniform highp sampler2DShadow uWormShadow;
uniform mat4 uWormMatrix;
uniform vec4 uWormSoft;
varying vec3 vWorld;
varying vec3 vNormalW;

// Karis: scale and offset of the reflection at normal incidence
vec2 lobe(float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
// what the sun sends back in a glint: GGX, light and masking included. spread: how much the surface turns within a pixel
float glint(vec3 n, vec3 v, float nl, float nv, float rough, float f0, float spread) {
  vec3 h = normalize(uSunDir + v);
  float a2 = pow(rough, 4.0) + spread, nh = max(dot(n, h), 0.0), k = 1.0 - max(dot(v, h), 0.0), k2 = k * k;
  float d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  float g = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  return d * g * (f0 + (1.0 - f0) * k2 * k2 * k) * nl;
}
// the desert and the sky as a facet of that roughness sees them
vec3 around(vec3 d, float rough) {
  float a = rough * rough, plain = smoothstep(0.24, 0.62, a);
  vec3 c = plain < 1.0 ? textureLod(uMirror, d, clamp(log2(max(a * 170.0, 1.0)), 0.0, 5.0)).rgb : vec3(0.0);
  return plain > 0.0 ? mix(c, skyIrradiance(d) / PI, plain) : c;
}
float wormSun(vec3 n) {
  float s = duneShadow(vWorld);
  return s > 0.0 ? s * shadowOf(uWormShadow, uWormMatrix, uWormSoft, 0.0, vWorld, n) : 0.0;
}`;

/** The hide of the rings and of the head (HEAD): docs/MATERIALS.md of the branch blender, "Sandworm". */
export const wormHideFragment = /* glsl */ `
${skinPars}
uniform sampler2D uColour;     // colour; how much sand this place keeps
uniform sampler2D uRelief;     // normals
uniform sampler2D uSkin;       // open air seen, roughness, how high the ring in front stands
#ifdef HEAD
uniform sampler2D uEmbers;
#endif
uniform sampler2D uNoise;
uniform float uTime;
uniform sampler2D uFace;       // bare rock: how it slopes, two ways; open air seen; height
uniform float uFaceTile;       // metres
uniform float uFaceRange;
uniform sampler2D uGrain;
const vec3 SAND = vec3(0.60, 0.43, 0.26), CREVICE = vec3(0.016, 0.010, 0.0075);
const float ROUND = 225.0;     // from its axis to its hide, metres
const float WIDE = 4.3;        // the same rock a second time, that much larger
varying float vSince;
varying vec3 vTangentW;
varying vec3 vBitangentW;
varying vec2 vAt;
varying vec3 vRest;

vec2 hash22(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
// a hide that dried: how far the nearest crack is, for plates about one unit wide
float cracks(vec2 p) {
  vec2 i = floor(p), f = p - i, to = vec2(0.0);
  float least = 8.0, edge = 8.0;
  for (int k = 0; k < 9; k++) {
    vec2 c = vec2(float(k % 3), float(k / 3)) - 1.0, r = c + hash22(i + c) - f;
    float d = dot(r, r);
    if (d < least) { least = d; to = r; }
  }
  for (int k = 0; k < 9; k++) {
    vec2 c = vec2(float(k % 3), float(k / 3)) - 1.0, r = c + hash22(i + c) - f, d = r - to;
    if (dot(d, d) > 1e-4) edge = min(edge, dot(0.5 * (to + r), normalize(d)));
  }
  return edge;
}
// how high the rock stands towards the sun, seen from there: what hides it from a hollow
float skyline(vec2 at, vec2 to, float h, float deep, float lod) {
  float top = -1.0, r = 0.03;
  for (int i = 0; i < 6; i++) {
    top = max(top, (textureLod(uFace, at + to * r, max(lod, float(i) - 0.5)).a - h) * deep / r);
    r *= 2.1;
  }
  return top;
}
void main() {
  float sharper = log2(max(uSharp, 0.25));
  vec4 colour = texture2D(uColour, vAt, sharper), skin = texture2D(uSkin, vAt, sharper);
  vec3 up_ = normalize(vNormalW), along = normalize(vBitangentW);
  vec3 m = texture2D(uRelief, vAt, sharper).xyz * 2.0 - 1.0;
  vec3 n = normalize(normalize(vTangentW) * m.x + along * m.y + up_ * m.z);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;

  // ---- what the pictures of Blender are too coarse for, seen from close by: weathered slate, cracks, laid around it at rest
  vec3 right = cross(up_, along);
  vec2 q = vec2(atan(-vRest.x, vRest.y) * ROUND, -vRest.z - length(vRest.xy)), qx = dFdx(q) * uSharp, qy = dFdy(q) * uSharp;
  float footprint = max(length(qx), length(qy)), fine = 1.0 - smoothstep(0.12, 0.7, footprint), rock = 0.5, crack = 0.0, shade = 1.0;
  float airy = 1.0;
  if (fine > 0.0) {
    float k = 1.0 / uFaceTile, kw = k / WIDE;
    vec4 a = textureGrad(uFace, q * k, qx * k, qy * k), b = textureGrad(uFace, q * kw + 0.37, qx * kw, qy * kw);
    vec2 slope = 0.75 * a.xy + 0.5 * b.xy;
    vec3 g = right * slope.x - along * slope.y;
    n = normalize(n - fine * (g - n * dot(g, n)));
    rock = mix(0.5, 0.6 * a.a + 0.4 * b.a, fine);
    airy = mix(1.0, a.b * mix(1.0, b.b, 0.5), fine);
    float near_ = 1.0 - smoothstep(0.02, 0.09, footprint);
    if (near_ > 0.0) {
      vec2 bent = q + 0.5 * vec2(a.a - 0.5, b.a - 0.5);
      float large = cracks(bent / vec2(2.1, 1.5)), small = cracks(bent / 0.46 + 7.0), soft = 2.0 * footprint;
      crack = near_ * max(1.0 - smoothstep(0.015, 0.05 + soft, large), 0.75 * (1.0 - smoothstep(0.02, 0.09 + soft / 0.46, small)));
      airy *= 1.0 - 0.7 * crack;
      // the sun low along it: each rise throws its shadow
      vec2 to = vec2(dot(uSunDir, right), dot(uSunDir, along));
      float flat_ = max(length(to), 1e-3), h = skyline(q * k, to / flat_ * k, a.a, uFaceRange * 0.75, log2(max(footprint * k * 1024.0, 1.0)));
      shade = mix(1.0, smoothstep(h - 0.12, h + 0.12, dot(uSunDir, up_) / flat_), near_);
    }
  }
  if (dot(n, v) < 0.0) n = normalize(n - 1.02 * v * dot(n, v));

  // sand lies on whatever looks up, now that it stands as it does
  float keeps = colour.a * 1.5 - 0.5 + 1.3 * fine * (0.5 - rock) + 0.5 * crack, up = n.y;
  float lies = clamp((keeps + up - 0.25) / 0.73, 0.0, 1.0), there = clamp((keeps - 0.25) / 0.73, 0.0, 1.0);
  float sandy = 0.95 * max(max(lies - there, 0.0) / max(1.0 - 0.95 * there, 0.05), 0.29 * clamp(up, 0.0, 1.0));
#ifdef HEAD
  // little of it holds on the gums: they are wet, and that is how one knows them from the scutes
  float raw = 1.0 - smoothstep(0.50, 0.68, skin.g);
  sandy *= 1.0 - 0.7 * raw;
  lies *= 1.0 - 0.7 * raw;
#endif
  // and runs down its sides for as long as there is some left up there
  if (vSince < 24.0 && vSince >= 0.0 && dist < 5000.0) {
    float down = (vWorld.y + 46.0 * uTime) / 420.0, side = up_.x * up_.x / max(up_.x * up_.x + up_.z * up_.z, 1e-3);
    float run = mix(texture2D(uNoise, vec2(vWorld.x / 84.0, down)).b, texture2D(uNoise, vec2(vWorld.z / 84.0, down)).b, smoothstep(0.35, 0.65, side));
    float left = exp(-vSince / 8.0) * (1.0 - smoothstep(18.0, 24.0, vSince));
    float film = smoothstep(0.78 - 0.55 * left, 0.98 - 0.55 * left, run + 0.12 * (1.0 - skin.r)) * smoothstep(-0.5, 0.0, up_.y) * min(2.5 * left, 1.0);
    sandy = max(sandy, 0.9 * film);
    n = normalize(mix(n, up_, 0.6 * film));
    lies = max(lies, film);
  }
  vec3 slate = mix(colour.rgb * mix(1.0, 0.45 + 1.1 * rock, fine), CREVICE, 0.8 * crack);
  vec3 rho = mix(slate, SAND * mix(1.0, 0.8 + 0.4 * rock, fine), sandy);
  float rough = mix(skin.g, 0.95, lies);

  // ---- light. The rings take the sun from one another: the bitangent runs towards the tail
  // close to them, the eye finds its way into the gaps between the rings: what the lit hide sends in there
  float open = mix(skin.r, 1.0, 0.13 * fine) * airy, nv = max(dot(n, v), 0.02), nl = dot(n, uSunDir), sun = 0.0;
  if (nl > 0.0) {
    float facing = dot(up_, uSunDir), ahead = -dot(along, uSunDir), high = skin.b / max(1.0 - skin.b, 0.05);
    sun = smoothstep(-0.03, 0.06, facing - high * max(ahead, 0.0)) * mix(1.0, clamp(facing + 2.0 * open * open - 1.0, 0.0, 1.0), 0.8);
    sun *= shade;
    if (sun > 0.0) sun *= wormSun(up_);
  }
  const float F0 = 0.02;
  vec2 ab = lobe(rough, nv);
  // where little of the sky is seen, the light comes back from the hide itself and takes its colour (Jimenez 2016)
  vec3 lit = max(vec3(open), ((open * (2.0404 * rho - 0.3324) + (0.6417 - 4.7951 * rho)) * open + 2.7552 * rho + 0.6903) * open);
  vec3 light = rho / PI * skyIrradiance(n) * lit + around(reflect(-v, n), rough) * (F0 * ab.x + ab.y) * open;
  if (sun > 0.0) light += uSunE * sun * (rho / PI * nl + glint(n, v, nl, nv, rough, F0, 0.0));
#ifdef HEAD
  light += texture2D(uEmbers, vAt).rgb * vec3(1.0, 0.2, 0.035) * 0.55;
#endif
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;

/** One tooth after the other: planted where the file says, the mouth as open as it stands, carried by the joints of that place. */
export const wormCrystalVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
attribute vec4 aRoot0;         // where it is planted, and its length: the mouth wide open, half open, shut
attribute vec4 aRoot1;
attribute vec4 aRoot2;
attribute vec4 aTurn0;         // how it is turned then
attribute vec4 aTurn1;
attribute vec4 aTurn2;
attribute vec4 aOwn;           // a number of its own; where it broke, and how much that face slants
attribute vec4 aAir0;          // how much of the open air its round face sees, from the foot to the point; its hollow face
attribute vec4 aAir1;
uniform float uGape[2];        // how much of the mouth half open, of the mouth shut
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vBlade;           // where on it, for a blade one unit long
varying vec2 vAt;              // from one edge to the other, -1..1; from its foot to its point, 0..1
varying float vAir;
varying float vOver;           // above where it broke
flat varying vec3 vAcross;     // its own axes: from edge to edge, towards its round face, up
flat varying vec3 vRound;
flat varying vec3 vUp;
flat varying vec3 vOwn;        // its number, its length in metres, how much its broken face slants
vec4 now(vec4 wide, vec4 half_, vec4 shut) { return wide * (1.0 - uGape[0] - uGape[1]) + half_ * uGape[0] + shut * uGape[1]; }
void main() {
  vec4 planted = now(aRoot0, aRoot1, aRoot2), q = normalize(now(aTurn0, aTurn1, aTurn2));
  vec3 s = 2.0 * q.xyz * q.w, d = 2.0 * q.xyz * q.xyz, m = 2.0 * q.xyz * q.yzx;
  mat3 axes = mat3(1.0 - d.y - d.z, m.x + s.z, m.z - s.y, m.x - s.z, 1.0 - d.x - d.z, m.y + s.x, m.z + s.y, m.y - s.x, 1.0 - d.x - d.y);
  float top = aOwn.y + aOwn.z * position.x;
  vec3 p = vec3(position.xy, min(position.z, top));
  vOver = position.z - top;
  vec3 objectNormal = axes * normal, transformed = planted.xyz + planted.w * (axes * p);
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vec4 world = modelMatrix * vec4(transformed, 1.0);
  mat3 turned = mat3(modelMatrix) * mat3(skinMatrix);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * objectNormal);
  vec3 up = turned * axes[2];
  float metres = length(up);
  vAcross = normalize(turned * axes[0]);
  vRound = normalize(turned * axes[1]);
  vUp = up / metres;
  vOwn = vec3(aOwn.x, planted.w * metres, aOwn.z);
  vBlade = p;
  vAt = uv;
  vec4 air = normal.y > 0.0 ? aAir0 : aAir1;
  float t = uv.y * 3.0;
  vAir = t < 1.0 ? mix(air.x, air.y, t) : t < 2.0 ? mix(air.y, air.z, t - 1.0) : mix(air.z, air.w, t - 2.0);
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/**
 * The teeth: milky quartz, amber at the root, knapped like a flint (worm_shader.crystal of the branch blender). Light
 * bends as it goes in, and again as it comes out: through them one sees the desert, or the dark of its throat.
 */
export const wormCrystalFragment = /* glsl */ `
${skinPars}
${noisePars}
uniform vec4 uMaw;             // the middle of its lips, how wide they are, metres
uniform vec3 uMawAxis;         // the way its mouth looks
uniform float uGape[2];
varying vec3 vBlade;
varying vec2 vAt;
varying float vAir;
varying float vOver;
flat varying vec3 vAcross;
flat varying vec3 vRound;
flat varying vec3 vUp;
flat varying vec3 vOwn;
const float IOR = 1.55, F0 = 0.0465;
const float CHIP = 8.7;        // how wide a chip is, metres; how much it turns the surface
const float KNAPPED = 0.085;

// away from the middle of the nearest chip, one unit long; how far the edge between two of them is, for chips one unit wide
vec4 chips(vec3 p) {
  vec3 i = floor(p - 0.5), f = p - i, to = vec3(0.0);
  vec2 d = vec2(8.0);
  for (int k = 0; k < 8; k++) {
    vec3 c = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)), h = i + c;
    vec3 r = f - c - 0.5 - 0.8 * (vec3(hash13(h), hash13(h + 19.7), hash13(h + 47.3)) - 0.5);
    float q = dot(r, r);
    if (q < d.x) { d = vec2(q, d.x); to = r; } else d.y = min(d.y, q);
  }
  d = sqrt(d);
  return vec4(to / max(d.x, 0.12), d.y - d.x);
}
// does one see the desert from there, that way, 1, or the inside of its mouth, 0?
float outside(vec3 p, vec3 d, float rough) {
  float along = dot(uMaw.xyz - p, uMawAxis), t = along / (dot(d, uMawAxis) + 1e-4);
  if (t < 0.0) return along < 0.0 ? 1.0 : 0.0;
  float wide = 0.10 + 0.9 * rough;
  float through = 1.0 - smoothstep(1.0 - wide, 1.0 + wide, length(p + t * d - uMaw.xyz) / uMaw.w);
  return along < 0.0 ? 1.0 - through : through;
}
// flesh and crystal behind it, in what little light goes down there
vec3 inside(vec3 p, vec3 d, vec3 falls) {
  float deep = max(dot(uMaw.xyz - p, uMawAxis), 0.0);
  return vec3(0.21, 0.115, 0.07) * falls * exp(-deep / 190.0) * mix(0.62, 0.05, smoothstep(-0.5, 0.9, -dot(d, uMawAxis)));
}
void main() {
  float own = vOwn.x, metres = vOwn.y, t = vAt.y;
  vec3 n = normalize(vNormalW), toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  mat3 axes = mat3(vAcross, vRound, vUp);
  if (vOver > 0.0) n = normalize(axes * vec3(-vOwn.z, 0.0, 1.0));

  // ---- what it is made of there: its place on it does not move
  vec3 rest = vBlade * metres + own * 970.0, long_ = rest * vec3(1.0, 1.0, 0.45);
  float footprint = dist * 0.0009;                       // metres in a pixel, about
  float veil = 0.5 + 0.95 * (vnoise(long_ * 0.26) * 0.52 + vnoise(long_ * 0.53 + 7.0) * 0.29 + vnoise(long_ * 1.07 + 3.0) * 0.19 - 0.5);
  float at = t + 0.55 * (veil - 0.5) + 0.30 * (own - 0.5);
  vec3 tint = mix(vec3(0.15, 0.058, 0.022), vec3(0.60, 0.42, 0.25), clamp((at - 0.02) / 0.48, 0.0, 1.0));
  tint = mix(tint, vec3(0.80, 0.71, 0.57), clamp((at - 0.35) / 0.60, 0.0, 1.0));
  float clear = mix(0.15, 0.82, clamp((at - 0.05) / 0.75, 0.0, 1.0));
  float rough = mix(0.05, 0.24, clamp((veil - 0.35) / 0.40, 0.0, 1.0));
  // its chips, for as long as a pixel is finer than they are
  float fine = 1.0 - smoothstep(0.12, 0.45, footprint / CHIP);
  if (fine > 0.0) {
    vec4 chip = chips(long_ / CHIP);
    vec3 lean = axes * (chip.xyz * vec3(1.0, 1.0, 0.45));
    n = normalize(n - KNAPPED * fine * (lean - n * dot(lean, n)));
    float crack = (1.0 - smoothstep(0.0, 0.02 + footprint / CHIP, chip.w)) * smoothstep(0.52, 0.66, vnoise(long_ * 0.08 + 31.0)) * fine;
    tint = mix(tint, vec3(0.16, 0.070, 0.028), 0.35 * crack);
  }
  rough = sqrt(rough * rough + 0.02 * (1.0 - fine));
  if (dot(n, v) < 0.0) n = normalize(n - 1.02 * v * dot(n, v));

  vec3 nx = dFdx(n), ny = dFdy(n);
  float spread = min(0.3 * (dot(nx, nx) + dot(ny, ny)), 0.12) + 2e-4;

  // ---- the light around it: the mouth takes a part of it, all of it when it is shut
  float nv = max(dot(n, v), 0.02), nl = dot(n, uSunDir), open = 1.0 - 0.55 * uGape[0] - 0.985 * uGape[1], air = vAir * open;
  vec3 falls = skyIrradiance(uMawAxis) / PI * open;
  float lit = max(dot(uMawAxis, uSunDir), 0.0);
  vec3 within = falls + uSunE * 0.30 * lit * open / PI;
  vec3 light = tint * (1.0 - clear) * mix(within * 0.35, skyIrradiance(normalize(n + 0.6 * uMawAxis)) / PI, air);

  // ---- what it mirrors
  vec3 r = reflect(-v, n);
  float seen = outside(vWorld, r, rough) * mix(0.35, 1.0, sqrt(air));
  vec2 ab = lobe(rough, nv);
  float mirror = F0 * ab.x + ab.y;
  light += mix(inside(vWorld, r, within), around(r, rough), seen) * mirror;

  // ---- what is behind it: in through this face, out through the other
  vec3 d1 = refract(-v, n, 1.0 / IOR), e = vec3(dot(d1, vAcross), dot(d1, vRound), dot(d1, vUp)), m = vec3(dot(n, vAcross), dot(n, vRound), dot(n, vUp));
  float wide = 0.1 * pow(max(1.0 - pow(t, 1.6), 0.0), 0.8) * (1.0 + 0.45 * exp(-9.0 * t)) + 0.0012, thick = wide * (0.66 - 0.24 * t);
  float bulge = pow(max(1.0 - vAt.x * vAt.x, 0.0), 0.62);
  float path = min(2.0 * thick * bulge / max(abs(e.y), 0.08), (wide - vAt.x * wide * sign(e.x)) / max(abs(e.x), 0.08));
  float s2 = clamp(vAt.x + e.x * path / wide, -0.97, 0.97);
  vec3 back = normalize(vec3(1.05 * s2 * thick / (wide * pow(1.0 - s2 * s2, 0.38)), sign(e.y), 0.22));
  vec3 nb = axes * back, d2 = refract(d1, -nb, IOR);
  float held = 0.0;
  if (dot(d2, d2) < 0.5) { d2 = reflect(d1, -nb); held = 1.0; }          // it cannot come out there: it goes on inside
  float blur = rough + 0.06 + 0.10 * held, through = outside(vWorld, d2, blur);
  vec3 behind_ = mix(inside(vWorld, d2, within), around(d2, blur), through * mix(0.35, 1.0, sqrt(air)));
  vec3 deepened = pow(tint, vec3(0.75 + 6.0 * path));                    // the more of it there is, the more amber
  light += deepened * clear * (1.0 - mirror) * behind_;

  // ---- the sun, on it and through it
  float sun = wormSun(nl > 0.0 ? n : -n);
  if (sun > 0.0) {
    float past = clamp((nl + 0.5) / 1.5, 0.0, 1.0);
    vec3 e_ = uSunE * sun;
    light += e_ * tint * (1.0 - clear) / PI * past * past;
    light += e_ * tint * tint * (0.10 + 0.25 * (1.0 - clear)) / PI * smoothstep(0.35, -0.7, nl);
    if (nl > 0.0) light += e_ * glint(n, v, nl, nv, rough, F0, spread);
    float k = 2.0 / (blur * blur) - 1.0;
    light += e_ * deepened * clear * 0.5 * (k + 1.0) / (2.0 * PI) * pow(max(dot(d2, uSunDir), 0.0), k) * (1.0 - mirror);
  }
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;

export const wormCastFragment = /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`;
