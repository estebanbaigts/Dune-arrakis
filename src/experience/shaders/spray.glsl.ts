import { groundPars } from './ground.glsl';
import { lightPars } from './light.glsl';

export { shiverFragment as sprayFragment } from './shiver.glsl';

/** What slows a grain in the air, per second; what the wind does to it, metres per second, east and south. */
const DRAG = '1.1';
const WIND = 'vec3(0.9, 0.0, -0.5)';

// Sand that a skate or a wheel throws up: every grain is told once where it leaves, when and how fast, and flies by itself.
export const sprayVertex = /* glsl */ `
#define gl_FragCoord vec4(0.0)
${lightPars}
#undef gl_FragCoord
${groundPars}
attribute vec4 born;           // where it leaves the sand, and when, seconds
attribute vec4 goes;           // how fast, metres per second; how large it is, metres
uniform float uNow;
uniform float uLives;          // seconds
uniform vec2 uVeilTexel;
varying vec2 vQ;
varying vec4 vLight;           // light it sends, opacity
varying float vDist;
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  vQ = position.xy;
  vLight = vec4(0.0);
  vDist = 1.0;
  float t = uNow - born.w;
  if (goes.w <= 0.0 || t < 0.0 || t > uLives) return;
  // the air slows it, the wind takes it, it falls
  float left = exp(-${DRAG} * t);
  vec3 last = ${WIND} - vec3(0.0, 9.81 / ${DRAG}, 0.0), fast = last + (goes.xyz - last) * left;
  vec3 world = born.xyz + last * t + (goes.xyz - last) * (1.0 - left) / ${DRAG};
  float over = world.y - groundHeight(world.xz, 0);
  if (over < -0.02 && fast.y < 0.0) return;
  vec4 view = viewMatrix * vec4(world, 1.0);
  vDist = length(view.xyz);
  if (view.z > -0.4) return;
  // it is seen as long as it goes while the shutter is open
  vec2 way = (viewMatrix * vec4(fast, 0.0)).xy;
  float quick = length(way), wide = 0.42 * goes.w * projectionMatrix[1][1] / -view.z;
  way = quick > 0.01 ? way / quick : vec2(1.0, 0.0);
  float drawn = max(wide, 1.1 * uVeilTexel.y), longer = max(0.004 * quick * projectionMatrix[1][1] / -view.z, 0.0);
  vec2 at = way * position.x * (drawn + longer) + vec2(-way.y, way.x) * position.y * drawn;
  gl_Position = projectionMatrix * view;
  gl_Position.xy += at * vec2(uVeilTexel.x / uVeilTexel.y, 1.0) * gl_Position.w;
  gl_Position.z = 0.0;
  // lit from behind us it shows the side the sun is on; against the light it glows
  float mu = dot(normalize(world - cameraPosition), uSunDir), shown = 0.22 + 0.42 * pow(0.5 - 0.5 * mu, 1.5) + 0.5 * pow(max(mu, 0.0), 3.0);
  vec3 light = vec3(0.52, 0.36, 0.215) / PI * (skyIrradiance(vec3(0.0, 1.0, 0.0)) + lampsAt(world, vec3(0.0, 1.0, 0.0), 1.0) + uSunE * duneShadow(world) * shown);
  float d;
  vLight = vec4(throughAir(light, world, d), 0.85 * min(pow(wide / drawn, 0.9), 1.0) * sqrt(drawn / (drawn + longer)) * smoothstep(0.0, 0.03, t) * (1.0 - smoothstep(0.6 * uLives, uLives, t)) * wallThrough(world));
}`;
