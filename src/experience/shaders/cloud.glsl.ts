// The clouds of the desert: a layer of them, high above the sand, carried by the wind. Their map is a tile
// of the ground, kept with the shadows of the dunes (lighting/Shades.ts), so that whatever is lit knows of it.

/** Where they are: for whoever reads the shadows. */
export const deckPars = /* glsl */ `
uniform vec4 uDeck;            // from there on a place of the map is a cloud (over one: none at all), how high they are, tiles in a metre, how thick they are
uniform vec3 uDeckAt;          // how far the wind has carried them, tiles; how much of the sun is left under them all, on average
uniform vec4 uOver;            // the light a sky that is all covered sends from the zenith; how much it is
const float DECK_EDGE = 0.24;       // from nothing to the heart of a cloud, on the map
vec4 deckMap(vec2 xz) { return textureLod(uShades, vec3(xz * uDeck.z + uDeckAt.xy, 6.0), 0.0); }
float cloudAt(vec4 m) { return clamp((m.r - uDeck.x) / DECK_EDGE, 0.0, 1.0); }
// how much of the sun gets through right above there, going towards it
float throughDeck(vec2 xz) {
  float much = cloudAt(deckMap(xz));
  return exp(-9.0 * much * much);
}
// how much of what comes along d gets through to there
float deckShade(vec3 p, vec3 d) {
  if (uDeck.x > 1.0) return 1.0;
  return throughDeck(p.xz + d.xz / max(d.y, 0.1) * max(uDeck.y - p.y, 0.0));
}`;

/** The map itself: R where the clouds are, spread evenly between 0 and 1; G how thick and how dark they are; B, A finer and finer rags. */
export const deckFragment = /* glsl */ `
precision highp float;
precision highp int;
varying vec2 vUv;
uint mixed(ivec2 c, int seed) {
  uint h = uint(c.x) * 374761393u + uint(c.y) * 668265263u + uint(seed) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u;
  h = (h ^ (h >> 15)) * 2654435761u;
  return h ^ (h >> 16);
}
vec2 two(ivec2 c, int seed) { uint h = mixed(c, seed); return vec2(h & 65535u, h >> 16) / 65535.0; }
float perlin(vec2 uv, int n, int seed) {
  vec2 p = uv * float(n);
  ivec2 i = ivec2(floor(p));
  vec2 f = p - vec2(i), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float s[4];
  for (int k = 0; k < 4; k++) {
    ivec2 c = ivec2(k & 1, k >> 1);
    float a = 6.2831853 * two((i + c + n) % n, seed + n).x;
    s[k] = dot(vec2(cos(a), sin(a)), f - vec2(c));
  }
  return 1.41 * mix(mix(s[0], s[1], u.x), mix(s[2], s[3], u.x), u.y);
}
// one in the middle of a cell, 0 where it meets the others: what heaps up is round
float heaps(vec2 uv, int n, int seed) {
  vec2 p = uv * float(n);
  ivec2 i = ivec2(floor(p));
  float d = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = i + ivec2(x, y);
    vec2 q = vec2(c) + two((c + n) % n, seed + n) - p;
    d = min(d, dot(q, q));
  }
  return 1.0 - min(sqrt(d), 1.0);
}
void main() {
  vec2 uv = vUv;
  // nothing in it is straight
  vec2 bent = uv + 0.020 * vec2(perlin(uv, 7, 1), perlin(uv, 7, 2)) + 0.006 * vec2(perlin(uv, 19, 3), perlin(uv, 19, 4));
  float where = 0.62 * perlin(bent, 4, 5) + 0.44 * perlin(bent, 9, 6) + 0.20 * perlin(bent, 21, 7);
  float round_ = 0.55 * heaps(bent, 17, 8) + 0.30 * heaps(bent, 39, 9) + 0.15 * heaps(bent, 83, 10);
  float s = where + 0.95 * (round_ - 0.52) + 0.09 * perlin(bent, 57, 11) + 0.05 * perlin(bent, 121, 12);
  // as many places of each kind: what is asked for is what the sky gives
  float x = s / 0.36;
  float even = 0.5 + 0.5 * sign(x) * sqrt(1.0 - exp(-x * x * 0.637));
  float thick = 0.5 + 0.42 * perlin(bent, 6, 13) + 0.26 * perlin(bent, 15, 14) + 0.14 * perlin(bent, 34, 15);
  // the underside of a closed sky: long rolls across the wind
  vec2 rolled = vec2(uv.x + 0.035 * perlin(uv, 5, 16), uv.y);
  float rolls = 0.5 + 0.5 * perlin(rolled + 0.012 * vec2(perlin(uv, 23, 17), perlin(uv, 23, 18)), 24, 19) + 0.25 * perlin(bent, 61, 20);
  gl_FragColor = vec4(even, thick, rolls, 0.5 + 0.5 * perlin(bent, 160, 21));
}`;

