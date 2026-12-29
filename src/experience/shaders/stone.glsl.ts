import { lightPars } from './light.glsl';

export const stoneVertex = /* glsl */ `
attribute vec2 _rock;          // height in the bedding (cm), open sky (0..255)
uniform mat4 uMetres;          // stored numbers to metres of the Blender stone
uniform vec2 uBeds;
#ifdef USE_INSTANCING
attribute vec3 _fallen;        // size of the block, bed it fell from, middle of its beds
#endif
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vStone;
varying float vBed;
varying float vOpen;
flat varying mat3 vAxes;       // axes of the stone in the world
void main() {
  mat4 m = modelMatrix;
  vStone = (uMetres * vec4(position, 1.0)).xyz;
  vBed = _rock.x * 0.01 + uBeds.x;
#ifdef USE_INSTANCING
  m = modelMatrix * instanceMatrix;
  // the grain of the rock keeps its size, and no two blocks show the same piece
  vStone = vStone * _fallen.x + fract(instanceMatrix[3].xyz * 0.137) * 60.0;
  vBed = (vBed - uBeds.x - _fallen.z) * _fallen.x + _fallen.z + uBeds.x + _fallen.y;
#endif
  vAxes = mat3(normalize(m[0].xyz), normalize(m[1].xyz), normalize(m[2].xyz));
  vec4 w = m * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormalW = vAxes * normal;
  vOpen = _rock.y / 255.0;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// Bedded sandstone: real-time version of MAT_Sandstone (build_letters.py).
// The mesh carries the weathered beds, joints and fallen blocks; a tile of
// bare rock carries the laminae, laid along the beds from the three sides.
export const stoneFragment = /* glsl */ `
${lightPars}
uniform sampler2D uFace;        // slope along, slope up the bedding, open sky, height
uniform sampler2D uStrata;      // colours of the beds (square roots)
uniform sampler2D uSkin;        // how the tile is laid on each bed: shift along, shift up, depth / 1.5
uniform sampler2D uNoise;
uniform sampler2D uGrain;
uniform float uFaceTile;        // metres
uniform float uFaceRange;       // metres
uniform vec2 uBeds;             // first and last bed of the strip, metres
uniform vec2 uFoot;             // metres: no sand above the first, dust up to the second
uniform float uSharp;
uniform highp sampler2D uHeights;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec3 vStone;
varying float vBed;
varying float vOpen;
flat varying mat3 vAxes;

const float WIDE = 4.3;         // the same rock a second time, 26 m wide
const float WIDE_SLOPE = 0.35;
const float STEEP = 0.42;       // root mean square slope of the tile

float ground(vec2 xz) {
  ivec2 n = textureSize(uHeights, 0);
  vec2 q = vec2(xz.x + uErgExtent * 0.5, -xz.y + uErgExtent * 0.5) / uErgExtent * vec2(n) - 0.5;
  ivec2 i = clamp(ivec2(floor(q)), ivec2(0), n - 2);
  vec2 f = clamp(q - vec2(i), 0.0, 1.0);
  return mix(mix(texelFetch(uHeights, i, 0).r, texelFetch(uHeights, i + ivec2(1, 0), 0).r, f.x),
             mix(texelFetch(uHeights, i + ivec2(0, 1), 0).r, texelFetch(uHeights, i + ivec2(1, 1), 0).r, f.x), f.y);
}
// light that comes back out of a hollow after a few bounces keeps the colour
// of the rock (Jimenez, Wu, Pesce, Jarabo 2016)
vec3 bounced(float open, vec3 rho) {
  vec3 a = 2.0404 * rho - 0.3324, b = -4.7951 * rho + 0.6417, c = 2.7552 * rho + 0.6903;
  return max(vec3(open), ((open * a + b) * open + c) * open);
}

