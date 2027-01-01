import { DIMS, LEANS, TAKES, WALL, WAVES } from '../weather/Tempest';

// The sandstorm: a wall that comes over the desert (weather/Tempest.ts says where it is). Its front and its crest are the
// same here and in the game; what heaps up on it, its light and the sand that flies inside are only here.

const f = (v: number) => v.toFixed(4);
const waves = (list: readonly (readonly [number, number, number])[]) => list.map(([much, long, from]) => `${f(much)} * sin(z / ${f(long)} + ${f(from)})`).join(' + ');

/** Where it is, what it hides: for whoever is lit, and for what flies. */
export const wallPars = /* glsl */ `
uniform vec4 uWall;            // how far east its front is, how high it stands (0: there is none), seconds since it rose; nothing of it so close to the eye, metres
float wallBehind(vec3 p) { float z = p.z; return uWall.x + ${waves(WAVES.front)} - p.x; }
float wallHigh(float z) { return uWall.y * (1.0 + ${waves(WAVES.crest)}); }
float wallTail(float behind_) { return 1.0 - smoothstep(${f(WALL.deep)}, ${f(WALL.deep + WALL.thins)}, behind_); }
// how deep in it a place is, metres, below zero: outside; without what heaps up on it
float wallDepth(vec3 p, float behind_) {
  float high = wallHigh(p.z), h = p.y / high;
  return min(behind_ - (${f(LEANS.back)} * h * h + ${f(LEANS.crest)} * smoothstep(${f(LEANS.turns[0])}, ${f(LEANS.turns[1])}, h) + ${f(LEANS.foot)} * exp(-${f(LEANS.drags)} * max(h, 0.0))), 0.9 * (high - p.y));
}
// how much of what comes along d gets there past it
float wallShade(vec3 p, vec3 d) {
  if (uWall.y <= 0.0) return 1.0;
  float far_ = max(1.2 * uWall.y - p.y, 0.0) / max(d.y, 0.05), most = -1e6;
  for (int i = 0; i < 4; i++) {
    vec3 q = p + d * (far_ * (i == 0 ? 0.0 : i == 1 ? 0.3 : i == 2 ? 0.55 : 0.78));
    float b = wallBehind(q);
    most = max(most, wallDepth(q, b) - 4000.0 * (1.0 - wallTail(b)));
  }
  return 1.0 - smoothstep(${f(DIMS[0])}, ${f(DIMS[1])}, most);
}
// what is left of something that flies there, seen from the eye through it
float wallThrough(vec3 p) {
  if (uWall.y <= 0.0) return 1.0;
  float in_ = 0.0;
  for (int i = 0; i < 3; i++) {
    vec3 q = mix(cameraPosition, p, 0.17 + 0.33 * float(i));
    float b = wallBehind(q);
    in_ += smoothstep(-30.0, 160.0, wallDepth(q, b)) * wallTail(b) / 3.0;
  }
  return exp(-in_ * max(distance(cameraPosition, p) - uWall.w, 0.0) / ${f(WALL.sees)});
}`;

