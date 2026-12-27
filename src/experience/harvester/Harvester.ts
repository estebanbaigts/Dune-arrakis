import * as THREE from 'three';
import { model } from '../core/files';
import { breathe } from '../core/gently';
import type { Body } from '../core/Temporal';
import type { Machine } from '../play/Solids';
import { Shade } from '../company/Shade';
import { SunMap } from '../lighting/SunMap';
import { harvesterCastFragment, harvesterCastVertex, harvesterFragment, harvesterVertex, paneFragment } from '../shaders/harvester.glsl';
import type { Land } from '../world/Land';
import { kitOf, tones } from './kit';
import { Links, site, type Places } from './Links';
import { nowhere, PACE, post, type Post } from './Rows';
import { Skeleton, type HarvesterRig } from './Skeleton';

interface Told {
  rig: HarvesterRig;
  materials: string[];
  places: Places;
  uv: [[number, number], [number, number]];
  edge: number;
  light: { sun: [number, number, number]; back: number; tilt: number; glow: number };
}

/** The ball that holds it: its middle, on its own axes, and how far it reaches, metres; the same from where its axes meet. */
const HEART = new THREE.Vector3(0, 17, 14);
const REACH = 76;
const SPAN = 94;
/** How deep its shoes press the sand, metres. */
const SUNK = 0.12;
/** How long its shadow may get, metres: the sun is low and it stands forty-five metres high. */
const FAR = 420;
/** Its shadow is drawn again so often, seconds, from so near, metres: it works slowly, and the shadow goes along with it. */
const SHADED = [[260, 0.1], [900, 0.35], [Infinity, 1.5]] as const;
/** Farther than this its joints and its chains are not seen to work, metres. */
const STILL = 3200;
/** Farther than this the light it was measured in says nothing of the light it stands in: of the way to the sun, 0..2. */
const ASTRAY = 0.9;
/** The beacons, once the Gouffre comes: turns per second, share of a turn they are lit. */
const BEACON = { rate: 1.55, lit: 0.42 };

