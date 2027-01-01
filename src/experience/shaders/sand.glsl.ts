import { dugPars } from './dug.glsl';
import { furrowLight } from './furrow.glsl';
import { heavePars, whirlTint } from './ground.glsl';
import { lightPars } from './light.glsl';
import { pitLight } from './pit.glsl';
import { printLight } from './print.glsl';
import { sietchPars } from './sietch.glsl';

// The sand of the erg: real-time version of MAT_ErgSand
// (production/blender/scripts/lib/sand_shader.py): same palette, same masks,
// same relief amplitudes, same energy-preserving Oren-Nayar diffuser.

/** Colours and laws of the sand, whatever draws it. */
const sandPars = /* glsl */ `
uniform sampler2D uNoise;      // four slow noises
uniform vec3 uIvory, uBeige, uOchre, uCopper, uBrown, uCompact, uSpice;
uniform vec2 uRippleSpread;    // mean square slope of the ripples, east and north
const vec3 COAT = vec3(1.0, 0.86, 0.68);   // tint of the finest dust
/* where nothing was measured: share of crests, troughs and slip faces */
const vec3 PLAIN = vec3(0.157, 0.118, 0.078);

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

// what the sun gives back towards the eye (face_: how much the grains let their flat faces be seen)
vec3 sunlit(vec3 rho, vec3 n, vec3 v, float nv, float coat, float rough, float face_) {
  float nl = dot(n, uSunDir);
  if (nl <= 0.0) return vec3(0.0);
  return (eon(rho, nl, nv, dot(uSunDir, v)) + grainGloss(uSunDir, v, n, nl, nv, rough, face_)) * nl * (1.0 - coat)
       + COAT * coat * coatLobe(uSunDir, v, n, nv, 0.45);
}
// colour of the sand of a place. bare, spice: shares of the ground; relief: crest, trough, slip face; meso: noise of the place
vec3 sandColour(vec2 p, float bare, float spice, vec3 relief, out float meso) {
  float macro = texture2D(uNoise, p / 5000.0).r;
  meso = texture2D(uNoise, p / 267.0 + 0.31).g;
  vec3 sand = mix(uBeige, uOchre, smoothstep(0.35, 0.65, macro));
  sand = mix(sand, uCopper, 0.35 * smoothstep(0.4, 0.7, meso));
  sand = mix(sand, uIvory, 0.75 * relief.r);
  sand = mix(sand, uIvory, 0.3 * relief.b);
  sand = mix(sand, uCopper, 0.55 * relief.g);
  sand = mix(sand, uCompact, 0.85 * bare);
  return mix(sand, uSpice, 0.92 * spice);
}
// opposition effect: with the sun behind the viewer, grains hide their shadows
float opposition(vec3 v) {
  float phase = sqrt(max(2.0 * (1.0 - dot(v, uSunDir)), 0.0));
  return 1.0 + 0.45 * exp(-phase / 0.09) + 0.12 * exp(-phase / 0.5);
}`;

