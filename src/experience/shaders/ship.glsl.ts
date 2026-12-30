import { reliefPars } from './company.glsl';
import { skinPars } from './skin.glsl';

/** The ray and the Enclume of Blender, moved by their own bones. */
const posed = /* glsl */ `
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>`;

/** MARK: painted over their metal. */
export const shipVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;
void main() {
  ${posed}
  vWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * objectNormal);
  vAt = uv;
  vec4 seen = modelViewMatrix * vec4(transformed, 1.0);
  gl_Position = projectionMatrix * seen;
#ifdef MARK
  // a lighter version of the metal under it must not cover it
  vec4 over = projectionMatrix * vec4(seen.xyz * (1.0 - max(0.02 / length(seen.xyz), 0.001)), 1.0);
  gl_Position.z = over.z / over.w * gl_Position.w;
#endif
}`;

export const shipCastVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
void main() {
  ${posed}
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}`;

const surfacePars = /* glsl */ `
${skinPars}
uniform vec4 uGouffreAt;
uniform highp sampler2DShadow uCraftShadow;    // what the sun sees of it, and of what lies on it
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform highp sampler2DShadow uHullShadow;     // what it sees of the other one
uniform mat4 uHullMatrix;
uniform vec4 uHullSoft;
uniform vec4 uHullAt;
uniform float uGroundY;        // how high the sand is under it, metres
uniform float uLow;            // how far above it little comes from the sand, metres
varying vec2 vAt;
float sunOn(vec3 flat_) {
  float sun = dot(flat_, uSunDir) > -0.05 ? duneShadow(vWorld) : 0.0;
  if (sun > 0.0) sun *= stoneShadow(vWorld, flat_);
  if (sun > 0.0 && uGouffreAt.w > 0.0) sun *= shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, vWorld, flat_);
  if (sun > 0.0) sun *= shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, 0.0, vWorld, flat_);
  if (sun > 0.0 && uHullAt.w > 0.0) {
    // no shadow of it falls farther than so far beside the way of the light
    vec3 off = vWorld - uHullAt.xyz;
    if (length(off - uSunDir * dot(off, uSunDir)) < uHullAt.w) sun *= shadowOf(uHullShadow, uHullMatrix, uHullSoft, 0.0, vWorld, flat_);
  }
  return sun;
}`;

