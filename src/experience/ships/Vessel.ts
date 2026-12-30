import * as THREE from 'three';
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { model } from '../core/files';
import { breathe } from '../core/gently';
import type { Body } from '../core/Temporal';
import { Shade } from '../company/Shade';
import { SunMap } from '../lighting/SunMap';
import { castFragment } from '../shaders/skin.glsl';
import { flameFragment, flameVertex, paneFragment, shipCastVertex, shipFragment, shipVertex } from '../shaders/ship.glsl';
import type { Land } from '../world/Land';

export type ShipKind = 'ray' | 'anvil';

/** What glows on them, and what lights each: Blender's names. */
const LIT = { eye: 'eye', jets: 'jets', lift: 'lift', throat: 'jets', embers: 'embers', inside: 'embers', lintel: 'embers', sting: 'sting', lamps: 'lamps' } as const;
/** What is built here instead (Hold.ts): one still bumps into it, nobody sees it. */
const REBUILT = 'hold';
type Matter = keyof typeof LIT;
export type Power = (typeof LIT)[Matter];
/** How bright each is in the light of the site, against Blender's. */
const SHINES: Partial<Record<Matter, number>> = { throat: 10, inside: 10, lintel: 10 };
/** What is drawn in turn: the metal before the ground, what is painted on it, then what one sees through. */
const TURN = { metal: -1.3, mark: -1.2, glass: 8.2 } as const;
/** Blending: light added to what is behind, or what is behind seen through a colour. Never touches the distances kept in alpha. */
const KEEPS = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, transparent: true } as const;
const PANE = { ...KEEPS, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const ADD = { ...KEEPS, blendDst: THREE.OneFactor } as const;

/** How each is measured: the ball that holds it, its middle, on its own axes, and how far it reaches; nearer than that it is drawn with all its points; how long its shadow may get; how far above the sand little comes from it: metres. */
export interface Scale {
  heart: readonly [number, number, number];
  reach: number;
  near: number;
  far: number;
  low: number;
  /** points along a side of what the sun sees of it: on a computer, on a phone */
  map: readonly [number, number];
  /** its shape as the sun sees it strays that much from the drawn one, metres */
  keep: number;
  /** balls that stand for it: what they hide of the sky from the sand under it; to its left, up, ahead, and how large */
  hulls: readonly (readonly [number, number, number, number])[];
}

/** One of the two, as Blender made it: as many as one likes may look like it. */
export class Make<Told> {
  readonly told: Told;
  private readonly pictures: THREE.Texture[] = [];

  static async load<Told>(base: string, kind: ShipKind, phone: boolean) {
    const { scene, bytes } = await model(`${base}/${kind}${phone ? '_light' : ''}.glb`, true);
    return new Make<Told>(kind, scene.getObjectByName(kind)!, bytes, phone);
  }

  private constructor(readonly kind: ShipKind, readonly root: THREE.Object3D, readonly bytes: number, readonly phone: boolean) {
    this.told = root.userData as Told;
    root.removeFromParent();
    root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const { name, map, normalMap, roughnessMap, emissiveMap } = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (name === `${kind}_${REBUILT}`) return;
      for (const t of [map, normalMap, roughnessMap, emissiveMap]) {
        if (!t || this.pictures.includes(t)) continue;
        t.anisotropy = phone ? 2 : 6;
        this.pictures.push(t);
      }
    });
  }

  /** Its pictures go to the graphics card, one at a time: the visit goes on. */
  async send(renderer: THREE.WebGLRenderer) {
    for (const t of this.pictures) {
      renderer.initTexture(t);
      await breathe();
    }
  }

  dispose() {
    for (const t of this.pictures) t.dispose();
    this.root.traverse((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).geometry.dispose());
  }
}

/** The shadow of one, for whatever else may stand in it. */
export type Shadow = Record<'uCraftShadow' | 'uCraftMatrix' | 'uCraftSoft' | 'uCraftAt' | 'uCraftHull', THREE.IUniform>;

/** A mouth of fire: where, which way, how wide and how high, how long at rest: metres. */
export interface Mouth {
  at: THREE.Vector3;
  way: THREE.Vector3;
  wide: number;
  high: number;
  long: number;
  power: Power;
}

