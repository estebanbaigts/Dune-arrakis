import * as THREE from 'three';
import { deckPars } from '../shaders/cloud.glsl';
import type { Heavens } from './Heavens';

const vertex = /* glsl */ `
uniform mat3 uTurned;          // from the stars to the world
uniform float uNight;
uniform float uVisibility;
uniform float uDustHeight;
uniform float uFine;           // points of the picture for one of the screen
attribute vec2 star;           // how bright, how warm
uniform highp sampler2DArray uShades;
${deckPars}
varying vec3 vLight;
varying float vSize;
void main() {
  vec3 d = uTurned * position;
  float up = max(d.y, 0.0), low = uDustHeight / 110000.0;
  float clear = exp(-uDustHeight / sqrt(up * up + low * low) / uVisibility);
  // the faint ones come out last
  float out_ = smoothstep(0.75 - 0.75 * min(star.x * 0.4, 1.0), 1.0, uNight);
  vLight = mix(vec3(0.62, 0.78, 1.25), vec3(1.25, 0.86, 0.55), star.y) * star.x * out_ * clear * clear * deckShade(cameraPosition, d);
  vSize = max((1.7 + 0.5 * min(star.x, 3.0)) * uFine, 1.7);
  gl_PointSize = vSize + 2.0;
  gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * d * 100.0, 1.0);
  gl_Position.z = d.y < -0.05 || uNight <= 0.0 ? 2.0 * gl_Position.w : gl_Position.w;
}`;

const fragment = /* glsl */ `
varying vec3 vLight;
varying float vSize;
void main() {
  float r = length(gl_PointCoord - 0.5) * (vSize + 2.0) / vSize;
  gl_FragColor = vec4(vLight * exp(-r * r * 11.0), 0.0);
}`;

/** Always the same numbers, one after the other. */
function dice(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Out of the plane of the band where they crowd (`skyFragment`). */
const BAND = new THREE.Vector3(0.52, 0.38, 0.765).normalize();

/** The stars one can tell apart. They turn around the pole as the sun does. */
export class Stars {
  readonly points: THREE.Points;
  /** from the world to the stars: for the sky, that paints the others */
  readonly uniforms = { uStars: { value: new THREE.Matrix3() } };
  private readonly turned = { value: new THREE.Matrix3() };
  private readonly fine = { value: 1 };
  private readonly night: THREE.IUniform<number>;
  private readonly m = new THREE.Matrix4();

  constructor(shared: Record<string, THREE.IUniform>, many: number) {
    const next = dice(9);
    const at = new Float32Array(3 * many);
    const star = new Float32Array(2 * many);
    const v = new THREE.Vector3();
    for (let i = 0; i < many; i++) {
      const y = 2 * next() - 1;
      const a = 2 * Math.PI * next();
      v.set(Math.sqrt(1 - y * y) * Math.cos(a), y, Math.sqrt(1 - y * y) * Math.sin(a));
      // nearly half of them near the band
      if (next() < 0.45) v.addScaledVector(BAND, -v.dot(BAND) * (1 - 0.35 * next())).normalize();
      v.toArray(at, 3 * i);
      // for one bright one, hundreds one hardly sees
      star.set([Math.min(0.16 / (next() + 0.012) ** 0.72, 3.4), next() ** 1.6], 2 * i);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geometry.setAttribute('star', new THREE.BufferAttribute(star, 2));
    this.night = shared.uNight as THREE.IUniform<number>;
    const material = new THREE.ShaderMaterial({
      uniforms: { uTurned: this.turned, uFine: this.fine, uNight: shared.uNight, uVisibility: shared.uVisibility, uDustHeight: shared.uDustHeight, uShades: shared.uShades, uDeck: shared.uDeck, uDeckAt: shared.uDeckAt, uOver: shared.uOver },
      vertexShader: vertex,
      fragmentShader: fragment,
      depthWrite: false,
      depthFunc: THREE.LessEqualDepth,
      transparent: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 6; // over the sky
  }

  /** `fine`: points of the picture that is drawn for one of the screen. */
  update(heavens: Heavens, fine: number) {
    this.points.visible = this.night.value > 0;
    if (!this.points.visible) return;
    this.fine.value = fine;
    this.turned.value.setFromMatrix4(this.m.makeRotationAxis(heavens.pole, -heavens.turn));
    this.uniforms.uStars.value.copy(this.turned.value).transpose();
  }

  dispose() {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
