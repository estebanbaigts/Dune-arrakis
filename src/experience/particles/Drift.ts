import * as THREE from 'three';
import { driftFragment, driftVertex } from '../shaders/drift.glsl';

/** Height above the sand (m) and peak opacity of each sheet of flying grains. */
const SHEETS = [
  { lift: 0.08, opacity: 0.62 },
  { lift: 0.26, opacity: 0.36 },
  { lift: 0.62, opacity: 0.2 },
];
const RADIUS = 130;
const CELL = 2.5;

/** Sand running over the ripples around the camera. A pure function of time. */
export class Drift {
  readonly group = new THREE.Group();
  readonly uniforms = {
    uTime: { value: 0 },
    uWind: { value: 12 },
    uStrength: { value: 1 },
    uFocus: { value: new THREE.Vector2() },
  };
  private readonly geometry: THREE.PlaneGeometry;
  private readonly forward = new THREE.Vector3();

  constructor(shared: Record<string, THREE.IUniform>, sheets = SHEETS.length) {
    this.group.name = 'SandSnakes';
    const n = Math.round((RADIUS * 2) / CELL);
    this.geometry = new THREE.PlaneGeometry(RADIUS * 2, RADIUS * 2, n, n);
    SHEETS.slice(0, sheets).forEach((sheet, i) => {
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
  }

  update(time: number, camera: THREE.Camera) {
    this.uniforms.uTime.value = time;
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
