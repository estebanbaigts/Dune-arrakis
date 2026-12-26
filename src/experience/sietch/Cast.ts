import * as THREE from 'three';

const dark = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  vertexShader: `void main() {
  vec4 p = vec4(position, 1.0);
#ifdef USE_INSTANCING
  p = instanceMatrix * p;
#endif
  gl_Position = projectionMatrix * modelViewMatrix * p;
}`,
  fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
});

/** What the sun sees of a box of the sietch, drawn once for each place of the sun. */
export class Cast {
  readonly target: THREE.WebGLRenderTarget;
  /** from the axes of the sietch to the picture */
  readonly at = new THREE.Matrix4();
  /** the picture per metre (2), least blur, distance kept from the surface, metres */
  readonly soft = new THREE.Vector4();
  private readonly eye = new THREE.OrthographicCamera();

  constructor(private readonly box: THREE.Box3, private readonly size: readonly [number, number]) {
    const depthTexture = new THREE.DepthTexture(...size, THREE.UnsignedIntType);
    depthTexture.compareFunction = THREE.LessEqualCompare;
    depthTexture.minFilter = depthTexture.magFilter = THREE.LinearFilter;
    this.target = new THREE.WebGLRenderTarget(...size, { depthTexture, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  }

  /** `things`: drawn as they stand; `sun`: towards it, in the axes of `root`. */
  draw(renderer: THREE.WebGLRenderer, root: THREE.Object3D, sun: THREE.Vector3, things: readonly THREE.Mesh[], blur: number) {
    const e = this.eye;
    const c = new THREE.Vector3();
    const seen = new THREE.Box3();
    e.up.set(0, sun.y > 0.95 ? 0 : 1, sun.y > 0.95 ? 1 : 0);
    e.position.set(0, 0, 0);
    e.lookAt(-sun.x, -sun.y, -sun.z);
    e.updateMatrix();
    const back = e.matrix.clone().invert();
    const { min: a, max: b } = this.box;
    for (let i = 0; i < 8; i++) seen.expandByPoint(c.set(i & 1 ? a.x : b.x, i & 2 ? a.y : b.y, i & 4 ? a.z : b.z).applyMatrix4(back));
    const { min: lo, max: hi } = seen;
    Object.assign(e, { left: lo.x, right: hi.x, bottom: lo.y, top: hi.y, near: -hi.z - 400, far: -lo.z + 5 });
    e.updateMatrixWorld(true);
    e.updateProjectionMatrix();
    root.updateWorldMatrix(true, true);
    const home = root.matrixWorld.clone().invert();
    const stage = new THREE.Scene();
    for (const o of things) {
      const many = o as THREE.InstancedMesh;
      const m = many.isInstancedMesh ? Object.assign(new THREE.InstancedMesh(o.geometry, dark, 0), { count: many.count, instanceMatrix: many.instanceMatrix }) : new THREE.Mesh(o.geometry, dark);
      m.matrixAutoUpdate = m.frustumCulled = false;
      m.matrix.multiplyMatrices(home, o.matrixWorld);
      stage.add(m);
    }
    const [was, auto] = [renderer.getRenderTarget(), renderer.autoClear];
    renderer.autoClear = true;
    renderer.setRenderTarget(this.target);
    renderer.render(stage, e);
    renderer.setRenderTarget(was);
    renderer.autoClear = auto;
    this.at.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(e.projectionMatrix).multiply(e.matrixWorldInverse);
    const cell = Math.max((hi.x - lo.x) / this.size[0], (hi.y - lo.y) / this.size[1]);
    this.soft.set(1 / (hi.x - lo.x), 1 / (hi.y - lo.y), Math.max(blur, 1.3 * cell), 0.03 + 1.5 * cell);
  }

  dispose() {
    this.target.dispose();
    this.target.depthTexture?.dispose();
  }
}
