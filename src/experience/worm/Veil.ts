import * as THREE from 'three';
import { veilFragment, veilVertex } from '../shaders/veil.glsl';

/** Its skin, metres: how far behind its first joint, how far from its middle. */
const SKIN = [[66, 262], [110, 271], [160, 264], [200, 241], [250, 226], [300, 204], [700, 214], [1300, 224], [2100, 234], [2700, 236]] as const;
/** From where to where sand runs down it, metres behind its first joint, one ring of points for so many metres, so many points around. */
const RUNS = { from: 66, to: 2500, every: 40, around: 44 } as const;
/** The skins of sand, from its own outwards: metres off it, dust, grains, how fast it runs. */
const SHELLS = [[7, 1.15, 0.35, 1], [19, 0.42, 0.55, 1.22], [36, 0.06, 0.4, 1.45]] as const;
/** The same for a phone. */
const LIGHT = [[9, 1.2, 0.5, 1]] as const;
/** How fast it runs, metres per second, and what share of the speed at which the worm slides out of its hole; down its flanks when it lies; how soon it dries up, seconds. */
const FLOW = { least: 85, share: 0.35, flanks: 46, dries: 8 };

/** The sand that runs down the worm once it is out: as in the Blender film, one sees its body through it. */
export class Veil {
  readonly mesh: THREE.SkinnedMesh;
  private readonly flow = { value: 0 };
  private readonly lies = { value: 0 };

  /** `joints`: from the head to the tail, one every so many metres. */
  constructor(joints: THREE.Bone[], every: number, uniforms: Record<string, THREE.IUniform>, phone: boolean) {
    const geometry = new THREE.InstancedBufferGeometry();
    const { from, to, around } = RUNS;
    const rings = Math.ceil((to - from) / RUNS.every) + 1;
    const [position, normal, at, index, weight, faces]: number[][] = [[], [], [], [], [], []];
    for (let j = 0; j < rings; j++) {
      const d = from + ((to - from) * j) / (rings - 1);
      const k = SKIN.findIndex(([far]) => far >= d);
      const [a, b] = [SKIN[Math.max(k - 1, 0)], SKIN[Math.max(k, 0)]];
      const r = THREE.MathUtils.mapLinear(d, a[0], b[0] + 1e-6, a[1], b[1]);
      const joint = Math.min(Math.floor(d / every), joints.length - 2);
      for (let i = 0; i <= around; i++) {
        const t = (i / around) * 2 * Math.PI;
        position.push(r * Math.cos(t), r * Math.sin(t), -d);
        normal.push(Math.cos(t), Math.sin(t), 0);
        at.push(i / around, d);
        index.push(joint, joint + 1, 0, 0);
        weight.push(1 - (d / every - joint), d / every - joint, 0, 0);
        if (i === around || j === rings - 1) continue;
        const p = j * (around + 1) + i;
        faces.push(p, p + around + 1, p + 1, p + 1, p + around + 1, p + around + 2);
      }
    }
    const shells = phone ? LIGHT : SHELLS;
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    geometry.setAttribute('aAt', new THREE.Float32BufferAttribute(at, 2));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    geometry.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(shells.flat()), 4));
    geometry.setIndex(faces);
    geometry.instanceCount = shells.length;
    this.mesh = new THREE.SkinnedMesh(
      geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...uniforms, uFlow: this.flow, uLies: this.lies, uDries: { value: FLOW.dries } },
        defines: { BONES: joints.length },
        vertexShader: veilVertex,
        fragmentShader: veilFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Veil';
    this.mesh.bind(new THREE.Skeleton(joints, joints.map((_, i) => new THREE.Matrix4().makeTranslation(0, 0, every * i))), new THREE.Matrix4());
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9; // the clouds of the storm come over it
    this.mesh.visible = false;
  }

  /** A moment further: the worm slides out that fast, metres per second; or it lies on the desert, and the sand runs down its flanks. */
  step(dt: number, slide: number, lies: boolean) {
    this.lies.value = lies ? 1 : 0;
    this.flow.value += dt * (lies ? FLOW.flanks : FLOW.least + FLOW.share * Math.abs(slide));
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
