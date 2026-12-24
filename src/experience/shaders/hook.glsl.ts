import { skinPars } from './worm.glsl';

/** The iron of the hooks, and whoever holds them: near the eye, so measured from it and not from the middle of the desert. */
export const hookVertex = /* glsl */ `
attribute vec4 aLook;          // its colour; 1: iron, 0: cloth or rope
uniform float uLeast;          // how tall it is at least in the picture, share of its height for a metre of it
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vLook;
varying vec2 vTwist;
void main() {
  vec3 at = position * max(1.0, 2.0 * uLeast * distance(cameraPosition, modelMatrix[3].xyz) / projectionMatrix[1][1]);
  vWorld = (modelMatrix * vec4(at, 1.0)).xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vLook = aLook;
  vTwist = vec2(-1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}`;

/** A rope from the end of a hook to a hand: position holds how far along it, and where around it. */
export const ropeVertex = /* glsl */ `
attribute float aTurn;         // which part of a turn that is
uniform vec3 uTo;              // from one end to the other, metres
uniform float uThick;
uniform float uLeast;          // how thick it is at least in the picture, share of its height
uniform vec2 uHangs;           // how low its middle hangs, how far it trembles, metres
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec4 vLook;
varying vec2 vTwist;
void main() {
  float t = position.x, bow = 4.0 * t * (1.0 - t), slope = 4.0 - 8.0 * t;
  vec3 along = normalize(uTo + vec3(0.0, -uHangs.x * slope, 0.0)), side = normalize(cross(along, vec3(0.0, 1.0, 0.0))), up = cross(side, along);
  vec3 middle = uTo * t + vec3(0.0, -uHangs.x * bow, 0.0) + side * uHangs.y * bow;
  vNormalW = side * position.y + up * position.z;
  vec3 at = middle + max(uThick, uLeast * distance(cameraPosition, modelMatrix[3].xyz) / projectionMatrix[1][1]) * vNormalW;
  vWorld = (modelMatrix * vec4(at, 1.0)).xyz;
  vLook = vec4(0.30, 0.215, 0.125, 0.0);
  vTwist = vec2(t * length(uTo) / (7.0 * uThick), aTurn);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 1.0);
}`;

export const hookFragment = /* glsl */ `
${skinPars}
uniform sampler2D uGrain;
varying vec4 vLook;
varying vec2 vTwist;
void main() {
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld), rho = vLook.rgb;
  float open = 1.0;
  if (vTwist.x >= 0.0) {
    // three strands that go round one another, for as long as a pixel is finer than they are; the fibres of each
    float a = 3.0 * (vTwist.x + vTwist.y), wide = fwidth(3.0 * vTwist.x), b = 2.0 * fract(a) - 1.0;
    float fine = 1.0 - smoothstep(0.3, 0.9, wide), fibre = texture2D(uGrain, vec2(2.4 * vTwist.y - 0.6 * vTwist.x, 0.09 * vTwist.x)).r;
    open = mix(0.72, 0.22 + 0.78 * sqrt(max(1.0 - b * b, 0.0)), fine);
    rho *= mix(1.0, (0.7 + 0.5 * open) * (0.62 + 0.76 * fibre), fine);
    n = normalize(n + 0.45 * fine * b * normalize(cross(n, vec3(0.31, 0.9, 0.3))));
  }
  float iron = vLook.a, nv = max(dot(n, v), 0.02), nl = dot(n, uSunDir), sun = nl > 0.0 ? wormSun(n) : 0.0;
  vec3 f0 = mix(vec3(0.03), vec3(0.34, 0.29, 0.25), iron);
  float rough = mix(0.9, 0.42, iron);
  vec2 ab = lobe(rough, nv);
  vec3 light = rho / PI * skyIrradiance(n) * open * (1.0 - 0.5 * iron) + around(reflect(-v, n), rough) * (f0 * ab.x + ab.y) * open;
  if (sun > 0.0) light += uSunE * sun * (rho / PI * nl * open + f0 / 0.04 * glint(n, v, nl, nv, rough, 0.04, 0.02));
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;
