/** How many lamps are lit at most at the same time around the eye. */
export const LAMPS = 8;

/** What the lamps, the shots and the fires near the eye give to a surface (lighting/Lamps.ts). None of them throws a shadow. */
export const lampPars = /* glsl */ `
uniform vec4 uLampAt[${LAMPS}];       // where; how far it reaches, metres
uniform vec4 uLampOf[${LAMPS}];       // what it sends, W/sr; the square of how wide its heart is, metres
uniform vec4 uLampTo[${LAMPS}];       // the way of a beam, the cosine of its edge; -2: it shines all around
uniform int uLampsLit;                   // how many are lit
// how much of a beam goes that way: a wide glow, and a heart that goes far
float beamOf(float c, float edge) {
  float k = clamp((c - edge) / (1.0 - edge), 0.0, 1.0);
  return k * k * (0.35 + 0.65 * k * k * k * k * k * k);
}
// there, W/m2: on a surface that looks that way (thin: 0), or in sand that hangs in the air (1)
vec3 lampsAt(vec3 p, vec3 n, float thin) {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < uLampsLit; i++) {
    vec3 to = uLampAt[i].xyz - p;
    float far2 = dot(to, to), k = 1.0 - far2 / (uLampAt[i].w * uLampAt[i].w);
    if (k <= 0.0) continue;
    to /= sqrt(far2) + 1e-4;
    float e = k * k / (far2 + uLampOf[i].w) * mix(max(0.18 + 0.82 * dot(n, to), 0.0), 0.7, thin), edge = uLampTo[i].w;
    if (edge > -1.5) e *= beamOf(-dot(to, uLampTo[i].xyz), edge);
    sum += e * uLampOf[i].rgb;
  }
  return sum;
}
vec3 lampsOn(vec3 p, vec3 n) { return lampsAt(p, n, 0.0); }
`;
