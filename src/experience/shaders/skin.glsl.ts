import { lightPars } from './light.glsl';

/** The light on whatever is not sand: the sun and its glint, what the desert and the sky send back, the shadow of the Gouffre. */
export const skinPars = /* glsl */ `
${lightPars}
uniform samplerCube uMirror;   // the open desert all around, sharper to blurrier
uniform float uSharp;          // the finished pixel is that much smaller than the one drawn
uniform highp sampler2DShadow uGouffreShadow;
uniform mat4 uGouffreMatrix;
uniform vec4 uGouffreSoft;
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
float skinSun(vec3 n) {
  float s = duneShadow(vWorld);
  return s > 0.0 ? s * shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, 0.0, vWorld, n) : 0.0;
}`;

/** What only throws a shadow. */
export const castFragment = /* glsl */ `void main() { gl_FragColor = vec4(1.0); }`;
