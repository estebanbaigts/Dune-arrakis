/**
 * What the Gouffre does to the plain, in a Three.js scene: an example, like gouffre.js. The sand turns, opens like a funnel 1 400 m wide, 250 m deep, and is pushed up round its shell and its arms.
 *
 *   const plain = await loadPlain(gouffre.root.userData.sand, 'whirl.webp', 'banks.webp');
 *   plain.at('Rise', second);                // every frame. The sand starts to turn 6.5 s before Rise: second goes from -6.5
 *   plain.height(x, z)                       // how high the sand is now, metres above what it was: for whoever walks there, and for the camera
 *
 * In the shaders of the sand: `plain.uniforms`, and PLAIN, which gives
 *
 *   vec4 plainAt(vec2 p)                     // p: metres to the left of the Gouffre, ahead of it (x, z of its root). x: height; y, z: its slope along both; w: how fresh the sand is there, 0..1
 *   vec3 plainTint(vec2 p, vec3 c, float w)  // the colour of the sand there: c, what it is when nothing moves; long threads of beige, ochre, copper and ember that turn with it. Pixels only
 *   vec2 plainRuns(vec2 p)                   // how the sand runs there: its way, as long as it is fast (m/s)
 *
 * `#define PLAIN_PIXELS` before PLAIN in the shader of the pixels, not in that of the vertices.
 * The same function serves the vertices (their height) and the pixels (their slope): the relief follows the sand as it turns, and is never torn.
 */
import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, TextureLoader, Vector2, Vector4 } from 'three';

