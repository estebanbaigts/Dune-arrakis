/**
 * Arrakis seen from space, and its seven regions, in a Three.js scene: an example for whoever puts it in the site. It is not used by Blender, nor by any other file here.
 *
 *   const planet = await loadPlanet('models/planet/', renderer, { light: phone, onProgress });     // six to eight megabytes; four on a phone
 *   scene.add(planet.root);                       // a ball of radius 1: north is +y; it holds the ground, the air and the stars
 *   const trip = new Voyage(planet, camera);      // the camera: turn, come closer, go down to a region (optional: any camera will do)
 *   trip.turn(dx, dy);  trip.zoom(k);             // a drag, in pixels; the wheel or two fingers (k > 1: farther)
 *   await trip.visit('erg');  await trip.leave(); // down to a region (it is fetched on the way, one megabyte and a half), and back
 *   planet.map = 1;                               // 0..1: the lines of height come over the ground
 *   trip.update(dt);  planet.update(dt, camera);  // every frame, then renderer.render(scene, camera)
 *   planet.regions.erg                            // { fr, en, about, holds, lat, lon, middle, wide, ... }: what is written on the site, and where
 *   planet.where('erg', camera, target)           // its place on the screen, -1..1; z: 1 seen in full, 0 behind the planet
 *   planet.at(ndc, camera)                        // { lat, lon, region } under the mouse or the finger, or null
 *   planet.sun, planet.stops, planet.tall, planet.thin     // the sun (towards it), the exposure, how many times too high the relief is, how thick the air
 *
 * The colours that come out are those of the screen (tone curve and sRGB in the shader, as in the pictures of Blender): draw it straight to the canvas, without tone mapping
 * after it. With `planet.linear = true` the light comes out linear and without exposure, for a site that has its own curve.
 * Tried with three 0.188. More in docs/MATERIALS.md, "Planet".
 */
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CubeTexture, CustomBlending, DataTexture, DataUtils, Group, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, OneFactor, Points, RedFormat, ShaderMaterial, SphereGeometry, SrcAlphaFactor, SRGBColorSpace, Texture, Vector2, Vector3, Vector4 } from 'three';

const RAD = Math.PI / 180, v3 = (a) => new Vector3(...a), smooth = (x) => { x = Math.min(Math.max(x, 0), 1); return x * x * x * (x * (x * 6 - 15) + 10); };
export const place = (lat, lon, r = 1) => new Vector3(Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)).multiplyScalar(r);

// ================================================================================================================ GLSL
const AIR = /* glsl */ `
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

const GROUND = /* glsl */ `
uniform samplerCube uHeight; uniform float uTall;
/** The cells of the six faces are at equal angles; those of a cube map of the card are not. */
vec3 turned(vec3 v) { vec3 a = abs(v); float m = max(a.x, max(a.y, a.z)); v /= m; vec3 w = atan(v) * 1.27323954; return vec3(a.x == m ? v.x : w.x, a.y == m && a.x != m ? v.y : w.y, a.z == m && a.x != m && a.y != m ? v.z : w.z); }
float level(vec3 p) { return textureLod(uHeight, turned(p), 0.0).r; }`;

const VERT = /* glsl */ `
${GROUND}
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

