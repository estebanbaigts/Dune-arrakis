import * as THREE from 'three';

const CORNERS = 8;

/** What the sun sees of a few objects: their shadow, for them and for the sand. */
export class SunMap {
  readonly map: THREE.WebGLRenderTarget;
  readonly matrix = new THREE.Matrix4();
  /** share of the map per metre, across and up; least blur and distance kept from the surface, metres */
  readonly soft = new THREE.Vector4();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 10);

  constructor(readonly size: number) {
    this.map = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true });
    const depth = new THREE.DepthTexture(size, size, THREE.UnsignedIntType);
    depth.compareFunction = THREE.LessEqualCompare;
    depth.minFilter = depth.magFilter = THREE.LinearFilter;
    this.map.depthTexture = depth;
  }

  get texture() {
    return this.map.depthTexture as THREE.DepthTexture;
  }

  /** The same for something that moves: a ball around it. `keep`: how much its shape here may stray from the drawn one, metres. */
  frame(centre: THREE.Vector3, radius: number, sun: THREE.Vector3, far: number, keep = 0) {
    const c = this.camera;
    c.position.copy(centre).addScaledVector(sun, radius + 2);
    c.lookAt(centre);
    c.updateMatrixWorld(true);
    c.left = c.bottom = -radius;
    c.right = c.top = radius;
    c.near = 1;
    c.far = 2 * radius + far;
    c.updateProjectionMatrix();
    this.matrix.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const texel = (2 * radius) / this.size;
    this.soft.set(0.5 / radius, 0.5 / radius, 1.4 * texel, 1.7 * texel + keep);
  }

  /** Turn towards the sun and frame `bodies`. `far`: how long their shadow may get, metres. */
  fit(bodies: THREE.Object3D[], sun: THREE.Vector3, far = 2600) {
    const boxes = bodies.map((b) => new THREE.Box3().setFromObject(b));
    const sphere = boxes.reduce((a, b) => a.union(b), new THREE.Box3()).getBoundingSphere(new THREE.Sphere());
    const c = this.camera;
    c.position.copy(sphere.center).addScaledVector(sun, sphere.radius + 50);
    c.lookAt(sphere.center);
    c.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    const lo = new THREE.Vector2(Infinity, Infinity);
    const hi = new THREE.Vector2(-Infinity, -Infinity);
    for (const b of boxes) {
      for (let i = 0; i < CORNERS; i++) {
        v.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(c.matrixWorldInverse);
        lo.set(Math.min(lo.x, v.x), Math.min(lo.y, v.y));
        hi.set(Math.max(hi.x, v.x), Math.max(hi.y, v.y));
      }
    }
    const margin = 0.01 * Math.max(hi.x - lo.x, hi.y - lo.y);
    c.left = lo.x - margin;
    c.right = hi.x + margin;
    c.bottom = lo.y - margin;
    c.top = hi.y + margin;
    c.near = 1;
    c.far = sphere.radius * 2 + far;
    c.updateProjectionMatrix();
    this.matrix.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    const across = c.right - c.left;
    const up = c.top - c.bottom;
    const texel = Math.max(across, up) / this.size;
    this.soft.set(1 / across, 1 / up, 1.4 * texel, 1.7 * texel);
  }

  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.map);
    renderer.clear();
    renderer.render(scene, this.camera);
    renderer.setRenderTarget(previous);
  }

  dispose() {
    this.map.dispose();
  }
}