export const PLAIN = /* glsl */ `
uniform sampler2D uWhirl, uBanks;
uniform vec4 uFunnel;     // how far its edge is, how steep it is, how far the sand has turned, how strong its traces are
uniform vec4 uPushed;     // the sand in front of the shell: how far from the middle, how high; how much of the last bank is there, how much of those of the arms
uniform vec2 uWhen;       // the second of Rise; how fast the sand turns
const vec3 WHIRL = vec3(0.10, 2.2, 1.6), BANKS = vec3(1.4, 1.4, 130.0);
const float KAPPA = 2.0, EDGE = 60.0, REACH = 1320.0, FROM = -1.2, LOGS = 5.12;

vec4 plainAt(vec2 p) {
  float r = max(length(p), 6.0), x = (uFunnel.x - r) / EDGE;
  if (r > 1400.0) return vec4(0.0);
  vec2 away = p / r, beside = vec2(away.y, -away.x);                                                     // beside: the way angles grow
  float h = -uFunnel.y * EDGE * (x < -1.0 ? 0.0 : x < 1.0 ? 0.25 * (x + 1.0) * (x + 1.0) : x);
  vec2 lean = away * uFunnel.y * clamp(0.5 * (x + 1.0), 0.0, 1.0);
  // the relief of what turns, drawn once on (angle, logarithm of the distance): it only slides there
  float w = uFunnel.w * smoothstep(1.02, 0.80, r / uFunnel.x) * smoothstep(0.0, 90.0, r);
  if (w > 0.0) {
    vec2 at = vec2((atan(p.x, p.y) - uFunnel.z) / 6.2831853, (log(r / 100.0) + uFunnel.z / KAPPA - FROM) / LOGS);
#ifdef PLAIN_PIXELS
    vec2 a = dFdx(p), b = dFdy(p), k = vec2(1.0 / 6.2831853, 1.0 / LOGS) / r;                            // told by hand: the angle jumps from one side to the other
    vec3 t = (textureGrad(uWhirl, at, vec2(dot(a, beside), dot(a, away)) * k, vec2(dot(b, beside), dot(b, away)) * k).rgb - 0.5) * WHIRL;
#else
    vec3 t = (textureLod(uWhirl, at, 1.0).rgb - 0.5) * WHIRL;
#endif
    h += w * t.x * r;
    lean += w * (away * t.y + beside * t.z);
  }
  // what its shell pushes up in front of it as it comes out
  float fresh = 0.0;
  if (uPushed.y > 0.5) {
    float lobe = 0.6 + 0.8 * textureLod(uWhirl, vec2(atan(p.x, p.y) / 6.2831853, 0.5), 6.0).x, c = uPushed.y * lobe - 0.62 * max(r - uPushed.x, 0.0), s = sqrt(c * c + 60.0), up = 0.5 * (c + s) - 0.45;
    if (up > 0.0) { h += up; lean -= away * 0.31 * (1.0 + c / s) * step(uPushed.x, r); fresh = up; }
  }
  // and what is left round it, then round each arm once it has fallen
  if (max(abs(p.x), abs(p.y)) < REACH) {
    vec2 at = p / (2.0 * REACH) + 0.5;
    at.y = clamp(at.y, 0.002, 0.998) / 3.0;
    float fell = 18.0 + 5.0 * textureLod(uBanks, at + vec2(0.0, 2.0 / 3.0), 0.0).r;
    for (int i = 0; i < 2; i++) {
      float much = i == 0 ? uPushed.z : uPushed.w * smoothstep(-0.3, 0.7, uWhen.x - fell);
      if (much <= 0.0) continue;
      vec3 b = texture(uBanks, at + vec2(0.0, float(i) / 3.0)).rgb;
      b = vec3((b.rg - 0.5) * BANKS.xy, b.b * BANKS.z) * much;
      float all_ = b.z + (1.0 - much) * h, mine = smoothstep(-0.6, 0.6, all_ - h) * smoothstep(0.05, 0.6, b.z);
      h = mix(h, all_, mine);
      lean = mix(lean, b.xy + (1.0 - much) * lean, mine);
      fresh = max(fresh, b.z);
    }
  }
  return vec4(h, lean, smoothstep(0.5, 9.0, fresh));
}

#ifdef PLAIN_PIXELS
float threadsAt(vec2 at, vec2 a, vec2 b) {                                                                // the traces, drawn again and again away from the middle, without a seam
  float v = fract(at.y);
  float t = mix(textureGrad(uWhirl, vec2(at.x + 0.5, fract(v + 0.5)), a, b).r, textureGrad(uWhirl, vec2(at.x, v), a, b).r, smoothstep(0.0, 0.14, min(v, 1.0 - v)));
  return clamp((t - 0.5) * 1.6 + 0.5, 0.0, 1.0);
}
vec3 plainTint(vec2 p, vec3 tint, float fresh) {
  float r = max(length(p), 6.0), runs = uFunnel.w * smoothstep(1.02, 0.80, r / uFunnel.x);
  vec2 da = dFdx(p), db = dFdy(p);
  if (runs > 0.001) {
    vec2 q = vec2((atan(p.x, p.y) - uFunnel.z) / 6.2831853, (log(r / 100.0) + uFunnel.z / KAPPA - FROM) / LOGS), away = p / r, beside = vec2(away.y, -away.x), k = vec2(1.0 / 6.2831853, 1.0 / LOGS) / r;
    vec2 a = vec2(dot(da, beside), dot(da, away)) * k, b = vec2(dot(db, beside), dot(db, away)) * k;
    float broad = threadsAt(q + 0.37, a, b), veins = threadsAt(q * 4.0 + 0.11, a * 4.0, b * 4.0), fine = threadsAt(q * 13.0, a * 13.0, b * 13.0);
    vec3 c = mix(vec3(0.58, 0.385, 0.215), vec3(0.51, 0.29, 0.13), smoothstep(0.36, 0.64, broad));
    c = mix(c, vec3(0.38, 0.18, 0.075), 0.55 * smoothstep(0.48, 0.70, veins));
    c = mix(c, vec3(0.30, 0.085, 0.02), 0.8 * smoothstep(0.50, 0.66, broad) * smoothstep(0.42, 0.62, veins));
    c = mix(c, vec3(0.67, 0.51, 0.34), 0.40 * smoothstep(0.55, 0.8, fine)) * (1.0 - 0.30 * smoothstep(0.45, 0.2, fine));
    tint = mix(tint, c, min(1.0, 1.25 * runs));
  }
  return mix(tint, vec3(0.57, 0.395, 0.235), 0.72 * fresh);
}
#endif

vec2 plainRuns(vec2 p) {
  float r = max(length(p), 6.0);
  vec2 away = p / r;
  return uWhen.y * smoothstep(1.02, 0.80, r / uFunnel.x) * r * (vec2(away.y, -away.x) - away / KAPPA);
}`;

