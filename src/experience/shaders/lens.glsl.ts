// The picture as a camera sees it from very near: sharp at one distance, blurred in front and behind (branch blender:
// exports/spice/lens.js). For the spice, whose grains are smaller than the depth of what is sharp.

/** Rings of points in the disc a point of light makes. */
const RINGS = 5;
const DOTS = Array.from({ length: RINGS }, (_, i) => i + 1).flatMap((r) =>
  Array.from({ length: 6 * r }, (_, i) => {
    const a = ((i + 0.5 * (r % 2)) / (6 * r)) * 2 * Math.PI;
    return `vec2(${((Math.cos(a) * r) / RINGS).toFixed(5)}, ${((Math.sin(a) * r) / RINGS).toFixed(5)})`;
  }),
);

const head = /* glsl */ `precision highp float;
precision highp sampler2D;
in vec2 vUv;
out vec4 o;
uniform sampler2D uFrom;
uniform vec2 uStep;            // one point of it
`;
// how far the light of a point spreads: radius in points of the full picture, negative when it is in front of what is sharp
const spreadPars = /* glsl */ `
uniform vec3 uOptics;
uniform vec2 uClip;
uniform sampler2D uDepth;
float spread(vec2 v) {
  float z = textureLod(uDepth, v, 0.0).r, d = uClip.x * uClip.y / (uClip.y - z * (uClip.y - uClip.x));
  return 0.5 * uOptics.x * (d - uOptics.y) / (d * uOptics.y) * uOptics.z;
}`;
const dustyPars = /* glsl */ `
uniform sampler2D uVeil;       // the powder: the light it sends, the share it lets through
vec4 dusty(vec2 v) {
  vec2 e = 1.0 / vec2(textureSize(uVeil, 0));
  return 0.25 * (textureLod(uVeil, v + e, 0.0) + textureLod(uVeil, v - e, 0.0) + textureLod(uVeil, v + vec2(e.x, -e.y), 0.0) + textureLod(uVeil, v + vec2(-e.x, e.y), 0.0));
}`;
const turnPars = /* glsl */ `
float turn() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); }`;

/** Half the size: four points together, the sharpest of them kept apart from the blurred ones; the powder stands before them. */
export const lessFragment = /* glsl */ `${head}${spreadPars}${dustyPars}
void main() {
  vec3 c = vec3(0.0);
  float w = 0.0, b = 1e9, k[4];
  vec2 at[4];
  for (int i = 0; i < 4; i++) {
    at[i] = vUv + (vec2(i & 1, i >> 1) - 0.5) * uStep;
    k[i] = spread(at[i]);
    if (abs(k[i]) < abs(b)) b = k[i];
  }
  for (int i = 0; i < 4; i++) {
    vec3 q = textureLod(uFrom, at[i], 0.0).rgb;
    float g = 1.0 / (1.0 + 0.04 * max(q.r, q.g)) / (1.0 + abs(k[i] - b));
    c += q * g;
    w += g;
  }
  vec4 d = dusty(vUv);
  o = vec4(c / w * d.a + d.rgb, clamp(b, -90.0, 90.0));
}`;

/** How far what stands in front spreads over its surroundings. */
export const reachFragment = /* glsl */ `${head}
void main() {
  float n = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) n = max(n, -textureLod(uFrom, vUv + (vec2(i, j) - 1.5) * 2.0 * uStep, 0.0).a);
  o = vec4(n);
}`;
export const aroundFragment = /* glsl */ `${head}
void main() {
  float n = 0.0;
  for (int j = -2; j < 3; j++) for (int i = -2; i < 3; i++) n = max(n, textureLod(uFrom, vUv + vec2(i, j) * uStep, 0.0).r * (1.0 - 0.14 * length(vec2(i, j))));
  o = vec4(n);
}`;

