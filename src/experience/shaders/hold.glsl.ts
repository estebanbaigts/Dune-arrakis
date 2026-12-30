import { noisePars } from './light.glsl';
import { surfacePars } from './ship.glsl';

/** The hold of the Enclume, built plate by plate (ships/Hold.ts): everything here is on the axes of the ship, but the sky and the sun. */
export const holdVertex = /* glsl */ `
attribute vec3 aSide;
attribute vec4 aPlace;
attribute vec4 aMade;
attribute vec4 aLit;
varying vec3 vWorld;
varying vec3 vNormalW;
varying vec2 vAt;              // where on its plate, metres
varying vec2 vSize;            // how large that plate is
varying vec3 vIn;              // where in the ship
varying vec3 vOut;
varying vec3 vSide;
varying vec4 vMade;
varying vec4 vLit;
uniform float uLeaf;           // how far the leaves of its gate have slid aside, metres
void main() {
  vIn = position;
  if (aMade.w > 9.5) vIn.x += sign(position.x) * uLeaf;
  vOut = normal;
  vSide = aSide;
  vAt = aPlace.xy;
  vSize = aPlace.zw;
  vMade = aMade;
  vLit = aLit;
  vWorld = (modelMatrix * vec4(vIn, 1.0)).xyz;
  vNormalW = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(vIn, 1.0);
}`;

/** What only the sun sees of what stands on the deck. */
export const holdCastVertex = /* glsl */ `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const skin = /* glsl */ `
${surfacePars}
${noisePars}
uniform vec3 uTubes[8];        // four of its lamps, from one end to the other
uniform vec3 uEyeIn;
uniform mat3 uShip;
uniform float uGateOpen;
varying vec2 vSize;
varying vec3 vIn;
varying vec3 vOut;
varying vec3 vSide;
varying vec4 vMade;
varying vec4 vLit;

const vec3 WARM = vec3(1.0, 0.86, 0.68);
const vec3 AMBER = vec3(1.0, 0.42, 0.11);
/** how strong its lamps are, in the metal and in the eye */
const float SHEDS = 1.25, SHINES = 0.42;

struct Skin { vec3 rho; float rough; float metal; vec2 slope; float shut; vec3 glow; };

// a head of so many metres there; slope of its dome
vec2 dome(vec2 d, float r) { float q = length(d) / r; return q < 1.0 ? -d / r * 1.5 * smoothstep(1.0, 0.8, q) : vec2(0.0); }
// an arrow that points up, its middle at nothing, one high
float arrow(vec2 c, float soft) {
  float head = max(-c.y - 0.02, (abs(c.x) * 0.92 + c.y - 0.42) * 0.72), stem = max(abs(c.x) - 0.1, max(c.y, -c.y - 0.42));
  return 1.0 - smoothstep(-soft, soft, min(head, stem));
}
float chevron(vec2 c, float soft) { float d = abs(abs(c.x) * 0.8 + c.y - 0.14) - 0.085; return 1.0 - smoothstep(-soft, soft, max(d, abs(c.x) - 0.22)); }

// where the paint is gone: scratches and chips, many of them where one rubs against it
float wear(vec2 at, float fine, float rubs) {
  float wide = vnoise(vIn * 2.3 + 5.0), chips = 0.46 * noise2(at * 27.0 + 7.0) + 0.24 * fine + 0.3 * noise2(at * 83.0);
  return smoothstep(0.75, 0.84, chips + 0.16 * (wide - 0.5) + 0.25 * rubs);
}

// the metal under a paint: lighter than a dark one, darker than a light one, never snow on the wall
vec3 bared(vec3 rho) { return vec3(0.105, 0.098, 0.09) + 0.5 * vec3(max(rho.r, max(rho.g, rho.b))); }

