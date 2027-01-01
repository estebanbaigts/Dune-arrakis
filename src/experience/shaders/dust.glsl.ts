import { behindPars } from './drift.glsl';
import { lightPars } from './light.glsl';

// The sand that the wings throw away: soft round puffs that grow as they leave.
// Their light is found once per puff; the picture only adds their shape.
export const dustVertex = /* glsl */ `
#define gl_FragCoord vec4(0.0)
${lightPars}
#undef gl_FragCoord
attribute vec4 puff;           // where it is, how wide, metres
attribute vec4 look;           // opacity, turn, which one (below zero: smoke, not sand), age 0..1
uniform float uStretch;
varying vec2 vQ;
varying vec2 vAt;
varying vec4 vSky;             // what it sends with the light of the sky, distance
varying vec4 vSun;             // what the sun adds on a face turned to it; how much it shines through towards the eye
varying vec3 vSide;            // where the sun is, seen from the puff: right, up, towards the eye
varying float vThick;
varying float vMelt;           // metres over which it melts into the sand: the larger, the longer
void main() {
  vec3 c = puff.xyz, v = cameraPosition - c;
  float dist = length(v);
  v /= dist;
  vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), v)), up = cross(v, right);
  vQ = position.xy;
  float s = sin(look.y), k = cos(look.y);
  vAt = mat2(k, s, -s, k) * position.xy * 0.105 + vec2(fract(look.z * 0.618), fract(look.z * 0.381)) + look.w * vec2(0.035, -0.02);
  vThick = look.x * smoothstep(1.2, 5.0, dist) * wallThrough(c);
  vMelt = max(1.1, 0.9 * puff.w);
  vSide = vec3(dot(uSunDir, right), dot(uSunDir, up), dot(uSunDir, v));
  vec3 rho = look.z < 0.0 ? vec3(0.052, 0.047, 0.044) : vec3(0.52, 0.36, 0.215);
  float mu = max(dot(-v, uSunDir), 0.0);
  // before a lamp it is bright, never so much that its rags are lost
  vec3 lamps = lampsAt(c, vec3(0.0, 1.0, 0.0), 1.0);
  lamps /= 1.0 + max(lamps.r, lamps.b) / 5.0;
  vec3 sky = rho / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) * 0.95 + lamps);
  vec3 sun = rho / PI * uSunE * duneShadow(c + vec3(0.0, 0.4 * puff.w, 0.0));
  float d;
  vSky = vec4(throughAir(sky, c, d), dist);
  vSun = vec4(throughAir(sky + sun, c, d) - vSky.rgb, 0.55 * pow(mu, 4.0));
  vec3 w = c + (right * position.x + up * position.y * uStretch) * puff.w;
  gl_Position = look.x > 0.0 ? projectionMatrix * viewMatrix * vec4(w, 1.0) : vec4(0.0, 0.0, 2.0, 1.0);
}`;

export const dustFragment = /* glsl */ `
precision highp float;
${behindPars}
uniform sampler2D uNoise;
varying vec2 vQ;
varying vec2 vAt;
varying vec4 vSky;
varying vec4 vSun;
varying vec3 vSide;
varying float vThick;
varying float vMelt;
void main() {
  float r2 = dot(vQ, vQ);
  if (r2 >= 1.0) discard;
  float body = (1.0 - r2) * (1.0 - r2);
  // rags: dense in the middle, torn at the edge
  float rags = 0.62 * texture2D(uNoise, vAt).g + 0.38 * texture2D(uNoise, vAt * 2.7 + 0.37).b;
  float a = vThick * smoothstep(0.12, 0.80, body * (0.10 + 2.1 * rags));
  a *= smoothstep(0.0, 1.0, (behind() - vSky.a) / vMelt + 0.3 * smoothstep(1.1, 4.0, vMelt));
  if (a < 0.003) discard;
  // a low sun lights the side of a cloud much more than it lights the ground, and shines through its thin edges
  vec3 n = normalize(vec3(vQ + 0.9 * (rags - 0.5), sqrt(1.0 - r2) + 0.05));
  float face = max(0.5 + 0.5 * dot(n, vSide), 0.0);
  float lit = 0.10 + 0.62 * face * face + vSun.a * (1.0 - 0.6 * body);
  gl_FragColor = vec4(clamp(vSky.rgb * (0.85 + 0.2 * vQ.y) + vSun.rgb * lit, 0.0, 6e4), a);
}`;
