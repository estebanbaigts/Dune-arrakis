// GLSL for the erg sand: the real-time counterpart of the Blender material
// MAT_ErgSand (production/blender/scripts/lib/sand_shader.py).
// Same palette, same masks, same layering order; the procedural detail is
// re-expressed with screen-space bump mapping and filtered by pixel footprint
// so that ripples fade instead of aliasing at distance.

export const sandCommon = /* glsl */ `
uniform sampler2D uMasks;      // R sand depth, G bare reg, B spice, A star dune
uniform sampler2D uRelief;     // R crest convexity, G trough, B slip face
uniform vec3 uIvory;
uniform vec3 uBeige;
uniform vec3 uOchre;
uniform vec3 uCopper;
uniform vec3 uBrown;
uniform vec3 uCompact;
uniform vec3 uSpice;
uniform float uRippleLength;   // metres
uniform float uDetail;         // global detail multiplier (quality tiers)
uniform vec3 uHazeColor;       // display-referred, sampled from the Cycles render
uniform float uVisibility;     // metres
uniform float uHazeStrength;
uniform float uTime;           // seconds
uniform float uHeat;           // 0 cool morning .. 1 midday furnace
uniform vec3 uMirageColor;     // display-referred sky colour near the horizon
uniform float uHeroClip;       // far field only: half-size of the hero erg it must not cover
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec2 vErgUv;

float hash13(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float vnoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float n000 = hash13(i);
  float n100 = hash13(i + vec3(1, 0, 0));
  float n010 = hash13(i + vec3(0, 1, 0));
  float n110 = hash13(i + vec3(1, 1, 0));
  float n001 = hash13(i + vec3(0, 0, 1));
  float n101 = hash13(i + vec3(1, 0, 1));
  float n011 = hash13(i + vec3(0, 1, 1));
  float n111 = hash13(i + vec3(1, 1, 1));
  return mix(mix(mix(n000, n100, u.x), mix(n010, n110, u.x), u.y),
             mix(mix(n001, n101, u.x), mix(n011, n111, u.x), u.y), u.z);
}
float fbm3(vec3 p, int oct) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < 6; i++) {
    if (i >= oct) break;
    s += a * vnoise(p);
    t += a;
    p = p * 2.03 + 17.1;
    a *= 0.5;
  }
  return s / t;
}

// Height of the sand surface detail (metres) and the ripple crest factor.
// p is Blender-space (x east, y north, z up); fp is the pixel footprint (m).
vec2 sandDetail(vec3 p, float rippleMask, float streakMask, float fp) {
  float h = 0.0;
  // megaripples, metre scale
  float megaFade = 1.0 - smoothstep(0.6, 2.5, fp);
  h += 0.12 * fbm3(p * vec3(0.35, 0.16, 0.35), 3) * megaFade;
  // grain-flow streaks down the slip faces
  float streakFade = 1.0 - smoothstep(0.08, 0.5, fp);
  h += 0.025 * streakMask * fbm3(p * vec3(0.8, 9.0, 0.35), 4) * streakFade;
  // wind ripples: sinuous saw across the wind (+X)
  float rippleFade = 1.0 - smoothstep(uRippleLength * 0.08, uRippleLength * 0.6, fp);
  vec3 w = vec3(fbm3(p * 0.6, 3), fbm3(p * 0.6 + 7.7, 3), 0.0) - 0.5;
  float phase = (p.x + w.x * 0.55 + 0.35 * sin(p.y * 0.9 + w.y * 3.0)) / uRippleLength;
  // asymmetric ripple: long gentle stoss (80 %), short lee at ~30 deg (20 %).
  // Continuous in value, so the screen-space bump has no derivative spikes.
  float fr = fract(phase);
  float tri = min(fr / 0.8, (1.0 - fr) / 0.2);
  // ripples come and go: patches of the bed are almost smooth
  float patchy = 0.45 + 0.55 * smoothstep(0.3, 0.7, fbm3(p * 0.07 + 3.1, 2));
  float ripple = tri * tri * (3.0 - 2.0 * tri) * rippleMask * rippleFade * patchy;
  h += 0.006 * ripple;    // ripple index ~14 (wavelength / height), fine sand
  return vec2(h * uDetail, ripple);
}

vec3 bumpNormal(vec3 p, vec3 n, float h) {
  vec3 dpdx = dFdx(p);
  vec3 dpdy = dFdy(p);
  float dhdx = dFdx(h);
  float dhdy = dFdy(h);
  vec3 r1 = cross(dpdy, n);
  vec3 r2 = cross(n, dpdx);
  float det = dot(dpdx, r1);
  vec3 grad = sign(det) * (dhdx * r1 + dhdy * r2);
  return normalize(abs(det) * n - grad);
}
`;

export const sandVertexPars = /* glsl */ `
uniform float uTime;
uniform float uHeat;
varying vec3 vWorldPos;
varying vec3 vWorldN;
varying vec2 vErgUv;
`;

