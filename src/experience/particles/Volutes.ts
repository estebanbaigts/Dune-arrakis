import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { lumpFragment, lumpLightFragment, voluteFragment } from '../shaders/volute.glsl';

/** How many different ones, in columns and rows of one picture. */
export const VOLUTES = { across: 3, down: 2 } as const;
/** Points along the side of each, and of the volume it is drawn from. */
const SIDE = { computer: 256, phone: 160 };
const DEEP = 48;

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * What a cloud of sand is made of: six billows, each lit from six sides, so
 * that any sun can light them later for the price of two reads. Worked out
 * from nothing by the graphics card, a little at a time.
 */
export class Volutes {
  readonly target: THREE.WebGLRenderTarget;

  constructor(private readonly renderer: THREE.WebGLRenderer, phone: boolean) {
    const side = phone ? SIDE.phone : SIDE.computer;
    this.target = new THREE.WebGLRenderTarget(side * VOLUTES.across, side * VOLUTES.down, {
      count: 2,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
  }

  /** Right, left and top; what it hides. */
  get first() {
    return this.target.textures[0];
  }

  /** Bottom, front and back. */
  get second() {
    return this.target.textures[1];
  }

  *bake(): Generator<void> {
    const { renderer, target } = this;
    const volume = (format: THREE.PixelFormat) =>
      new THREE.WebGL3DRenderTarget(DEEP, DEEP, DEEP, { type: THREE.UnsignedByteType, format, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
    const [lump, sides, ends] = [volume(THREE.RedFormat), volume(THREE.RGBAFormat), volume(THREE.RGBAFormat)];
    const uniforms = {
      uLayer: { value: 0 },
      uSize: { value: DEEP },
      uSeed: { value: 0 },
      uLump: { value: lump.texture },
      uSides: { value: sides.texture },
      uEnds: { value: ends.texture },
    };
    const make = (fragmentShader: string, defines = {}) =>
      new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader, defines, depthTest: false, depthWrite: false });
    const [dense, lit, along, seen] = [make(lumpFragment), make(lumpLightFragment, { AXIS: 0 }), make(lumpLightFragment, { AXIS: 2 }), make(voluteFragment)];
    const quad = new FullScreenQuad(dense);
    const draw = (material: THREE.Material, to: THREE.WebGLRenderTarget, layer = 0) => {
      const previous = renderer.getRenderTarget();
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      quad.material = material;
      renderer.setRenderTarget(to, layer);
      quad.render(renderer);
      renderer.setRenderTarget(previous);
      renderer.autoClear = auto;
    };
    const { across, down } = VOLUTES;
    const [w, h] = [target.width / across, target.height / down];
    target.textures.forEach((t) => (t.generateMipmaps = false));
    for (let k = 0; k < across * down; k++) {
      uniforms.uSeed.value = 11.3 + 23.7 * k;
      for (const [material, to] of [[dense, lump], [lit, sides], [along, ends]] as const)
        for (let i = 0; i < DEEP; i++) {
          uniforms.uLayer.value = i;
          draw(material, to, i);
          if (i % 6 === 5) yield;
        }
      const last = k === across * down - 1;
      target.textures.forEach((t) => (t.generateMipmaps = last));
      target.viewport.set((k % across) * w, Math.floor(k / across) * h, w, h);
      draw(seen, target);
      yield;
    }
    target.viewport.set(0, 0, target.width, target.height);
    quad.dispose();
    [dense, lit, along, seen].forEach((m) => m.dispose());
    [lump, sides, ends].forEach((t) => t.dispose());
  }

  dispose() {
    this.target.dispose();
  }
}
