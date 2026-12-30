import { skinPars } from './skin.glsl';

/** Where a point of it is: some of its parts follow its bones, the others its shell. */
const placed = /* glsl */ `
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vec4 world = modelMatrix * vec4(transformed, 1.0);`;

export const gouffreVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
attribute vec4 color;          // its tint; how much of the open air it sees
#ifndef GLASS
attribute vec4 tangent;
varying vec3 vTangentW;
varying vec3 vBitangentW;
#endif
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;
varying vec4 vTint;
void main() {
${placed}
  vWorld = world.xyz;
  mat3 turned = mat3(modelMatrix);
  vNormalW = normalize(turned * objectNormal);
#ifndef GLASS
  vec3 along = tangent.xyz;
#ifdef USE_SKINNING
  along = (skinMatrix * vec4(along, 0.0)).xyz;
#endif
  vTangentW = normalize(turned * along);
  vBitangentW = cross(vNormalW, vTangentW) * tangent.w;
#endif
  vAt = uv;
  vTint = color;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const gouffreCastVertex = /* glsl */ `
precision highp int;
#include <skinning_pars_vertex>
void main() {
${placed}
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/**
 * Its shell, its arms, its head, its horns, its nacre (PEARL), its eyes (GLASS): docs/MATERIALS.md of the branch blender,
 * "Gouffre", in the light of the site.
 */
export const gouffreFragment = /* glsl */ `
${skinPars}
uniform sampler2D uColour;     // colour; how much sand this place keeps. The eyes: what shines in them
#ifndef GLASS
uniform sampler2D uRelief;     // normals
uniform sampler2D uSkin;       // open air seen, roughness
uniform sampler2D uGrit;       // what its pictures are too coarse for: how it leans, two ways; how light it is
uniform vec2 uTimes;           // so many times over its picture
uniform float uDeep;
uniform float uLies;           // how much sand lies on it at most
varying vec3 vTangentW;
varying vec3 vBitangentW;
#endif
varying vec2 vAt;
varying vec4 vTint;
void main() {
  float sharper = log2(max(uSharp, 0.25));
  vec3 up_ = normalize(vNormalW), n = up_, toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  vec4 colour = texture2D(uColour, vAt, sharper);
#ifdef GLASS
  vec3 rho = vec3(0.013), glow = colour.rgb * vec3(1.0, 0.8, 0.6) * EMBER;
  float rough = 0.2, open = vTint.a, spec = 0.0072;
  vec3 f0 = vec3(spec);
#else
  vec4 skin = texture2D(uSkin, vAt, sharper);
  vec3 grit = texture2D(uGrit, vAt * uTimes, sharper).rgb, m = texture2D(uRelief, vAt, sharper).xyz * 2.0 - 1.0;
  m.xy += (grit.xy * 2.0 - 1.0) * uDeep;
  n = normalize(normalize(vTangentW) * m.x + normalize(vBitangentW) * m.y + up_ * m.z);
  if (dot(n, v) < 0.0) n = normalize(n - 1.02 * v * dot(n, v));
  // sand lies on whatever looks up, now that it stands as it does
  float keeps = 2.0 * colour.a - 1.0, lies = uLies * clamp((n.y + keeps - 0.55) * 2.0, 0.0, 1.0);
  vec3 rho = mix(colour.rgb * vTint.rgb * (0.55 + 0.9 * grit.b), vec3(0.50, 0.335, 0.19), lies), glow = vec3(0.0);
  float rough = mix(skin.g, 0.95, lies), open = skin.r * vTint.a;
  vec3 f0 = vec3(0.04);
#ifdef PEARL
  // leaves as thin as a wave of light, whose colour turns with the eye
  float leans = 1.0 - clamp(dot(n, v), 0.0, 1.0), waves = (2.9 + 0.7 * keeps) * sqrt(1.0 - 0.33 * (1.0 - (1.0 - leans) * (1.0 - leans)));
  vec3 leaf = 0.5 + 0.5 * cos(6.2832 * (waves * vec3(0.85, 1.0, 1.2) + 0.5));
  f0 = mix(f0, 0.05 + 0.07 * mix(vec3(0.5), leaf, 0.7), 1.0 - lies);
#endif
#endif
  // ---- light. None on a side that turns its back to the sun, whatever its small relief says; none deep inside
  float nv = max(dot(n, v), 0.02), nl = dot(n, uSunDir), sun = 0.0;
  if (nl > 0.0) {
#ifdef GLASS
    sun = 1.0;
#else
    sun = smoothstep(-0.02, 0.42, dot(up_, uSunDir)) * smoothstep(0.03, 0.20, vTint.a) * mix(1.0, clamp(nl + 2.0 * skin.r * skin.r - 1.0, 0.0, 1.0), 0.7);
#endif
    if (sun > 0.0) sun *= skinSun(up_);
  }
  vec2 ab = lobe(rough, nv);
  // where little of the sky is seen, the light comes back from the skin itself and takes its colour (Jimenez 2016)
  vec3 lit = max(vec3(open), ((open * (2.0404 * rho - 0.3324) + (0.6417 - 4.7951 * rho)) * open + 2.7552 * rho + 0.6903) * open);
  vec3 light = rho / PI * skyIrradiance(n) * lit + around(reflect(-v, n), rough) * (f0 * ab.x + ab.y) * open + glow;
  if (sun > 0.0) light += uSunE * sun * (rho / PI * nl + f0 / f0.g * glint(n, v, nl, nv, rough, f0.g, 0.0));
  if (uLampsLit > 0) light += lampsOn(vWorld, n) * (rho / PI + 0.12 * f0) * open;
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;
