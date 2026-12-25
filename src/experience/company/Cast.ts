import * as THREE from 'three';
import { breathe } from '../core/gently';
import { Figure } from './Figure';
import { Kind, ROLES } from './Fremen';

type Role = (typeof ROLES)[number];

/** The three of Blender, each brought the first time someone looks like it: whoever is alone never waits for them. */
export class Cast {
  private readonly kinds = new Map<Role, Promise<Kind>>();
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

  /** What the one of that place looks like. */
  call(place: number) {
    const role = ROLES[place % ROLES.length];
    let kind = this.kinds.get(role);
    if (!kind) {
      this.kinds.set(role, (kind = this.bring(role)));
      kind.catch(() => this.kinds.delete(role)); // will be asked for again
    }
    return kind;
  }

  private async bring(role: Role) {
    const kind = await Kind.load(this.base, role, this.renderer, this.phone);
    if (this.model) return kind;
    const model = (this.model = new Figure(this.uniforms, true));
    model.dress(kind);
    const { renderer, camera, solid } = this;
    await renderer.compileAsync(model.group, camera, solid);
    // the first time it draws something, a graphics card stops for a moment: in a picture nobody sees, a piece at a time
    const eye = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    eye.position.set(0, 1, 5);
    eye.updateMatrixWorld();
    const small = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType });
    model.group.visible = true;
    for (const mesh of model.group.children) {
      mesh.visible = true;
      renderer.setRenderTarget(small);
      renderer.render(mesh, eye);
      renderer.setRenderTarget(null);
      await breathe();
    }
    model.shade(renderer, new THREE.Vector3(0.6, 0.5, 0.6).normalize());
    small.dispose();
    return kind;
  }

  dispose() {
    this.model?.dispose();
    for (const kind of this.kinds.values()) kind.then((k) => k.dispose(), () => {});
  }
}
