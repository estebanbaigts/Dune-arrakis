import { behindPars } from './drift.glsl';
import { skinPars } from './worm.glsl';
import { lightPars } from './light.glsl';

/** Someone else on foot: cloth, leather, a little skin. Measured from the eye: they may be close. */
export const figureVertex = /* glsl */ `
attribute vec4 aLook;          // its colour, how rough it is
uniform float uLeast;          // how tall they are at least in the picture, share of its height for a metre of them
uniform vec3 uFeet;            // where they stand
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vLook;
varying vec3 vCloth;
void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  world = uFeet + (world - uFeet) * max(1.0, 2.0 * uLeast * distance(cameraPosition, uFeet) / projectionMatrix[1][1]);
  vWorld = world;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vLook = aLook;
  vCloth = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

export const figureFragment = /* glsl */ `
${skinPars}
uniform sampler2D uGrain;
uniform vec3 uDye;             // of their cloak, to tell them from one another
varying vec4 vLook;
varying vec3 vCloth;
void main() {
  vec3 v = normalize(cameraPosition - vWorld), n = normalize(vNormalW), rho = vLook.rgb;
  if (!gl_FrontFacing) n = -n;
  // folds and the weave of the cloth, for as long as a pixel is finer than they are
  float away = distance(cameraPosition, vWorld), cloth = smoothstep(0.7, 0.8, vLook.a) * (1.0 - smoothstep(6.0, 30.0, away));
  vec2 at = vec2(atan(vCloth.x, vCloth.z) * 0.6, vCloth.y);
  float fold = texture2D(uGrain, at * vec2(0.9, 0.13)).r, weave = texture2D(uGrain, at * 5.0).r;
  rho *= mix(vec3(1.0), uDye, step(0.895, vLook.a));
  rho *= mix(1.0, 0.62 + 0.5 * fold + 0.28 * weave, cloth);
  float nv = max(dot(n, v), 0.02), nl = dot(n, uSunDir), sun = duneShadow(vWorld);
  vec2 ab = lobe(vLook.a, nv);
  // the sand around sends its light up, less of it under the cloak
  float open = 0.45 + 0.55 * smoothstep(-1.0, 0.6, n.y);
  vec3 light = rho / PI * skyIrradiance(n) * open + around(reflect(-v, n), vLook.a) * (0.03 * ab.x + ab.y) * open;
  // cloth lets a little of the sun through, and catches it at its edge
  float wrap = max((nl + 0.18) / 1.18, 0.0);
  if (sun > 0.0) light += uSunE * sun * (rho / PI * wrap + 0.012 * rho * pow(1.0 - nv, 3.0) * step(0.0, nl + 0.4) + glint(n, v, max(nl, 0.0), nv, vLook.a, 0.03, 0.02));
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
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
#ifdef CRAFT
uniform highp sampler2DShadow uCraftShadow;
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform vec4 uCraftAt;
uniform vec4 uCraftHull[6];
// the same as sand.glsl.ts does for one's own
float sunAt(vec3 p, vec3 n) {
  vec3 q = uCraftAt.xyz - p;
  float along = dot(q, uSunDir), blur = max(along - 1.5, 0.0) * uSunRadius, r = uCraftAt.w + blur;
  if (along < -r || dot(q, q) - along * along > r * r) return 1.0;
  return shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, blur, p, n);
}
float openTo(vec3 p, vec3 n) {
  float hidden = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 d = uCraftHull[i].xyz - p;
    float l2 = max(dot(d, d), uCraftHull[i].w * uCraftHull[i].w * 1.05);
    hidden += max(dot(n, d), 0.0) / sqrt(l2) * uCraftHull[i].w * uCraftHull[i].w / l2;
  }
  return exp(-1.15 * hidden);
}
#else
uniform vec4 uLimbs[8];        // four rods, one end after the other, and how thick they are there
// how much of the sun a rod hides from p
float hides(vec3 p, vec4 a, vec4 b) {
  vec3 u = b.xyz - a.xyz, w = a.xyz - p;
  float uu = dot(u, u), us = dot(u, uSunDir), uw = dot(u, w), sw = dot(uSunDir, w), den = max(uu - us * us, 1e-5);
  float k = clamp((us * sw - uw) / den, 0.0, 1.0);
  vec3 q = w + u * k;
  float t = dot(q, uSunDir), r = mix(a.w, b.w, k), soft = 0.012 + 1.4 * max(t, 0.0) * uSunRadius;
  return t < -r ? 0.0 : 1.0 - smoothstep(r - soft, r + soft, length(q - uSunDir * t));
}
float sunAt(vec3 p, vec3 n) {
  float s = 1.0;
  for (int i = 0; i < 8; i += 2) s *= 1.0 - hides(p, uLimbs[i], uLimbs[i + 1]);
  return s;
}
float openTo(vec3 p, vec3 n) {
  vec3 q = p - uLimbs[0].xyz;
  return 1.0 - 0.42 * exp(-7.0 * dot(q.xz, q.xz));
}
#endif
void main() {
  vec4 there = texelFetch(uBehind, min(ivec2(gl_FragCoord.xy * uVeilTexel * vec2(textureSize(uBehind, 0))), textureSize(uBehind, 0) - 1), 0);
  if (there.a < 0.0) discard;                            // what moves keeps its own light
  float dist = -1500.0 * log(max(1.0 - there.a, 1e-5));
  if (dist > 4000.0) discard;
  vec3 p = cameraPosition + normalize(vWorld - cameraPosition) * dist;
  vec2 slope = texture2D(uFineSlopes, vec2(p.x, -p.z) / uErgExtent + 0.5).rg;
  vec3 n = normalize(vec3(-slope.x, 1.0, slope.y));
  float s = sunAt(p, n), open = openTo(p, n);
  if (s > 0.996 && open > 0.996) discard;
  vec3 sky = skyIrradiance(n), sun = uSunE * max(dot(n, uSunDir), 0.0) * sandShadow(p);
  vec3 left = mix(vec3(1.0), (sky * open + sun * s) / (sky + sun), exp(-dist / uVisibility));
  float dark = 1.0 - min(left.r, min(left.g, left.b));
  gl_FragColor = vec4(clamp(there.rgb, 0.0, 6e4) * (left - 1.0 + dark), dark);
}`;