export const gatherFragment = /* glsl */ `${head}${turnPars}
uniform sampler2D uNearby;
uniform vec2 uWhole;           // one point of the full picture
const vec2 DOTS[${DOTS.length}] = vec2[${DOTS.length}](${DOTS.join(', ')});
void main() {
  vec4 here = textureLod(uFrom, vUv, 0.0);
  float own = abs(here.a), R = max(own, textureLod(uNearby, vUv, 0.0).r);
  if (R < 0.7) {
    o = vec4(here.rgb, 0.0);
    return;
  }
  float a_ = turn() * 1.0472, gap = R / ${RINGS}.0;
  mat2 m = mat2(cos(a_), sin(a_), -sin(a_), cos(a_)) * R;
  vec3 c = here.rgb, f = vec3(0.0);
  float w = 1.0, a = 0.0;
  for (int i = 0; i < ${DOTS.length}; i++) {
    vec2 d = m * DOTS[i];
    float l = length(d);
    vec4 q = textureLod(uFrom, vUv + d * uWhole, 0.0);
    float s = abs(q.a), back = q.a > here.a ? min(s, own + 0.5) : s, k = clamp((back - l) / gap + 0.6, 0.0, 1.0);
    if (q.a < 0.0 && here.a >= 0.0) k = 0.0;             // what is behind does not spread over what is in front
    c += q.rgb * k;
    w += k;
    if (q.a < -0.7) {
      float g = clamp((s - l) / gap + 0.6, 0.0, 1.0) * min(R * R / (s * s), 12.0);
      f += q.rgb * g;
      a += g;
    }
  }
  c /= w;
  float over = here.a < -0.7 ? smoothstep(2.6, 4.2, own) : clamp(a / ${(DOTS.length * 0.55).toFixed(1)}, 0.0, 1.0);
  if (a > 0.0 && here.a > -0.7) c = mix(c, f / a, over);
  o = vec4(c, over);
}`;
export const evenFragment = /* glsl */ `${head}${spreadPars}
uniform sampler2D uNearby;
void main() {
  float R = max(abs(spread(vUv)), textureLod(uNearby, vUv, 0.0).r);
  vec2 q = uStep * smoothstep(3.0, 9.0, R);
  o = vec4(0.0);
  for (int j = -1; j < 2; j++) for (int i = -1; i < 2; i++) o += textureLod(uFrom, vUv + vec2(i, j) * q, 0.0) * float((2 - abs(i)) * (2 - abs(j))) / 16.0;
}`;

/** Close to what is sharp the blur is finer than half a picture: it is worked out on the whole one. */
export const bothFragment = /* glsl */ `${head}${spreadPars}${dustyPars}${turnPars}
uniform sampler2D uSoftened;
void main() {
  vec4 s = textureLod(uSoftened, vUv, 0.0);
  float R = abs(spread(vUv)), k = max(smoothstep(2.6, 4.2, R), smoothstep(0.02, 0.5, s.a));
  vec3 c = textureLod(uFrom, vUv, 0.0).rgb;
  if (R > 0.45 && k < 1.0) {
    float w = 1.0, a = 6.2831853 * turn();
    for (int i = 0; i < 12; i++) {
      float l = R * sqrt((float(i) + 0.5) / 12.0), b = a + float(i) * 2.399963;
      vec2 at = vUv + vec2(cos(b), sin(b)) * l * uStep;
      float g = clamp(abs(spread(at)) - l + 1.0, 0.0, 1.0);
      c += textureLod(uFrom, at, 0.0).rgb * g;
      w += g;
    }
    c /= w;
  }
  vec4 d = dusty(vUv);
  o = vec4(mix(c * d.a + d.rgb, s.rgb, k), 1.0);
}`;

/** From the desert, as it was when one knelt, to the grains, and back. Its last number: so near, no hot air trembles (Post.ts). */
export const blendFragment = /* glsl */ `${head}
uniform sampler2D uDesert;
uniform sampler2D uFlown;      // the sand that flew over it
uniform vec3 uShare;           // how much of the grains; how much larger each of the two is than it was
void main() {
  // past its border a picture that shrinks goes on as in a mirror
  vec2 a = (vUv - 0.5) / uShare.y + 0.5, b = 1.0 - abs(1.0 - abs((vUv - 0.5) / uShare.z + 0.5));
  vec3 c = vec3(0.0);
  if (uShare.x < 1.0) {
    vec4 veils = textureLod(uFlown, a, 0.0);
    veils /= max(veils.a, 1.0);
    c = (textureLod(uDesert, a, 0.0).rgb * (1.0 - veils.a) + veils.rgb) * (1.0 - uShare.x);
  }
  if (uShare.x > 0.0) c += textureLod(uFrom, b, 0.0).rgb * uShare.x;
  o = vec4(c, 0.0005);
}`;
