import { cloudPars } from './cloud.glsl';
import { lightPars, noisePars } from './light.glsl';

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  // one triangle covering the screen, on the far plane
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec3 eye = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vDir = transpose(mat3(viewMatrix)) * eye;
}`;

// Blender's own sky (a table centred on the sun), then the dust layer that the
// far dunes fade into, then the disc of the sun; at night the moon, and the band
// of the stars too far to be told apart (the others: lighting/Stars.ts). The clouds
// hang between all of that and the dust. STEPS: places looked at in them.
export const skyFragment = /* glsl */ `
${lightPars}
${noisePars}
${cloudPars}
uniform float uDustHeight;
uniform float uDisc;           // share of the disc of the sun
uniform vec4 uMoon;            // towards the moon, how much of it shows
uniform float uMoonSize;       // sine of its radius
uniform float uNight;
uniform mat3 uStars;           // from the world to the stars
varying vec3 vDir;
const vec3 LIT = vec3(-0.42, 0.24, 0.875);       // the side of the moon the sun is on
float dent(vec2 q, vec2 at, float r) {            // a crater: its bright rim, its floor
  float d = length(q - at) / r;
  return 0.55 * exp(-pow((d - 1.0) * 5.5, 2.0)) - 0.42 * (1.0 - smoothstep(0.55, 1.0, d));
}
vec3 moonOf(vec2 q, float r) {
  vec3 p = vec3(q, sqrt(max(1.0 - r * r, 0.0)));
  float seas = smoothstep(0.42, 0.62, fbm(p * 2.1 + 4.7, 4)), fine = fbm(p * 11.0 + 31.0, 3);
  // an old wound from one side to the other, and three great craters
  float scar = abs(q.y * 0.86 + q.x * 0.5 - 0.10 + 0.10 * (vnoise(p * 5.0) - 0.5));
  float ground = 0.80 - 0.34 * seas + 0.34 * (fine - 0.5) - 0.34 * (1.0 - smoothstep(0.015, 0.06, scar)) + 0.10 * exp(-pow((scar - 0.085) * 26.0, 2.0));
  ground += dent(q, vec2(-0.34, 0.42), 0.17) + dent(q, vec2(0.45, -0.30), 0.24) + 0.7 * dent(q, vec2(-0.20, -0.55), 0.11);
  float day = smoothstep(-0.05, 0.38, dot(p, LIT));
  return vec3(0.90, 0.97, 1.08) * max(ground, 0.05) * (0.02 + 0.98 * day);
}
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float floor_ = uDustHeight / 110000.0;
  float path = uDustHeight / sqrt(up * up + floor_ * floor_);
  float clear = exp(-path / uVisibility);
  // each picture looks elsewhere in the clouds; Temporal averages them
  vec4 cloud = cloudsAlong(d, fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uTurn));
  vec3 col = mix(horizonDust(d), clearSky(asin(up), fromSun(d)) * cloud.a + cloud.rgb, clear);
  clear *= cloud.a;
  // the disc, softened at the limb; its light is the same as uSunE
  float away = dot(d, uSunDir) > 0.0 ? length(cross(d, uSunDir)) : 1.0;   // no step behind us: fwidth would see an edge there
  float edge = fwidth(away) + uSunRadius * 0.06;
  float disc = 1.0 - smoothstep(uSunRadius - edge, uSunRadius + edge, away);
  float limb = 0.6 + 0.4 * sqrt(max(1.0 - pow(min(away / uSunRadius, 1.0), 2.0), 0.0));
  vec3 halo = clearSky(uSunEl, 0.0);
  halo /= max(dot(halo, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float power = dot(uSunE, vec3(0.2126, 0.7152, 0.0722)) / (PI * uSunRadius * uSunRadius) * clear * limb;
  col += mix(vec3(1.0), halo, 0.8) * min(power, 9000.0) * disc * uDisc * step(-0.004, d.y);
  if (uNight > 0.0) {
    vec3 s = uStars * d;
    float across = s.x * 0.52 + s.y * 0.38 + s.z * 0.765;
    if (abs(across) < 0.5) {
      float cloud = fbm(s * 5.0, 4), dark = smoothstep(0.40, 0.66, fbm(s * vec3(9.0, 7.0, 8.0) + 9.0, 3)) * exp(-pow(across * 9.0, 2.0));
      col += vec3(0.62, 0.72, 1.0) * (0.055 * uNight * clear) * exp(-pow(across * 4.6, 2.0)) * smoothstep(0.22, 0.72, cloud) * (1.0 - 0.8 * dark);
    }
  }
  if (uMoon.w > 0.0) {
    float off = dot(d, uMoon.xyz) > 0.0 ? length(cross(d, uMoon.xyz)) : 1.0;
    float seen = uMoon.w * clear;
    // the air around it is lit too
    col += vec3(0.44, 0.68, 1.0) * seen * (0.045 * exp(-off * 9.0) + 0.16 * exp(-off * 38.0));
    if (off < uMoonSize * 1.1) {
      vec3 right = normalize(vec3(uMoon.z, 0.0, -uMoon.x)), up_ = cross(uMoon.xyz, right);
      vec2 q = vec2(dot(d, right), dot(d, up_)) / uMoonSize;
      float r = length(q), soft = fwidth(r) + 0.01;
      col = mix(col, moonOf(q, r) * 1.9 + col * 0.6, seen * (1.0 - smoothstep(1.0 - soft, 1.0 + soft, r)));
    }
  }
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), 1.0);
}`;
