import { behindPars } from './drift.glsl';
import { skinPars } from './skin.glsl';
import { lightPars } from './light.glsl';

/** Someone of Blender, moved by their own bones. Measured from the eye: they may be close, and kilometres from the middle of the desert. */
const posed = /* glsl */ `
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>`;

/** The light around somebody (sietch/Walk.ts, Glow). In: how far they are between the walls of the sietch. */
export const glowPars = /* glsl */ `
uniform vec4 uGlow[6];         // from above, and In; from below, and how much of a sun; from one side, and what the rock leaves of the sun outside; that side; towards the sun in there; what it brings
vec3 within(vec3 n) { return mix(uGlow[1].rgb, uGlow[0].rgb, 0.5 + 0.5 * n.y) + uGlow[2].rgb * max(dot(n, uGlow[3].xyz), 0.0); }`;

/**
 * As near to the eye as this, metres, nothing is cut off by the picture: what one holds, and one's own hands, go right up to it.
 * The nearest part of the depth is shared again; what is farther keeps its own.
 */
export const nearly = (seen = 'gl_Position') => /* glsl */ `
  if (${seen}.w < 0.5) {
    float at_ = projectionMatrix[3][2] / 0.5 - projectionMatrix[2][2];
    // behind the eye it goes on as straight as it came: a staff reaches from there to the ground
    ${seen}.z = ${seen}.w < 0.03 ? ${seen}.w - 0.05997 : ${seen}.w * mix(-0.999, at_, (${seen}.w - 0.03) / 0.47);
  }`;

