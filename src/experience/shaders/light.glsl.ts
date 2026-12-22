// Light shared by every surface of the desert. Units and laws are those of the
// Blender scene (see Daylight.ts and export_light.py).
export const lightPars = /* glsl */ `
precision highp float;
precision highp sampler2DShadow;
uniform vec3 uSunDir;
uniform vec3 uSunE;            // sun irradiance, W/m2, facing the sun
uniform vec3 uSh[6];           // sky and ground light (Daylight.projectSky)
uniform vec3 uHaze;
uniform vec3 uHazeGlow;        // base, forward, power
uniform float uVisibility;
uniform float uSunRadius;
uniform highp sampler2D uShadow;   // altitude hidden from the sun, distance of the hiding crest
uniform float uErgExtent;
uniform sampler2D uSkyView;    // share of the sky seen by the ground
uniform highp sampler2DShadow uStoneShadow;   // the standing stones, all but the gate
uniform mat4 uStoneMatrix;
uniform vec4 uStoneSoft;                      // map per metre (2), least blur, distance kept from the surface (metres)
uniform highp sampler2DShadow uGateShadow;    // the gate and its fallen blocks, finer
uniform mat4 uGateMatrix;
uniform vec4 uGateSoft;
uniform vec4 uGatePlane;                      // distance to the gate, going towards the sun
uniform float uTurn;                          // changes with every picture drawn
#define PI 3.14159265

vec3 skyIrradiance(vec3 n) {
  vec2 s = normalize(uSunDir.xz);
  vec3 m = vec3(dot(n.xz, s), n.y, dot(n.xz, vec2(-s.y, s.x)));
  return max(uSh[0] + uSh[1] * m.y + uSh[2] * m.x + uSh[3] * m.x * m.y
           + uSh[4] * (3.0 * m.y * m.y - 1.0) + uSh[5] * (m.x * m.x - m.z * m.z), vec3(0.0));
}
vec3 hazeRadiance(vec3 dir) {
  float towards = 0.5 + 0.5 * dot(dir, uSunDir);
  return uHaze * (uHazeGlow.x + uHazeGlow.y * pow(towards, uHazeGlow.z));
}
uniform sampler2D uSkyA;
uniform sampler2D uSkyB;
uniform float uSkyMix;
uniform float uSunEl;
// Blender's sky without dust: elevation above the horizon, azimuth from the sun
vec3 clearSky(float el, float az) {
  float top = 0.5 * PI - uSunEl;
  float v = el < uSunEl ? 0.5 - 0.5 * sqrt(max(1.0 - el / uSunEl, 0.0)) : 0.5 + 0.5 * sqrt((el - uSunEl) / top);
  float u = sqrt(clamp(az / PI, 0.0, 1.0));
  vec2 size = vec2(textureSize(uSkyA, 0));
  vec2 q = (vec2(u, v) * (size - 1.0) + 0.5) / size;
  return mix(texture2D(uSkyA, q).rgb, texture2D(uSkyB, q).rgb, uSkyMix);
}
float fromSun(vec3 d) {
  vec2 s = normalize(uSunDir.xz);
  return abs(atan(dot(d.xz, vec2(-s.y, s.x)), dot(d.xz, s)));
}
// dust at the horizon: under the sun it is lit through and glows like the sky
// just above it, so that the horizon is never a grey line
vec3 horizonDust(vec3 dir) {
  float w = 0.9 * smoothstep(0.80, 0.985, 0.5 + 0.5 * dot(dir, uSunDir));
  vec3 base = hazeRadiance(dir);
  if (w <= 0.0) return base;
  return mix(base, clearSky(max(asin(clamp(dir.y, 0.0, 1.0)), min(0.045, uSunEl)), fromSun(dir)), w);
}
// distance packed for the final pass (heat shimmer needs it): 0 near, 1 sky
float packDistance(float d) { return 1.0 - exp(-d / 1500.0); }

vec2 ergTexel(vec3 p) { return vec2(p.x + uErgExtent * 0.5, -p.z + uErgExtent * 0.5) / uErgExtent; }

// share of the sun's disc above the dunes, seen from p
float duneShadow(vec3 p) {
  vec2 uv = ergTexel(p);
  if (any(lessThan(uv, vec2(0.002))) || any(greaterThan(uv, vec2(0.998)))) return 1.0;
  ivec2 n = textureSize(uShadow, 0);
  vec2 q = uv * vec2(n) - 0.5;
  ivec2 i = clamp(ivec2(floor(q)), ivec2(0), n - 2);
  vec2 f = clamp(q - vec2(i), 0.0, 1.0);
  vec2 s = mix(mix(texelFetch(uShadow, i, 0).rg, texelFetch(uShadow, i + ivec2(1, 0), 0).rg, f.x),
               mix(texelFetch(uShadow, i + ivec2(0, 1), 0).rg, texelFetch(uShadow, i + ivec2(1, 1), 0).rg, f.x), f.y);
  float half_ = max(s.y * uSunRadius, 0.22);
  return smoothstep(-half_, half_, p.y - s.x);
}
// shadow of the standing stones on a point of a surface facing n. blur: metres
float shadowOf(highp sampler2DShadow map, mat4 seen, vec4 soft, float blur, vec3 p, vec3 n) {
  vec4 c = seen * vec4(p + n * soft.w, 1.0);
  vec3 q = c.xyz / c.w * 0.5 + 0.5;
  if (any(lessThan(q, vec3(0.0))) || any(greaterThan(q, vec3(1.0)))) return 1.0;
  vec2 wide = soft.xy * max(blur, soft.z);
  // each picture looks elsewhere in the disc of the sun; Temporal averages them
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
  float s = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = 2.399963 * float(i) + turn, r = sqrt((float(i) + 0.5) / 8.0);
    s += texture(map, vec3(q.xy + wide * r * vec2(cos(a), sin(a)), q.z));
  }
  return s / 8.0;
}
float stoneShadow(vec3 p, vec3 n) {
  // the sun is half a degree wide: far from what casts it, a shadow has no edge
  float away = dot(uGatePlane.xyz, p) + uGatePlane.w;
  float s = shadowOf(uGateShadow, uGateMatrix, uGateSoft, away * uSunRadius, p, n);
  return s > 0.0 ? s * shadowOf(uStoneShadow, uStoneMatrix, uStoneSoft, 0.0, p, n) : 0.0;
}
vec3 throughAir(vec3 radiance, vec3 world, out float dist) {
  vec3 v = world - cameraPosition;
  dist = length(v);
  v /= dist;
  vec3 dust = hazeRadiance(v);
  float beyond = smoothstep(4000.0, 26000.0, dist);
  if (beyond > 0.0) dust = mix(dust, horizonDust(v), beyond);
  return mix(radiance, dust, 1.0 - exp(-dist / uVisibility));
}
`;

export const noisePars = /* glsl */ `
float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = p - i;
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), u.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), u.x), u.y),
             mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), u.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), u.x), u.y), u.z);
}
float hash12(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), u.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec3 p, int octaves) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < octaves; i++) {
    s += a * vnoise(p);
    t += a;
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / t;
}
float fbm2(vec2 p, int octaves) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < octaves; i++) {
    s += a * noise2(p);
    t += a;
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / t;
}
`;