Skin made(float kind, vec2 at, vec2 size, float fw) {
  Skin s = Skin(vMade.rgb, 0.56, 0.0, vec2(0.0), 1.0, vec3(0.0));
  vec2 e = min(at, size - at), away_ = sign(size * 0.5 - at);
  float edge = min(e.x, e.y), close = 1.0 - smoothstep(0.004, 0.02, fw);
  float grime = fbm(vIn * vec3(0.9, 0.55, 0.9) + 3.1, 3), fine = noise2(at * 31.0 + vIn.zy * 3.0);
  if (kind < 0.5 || (kind > 3.5 && kind < 4.5)) {
    // plates: a seam all around, a bevel, a row of rivets, paint worn off where one rubs against it
    bool plate = kind < 0.5;
    float seam = plate ? smoothstep(0.013 + fw, 0.004, edge) : 0.0;
    vec2 to = e.x < e.y ? vec2(away_.x, 0.0) : vec2(0.0, away_.y);
    float band = plate ? smoothstep(0.012, 0.018, edge) * smoothstep(0.036, 0.026, edge) : smoothstep(0.016, 0.0, edge);
    s.slope -= to * band * 0.75 * close;
    float along = e.x < e.y ? at.y : at.x, whole = e.x < e.y ? size.y : size.x, inset = plate ? 0.085 : 0.5 * min(size.x, size.y);
    if (min(size.x, size.y) > (plate ? 0.4 : 0.12) && (plate || size.x != size.y)) {
      float n = max(floor(whole / (plate ? 0.23 : 0.62)), 1.0);
      if (!plate) { along = size.x < size.y ? at.y : at.x; n = max(floor(max(size.x, size.y) / 0.62), 1.0); whole = max(size.x, size.y); }
      float c = (fract(along / whole * n) - 0.5) * whole / n, over = (plate ? edge : (size.x < size.y ? e.x : e.y)) - inset;
      vec2 d = e.x < e.y || (!plate && size.x < size.y) ? vec2(over * away_.x, c) : vec2(c, over * away_.y);
      float r = plate ? 0.0165 : 0.024;
      s.slope += dome(d, r) * close;
      s.shut *= mix(1.0, 0.62, close * smoothstep(r * 1.75, r, length(d)) * smoothstep(r * 0.8, r, length(d)));
    }
    float worn = wear(at, fine, plate ? smoothstep(0.045, 0.0, edge) : 0.55 * smoothstep(0.02, 0.0, edge));
    float runs = plate ? noise2(vec2(at.x * 11.0, at.y * 0.7) + vIn.z) * smoothstep(0.0, 1.6, size.y - at.y + 0.6) : 0.4;
    s.rho *= (0.6 + 0.6 * grime) * (1.0 - 0.2 * smoothstep(0.55, 0.9, runs));
    s.rho = mix(s.rho, bared(s.rho), worn * 0.85);
    s.metal = worn * 0.85;
    s.rough = mix(0.5 + 0.22 * grime, 0.36, worn);
    s.shut *= 1.0 - 0.78 * seam;
  } else if (kind < 1.5) {
    // the side of a box: ribs from top to bottom between two flat ends, a plate for its number
    float n = max(floor((size.x - 0.2) / 0.19), 1.0), wide = (size.x - 0.2) / n, u = (at.x - 0.1) / wide, f = fract(u) - 0.5;
    float ribbed = smoothstep(0.09, 0.13, e.y) * step(0.1, at.x) * step(at.x, size.x - 0.1);
    float slope = smoothstep(0.17, 0.22, abs(f)) * smoothstep(0.37, 0.32, abs(f)) * sign(f);
    s.slope.x += slope * 1.15 * ribbed * (1.0 - smoothstep(0.012, 0.05, fw));
    s.shut *= 1.0 - 0.32 * ribbed * smoothstep(0.24, 0.36, abs(f)) * (1.0 - smoothstep(0.03, 0.09, fw));
    float worn = wear(at, fine, 0.3 * smoothstep(0.35, 0.18, abs(f)) * ribbed + 0.6 * smoothstep(0.12, 0.0, edge));
    vec2 tag = abs(at - vec2(size.x * 0.5, size.y * 0.70)) - vec2(0.27, 0.1);
    float card = size.x > 1.5 ? 1.0 - smoothstep(0.0, fw + 0.002, max(tag.x, tag.y)) : 0.0;
    s.rho *= 0.62 + 0.62 * grime;
    s.rho = mix(s.rho, bared(s.rho) * 0.8, worn * 0.8);
    s.metal = worn * 0.7;
    s.rough = 0.62;
    if (card > 0.0) {
      // bars and dashes nobody here can read
      vec2 q = (at - vec2(size.x * 0.5, size.y * 0.70)) / vec2(0.27, 0.1);
      float ink = step(0.42, hash12(vec2(floor((q.x + 1.0) * 14.0), floor(vIn.z * 0.7) + floor(vIn.y * 0.5)))) * step(abs(q.x), 0.86) * step(abs(q.y - 0.16), 0.52);
      s.rho = mix(s.rho, mix(vec3(0.52, 0.45, 0.33), vec3(0.03), ink * (1.0 - smoothstep(0.008, 0.02, fw))) * (0.7 + 0.4 * grime), card);
      s.slope *= 1.0 - card;
      s.metal *= 1.0 - card;
    }
  } else if (kind < 2.5) {
    // a floor boots hold on: raised grains, one way then the other
    vec2 q = at / 0.062, id = floor(q), f = fract(q) - 0.5;
    float turn = mod(id.x + id.y, 2.0) * 2.0 - 1.0;
    vec2 g = vec2(f.x + turn * f.y, f.y - turn * f.x) * 0.7071 * vec2(1.0, 3.1);
    float r = length(g), rim = smoothstep(0.46, 0.38, r) * smoothstep(0.2, 0.32, r), near = 1.0 - smoothstep(0.008, 0.026, fw);
    vec2 h = g / max(r, 1e-3) * vec2(1.0, 0.9) * rim * 0.85;
    s.slope += vec2(h.x - turn * h.y, turn * h.x + h.y) * 0.7071 * near;
    float seam = smoothstep(0.011 + fw, 0.003, edge), lane = smoothstep(2.6, 0.5, abs(vIn.x) + 1.2 * (grime - 0.5));
    float worn = clamp(0.25 + 0.6 * lane + 0.5 * (fine - 0.5) + 0.35 * smoothstep(0.44, 0.3, r) * near - 0.3 * near * smoothstep(0.42, 0.52, r), 0.0, 1.0);
    s.rho = mix(s.rho * (0.7 + 0.5 * grime), vec3(0.31, 0.285, 0.255), worn * 0.72);
    s.metal = worn * 0.8;
    s.rough = mix(0.66, 0.4, worn) + 0.1 * (1.0 - near);
    s.shut *= 1.0 - 0.75 * seam;
    // the sand boots and wind have left there: more of it near the gate
    float sand = smoothstep(0.52, 0.86, 0.55 * fbm(vec3(vIn.xz * 0.8, 4.0), 4) + 0.45 * smoothstep(3.0, 17.0, vIn.z) + 0.16 * smoothstep(2.6, 4.0, abs(vIn.x)) + 0.1 * (fine - 0.5));
    sand *= step(vIn.y, 12.0);
    s.rho = mix(s.rho, vec3(0.44, 0.27, 0.145) * (0.85 + 0.3 * fine), sand * 0.86);
    s.metal *= 1.0 - sand;
    s.rough = mix(s.rough, 0.95, sand);
    s.slope *= 1.0 - 0.8 * sand;
  } else if (kind < 3.5) {
    s.glow = vMade.rgb * SHINES;
    s.rho = vec3(0.0);
  } else if (kind < 5.5) {
    // where one takes care: amber and black
    float q = (vIn.x + vIn.y + vIn.z) / 0.34, w = fwidth(q), f = abs(fract(q) - 0.5);
    float worn = wear(at, fine, 0.6);
    s.rho = mix(vec3(0.028), vec3(0.52, 0.235, 0.022), smoothstep(0.25 - w, 0.25 + w, f)) * (0.7 + 0.45 * grime);
    s.rho = mix(s.rho, bared(s.rho), worn);
    s.metal = worn * 0.8;
    s.rough = 0.5;
  } else if (kind < 6.5) {
    // up
    vec2 c = (at - size * 0.5) / size.y;
    float soft = fw / size.y + 0.012, wide = size.x / size.y;
    float up = arrow(c * 1.08, soft);
    if (wide > 2.0) for (float k = 1.0; k < 2.5; k++) up = max(up, (1.0 - 0.38 * k) * 1.25 * chevron(vec2(abs(c.x) - 0.62 * k, c.y + 0.06), soft));
    s.rho = vec3(0.012);
    s.rough = 0.22;
    s.glow = vMade.rgb * (up * SHINES * 0.62 + 0.012);
  } else if (kind < 7.5) {
    s.rho = vec3(0.004);
    s.rough = 1.0;
  } else if (kind < 8.5) {
    float worn = wear(at, fine, 0.15);
    s.rho = mix(s.rho * (0.68 + 0.5 * grime), bared(s.rho), worn * 0.7);
    s.metal = max(worn * 0.8, 0.25);
    s.rough = 0.44 + 0.2 * grime;
  } else {
    // what it tells whoever steers it: a line of dunes, a few numbers
    vec2 c = at / size;
    float line = 0.42 + 0.13 * sin(c.x * 9.0 + 0.6) + 0.06 * sin(c.x * 23.0), soft = fw / size.y + 0.012;
    float say = 1.0 - smoothstep(0.012, 0.012 + 2.0 * soft, abs(c.y - line));
    say = max(say, 0.22 * step(c.y, line));
    say = max(say, 0.3 * (1.0 - smoothstep(0.0, 2.0 * soft, abs(fract(c.y * 5.0) - 0.5) / 5.0)));
    say = max(say, 0.9 * step(0.84, c.y) * step(c.y, 0.93) * step(0.4, hash12(vec2(floor(c.x * 17.0), 3.0))) * step(0.08, c.x) * step(c.x, 0.92));
    s.rho = vec3(0.012);
    s.rough = 0.2;
    s.glow = vMade.rgb * (say * SHINES * 0.7 + 0.05) * step(0.02, min(c.x, 1.0 - c.x)) * step(0.03, min(c.y, 1.0 - c.y));
  }
  return s;
}
/** The metal there, the eye on it: what both of its lights need. */
struct Seen { vec3 v; vec3 n; vec3 flat_; float nv; float f0; vec3 body; vec3 tint; vec2 ab; float spread; };
Seen look(Skin s) {
  Seen k;
  k.flat_ = normalize(vOut);
  vec3 t = normalize(vSide), b = cross(k.flat_, t);
  k.n = normalize(k.flat_ - t * s.slope.x - b * s.slope.y);
  k.v = normalize(uEyeIn - vIn);
  k.nv = max(dot(k.n, k.v), 0.03);
  float bright = max(s.rho.r, max(s.rho.g, s.rho.b));
  k.f0 = mix(0.04, bright, s.metal);
  k.body = s.rho * (1.0 - s.metal) / PI;
  k.tint = mix(vec3(1.0), s.rho / max(bright, 1e-3), s.metal);
  k.ab = lobe(s.rough, k.nv);
  vec3 dx = dFdx(k.n), dy = dFdy(k.n);
  k.spread = min(0.35 * (dot(dx, dx) + dot(dy, dy)), 0.18);
  return k;
}`;

/** Inside: its lamps, already worked out for each corner, then what comes in by the gate. */
export const holdFragment = /* glsl */ `
${skin}
// how much of what one sees that way is the open gate: 1 all of it. blur: how far around that way one looks
float beyond(vec3 at, vec3 way, float blur) {
  if (way.z < 0.02) return 0.0;
  float far = max(16.45 - at.z, 0.0) / way.z;
  vec2 q = at.xy + way.xy * far;
  float w = 0.05 + far * blur, tall = 19.05 - max(abs(q.x) - 2.6, 0.0) * 1.8;
  return smoothstep(4.05 + w, 4.05 - w, abs(q.x)) * smoothstep(8.6 - w, 8.6 + w, q.y) * smoothstep(tall + w, tall - w, q.y);
}
void main() {
  float fw = max(length(dFdx(vAt)), length(dFdy(vAt)));
  float kind = vMade.w;
  if (kind > 9.5) {
    if (abs(vIn.x) > 4.07) discard; // gone into the wall
    kind = kind > 10.5 ? 5.0 : 0.0;
  }
  Skin s = made(kind, vAt, vSize, fw);
  Seen k = look(s);
  vec3 lamp = SHEDS * uBright, r = reflect(-k.v, k.n), col = s.glow * uBright;
  // which way its lamps are: a rivet has a lit side
  vec3 to = vec3(0.0);
  float a2 = pow(s.rough, 4.0) + k.spread;
  vec3 shine = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec3 a = uTubes[2 * i] - vIn, ab = uTubes[2 * i + 1] - uTubes[2 * i];
    float on = clamp(-dot(a, ab) / dot(ab, ab), 0.0, 1.0);
    vec3 c = a + ab * on;
    to += c / dot(c, c) * (i < 2 ? 1.0 : 0.8);
    // where along the lamp the metal sends the eye
    float rl = dot(r, ab), t = clamp((dot(r, a) * rl - dot(a, ab)) / max(dot(ab, ab) - rl * rl, 1e-3), 0.0, 1.0);
    vec3 l = a + ab * t;
    float far2 = dot(l, l);
    l /= sqrt(far2);
    float nl = dot(k.n, l);
    if (nl <= 0.0) continue;
    vec3 h = normalize(k.v + l);
    float nh = max(dot(k.n, h), 0.0), wide = clamp(a2 + 0.012 / sqrt(far2), 0.0, 1.0), d = wide / (PI * pow(nh * nh * (wide - 1.0) + 1.0, 2.0));
    shine += WARM * (min(d, 60.0) * nl / (far2 + 0.4) * 0.25 / max(mix(k.nv, 1.0, s.rough), 0.2));
  }
  to = normalize(to);
  float turned = clamp(max(dot(k.n, to) + 0.12, 0.0) / max(dot(k.flat_, to) + 0.12, 0.16), 0.25, 1.9);
  float dark = s.shut * (0.45 + 0.55 * vLit.w);
  vec3 lit = lamp * (vLit.x * WARM * turned + vLit.z * AMBER * 1.1);
  vec3 out_ = normalize(uShip * vec3(0.0, 0.05, 1.0));
  vec3 day = skyIrradiance(out_) * (uGateOpen * vLit.y * clamp(1.0 + 1.4 * (k.n.z - k.flat_.z), 0.3, 1.8));
  col += k.body * (lit + day) * dark;
  // what shines in the metal: the lamps, the walls around, the gate
  float f = k.f0 * k.ab.x + k.ab.y;
  col += k.tint * lamp * shine * f * 1.7 * s.shut * smoothstep(0.0, 0.05, vLit.x);
  vec3 walls = lamp * WARM * (0.0075 + 0.021 * smoothstep(-0.5, 1.0, r.y)) + skyIrradiance(out_) * uGateOpen * vLit.y * 0.05;
  float gate = beyond(vIn, r, 0.12 + 0.7 * s.rough * s.rough) * uGateOpen;
  vec3 mirror = walls;
  if (gate > 0.0) mirror += around(normalize(uShip * r), max(s.rough, 0.3)) * gate;
  col += k.tint * mirror * f * dark;
  // the sun, as far as it reaches
  vec3 sunIn = uSunDir * uShip;
  float nl = dot(k.n, sunIn);
  if (nl > 0.0 && dot(k.flat_, sunIn) > 0.0 && beyond(vIn, sunIn, 0.004) > 0.0) {
    float sun = sunOn(normalize(vNormalW)) * beyond(vIn, sunIn, 0.004);
    col += uSunE * sun * s.shut * (k.body * nl + k.tint * min(glint(k.n, k.v, nl, k.nv, s.rough, k.f0, k.spread), 20.0));
  }
  float d;
  col = throughAir(col, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;

/** On the deck, in the open air: as the metal of the ship. */
export const deckFragment = /* glsl */ `
${skin}
void main() {
  float fw = max(length(dFdx(vAt)), length(dFdy(vAt)));
  Skin s = made(vMade.w, vAt, vSize, fw);
  Seen k = look(s);
  vec3 n = normalize(uShip * k.n), v = normalize(cameraPosition - vWorld), flat_ = normalize(vNormalW);
  float nl = max(dot(n, uSunDir), 0.0), open = s.shut * (0.72 + 0.28 * n.y);
  vec3 col = s.glow * uBright + k.body * skyIrradiance(n) * open + around(reflect(-v, n), s.rough) * k.tint * (k.f0 * k.ab.x + k.ab.y) * open;
  float sun = nl > 0.0 ? sunOn(flat_) : 0.0;
  if (sun > 0.0) col += uSunE * sun * (k.body * nl + k.tint * min(glint(n, v, nl, k.nv, s.rough, k.f0, k.spread), 40.0));
  if (uLampsLit > 0) col += lampsOn(vWorld, n) * (k.body + 0.12 * k.tint * k.f0);
  float d;
  col = throughAir(col, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), -packDistance(d));
}`;
