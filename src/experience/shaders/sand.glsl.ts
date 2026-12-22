import { lightPars } from './light.glsl';

// The sand of the erg: real-time version of MAT_ErgSand
// (production/blender/scripts/lib/sand_shader.py): same palette, same masks,
// same relief amplitudes, same energy-preserving Oren-Nayar diffuser.

export const sandVertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vUv;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = mat3(modelMatrix) * normal;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

export const sandFragment = /* glsl */ `
${lightPars}
uniform sampler2D uMasks;      // G bare reg, B spice
uniform sampler2D uRelief;     // R crest, G trough, B slip face
uniform sampler2D uRipples;    // slope east, slope north, skyline towards the sun, height
uniform sampler2D uGrain;      // tone, slope east, slope north, number of the grain
uniform sampler2D uNoise;      // four slow noises
uniform float uRippleTile;     // metres
uniform float uRippleRange;    // metres
uniform vec2 uRippleSpread;    // mean square slope, east and north
uniform vec3 uIvory, uBeige, uOchre, uCopper, uBrown, uCompact, uSpice;
uniform float uSharp;          // the finished pixel is that much smaller than the one drawn
uniform sampler2D uShelter;    // share of the sky the stones leave: the word, then the gate
uniform sampler2D uGateShelter;
uniform vec3 uShelterFrame;    // centre (east, south), half-width
uniform vec3 uGateFrame;
uniform float uHeroClip;       // far field only: half-size of the erg it must not cover
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vUv;

const float RIPPLE = 0.085;    // wavelength, metres
const float MEGA = 38.0;       // the same wind, on ripples a stride long

float shelter(vec2 xz, float footprint) {
  vec2 q = (xz - uGateFrame.xy) / uGateFrame.z;
  if (max(abs(q.x), abs(q.y)) < 1.0) return textureLod(uGateShelter, 0.5 + vec2(0.5, -0.5) * q, log2(max(footprint * 512.0 / uGateFrame.z, 1.0))).r;
  q = (xz - uShelterFrame.xy) / uShelterFrame.z;
  return max(abs(q.x), abs(q.y)) < 1.0 ? textureLod(uShelter, 0.5 + vec2(0.5, -0.5) * q, log2(max(footprint * 512.0 / uShelterFrame.z, 1.0))).r : 1.0;
}

// energy-preserving Oren-Nayar at full roughness (Portsmouth, Kutz, Hill 2024)
float eonAlbedo(float mu) {
  float c = 1.0 - mu, c2 = c * c;
  float g = dot(vec4(0.0571085289, 0.491881867, -0.332181442, 0.0714429953), vec4(c, c2, c * c2, c2 * c2));
  return (1.0 + g) / 1.2877934;
}
vec3 eon(vec3 rho, float nl, float nv, float lv) {
  float s = lv - nl * nv;
  float st = s > 0.0 ? s / max(max(nl, nv), 1e-4) : s;
  vec3 single = rho / PI * (1.0 + st) / 1.2877934;
  const float avg = (1.0 + 0.0724882) / 1.2877934;
  vec3 rhoMs = rho * rho * avg / (vec3(1.0) - rho * (1.0 - avg));
  float ms = max(1.0 - eonAlbedo(nv), 1e-4) * max(1.0 - eonAlbedo(nl), 1e-4) / (1.0 - avg);
  return max(single + rhoMs / PI * ms, vec3(0.0));
}

// fine dust coat: linearly transformed cosine sheen (Zeltner, Burley, Chiang
// 2022), analytic fit, the model behind Blender's Sheen
float coatAlbedo(float x, float y) {
  float s = y * (0.0206607 + 1.58491 * y) / (0.0379424 + y * (1.32227 + y));
  float m = y * (-0.193854 + y * (-1.14885 + y * (1.7932 - 0.95943 * y * y))) / (0.046391 + y);
  float o = y * (0.000654023 + (-0.0207818 + 0.119681 * y) * y) / (1.26264 + y * (-1.92021 + y));
  float q = (x - m) / s;
  return exp(-0.5 * q * q) / (s * 2.5066283) + o;
}
float coatLobe(vec3 l, vec3 v, vec3 n, float x, float y) {
  float a = (2.58126 * x + 0.813703 * y) * y / (1.0 + 0.310327 * x * x + 2.60994 * x * y);
  float b = sqrt(max(1.0 - x, 0.0)) * (y - 1.0) * y * y * y / (0.0000254053 + 1.71228 * x - 1.71506 * x * y + 1.34174 * y * y);
  vec3 t = v - n * dot(n, v);
  t /= max(length(t), 1e-3);
  vec3 w = vec3(dot(l, t), dot(l, cross(n, t)), dot(l, n));
  vec3 o = vec3(a * w.x + b * w.z, a * w.y, w.z);
  float d = dot(o, o);
  d = max(d, 1e-5);
  return max(o.z, 0.0) / PI * (a / d) * (a / d);      // cosine included
}
// broad glint of the grain faces; at grazing angles the grains mask one another
float grainGloss(vec3 l, vec3 v, vec3 n, float nl, float nv, float rough, float open_) {
  vec3 h = l + v;                                     // null when the sun is right behind the point
  h /= max(length(h), 1e-3);
  float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
  float a2 = rough * rough * rough * rough;
  float d = a2 / (PI * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0));
  float g = 0.5 / max(nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2), 1e-4);
  float f0 = 0.0256 * open_;
  float eta = (1.0 + sqrt(f0)) / (1.0 - sqrt(f0));
  float c = sqrt(max(eta * eta - 1.0 + vh * vh, 0.0));
  float r = (c - vh) / (c + vh);
  float k = (vh * (c + vh) - 1.0) / (vh * (c - vh) + 1.0);
  return d * g * 0.5 * r * r * (1.0 + k * k);
}

// what the sun gives back towards the eye, for one orientation of the surface
// (spread: mean square slope of what is too small to be drawn)
vec3 sunlit(vec3 rho, vec3 n, vec3 v, float coat, vec3 tint, float rough, vec3 gloss, float spread) {
  float nl = dot(n, uSunDir);
  nl = 0.5 * (nl + sqrt(nl * nl + 0.64 * spread));
  if (nl <= 0.0) return vec3(0.0);
  float nv = max(dot(n, v), 0.02);
  return (eon(rho, nl, nv, dot(uSunDir, v)) + gloss * grainGloss(uSunDir, v, n, nl, nv, rough, 1.0)) * nl * (1.0 - coat)
       + tint * coat * coatLobe(uSunDir, v, n, nv, 0.45);
}

// The simulated tile, laid in patches that never line up: from one patch to
// the next it is shifted, and the highest crest wins, as where two trains of
// ripples meet
vec4 ripples(vec2 at, vec2 dx, vec2 dy, float pick) {
  float i = floor(pick), f = pick - i;
  const vec2 hop = vec2(0.754877666, 0.569840291);
  vec4 a = textureGrad(uRipples, at + fract(hop * i), dx, dy);
  if (f < 0.4) return a;
  vec4 b = textureGrad(uRipples, at + fract(hop * (i + 1.0)), dx, dy);
  return mix(a, b, smoothstep(0.52, 0.88, f + 0.9 * f * (1.0 - f) * (b.a - a.a)));
}
vec3 tilt(vec3 n, vec2 slope) {
  vec3 g = vec3(slope.x, 0.0, -slope.y);
  return normalize(n - g + n * dot(g, n));
}
float tangent(float s) { return s / sqrt(max(1.0 - s * s, 1e-4)); }

void main() {
  if (uHeroClip > 0.0 && max(abs(vWorld.x), abs(vWorld.z)) < uHeroClip) discard;
  vec2 p = vec2(vWorld.x, -vWorld.z);                    // east, north
  vec3 n0 = normalize(vNormalW);
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  vec2 px = dFdx(p) * uSharp, py = dFdy(p) * uSharp;
  float footprint = max(length(px), length(py));
  float along = length(vec2(px.x, py.x));                // metres of wind direction in one pixel

  vec4 masks = texture2D(uMasks, vUv);
  vec3 relief = texture2D(uRelief, vUv).rgb;
  float bare = masks.g, spice = masks.b;
  vec4 slow = texture2D(uNoise, p / 96.0);
  vec2 bend = textureLod(uNoise, p / 230.0, 4.0).rg - 0.5; // the wind turns a little from place to place
  float steep = 1.0 - smoothstep(0.84, 0.93, n0.y);

  // ---- relief finer than the mesh. Every layer melts into its own average
  // before a pixel is too coarse for it
  vec3 n = n0;
  float past = 1.0;                                      // sun that gets past the neighbouring crests
  float megaSeen = 1.0 - smoothstep(0.16, 0.5, along / (RIPPLE * MEGA));
  float mega = 0.62 * smoothstep(0.950, 0.990, n0.y) * (1.0 - 0.7 * bare) * smoothstep(0.40, 0.60, slow.g);
  float swell = 0.5;
  vec2 lost = uRippleSpread * mega * mega * (1.0 - megaSeen);
  if (mega * megaSeen > 0.004) {
    float k = 1.0 / (uRippleTile * MEGA);
    vec4 m = ripples((p + bend * vec2(26.0, 8.0)) * k, px * k, py * k, bend.x * 16.0 + 31.0);
    float up = tangent(dot(n, uSunDir));
    past *= mix(1.0, smoothstep(-0.016, 0.016, up - m.z * mega), megaSeen);
    n = tilt(n, m.xy * mega);
    swell = mix(0.5, m.a, megaSeen);
  }
  float rippleSeen = 1.0 - smoothstep(0.24, 0.72, along / RIPPLE);
  float ripple = smoothstep(0.885, 0.965, n0.y) * (1.0 - 0.85 * bare) * mix(0.35, 1.05, smoothstep(0.32, 0.62, slow.b));
  float crest = 0.5;
  if (ripple * rippleSeen > 0.004) {
    float k = 1.0 / uRippleTile;
    vec2 at = (p + bend * vec2(15.0, 4.0)) * k;
    vec2 dx = px * k, dy = py * k;
    float pick = bend.y * 60.0 + 77.0;
    // seen at an angle the crests hide the hollows: slide along the eye's ray
    float near_ = 1.0 - smoothstep(8.0, 14.0, dist);
    if (near_ > 0.0) {
      vec2 ray = vec2(v.x, -v.z) / max(v.y, 0.16) * uRippleRange * ripple * near_ * k;
      vec2 from = at, shift = fract(vec2(0.754877666, 0.569840291) * floor(pick + 0.3));
      float level = log2(max(footprint * k * 1024.0, 1.0)) * 0.6;
      for (int i = 0; i < 2; i++) at = from - ray * (1.0 - textureLod(uRipples, at + shift, level).a);
    }
    vec4 r = ripples(at, dx, dy, pick);
    float up = tangent(dot(n, uSunDir));
    past *= mix(1.0, smoothstep(-0.018, 0.018, up - r.z * ripple), rippleSeen);
    n = tilt(n, r.xy * ripple);
    crest = mix(0.5, r.a, rippleSeen * ripple);
  }
  lost += uRippleSpread * ripple * ripple * (1.0 - rippleSeen);
  // what is too small to be drawn still counts: from low down one mostly sees
  // the faces turned towards the eye, and every crest shades the next one
  float spread = 0.0;
  if (lost.x > 1e-6) {
    vec2 eye = normalize(vec2(v.x, -v.z) + 1e-5), sunward = normalize(vec2(uSunDir.x, -uSunDir.z));
    float t = tangent(clamp(dot(n0, v), 0.0, 0.999)), up = tangent(dot(n0, uSunDir));
    n = tilt(n, -lost * eye / sqrt(t * t + 0.64 * dot(eye * eye, lost)));
    spread = dot(sunward * sunward, lost);
    past *= 1.0 - exp(-1.3 * pow(max(up, 0.0) / sqrt(spread), 1.3));
  }
  // avalanche furrows run straight down the slip faces
  if (steep > 0.02 && footprint < 0.6) {
    vec2 down = normalize(n0.xz * vec2(1.0, -1.0));
    float h = 0.0, w = 0.0;
    vec2 across = vec2(0.0);
    for (int k = 0; k < 4; k++) {
      float a = 0.785398 * float(k);
      vec2 d = vec2(cos(a), sin(a)), s = vec2(-d.y, d.x);
      float share = pow(abs(dot(down, d)), 18.0);
      if (share < 0.03) continue;
      vec2 q = vec2(dot(p, d) / 90.0, dot(p, s) / 11.0);
      float e = max(footprint, 0.03) / 11.0;
      float l = texture2D(uNoise, q - vec2(0.0, e)).r, r = texture2D(uNoise, q + vec2(0.0, e)).r;
      across += share * s * (r - l) / (2.0 * e * 11.0);
      w += share;
    }
    n = tilt(n, across / max(w, 1e-3) * 0.55 * steep * (1.0 - smoothstep(0.1, 0.6, footprint)));
  }
  // grains, and the crumbs they gather in
  float grainSeen = 1.0 - smoothstep(0.004, 0.030, footprint);
  vec4 grain = vec4(0.5);
  if (grainSeen > 0.0) {
    grain = textureGrad(uGrain, p / 0.7, px / 0.7, py / 0.7);
    vec3 crumb = textureGrad(uGrain, vec2(p.y, -p.x) / 3.1 + 0.37, vec2(px.y, -px.x) / 3.1, vec2(py.y, -py.x) / 3.1).rgb;
    vec2 s = (grain.gb - 0.5) * 2.0 * 0.8 + (vec2(-crumb.b, crumb.g) + vec2(0.5, -0.5)) * 2.0 * 0.25;
    n = tilt(n, s * grainSeen);
    grain.r = mix(0.5, grain.r + 0.5 * (crumb.r - 0.5), grainSeen);
  }

  // ---- colour
  float macro = texture2D(uNoise, p / 5000.0).r;
  float meso = texture2D(uNoise, p / 267.0 + 0.31).g;
  vec3 sand = mix(uBeige, uOchre, smoothstep(0.35, 0.65, macro));
  sand = mix(sand, uCopper, 0.35 * smoothstep(0.4, 0.7, meso));
  sand = mix(sand, uIvory, 0.75 * relief.r);
  sand = mix(sand, uIvory, 0.3 * relief.b);
  sand = mix(sand, uCopper, 0.55 * relief.g);
  sand = mix(sand, uCompact, 0.85 * bare);
  sand = mix(sand, uSpice, 0.7 * spice);
  // the wind leaves the coarse, darker grains on the crests
  sand *= 1.0 - 0.16 * (crest - 0.5) - 0.10 * (swell - 0.5) * megaSeen;
  sand *= 0.5 + grain.r;
  // opposition effect: with the sun behind the viewer, grains hide their shadows
  float phaseAngle = sqrt(max(2.0 * (1.0 - dot(v, uSunDir)), 0.0));
  vec3 rho = sand * (1.0 + 0.45 * exp(-phaseAngle / 0.09) + 0.12 * exp(-phaseAngle / 0.5));

  // ---- light
  float nv = max(dot(n, v), 0.02);
  float sun = duneShadow(vWorld + vec3(0.0, 0.12, 0.0)) * past;
  if (sun > 0.0) sun *= stoneShadow(vWorld, n0);
  float open = texture2D(uSkyView, ergTexel(vWorld)).r;
  open = uHeroClip > 0.0 ? 1.0 : open * shelter(vWorld.xz, footprint);
  open *= 1.0 - 0.34 * (0.5 - crest);                    // hollows see less of the sky
  vec3 tint = vec3(1.0, 0.86, 0.68);
  float coat = 0.21 * coatAlbedo(nv, 0.45);
  // dry sand never shines like water: seen from low down its grains hide their
  // flat faces from one another, and what comes through them takes their colour
  vec3 gloss = mix(sand * 1.7, vec3(1.0), 0.6) * smoothstep(0.05, 0.42, dot(n0, v));
  float rough = mix(0.9 + (meso - 0.5) * 0.08, 0.78, 0.8 * bare);
  vec3 light = (rho * mix(1.0, eonAlbedo(nv), 0.8) * (1.0 - coat) + tint * coat) * skyIrradiance(n) * open / PI;
  if (sun > 0.0) {
    light += sunlit(rho, n, v, coat, tint, rough, gloss, spread) * uSunE * sun;
    // a grain in a thousand has a flat face that throws the sun back
    float spark = (1.0 - smoothstep(0.0012, 0.0045, footprint)) * step(0.968, grain.a);
    if (spark > 0.0) {
      vec3 face = normalize(n + 1.1 * (fract(grain.a * vec3(913.7, 2711.3, 5417.9)) - 0.5));
      vec3 h = normalize(uSunDir + v);
      light += uSunE * sun * spark * 1.6 * smoothstep(0.975, 0.998, dot(face, h));
    }
  }
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), packDistance(d));
}`;