/** The clouds themselves, seen from under them. `STEPS`: places looked at along the ray. */
export const cloudPars = /* glsl */ `
uniform highp sampler3D uBillows;   // three octaves of noise, a tile
uniform vec3 uCloudSun, uCloudTo;   // the sun, or the moon, as they still see it up there: what it brings, W/m2, and where it is
uniform vec3 uCloudSky, uCloudSand; // the light that comes to them from above, and from the sand under them
// how far inside a cloud one is, on the scale of the map: it heaps up from a flat foot, narrower and narrower. h: 0 its foot .. 1 the top of the layer
float insideOf(vec4 m, float h) { return m.r - uDeck.x - 0.50 * h * sqrt(h) * (1.3 - 0.5 * m.g); }
float lobe(float mu, float g) { float k = 1.0 + g * g - 2.0 * g * mu; return (1.0 - g * g) / (12.566371 * k * sqrt(k)); }
// what they send towards the eye, and what they let through
vec4 cloudsAlong(vec3 d, float turn) {
  if (uDeck.x > 1.0 || d.y < 0.012) return vec4(uOver.rgb * (0.33 * uOver.w), 1.0 - uOver.w);
  float foot = max(uDeck.y, cameraPosition.y + 300.0), thick = uDeck.w;
  float from = (foot - cameraPosition.y) / d.y, whole = thick / d.y, far = min(whole, 2600.0), step_ = far / float(STEPS);
  float mu = dot(d, uCloudTo), low = max(uCloudTo.y, 0.12);
  vec2 towards = uCloudTo.xz / low;
  // light thrown forward, a little back, and what goes on from drop to drop
  float ahead = 0.62 * lobe(mu, 0.80) + 0.25 * lobe(mu, 0.35) + 0.13 * lobe(mu, -0.25);
  vec3 sum = vec3(0.0);
  float left = 1.0;
  float solid = smoothstep(0.55, 1.0, uOver.w);
  // long steps where there is nothing; where one meets a cloud, one goes back and through it by small ones: large ones
  // hit a rag of it in one picture and miss it in the next
  float small = step_ * mix(0.3, 1.0, solid), s = turn * step_;
  bool in_it = solid > 0.99;
  int out_ = 0;
  for (int i = 0; i < 2 * STEPS && s < far; i++) {
    float h = s * d.y / thick;
    vec2 at = cameraPosition.xz + d.xz * (from + s);
    vec4 m = deckMap(at);
    float in_ = insideOf(m, h);
    if (in_ < -0.12) {
      if (in_it && ++out_ > 2) in_it = solid > 0.99;
      s += in_it ? small : step_;
      continue;
    }
    // heaps on its sides, and rags where it ends
    vec3 q = vec3(at.x + uDeckAt.x / uDeck.z, h * thick, at.y + uDeckAt.y / uDeck.z);
    float heap = abs(2.0 * textureLod(uBillows, q / 1666.6667, 0.0).r - 1.0), fine = abs(2.0 * textureLod(uBillows, q / 517.24138 + 0.3, 0.0).r - 1.0);
    in_ += (0.34 * heap + 0.17 * fine - 0.16) * (1.0 - solid) * smoothstep(0.0, 0.16, h + 0.04);
    float body = smoothstep(0.0, mix(0.10, 0.25, solid), in_) * smoothstep(0.0, 0.05, h) * smoothstep(1.0, 0.8, h);
    if (body <= 0.004) {
      s += in_it ? small : step_;
      continue;
    }
    if (!in_it) {
      in_it = true;
      out_ = 0;
      s = max(s - step_, 0.0) + turn * small;
      continue;
    }
    out_ = 0;
    s += small;
    float takes = body * mix(0.020, 0.010, solid) * small;
    // what lies between there and the sun: the rest of this cloud, then its neighbours
    float near_ = smoothstep(-0.03, 0.12, insideOf(deckMap(at + towards * 0.10 * thick), min(h + 0.10, 1.0)));
    float away_ = smoothstep(-0.03, 0.18, insideOf(deckMap(at + towards * 0.34 * thick), min(h + 0.34, 1.0)));
    float deep = body * 0.5 + 0.010 * (min(0.16 * thick / low, 420.0) * near_ + min(0.5 * thick / low, 900.0) * away_);
    float again = 1.0 / (1.0 + 0.5 * deep);
    vec3 light = uCloudSun * (ahead * exp(-deep) + 0.20 * again * exp(-0.06 * deep));
    // its foot: lit through where it is thin, dark under what heaps up, and never even
    float over_ = max(m.r - uDeck.x, 0.0) * (1.0 - h), uneven = 0.72 + 0.75 * heap * fine + 0.35 * (1.0 - m.g);
    light += uCloudSun * 0.055 * exp(-6.0 * over_) + uCloudSky * mix(0.34 * uneven, 1.0, clamp(h + 0.4 * (1.0 - body), 0.0, 1.0)) + uCloudSand * (0.55 + 0.45 * uneven) * (1.0 - 0.7 * h);
    // a sky that is all covered is lit through, more or less
    vec3 under = uOver.rgb * (1.0 + 2.0 * d.y) / 3.0 * (0.52 + 0.62 * m.b + 0.42 * (1.0 - m.g) + 0.30 * (m.a - 0.5) * smoothstep(0.1, 0.5, d.y));
    under *= 1.0 + 1.1 * pow(max(mu, 0.0), 14.0) * (1.0 - 0.6 * m.g);
    light = mix(light, under, solid);
    float passes = exp(-takes);
    sum += left * (1.0 - passes) * light;
    left *= passes;
    if (left < 0.01) break;
  }
  // seen from very low down one goes through more of them than one looks at
  if (whole > far) { float k = pow(max(left, 1e-4), whole / far); sum *= (1.0 - k) / max(1.0 - left, 1e-3); left = k; }
  left = max(left - 0.01, 0.0) / 0.99;
  if (left > 0.995) return vec4(sum, left);
  // the air in between
  float dist = from + 0.3 * far, clear_ = exp(-dist / 60000.0);
  vec3 behind = clearSky(asin(clamp(d.y, 0.0, 1.0)), fromSun(d));
  return vec4(mix(mix(behind, uOver.rgb, uOver.w) * (1.0 - left), sum, clear_), left);
}`;
