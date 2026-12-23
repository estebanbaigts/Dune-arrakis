// Shadows of the dunes in the open desert (lighting/Shades.ts): how they are kept.

/** The finest relief around the eye, in metres. What is outside of it hides nothing. */
export const shadesRelief = /* glsl */ `
precision highp float;
precision highp usampler2D;
uniform highp usampler2D uHeights;
uniform vec4 uScale;           // lowest height, metres per step, side of the picture (metres, points)
uniform vec2 uCorner;          // first point
uniform float uBend;           // the planet is round
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy) + ivec2(uCorner), n = ivec2(uScale.w + 0.5);
  vec2 at = ((vec2(i) + 0.5) / uScale.w - 0.5) * uScale.z;
  bool out_ = any(lessThan(i, ivec2(0))) || any(greaterThanEqual(i, n));
  gl_FragColor = vec4(out_ ? -1e4 : uScale.x + uScale.y * float(texelFetch(uHeights, i, 0).r) - dot(at, at) * uBend, 0.0, 0.0, 1.0);
}`;

/**
 * One picture says it all: how far above the sand the sun starts to be seen
 * (less than zero: it is seen), distance of the crest that hides it, height of
 * the sand in two parts. Close to zero, where the shade begins, a half number
 * is still precise to a millimetre.
 */
export const shadesPack = /* glsl */ `
precision highp float;
uniform highp sampler2D uFrom;      // altitude hidden from the sun, distance of the hiding crest
uniform highp sampler2D uRelief;    // metres
uniform highp sampler2D uFarther;   // the same as uFrom for the whole erg, coarser: crests that stand outside of this picture
uniform vec4 uPlace;                // where our first point falls in it, its points per one of ours, whether it is needed
void main() {
  ivec2 i = ivec2(gl_FragCoord.xy);
  vec2 s = texelFetch(uFrom, i, 0).rg;
  float h = texelFetch(uRelief, i, 0).r;
  if (uPlace.w > 0.5) {
    ivec2 n = textureSize(uFarther, 0);
    vec2 q = clamp(uPlace.xy + vec2(i) * uPlace.z, vec2(0.0), vec2(n) - 1.001);
    ivec2 k = ivec2(q);
    vec2 f = q - vec2(k);
    vec2 w = mix(mix(texelFetch(uFarther, k, 0).rg, texelFetch(uFarther, k + ivec2(1, 0), 0).rg, f.x),
                 mix(texelFetch(uFarther, k + ivec2(0, 1), 0).rg, texelFetch(uFarther, k + ivec2(1, 1), 0).rg, f.x), f.y);
    if (w.y > 160.0 && w.x > s.x) s = w;
  }
  gl_FragColor = vec4(s.x - h, s.y, floor(h), fract(h));
}`;
