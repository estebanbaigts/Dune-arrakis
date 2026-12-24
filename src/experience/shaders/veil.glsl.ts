import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';
import { grainPars, litPars } from './storm.glsl';

// The sand that runs down the worm (worm/Veil.ts): a few skins one over the other around its own, moved by the same
// joints. The nearest is dust and threads, the farthest only grains; at its rim one looks through more of it.
export const veilVertex = /* glsl */ `
#define gl_FragCoord vec4(0.0)
precision highp int;
${lightPars}
#undef gl_FragCoord
#include <skinning_pars_vertex>
${litPars}
attribute vec2 aAt;            // share of the way around it; metres behind its first joint
attribute vec4 aShell;         // metres off its skin, dust, grains, how fast it runs
uniform float uSince[BONES];   // seconds since each joint came out of the sand
uniform float uDries;
uniform float uLies;           // 0 it stands, 1 it lies: then the sand runs down its flanks, not along it
varying vec2 vAt;              // share of the way around it, metres the sand has gone; it lies: metres along it over the same way around
varying vec4 vShell;
varying vec3 vWorld;
varying vec3 vOff;
varying float vWet;
varying float vFace;
void main() {
  mat4 bones = skinWeight.x * getBoneMatrix(skinIndex.x) + skinWeight.y * getBoneMatrix(skinIndex.y);
  vOff = normalize(mat3(bones) * normal);
  vWorld = (bones * vec4(position, 1.0)).xyz + vOff * aShell.x;
  vAt = aAt;
  vShell = aShell;
  float since = skinWeight.x * uSince[int(skinIndex.x)] + skinWeight.y * uSince[int(skinIndex.y)];
  vWet = since < 0.0 ? 0.0 : exp(-since / uDries) * smoothstep(-30.0, 40.0, vWorld.y - uWormAt.y + uWormAt.w);
  if (uLies > 0.5) {
    // on its back it lies still
    float down = acos(clamp(vOff.y, -1.0, 1.0));
    vAt = vec2(aAt.y / 1340.0, 200.0 + 214.0 * down);
    vWet *= smoothstep(0.35, 1.0, down) * smoothstep(60.0, 200.0, aAt.y);
  }
  vFace = 0.5 + 0.5 * dot(vOff, uSunDir);
  litAt(vWorld, 20.0, normalize(cameraPosition - vWorld), vec3(0.64, 0.475, 0.285), 1.0);
  gl_Position = vWet > 0.01 ? projectionMatrix * viewMatrix * vec4(vWorld, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

export const veilFragment = /* glsl */ `
precision highp float;
${behindPars}
${grainPars}
uniform sampler2D uNoise;
uniform float uFlow;           // metres run down since it came out
uniform float uLies;
varying vec2 vAt;
varying vec4 vShell;
varying vec3 vWorld;
varying vec3 vOff;
varying float vWet;
varying float vFace;
varying vec3 vSun;
varying vec3 vSkies[3];
varying vec4 vHaze;
void main() {
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye), nv = dot(normalize(vOff), toEye) / dist, seed = vShell.x;
  if (nv <= 0.0) discard;
  float run = vAt.y - uFlow * vShell.w;
  // torn into falls, its rings bare between them, and barer as it dries
  float rags = texture2D(uNoise, vec2(vAt.x * 3.0 + 0.031 * seed, run / 1300.0)).g, thread = texture2D(uNoise, vec2(vAt.x * 9.0 + 0.073 * seed, run / 2900.0)).b;
  float there = smoothstep(1.0 - 0.56 * vWet, 1.2 - 0.56 * vWet, 0.62 * rags + 0.72 * thread) * smoothstep(90.0, 190.0, vAt.y);
  float deep = smoothstep(0.0, 0.32, nv) / max(nv, 0.30);
  float dust = 1.0 - exp(-vShell.y * there * deep);
  float pixel = length(vec2(dFdx(vWorld.x) + dFdx(vWorld.z), dFdy(vWorld.y))) + 1e-3, share = vShell.z * min(there * deep, 1.0);
  vec2 at = vec2(vAt.x * 1340.0, run);
  float dots = grains(at, vec2(13.0, 19.0), 3.4, share, pixel, seed);
  dots = max(dots, grains(at + 3.7, vec2(7.1, 8.3), 1.9, share, pixel, seed));
  dots = max(dots, 0.8 * grains(at + 9.1, vec2(3.7, 4.1), 1.0, share, pixel, seed));
  float a = (1.0 - (1.0 - dust) * (1.0 - dots)) * smoothstep(-10.0, 0.0, behind() - vHaze.a) * mix(smoothstep(20.0, 90.0, dist), smoothstep(260.0, 700.0, dist), uLies);
  if (a < 0.004) discard;
  vec3 light = vSun * mix(0.16 + 0.62 * vFace, 0.95, dots * (1.0 - dust)) + 0.8 * vSkies[1] + 0.2 * vSkies[0] + 0.1 * vSkies[2];
  gl_FragColor = vec4(clamp(light + vHaze.rgb, 0.0, 6e4), a);
}`;

/** The end of its throat: nothing comes back from there. */
export const depthVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

export const depthFragment = /* glsl */ `
${lightPars}
uniform float uMaw;            // metres from there to its lips
varying vec3 vWorld;
void main() {
  float d;
  vec3 col = throughAir(vec3(0.0), vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(max(d - uMaw, 1.0)));
}`;
