/**
 * The planet from space, as Blender made it (production/blender/exports/planet on the branch blender): its ground, its storms,
 * its air. What comes out are the colours of the screen. "Region": a part of it, close by, over the coarse ground.
 */
const air = /* glsl */ `
#include <common>
const float GAS = 0.008, DUST = 0.0036, TOP = 1.048;
const vec3 THICK_G = vec3(0.0065, 0.0095, 0.0140), THICK_D = vec3(0.105, 0.110, 0.120), WHITE_D = vec3(0.97, 0.86, 0.66);
uniform vec3 uSun; uniform float uThin, uStops, uLinear;
/** How much more air than straight up lies towards the sun. */
vec2 toSun(float r, float mu) {
  vec2 x = r / vec2(GAS, DUST), c = sqrt(0.5 * PI * x);
  vec2 day = c / ((c - 1.0) * abs(mu) + 1.0);
  if (mu >= 0.0) return day;
  float s = sqrt(max(1.0 - mu * mu, 0.0));
  return 2.0 * c * sqrt(s) * exp(min(x * (1.0 - s), 50.0)) - day;
}
/** The light that the air adds from t0 to t1 along d; left: what is left of the light behind it. down: the way ends on the ground. */
vec3 air(vec3 eye, vec3 d, float t0, float t1, bool down, out vec3 left) {
  float mu = dot(d, uSun), ray = 0.75 * (1.0 + mu * mu) / (4.0 * PI), g = 0.62;
  float mie = (0.75 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) + 0.25 * 0.91 / pow(1.09 + 0.6 * mu, 1.5)) / (4.0 * PI);
  vec3 tg = THICK_G * uThin, td = THICK_D * uThin, add = vec3(0.0); vec2 o = vec2(0.0);
  for (int i = 0; i < STEPS; i++) {
    float a = float(i) / float(STEPS), b = float(i + 1) / float(STEPS), p, q;
    if (down) { p = 1.0 - (1.0 - a) * (1.0 - a); q = 1.0 - (1.0 - b) * (1.0 - b); }                  // most of it lies near the ground
    else { a = 2.0 * a - 1.0; b = 2.0 * b - 1.0; p = 0.5 + 0.5 * a * abs(a); q = 0.5 + 0.5 * b * abs(b); }   // or in the middle of the way
    float dt = (q - p) * (t1 - t0); vec3 x = eye + d * mix(t0, t1, 0.5 * (p + q));
    float r = length(x), ms = dot(x, uSun) / r; vec2 e = exp(-max(r - 1.0, 0.0) / vec2(GAS, DUST)), n = e / vec2(GAS, DUST) * dt, s = e * toSun(r, ms);
    o += 0.5 * n;
    vec3 T = exp(-tg * (o.x + s.x) - td * (o.y + s.y)), more = 0.10 * exp(-tg * o.x - td * o.y) * clamp((ms + 0.12) / 0.5, 0.0, 1.0) / (4.0 * PI);
    add += tg * n.x * (ray * T + more) + td * WHITE_D * n.y * (mie * T + more);
    o += 0.5 * n;
  }
  left = exp(-tg * o.x - td * o.y);
  return add * PI;
}
vec3 screen(vec3 v) {
  if (uLinear > 0.5) return v;
  const mat3 A = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 B = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  v = clamp((log2(A * max(v * exp2(uStops), 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  v = v * (v * (v * (v * (v * (15.5 * v - 40.14) + 31.96) - 6.868) + 0.4298) + 0.1191) - 0.00232;
  v = clamp(v, 0.0, 1.0); float y = pow(dot(v, vec3(0.2126, 0.7152, 0.0722)), 1.45);
  return clamp(B * (y + 1.30 * (pow(v, vec3(1.45)) - y)), 0.0, 1.0);
}
float grain(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z) - 0.5; }`;

const ground = /* glsl */ `
uniform samplerCube uHeight; uniform float uTall;
/** The cells of the six faces are at equal angles; those of a cube map of the card are not. */
vec3 turned(vec3 v) { vec3 a = abs(v); float m = max(a.x, max(a.y, a.z)); v /= m; vec3 w = atan(v) * 1.27323954; return vec3(a.x == m ? v.x : w.x, a.y == m && a.x != m ? v.y : w.y, a.z == m && a.x != m && a.y != m ? v.z : w.z); }
float level(vec3 p) { return textureLod(uHeight, turned(p), 0.0).r; }`;

