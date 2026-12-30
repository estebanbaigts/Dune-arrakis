import { reliefPars } from './company.glsl';
import { skinPars } from './skin.glsl';

/** What of it bends goes up with its foot: the shape `give` of Blender. */
const bent = /* glsl */ `
  #include <beginnormal_vertex>
  #include <morphnormal_vertex>
  #include <begin_vertex>
  #include <morphtarget_vertex>`;

/** A machine of the sand, part by part. MARK: painted over its metal. BARREL: some of it is the barrels of its guns, which slide back and redden. */
export const rideVertex = /* glsl */ `
#include <morphtarget_pars_vertex>
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;
#ifdef BARREL
uniform mat4 uTo;              // from the axes of this piece to those of the machine, and back
uniform mat3 uFrom;
uniform vec4 uBarrel;          // its axis: how far aside, how high; its reach around it; where it comes out of its sleeve, metres
uniform vec2 uMouth;           // how far ahead it ends, how far it slides, metres
uniform vec2 uBack;            // how far each has slid back, 0..1: on the left, on the right
varying float vRed;            // 0..1: how much of its fire it shows there
#endif
void main() {
  ${bent}
#ifdef BARREL
  vec3 there = (uTo * vec4(position, 1.0)).xyz;
  vRed = 0.0;
  if (there.z > uBarrel.w && length(vec2(abs(there.x) - uBarrel.x, there.y - uBarrel.y)) < uBarrel.z) {
    transformed += uFrom * vec3(0.0, 0.0, -uMouth.y * (there.x > 0.0 ? uBack.x : uBack.y));
    float end = uMouth.x - 0.06;
    vRed = smoothstep(uBarrel.w - 0.02, end, there.z) * (1.0 - 0.45 * smoothstep(end, uMouth.x, there.z));
  }
#endif
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vNormalW = mat3(modelMatrix) * objectNormal;
  vAt = uv;
  vec4 seen = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * seen;
#ifdef MARK
  // a lighter version of the metal under it must not cover it
  vec4 over = projectionMatrix * vec4(seen.xyz * (1.0 - max(0.012 / length(seen.xyz), 0.0008)), 1.0);
  gl_Position.z = over.z / over.w * gl_Position.w;
#endif
}`;

export const rideCastVertex = /* glsl */ `
#include <morphtarget_pars_vertex>
void main() {
  #include <begin_vertex>
  #include <morphtarget_vertex>
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}`;

/** Steel, glass and embers, as Blender painted them, in the light of the site. */
export const rideFragment = /* glsl */ `
/* how bright red iron is in the light of the site, next to that of Blender */
#define GLOWS 5.0
${skinPars}
uniform vec4 uGouffreAt;
uniform sampler2D uColour;
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of it, and of whoever rides it
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform highp sampler2DShadow uHullShadow;     // what the sun sees of one's own craft, beside which it waits
uniform mat4 uHullMatrix;
uniform vec4 uHullSoft;
uniform vec4 uHullAt;
uniform float uSole;           // how high the sand is under it, metres
varying vec2 vAt;
#ifndef MARK
uniform sampler2D uShine;      // open air seen, roughness, metal
uniform sampler2D uEmber;
uniform float uFire;           // how bright its embers are
#ifdef BARREL
uniform float uRed;            // 0..1: how hot its barrels are
varying float vRed;
#endif
${reliefPars}
#endif
void main() {
  vec3 away = vWorld - cameraPosition, v = -normalize(away), flat_ = normalize(vNormalW);
  if (!gl_FrontFacing) flat_ = -flat_;
  vec4 paint = texture2D(uColour, vAt);
#ifdef MARK
  // seen through where it is worn: a pixel in so many, never the same ones
  if (paint.a <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn)) discard;
  vec3 n = flat_, shine = vec3(1.0, 0.6, 0.0);
#else
  vec3 n = relief(flat_, away, vAt), shine = texture2D(uShine, vAt).rgb;
#endif
  vec3 rho = paint.rgb;
  // a relief finer than the pixels makes what shines duller
  vec3 dx = dFdx(n), dy = dFdy(n);
  float spread = min(0.35 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  // little comes from the sand it stands on, right above it
  float open = (0.1 + 0.9 * shine.r) * (1.0 - 0.7 * (0.5 - 0.5 * n.y) * (1.0 - smoothstep(0.0, 0.7, vWorld.y - uSole))), rough = clamp(shine.g, 0.1, 1.0), metal = shine.b, nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0);
  float bright = max(rho.r, max(rho.g, rho.b)), f0 = mix(0.04, bright, metal);
  vec3 body = rho * (1.0 - metal) / PI, tint = mix(vec3(1.0), rho / max(bright, 1e-3), metal);
  vec2 ab = lobe(rough, nv);
  vec3 light = body * skyIrradiance(n) * open + around(reflect(-v, n), rough) * tint * (f0 * ab.x + ab.y) * open;
  float sun = nl > 0.0 && dot(flat_, uSunDir) > -0.05 ? duneShadow(vWorld) : 0.0;
  if (sun > 0.0) sun *= stoneShadow(vWorld, flat_);
  if (sun > 0.0 && uGouffreAt.w > 0.0) sun *= shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_);
  if (sun > 0.0 && uHullAt.w > 0.0) {
    // no shadow of it falls farther than so far beside the way of the light
    vec3 off = vWorld - uHullAt.xyz;
    if (length(off - uSunDir * dot(off, uSunDir)) < uHullAt.w) sun *= shadowOf(uHullShadow, uHullMatrix, uHullSoft, 0.0, vWorld, flat_);
  }
  if (sun > 0.0) light += uSunE * sun * (body * nl + tint * glint(n, v, nl, nv, rough, f0, spread));
  if (uLampsLit > 0) light += lampsOn(vWorld, n) * (body + 0.12 * tint * f0) * shine.r;
#ifndef MARK
  light += texture2D(uEmber, vAt).rgb * uFire;
#ifdef BARREL
  float red = uRed * vRed;
  light += vec3(0.85, 0.04 + 0.1 * red, 0.004) * red * red * (0.35 + 1.3 * (rho.r + rho.g + rho.b)) * GLOWS;
#endif
#endif
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;