export const sandVertexMain = /* glsl */ `
vec4 sandWorld = modelMatrix * vec4(transformed, 1.0);
vWorldPos = sandWorld.xyz;
vWorldN = normalize(mat3(modelMatrix) * objectNormal);
vErgUv = uv;
// heat shimmer: the air above the hot sand bends the light, distant dunes
// wobble by about a pixel. Clip-space offset only, so depth and shadows are
// untouched. Two incommensurate travelling waves, drifting with the wind.
float heatDist = length(sandWorld.xyz - cameraPosition);
float heatAmt = uHeat * smoothstep(500.0, 2800.0, heatDist);
float heatWave = sin(sandWorld.x * 0.031 - uTime * 2.3 + 2.0 * sin(sandWorld.z * 0.019 + uTime * 1.3))
               + 0.6 * sin(sandWorld.z * 0.057 + uTime * 3.1 + sandWorld.x * 0.011);
gl_Position.y += heatAmt * 0.0016 * heatWave * gl_Position.w;
`;

// Replaces <color_fragment>: computes the albedo and the detailed normal.
export const sandColorFragment = /* glsl */ `
// the 64 m far-field grid cannot follow the hero dunes: hide it under them
if (uHeroClip > 0.0 && max(abs(vWorldPos.x), abs(vWorldPos.z)) < uHeroClip) discard;
// three.js (x, y up, z south) -> Blender (x east, y north, z up)
vec3 bp = vec3(vWorldPos.x, -vWorldPos.z, vWorldPos.y);
vec3 bn = normalize(vec3(vWorldN.x, -vWorldN.z, vWorldN.y));
float footprint = length(fwidth(vWorldPos));
vec4 masks = texture2D(uMasks, vErgUv);
vec3 relief = texture2D(uRelief, vErgUv).rgb;
float bare = masks.g;
float spice = masks.b;
float gentle = smoothstep(0.90, 0.985, bn.z);
float steep = smoothstep(0.93, 0.84, bn.z);
float rippleMask = gentle * (1.0 - 0.85 * bare);
float streakMask = max(0.9 * steep, 0.6 * relief.b);
vec2 det = sandDetail(bp, rippleMask, streakMask, footprint);

float macro = fbm3(bp * 0.0016, 5);
float meso = fbm3(bp * 0.03, 5);
vec3 sand = mix(uBeige, uOchre, smoothstep(0.35, 0.65, macro));
sand = mix(sand, uCopper, 0.35 * smoothstep(0.4, 0.7, meso));
sand = mix(sand, uIvory, 0.75 * relief.r);
sand = mix(sand, uIvory, 0.3 * relief.b);
sand = mix(sand, uCopper, 0.55 * relief.g);
sand = mix(sand, uCompact, 0.85 * bare);
sand = mix(sand, uSpice, 0.7 * spice);
sand *= 1.0 - 0.10 * det.y;
// mineral speckle, faded with the pixel footprint so it never shimmers
float grainFade = 1.0 - smoothstep(0.004, 0.02, footprint);
float g = hash13(floor(bp * 900.0));
sand = mix(sand, uBrown, 0.3 * grainFade * step(g, 0.06));
sand = mix(sand, vec3(0.80, 0.72, 0.60), 0.25 * grainFade * step(0.9, g));
diffuseColor.rgb = sand;
float sandRoughness = mix(0.9 + (meso - 0.5) * 0.08, 0.78, 0.8 * bare);
vec3 sandNormalW = bumpNormal(bp, bn, det.x);
`;

export const sandRoughnessFragment = /* glsl */ `
float roughnessFactor = sandRoughness;
`;

// After <normal_fragment_maps>: replace the view-space normal with the detailed one.
export const sandNormalFragment = /* glsl */ `
vec3 sandNormalThree = vec3(sandNormalW.x, sandNormalW.z, -sandNormalW.y);
normal = normalize((viewMatrix * vec4(sandNormalThree, 0.0)).xyz);
`;

// Replaces <fog_fragment>: aerial perspective, same law as the Blender compositor.
export const sandFogFragment = /* glsl */ `
float sandDist = length(vWorldPos - cameraPosition);
vec3 sandView = (vWorldPos - cameraPosition) / sandDist;
// boiling air: the haze thickens and thins in horizontal streaks that rise
// and flicker (angles, not pixels, so it is resolution independent)
float sandAz = atan(sandView.z, sandView.x);
float boil = vnoise(vec3(sandAz * 140.0, sandView.y * 2200.0 - uTime * 2.6, uTime * 0.9))
           * 0.65 + vnoise(vec3(sandAz * 420.0, sandView.y * 6000.0 - uTime * 4.0, uTime * 1.7)) * 0.35;
float hot = uHeat * smoothstep(300.0, 3500.0, sandDist);
float sandFog = (1.0 - exp(-sandDist / uVisibility)) * uHazeStrength;
sandFog = clamp(sandFog * (1.0 + 0.35 * hot * (boil - 0.5)) + 0.04 * hot, 0.0, 1.0);
gl_FragColor.rgb = mix(gl_FragColor.rgb, uHazeColor, sandFog);
// mirage: at grazing angles far away, the hot layer reflects the bleached sky,
// the foot of the dunes dissolves in a pale, shimmering band
float depression = -sandView.y;   // radians below the horizon (small angles)
float band = (1.0 - smoothstep(0.002, 0.016, depression)) * smoothstep(1200.0, 5000.0, sandDist);
float mirage = uHeat * band * smoothstep(0.35, 0.75, boil);
gl_FragColor.rgb = mix(gl_FragColor.rgb, uMirageColor, 0.75 * mirage);
`;