const FRAG = /* glsl */ `
precision highp float;
${AIR}
${GROUND}
uniform samplerCube uColour, uDust; uniform float uMap, uTurned, uThick; uniform vec3 uStorm, uAcross;
varying vec3 vP, vW; varying vec2 vUv;
#ifdef REGION
uniform sampler2D uLit; uniform float uGrown; uniform vec3 uLitFrom;
#else
uniform vec3 uC, uE, uN; uniform float uHole;
#endif
#include <logdepthbuf_pars_fragment>
/** The dust of the storms; the great one turns, faster in its middle. */
float dust(vec3 p) {
  float far = acos(clamp(dot(p, uStorm), -1.0, 1.0)) / 0.175, k = -uTurned * (1.0 - smoothstep(0.9, 1.7, far)) / (0.55 + far), s = sin(k), c = cos(k);
  if (far < 1.7) p = p * c + cross(uStorm, p) * s + uStorm * dot(uStorm, p) * (1.0 - c);
  float d = textureCube(uDust, turned(p)).r; return d * d * uThick;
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
const RIM = /* glsl */ `
precision highp float;
${AIR}
varying vec3 vW;
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  vec3 d = normalize(vW - cameraPosition), left; float B = dot(cameraPosition, d), q = B * B - dot(cameraPosition, cameraPosition) + TOP * TOP;
  if (q <= 0.0) discard;
  vec3 v = air(cameraPosition, d, max(-B - sqrt(q), 0.0), -B + sqrt(q), false, left);
  gl_FragColor = vec4(screen(v), dot(left, vec3(0.3333)));
}`;

// ================================================================================================================ files
async function bytes(url, onBytes) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  if (!onBytes || !r.body) return new Uint8Array(await r.arrayBuffer());
  const parts = []; let n = 0;
  for (const reader = r.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; onBytes(value.length); }
  const out = new Uint8Array(n); n = 0; for (const p of parts) { out.set(p, n); n += p.length; }
  return out;
}
/** Heights: gzip, low bytes then high bytes, each cell less the one before it on its row. A server may already have opened them. */
async function heights(url, side, { step, low }, onBytes) {
  let b = await bytes(url, onBytes);
  if (b[0] === 0x1f && b[1] === 0x8b) b = new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const n = b.length / 2, out = new Uint16Array(n);
  for (let k = 0, h = 0; k < n; k++) { if (k % side === 0) h = 0; h = (h + (b[k] | (b[k + n] << 8))) & 65535; out[k] = DataUtils.toHalfFloat(low + h * step / 1000); }
  return out;
}
const picture = async (url, onBytes) => createImageBitmap(new Blob([await bytes(url, onBytes)], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

function cube(images, options) {
  const t = Object.assign(new CubeTexture(images), { minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, generateMipmaps: true, ...options });
  t.needsUpdate = true; return t;
}

/** The six faces of a cube blown into a ball, n squares a side. */
function ball(n) {
  const P = new Float32Array(6 * (n + 1) ** 2 * 3), I = new Uint32Array(36 * n * n); let p = 0, q = 0;
  for (let f = 0; f < 6; f++) for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const s = Math.tan((2 * j / n - 1) * Math.PI / 4), t = Math.tan((2 * i / n - 1) * Math.PI / 4);
    const v = [[1, -t, -s], [-1, -t, s], [s, 1, t], [s, -1, -t], [s, -t, 1], [-s, -t, -1]][f], l = Math.hypot(...v);
    if (i < n && j < n) { const a = p / 3, b = a + 1, c = a + n + 1, d = c + 1; I.set([a, c, b, b, c, d], q); q += 6; }
    P.set([v[0] / l, v[1] / l, v[2] / l], p); p += 3;
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setIndex(new BufferAttribute(I, 1)); return g;
}
function patch(r, n) {
  const P = new Float32Array((n + 1) ** 2 * 3), U = new Float32Array((n + 1) ** 2 * 2), I = new Uint32Array(6 * n * n), c = v3(r.middle), e = v3(r.east), u = v3(r.north), v = new Vector3(); let k = 0, q = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++, k++) {
    v.copy(c).addScaledVector(e, (j / n - 0.5) * r.wide / 6000).addScaledVector(u, (0.5 - i / n) * r.wide / 6000).normalize().toArray(P, 3 * k); U[2 * k] = j / n; U[2 * k + 1] = i / n;
    if (i < n && j < n) { I.set([k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2], q); q += 6; }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('uv', new BufferAttribute(U, 2)); g.setIndex(new BufferAttribute(I, 1)); return g;
}
function sky(uniforms, pixel) {
  const n = 2600, P = new Float32Array(n * 3), A = new Float32Array(n * 2); let s = 7;
  const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  for (let k = 0; k < n; k++) { const y = 2 * r() - 1, a = 2 * Math.PI * r(), w = Math.sqrt(1 - y * y); P.set([w * Math.cos(a), y, w * Math.sin(a)], 3 * k); A[2 * k] = 0.28 + 1.6 * r() ** 12; A[2 * k + 1] = r(); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(P, 3)); g.setAttribute('star', new BufferAttribute(A, 2));
  const m = new ShaderMaterial({ uniforms, depthWrite: false, depthTest: false, blending: AdditiveBlending,                          // drawn first: the planet hides them
    vertexShader: `attribute vec2 star; uniform float uPixel, uMap; varying vec3 c; void main() { gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position.z = 0.0; gl_PointSize = uPixel * (1.1 + 1.3 * star.x); c = star.x * (1.0 - uMap) * mix(vec3(1.0, 0.86, 0.72), vec3(0.88, 0.94, 1.0), star.y); }`,
    fragmentShader: `varying vec3 c; void main() { vec2 p = gl_PointCoord * 2.0 - 1.0; gl_FragColor = vec4(c * exp(-2.5 * dot(p, p)), 1.0); }` });
  uniforms.uPixel = { value: pixel }; const o = new Points(g, m); o.frustumCulled = false; o.renderOrder = -2; return o;
}

// ================================================================================================================ the planet
export async function loadPlanet(base, renderer, { light = false, onProgress } = {}) {
  let done = 0; const whole = light ? 2.22e6 : 7.73e6, tell = onProgress && ((n) => { done += n; onProgress(Math.min(done / whole, 1)); });
  const table = JSON.parse(new TextDecoder().decode(await bytes(`${base}planet.json`))), more = light ? '_light' : '', side = light ? 512 : 1024;
  const [relief, dust, ...faces] = await Promise.all([heights(`${base}relief${more}.bin`, side, table, tell), picture(`${base}dust.webp`, tell), ...[0, 1, 2, 3, 4, 5].map((f) => picture(`${base}colour_${f}${more}.webp`, tell))]);
  const cut = await Promise.all([0, 1, 2, 3, 4, 5].map((f) => createImageBitmap(dust, (f % 3) * 512, f > 2 ? 512 : 0, 512, 512)));
  dust.close();
  const many = Math.min(renderer.capabilities.getMaxAnisotropy(), light ? 2 : 8);
  const storm = place(...table.storm.at), pixel = renderer.getPixelRatio();
  const shared = {
    uSun: { value: place(22, -40) }, uThin: { value: 1 }, uStops: { value: 1.2 }, uLinear: { value: 0 }, uTall: { value: table.tall }, uMap: { value: 0 }, uTurned: { value: 0 }, uThick: { value: table.dust }, uStorm: { value: storm },
    uHeight: { value: cube([0, 1, 2, 3, 4, 5].map((f) => { const t = new DataTexture(relief.subarray(f * side * side, (f + 1) * side * side), side, side, RedFormat, HalfFloatType); t.needsUpdate = true; return t; }), { format: RedFormat, type: HalfFloatType, generateMipmaps: false, minFilter: LinearFilter }) },
    uColour: { value: cube(faces, { colorSpace: SRGBColorSpace, anisotropy: many }) }, uDust: { value: cube(cut) },
  };
  const defines = { STEPS: light ? 8 : 12, SHADOW: light ? 0 : 6, CELL: (Math.PI / 2 / side).toFixed(6) };
  const hole = { uC: { value: new Vector3() }, uE: { value: new Vector3() }, uN: { value: new Vector3() }, uHole: { value: 0 } };
  const root = new Group(), ground = new Mesh(ball(light ? 96 : 192), new ShaderMaterial({ defines, uniforms: { ...shared, ...hole }, vertexShader: VERT, fragmentShader: FRAG }));
  const rim = new Mesh(new SphereGeometry(1.0485, light ? 96 : 160, light ? 64 : 100), new ShaderMaterial({ defines: { ...defines, STEPS: light ? 10 : 18 }, uniforms: shared, side: BackSide, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: SrcAlphaFactor, fragmentShader: RIM,
    vertexShader: '#include <common>\n#include <logdepthbuf_pars_vertex>\nvarying vec3 vW; void main() { vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);\n#include <logdepthbuf_vertex>\n}' }));
  const stars = sky(shared, pixel);
  ground.frustumCulled = rim.frustumCulled = false; rim.renderOrder = 1; root.add(stars, ground, rim);

  const ready = new Map(), M = new Matrix4(), A = new Vector3(), B = new Vector3();
  let clock = 0, shown = null;
  const planet = {
    root, regions: table.regions, credits: table.credits, light, sun: shared.uSun.value,
    get map() { return shared.uMap.value; }, set map(v) { shared.uMap.value = v; },
    get stops() { return shared.uStops.value; }, set stops(v) { shared.uStops.value = v; },
    get tall() { return shared.uTall.value; }, set tall(v) { shared.uTall.value = v; },
    get thin() { return shared.uThin.value; }, set thin(v) { shared.uThin.value = v; },
    get linear() { return shared.uLinear.value > 0.5; }, set linear(v) { shared.uLinear.value = v ? 1 : 0; },
    /** Fetches a region. It stays in memory until another one is shown. */
    fetch(name) {
      if (!ready.has(name)) ready.set(name, (async () => {
        const r = table.regions[name], [h, lit] = await Promise.all([heights(`${base}${name}.bin`, 512, table), picture(`${base}${name}${more}.webp`)]);
        const own = Object.assign(new DataTexture(h, 512, 512, RedFormat, HalfFloatType), { minFilter: LinearFilter, magFilter: LinearFilter, needsUpdate: true });
        const t = Object.assign(new Texture(lit), { colorSpace: SRGBColorSpace, flipY: false, anisotropy: many, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, needsUpdate: true });
        const mesh = new Mesh(patch(r, light ? 255 : 511), new ShaderMaterial({ defines: { ...defines, REGION: 1 }, uniforms: { ...shared, uOwn: { value: own }, uLit: { value: t }, uGrown: { value: 0 }, uLitFrom: { value: v3(r.sun) } }, vertexShader: VERT, fragmentShader: FRAG }));
        mesh.frustumCulled = false; renderer.initTexture(t); return mesh;
      })().catch((e) => { ready.delete(name); throw e; }));
      return ready.get(name);
    },
    /** Lays a region in its place. grown, 0..1: from the coarse ground of the planet to its own. null: takes it away. */
    async show(name) {
      const mesh = name && await planet.fetch(name);
      if (shown && shown !== mesh) root.remove(shown);
      for (const [k, p] of ready) if (k !== name) { ready.delete(k); p.then((o) => { o.geometry.dispose(); o.material.uniforms.uOwn.value.dispose(); o.material.uniforms.uLit.value.dispose(); o.material.dispose(); }, () => {}); }
      shown = mesh || null; hole.uHole.value = 0;
      if (!shown) return;
      const r = table.regions[name];
      hole.uC.value.fromArray(r.middle); hole.uE.value.fromArray(r.east); hole.uN.value.fromArray(r.north); hole.uHole.value = 0.494 * r.wide / 6000; root.add(shown);
    },
    get grown() { return shown ? shown.material.uniforms.uGrown.value : 0; }, set grown(v) { if (shown) shown.material.uniforms.uGrown.value = v; },
    where(name, camera, out = new Vector3()) {
      const m = A.fromArray(table.regions[name].middle), up = B.copy(camera.position).sub(m).normalize().dot(m);
      return out.copy(m).multiplyScalar(1 + 0.4 * planet.tall / 6000).project(camera).setZ(Math.min(Math.max((up - 0.05) / 0.2, 0), 1));
    },
    at(ndc, camera) {
      const d = A.set(ndc.x, ndc.y, 0.5).unproject(camera).sub(camera.position).normalize(), o = camera.position, b = o.dot(d), q = b * b - o.lengthSq() + 1;
      if (q < 0) return null;
      const p = B.copy(o).addScaledVector(d, -b - Math.sqrt(q)); let region = null, near = Infinity;
      for (const [k, r] of Object.entries(table.regions)) { const far = Math.acos(Math.min(p.dot(v3(r.middle)), 1)) * 6000; if (far < Math.max(0.75 * r.wide, 330) && far < near) { near = far; region = k; } }
      return { lat: Math.asin(p.y) / RAD, lon: Math.atan2(p.x, p.z) / RAD, region };
    },
    update(dt, camera) {
      clock += dt; shared.uTurned.value = 0.55 * Math.sin(clock * 0.035);                                     // the great storm
      shared.uPixel.value = renderer.getPixelRatio();
    },
    dispose() { planet.show(null); ground.geometry.dispose(); ground.material.dispose(); rim.geometry.dispose(); rim.material.dispose(); stars.geometry.dispose(); stars.material.dispose(); for (const k of ['uHeight', 'uColour', 'uDust']) shared[k].value.dispose(); },
  };
  return planet;
}

// ================================================================================================================ the camera
/** Turns round the planet, comes closer, and goes down to a region. */
export class Voyage {
  constructor(planet, camera, { lat = 12, lon = 28, far = 5.0 } = {}) {
    Object.assign(this, { planet, camera, lat, lon, far, wantLat: lat, wantLon: lon, wantFar: far, spin: 0, name: null, along: 0, look: { x: 0, y: 0, near: 0, wx: 0, wy: 0, wn: 0 } });
    this.fov = 26;                                                                                            // degrees, up and down, on a screen wider than high
  }
  get busy() { return this.name !== null && this.along < 1 || this.back; }
  turn(dx, dy) {
    if (this.busy) return;
    if (this.name) { const l = this.look; l.wx = Math.min(Math.max(l.wx - dx * 0.0016, -1), 1); l.wy = Math.min(Math.max(l.wy + dy * 0.0020, -1), 1); return; }
    const k = 0.075 * Math.max(this.far - 1, 0.25); this.wantLon -= dx * k * 1.2; this.wantLat = Math.min(Math.max(this.wantLat + dy * k, -84), 84); this.rest = 0;
  }
  zoom(k) {
    if (this.busy) return;
    if (this.name) { this.look.wn = Math.min(Math.max(this.look.wn - Math.log(k) * 0.9, -0.4), 1); return; }
    this.wantFar = Math.min(Math.max(1 + (this.wantFar - 1) * k, 1.32), 8);
  }
  async visit(name) {
    if (this.busy || this.name === name) return;
    if (this.name) await this.leave();
    const r = this.planet.regions[name];
    this.wantLat = r.lat * 0.92; this.wantLon = r.lon + 360 * Math.round((this.wantLon - r.lon) / 360); this.target = name;                  // it turns towards it while it is fetched
    try { await this.planet.show(name); } finally { this.target = null; }
    Object.assign(this.look, { x: 0, y: 0, near: 0, wx: 0, wy: 0, wn: 0 }); this.name = name; this.along = 0;
    await new Promise((ok) => { this.arrived = ok; });
  }
  async leave() {
    if (!this.name || this.busy) return;
    const r = this.planet.regions[this.name]; this.lat = this.wantLat = r.lat * 0.92; this.lon = this.wantLon = r.lon; this.far = this.wantFar = 3.4; this.back = true;
    await new Promise((ok) => { this.left = ok; });
  }
  update(dt) {
    const { planet, camera, look: l } = this, k = 1 - Math.exp(-dt * 4.5), wide = camera.aspect;
    this.lat += (this.wantLat - this.lat) * k; this.lon += (this.wantLon - this.lon) * k; this.far += (this.wantFar - this.far) * k;
    this.rest = (this.rest ?? 9) + dt; if (!this.name && !this.target && this.rest > 4 && !this.still) this.wantLon -= dt * 0.9 * Math.min((this.rest - 4) / 3, 1);            // it turns by itself
    const far = 1 + (this.far - 1) * Math.max(1, 1.12 / wide), eye = place(this.lat, this.lon, far), to = new Vector3(), up = new Vector3(0, 1, 0), sun = place(20, this.lon - 42);
    let fov = this.fov, tall = 8, thin = 1, stops = 1.2;
    if (this.name) {
      this.along = Math.min(Math.max(this.along + (this.back ? -1 : 1) * dt / 5.2, 0), 1);
      const r = planet.regions[this.name], t = smooth(this.along), low = smooth((this.along - 0.12) / 0.88), c = v3(r.middle);
      l.x += (l.wx - l.x) * k; l.y += (l.wy - l.y) * k; l.near += (l.wn - l.near) * k;
      // from there one may lean to each side, look farther or straight down, and come closer
      const E = v3(r.eye), T = v3(r.to), size = r.wide / 6000, flat = T.clone().sub(E); flat.addScaledVector(c, -flat.dot(c)).normalize(); const right = flat.clone().cross(c);
      E.addScaledVector(right, l.x * 0.20 * size).addScaledVector(c, (l.y * 0.10 - Math.max(l.near, 0) * 0.13 - Math.min(l.near, 0) * 0.25) * size).addScaledVector(flat, (l.near * 0.13 + l.y * 0.10) * size); T.addScaledVector(right, l.x * 0.12 * size).addScaledVector(flat, l.near * 0.10 * size);
      const up1 = E.clone().normalize(), high = Math.exp(Math.log(far - 1) * (1 - t) + Math.log(E.length() - 1) * t);
      eye.normalize().lerp(up1, t).normalize().multiplyScalar(1 + high);
      to.copy(T).multiplyScalar(low); up.lerp(flat.add(up1), low).normalize(); if (this.along === 1) up.copy(up1);
      sun.lerp(v3(r.sun), t).normalize(); const narrow = 2 * Math.atan(18 / r.lens / Math.max(wide, 1.15)) / RAD; fov += (narrow - fov) * t; tall += (r.tall - tall) * t; thin += (r.thin - thin) * t; stops += (r.stops - stops) * t;
      planet.grown = smooth((this.along - 0.22) / 0.5);
      if (this.back && this.along === 0) { this.back = false; this.name = null; this.rest = 0; planet.show(null); this.left?.(); } else if (this.along === 1) this.arrived?.();
    }
    planet.sun.copy(sun); planet.tall = tall; planet.thin = thin; planet.stops = stops;
    camera.position.copy(eye); camera.up.copy(up); camera.lookAt(to); camera.fov = fov;
    const over = eye.length() - 1; camera.near = Math.max(over * 0.15, 0.002); camera.far = eye.length() + 1.2; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  }
}
