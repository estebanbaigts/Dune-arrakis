import { behindPars } from './drift.glsl';
import { skinPars } from './worm.glsl';
import { lightPars } from './light.glsl';

/** Someone of Blender, moved by their own bones. Measured from the eye: they may be close, and kilometres from the middle of the desert. */
const posed = /* glsl */ `
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>`;

export const fremenVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
uniform float uLeast;          // how tall they are at least in the picture, share of its height for a metre of them
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;
#ifdef CLOTH
varying vec2 vOver;
#endif
void main() {
  ${posed}
  float away = length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
  transformed *= max(1.0, 2.0 * uLeast * away / projectionMatrix[1][1]);
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vNormalW = mat3(modelMatrix) * objectNormal;
  vAt = uv;
  vec4 seen = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * seen;
#ifdef CLOTH
  vOver = (projectionMatrix * vec4(seen.xyz * max(1.0 - CLOTH / length(seen.xyz), 0.5), 1.0)).zw;
#endif
}`;

export const fremenCastVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
void main() {
  ${posed}
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}`;
export const fremenCastFragment = /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`;

/** Cloth, hide, metal and skin, as Blender painted them, in the light of the site: docs/MATERIALS.md of the branch blender, "Fremen". */
export const fremenFragment = /* glsl */ `
${skinPars}
uniform vec4 uWormAt;
uniform sampler2D uColour;
uniform sampler2D uRelief;     // normals
uniform sampler2D uShine;      // open air seen, roughness, metal
uniform vec4 uDye;             // the colour of their cloak, and whether it is dyed at all
uniform float uGives;          // how much of the light the cloth gave back before
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of them
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
varying vec2 vAt;
#ifdef CLOTH
varying vec2 vOver;            // seen from outside, cloth is that much nearer than it is: no shoulder comes through it
#endif
// the relief says how the surface turns along the picture painted on it: which way that is, two pixels tell
vec3 relief(vec3 n, vec3 p, vec2 at) {
  vec3 px = dFdx(p), py = dFdy(p), t = texture2D(uRelief, at).xyz * 2.0 - 1.0;
  vec2 ax = dFdx(at), ay = dFdy(at);
  vec3 a = cross(py, n), b = cross(n, px), along = a * ax.x + b * ay.x, up = a * ax.y + b * ay.y;
  float size = max(dot(along, along), dot(up, up));
  if (size <= 0.0) return n;
  return normalize((along * t.x + up * t.y) * inversesqrt(size) + n * t.z);
}
void main() {
  vec3 away = vWorld - cameraPosition, v = -normalize(away), flat_ = normalize(vNormalW);
  if (!gl_FrontFacing) flat_ = -flat_;
  vec3 n = relief(flat_, away, vAt), rho = texture2D(uColour, vAt).rgb, shine = texture2D(uShine, vAt).rgb;
  // dyed, only the weave of the cloth is left of what it was
  rho = mix(rho, uDye.rgb * (dot(rho, vec3(0.2126, 0.7152, 0.0722)) / uGives), uDye.a);
  // a relief finer than the pixels makes what shines duller
  vec3 dx = dFdx(n), dy = dFdy(n);
  float spread = min(0.35 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  float open = 0.15 + 0.85 * shine.r, rough = clamp(shine.g, 0.12, 1.0), metal = shine.b, nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0);
  float bright = max(rho.r, max(rho.g, rho.b)), f0 = mix(0.04, bright, metal);
  vec3 body = rho * (1.0 - metal) / PI, tint = mix(vec3(1.0), rho / max(bright, 1e-3), metal);
  vec2 ab = lobe(rough, nv);
  vec3 light = body * skyIrradiance(n) * open + around(reflect(-v, n), rough) * tint * (f0 * ab.x + ab.y) * open;
  float sun = nl > 0.0 && dot(flat_, uSunDir) > -0.05 ? duneShadow(vWorld) : 0.0;
  if (sun > 0.0) sun *= stoneShadow(vWorld, flat_);
  if (sun > 0.0 && uWormAt.w > 0.0) sun *= shadowOf(uWormShadow, uWormMatrix, uWormSoft, 0.0, vWorld, flat_);
  vec3 lit = vWorld;
#ifdef CLOTH
  if (gl_FrontFacing) lit += uSunDir * CLOTH;            // nor does its shadow
#endif
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, lit, flat_);
  if (sun > 0.0) light += uSunE * sun * (body * nl + tint * glint(n, v, nl, nv, rough, f0, spread));
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
#ifdef CLOTH
  gl_FragDepth = gl_FrontFacing ? 0.5 + 0.5 * vOver.x / vOver.y : gl_FragCoord.z;
