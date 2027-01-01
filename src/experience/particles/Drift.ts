import * as THREE from 'three';
import { driftFragment, driftVertex } from '../shaders/drift.glsl';

/** Height above the sand (m) and peak opacity of each sheet of flying grains. */
const SHEETS = [
  { lift: 0.08, opacity: 0.62 },
  { lift: 0.26, opacity: 0.36 },
  { lift: 0.62, opacity: 0.2 },
];
/** One more, that only a strong wind lifts. */
const HIGH = { lift: 1.45, opacity: 0.2 };
/** It takes them along that much faster, metres a second; and there is that much more of them. */
const GALE = { faster: 15, more: 0.75 };
/** What the wind always does, metres a second. */
const STEADY = 12;
const RADIUS = 130;
const CELL = 2.5;

/** Sand running over the ripples around the camera. A pure function of time. */
export class Drift {
  readonly group = new THREE.Group();
  readonly uniforms = {
    uTime: { value: 0 },
    /** metres it has run, its own way and with the strong wind */
    uRun: { value: 0 },
    uStrength: { value: 1 },
    uFocus: { value: new THREE.Vector2() },
  };
  private readonly geometry: THREE.PlaneGeometry;
  private readonly forward = new THREE.Vector3();
  private readonly high: THREE.Mesh;
  private last = 0;
  private extra = 0;

  constructor(shared: Record<string, THREE.IUniform>, sheets = SHEETS.length) {
    this.group.name = 'SandSnakes';
    const n = Math.round((RADIUS * 2) / CELL);
    this.geometry = new THREE.PlaneGeometry(RADIUS * 2, RADIUS * 2, n, n);
    [...SHEETS.slice(0, sheets), HIGH].forEach((sheet, i) => {
      const m = new THREE.ShaderMaterial({
        uniforms: { ...shared, ...this.uniforms, uLift: { value: sheet.lift }, uOpacity: { value: sheet.opacity }, uLayer: { value: i } },
        vertexShader: driftVertex,
        fragmentShader: driftFragment,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        // light sent in rgb, share of the desert hidden in alpha
        depthTest: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });
      const mesh = new THREE.Mesh(this.geometry, m);
      mesh.frustumCulled = false;
      mesh.renderOrder = 10 + i;
      this.group.add(mesh);
    });
    this.high = this.group.children[this.group.children.length - 1] as THREE.Mesh;
  }

  /** `gale`: 0..1, how hard it blows. */
  update(time: number, camera: THREE.Camera, gale = 0) {
    this.extra += THREE.MathUtils.clamp(time - this.last, 0, 0.1) * GALE.faster * gale;
    this.last = time;
    this.uniforms.uTime.value = time;
    this.uniforms.uRun.value = STEADY * time + this.extra;
    this.uniforms.uStrength.value *= 1 + GALE.more * gale;
    this.high.visible = gale > 0.05;
    camera.getWorldDirection(this.forward).setY(0).normalize();
    // whole cells only: the vertices always fall on the same spots of the sand
    this.uniforms.uFocus.value.set(
      Math.round((camera.position.x + this.forward.x * RADIUS * 0.6) / CELL) * CELL,
      Math.round((camera.position.z + this.forward.z * RADIUS * 0.6) / CELL) * CELL,
    );
  }

  dispose() {
    this.geometry.dispose();
    this.group.children.forEach((m) => ((m as THREE.Mesh).material as THREE.Material).dispose());
  }
}
