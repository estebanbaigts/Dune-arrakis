import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { aroundFragment, blendFragment, bothFragment, evenFragment, gatherFragment, lessFragment, reachFragment } from '../shaders/lens.glsl';
import { flatVertex } from '../shaders/spice.glsl';

/** Size of the blurred picture, beside the sharp one; of the powder. */
const SHARE = { soft: 1 / 2, near: 1 / 16, dust: 1 / 3 } as const;

/** What the lens must know of the scene; it gives back how far everything in it is. */
export interface Optics extends Record<string, THREE.IUniform> {
  uOptics: { value: THREE.Vector3 };
  uClip: { value: THREE.Vector2 };
  uSize: { value: THREE.Vector2 };
  uDepth: { value: THREE.Texture | null };
}

/** The picture as a camera sees it from very near: sharp at one distance only. */
export class Lens {
  /** the finished picture, in light */
  readonly target: THREE.WebGLRenderTarget;
  private readonly sharp: THREE.WebGLRenderTarget;
  private readonly depth = new THREE.DepthTexture(4, 4, THREE.FloatType);
  private readonly whole: THREE.WebGLRenderTarget;
  private readonly small: THREE.WebGLRenderTarget;
  private readonly near: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly soft: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly dust: THREE.WebGLRenderTarget;
  private readonly quad = new FullScreenQuad();
  private readonly own;
  private readonly passes;

  constructor(private readonly optics: Optics, samples: number) {
    const target = (o: THREE.RenderTargetOptions = {}) =>
      new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o });
    this.sharp = target({ samples, depthBuffer: true, depthTexture: this.depth });
    [this.target, this.whole, this.small, this.dust] = [target(), target(), target(), target()];
    this.near = [target(), target()];
    this.soft = [target(), target()];
    optics.uDepth.value = this.depth;
    this.own = {
      uFrom: { value: null as THREE.Texture | null },
      uStep: { value: new THREE.Vector2() },
      uWhole: { value: new THREE.Vector2() },
      uNearby: { value: this.near[1].texture },
      uSoftened: { value: this.soft[1].texture },
      uVeil: { value: this.dust.texture },
      uDesert: { value: null as THREE.Texture | null },
      uFlown: { value: null as THREE.Texture | null },
      uShare: { value: new THREE.Vector3(1, 1, 1) },
    };
    const uniforms = { ...optics, ...this.own };
    const pass = (fragmentShader: string) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: flatVertex, fragmentShader, uniforms, depthTest: false, depthWrite: false });
    this.passes = {
      less: pass(lessFragment), reach: pass(reachFragment), around: pass(aroundFragment), gather: pass(gatherFragment), even: pass(evenFragment), both: pass(bothFragment), blend: pass(blendFragment),
    };
  }

  /** `width` x `height`: the screen; the grains are drawn at `scale` times that. */
  resize(width: number, height: number, scale: number) {
    const [w, h] = [Math.max(2, Math.round(width * scale)), Math.max(2, Math.round(height * scale))];
    if (this.sharp.width === w && this.sharp.height === h && this.target.width === width && this.target.height === height) return;
    const size = (t: THREE.WebGLRenderTarget, k: number) => t.setSize(Math.max(2, Math.ceil(w * k)), Math.max(2, Math.ceil(h * k)));
    this.sharp.setSize(w, h);
    this.whole.setSize(w, h);
    this.target.setSize(width, height);
    [this.small, ...this.soft].forEach((t) => size(t, SHARE.soft));
    this.near.forEach((t) => size(t, SHARE.near));
    size(this.dust, SHARE.dust);
    this.own.uWhole.value.set(1 / w, 1 / h);
    this.optics.uSize.value.set(w, h);
  }

  /** Points of the picture from its top to its bottom. */
  get height() {
    return this.sharp.height;
  }

  /** `air`: what is already blurred by itself, drawn over the picture; `powder`: laid before it. */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, air: THREE.Scene, powder: THREE.Scene, camera: THREE.Camera) {
    const { sharp, small, near, soft, dust, whole, passes } = this;
    const auto = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(sharp);
    renderer.render(scene, camera);
    renderer.setRenderTarget(dust);
    renderer.render(powder, camera);
    this.pass(renderer, passes.less, sharp, small);
    this.pass(renderer, passes.reach, small, near[0]);
    this.pass(renderer, passes.around, near[0], near[1]);
    this.pass(renderer, passes.gather, small, soft[0]);
    this.pass(renderer, passes.even, soft[0], soft[1]);
    this.pass(renderer, passes.both, sharp, whole);
    renderer.autoClear = false;
    renderer.setRenderTarget(whole);
    renderer.render(air, camera);
    renderer.autoClear = auto;
  }

  /** Laid over the desert: `share` 0, nothing but it; 1, nothing of it; how much larger the desert is than it was, then the grains. */
  blend(renderer: THREE.WebGLRenderer, desert: THREE.Texture, flown: THREE.Texture, share: number, nearer: number, larger: number) {
    const { own } = this;
    own.uDesert.value = desert;
    own.uFlown.value = flown;
    own.uShare.value.set(share, nearer, larger);
    this.pass(renderer, this.passes.blend, this.whole, this.target);
    return this.target;
  }

  private pass(renderer: THREE.WebGLRenderer, material: THREE.Material, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) {
    this.own.uFrom.value = from.texture;
    this.own.uStep.value.set(1 / from.width, 1 / from.height);
    this.quad.material = material;
    renderer.setRenderTarget(to);
    this.quad.render(renderer);
  }

  async compile(renderer: THREE.WebGLRenderer) {
    const [flat, one] = [new THREE.Scene(), new THREE.OrthographicCamera()];
    const sheet = new THREE.PlaneGeometry(2, 2);
    await Promise.all(Object.values(this.passes).map((m) => renderer.compileAsync(new THREE.Mesh(sheet, m), one, flat)));
    sheet.dispose();
  }

  dispose() {
    [this.sharp, this.target, this.whole, this.small, this.dust, ...this.near, ...this.soft].forEach((t) => t.dispose());
    this.depth.dispose();
    Object.values(this.passes).forEach((m) => m.dispose());
    this.quad.dispose();
  }
}
