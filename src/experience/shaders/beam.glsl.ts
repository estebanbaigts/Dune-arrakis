import { behindPars } from './drift.glsl';
import { lampPars } from './lamp.glsl';
import { wallPars } from './tempest.glsl';

export const beamVertex = /* glsl */ `
varying vec3 vWay;
void main() {
  vec4 far_ = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vWay = (vec4(far_.xyz / far_.w, 0.0) * viewMatrix).xyz;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** The dust of the air that they light, and their glass, too bright to be looked at. */
export const beamFragment = /* glsl */ `
precision highp float;
${behindPars}
${lampPars}
${wallPars}
uniform float uThick;                 // share of the light that a metre of air sends back
varying vec3 vWay;
#define STEPS 10
void main() {
  vec3 d = normalize(vWay), sum = vec3(0.0);
  float last = behind();
  for (int i = 0; i < uLampsLit; i++) {
    vec3 to = uLampAt[i].xyz - cameraPosition;
    float reach = uLampAt[i].w, near = dot(to, d), off2 = dot(to, to) - near * near;
    if (off2 > reach * reach) continue;
    // evenly spread over the angles the lamp sees: what is close to it counts most
    float off = sqrt(max(off2, 0.0) + 0.04), from = atan(-near / off), till = atan((min(last, near + reach) - near) / off), edge = uLampTo[i].w, seen = 0.0;
    if (till <= from) continue;
    for (int j = 0; j < STEPS; j++) {
      vec3 at = cameraPosition + d * (near + off * tan(mix(from, till, (float(j) + 0.5) / float(STEPS)))), away = at - uLampAt[i].xyz;
      float far = length(away), k = max(1.0 - far / reach, 0.0), c = dot(away, uLampTo[i].xyz) / max(far, 1e-3);
      if (edge > -1.5) k *= k * beamOf(c, edge);
      else k *= k;
      seen += k;
    }
    // sand that flies sends back much more of it than the air does, and lets less of it through
    float in_ = smoothstep(-30.0, 160.0, wallDepth(uLampAt[i].xyz, wallBehind(uLampAt[i].xyz)));
    sum += uLampOf[i].rgb * seen * (till - from) / (float(STEPS) * off) * (uWall.y > 0.0 ? (1.0 + 4.0 * in_) * wallThrough(uLampAt[i].xyz) : 1.0);
  }
  gl_FragColor = vec4(min(sum * uThick, 40.0), 0.0);
}`;