export const fremenVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
uniform float uLeast;          // how tall they are at least in the picture, share of its height for a metre of them
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;
#ifdef OWN
uniform vec2 uHeight;          // how high a point is as they stand, from what the model says of it: metres
uniform float uHead;           // which bone is that of their head
varying float vHigh;
varying float vHead;
#endif
void main() {
  ${posed}
#ifdef OWN
  vHigh = position.y * uHeight.x + uHeight.y;
  vHead = dot(skinWeight, vec4(equal(skinIndex, vec4(uHead))));
#endif
  float away = length((modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz);
  transformed *= max(1.0, 2.0 * uLeast * away / projectionMatrix[1][1]);
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vNormalW = mat3(modelMatrix) * objectNormal;
  vAt = uv;
  vec4 seen = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * seen;
#ifdef OWN
  ${nearly()}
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

/** What a picture of its relief does to a surface. */
export const reliefPars = /* glsl */ `
uniform sampler2D uRelief;     // normals
// the relief says how the surface turns along the picture painted on it: which way that is, two pixels tell
vec3 relief(vec3 n, vec3 p, vec2 at) {
  vec3 px = dFdx(p), py = dFdy(p), t = texture2D(uRelief, at).xyz * 2.0 - 1.0;
  vec2 ax = dFdx(at), ay = dFdy(at);
  vec3 a = cross(py, n), b = cross(n, px), along = a * ax.x + b * ay.x, up = a * ax.y + b * ay.y;
  float size = max(dot(along, along), dot(up, up));
  if (size <= 0.0) return n;
  return normalize((along * t.x + up * t.y) * inversesqrt(size) + n * t.z);
}`;

/** Cloth, hide, metal and skin, as Blender painted them, in the light of the site: docs/MATERIALS.md of the branch blender, "Fremen". */
export const fremenFragment = /* glsl */ `
${skinPars}
uniform vec4 uGouffreAt;
uniform sampler2D uColour;
uniform sampler2D uShine;      // open air seen, roughness, metal
uniform vec4 uDye;             // the colour of their cloak, and whether it is dyed at all
uniform float uGives;          // how much of the light the cloth gave back before
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of them
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform float uSole;           // where their feet are, metres
${glowPars}
varying vec2 vAt;
#ifdef OWN
uniform float uNeck;           // one does not see one's own head, nor what hangs from it: metres
varying float vHigh;
varying float vHead;
#endif
${reliefPars}
void main() {
#ifdef OWN
  if (vHigh > uNeck || vHead > 0.4) discard;
#endif
  vec3 away = vWorld - cameraPosition, v = -normalize(away), flat_ = normalize(vNormalW);
  if (!gl_FrontFacing) flat_ = -flat_;
  vec3 n = relief(flat_, away, vAt), rho = texture2D(uColour, vAt).rgb, shine = texture2D(uShine, vAt).rgb;
  // dyed, only the weave of the cloth is left of what it was
  rho = mix(rho, uDye.rgb * (dot(rho, vec3(0.2126, 0.7152, 0.0722)) / uGives), uDye.a);
  // a relief finer than the pixels makes what shines duller
  vec3 dx = dFdx(n), dy = dFdy(n);
  float spread = min(0.35 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  // little comes from the ground they stand on, right above it
  float open = (0.15 + 0.85 * shine.r) * (1.0 - 0.65 * (0.5 - 0.5 * n.y) * (1.0 - smoothstep(0.0, 0.5, vWorld.y - uSole))), rough = clamp(shine.g, 0.12, 1.0), metal = shine.b, nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0);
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
  vec3 light = body * sky * open + mirror * tint * (f0 * ab.x + ab.y) * open;
  float high = in_ > 0.5 ? uGlow[1].w * max(dot(n, uGlow[4].xyz), 0.0) : 0.0;     // their shadow is drawn for that one there
  if (high > 0.0) light += body * uGlow[5].rgb * (in_ * high * shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_));
  float sun = nl > 0.0 && dot(flat_, uSunDir) > -0.05 ? duneShadow(vWorld) * uGlow[2].w * (in_ > 0.5 ? 0.0 : 1.0 - in_) : 0.0;
  if (sun > 0.0) sun *= stoneShadow(vWorld, flat_);
  if (sun > 0.0 && uGouffreAt.w > 0.0) sun *= shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) light += uSunE * sun * (body * nl + tint * glint(n, v, nl, nv, rough, f0, spread));
  if (uLampsLit > 0) light += lampsOn(vWorld, n) * (body + 0.12 * tint * f0) * shine.r;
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
uniform highp sampler2DShadow uCraftShadow;
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform vec4 uCraftAt;
#ifdef FIGURE
${glowPars}
#endif
// the same as sand.glsl.ts does for one's own craft; never sharper than a pixel
vec3 toSun() {
#ifdef FIGURE
  if (uGlow[0].w > 0.5) return uGlow[4].xyz;
#endif
  return uSunDir;
}
float sunAt(vec3 p, vec3 n, float least) {
  vec3 q = uCraftAt.xyz - p;
  float along = dot(q, toSun()), blur = max(along - 0.094 * uCraftAt.w, 0.0) * uSunRadius, r = uCraftAt.w + blur;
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
#if defined CRAFT || defined RIDE || defined RAY || defined CARRIER
#ifdef CARRIER
#define HULLS 10
#else
#define HULLS 6
#endif
uniform vec4 uCraftHull[HULLS];
float openTo(vec3 p, vec3 n, float pixel) {
  float hidden = 0.0;
  for (int i = 0; i < HULLS; i++) {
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
// pixel: metres. A graphics card left to choose how blurred it reads the sheet is wrong all along its edge, and draws it there
float openTo(vec3 p, vec3 n, float pixel) {
  vec2 at = (uHome * vec4(p, 1.0)).xz / uUnderHalf, rim = 1.0 - abs(at);
  float blur = log2(max(0.5 * pixel * float(textureSize(uUnder, 0).x) / uUnderHalf.x, 1.0));
  return 1.0 - textureLod(uUnder, clamp(0.5 + 0.5 * at, 0.0, 1.0), blur).a * smoothstep(0.0, 0.02, min(rim.x, rim.y));
}
#else
// someone: a post as wide as their cloak, which nearly touches the ground; it hides half of the sky from what is beside it
uniform float uSole;
float openTo(vec3 p, vec3 n, float pixel) {
  vec3 q = p - vec3(uCraftAt.x, uSole, uCraftAt.z);
  float r2 = dot(q, q);
  return 1.0 - 0.46 * exp(-7.0 * r2) - 0.24 * exp(-1.8 * r2);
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
  vec2 slope = textureLod(uFineSlopes, vec2(p.x, -p.z) / uErgExtent + 0.5, log2(max(wide * dist * float(textureSize(uFineSlopes, 0).x) / uErgExtent, 1.0))).rg;
  vec3 n = normalize(vec3(-slope.x, 1.0, slope.y));
  float s = sunOver(p, n, d, wide * dist), open = openTo(p, n, wide * dist);
  if (s > 0.996 && open > 0.996) discard;
  vec3 sky = skyIrradiance(n), sun = uSunE * max(dot(n, uSunDir), 0.0) * sandShadow(p);
#ifdef FIGURE
  sun *= uGlow[2].w;
  if (uGlow[0].w > 0.0) {
    sky = mix(sky, within(n), uGlow[0].w);
    sun = uGlow[0].w > 0.5 ? uGlow[5].rgb * uGlow[1].w * max(dot(n, uGlow[4].xyz), 0.0) : sun * (1.0 - uGlow[0].w);
  }
#endif
  vec3 left = mix(vec3(1.0), (sky * open + sun * s) / (sky + sun), exp(-dist / uVisibility));
  float dark = 1.0 - min(left.r, min(left.g, left.b));
  gl_FragColor = vec4(clamp(there.rgb, 0.0, 6e4) * (left - 1.0 + dark), dark) * wallThrough(vWorld);
}`;
