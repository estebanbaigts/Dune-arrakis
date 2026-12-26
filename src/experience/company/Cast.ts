import * as THREE from 'three';
import type { Who } from '../../content/looks';
import { breathe } from '../core/gently';
import { Figure } from './Figure';
import { Kind } from './Fremen';

/** The three of Blender, each brought the first time someone looks like it: whoever is alone never waits for them. */
export class Cast {
  private readonly kinds = new Map<Who, Promise<Kind>>();
  /** never seen: the graphics card has met them all in this one */
  private model: Figure | null = null;

  constructor(
    private readonly base: string,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly camera: THREE.Camera,
    private readonly solid: THREE.Scene,
    private readonly uniforms: Record<string, THREE.IUniform>,
    readonly phone: boolean,
  ) {}

  call(who: Who) {
    let kind = this.kinds.get(who);
    if (!kind) {
      this.kinds.set(who, (kind = this.bring(who)));
      kind.catch(() => this.kinds.delete(who)); // will be asked for again
    }
    return kind;
  }

  private async bring(who: Who) {
    const kind = await Kind.load(this.base, who, this.renderer, this.phone);
    if (this.model) return kind;
    const model = (this.model = new Figure(this.uniforms, true));
    model.dress(kind);
    const { renderer, camera, solid } = this;
    await renderer.compileAsync(model.group, camera, solid);
    await this.show(model);
    return kind;
  }

  /** The first time it draws something, a graphics card stops for a moment: in a picture nobody sees, a piece at a time. */
  private async show(model: Figure) {
    const { renderer } = this;
    const eye = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    eye.position.set(0, 1, 5);
    eye.updateMatrixWorld();
    const small = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    const { visible } = model.group;
    model.group.visible = true;
    for (const mesh of model.group.children) {
      mesh.visible = true;
      renderer.setRenderTarget(small);
      renderer.render(mesh, eye);
      renderer.setRenderTarget(null);
      await breathe();
    }
    model.shade(renderer, new THREE.Vector3(0.6, 0.5, 0.6).normalize());
    model.group.visible = visible;
    small.dispose();
  }

  /** Someone who is drawn like nobody else, oneself: known to the graphics card before one sees them. */
  async ready(figure: Figure) {
    const { renderer, camera, solid } = this;
    await renderer.compileAsync(figure.group, camera, solid);
    await this.show(figure);
    figure.ready = true;
  }

  dispose() {
    this.model?.dispose();
    for (const kind of this.kinds.values()) kind.then((k) => k.dispose(), () => {});
  }
}