const TINT = { blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/**
 * The spice harvester of the Blender scene: its own points, materials and
 * joints, in the light of the site. Where it is and what it does there depend
 * on nothing but the hour: it is the same one for everyone.
 */
export class Harvester implements Body, Machine {
  readonly group: THREE.Object3D;
  readonly reach = SPAN;
  readonly before = new THREE.Matrix4();
  readonly post: Post = nowhere();
  /** the middle of it, in the world */
  readonly heart = new THREE.Vector3();
  /** what the sand must know of it: its shadow, as that of a craft */
  readonly shadow;
  /** share of the sky it hides from the sand it stands on, and how far that picture goes on each side, metres */
  private readonly under;
  /** from the world to its own axes */
  readonly home = new THREE.Matrix4();
  /** its shadow on the sand, laid over the finished desert */
  readonly shade: Shade;
  /** the Gouffre comes: its beacons turn */
  alarm = false;
  /** changes every time something of it moves */
  stirred = 0;
  readonly meshes: THREE.Mesh[] = [];
  private readonly panes: THREE.Mesh[] = [];
  private readonly bones: { bone: THREE.Bone; name: string; head: THREE.Vector3 }[];
  private readonly skeleton: Skeleton;
  private readonly links: Links;
  private readonly sun: SunMap;
  /** the shadow as it was drawn, from its own axes */
  private readonly drawn = new THREE.Matrix4();
  private readonly casts = new THREE.Scene();
  private readonly castGroup = new THREE.Group();
  private readonly castParts: THREE.Mesh[] = [];
  private readonly own;
  private readonly sunBefore = new THREE.Vector3(9, 9, 9);
  private since = Infinity;
  private placed = false;
  private hour = 0;
  private readonly at = new THREE.Matrix4();
  private readonly away = new THREE.Vector3();
  private readonly frustum = new THREE.Frustum();
  private readonly ball = new THREE.Sphere();

  /** `mirror`, `noise`: what the craft reflects, and what its metal is made of. */
  static async load(base: string, shared: Record<string, THREE.IUniform>, mirror: THREE.Texture, noise: THREE.Texture, land: Land, phone: boolean) {
    const { scene, bytes } = await model(`${base}/harvester_light.glb`, true);
    return new Harvester(scene, bytes, shared, mirror, noise, land, phone);
  }

  private constructor(scene: THREE.Object3D, readonly bytes: number, shared: Record<string, THREE.IUniform>, mirror: THREE.Texture, noise: THREE.Texture, private readonly land: Land, phone: boolean) {
    let group = scene;
    scene.traverse((o) => o.userData.rig && (group = o)); // it is not the only one of that name
    this.group = group;
    group.removeFromParent();
    group.visible = false;
    const told = group.userData as Told;
    group.userData = {};
    const part = (name: string) => {
      const o = group.getObjectByName(name)!;
      return ((o as THREE.Mesh).isMesh ? o : o.children.find((c) => (c as THREE.Mesh).isMesh)) as THREE.Mesh;
    };
    const [body, marks, glass] = ['Body', 'Marks', 'Glass'].map((n) => part(`Harvester_${n}`) as THREE.SkinnedMesh);
    const [shoes, cutters] = ['shoes', 'cutters'].map((n) => part(`Harvester_${n}`) as THREE.InstancedMesh);
    this.skeleton = new Skeleton(told.rig);
    this.bones = body.skeleton.bones.map((bone, i) => {
      bone.matrixAutoUpdate = false;
      const { name, head } = told.rig.bones[i];
      if (bone.name.replace(/\W|_/g, '') !== name.replace(/\W|_/g, '')) throw new Error('harvester: its bones are not in the order of its file');
      return { bone, name, head: new THREE.Vector3(...head) };
    });
    this.links = new Links(told.rig, told.places, shoes, cutters);
    this.sun = new SunMap(phone ? 1024 : 2048);
    this.shadow = {
      uCraftShadow: { value: null as THREE.Texture | null },
      uCraftMatrix: { value: new THREE.Matrix4() },
      uCraftSoft: { value: this.sun.soft },
      uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, REACH) },
    };
    const sheet = part('Harvester_Shade');
    sheet.geometry.computeBoundingBox();
    const { max } = sheet.geometry.boundingBox!;
    this.under = { uUnder: { value: (sheet.material as THREE.MeshStandardMaterial).map! }, uUnderHalf: { value: new THREE.Vector2(max.x, max.z) }, uHome: { value: this.home } };
    this.shade = new Shade({ ...shared, ...this.shadow, ...this.under }, 'machine', new THREE.BoxGeometry(1, 1, 1));
    sheet.removeFromParent();

    // ---- what it is made of
    const e = body.skeleton.boneInverses[body.skeleton.bones.findIndex((b) => b.name === 'root')].elements;
    this.own = {
      uBox: { value: new THREE.Vector4(e[12], e[13], e[14], e[0]) },
      uUv: { value: new THREE.Vector4(told.uv[0][0], told.uv[1][0], told.uv[0][1], told.uv[1][1]) },
      uEdge: { value: told.edge },
      uSunAt: { value: new THREE.Vector3(0, 1, 0) },
      uFilm: { value: new THREE.Vector3(...told.light.sun) },
      uScale: { value: new THREE.Vector3(told.light.back, told.light.tilt, told.light.glow * Math.PI) },
      uVolume: { value: noise },
      uMirror: { value: mirror },
      uKit: { value: kitOf(told.materials) },
      uTones: { value: tones },
      uAlarm: { value: 0 },
      uGroundY: { value: 0 },
    };
    const uniforms = { ...shared, ...this.own, ...this.shadow };
    const dress = (mesh: THREE.Mesh, order: number, how: THREE.ShaderMaterialParameters) => {
      (mesh.material as THREE.Material).dispose();
      mesh.material = new THREE.ShaderMaterial({ vertexShader: harvesterVertex, fragmentShader: harvesterFragment, uniforms, ...how });
      mesh.frustumCulled = false; // it goes far out of the box measured at rest
      mesh.renderOrder = order;
      group.add(mesh);
    };
    dress(body, -2, { side: THREE.DoubleSide });
    dress(shoes, -2, { defines: { LINK: 1 } });
    dress(cutters, -2, { defines: { LINK: 1 } });
    dress(marks, -1, { defines: { MARK: 1 } });
    const shine = new THREE.SkinnedMesh(glass.geometry, new THREE.Material());
    shine.name = 'Harvester_Shine';
    shine.bind(glass.skeleton, glass.bindMatrix);
    const pane = { fragmentShader: paneFragment, transparent: true, depthWrite: false };
    dress(glass, 6, { ...pane, defines: { TINT: 1 }, ...TINT });
    dress(shine, 7, { ...pane, ...ADD });
    this.meshes.push(body, shoes, cutters, marks);
    this.panes.push(glass, shine);

    // ---- its shadow
    const cast = (link: boolean) => new THREE.ShaderMaterial({ vertexShader: harvesterCastVertex, fragmentShader: harvesterCastFragment, defines: link ? { LINK: 1 } : {}, side: THREE.DoubleSide, colorWrite: false });
    const solid = new THREE.SkinnedMesh(body.geometry, cast(false));
    solid.bind(body.skeleton, body.bindMatrix);
    const run = cast(true);
    this.castParts.push(solid, ...[shoes, cutters].map((o) => Object.assign(new THREE.InstancedMesh(o.geometry, run, o.count), { instanceMatrix: o.instanceMatrix })));
    for (const m of this.castParts) m.frustumCulled = false;
    this.castGroup.add(...this.castParts);
    this.castGroup.matrixAutoUpdate = false;
    this.casts.add(this.castGroup);
  }

  get matrix() {
    return this.group.matrixWorld;
  }

  /** Everything where that hour wants it, seconds since the first day. `eye`: from where it is seen. */
  step(hour: number, eye: THREE.Vector3) {
    const { group, post: p, skeleton, land } = this;
    const { rig } = skeleton;
    const U = rig.unit;
    this.since += Math.abs(hour - this.hour);
    this.hour = hour;
    this.before.copy(this.matrix);
    post(hour, p);
    const near = this.heart.distanceTo(eye) < STILL || !this.placed;
    const { x: wx, y: wz } = p.way;
    // a plane through nine points of the sand under each pair of tracks
    const under = (leg: string, side: number): [number, number, number] => {
      const [x, y] = rig.legs[leg].at;
      let [h, hu, hv] = [0, 0, 0];
      for (const u of [-7, 0, 7])
        for (const v of [-3.4, 0, 3.4]) {
          const on = u - y * U;
          const left = v + side * x * U;
          const k = land.still(p.x + wx * on + wz * left, p.z + wz * on - wx * left);
          h += k / 9;
          hu += (k * u) / 294;
          hv += (k * v) / 69.36;
        }
      return [h, THREE.MathUtils.radToDeg(Math.atan(hu)), THREE.MathUtils.radToDeg(Math.atan(hv))];
    };
    if (near) {
      const run = PACE * hour;
      skeleton.stand(hour, p.dug, run, p.digs, under);
      const { out } = skeleton;
      const { at } = this;
      for (const { bone, name, head } of this.bones) {
        const m = out[name].elements;
        const { x, y, z } = head;
        at.copy(out[name]).setPosition(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        site(at, U, bone.matrix);
        bone.matrixWorldNeedsUpdate = true;
      }
      this.own.uGroundY.value = skeleton.level;
    }
    group.position.set(p.x, skeleton.level - SUNK, p.z);
    group.rotation.set(0, Math.atan2(wx, wz), 0);
    group.updateMatrixWorld(true);
    if (near) this.links.step(skeleton.out, PACE * hour, rig.pace.chain * p.dug);
    if (!this.placed) this.before.copy(this.matrix);
    this.placed = true;
    this.stirred++;
    this.home.copy(this.matrix).invert();
    const { x, y, z } = this.heart.copy(HEART).applyMatrix4(this.matrix);
    this.shadow.uCraftAt.value.set(x, y, z, REACH);
    this.own.uAlarm.value = this.alarm && (hour * BEACON.rate) % 1 < BEACON.lit ? 1 : 0;
  }

  /** What the sun sees of it, and the light around it. To call once it stands where it should, before the picture. */
  light(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye: THREE.Vector3) {
    const { own, away } = this;
    const at = own.uSunAt.value.copy(sun).transformDirection(this.home);
    away.subVectors(at, own.uFilm.value);
    away.multiplyScalar(Math.min(1, ASTRAY / away.length()));
    at.copy(own.uFilm.value).add(away);
    if (this.sunBefore.distanceTo(at) > 0.02) {
      this.sunBefore.copy(at);
      this.links.light(away);
      this.since = Infinity;
    }
    const far = this.heart.distanceTo(eye);
    if (this.since > SHADED.find(([d]) => far < d)![1]) {
      this.since = 0;
      this.sun.frame(this.heart, REACH, sun, FAR);
      this.castGroup.matrix.copy(this.matrix);
      this.sun.render(renderer, this.casts);
      this.drawn.multiplyMatrices(this.sun.matrix, this.matrix);
      this.shadow.uCraftShadow.value = this.sun.texture;
    }
    this.shadow.uCraftMatrix.value.multiplyMatrices(this.drawn, this.home);
    this.shade.lay(this.heart, REACH, sun, this.land, eye);
  }

  /** All its points as it stands now, on its own axes: what one bumps into. */
  *points() {
    const body = this.meshes[0] as THREE.SkinnedMesh;
    const { count } = body.geometry.getAttribute('position');
    const points = new Float32Array(3 * count);
    const v = new THREE.Vector3();
    const home = new THREE.Matrix4().multiplyMatrices(this.home, body.matrixWorld);
    for (let i = 0; i < count; i++) {
      body.getVertexPosition(i, v).applyMatrix4(home).toArray(points, 3 * i);
      if (i % 512 === 0) yield;
    }
    return { points, index: body.geometry.getIndex()! };
  }

  /** Is any of it in the picture? */
  seen(camera: THREE.Camera) {
    this.frustum.setFromProjectionMatrix(this.at.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    this.ball.set(this.heart, REACH);
    return this.frustum.intersectsSphere(this.ball);
  }

  /** What a graphics card must have been shown before it is needed, a piece at a time. */
  *rehearse(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye: THREE.Vector3, show: (part: THREE.Object3D, flies?: boolean) => void): Generator<void> {
    renderer.initTexture(this.under.uUnder.value);
    yield;
    this.light(renderer, sun, eye);
    yield;
    this.group.visible = true;
    for (const m of [...this.meshes, ...this.panes]) {
      show(m);
      yield;
    }
    this.group.visible = false;
    show(this.shade.mesh, true);
  }

  /** Prepares its shaders while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene, air: THREE.Scene) {
    const all: Promise<unknown>[] = [];
    for (const [part, scene] of [...[...this.meshes, ...this.panes].map((m) => [m, solid] as const), ...this.castParts.map((m) => [m, this.casts] as const), [this.shade.mesh, air] as const]) {
      all.push(renderer.compileAsync(part, camera, scene));
      await breathe();
    }
    await Promise.all(all);
  }

  dispose() {
    this.sun.dispose();
    this.under.uUnder.value.dispose();
    this.shade.mesh.geometry.dispose();
    this.shade.dispose();
    for (const m of [...this.meshes, ...this.panes, ...this.castParts]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      (m as THREE.SkinnedMesh).skeleton?.dispose();
    }
  }
}
