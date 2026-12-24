import { noisePars } from './light.glsl';

// The billows of a cloud of sand, worked out once by the graphics card (particles/Volutes.ts): a lump of
// dust in a small volume, how much light gets into it from six sides, then what one sees of it.

/** How dense it is: above zero, sand; the higher, the deeper in the lump. */
export const lumpFragment = /* glsl */ `
precision highp float;
${noisePars}
uniform float uLayer;
uniform float uSize;
uniform float uSeed;
varying vec2 vUv;
float pick(float i, float k) { return hash13(vec3(i * 3.7 + uSeed, k * 5.1, uSeed * 0.37 + i)); }
void main() {
  vec3 p = vec3(vUv, (uLayer + 0.5) / uSize) * 2.0 - 1.0;
  // a few lumps run into one another
  float body = 0.0;
  for (float i = 0.0; i < 9.0; i++) {
    vec3 way = normalize(vec3(pick(i, 1.0), pick(i, 2.0), pick(i, 3.0)) - 0.5 + 1e-3);
    vec3 at = i < 1.0 ? vec3(0.0) : way * vec3(0.62, 0.54, 0.50) * (0.72 + 0.28 * pick(i, 4.0));
    float wide = i < 1.0 ? 0.50 : 0.20 + 0.20 * pick(i, 5.0);
    body += exp(9.0 * (wide - length(p - at)));
  }
  body = log(body) / 9.0 - 0.10;
  vec3 q = (p + uSeed) * mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6);
  q += 0.45 * (vec3(vnoise(q * 1.9), vnoise(q * 1.9 + 31.7), vnoise(q * 1.9 + 67.3)) - 0.5);
  // lobes on lobes, with creases between them
  float lobes = 0.0, a = 0.6, f = 2.3;
  for (int i = 0; i < 4; i++) {
    lobes += a * abs(2.0 * vnoise(q * f + float(i) * 9.1) - 1.0);
    a *= 0.5;
    f *= 1.93;
    q = q.yzx;
  }
  float d = body + 0.66 * (lobes - 0.36) - 0.8 * smoothstep(0.86, 1.0, length(p));
  gl_FragColor = vec4(clamp(d + 0.5, 0.0, 1.0));
}`;

const lumpPars = /* glsl */ `
precision highp sampler3D;
uniform sampler3D uLump;
varying vec2 vUv;
float sandAt(vec3 q) { return smoothstep(-0.02, 0.20, texture(uLump, q).r - 0.5); }`;

/** Share of the light that comes in from each side: right, left, top, bottom; then in front and behind (AXIS 2). */
export const lumpLightFragment = /* glsl */ `
precision highp float;
${lumpPars}
uniform float uLayer;
uniform float uSize;
float through(vec3 q, vec3 way) {
  // as far as the edge of the volume
  vec3 t = (step(vec3(0.0), way) - q) / (way + 1e-6);
  float far_ = dot(t, abs(way)), sum = 0.0;
  for (int i = 0; i < 9; i++) {
    float k = (float(i) + 0.5) / 9.0;
    sum += sandAt(q + way * far_ * k * k) * 2.0 * k;      // closer together near the point
  }
  float deep = 2.0 * far_ * sum / 9.0;
  // most of the light in such a cloud has met many grains: it goes farther than a straight ray
  return 0.72 * exp(-9.0 * deep) + 0.28 * exp(-1.5 * deep);
}
void main() {
  vec3 q = vec3(vUv, (uLayer + 0.5) / uSize);
#if AXIS == 2
  gl_FragColor = vec4(through(q, vec3(0.0, 0.0, 1.0)), through(q, vec3(0.0, 0.0, -1.0)), 0.0, 1.0);
#else
  gl_FragColor = vec4(through(q, vec3(1.0, 0.0, 0.0)), through(q, vec3(-1.0, 0.0, 0.0)), through(q, vec3(0.0, 1.0, 0.0)), through(q, vec3(0.0, -1.0, 0.0)));
#endif
}`;

/** One picture of it: light received from each of the six sides, times what it hides; what it hides. */
export const voluteFragment = /* glsl */ `
precision highp float;
${noisePars}
${lumpPars}
uniform sampler3D uSides;
uniform sampler3D uEnds;
uniform float uSeed;
layout(location = 1) out vec4 second;
void main() {
  vec3 a = vec3(0.0), b = vec3(0.0);
  float left = 1.0;
  const float STEPS = 48.0;
  // each point starts a little closer or farther: no terraces
  float start = hash13(vec3(gl_FragCoord.xy, uSeed));
  for (float i = start; i < STEPS; i++) {
    vec3 q = vec3(vUv, 1.0 - i / STEPS);
    float d = texture(uLump, q).r - 0.5;
    if (d < -0.10) continue;
    // too small for the volume: finer lobes, turned another way, that tear the edges
    vec3 p = (q * 2.0 - 1.0 + uSeed) * mat3(0.36, 0.48, -0.8, -0.8, 0.6, 0.0, 0.48, 0.64, 0.6) * 13.0;
    p += 1.3 * vnoise(p * 0.31);
    d += 0.10 * (abs(2.0 * vnoise(p) - 1.0) - 0.45) + 0.055 * (abs(2.0 * vnoise(p.yzx * 2.13 + 5.3) - 1.0) - 0.45) + 0.03 * (abs(2.0 * vnoise(p.zxy * 4.4 + 1.3) - 1.0) - 0.45);
    float hidden = 1.0 - exp(-13.0 * smoothstep(-0.02, 0.24, d) * 2.0 / STEPS);
    if (hidden <= 0.0) continue;
    vec4 s = texture(uSides, q);
    vec2 e = texture(uEnds, q).xy;
    a += left * hidden * s.xyz;
    b += left * hidden * vec3(s.w, e);
    left *= 1.0 - hidden;
    if (left < 0.004) break;
  }
  gl_FragColor = vec4(a, 1.0 - left);
  second = vec4(b, 1.0 - left);
}`;
