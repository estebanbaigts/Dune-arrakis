import * as THREE from 'three';
import { model } from '../core/files';
import { breathe } from '../core/gently';
import type { Body } from '../core/Temporal';
import type { Figure } from '../company/Figure';
import { castMaterial } from '../company/Fremen';
import { Shade } from '../company/Shade';
import { SunMap } from '../lighting/SunMap';
import { castFragment } from '../shaders/skin.glsl';
import { rideCastVertex, rideFragment, rideVertex } from '../shaders/ride.glsl';
import type { Land } from '../world/Land';
import { CANNONS, type Cannon } from './Cannon';
import type { Drive, Kind, Rules } from './Drive';

/** Every part of it, and whoever rides it, is no farther than this from its middle, metres; that is so high over the sand. */
const REACH = { lame: 2.75, rafale: 3.2 } as const;
const MIDDLE = 0.95;
/** Nearer than this, metres, it is drawn with all its points; farther than that nobody sees its shadow on itself. */
const NEAR = 24;
const SHADED = 700;
/** The sun may turn that far, radians, before the shadow of one that stands there is drawn again. */
const CREEPS = 0.0015;
/** How long its shadow may get, metres. */
const FAR = 500;
/** From one picture to the next it goes no farther than this, metres: it was put somewhere else. */
const LEAP = 6;
/** Balls that stand for it: what they hide of the sky from the sand under it; to its left, up, ahead, and how large, metres. */
const HULLS: Record<Kind, readonly (readonly [number, number, number, number])[]> = {
  lame: [[0, 0.5, -1.2, 0.42], [0, 0.6, -0.55, 0.4], [0, 0.6, 0.1, 0.4], [0, 0.62, 0.65, 0.34], [0, 0.35, 1.1, 0.26], [0, 0.95, -0.2, 0.36]],
  rafale: [[0, 0.95, -1.5, 0.85], [0, 0.75, -0.4, 0.7], [0, 0.7, 0.6, 0.6], [0, 0.6, 1.5, 0.45], [0.95, 0.4, -1.1, 0.4], [-0.95, 0.4, -1.1, 0.4]],
};
/** How bright an ember of Blender is in the light of the site. */
const EMBER = 1;

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);

/** One of the two, as Blender made it: as many as one likes may look like it. */
export class Make {
  readonly rules: Rules;
  /** how bright its embers are at most */
  readonly shines: number;
  private readonly pictures: THREE.Texture[] = [];

  static async load(base: string, kind: Kind, phone: boolean) {
    const { scene, bytes } = await model(`${base}/${kind}${phone ? '_light' : ''}.glb`, true);
    return new Make(kind, scene.getObjectByName(kind)!, bytes, phone);
  }

  private constructor(readonly kind: Kind, readonly root: THREE.Object3D, readonly bytes: number, phone: boolean) {
    this.rules = root.userData as Rules;
    root.removeFromParent();
    let most = 0;
    root.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const { map, normalMap, roughnessMap, emissiveMap, emissiveIntensity } = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (emissiveMap) most = Math.max(most, emissiveIntensity);
      for (const t of [map, normalMap, roughnessMap, emissiveMap]) {
        if (!t || this.pictures.includes(t)) continue;
        t.anisotropy = phone ? 2 : 6;
        this.pictures.push(t);
      }
    });
    this.shines = most * EMBER;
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

interface Part {
  node: THREE.Object3D;
  /** where Blender pinned it */
  pin: THREE.Vector3;
}

const cast = castMaterial();

