import * as THREE from 'three';
import { CSM } from 'three/examples/jsm/csm/CSM.js';

export interface LightPreset {
  sun_azimuth_deg: number;
  sun_elevation_deg: number;
  sun_direction: [number, number, number];
  sun_color: [number, number, number];
  overcast: number;
  haze_color: [number, number, number];
  visibility_m: number;
  exposure_stops: number;
  sky: {
    zenith: [number, number, number];
    horizon: [number, number, number];
    zenith_sample_elevation_deg?: number;
    horizon_sample_elevation_deg?: number;
  } | null;
}

const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize((modelMatrix * vec4(position, 0.0)).xyz);
  vec4 p = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.0);
  gl_Position = p.xyww;   // always on the far plane
}`;

// Display-referred sky: zenith / horizon colours sampled from the Cycles
// lookdev render of the same preset, plus forward-scattering glow and disc.
const skyFragment = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uOvercast;
uniform vec2 uSampleSin;   // sin(elevation) of the horizon and "zenith" samples
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, -0.2, 1.0);
  // the two colours sit at the elevations they were measured at; above the
  // upper sample the sky keeps deepening a little towards the real zenith
  float ts = clamp((up - uSampleSin.x) / max(uSampleSin.y - uSampleSin.x, 1e-3), 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, smoothstep(0.0, 1.0, ts));
  float above = smoothstep(uSampleSin.y, 1.0, up);
  col = mix(col, uZenith * vec3(0.86, 0.9, 0.94), above);
  float t = clamp(up / max(uSampleSin.y, 1e-3), 0.0, 1.0);
  col = mix(col, uHorizon * 1.04, (1.0 - smoothstep(0.0, uSampleSin.x * 2.0, up)) * 0.6); // bright rim
  col = mix(col, uHorizon * 0.92, smoothstep(0.0, -0.08, up));   // below horizon: haze
  float mu = max(dot(d, uSunDir), 0.0);
  float glow = pow(mu, 8.0) * 0.35 + pow(mu, 64.0) * 0.6;
  col += uSunColor * glow * (1.0 - uOvercast) * (0.6 + 0.4 * (1.0 - t));
  float disc = smoothstep(0.99996, 0.99999, mu) * (1.0 - uOvercast);
  col = mix(col, vec3(1.0, 0.97, 0.9), disc);
  // triangular dither of +-1 level: an 8-bit canvas would otherwise cut this
  // very gentle gradient into steps with wavy edges (visible colour bands)
  vec2 q = gl_FragCoord.xy;
  float n1 = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
  float n2 = fract(sin(dot(q + 17.0, vec2(39.3468, 11.135))) * 24634.6345);
  col += (n1 - n2) / 255.0;
  gl_FragColor = vec4(col, 1.0);
}`;

/** Sun illuminance in three.js units, matched by eye and by patch statistics to the Cycles lookdev. */
export const EXPOSURE_SCALE = Number(new URLSearchParams(location.search).get('exp') ?? 1.35);
export const SUN_SCALE = Number(new URLSearchParams(location.search).get('sun') ?? 7.0);

/** Sun, sky dome, ambient fill and cascaded shadows for the erg. */
export class Atmosphere {
  readonly sky: THREE.Mesh;
  readonly hemi: THREE.HemisphereLight;
  readonly csm: CSM;
  private readonly skyUniforms = {
    uZenith: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color(1, 0.9, 0.75) },
    uOvercast: { value: 0 },
    uSampleSin: { value: new THREE.Vector2(Math.sin(0.018), Math.sin(0.22)) },
  };

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, shadowSize = 2048) {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      side: THREE.BackSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32), mat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -1;
    scene.add(this.sky);

    this.hemi = new THREE.HemisphereLight(0x9fb0c0, 0x8a5a33, 0.6);
    scene.add(this.hemi);

    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: 4,
      maxFar: 9000,
      mode: 'practical',
      shadowMapSize: shadowSize,
      shadowBias: -0.0002,
      lightDirection: new THREE.Vector3(-1, -0.3, 0).normalize(),
      lightIntensity: 3,
      lightNear: 1,
      lightFar: 20000,
      lightMargin: 600,
    });
    this.csm.fade = true;
  }

  apply(p: LightPreset, renderer: THREE.WebGLRenderer) {
    const dir = new THREE.Vector3(...p.sun_direction).normalize();
    this.skyUniforms.uSunDir.value.copy(dir);
    this.skyUniforms.uSunColor.value.setRGB(...p.sun_color);
    this.skyUniforms.uOvercast.value = p.overcast;
    if (p.sky) {
      this.skyUniforms.uZenith.value.setRGB(...p.sky.zenith);
      this.skyUniforms.uHorizon.value.setRGB(...p.sky.horizon);
      const rad = THREE.MathUtils.degToRad;
      this.skyUniforms.uSampleSin.value.set(
        Math.sin(rad(p.sky.horizon_sample_elevation_deg ?? 1)),
        Math.sin(rad(p.sky.zenith_sample_elevation_deg ?? 12.5)),
      );
    }
    this.csm.lightDirection.copy(dir).negate();
    const sun = (1 - p.overcast) * SUN_SCALE * Math.min(1, 0.35 + p.sun_elevation_deg / 20);
    for (const l of this.csm.lights) {
      l.intensity = sun;
      l.color.setRGB(...p.sun_color);
    }
    // ambient fill: sky above, warm sand bounce below
    const zen = p.sky ? new THREE.Color().setRGB(...p.sky.zenith, THREE.SRGBColorSpace) : new THREE.Color(0.6, 0.65, 0.7);
    this.hemi.color.copy(zen);
    this.hemi.groundColor.setRGB(0.5, 0.36, 0.24);
    this.hemi.intensity = 1.1 + 1.6 * p.overcast;
    renderer.toneMappingExposure = Math.pow(2, p.exposure_stops) * EXPOSURE_SCALE;
  }

  update() {
    this.csm.update();
  }
}