/** The sun may turn that far, radians, before the shadow of one that stands there is drawn again. */
const CREEPS = 0.0015;
const Z = new THREE.Vector3(0, 0, 1);

/** Farther than this from one picture to the next it was put somewhere else, metres. */
const LEAP = 9;

/** A ship of Blender, somewhere: its bones, what glows on it, what the sun sees of it. What moves its bones is in Ray.ts and Anvil.ts. */
export class Vessel implements Body {
  readonly group = new THREE.Group();
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  readonly heart = new THREE.Vector3();
  get reach() {
    return this.scale.reach;
  }
  readonly shade: Shade;
  readonly shadow: Shadow;
  /** 0 asleep, 1 lit */
  readonly power: Record<Power, number> = { eye: 0, jets: 0, lift: 0, embers: 0.1, sting: 0, lamps: 0.2 };
  /** something of it has changed since it was last drawn */
  stirs = true;
  /** something of it that throws a shadow has */
  protected turned = true;
  /** what lies on it, for the sun */
  readonly load: Vessel[] = [];
  protected readonly bones: Record<string, THREE.Object3D> = {};
  protected readonly rest: Record<string, THREE.Vector3> = {};
  private readonly sizes: Record<'near' | 'far', THREE.SkinnedMesh[]> = { near: [], far: [] };
  private readonly lits: { power: Power; uniform: THREE.IUniform<number> }[] = [];
  private readonly flames: { mesh: THREE.Mesh; power: Power }[] = [];
  private readonly burns = {} as Record<Power, THREE.IUniform<number>>;
  private readonly blows = { value: 0 };
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly sun: SunMap;
  private readonly casts = new THREE.Scene();
  /** what the sun sees of it: the simpler of its two shapes */
  readonly solid: THREE.Mesh[] = [];
  /** what is built here and throws a shadow too */
  protected readonly props: THREE.Mesh[] = [];
  /** what one bumps into and never sees */
  readonly unseen: THREE.SkinnedMesh[] = [];
  /** what the light of the site needs to know of it */
  protected readonly lighting: Record<string, THREE.IUniform>;
  private readonly own = { uGroundY: { value: -1e5 }, uLow: { value: 1 } };
  private readonly v = new THREE.Vector3();
  private fresh = true;
  private readonly last = new THREE.Vector3(9, 9, 9);

