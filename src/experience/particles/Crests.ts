import * as THREE from 'three';
import type { Relief } from '../world/Relief';
import { behindPars } from '../shaders/drift.glsl';
import { lightPars, noisePars } from '../shaders/light.glsl';

const vertex = /* glsl */ `
attribute float aAlong;      // metres along the ridge, positive downwind
attribute float aUp;         // 0 at the sand, 1 at the top of the curtain
attribute float aStrength;
varying vec3 vWorld;
varying float vAlong;
varying float vHeight;
varying float vStrength;
void main() {
  vWorld = position;
  vAlong = aAlong;
  vHeight = aUp;
  vStrength = aStrength;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

const fragment = /* glsl */ `
${lightPars}
${noisePars}
${behindPars}
uniform float uTime;
uniform float uTall;
uniform float uPresence;
varying vec3 vWorld;
varying float vAlong;
varying float vHeight;
varying float vStrength;
void main() {
  float up = vHeight * uTall;
  float dist = length(cameraPosition - vWorld);
  // seen from afar only: up close the drifting sheets take over
  float reach = smoothstep(170.0, 420.0, dist) * smoothstep(-0.02 * dist, 0.02 * dist, behind() - dist);
  if (reach <= 0.0) discard;
  float run = vAlong - uTime * 6.6;                        // 0.55 x the wind
  // the sheet leaves the sand thin and dense, then climbs and thins out in gusts
  float gust = smoothstep(0.30, 0.74, noise2(vec2(run * 0.0095, uTime * 0.05 + 7.0)));
  float lean = up * 1.6;                                   // the higher, the farther downwind
  float puff = fbm2(vec2((run - lean) * 0.030, up * 0.085 - uTime * 0.07), 3);
  float wisp = fbm2(vec2((run - lean) * 0.085 + 9.0, up * 0.30 - uTime * 0.05), 3);
  float body = 0.75 * exp(-up / (1.6 + 2.0 * gust)) + 0.55 * exp(-up / (5.0 + 11.0 * gust)) * gust;
  float a = body * smoothstep(0.26, 0.70, puff * 0.6 + wisp * 0.4);
  a *= uPresence * vStrength * reach * (1.0 - smoothstep(0.55, 1.0, vHeight)) * 0.85;
  if (a < 0.004) discard;
  vec3 v = (vWorld - cameraPosition) / dist;
  float mu = max(dot(v, uSunDir), 0.0);
  float forward = 0.10 + 0.30 * pow(mu, 10.0) + 0.55 * pow(mu, 120.0);
  vec3 rho = vec3(0.62, 0.47, 0.31);
  vec3 light = rho / PI * (skyIrradiance(normalize(uSunDir + vec3(0.0, 0.5, 0.0))) + uSunE * duneShadow(vWorld + vec3(0.0, 1.5, 0.0)) * forward);
  float d;
  vec3 col = throughAir(light, vWorld, d);
  gl_FragColor = vec4(clamp(col, 0.0, 6e4), a * wallThrough(vWorld));
}`;

const COLUMNS = 260;
const TALL = 42;

/**
 * Spindrift: the ridges seen from the point of arrival smoke in the wind. A
 * curtain stands on the very line where the sand meets the sky; veils run
 * along it with the grains and glow where the sun shines through.
 */
export class Crests {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = { uTime: { value: 0 }, uTall: { value: TALL }, uPresence: { value: 1 } };
  private readonly geometry = new THREE.BufferGeometry();

  constructor(shared: Record<string, THREE.IUniform>) {
    const n = (COLUMNS + 1) * 2;
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    for (const name of ['aAlong', 'aUp', 'aStrength']) this.geometry.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n), 1));
    const index: number[] = [];
    for (let i = 0; i < COLUMNS; i++) index.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3);
    this.geometry.setIndex(index);
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, ...this.uniforms },
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        depthTest: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
    this.mesh.name = 'Spindrift';
  }

  /** Follow the ridge line, as seen from the point of arrival. */
  place(relief: Relief, camera: THREE.PerspectiveCamera) {
    const half = Math.min(Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect) + 0.12, 0.75);
    const f = camera.getWorldDirection(new THREE.Vector3());
    const heading = Math.atan2(f.x, -f.z);
    const position = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    const along = this.geometry.getAttribute('aAlong') as THREE.BufferAttribute;
    const up = this.geometry.getAttribute('aUp') as THREE.BufferAttribute;
    const strength = this.geometry.getAttribute('aStrength') as THREE.BufferAttribute;
    let run = 0;
    let last: { x: number; z: number; distance: number } | null = null;
    for (let i = 0; i <= COLUMNS; i++) {
      const r = relief.ridge(camera.position, heading - half + (2 * half * i) / COLUMNS, 1000);
      const jump = last ? Math.abs(r.distance - last.distance) : 0;
      if (last) run += Math.min(Math.hypot(r.x - last.x, r.z - last.z), 25);
      last = r;
      for (let k = 0; k < 2; k++) {
        const j = 2 * i + k;
        position.setXYZ(j, r.x, r.y - 0.8 + k * TALL, r.z);
        along.setX(j, run);
        up.setX(j, k);
        // the curtain opens where the ridge jumps from one dune to another
        strength.setX(j, jump > 60 ? 0 : 1);
      }
    }
    [position, along, up, strength].forEach((a) => (a.needsUpdate = true));
  }

  /** `presence`: 0 none .. 1 */
  show(presence: number, time: number) {
    this.mesh.visible = presence > 0.004;
    this.uniforms.uPresence.value = presence;
    this.uniforms.uTime.value = time;
  }

  dispose() {
    this.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
