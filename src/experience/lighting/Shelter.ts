import * as THREE from 'three';

/** Size of the pictures computed around each letter in Blender's pipeline (lib/rock.py), metres of the stone. */
const TILE = { across: 192, deep: 144 };

const frame = /* glsl */ `
uniform vec3 uFrame;           // centre (east, south) and half-width, metres
vec4 fromAbove(vec4 w) { return vec4((w.x - uFrame.x) / uFrame.z, (uFrame.y - w.z) / uFrame.z, 0.0, 1.0); }
`;

const lettersVertex = /* glsl */ `
${frame}
attribute float tile;
uniform float uTiles;
varying vec2 vAt;
void main() {
  vAt = vec2(0.5 + 0.5 * position.x, (tile + 0.5 - 0.5 * position.z) / uTiles);
  gl_Position = fromAbove(instanceMatrix * vec4(position, 1.0));
}`;
const lettersFragment = /* glsl */ `
uniform sampler2D uAround;
varying vec2 vAt;
void main() { gl_FragColor = vec4(texture2D(uAround, vAt).rrr, 1.0); }`;

const blocksVertex = /* glsl */ `
${frame}
attribute vec3 block;          // half-sizes on the ground, height out of the sand
varying vec2 vAt;
varying vec3 vBlock;
void main() {
  vBlock = block;
  vAt = position.xz * (block.xy + 3.0 * block.z + 0.6);
  gl_Position = fromAbove(instanceMatrix * vec4(vAt.x, 0.0, vAt.y, 1.0));
}`;
// what a low wall hides of the sky, from the distance to it
const blocksFragment = /* glsl */ `
varying vec2 vAt;
varying vec3 vBlock;
void main() {
  float size = min(vBlock.x, vBlock.y);
  vec2 q = vAt / vBlock.xy;
  float d = max((pow(q.x * q.x * q.x * q.x + q.y * q.y * q.y * q.y, 0.25) - 1.0) * size, 0.0);
  float hidden = 0.5 * (1.0 - d / sqrt(d * d + vBlock.z * vBlock.z)) * size / (size + 0.5 * d);
  vec2 edge = 1.0 - smoothstep(0.7, 1.0, abs(vAt) / (vBlock.xy + 3.0 * vBlock.z + 0.6));
  gl_FragColor = vec4(vec3(1.0 - hidden * edge.x * edge.y), 1.0);
}`;

export interface Block {
  position: THREE.Vector3;
  yaw: number;
  /** half-sizes on the ground and height out of the sand, metres */
  size: [number, number, number];
}

/**
 * The sand at the foot of a stone sees less sky: that soft darkness is what
 * makes a rock look laid on the ground. Two pictures seen from above, one of
 * the whole word and a finer one of the gate, hold the share of the sky left.
 */
export class Shelter {
  readonly uniforms;
  private readonly far: THREE.WebGLRenderTarget;
  private readonly near: THREE.WebGLRenderTarget;
  private readonly camera = new THREE.Camera();
  private readonly quad = new THREE.BufferGeometry();

  constructor(private readonly around: THREE.Texture, private readonly tiles: number, size = 1024) {
    const make = () =>
      new THREE.WebGLRenderTarget(size, size, {
        format: THREE.RedFormat,
        type: THREE.UnsignedByteType,
        depthBuffer: false,
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        magFilter: THREE.LinearFilter,
      });
    this.far = make();
    this.near = make();
    this.quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, -1, -1, 0, 1, 1, 0, 1, 1, 0, -1]), 3));
    this.quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.uniforms = {
      uShelter: { value: this.far.texture },
      uShelterFrame: { value: new THREE.Vector3(0, 0, 1) },
      uGateShelter: { value: this.near.texture },
      uGateFrame: { value: new THREE.Vector3(0, 0, 1) },
    };
  }

  /** `letters`: where each stands, in order; the gate gets its own picture. */
  draw(renderer: THREE.WebGLRenderer, letters: THREE.Object3D[], gate: number, blocks: Block[]) {
    const box = new THREE.Box2();
    letters.forEach((l) => {
      const reach = 0.5 * TILE.across * l.scale.x;
      box.expandByPoint(new THREE.Vector2(l.position.x - reach, l.position.z - reach));
      box.expandByPoint(new THREE.Vector2(l.position.x + reach, l.position.z + reach));
    });
    const middle = box.getCenter(new THREE.Vector2());
    const half = box.getSize(new THREE.Vector2());
    this.uniforms.uShelterFrame.value.set(middle.x, middle.y, 0.5 * Math.max(half.x, half.y));
    const g = letters[gate];
    this.uniforms.uGateFrame.value.set(g.position.x, g.position.z, 0.5 * TILE.across * g.scale.x);

    const uFrame = { value: new THREE.Vector3() };
    const multiply = { depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor } as const;
    const scene = new THREE.Scene();
    const ofLetters = this.quad.clone();
    ofLetters.setAttribute('tile', new THREE.InstancedBufferAttribute(new Float32Array(letters.map((_, i) => i)), 1));
    const stones = new THREE.InstancedMesh(
      ofLetters,
      new THREE.ShaderMaterial({ uniforms: { uFrame, uAround: { value: this.around }, uTiles: { value: this.tiles } }, vertexShader: lettersVertex, fragmentShader: lettersFragment, ...multiply }),
      letters.length,
    );
    const m = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    letters.forEach((l, i) => {
      stones.setMatrixAt(i, m.compose(l.position, l.quaternion, new THREE.Vector3(0.5 * TILE.across, 1, 0.5 * TILE.deep).multiplyScalar(l.scale.x)));
    });
    const ofBlocks = this.quad.clone();
    ofBlocks.setAttribute('block', new THREE.InstancedBufferAttribute(new Float32Array(blocks.flatMap((b) => b.size)), 3));
    const fallen = new THREE.InstancedMesh(
      ofBlocks,
      new THREE.ShaderMaterial({ uniforms: { uFrame }, vertexShader: blocksVertex, fragmentShader: blocksFragment, ...multiply }),
      blocks.length,
    );
    blocks.forEach((b, i) => fallen.setMatrixAt(i, m.compose(b.position, turn.setFromAxisAngle(up, b.yaw), new THREE.Vector3(1, 1, 1))));
    stones.frustumCulled = fallen.frustumCulled = false;
    scene.add(stones, fallen);

    const previous = renderer.getRenderTarget();
    const colour = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0xffffff, 1);
    for (const [target, at] of [[this.far, this.uniforms.uShelterFrame], [this.near, this.uniforms.uGateFrame]] as const) {
      uFrame.value.copy(at.value);
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, this.camera);
    }
    renderer.setClearColor(colour, alpha);
    renderer.setRenderTarget(previous);
    for (const mesh of [stones, fallen]) {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
      mesh.dispose();
    }
  }

  dispose() {
    this.far.dispose();
    this.near.dispose();
    this.quad.dispose();
    this.around.dispose();
  }
}
