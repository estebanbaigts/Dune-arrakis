import { lightPars } from './light.glsl';

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  // one triangle covering the screen, on the far plane
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vec3 eye = vec3((position.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (position.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  vDir = transpose(mat3(viewMatrix)) * eye;
}`;

// Blender's own sky (a table centred on the sun), then the dust layer that the
// far dunes fade into, then the disc of the sun.
export const skyFragment = /* glsl */ `
${lightPars}
uniform float uDustHeight;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float up = max(d.y, 0.0);
  float floor_ = uDustHeight / 110000.0;
  float path = uDustHeight / sqrt(up * up + floor_ * floor_);
  float clear = exp(-path / uVisibility);
  vec3 col = mix(horizonDust(d), clearSky(asin(up), fromSun(d)), clear);
  // the disc, softened at the limb; its light is the same as uSunE
  float away = dot(d, uSunDir) > 0.0 ? length(cross(d, uSunDir)) : 1.0;   // no step behind us: fwidth would see an edge there
  float edge = fwidth(away) + uSunRadius * 0.06;
  float disc = 1.0 - smoothstep(uSunRadius - edge, uSunRadius + edge, away);
  float limb = 0.6 + 0.4 * sqrt(max(1.0 - pow(min(away / uSunRadius, 1.0), 2.0), 0.0));
  vec3 halo = clearSky(uSunEl, 0.0);
  halo /= max(dot(halo, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  float power = dot(uSunE, vec3(0.2126, 0.7152, 0.0722)) / (PI * uSunRadius * uSunRadius) * clear * limb;
  col += mix(vec3(1.0), halo, 0.8) * min(power, 9000.0) * disc * step(-0.004, d.y);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), 1.0);
}`;