const between = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** sand: the numbers that come with the model (`userData.sand` of its root). */
export async function loadPlain(sand, whirlUrl, banksUrl) {
  const [whirl, banks] = await Promise.all([whirlUrl, banksUrl].map((url) => new TextureLoader().loadAsync(url)));
  for (const t of [whirl, banks]) Object.assign(t, { flipY: false, wrapS: t === whirl ? RepeatWrapping : ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, anisotropy: 4, needsUpdate: true });
  banks.minFilter = LinearFilter; // its three pictures lie one above the other
  banks.generateMipmaps = false;
  // the last bank as numbers, for height()
  const size = banks.image.width, canvas = Object.assign(document.createElement('canvas'), { width: size, height: 3 * size }), pen = canvas.getContext('2d', { willReadFrequently: true });
  pen.drawImage(banks.image, 0, 0);
  const px = pen.getImageData(0, 0, size, 3 * size).data;
  const uniforms = { uWhirl: { value: whirl }, uBanks: { value: banks }, uFunnel: { value: new Vector4(40, 0, 0, 0) }, uPushed: { value: new Vector4() }, uWhen: { value: new Vector2(-99, 0) } };
  const F = uniforms.uFunnel.value, P = uniforms.uPushed.value, W = uniforms.uWhen.value;
  const told = (m, name, second) => {
    const x = Math.min(m[name].length - 1.001, Math.max(0, (second - m.start) * m.rate)), i = Math.floor(x);
    return m[name][i] * (1 - x + i) + m[name][i + 1] * (x - i);
  };
  const pushed = (x, z, second) => {
    const n = 2 * sand.reach, a = (x / n + 0.5) * size - 0.5, b = (z / n + 0.5) * size - 0.5, i = Math.floor(b), j = Math.floor(a);
    if (i < 0 || j < 0 || i > size - 2 || j > size - 2) return [0, 0];
    const get = (k, channel) => { const at = (u, v) => px[4 * ((k * size + i + u) * size + j + v) + channel]; return ((at(0, 0) * (1 - a + j) + at(0, 1) * (a - j)) * (1 - b + i) + (at(1, 0) * (1 - a + j) + at(1, 1) * (a - j)) * (b - i)) / 255; };
    return [get(0, 2) * sand.full.banks[2] * P.z, get(1, 2) * sand.full.banks[2] * P.w * between(-0.3, 0.7, second - sand.full.falls[0] - sand.full.falls[1] * get(2, 0))];
  };
  return {
    uniforms,
    /** name: 'Rise' (from -6.5 s) or 'Sink' (it closes until 22 s: after the end of the movement); anything else: as Rise leaves it. Nothing: a plain that nothing has touched. */
    at(name, second = 0) {
      if (!name) return void (F.set(40, 0, 0, 0), P.set(0, 0, 0, 0), W.set(-99, 0));
      const m = name === 'Sink' ? sand.Sink : sand.Rise, s = name === 'Sink' || name === 'Rise' ? second : 99;
      F.set(told(m, 'rim', s), told(m, 'slope', s), told(m, 'phase', s), told(m, 'trace', s));
      P.set(told(m, 'collar', s), told(m, 'high', s), told(m, 'bank', s), m.arms ? told(m, 'arms', s) : 1);
      W.set(name === 'Sink' ? 99 : s, (told(m, 'phase', s + 0.1) - told(m, 'phase', s - 0.1)) / 0.2);
    },
    height(x, z) {
      const r = Math.max(Math.hypot(x, z), 6), q = (F.x - r) / sand.edge;
      let h = -F.y * sand.edge * (q < -1 ? 0 : q < 1 ? 0.25 * (q + 1) ** 2 : q);
      if (P.y > 0.5) { const c = P.y - 0.62 * Math.max(r - P.x, 0); h += Math.max(0, 0.5 * (c + Math.sqrt(c * c + 60)) - 0.45); }
      for (const b of pushed(x, z, W.x)) h = Math.max(h, b);
      return h;
    },
  };
}
