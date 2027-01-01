import * as THREE from 'three';
import { grainFragment, grainVertex, veilFragment, veilVertex } from '../shaders/rush.glsl';

/** The wind of the erg takes what hangs in the air along: metres per second, east. */
const WIND = 3.4;
/** A strong wind takes it that much faster, and shows that much of it to whoever stands still. */
const GALE = { speed: 15, shows: 0.8 } as const;
const NOWHERE = new THREE.Vector3();
/** How many of each, and the box around the eye they are found in, metres. */
const GRAINS = { computer: 6000, phone: 3400, box: [74, 60, 74] } as const;
const VEILS = { computer: 30, phone: 15, box: [520, 300, 520] } as const;

/**
 * High over the dunes nothing is close enough to tell how fast one goes. So
 * the air itself does: the sand it carries, which one never sees otherwise,
 * streams past as soon as the craft rushes. All of it lives on the graphics
 * card; nothing is drawn below a certain speed.
 */
export class Rush {
  readonly group = new THREE.Group();
  /** how far the eye goes while the shutter is open, metres */
  private readonly flow = { value: new THREE.Vector3() };
  private readonly rush = { value: 0 };
  /** how far a strong wind has taken the air, metres; how far it takes it while the shutter is open */
  private blown = 0;
  private readonly streak = new THREE.Vector3();
  private last = 0;

  constructor(shared: Record<string, THREE.IUniform>, phone: boolean) {
    this.group.name = 'Rush';
    this.group.visible = false;
    for (const { computer, phone: few, box, vertexShader, fragmentShader } of [
      { ...VEILS, vertexShader: veilVertex, fragmentShader: veilFragment },
      { ...GRAINS, vertexShader: grainVertex, fragmentShader: grainFragment },
    ]) {
      const n = phone ? few : computer;
      const geometry = new THREE.InstancedBufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
      geometry.setIndex([0, 1, 2, 0, 2, 3]);
      geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: 4 * n }, () => Math.random()), 4));
      geometry.instanceCount = n;
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.ShaderMaterial({
          uniforms: { ...shared, uFlow: this.flow, uRush: this.rush, uDrift: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...box) } },
          vertexShader,
          fragmentShader,
          transparent: true,
          depthTest: false,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.CustomBlending,
          blendSrc: THREE.SrcAlphaFactor,
          blendDst: THREE.OneMinusSrcAlphaFactor,
          blendSrcAlpha: THREE.OneFactor,
          blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        }),
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = 21 + this.group.children.length;
      this.group.add(mesh);
    }
  }

  /** `rush`: 0..1; `flow`: how far the eye goes while the shutter is open, metres; `time`: of the wind, seconds; `gale`: 0..1, how hard it blows, `open`: how long the shutter is open, seconds. */
  update(rush: number, flow: THREE.Vector3, time: number, gale = 0, open = 0) {
    this.blown += THREE.MathUtils.clamp(time - this.last, 0, 0.1) * GALE.speed * gale;
    this.last = time;
    if (gale > 0.05) {
      flow = this.streak.copy(rush > 0 ? flow : NOWHERE);
      flow.x -= GALE.speed * gale * open;
      rush = Math.max(rush, GALE.shows * THREE.MathUtils.smoothstep(gale, 0.15, 1));
    }
    this.group.visible = rush > 0.01;
    if (!this.group.visible) return;
    this.rush.value = rush;
    this.flow.value.copy(flow);
    for (const mesh of this.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]) {
      const { uDrift, uBox } = mesh.material.uniforms;
      uDrift.value.x = (WIND * time + this.blown) % uBox.value.x;
    }
  }

  dispose() {
    for (const mesh of this.group.children as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