export const sandFragment = /* glsl */ `
${lightPars}
#if !defined(PIT) && !defined(SIETCH)
#define HERE
#endif
${sandPars}
uniform sampler2DArray uLand;  // first G bare reg, B spice, A share of the sky seen; then R crest, G trough, B slip face
uniform vec3 uGale;            // how hard a strong wind blows; how far it has carried the sand that flies, metres
uniform sampler2D uGrain;      // tone, slope east, slope north, number of the grain
uniform float uRippleTile;     // metres
uniform float uRippleRange;    // metres
uniform vec2 uFlowTile;        // metres, across and downhill
uniform vec2 uSwellTile;       // metres, east and north
uniform float uSharp;          // the finished pixel is that much smaller than the one drawn
uniform sampler2DArray uShelter;   // share of the sky the stones leave: the word, then the gate
uniform vec3 uShelterFrame;    // centre (east, south), half-width
uniform vec3 uGateFrame;
varying vec3 vWorld;
uniform sampler2D uFineSlopes; // rise per metre, east and north: the erg, then the country around it
#ifdef HERE                    // sixteen pictures at most in a shader: nobody digs, and there is no sietch, that far from the middle of the desert
uniform sampler2D uFarSlopes;
#endif
uniform vec2 uSeam;
varying vec4 vWind;            // the wind of Blender (ground.glsl.ts)
uniform sampler2DArray uBounce;    // light the dunes send to one another (lighting/Bounce.ts), before and now
uniform vec3 uBounceAt;

uniform highp sampler2DShadow uCraftShadow;   // the ornithopter
uniform mat4 uCraftMatrix;
uniform vec4 uCraftSoft;
uniform vec4 uCraftAt;                        // its heart, and how far its shadow reaches around it
uniform vec4 uCraftHull[6];                   // balls that stand for its hull: what they hide of the sky
uniform vec4 uPocket;                         // a pocket of spice that burst open: where, how far it goes, how much of it there is, 0..1
// which part of the sand is spice there: the same edge as in spice/Pocket.ts, and the tongues the wind draws
float pocketAt(vec2 p, float footprint) {
  vec2 d = p - uPocket.xy;
  float r = length(d) / uPocket.z;
  if (uPocket.w <= 0.0 || r > 1.6) return 0.0;
  float a = atan(d.y, d.x);
  r *= 1.0 + 0.10 * sin(3.0 * a + uPocket.x) + 0.07 * sin(5.0 * a + uPocket.y);
  float tongues = textureLod(uNoise, vec2(p.x / 61.0, p.y / 17.0), max(log2(footprint * 4.0), 0.0)).r - 0.5;
  float veins = textureLod(uNoise, vec2(p.x / 23.0, p.y / 9.0) + 0.37, max(log2(footprint * 11.0), 0.0)).g - 0.5;
  return uPocket.w * (1.0 - smoothstep(0.6, 1.0, r + 0.9 * tongues * smoothstep(0.3, 0.8, r))) * clamp(0.92 + 0.9 * veins * r, 0.0, 1.0);
}
float craftShadow(vec3 p, vec3 n) {
  vec3 q = uCraftAt.xyz - p;
  float along = dot(q, uSunDir), blur = max(along - 1.5, 0.0) * uSunRadius, r = uCraftAt.w + blur;
  if (along < -r || dot(q, q) - along * along > r * r) return 1.0;
  return shadowOf(uCraftShadow, uCraftMatrix, uCraftSoft, blur, p, n);
}
float craftOpen(vec3 p, vec3 n) {
  vec3 q = uCraftAt.xyz - p;
  if (dot(q, q) > 1600.0) return 1.0;
  float hidden = 0.0;
  for (int i = 0; i < 6; i++) {
    vec3 d = uCraftHull[i].xyz - p;
    float l2 = max(dot(d, d), uCraftHull[i].w * uCraftHull[i].w * 1.05);
    hidden += max(dot(n, d), 0.0) / sqrt(l2) * uCraftHull[i].w * uCraftHull[i].w / l2;
  }
  return exp(-1.15 * hidden);                 // several balls in a row hide the same sky
}

uniform highp sampler2DShadow uGouffreShadow; // the Gouffre
uniform mat4 uGouffreMatrix;
uniform vec4 uGouffreSoft;
uniform vec4 uGouffreAt;                         // the middle of what is out, and how far around it that reaches; nothing: 0
float gouffreShadow(vec3 p, vec3 n) {
  if (uGouffreAt.w <= 0.0) return 1.0;
  vec3 q = uGouffreAt.xyz - p;
  float along = dot(q, uSunDir), blur = max(along, 0.0) * uSunRadius, r = uGouffreAt.w + blur;
  if (along < -r || dot(q, q) - along * along > r * r) return 1.0;
  return shadowOf(uGouffreShadow, uGouffreMatrix, uGouffreSoft, blur, p, n);
}
uniform vec4 uCloud;                          // the dust it throws up: its middle, how wide it is; none: 0
uniform vec2 uCloudMore;                      // how high that is, how much of the sun it takes
float cloudShadow(vec3 p) {
  if (uCloud.w <= 0.0) return 1.0;
  vec3 q = uCloud.xyz - p, side = normalize(vec3(uSunDir.z, 0.0, -uSunDir.x));
  float along = dot(q, uSunDir), a = dot(q, side) / uCloud.w, b = dot(q, cross(side, uSunDir)) / uCloudMore.x, r = a * a + b * b;
  if (r > 5.0 || along < -uCloud.w) return 1.0;
  float rags = textureLod(uNoise, vec2(dot(p, side), along) / 1300.0, 2.0).g;
  return 1.0 - uCloudMore.y * smoothstep(-1.0, 0.4, along / uCloud.w) * exp(-r * (0.5 + 1.8 * rags));
}

${heavePars}
${whirlTint}
uniform vec3 uHole;            // the hole it left: east, south, how far from it something was thrown; none: 0
// what has been lifted throws its shade too: the sun is low. own: metres added here
float heapShadow(vec2 xz, float own) {
  float near_ = uSwellAs.x != 0.0 ? distance(xz, uSwell.xy) - max(max(uSwellAs.y, uSwellAs.z), uSwellAs.w) : 1e4;
  if (uHole.z > 0.0) near_ = min(near_, distance(xz, uHole.xy) - 0.6 * uHole.z);
  if (uWhirlAs.y > 0.0) near_ = min(near_, distance(xz, uWhirlAt.xy) - 1000.0);
  if (near_ > 450.0) return 1.0;
  float flat_ = length(uSunDir.xz), climb = uSunDir.y / flat_, least = 1.0;
  float turn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn);
  coarse_ = true;
  for (int i = 0; i < 6; i++) {
    float d = 24.0 * exp2(0.8 * (float(i) + turn));
    vec2 q = xz + uSunDir.xz / flat_ * d;
    least = min(least, (own + climb * d - heaved(q, textureLod(uTracks, tracksAt(q), 1.0)).x) / (0.02 * d) + 0.5);
  }
  return clamp(least, 0.0, 1.0);
}

${dugPars}
#ifdef PIT
${pitLight}
#endif
#ifdef FURROW
${furrowLight}
#elif defined PRINT
${printLight}
#endif
#ifdef SIETCH                  // around the sietch, and in its shade
${sietchPars}
#endif
const float RIPPLE = 0.085;    // wavelength, metres
const float MEGA = 38.0;       // the same wind, on ripples a stride long

float shelter(vec2 xz, float footprint) {
#ifdef SIETCH
  return 1.0;                  // it is far from the standing stones
#else
  vec2 q = (xz - uGateFrame.xy) / uGateFrame.z;
  if (max(abs(q.x), abs(q.y)) < 1.0) return textureLod(uShelter, vec3(0.5 + vec2(0.5, -0.5) * q, 1.0), log2(max(footprint * 512.0 / uGateFrame.z, 1.0))).r;
  q = (xz - uShelterFrame.xy) / uShelterFrame.z;
  return max(abs(q.x), abs(q.y)) < 1.0 ? textureLod(uShelter, vec3(0.5 + vec2(0.5, -0.5) * q, 0.0), log2(max(footprint * 512.0 / uShelterFrame.z, 1.0))).r : 1.0;
#endif
}

// The simulated tile, laid in patches that never line up: from one patch to
// the next it is shifted, and the highest crest wins, as where two trains of
// ripples meet
vec4 ripples(vec2 at, vec2 dx, vec2 dy, float pick) {
  float i = floor(pick), f = pick - i;
  const vec2 hop = vec2(0.754877666, 0.569840291);
  if (f > 0.94) return textureGrad(uRipples, vec3(at + fract(hop * (i + 1.0)), 0.0), dx, dy);
  vec4 a = textureGrad(uRipples, vec3(at + fract(hop * i), 0.0), dx, dy);
  if (f < 0.4) return a;
  vec4 b = textureGrad(uRipples, vec3(at + fract(hop * (i + 1.0)), 0.0), dx, dy);
  return mix(a, b, smoothstep(0.52, 0.88, f + 0.9 * f * (1.0 - f) * (b.a - a.a)));
}

// Sand that ran down the steep sides, tongue over tongue. The tile knows only
// one way down: it is laid in sixteen directions, the closest one wins.
// Slope east, slope north, share of the sky the banks leave
vec3 flows(vec2 at, vec2 dx, vec2 dy, vec2 down) {
  float t = atan(down.y, down.x) * 2.54647909, i = floor(t), f = smoothstep(0.36, 0.64, t - i);
  vec3 sum = vec3(0.0);
  for (int k = 0; k < 2; k++) {
    float share = k == 0 ? 1.0 - f : f;
    if (share < 0.01) continue;
    float a = (i + float(k)) * 0.39269908, id = mod(i + float(k), 16.0);
    vec2 d = vec2(cos(a), sin(a)), s = vec2(-d.y, d.x), per = 1.0 / uFlowTile;
    vec2 q = vec2(dot(at, s), dot(at, d)) * per + vec2(0.271, 0.619) * id;
    // no two strips of the slope are alike
    float strip = floor(q.x + 0.05 * sin(6.2831853 * q.y) + 0.02 * sin(37.7 * q.y + 1.0));
    q.y += fract(sin(strip * 12.9898 + id) * 43758.5453);
    vec4 r = textureGrad(uRipples, vec3(q, 1.0), vec2(dot(dx, s), dot(dx, d)) * per, vec2(dot(dy, s), dot(dy, d)) * per);
    sum += share * vec3(s * r.x + d * r.y, r.z);
  }
  return sum;
}
vec3 tilt(vec3 n, vec2 slope) {
  vec3 g = vec3(slope.x, 0.0, -slope.y);
  return normalize(n - g + n * dot(g, n));
}
float tangent(float s) { return s / sqrt(max(1.0 - s * s, 1e-4)); }

void main() {
  vec2 p = vec2(vWorld.x, -vWorld.z);                    // east, north
  vec2 px = dFdx(p), py = dFdy(p);
  vec2 vUv = vWorld.xz / uErgExtent + 0.5, at0 = p / uErgExtent + 0.5, at1 = p / uFarExtent + 0.5;
  float beyond = smoothstep(uSeam.x, uSeam.y, max(abs(vWorld.x), abs(vWorld.z)));
  // each picture is only read where it is seen: most of the time that is one out of two
  vec2 lean = vec2(0.0);
  if (beyond < 1.0) lean = texture2D(uFineSlopes, at0).rg;
#ifdef HERE
  if (beyond > 0.0) lean = mix(lean, texture2D(uFarSlopes, at1).rg, beyond);
#endif
#ifdef PRINT
  lean = mix(lean, vSlope, beyond);
#endif
  px *= uSharp;
  py *= uSharp;
  vec4 heap = vec4(0.0);                                 // what something has just moved: ground.glsl.ts
  float gone = 0.0, turns = 0.0;
  if (heaving()) {
    grade = vec4(px.x, -px.y, py.x, -py.y);
    heap = heaved(vWorld.xz, textureGrad(uTracks, tracksAt(vWorld.xz), px * uTracksAt.z, py * uTracksAt.z));
    raised = heap.x;
    if (whirling(vWorld.xz)) {                           // there the dunes are gone: how far from what they were
      vec3 flat_ = evenAt(vWorld.xz);
      gone = flat_.x;
      turns = min(2.5 * turned_(vWorld.xz), 1.0);
      float k = min(gone, 0.97), down = clamp((uWhirlAs.z - vWorld.y + heap.x) / (1.0 - k), -90.0, 90.0);
      lean = lean * (1.0 - gone) + down * vec2(flat_.y, -flat_.z);
      raised += gone * down;
    }
    lean += heap.yz;
  }
  vec3 n0 = normalize(vec3(-lean.x, 1.0, lean.y));
  vec3 toEye = cameraPosition - vWorld;
  float dist = length(toEye);
  vec3 v = toEye / dist;
  float footprint = max(length(px), length(py));
  float along = length(vec2(px.x, py.x));                // metres of wind direction in one pixel

  vec4 masks = vec4(1.0, 0.0, 0.0, 1.0);
  vec3 relief = PLAIN;
  if (beyond < 1.0) {
    masks = mix(texture(uLand, vec3(vUv, 0.0)), masks, beyond);
    relief = mix(texture(uLand, vec3(vUv, 1.0)).rgb, relief, beyond);
  }
  masks.g *= 1.0 - max(turns, heap.w);
  masks.b *= 1.0 - turns;
  relief = mix(relief, PLAIN, gone);
  float cast_;
  vec4 dug = dugAt(vWorld.xz, footprint, cast_);          // what the harvester did there
  masks.b = max(masks.b * dug.z, pocketAt(vWorld.xz, footprint));
  float bare = masks.g, asleep = (1.0 - heap.w) * (1.0 - turns) * (1.0 - 0.92 * dug.w);
#ifdef PIT
  Pit pit = pitOf(vWorld.xz);                            // what a hand did there
  masks.b *= 1.0 - 0.72 * pit.taken;
  asleep *= 1.0 - pit.stirred;
#endif
#ifdef SIETCH
  vec4 walls = sietchAround(vWorld);                     // share of the sky, and what comes from the walls
  asleep *= sietchWind(vWorld);
#endif
#ifdef PRINT                                             // where a boot came down, or a skate went
  float deep_ = vStep.x * (1.0 - 0.65 * bare);
#ifdef PIT
  deep_ *= 1.0 - pit.stirred;                            // and a hand dug since
#endif
  Print step_ = printOf(lean, v, footprint, deep_);
#endif
  float steep = 1.0 - smoothstep(0.855, 0.918, n0.y);

  // ---- relief finer than the mesh. Every layer melts into its own average
  // before a pixel is too coarse for it
  vec3 n = dug.w > 0.0 ? tilt(n0, dug.xy) : n0;
  float past = cast_;                                      // sun that gets past the neighbouring crests
#ifdef PIT
  n = tilt(n, pit.lean);
  past *= pit.sun;
  if (pit.stirred > 0.01) {                                // it lies in crumbs, a few millimetres wide
    vec2 k = 110.0 / uSwellTile;
    vec2 crumbs = textureGrad(uRipples, vec3(p * k + 0.71, 2.0), px * k, py * k).rg + 0.8 * textureGrad(uRipples, vec3(vec2(p.y, -p.x) * 2.7 * k, 2.0), px * 2.7 * k, py * 2.7 * k).rg;
    n = tilt(n, crumbs * 0.34 * pit.stirred);
  }
#endif
#ifdef PRINT
  n = tilt(n, step_.lean);
  past *= mix(1.0, mix(step_.sun, 0.45, smoothstep(0.05, 0.13, footprint)), step_.trod);
  if (step_.trod > 0.01 && footprint < 0.02) {
    vec2 k = 110.0 / uSwellTile;
    n = tilt(n, textureGrad(uRipples, vec3(p * k + 0.29, 2.0), px * k, py * k).rg * 0.16 * step_.trod);
  }
#endif
  float megaSeen = 1.0 - smoothstep(0.16, 0.5, along / (RIPPLE * MEGA));
  float even = 0.60 * smoothstep(0.950, 0.990, n0.y) * (1.0 - max(relief.r, relief.b)) * asleep, mega = even * vWind.z;
  vec2 swellAt = p / uSwellTile;
  if (even > 0.01 && footprint < 1.0) n = tilt(n, texture(uRipples, vec3(swellAt, 2.0)).rg * 0.072 * even * (1.0 - smoothstep(0.45, 1.0, footprint)));
  // sand that fell back lies in lumps
  float loose = max(heap.w, 0.45 * dug.w);
  if (loose > 0.01 && footprint < 4.0) {
    vec2 k = 5.3 / uSwellTile;
    vec2 lumps = textureGrad(uRipples, vec3(p * k + 0.37, 2.0), px * k, py * k).rg + 0.7 * textureGrad(uRipples, vec3(vec2(p.y, -p.x) * 3.1 * k, 2.0), px * 3.1 * k, py * 3.1 * k).rg;
    n = tilt(n, lumps * 0.3 * loose * (1.0 - smoothstep(1.5, 4.0, footprint)));
  }
  vec2 carried = p + vWind.xy;
  vec2 lost = uRippleSpread * mega * mega * (1.0 - megaSeen);
  if (mega * megaSeen > 0.004) {
    float k = 1.0 / (uRippleTile * MEGA);
    vec4 m = ripples(carried * k, px * k, py * k, vWind.w * 5.0);
    float up = tangent(dot(n, uSunDir));
    past *= mix(1.0, smoothstep(-0.016, 0.016, up - m.z * mega), megaSeen);
    n = tilt(n, m.xy * mega * sqrt(megaSeen));           // what it loses here has been counted
  }
  float rippleSeen = 1.0 - smoothstep(0.24, 0.72, along / RIPPLE);
  float ripple = smoothstep(0.862, 0.965, n0.y) * (1.0 - 0.85 * bare) * asleep;
#ifdef PRINT
  ripple *= 1.0 - step_.trod;
#endif
  float crest = 0.5;
  if (ripple * rippleSeen > 0.004) {
    float k = 1.0 / uRippleTile;
    vec2 at = carried * k;
    float pick = vWind.w * 26.0;
    // seen at an angle the crests hide the hollows: slide along the eye's ray
    float near_ = 1.0 - smoothstep(8.0, 14.0, dist);
    if (near_ > 0.0) {
      vec2 ray = vec2(v.x, -v.z) / max(v.y, 0.16) * uRippleRange * ripple * near_ * k;
      vec2 from = at, shift = fract(vec2(0.754877666, 0.569840291) * floor(pick + 0.3));
      float level = log2(max(footprint * k * 1024.0, 1.0)) * 0.6;
      for (int i = 0; i < 2; i++) at = from - ray * (1.0 - textureLod(uRipples, vec3(at + shift, 0.0), level).a);
    }
    vec4 r = ripples(at, px * k, py * k, pick);
    float up = tangent(dot(n, uSunDir));
    past *= mix(1.0, smoothstep(-0.018, 0.018, up - r.z * ripple), rippleSeen);
    n = tilt(n, r.xy * ripple * sqrt(rippleSeen));
    crest = mix(0.5, r.a, rippleSeen * ripple);
  }
  lost += uRippleSpread * ripple * ripple * (1.0 - rippleSeen);
  // what is too small to be drawn still counts. Blender's own pictures say it:
  // from afar rippled sand is as bright as smooth sand; the faces turned towards
  // the eye only show it more of their shine
  vec2 eye = normalize(vec2(v.x, -v.z) + 1e-5);
  float seen = dot(n0, v), facing = max(dot(n, v), sqrt(seen * seen + 0.64 * dot(eye * eye, lost)));
  // where it is too steep, the sand ran
  float banks = 1.0;
  if (steep > 0.01 && footprint < 1.6) {
    float much = steep * (1.0 - smoothstep(0.8, 1.6, footprint));
    vec3 run = flows(p, px, py, normalize(n0.xz * vec2(1.0, -1.0)));
    n = tilt(n, run.xy * 1.15 * much);
    banks = mix(1.0, run.z, much);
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
  float meso;
  vec3 sand = sandColour(p, masks.g, masks.b, relief, meso);
  if (whirling(vWorld.xz)) sand = whirlTint(vWorld.xz, sand);
  // the wind leaves the coarse, darker grains on the crests
  sand *= 1.0 - 0.16 * (crest - 0.5);
  sand *= 0.5 + grain.r;
  vec3 rho = sand * opposition(v);

  // ---- light
  float nv = max(dot(n, v), 0.02);
  // a slope that turns its back to the sun has no need to look for what hides it
  float sun = dot(n0, uSunDir) < -0.32 ? 0.0 : past * mix(sandShadow(vWorld), 1.0, gone);
#ifdef SIETCH
  vec2 suns = sietchSuns(vWorld, n0);
  sun *= suns.x;
#else
  if (sun > 0.0) sun *= stoneShadow(vWorld, n0);
#endif
  if (sun > 0.0) sun *= craftShadow(vWorld, n0);
  if (sun > 0.0) sun *= gouffreShadow(vWorld, n0) * cloudShadow(vWorld);
  if (sun > 0.0 && heaving()) sun *= heapShadow(vWorld.xz, heap.x);
  float open = masks.a * mix(shelter(vWorld.xz, footprint), 1.0, beyond) * craftOpen(vWorld, n0);
  open *= (1.0 - 0.44 * (0.5 - crest)) * banks;          // hollows see less of the sky
#ifdef PIT
  open *= 1.0 - 0.5 * smoothstep(0.0, 0.08, -pit.high);
#endif
#ifdef PRINT
  open *= 1.0 - 0.38 * smoothstep(0.0, 0.035, -step_.high);
#endif
#ifdef SIETCH
  open *= walls.x;
#endif
  float coat = 0.21 * coatAlbedo(nv, 0.45) * (1.0 - 0.85 * masks.b); // spice does not shine as sand does
  // dry sand never shines like water: seen from low down its grains hide their flat faces from one another
  float face_ = smoothstep(0.06, 0.50, facing);
  nv = max(nv, 0.5 * facing);
  float rough = mix(0.9 + (meso - 0.5) * 0.08, 0.78, 0.8 * bare);
  vec3 around = skyIrradiance(n) * open;
  // the sunlit dunes around warm the shade. Sand throws the light back where it came from: a slope
  // in the shade receives far more of it than from a plain white wall (13: measured in Blender)
  vec4 sent = texture(uBounce, vec3(at0, uBounceAt.y));
  if (uBounceAt.z < 1.0) sent = mix(texture(uBounce, vec3(at0, uBounceAt.x)), sent, uBounceAt.z);
  sent *= 1.0 - beyond;
#ifdef SIETCH
  sent.xyz *= 1.0 - min(suns.y * 2.0, 1.0);
  around += walls.yzw;
#endif
  vec3 sandy = vec3(0.565, 0.378, 0.214) / PI;
  around += sandy * (13.0 * uDeckAt.z * uSunE * max(dot(sent.xyz, n), 0.0) + around * sent.w) * open;
  vec3 light = (rho * mix(1.0, eonAlbedo(nv), 0.8) * (1.0 - coat) + COAT * coat) * around / PI;
  if (sun > 0.0) {
    sun *= 1.05;                                         // ripples lift part of the sand towards a low sun
    light += sunlit(rho, n, v, nv, coat, rough, face_) * uSunE * sun;
    // a grain in a thousand has a flat face that throws the sun back
    float spark = (1.0 - smoothstep(0.0012, 0.0045, footprint)) * step(0.968, grain.a);
    if (spark > 0.0) {
      vec3 face = normalize(n + 1.1 * (fract(grain.a * vec3(913.7, 2711.3, 5417.9)) - 0.5));
      vec3 h = normalize(uSunDir + v);
      light += uSunE * sun * spark * 1.6 * smoothstep(0.975, 0.998, dot(face, h));
    }
  }
#ifdef SIETCH
  light += rho / PI * uSunE * uDeckAt.z * COURT_ * suns.y * max(dot(uOwnTurn * n, COURT_SUN_), 0.0) * (1.0 - coat);
#endif
  if (uLampsLit > 0) light += rho / PI * lampsOn(vWorld, n);
  // beyond what flies around the eye, a strong wind draws long veils over the sand
  if (uGale.x > 0.02 && dist > 70.0) {
    vec2 g = vec2(p.x - 0.8 * uGale.y, p.y);
    float wave = (textureLod(uNoise, g / 610.0 + 0.17, 2.0).r - 0.5) * 90.0;
    // seen from low down, what is behind hides between what is in front: only the wide ones are left
    float long_ = textureLod(uNoise, vec2(g.x / 520.0, (g.y + wave) / 120.0), max(log2(footprint * 4.3), 2.0)).g, gust = textureLod(uNoise, vec2(g.x - 0.5 * uGale.y, g.y * 1.7) / 1500.0 + 0.4, 2.0).b;
    float veil = (0.25 + 0.75 * smoothstep(0.34, 0.74, long_)) * smoothstep(0.36 - 0.2 * uGale.x, 0.72 - 0.16 * uGale.x, gust) * smoothstep(70.0, 230.0, dist);
    light = mix(light, vec3(0.56, 0.40, 0.25) / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + uSunE * sun * (0.30 + 0.5 * pow(max(dot(-v, uSunDir), 0.0), 6.0))), 0.62 * uGale.x * veil);
  }
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), packDistance(d));
}`;