/** Their metal and what glows in it, as Blender painted them, in the light of the site. GLOW: nothing but its own light. LIT: it has some. HELD: a room, lit by its own lamps. */
export const shipFragment = /* glsl */ `
${surfacePars}
uniform sampler2D uColour;
uniform vec3 uTint;
#if defined GLOW || defined LIT || defined HELD
uniform vec3 uGlows;           // what shines of it by itself
uniform float uFire;           // how much of it does
#endif
#if defined GLOW || defined HELD
uniform sampler2D uEmber;
#endif
#if !defined MARK && !defined GLOW
uniform sampler2D uShine;      // open air seen, roughness, metal
${reliefPars}
#endif
void main() {
  vec3 away = vWorld - cameraPosition, v = -normalize(away), flat_ = normalize(vNormalW);
  if (!gl_FrontFacing) flat_ = -flat_;
#ifdef GLOW
  // put out, it is black glass
  vec3 n = flat_;
  float nv = max(dot(n, v), 0.03);
  vec2 ab = lobe(0.6, nv);
  vec3 light = around(reflect(-v, n), 0.6) * (0.04 * ab.x + ab.y) * 0.5 + texture2D(uEmber, vAt).rgb * uGlows * uFire;
#else
  vec4 paint = texture2D(uColour, vAt);
#ifdef MARK
  // seen through where it is worn: a pixel in so many, never the same ones
  if (paint.a <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn)) discard;
  vec3 n = flat_, shine = vec3(1.0, 0.6, 0.0);
#else
  vec3 n = relief(flat_, away, vAt), shine = texture2D(uShine, vAt).rgb;
#endif
  vec3 rho = paint.rgb * uTint;
  // a relief finer than the pixels makes what shines duller
  vec3 dx = dFdx(n), dy = dFdy(n);
  float spread = min(0.35 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  float open = (0.06 + 0.94 * shine.r) * (1.0 - 0.7 * (0.5 - 0.5 * n.y) * (1.0 - smoothstep(0.0, uLow, vWorld.y - uGroundY)));
#ifdef HELD
  open *= 0.12;
#endif
  float rough = clamp(shine.g, 0.1, 1.0), metal = shine.b, nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0);
  float bright = max(rho.r, max(rho.g, rho.b)), f0 = mix(0.04, bright, metal);
  vec3 body = rho * (1.0 - metal) / PI, tint = mix(vec3(1.0), rho / max(bright, 1e-3), metal);
  vec2 ab = lobe(rough, nv);
  vec3 light = body * skyIrradiance(n) * open + around(reflect(-v, n), rough) * tint * (f0 * ab.x + ab.y) * open;
  float sun = nl > 0.0 ? sunOn(flat_) : 0.0;
  if (sun > 0.0) light += uSunE * sun * (body * nl + tint * glint(n, v, nl, nv, rough, f0, spread));
  if (uLampsLit > 0) light += lampsOn(vWorld, n) * (body + 0.12 * tint * f0) * shine.r;
#ifdef HELD
  light += texture2D(uEmber, vAt).rgb * uGlows * uFire;
#elif defined LIT
  light += uGlows * uFire;
#endif
#endif
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;

/** Their windows: what is behind them, dark, and what they send back. */
export const paneFragment = /* glsl */ `
${surfacePars}
uniform vec4 uGlass;           // its colour, how much it hides
void main() {
  vec3 v = normalize(cameraPosition - vWorld), n = normalize(vNormalW);
  if (!gl_FrontFacing) discard;
  float nv = max(dot(n, v), 0.03), nl = max(dot(n, uSunDir), 0.0), k = 1.0 - nv, k2 = k * k, mirror = 0.04 + 0.96 * k2 * k2 * k;
  float sun = nl > 0.0 ? sunOn(n) : 0.0;
  vec3 light = uGlass.rgb / PI * (skyIrradiance(n) + uSunE * sun * nl) * uGlass.a + around(reflect(-v, n), 0.07) * mirror;
  if (sun > 0.0) light += uSunE * sun * min(glint(n, v, nl, nv, 0.09, 0.04, 0.0), 40.0);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), mix(uGlass.a, 1.0, mirror));
}`;

/** What their engines burn: a cone of gas for each mouth. */
export const flameVertex = /* glsl */ `
uniform float uPower;
uniform float uBlows;          // seconds
varying vec3 vWorld;
varying float vAlong;
varying float vEdge;
varying float vRound;
void main() {
  vAlong = position.z;
  vRound = atan(position.y, position.x);
  vec3 p = position;
  float shakes = 1.0 + 0.05 * sin(uBlows * 61.0 + position.z * 9.0 + modelMatrix[3].x) + 0.04 * sin(uBlows * 97.0);
  p.xy *= (1.0 - 0.62 * pow(p.z, 0.8)) * (0.8 + 0.2 * min(uPower, 1.0));
  p.z *= (0.25 + 0.75 * uPower) * shakes;
  vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
  vEdge = abs(dot(normalize(mat3(modelMatrix) * vec3(position.xy, 0.0)), normalize(vWorld - cameraPosition)));
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;
export const flameFragment = /* glsl */ `
uniform float uPower;
uniform float uBlows;
uniform float uFlame;          // how bright
uniform float uVisibility;
varying vec3 vWorld;
varying float vAlong;
varying float vEdge;
varying float vRound;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
void main() {
  float n = noise(vec2(vRound * 2.4, vAlong * 5.0 - uBlows * 16.0)), core = pow(vEdge, 2.2);
  float a = core * pow(1.0 - vAlong, 1.7) * smoothstep(0.0, 0.05, vAlong) * (0.55 + 0.9 * n);
  vec3 c = mix(vec3(1.0, 0.13, 0.02), vec3(1.0, 0.46, 0.14), core * (1.0 - vAlong) * (1.0 - vAlong));
  gl_FragColor = vec4(c * a * min(uPower, 1.4) * uFlame * exp(-distance(cameraPosition, vWorld) / uVisibility), 0.0);
}`;