#endif
}`;

/** The shadow of someone else on the sand, or of their craft: a box along the way of the light, looked through from outside or inside. */
export const shadeVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vWorld = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

export const shadeFragment = /* glsl */ `
${lightPars}
${behindPars}
uniform sampler2D uFineSlopes;
varying vec3 vWorld;
uniform highp sampler2DShadow uCraftShadow;
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform vec4 uCraftAt;
// the same as sand.glsl.ts does for one's own craft; never sharper than a pixel
float sunAt(vec3 p, vec3 n, float least) {
  vec3 q = uCraftAt.xyz - p;
  float along = dot(q, uSunDir), blur = max(along - 0.094 * uCraftAt.w, 0.0) * uSunRadius, r = uCraftAt.w + blur;
  if (along < -r || dot(q, q) - along * along > r * r) return 1.0;
  return shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, max(blur, least), p, n);
}
// seen at a low angle, a pixel is a long strip of sand: the shadow of a staff is thinner than that, and would come and go
float sunOver(vec3 p, vec3 n, vec3 d, float pixel) {
  float down = dot(d, n), strip = pixel / max(abs(down), 0.04), s = 0.0;
  if (strip < 0.015) return sunAt(p, n, 0.5 * pixel);
  vec3 way = (d - n * down) * strip;
  for (int i = 0; i < 4; i++) s += sunAt(p + way * (0.25 * float(i) - 0.375), n, 0.5 * pixel);
  return 0.25 * s;
}
#ifdef CRAFT
uniform vec4 uCraftHull[6];
float openTo(vec3 p, vec3 n) {
  float hidden = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 d = uCraftHull[i].xyz - p;
    float l2 = max(dot(d, d), uCraftHull[i].w * uCraftHull[i].w * 1.05);
    hidden += max(dot(n, d), 0.0) / sqrt(l2) * uCraftHull[i].w * uCraftHull[i].w / l2;
  }
  return exp(-1.15 * hidden);
}
#elif defined MACHINE
// Blender measured how much of the sky the harvester hides from the sand around it, seen from above
uniform sampler2D uUnder;
uniform vec2 uUnderHalf;
uniform mat4 uHome;
float openTo(vec3 p, vec3 n) {
  vec2 at = (uHome * vec4(p, 1.0)).xz / uUnderHalf;
  return all(lessThan(abs(at), vec2(1.0))) ? 1.0 - texture2D(uUnder, 0.5 + 0.5 * at).a : 1.0;
}
#else
// someone: their cloak nearly touches the sand
float openTo(vec3 p, vec3 n) {
  vec3 q = p - uCraftAt.xyz + vec3(0.0, 0.9, 0.0);
  return 1.0 - 0.42 * exp(-7.0 * dot(q, q));
}
#endif
void main() {
  vec3 d = normalize(vWorld - cameraPosition);
  float wide = length(dFdy(d));                          // of a pixel, radians
  vec4 there = texelFetch(uBehind, min(ivec2(gl_FragCoord.xy * uVeilTexel * vec2(textureSize(uBehind, 0))), textureSize(uBehind, 0) - 1), 0);
  if (there.a < 0.0) discard;                            // what moves keeps its own light
  float dist = -1500.0 * log(max(1.0 - there.a, 1e-5));
  if (dist > 4000.0) discard;
  vec3 p = cameraPosition + d * dist;
  vec2 slope = texture2D(uFineSlopes, vec2(p.x, -p.z) / uErgExtent + 0.5).rg;
  vec3 n = normalize(vec3(-slope.x, 1.0, slope.y));
  float s = sunOver(p, n, d, wide * dist), open = openTo(p, n);
  if (s > 0.996 && open > 0.996) discard;
  vec3 sky = skyIrradiance(n), sun = uSunE * max(dot(n, uSunDir), 0.0) * sandShadow(p);
  vec3 left = mix(vec3(1.0), (sky * open + sun * s) / (sky + sun), exp(-dist / uVisibility));
  float dark = 1.0 - min(left.r, min(left.g, left.b));
  gl_FragColor = vec4(clamp(there.rgb, 0.0, 6e4) * (left - 1.0 + dark), dark);
}`;