  /** `hull`: the shadow of the other one, in which it may stand. */
  constructor(readonly make: Make<unknown>, readonly scale: Scale, uniforms: Record<string, THREE.IUniform>, hull: Shadow | null, private readonly land: Land, box: THREE.BoxGeometry) {
    const { group } = this;
    const { phone, kind } = make;
    this.sun = new SunMap(scale.map[phone ? 1 : 0]);
    this.shadow = {
      uCraftShadow: { value: null as THREE.Texture | null },
      uCraftMatrix: { value: this.sun.matrix },
      uCraftSoft: { value: this.sun.soft },
      uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, scale.reach) },
      uCraftHull: { value: scale.hulls.map((b) => new THREE.Vector4(0, -1e5, 0, b[3])) },
    };
    this.shade = new Shade({ ...uniforms, ...this.shadow }, kind === 'ray' ? 'ray' : 'carrier', box);
    this.own.uLow.value = scale.low;
    const other = hull ?? NONE;
    const all = (this.lighting = { ...uniforms, ...this.shadow, ...this.own, uHullShadow: other.uCraftShadow, uHullMatrix: other.uCraftMatrix, uHullSoft: other.uCraftSoft, uHullAt: other.uCraftAt });
    group.name = `Ship_${kind}`;
    group.visible = false;
    group.rotation.order = 'YXZ';
    const body = clone(make.root);
    group.add(body);
    group.updateMatrixWorld(true);
    const known = new Map<string, THREE.ShaderMaterial>();
    const gone: THREE.Mesh[] = [];
    body.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh) {
        this.bones[o.name] = o;
        this.rest[o.name] = o.position.clone();
        return;
      }
      const from = mesh.material as THREE.MeshStandardMaterial;
      const matter = from.name.slice(kind.length + 1);
      const near = /_near$/.test(mesh.name) || /_near$/.test(mesh.parent!.name);
      if (matter === REBUILT) {
        gone.push(mesh);
        if (!near) this.unseen.push(bare(mesh));
        return;
      }
      let m = known.get(matter);
      if (!m) known.set(matter, (m = this.dress(matter, from, all)));
      mesh.material = m;
      mesh.frustumCulled = false;
      mesh.renderOrder = matter === 'glass' ? TURN.glass : matter === 'mark' ? TURN.mark : TURN.metal;
      this.sizes[near ? 'near' : 'far'].push(mesh);
    });
    for (const mesh of gone) mesh.removeFromParent();
    for (const mesh of this.sizes.far) if (mesh.renderOrder === TURN.metal) this.solid.push(bare(mesh));
    this.casts.matrixWorldAutoUpdate = false;
  }

  private dress(matter: string, from: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>) {
    const { map, normalMap, roughnessMap, emissiveMap, emissive, emissiveIntensity, color, opacity } = from;
    const both = { vertexShader: shipVertex, side: THREE.DoubleSide } as const;
    let m: THREE.ShaderMaterial;
    if (matter === 'glass') m = new THREE.ShaderMaterial({ ...both, ...PANE, fragmentShader: paneFragment, uniforms: { ...uniforms, uGlass: { value: new THREE.Vector4(color.r, color.g, color.b, opacity) } } });
    else {
      const lit = matter in LIT ? (matter as Matter) : null;
      const kind = matter === 'mark' ? 'MARK' : lit && !map ? 'GLOW' : lit ? 'LIT' : '';
      const fire = { value: 1 };
      if (lit) this.lits.push({ power: LIT[lit], uniform: fire });
      const glows = new THREE.Vector3(emissive.r, emissive.g, emissive.b).multiplyScalar(emissiveIntensity * (lit ? (SHINES[lit] ?? 1) : 0));
      m = new THREE.ShaderMaterial({
        ...both, fragmentShader: shipFragment, defines: kind ? { [kind]: 1 } : {},
        uniforms: { ...uniforms, uColour: { value: map }, uRelief: { value: normalMap }, uShine: { value: roughnessMap }, uEmber: { value: emissiveMap }, uTint: { value: new THREE.Vector3(color.r, color.g, color.b) }, uGlows: { value: glows }, uFire: fire },
      });
    }
    this.materials.push(m);
    return m;
  }

  /** Its mouths of fire; `shines`: how bright. */
  protected light(mouths: readonly Mouth[], uniforms: Record<string, THREE.IUniform>, shines: number) {
    for (const { at, way, wide, high, long, power } of mouths) {
      this.burns[power] ??= { value: 0 };
      let m = this.materials.find((n) => n.userData.power === power);
      if (!m) {
        m = new THREE.ShaderMaterial({ ...ADD, vertexShader: flameVertex, fragmentShader: flameFragment, side: THREE.DoubleSide, uniforms: { uVisibility: uniforms.uVisibility, uPower: this.burns[power], uBlows: this.blows, uFlame: { value: shines } } });
        m.userData.power = power;
        this.materials.push(m);
      }
      const mesh = new THREE.Mesh(cone, m);
      mesh.quaternion.setFromUnitVectors(Z, way);
      mesh.scale.set(wide, high, long);
      mesh.position.copy(at);
      mesh.renderOrder = 9.2;
      mesh.frustumCulled = false;
      this.flames.push({ mesh, power });
      this.bones.body.add(mesh);
    }
  }

  /** Where a bone, or a place marked on it, is now. */
  mark(name: string, target: THREE.Vector3) {
    return target.setFromMatrixPosition(this.bones[name].matrixWorld);
  }

  /** A place of its own axes, in the world; and the way back. */
  out(p: THREE.Vector3) {
    return p.applyMatrix4(this.group.matrixWorld);
  }
  in(p: THREE.Vector3) {
    return p.applyMatrix4(this.home);
  }
  readonly home = new THREE.Matrix4();

  /** It was somewhere else a moment ago. */
  appear() {
    this.fresh = true;
  }

  /** Its bones are where they should be. `ground`: how high the sand is under it. */
  protected stand(ground: number, moved: boolean) {
    const { group, heart, v, matrix, before, scale } = this;
    this.own.uGroundY.value = ground;
    before.copy(matrix);
    group.updateMatrixWorld(true);
    this.home.copy(group.matrixWorld).invert();
    v.copy(heart);
    heart.fromArray(scale.heart).applyMatrix4(group.matrixWorld);
    matrix.copy(group.matrixWorld).setPosition(heart);
    if (this.fresh || v.distanceTo(heart) > LEAP) before.copy(matrix);
    this.fresh = false;
    moved ||= !before.equals(matrix);
    this.turned ||= moved;
    this.stirs ||= moved;
    this.shadow.uCraftAt.value.set(heart.x, heart.y, heart.z, scale.reach);
    scale.hulls.forEach(([x, y, z, r], i) => {
      v.set(x, y, z).applyMatrix4(group.matrixWorld);
      this.shadow.uCraftHull.value[i].set(v.x, v.y, v.z, r);
    });
    for (const { power, uniform } of this.lits) {
      const to = Math.max(this.power[power], 0);
      if (Math.abs(to - uniform.value) > 1e-3) this.stirs = true;
      uniform.value = to;
    }
  }

  /** What burns goes on burning. */
  protected blow(dt: number) {
    this.blows.value = (this.blows.value + dt) % 60;
    for (const [power, u] of Object.entries(this.burns)) u.value = this.power[power as Power];
    for (const { mesh, power } of this.flames) mesh.visible = this.power[power] > 0.04;
  }

  /** What the eye sees of it, and the sun. `lies`: it lies on the other one, which throws its shadow for it. */
  draw(renderer: THREE.WebGLRenderer, eye: Readonly<THREE.Vector3>, sun: THREE.Vector3, lies = false) {
    const { heart, group, shade, scale } = this;
    const away = heart.distanceTo(eye);
    const near = away < scale.near && this.sizes.near.length > 0;
    for (const o of this.sizes.near) o.visible = near;
    for (const o of this.sizes.far) o.visible = !near;
    group.visible = true;
    // as long as nothing of it moves, and the sun hardly has, its shadow stays as it is
    if (this.turned || this.last.distanceTo(sun) > CREEPS || !this.shadow.uCraftShadow.value) this.see(renderer, sun);
    if (lies) shade.mesh.visible = false;
    else shade.lay(heart, scale.reach, sun, this.land, eye as THREE.Vector3);
  }

  /** What the sun sees of it. */
  see(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    this.sun.frame(this.heart, this.scale.reach, sun, this.scale.far, this.scale.keep);
    this.casts.children = [this, ...this.load].flatMap((s) => [...s.solid, ...s.props]);
    this.sun.render(renderer, this.casts);
    this.shadow.uCraftShadow.value = this.sun.texture;
    this.last.copy(sun);
    this.turned = false;
  }

  /** Its shadow is to be drawn again. */
  reshade() {
    this.turned = true;
  }

  get meshes(): THREE.Mesh[] {
    return [...this.sizes.near, ...this.sizes.far, ...this.flames.map((f) => f.mesh)] as THREE.Mesh[];
  }

  /** Prepares the shader of its shadow. */
  compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    this.casts.children = [...this.solid, ...this.props];
    return Promise.all([this.solid[0], ...this.props].map((m) => renderer.compileAsync(m, camera, this.casts)));
  }

  hide() {
    this.group.visible = this.shade.mesh.visible = false;
  }

  dispose() {
    for (const m of this.materials) m.dispose();
    this.sun.dispose();
    this.shade.dispose();
  }
}

/** Nothing there to stand in the shadow of. */
const NONE: Shadow = { uCraftShadow: { value: null }, uCraftMatrix: { value: new THREE.Matrix4() }, uCraftSoft: { value: new THREE.Vector4() }, uCraftAt: { value: new THREE.Vector4() }, uCraftHull: { value: [] } };
const cone = new THREE.CylinderGeometry(1, 1, 1, 28, 18, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
const solid = new THREE.ShaderMaterial({ vertexShader: shipCastVertex, fragmentShader: castFragment, side: THREE.DoubleSide });
/** Its shape alone, moved by the same bones. */
function bare(mesh: THREE.SkinnedMesh) {
  const shape = new THREE.SkinnedMesh(mesh.geometry, solid);
  shape.bind(mesh.skeleton, mesh.bindMatrix);
  shape.frustumCulled = false;
  return shape;
}