export const horizonVertex = /* glsl */ `
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

/** Mountains and dunes seventeen kilometres away and beyond: the same sand, nothing finer than the mesh, no shadow known. */
export const horizonFragment = /* glsl */ `
${lightPars}
${sandPars}
varying vec3 vWorld;
varying vec3 vNormalW;
void main() {
  vec3 n = normalize(vNormalW), v = normalize(cameraPosition - vWorld);
  float meso;
  vec3 rho = sandColour(vec2(vWorld.x, -vWorld.z), 0.0, 0.0, PLAIN, meso) * opposition(v);
  float ripple = smoothstep(0.862, 0.965, n.y), seen = dot(n, v);
  vec2 eye = normalize(vec2(v.x, -v.z) + 1e-5);
  float facing = sqrt(seen * seen + 0.64 * ripple * ripple * dot(eye * eye, uRippleSpread));
  float nv = max(max(seen, 0.02), 0.5 * facing), coat = 0.21 * coatAlbedo(max(seen, 0.02), 0.45);
  vec3 light = (rho * mix(1.0, eonAlbedo(nv), 0.8) * (1.0 - coat) + COAT * coat) * skyIrradiance(n) / PI;
  light += 1.05 * sunlit(rho, n, v, nv, coat, 0.9 + (meso - 0.5) * 0.08, smoothstep(0.06, 0.50, facing)) * uSunE * deckShade(vWorld, uSunDir) * wallShade(vWorld, uSunDir);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), packDistance(d));
}`;