/** A machine of the sand, somewhere: its parts as its springs, its bars and its wheel have them, and what the sun sees of it. */
export class Ride implements Body {
  readonly group = new THREE.Group();
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  readonly reach: number;
  readonly heart = new THREE.Vector3();
  readonly shade: Shade;
  readonly shadow;
  /** something of it has changed since it was last drawn */
  stirs = true;
  private readonly parts: Record<string, Part> = {};
  private readonly sizes: Record<'near' | 'far', THREE.Object3D[]> = { near: [], far: [] };
  private readonly bends: { foot: string; keys: number[][] }[];
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly casts = new THREE.Scene();
  private readonly castGroup = new THREE.Group();
  private readonly sun: SunMap;
  private readonly own = { uFire: { value: 0 }, uSole: { value: -1e5 } };
  private readonly axis: THREE.Vector3;
  private readonly head: THREE.Vector3;
  private readonly fan: THREE.Vector3 | null;
  private readonly bars = new THREE.Quaternion();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private fresh = true;
  /** what the sun saw it by the last time: how bright its embers were, where it stood, with how many points, and somebody on it */
  private readonly last = { fire: -1, near: false, rider: false, sun: new THREE.Vector3() };

  constructor(readonly make: Make, uniforms: Record<string, THREE.IUniform>, private readonly land: Land, private readonly cannon: Cannon, box: THREE.BoxGeometry, phone: boolean) {
    const { rules, kind } = make;
    this.reach = REACH[kind];
    this.sun = new SunMap(phone ? 512 : 1024);
    this.shadow = {
      uCraftShadow: { value: null as THREE.Texture | null },
      uCraftMatrix: { value: this.sun.matrix },
      uCraftSoft: { value: this.sun.soft },
      uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, this.reach) },
      uCraftHull: { value: HULLS[kind].map((b) => new THREE.Vector4(0, -1e5, 0, b[3])) },
    };
    this.shade = new Shade({ ...uniforms, ...this.shadow }, 'ride', box);
    const { group } = this;
    group.name = `Ride_${kind}`;
    group.visible = false;
    group.rotation.order = 'YXZ';
    const body = make.root.clone(true);
    group.add(body);
    group.updateMatrixWorld(true);
    const known = new Map<THREE.Material, THREE.ShaderMaterial>();
    const { part, out, up, ahead, from: sleeve, wide, slides } = CANNONS[kind];
    /** `barrel`: from the axes of that piece to those of the machine, for what slides and reddens */
    const dress = (from: THREE.MeshStandardMaterial, barrel: THREE.Matrix4 | null) => {
      let m = barrel ? undefined : known.get(from);
      if (m) return m;
      const { map, normalMap, roughnessMap, emissiveMap } = from;
      const mark = !normalMap;
      m = new THREE.ShaderMaterial({
        uniforms: { ...uniforms, ...this.shadow, ...this.own, uColour: { value: map }, ...(!mark && { uRelief: { value: normalMap }, uShine: { value: roughnessMap }, uEmber: { value: emissiveMap } }),
          ...(barrel && { uTo: { value: barrel }, uFrom: { value: new THREE.Matrix3().setFromMatrix4(barrel.clone().invert()) }, uBarrel: { value: new THREE.Vector4(out, up, wide, sleeve) }, uMouth: { value: new THREE.Vector2(ahead, slides) }, uBack: { value: cannon.back }, uRed: cannon.red }) },
        vertexShader: rideVertex, fragmentShader: rideFragment, side: THREE.DoubleSide, defines: mark ? { MARK: 1 } : barrel ? { BARREL: 1 } : {},
      });
      if (!barrel) known.set(from, m);
      this.materials.push(m);
      return m;
    };
    for (const node of body.children) {
      this.parts[node.name] = { node, pin: node.position.clone() };
      for (const size of node.children)
        size.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const from = mesh.material as THREE.MeshStandardMaterial;
          const barrel = node.name === part && from.normalMap ? new THREE.Matrix4().makeTranslation(node.position).multiply(node.matrixWorld.clone().invert()).multiply(mesh.matrixWorld) : null;
          mesh.material = dress(from, barrel);
          mesh.renderOrder = from.normalMap ? -1.2 : -1.1;
          mesh.frustumCulled = true;
          mesh.updateMorphTargets();
          this.sizes[size.name.endsWith('_near') ? 'near' : 'far'].push(mesh);
        });
    }
    const keys = (part: string) => {
      const all: number[][] = [];
      this.parts[part].node.traverse((o) => (o as THREE.Mesh).morphTargetInfluences && all.push((o as THREE.Mesh).morphTargetInfluences!));
      return all;
    };
    this.bends = Object.entries(rules.follow).map(([part, foot]) => ({ foot, keys: keys(part) }));
    this.axis = new THREE.Vector3(...rules.bars.axis).normalize();
    this.head = new THREE.Vector3(...rules.bars.at);
    this.fan = rules.fan ? new THREE.Vector3(...rules.fan.axis).normalize() : null;
    // its shadow is that of its simpler shapes
    this.casts.add(this.castGroup);
    this.castGroup.matrixAutoUpdate = false;
    this.casts.matrixWorldAutoUpdate = false;
  }

  /** The two pieces it is drawn with, for whoever shows them to the graphics card. */
  get meshes() {
    return [...this.sizes.near, ...this.sizes.far] as THREE.Mesh[];
  }

  /** It was somewhere else a moment ago. */
  appear() {
    this.fresh = true;
  }

  /** Every part of it where `drive` has it. */
  pose(drive: Drive) {
    const { group, parts, bars, q, axis, head } = this;
    const { rules, time: t } = drive;
    const { clamp } = THREE.MathUtils;
    // its engine shakes all that it carries while it waits
    const k = drive.runs ? 0.0016 * (1 - clamp(Math.abs(drive.v) / 4, 0, 1)) : 0;
    group.position.set(drive.x + k * Math.sin(t * 83), drive.y - rules.sunk + k * Math.sin(t * 71 + 1) + 1.4 * k * Math.sin(t * 29), drive.z);
    group.rotation.set(-drive.pitch, drive.turn, -drive.roll);
    this.own.uFire.value = this.make.shines * drive.fire;
    this.own.uSole.value = drive.feet.reduce((s, f) => s + f.y * f.share, 0);
    bars.setFromAxisAngle(axis, drive.bars);
    for (const { foot, keys } of this.bends) for (const w of keys) w[0] = drive.foot[foot].give / rules.give;
    for (const f of drive.feet) {
      const { node, pin } = parts[f.node];
      node.position.copy(pin).setY(pin.y + f.give);
      if (f.node === 'wheel') {
        node.quaternion.setFromAxisAngle(X, drive.wheel);
        continue;
      }
      // it lies on the sand, or hangs, its tip up
      node.quaternion.setFromAxisAngle(X, -clamp((f.over < 0.02 ? f.slope : drive.pitch + 0.1) - drive.pitch, -0.5, 0.5));
      if (rules.leans) {
        node.position.sub(head).applyQuaternion(bars).add(head);
        node.quaternion.premultiply(bars);
      } else if (f.steers) node.quaternion.premultiply(q.setFromAxisAngle(Y, drive.bars));
    }
    parts.bars.node.quaternion.copy(bars);
    if (rules.vanes) {
      const a = rules.vanes.turn * drive.bars;
      for (const n of ['vane_L', 'vane_M', 'vane_R']) parts[n].node.quaternion.setFromAxisAngle(Y, a);
      const { node, pin } = parts.vanes;
      node.position.copy(pin).add(this.v.set(-rules.vanes.rod * Math.sin(a), 0, -rules.vanes.rod * (Math.cos(a) - 1)));
      parts.fans.node.quaternion.setFromAxisAngle(this.fan!, drive.fan);
    }
    this.stand();
  }

  /** A place of what carries its guns, as Blender measured it: to its left, up, ahead; where it is now. */
  carried(left: number, up: number, ahead: number, target: THREE.Vector3) {
    const { node, pin } = this.parts[CANNONS[this.make.kind].part];
    return target.set(left, up, ahead).sub(pin).applyMatrix4(node.matrixWorld);
  }

  /** Where one of its guns ends, the one on its left, 1, or on its right, -1; 0: between both. */
  mouth(side: number, target: THREE.Vector3) {
    const { out, up, ahead } = CANNONS[this.make.kind];
    return this.carried(side * out, up, ahead, target);
  }

  /** The way its barrels look. */
  nose(target: THREE.Vector3) {
    return target.set(0, 0, 1).transformDirection(this.parts[CANNONS[this.make.kind].part].node.matrixWorld);
  }

  /** The bars, as they are turned: the way there from their own axes to those of the machine. */
  handles(target: THREE.Matrix4) {
    return target.compose(this.head, this.bars, ONE).multiply(this.m.makeTranslation(-this.head.x, -this.head.y, -this.head.z));
  }
  private readonly m = new THREE.Matrix4();

  private stand() {
    const { group, heart, v, matrix, before } = this;
    before.copy(matrix);
    group.updateMatrixWorld(true);
    v.copy(heart);
    heart.set(0, MIDDLE, 0).applyMatrix4(group.matrixWorld);
    matrix.copy(group.matrixWorld).setPosition(heart);
    if (this.fresh || v.distanceTo(heart) > LEAP) before.copy(matrix);
    this.fresh = false;
    this.stirs ||= this.cannon.back.lengthSq() > 0 || !before.equals(matrix) || Math.abs(this.own.uFire.value - this.last.fire) > 1e-3;
    this.last.fire = this.own.uFire.value;
    this.shadow.uCraftAt.value.set(heart.x, heart.y, heart.z, this.reach);
    HULLS[this.make.kind].forEach(([x, y, z, r], i) => {
      v.set(x, y, z).applyMatrix4(group.matrixWorld);
      this.shadow.uCraftHull.value[i].set(v.x, v.y, v.z, r);
    });
  }

  /** What the eye sees of it, and the sun: with whoever rides it. Before the picture. */
  draw(renderer: THREE.WebGLRenderer, eye: Readonly<THREE.Vector3>, sun: THREE.Vector3, rider: Figure | null) {
    const { heart, group, shade } = this;
    const away = heart.distanceTo(eye);
    const near = away < NEAR && this.sizes.near.length > 0;
    for (const o of this.sizes.near) o.visible = near;
    for (const o of this.sizes.far) o.visible = !near;
    group.visible = true;
    if (away > SHADED && this.shadow.uCraftShadow.value) return void (shade.mesh.visible = false);
    const { last } = this;
    // as long as nothing of it moves, and the sun hardly has, its shadow stays as it is
    if (this.stirs || rider || last.rider || last.near !== near || last.sun.distanceTo(sun) > CREEPS || !this.shadow.uCraftShadow.value) {
      this.see(renderer, sun, rider);
      last.sun.copy(sun);
    }
    [last.near, last.rider] = [near, rider !== null];
    shade.lay(heart, this.reach, sun, this.land, eye as THREE.Vector3);
  }

  /** What the sun sees of it, with whoever rides it. */
  private see(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, rider: Figure | null) {
    const { group, casts, castGroup } = this;
    this.sun.frame(this.heart, this.reach, sun, FAR);
    // lent for a moment: they belong to the desert
    const lent: [THREE.Mesh, THREE.Material][] = [];
    const lend = (o: THREE.Object3D, material: THREE.Material) => o.traverse((m) => {
      if (!(m as THREE.Mesh).isMesh || !m.visible) return;
      lent.push([m as THREE.Mesh, (m as THREE.Mesh).material as THREE.Material]);
      (m as THREE.Mesh).material = material;
    });
    lend(group, solid);
    if (rider) lend(rider.group, cast);
    castGroup.children = rider ? [group, rider.group] : [group];
    this.sun.render(renderer, casts);
    castGroup.children = [];
    for (const [mesh, material] of lent) mesh.material = material;
    this.shadow.uCraftShadow.value = this.sun.texture;
  }

  /** Prepares the shader of its shadow. */
  compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera) {
    const all = this.meshes.map((m) => new THREE.Mesh(m.geometry, solid));
    return renderer.compileAsync(new THREE.Group().add(...all), camera, this.casts);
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

const ONE = new THREE.Vector3(1, 1, 1);
const solid = new THREE.ShaderMaterial({ vertexShader: rideCastVertex, fragmentShader: castFragment, side: THREE.DoubleSide });