// where water ran down the wall: broad stains, never two alike
float streaks(float along, float up, float lod) {
  return 0.6 * textureLod(uNoise, vec2(along / 61.0, up / 330.0), lod).r + 0.4 * textureLod(uNoise, vec2(along / 23.0, up / 150.0), lod + 2.5).g;
}
// steepest rise of the relief towards the sun: what hides the sun from a
// hollow when the light skims the wall. to: way to go in the tile, per metre
float skyline(vec2 at, vec2 to, float h, float deep, float lod) {
  float top = -1.0, r = 0.03;
  for (int i = 0; i < 6; i++) {
    float there = textureLod(uFace, at + to * r, max(lod, float(i) - 0.5)).a;
    top = max(top, (there - h) * deep / r);
    r *= 2.1;
  }
  return top;
}

void main() {
  vec3 n = normalize(vNormalW);
  vec3 local = n * vAxes;                              // the same normal, in the axes of the stone
  vec3 share = pow(abs(local), vec3(5.0));
  share = max(share / (share.x + share.y + share.z) - 0.04, 0.0);
  share /= share.x + share.y + share.z;

  // ---- skin of the rock, laid from its three sides: x, bedding, z in metres
  vec3 q = vec3(vStone.x, -vBed, vStone.z);
  vec3 dx = dFdx(q) * uSharp, dy = dFdy(q) * uSharp;
  vec2 across = vec2(vStone.x, -vStone.z), ax = vec2(dx.x, -dx.z), ay = vec2(dy.x, -dy.z);
  float footprint = max(length(dx), length(dy));
  float k = 1.0 / uFaceTile, kw = k / WIDE;
  float slowLod = log2(max(footprint * 27.0, 1.0));     // 512 texels on 19 m
  float at = (vBed - uBeds.x) / (uBeds.y - uBeds.x);
  vec3 skin = textureLod(uSkin, vec2(at, 0.5), 0.0).rgb; // every bed has its own piece of the tile
  float depth = skin.b * 1.5;
  vec3 slope = vec3(0.0);
  float open = 0.0, height = 0.0, broad = 0.0, runs = 0.0;
  if (share.z > 0.0) {
    vec4 a = textureGrad(uFace, q.xy * k + skin.rg, dx.xy * k, dy.xy * k);
    vec4 b = textureGrad(uFace, q.xy * kw + 0.37, dx.xy * kw, dy.xy * kw);
    slope.xy += share.z * (depth * a.xy + WIDE_SLOPE * b.xy);
    open += share.z * mix(1.0, a.b, min(depth, 1.0)) * mix(1.0, b.b, 0.35);
    height += share.z * a.a;
    broad += share.z * b.a;
    runs += share.z * streaks(vStone.x + skin.r * 19.0, vStone.y, slowLod);
  }
  if (share.x > 0.0) {
    vec4 a = textureGrad(uFace, q.zy * k + skin.rg + 0.21, dx.zy * k, dy.zy * k);
    vec4 b = textureGrad(uFace, q.zy * kw + 0.63, dx.zy * kw, dy.zy * kw);
    slope.zy += share.x * (depth * a.xy + WIDE_SLOPE * b.xy);
    open += share.x * mix(1.0, a.b, min(depth, 1.0)) * mix(1.0, b.b, 0.35);
    height += share.x * a.a;
    broad += share.x * b.a;
    runs += share.x * streaks(vStone.z + skin.g * 19.0, vStone.y, slowLod);
  }
  if (share.y > 0.0) {                                  // a bed seen flat: plates, hardly any laminae
    vec4 a = textureGrad(uFace, across * k * 0.6, ax * k * 0.6, ay * k * 0.6);
    vec4 b = textureGrad(uFace, across.yx * kw, ax.yx * kw, ay.yx * kw);
    slope.xz += share.y * (0.6 * a.xy - WIDE_SLOPE * b.yx);
    open += share.y * mix(1.0, a.b, 0.7) * mix(1.0, b.b, 0.35);
    height += share.y * a.a;
    broad += share.y * b.a;
    runs += share.y * 0.42;
  }
  // grains of sandstone, for whoever comes close enough
  float grain = 0.5;
  float near_ = 1.0 - smoothstep(0.006, 0.03, footprint);
  if (near_ > 0.0) {
    grain = share.z > share.x ? textureGrad(uGrain, q.xy / 1.1, dx.xy / 1.1, dy.xy / 1.1).r : textureGrad(uGrain, q.zy / 1.1, dx.zy / 1.1, dy.zy / 1.1).r;
    grain = mix(0.5, grain, near_);
  }

  // ---- sand caught on the ledges, dust and sand towards the foot
  float sand = smoothstep(0.62, 0.90, local.y + 0.25 * (0.5 - height)) * 0.85, dust = 0.0;
  if (vStone.y < uFoot.x) {
    float above = vWorld.y - ground(vWorld.xz);
    float edge = textureLod(uNoise, (vStone.xz + vec2(0.0, vStone.y)) / 38.0, slowLod).g;
    dust = (1.0 - smoothstep(0.0, uFoot.y, above)) * mix(0.10, 0.50, smoothstep(0.3, 0.7, edge)) * smoothstep(-0.7, 0.2, local.y);
    sand = max(sand, 1.0 - smoothstep(-2.0, -1.0, 9.0 * above / uFoot.y - 5.0 * edge + 0.7 * height + 1.2 * max(-local.y, 0.0)));
  }
  slope *= 1.0 - sand;
  open = mix(open, 1.0, sand);
  vec3 smooth_ = n;
  vec3 g = vAxes * slope;
  n = normalize(n - g + n * dot(g, n));

  // ---- colour
  vec3 beds = texture2D(uStrata, vec2(at, 0.5)).rgb;
  vec3 stone = beds * beds * mix(0.74, 1.12, clamp((height - 0.25) / 0.6, 0.0, 1.0));
  stone *= 0.86 + 0.28 * broad;
  // desert varnish: dark skins that run down the walls, here and there
  float place = textureLod(uNoise, vec2(vStone.x + vStone.z, vStone.y) / 160.0, max(slowLod - 3.0, 0.0)).b;
  stone = mix(stone, vec3(0.052, 0.030, 0.021), 0.42 * smoothstep(0.46, 0.64, runs) * smoothstep(0.44, 0.62, place) * smoothstep(0.35, 0.65, skin.g));
  stone *= 0.55 + 0.9 * grain;
  vec3 rho = mix(stone, vec3(0.53, 0.33, 0.175), max(sand, dust));

  // ---- light
  float nl = dot(n, uSunDir);
  float sun = 0.0;
  if (nl > 0.0) {
    sun = duneShadow(vWorld);
    if (sun > 0.0) sun *= stoneShadow(vWorld, smooth_);
    if (sun > 0.0 && sand < 1.0) {
      // the relief shades itself: exactly up close, on average from afar
      float up = dot(smooth_, uSunDir);
      float rise = up / sqrt(max(1.0 - up * up, 1e-4));
      float rough = STEEP * max(depth, 0.3) * (1.0 - sand);
      float past = rise > 0.0 ? 1.0 - exp(-1.3 * pow(rise / rough, 1.3)) : 0.0;
      float seen = 1.0 - smoothstep(0.10, 0.45, footprint);
      if (seen > 0.0) {
        vec3 way = (uSunDir - smooth_ * up) * vAxes;
        way /= max(length(way), 1e-3);
        bool front = share.z > share.x;
        vec2 to = vec2(front ? way.x : way.z, -way.y) * k;
        vec2 from = (front ? q.xy * k + skin.rg : q.zy * k + skin.rg + 0.21);
        float lod = log2(max(footprint * k * 1024.0, 1.0));
        float h = textureLod(uFace, from, lod).a;
        float s = skyline(from, to, h, uFaceRange * depth * (1.0 - sand), lod);
        past = mix(past, smoothstep(-0.05, 0.05, rise - s), seen);
      }
      sun *= past;
    }
  }
  vec3 light = rho / PI * (skyIrradiance(n) * bounced(vOpen * open, rho) + uSunE * max(nl, 0.0) * sun);
  if (uLampsLit > 0) light += rho / PI * lampsOn(vWorld, n);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), packDistance(d));
}`;