/** After lightPars and behindPars. STEPS: places looked at on the way to it. */
export const wallFragment = /* glsl */ `
uniform highp sampler3D uBillows;
uniform vec3 uGale;            // how hard it blows; how far it has carried the sand, metres
uniform vec3 uWithin;          // the light the sand sends back inside it
varying vec3 vDir;
const vec3 RHO = vec3(0.46, 0.302, 0.168);
// what heaps up on it, metres: lobes that roll up its face, and lobes on them; fine: how much of the small ones one can see from there, and of the smallest
float heaps(vec3 p, vec2 fine) {
  vec3 q = vec3(p.x - uWall.x + 2.5 * uWall.z, p.y - 6.5 * uWall.z, p.z);
  float h = clamp(p.y / uWall.y, 0.0, 1.0);
  float large = abs(2.0 * textureLod(uBillows, q / 2900.0, 0.0).r - 1.0);
  float s = 400.0 * (large - 0.24);
  q.y -= 5.0 * uWall.z;
  s += 125.0 * (abs(2.0 * textureLod(uBillows, q / 830.0 + 0.37, 0.0).r - 1.0) - 0.30);
  if (fine.x > 0.0) s += fine.x * 42.0 * (abs(2.0 * textureLod(uBillows, q / 233.0 + 0.71, 0.0).r - 1.0) - 0.30);
  if (fine.y > 0.0) {
    q.y -= 6.0 * uWall.z;
    s += fine.y * (17.0 * (abs(2.0 * textureLod(uBillows, q / 71.0 + 0.13, 0.0).r - 1.0) - 0.30) + 7.0 * (textureLod(uBillows, q / 24.0, 0.0).r - 0.5));
  }
  // its crest is full: nothing but small gaps in it, nothing loose over it
  return s * (s < 0.0 ? mix(1.0, 0.22, smoothstep(0.45, 0.95, h)) : mix(1.0, 0.3, smoothstep(0.72, 1.0, h))) * mix(0.42, 1.0, smoothstep(0.0, 0.35, h));
}
// its back is not a wall: the sand falls out of it
const vec2 PLAIN = vec2(0.0);
float bulk(vec3 p, vec2 fine) {
  float b = wallBehind(p);
  return min(wallDepth(p, b), 0.55 * (${f(WALL.deep + 0.8 * WALL.thins)} - b)) + heaps(p, fine);
}
// the light its face sends to the eye from p, that far
vec3 face(vec3 p, vec3 d, float s) {
  float pixel = s * uPixel, e = 9.0 + 2.5 * pixel;
  vec2 fine = vec2(1.0 - smoothstep(5.0, 16.0, pixel), 1.0 - smoothstep(1.2, 4.5, pixel));
  float g0 = bulk(p, fine);
  vec3 n = -vec3(bulk(p + vec3(e, 0.0, 0.0), fine) - g0, bulk(p + vec3(0.0, e, 0.0), fine) - g0, bulk(p + vec3(0.0, 0.0, e), fine) - g0) / e;
  n = normalize(n + 1e-5);
  float h = clamp(p.y / uWall.y, 0.0, 1.2), mu = max(dot(d, uSunDir), 0.0);
  // what stands between there and the sun: the lobes beside it, then the wall itself
  float near_ = smoothstep(-15.0, 75.0, bulk(p + n * 14.0 + uSunDir * 75.0, PLAIN)), away_ = smoothstep(-30.0, 190.0, bulk(p + n * 14.0 + uSunDir * 260.0, PLAIN));
  float sun = exp(-1.5 * near_ - 1.7 * away_) * wallShade(p + n * 30.0 + vec3(70.0, 30.0, 0.0), uSunDir);
  float turned = clamp(0.30 + 0.70 * dot(n, uSunDir), 0.0, 1.0);
  // in the folds there is less of the sky; the lower, the thicker and the redder: the light has met more grains
  float fold = smoothstep(-95.0, 120.0, heaps(p, PLAIN)), open = mix(0.40, 0.95, fold) * mix(0.40, 1.0, smoothstep(0.0, 0.55, h));
  vec3 rho = pow(RHO, vec3(1.0, 1.08, 1.2) * mix(1.15, 1.0, smoothstep(0.0, 0.7, h)));
  vec3 light = rho / PI * (uSunE * sun * turned * mix(0.75, 1.0, fold) * mix(0.62, 1.0, smoothstep(0.0, 0.5, h)) + skyIrradiance(n) * open);
  // lit through where it is thin
  float thick = smoothstep(-20.0, 90.0, bulk(p + d * 70.0, PLAIN)) * 1.3 + smoothstep(-20.0, 190.0, bulk(p + d * 210.0, PLAIN)) * 3.2;
  light += RHO * uSunE * (0.05 + 0.5 * pow(mu, 9.0)) * exp(-1.1 * thick - 6.0 * smoothstep(-40.0, 120.0, wallDepth(p + d * 650.0, wallBehind(p + d * 650.0))));
  float there;
  return throughAir(light, p, there);
}
// from s on, where the way meets it; 1e7: nowhere
float meets(vec3 eye, vec3 d, float s, float to, int steps) {
  float was = s, g = 0.0;
  for (int i = 0; i < steps; i++) {
    g = bulk(eye + d * s, PLAIN);
    if (g > 0.0) {
      if (s > was) for (int j = 0; j < 4; j++) {
        float m = 0.5 * (was + s);
        if (bulk(eye + d * m, PLAIN) > 0.0) s = m; else was = m;
      }
      return s;
    }
    was = s;
    s += max(-0.62 * g, 6.0 + 0.008 * s);
    if (s > to) return 1e7;
  }
  // lost in a fold
  return g > -300.0 ? s : 1e7;
}
// no lobe has an edge: how much of what is behind it one still sees there
float rim(vec3 eye, vec3 d, float s) {
  float r = 12.0 + 0.028 * s;
  return 1.0 - smoothstep(0.0, 0.55 * r, max(bulk(eye + d * (s + 0.6 * r), PLAIN), bulk(eye + d * (s + 1.5 * r), PLAIN)));
}
void main() {
  if (uWall.y <= 0.0) discard;
  vec3 eye = cameraPosition, d = normalize(vDir);
  float far_ = behind();
  if (far_ > 16500.0) far_ = 1e6;
  // the part of the way that can meet it
  float top = 1.5 * uWall.y, front = uWall.x + 900.0, back = uWall.x - ${f(WALL.deep + WALL.thins + 900)};
  float ax = (front - eye.x) / d.x, bx = (back - eye.x) / d.x;
  float from = max(min(ax, bx), 0.0), to = min(max(ax, bx), 60000.0);
  if (abs(d.x) < 1e-4) { from = eye.x < front && eye.x > back ? 0.0 : 1e6; to = 60000.0; }
  float ay = (top - eye.y) / d.y;
  if (d.y > 1e-4) to = min(to, ay);
  else if (eye.y > top) from = max(from, d.y < -1e-4 ? ay : 1e6);
  to = min(to, far_);
  if (from >= to) discard;
  float behind_ = wallBehind(eye), deep = smoothstep(${f(TAKES[0])}, ${f(TAKES[1])}, wallDepth(eye, behind_)), a = 0.0;
  vec3 light = vec3(0.0);
  if (deep < 1.0) {
    // ---- its face, and where that is thin, the one behind it
    float s = meets(eye, d, from, to, STEPS);
    if (s < to) {
      // it may begin at the eye itself: the air before it is never of no length
      s = max(s, 2.0);
      float left = rim(eye, d, s);
      light = (1.0 - left) * face(eye + d * s, d, s);
      a = 1.0 - left;
      if (left > 0.02) {
        float s2 = meets(eye, d, s + 30.0 + 0.05 * s, to, STEPS / 2);
        // between two lobes there is the next one, not the sky
        if (s2 > to && wallDepth(eye + d * (s + 650.0), wallBehind(eye + d * (s + 650.0))) > 40.0) s2 = s + 220.0;
        if (s2 > to && s2 < 1e6) {
          // something stands before that one: nothing but the shade of the fold is between them
          float shade_ = left * smoothstep(-30.0, 60.0, bulk(eye + d * (to - 1.0), PLAIN));
          light += shade_ * 0.45 * RHO / PI * skyIrradiance(-d);
          a += shade_;
        } else if (s2 < to) {
          float more = left * (1.0 - rim(eye, d, s2) * step(wallDepth(eye + d * (s2 + 500.0), wallBehind(eye + d * (s2 + 500.0))), 0.0));
          light += more * face(eye + d * s2, d, s2);
          a += more;
        }
      }
      light /= max(a, 1e-3);
      // what stands in it, close to its face, still shows
      a *= 1.0 - exp(-(far_ - s) / 45.0);
    }
  }
  if (deep > 0.0) {
    // ---- inside: the sand that flies, long threads of it that the wind draws, near, farther, far; and gusts of it
    float gust = textureLod(uBillows, (eye + d * 50.0 - vec3(1.3 * uGale.y, 0.0, 0.0)) / vec3(330.0, 150.0, 190.0), 0.0).r;
    float threads = 0.0, all_ = 1e-3;
    for (int i = 0; i < 3; i++) {
      float r = i == 0 ? 6.0 : i == 1 ? 19.0 : 55.0, w = smoothstep(r, 1.3 * r, far_ + 2.0);
      vec3 q = eye + d * r - vec3((i == 0 ? 2.6 : i == 1 ? 2.2 : 1.9) * uGale.y, 0.0, 0.0);
      threads += w * textureLod(uBillows, q / (i == 0 ? vec3(30.0, 1.7, 1.7) : i == 1 ? vec3(95.0, 5.0, 5.0) : vec3(260.0, 15.0, 15.0)) + 0.31 * float(i), 0.0).r;
      all_ += w;
    }
    // what stands right there has too little of it before it to show them
    float plain = smoothstep(5.0, 60.0, far_);
    threads = mix(0.5, smoothstep(0.28, 0.76, threads / all_), plain);
    float thicker = mix(0.5, smoothstep(0.30, 0.72, gust), plain);
    vec3 air = uWithin * (0.42 + 0.62 * threads + 0.42 * thicker) * (1.0 + 0.5 * d.y) * (1.0 + 0.5 * pow(max(dot(d, uSkyTo), 0.0), 3.0));
    // it hides what stands there by so many metres of it; it thins out as it goes
    float in_ = max(far_ - uWall.w, 0.0) / ${f(WALL.sees)} * (0.55 + 0.7 * thicker + 0.5 * threads) * mix(1.0, 0.12, smoothstep(${f(WALL.deep)}, ${f(WALL.deep + 0.9 * WALL.thins)}, behind_));
    float ia = 1.0 - exp(-in_);
    // before one is in it, the first of it blows past: what is behind shows through that
    light = mix(light * a * (1.0 - ia * deep), vec3(0.0), deep) + air * ia * deep * (2.0 - deep);
    a = mix(a * (1.0 - ia * deep), 0.0, deep) + ia * deep * (2.0 - deep);
    light /= max(a, 1e-3);
  }
  a = min(a * 1.006, 1.0) * smoothstep(0.0, 0.05, uWall.y / ${f(WALL.high)});
  if (a < 0.003) discard;
  gl_FragColor = vec4(clamp(light, 0.0, 6e4) * a, a);
}`;