export const planetVertex = /* glsl */ `
${ground}
varying vec3 vP, vW; varying vec2 vUv;
#ifdef REGION
uniform sampler2D uOwn; uniform float uGrown;
#endif
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vP = normalize(position); vUv = uv; float h = level(vP);
#ifdef REGION
  h = mix(h, textureLod(uOwn, uv, 0.0).r, uGrown);
#endif
  vW = vP * (1.0 + h * uTall / 6000.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
  #include <logdepthbuf_vertex>
}`;

export const planetFragment = /* glsl */ `
precision highp float;
${air}
${ground}
uniform samplerCube uColour, uDust; uniform float uMap, uTurned, uThick; uniform vec3 uStorm, uAcross;
varying vec3 vP, vW; varying vec2 vUv;
#ifdef REGION
uniform sampler2D uLit; uniform float uGrown; uniform vec3 uLitFrom;
#else
uniform vec3 uC, uE, uN; uniform float uHole;
#endif
#include <logdepthbuf_pars_fragment>
/** How coarse the picture of the storms may be there: worked out once, before any branch. */
float fine = 0.0;
/** The dust of the storms; the great one turns, faster in its middle. */
float dust(vec3 p) {
  float far = acos(clamp(dot(p, uStorm), -1.0, 1.0)) / 0.175, k = -uTurned * (1.0 - smoothstep(0.9, 1.7, far)) / (0.55 + far), s = sin(k), c = cos(k);
  if (far < 1.7) p = p * c + cross(uStorm, p) * s + uStorm * dot(uStorm, p) * (1.0 - c);
  float d = textureLod(uDust, turned(p), fine).r; return d * d * uThick;
}
/** What rough sand sends back, against a smooth one (the rough diffuse of Cycles, 0.6): more towards the sun, less away from it. nl, nv, lv: between the ground, the sun and the eye. */
vec3 rough(vec3 c, float nl, float nv, float lv) {
  nl = clamp(nl, 0.02, 1.0); nv = clamp(nv, 0.02, 1.0);
  const float A = 0.271253, B = 0.162752, MEAN = 0.889308;
  float t = lv - nl * nv; if (t > 0.0) t /= max(nl, nv);
  vec2 n = vec2(nl, nv), s = sqrt(1.0 - n * n), e = PI * A + B * (s * (acos(n) - 0.6666667 - s * n) + 0.6666667 * s / n * (1.0 - s * s * s));
  return vec3(1.02, 1.0, 0.98) * (PI * (A + B * t) + c * MEAN / (1.0 - c * (1.0 - MEAN)) * (1.0 - e.x) * (1.0 - e.y) / (1.0 - MEAN));
}
void main() {
  #include <logdepthbuf_fragment>
  vec3 P = normalize(vP);
#ifndef REGION
  if (uHole > 0.0 && dot(P, uC) > 0.9 && max(abs(dot(P, uE)), abs(dot(P, uN))) < uHole) discard;
#endif
  fine = max(log2(max(length(dFdx(P)), length(dFdy(P))) * 326.0), 0.0);
  float mu = dot(P, uSun), tall = uTall / 6000.0;
  vec3 a = normalize(cross(P, vec3(0.0, 1.0, 0.0))), b = cross(P, a), v;
  vec3 colour = textureCube(uColour, turned(P)).rgb;
  float e = CELL, hx = level(normalize(P + e * a)) - level(normalize(P - e * a)), hy = level(normalize(P + e * b)) - level(normalize(P - e * b));
  vec3 N = normalize(P - (a * hx + b * hy) * tall / (2.0 * e)), side = uSun - P * mu; float slant = length(side); side /= max(slant, 1e-6);
  float lit = max(dot(N, uSun), 0.0);
#if SHADOW > 0
  if (lit > 0.0 && mu < 0.75 && uTall > 3.0) {                                                                   // the shadows of the mountains
    float h = level(P) + 0.05, up = mu / max(slant, 1e-3), free = 1.0;
    for (int i = 1; i <= SHADOW; i++) { float s = 0.0022 * float(i) * (1.0 + 0.16 * float(i)); free = min(free, 0.5 + (h * tall + s * up + 0.5 * s * s - level(normalize(P + side * s)) * tall) / (s * 0.06)); }
    lit *= clamp(free, 0.0, 1.0);
  }
#endif
  vec3 V = normalize(cameraPosition - vW); float lv = dot(V, uSun);
  v = colour * lit * rough(colour, dot(N, uSun), dot(N, V), lv);
#ifdef REGION
  vec2 off = abs(vUv - 0.5); float mine = uGrown * (1.0 - smoothstep(0.36 + 0.10 * uGrown, 0.492, max(off.x, off.y)));                // its edge melts into the planet
  v = mix(v, texture2D(uLit, vUv).rgb * clamp(mu / max(dot(P, uLitFrom), 0.05), 0.0, 3.5) * rough(colour, mu, dot(P, V), lv), mine);         // on the way down, the sun is not yet where it was drawn
#endif
  // the storms hide the ground, have a relief of their own, and throw a shadow
  float t = dust(P), far = min(slant / max(mu, 0.12), 5.0), high = 6.5 * 5.0 / 6000.0, shade = 0.0;
#ifdef REGION
  high = mix(high, 6.5 * uTall / 6000.0, uGrown);
#endif
  if (t > 0.01 || uTall > 3.0) {
    shade = max(dust(normalize(P + side * high * 0.45 * far)), dust(normalize(P + side * high * far))) - t - 0.1;
    shade = max(shade, 0.0) * smoothstep(0.02, 0.2, mu); v *= exp(-0.75 * shade);
    float f = 3.2e-3;
    #define UP(q) (high * sqrt(min(dust(normalize(q)), 3.5) / 2.0 + 0.02))
    vec3 M = normalize(P - a * (UP(P + f * a) - UP(P - f * a)) / (2.0 * f) - b * (UP(P + f * b) - UP(P - f * b)) / (2.0 * f));
    vec3 own = vec3(0.74, 0.505, 0.305) * (max(dot(M, uSun), 0.0) * 0.85 + 0.15 * max(mu, 0.0)) * exp(-0.5 * shade);
    v = mix(v, own, 1.0 - exp(-max(t - 0.05, 0.0) * 1.25));
  }
  if (uMap > 0.0) {                                                                                              // the map: a line every 500 m, a bolder one every 2,500
    float h = level(P), w = max(length(vec2(dFdx(h), dFdy(h))), 1e-5), ink = 0.0;
    #define LINE(step, thick, much) ink = max(ink, much * clamp((step / w - 3.0) / 6.0, 0.0, 1.0) * clamp(thick - abs(fract(h / step + 0.5) - 0.5) * step / w + 0.5, 0.0, 1.0));
    LINE(0.5, 0.7, 0.42) LINE(2.5, 1.3, 0.85)
    vec3 calm = 0.55 * v + 0.45 * dot(v, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.16, 0.98, 0.76);
    calm = calm * (1.0 - 0.35 * ink) + ink * vec3(0.95, 0.52, 0.20) * (0.10 + 0.55 * clamp(mu, 0.0, 1.0));
    vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    v = mix(v, calm, smoothstep(-0.10, 0.10, uMap * 1.2 - 0.1 - (0.5 + 0.5 * dot(P, right))));
  }
  vec2 S = toSun(1.0, mu); vec3 left, d = vW - cameraPosition; float hit = length(d); d /= hit;
  v *= exp(-THICK_G * uThin * S.x - 0.8 * THICK_D * uThin * S.y);
  float B = dot(cameraPosition, d), q = B * B - dot(cameraPosition, cameraPosition) + TOP * TOP;
  vec3 add = air(cameraPosition, d, max(-B - sqrt(max(q, 0.0)), 0.0), hit, true, left);
  v = screen(v * left + add);
  gl_FragColor = vec4(v + grain(gl_FragCoord.xy) / 170.0, 1.0);
}`;

/** The air beyond the edge of the planet. Its light is added; what is behind it loses some. */
export const rimVertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vW;
void main() {
  vW = position;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;

export const rimFragment = /* glsl */ `
precision highp float;
${air}
varying vec3 vW;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vW - cameraPosition), left; float B = dot(cameraPosition, d), q = B * B - dot(cameraPosition, cameraPosition) + TOP * TOP;
  if (q <= 0.0) discard;
  vec3 v = air(cameraPosition, d, max(-B - sqrt(q), 0.0), -B + sqrt(q), false, left);
  gl_FragColor = vec4(screen(v), dot(left, vec3(0.3333)));
}`;

export const starVertex = /* glsl */ `
attribute vec2 star;
uniform float uPixel, uMap;
varying vec3 vColour;
void main() {
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
  gl_Position.z = 0.0;
  gl_PointSize = uPixel * (1.1 + 1.3 * star.x);
  vColour = star.x * (1.0 - uMap) * mix(vec3(1.0, 0.86, 0.72), vec3(0.88, 0.94, 1.0), star.y);
}`;

export const starFragment = /* glsl */ `
varying vec3 vColour;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  gl_FragColor = vec4(vColour * exp(-2.5 * dot(p, p)), 1.0);
}`;
