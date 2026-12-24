import * as THREE from 'three';
import { model, raw } from '../core/files';
import { breathe, gently } from '../core/gently';
import { SunMap } from '../lighting/SunMap';
import { wormCastFragment, wormCastVertex, wormCrystalFragment, wormCrystalVertex, wormHideFragment, wormVertex } from '../shaders/worm.glsl';
import { depthFragment, depthVertex } from '../shaders/veil.glsl';
import { Hide } from './Hide';
import { Hooks } from './Hooks';
import { Teeth } from './Teeth';
import throat from './throat.bin?url';
import { Veil } from './Veil';

/** What Blender taught it: it comes out of the sand, sways, goes back. Each one starts where the one before ends. */
export type Move = 'Breach' | 'Sway' | 'Withdraw';

/** A way for it to lie along, instead of the movements of Blender: metres along that way, more of them towards its head. */
export interface Way {
  /** Where its axis is there and how it is turned: its back along y, its head towards z. Says how high that is over the sand, metres. */
  pose(l: number, at: THREE.Vector3, turn: THREE.Quaternion): number;
}

/** Half as thick as its widest ring, metres: what must be left around its joints. */
const GIRTH = 260;
/** Its joints under this height over the sand, metres, are out of reach and cast no shadow: as it stands, as it swims. */
const BURIED = { stands: -120, swims: -235 };
/** How long its shadow may get, metres: the sun is low and it stands twelve hundred metres high. */
const FAR = 9000;
/** A joint that has never come out of the sand, seconds. */
const NEVER = -1;
/** The sand its head throws over itself runs off its back: it is that much farther behind every second, metres. */
const WET = 46;
/** How far its skin is from its joints, metres: its mouth, its body, its great rings, which nobody can stand in the way of as it swims by. */
const SKIN = { mouth: 250, body: 214, rings: 231 };
/** How far behind its lips its first joint is, metres (in front of them: below zero), and how far apart they are. */
const JOINTS = { first: -160, every: 80 };
/** Its lips stand level with this joint, that wide, metres: the mouth wide open, half open, shut. */
const LIPS = { joint: 1, wide: [214, 118, 24] } as const;
/** Its throat ends there, metres behind its first joint, and is that wide. Nothing is seen beyond. */
const END = { at: 520, wide: 118 };
/** What flies is not seen in its mouth: the end of its throat counts as near as its lips, metres. */
const MAW = END.at - JOINTS.first;
/** From how near its teeth are drawn as fine as they can be, metres: a computer, a phone. */
const NEAR = { computer: 2600, phone: 1200 };

const PICTURES = ['uColour', 'uRelief', 'uSkin', 'uEmbers'] as const;

/** What the sand must know of it: its shadow, and that of the dust. There from the first picture, long before the worm. */
export const wormOnSand = () => ({
  uWormShadow: { value: null as THREE.Texture | null },
  uWormMatrix: { value: new THREE.Matrix4() },
  uWormSoft: { value: new THREE.Vector4() },
  /** the middle of what is out, and how far around it that reaches; nothing is out: 0 */
  uWormAt: { value: new THREE.Vector4() },
  uCloud: { value: new THREE.Vector4() },
  uCloudMore: { value: new THREE.Vector2(1, 0) },
});

/**
 * The sandworm of the Blender scene: its own skin, its own joints, its own
 * movements, in the light of the site. Its root is the hole it comes out of; it
 * leans the way its root is turned.
 */
export class Worm {
  readonly group = new THREE.Group();
  /** from the head to the tail, one every eighty metres */
  readonly joints: THREE.Bone[] = [];
  /** seconds since each of them came out of the sand */
  readonly since: Float32Array;
  /** how high each of them is over the sand, metres */
  readonly over: Float32Array;
  move: Move = 'Breach';
  /** seconds since that movement started */
  clock = 0;
  /** how fast it slides out of its hole, metres per second; back into it: below zero */
  slide = 0;
  private readonly root: THREE.Object3D;
  private readonly mixer: THREE.AnimationMixer;
  private readonly clips = new Map<Move, THREE.AnimationAction>();
  private readonly meshes: THREE.SkinnedMesh[] = [];
  /** the head and the teeth of the file: their shapes are those of the mouth, half open and shut */
  private readonly mouths: THREE.SkinnedMesh[] = [];
  private teeth: Teeth | null = null;
  /** the sand that runs down it: drawn over the desert, with what flies */
  readonly veil: Veil;
  /** where one can hold on to it, and stand; and what by */
  skin: Hide | null = null;
  readonly hooks: Hooks;
  private readonly crystal: THREE.ShaderMaterial;
  private readonly end: THREE.Mesh;
  private readonly casts: THREE.SkinnedMesh[] = [];
  private readonly castScene = new THREE.Scene();
  private readonly castGroup = new THREE.Group();
  private readonly sun: SunMap;
  private readonly box = new THREE.Box3();
  private readonly ball = new THREE.Sphere();
  private readonly v = new THREE.Vector3();

  static async load(base: string, shared: Record<string, THREE.IUniform>, shadow: ReturnType<typeof wormOnSand>, mirror: THREE.Texture, phone: boolean) {
    const [{ scene, animations, bytes }, deep] = await Promise.all([
      model(`${base}/${phone ? 'sandworm_light' : 'sandworm'}.glb`, true),
      phone ? raw(throat, true) : null, // the light one has teeth on its first rows only
    ]);
    const worm = new Worm(scene, animations, bytes, shared, shadow, mirror, phone);
    await gently(worm.plant(deep));
    return worm;
  }

  /** Its teeth, cut again as finely as Blender does; and what its hide is like, for whoever climbs on it. */
  private *plant(throat: ArrayBuffer | null): Generator<void> {
    this.skin = yield* Hide.of(this.meshes.filter((m) => !this.mouths.includes(m)));
    const from = this.mouths.find((m) => m.name === 'Worm_Teeth')!;
    this.teeth = yield* Teeth.plant(from, this.crystal, throat);
    this.crystal.uniforms.uGape.value = from.morphTargetInfluences;
    this.meshes.push(...this.teeth.meshes);
    this.root.add(...this.teeth.meshes);
  }

  private constructor(
    scene: THREE.Object3D,
    animations: THREE.AnimationClip[],
    readonly bytes: number,
    shared: Record<string, THREE.IUniform>,
    private readonly shadow: ReturnType<typeof wormOnSand>,
    mirror: THREE.Texture,
    private readonly phone: boolean,
  ) {
    this.root = scene.getObjectByName('Sandworm')!;
    this.group.name = 'Sandworm';
    this.group.rotation.order = 'YXZ';
    this.group.visible = false;
    this.group.add(this.root);
    this.root.traverse((o) => (o as THREE.Bone).isBone && this.joints.push(o as THREE.Bone));
    this.joints.sort((a, b) => a.name.localeCompare(b.name));
    this.since = new Float32Array(this.joints.length).fill(NEVER);
    this.over = new Float32Array(this.joints.length).fill(-GIRTH);
    this.sun = new SunMap(phone ? 1024 : 2048);
    shadow.uWormMatrix.value = this.sun.matrix;
    shadow.uWormSoft.value = this.sun.soft;
    const uniforms = { ...shared, ...shadow, uMirror: { value: mirror }, uSince: { value: this.since } };
    const defines = { BONES: this.joints.length };
    this.crystal = new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uGape: { value: [0, 0] }, uMaw: { value: new THREE.Vector4() }, uMawAxis: { value: new THREE.Vector3() } },
      vertexShader: wormCrystalVertex,
      fragmentShader: wormCrystalFragment,
    });
    const cast = new THREE.ShaderMaterial({ vertexShader: wormCastVertex, fragmentShader: wormCastFragment, side: THREE.DoubleSide, colorWrite: false });
    const found: THREE.SkinnedMesh[] = [];
    this.root.traverse((o) => (o as THREE.SkinnedMesh).isSkinnedMesh && found.push(o as THREE.SkinnedMesh));
    this.root.updateMatrixWorld(true);
    for (const mesh of found) {
      // the tail stays under the sand, whatever it does
      if (mesh.name === 'Worm_Tail') {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        continue;
      }
      const from = mesh.material as THREE.MeshStandardMaterial;
      if (mesh.morphTargetInfluences) this.mouths.push(mesh);
      if (from.map) {
        const maps = { uColour: { value: from.map }, uRelief: { value: from.normalMap }, uSkin: { value: from.roughnessMap }, uEmbers: { value: from.emissiveMap } };
        for (const { value } of Object.values(maps)) if (value) value.anisotropy = phone ? 4 : 8;
        const uRest = { value: new THREE.Matrix4().multiplyMatrices(mesh.skeleton.boneInverses[0], mesh.bindMatrix) };
        mesh.material = new THREE.ShaderMaterial({ vertexShader: wormVertex, defines: { ...defines, ...(from.emissiveMap ? { HEAD: 1 } : {}) }, uniforms: { ...uniforms, ...maps, uRest }, fragmentShader: wormHideFragment });
        mesh.frustumCulled = false; // it goes far out of the box measured at rest
        mesh.renderOrder = -1; // before the ground: what it hides is not drawn
        this.meshes.push(mesh);
      } else {
        // the teeth: finer ones are seen in their place (Teeth.ts); these cast their shadow
        mesh.material = cast;
        mesh.visible = false;
      }
      from.dispose();
      const shade = new THREE.SkinnedMesh(mesh.geometry, cast);
      shade.bind(mesh.skeleton, mesh.bindMatrix);
      shade.morphTargetInfluences = mesh.morphTargetInfluences;
      shade.frustumCulled = false;
      this.casts.push(shade);
      this.castGroup.add(shade);
    }
    this.veil = new Veil(this.joints, JOINTS.every, uniforms, phone);
    this.hooks = new Hooks(uniforms);
    this.group.add(this.hooks.group);
    const end = new THREE.Mesh(new THREE.CircleGeometry(END.wide, 24), new THREE.ShaderMaterial({ uniforms: { ...uniforms, uMaw: { value: MAW } }, vertexShader: depthVertex, fragmentShader: depthFragment }));
    const joint = Math.floor(END.at / JOINTS.every);
    end.position.z = joint * JOINTS.every - END.at;
    end.name = 'Worm_Depth';
    this.joints[joint].add(end);
    this.end = end;
    this.castGroup.matrixAutoUpdate = false;
    this.castScene.add(this.castGroup);
    this.mixer = new THREE.AnimationMixer(this.root);
    for (const a of animations) {
      const clip = this.mixer.clipAction(a);
      clip.setLoop(a.name === 'Sway' ? THREE.LoopRepeat : THREE.LoopOnce, Infinity);
      clip.clampWhenFinished = true;
      this.clips.set(a.name as Move, clip);
    }
  }

  /** Where it comes out of the sand, and the way it leans then: radians, 0 the north, a quarter turn the east. */
  place(x: number, y: number, z: number, heading: number) {
    this.group.position.set(x, y, z);
    this.group.rotation.set(0, Math.PI - heading, 0);
  }

  /** It lies along a way of its own, its lips that far on it, metres, and that much of its mouth open, 0..1. `swims`: at the surface, wet as long as it moves. */
  lie(way: Way, lips: number, open: number, dt: number, swims = false) {
    if (!this.held || this.swims !== swims) {
      this.play('Breach');
      this.held = true;
      this.lips = lips;
    }
    if (swims && !this.swims) {
      this.swims = true;
      this.group.position.set(0, 0, 0);
      this.group.rotation.set(0, 0, 0);
    }
    const foot = this.lips;
    this.lips = lips;
    if (dt > 0) this.slide = (lips - foot) / dt;
    this.joints.forEach((b, i) => {
      this.over[i] = way.pose(lips - JOINTS.first - JOINTS.every * i, b.position, b.quaternion);
      // under the sand it opens in front of it, it is always as if it had just come out: the farther from its head, the drier
      if (swims) this.since[i] = this.over[i] > BURIED.swims ? (JOINTS.every * i) / WET : NEVER;
      else if (this.over[i] > 0) this.since[i] = Math.max(this.since[i], 0) + dt;
    });
    // as Blender opens it: half open is half of the way
    const g = open * open * (3 - 2 * open);
    for (const { morphTargetInfluences: m, morphTargetDictionary: names } of this.mouths) [m![names!.half_open], m![names!.shut]] = g > 0.5 ? [2 - 2 * g, 0] : [2 * g, 1 - 2 * g];
    this.pose(dt);
  }

  /** where its lips are on the way it lies along, metres */
  private lips = 0;

  /** Everything where it belongs, and where its mouth looks. */
  private pose(dt: number) {
    this.group.updateMatrixWorld(true);
    this.veil.mesh.visible = true;
    this.veil.step(dt, this.slide, this.swims);
    const { uMaw, uMawAxis, uGape } = this.crystal.uniforms;
    const { matrixWorld } = this.joints[LIPS.joint];
    const [half, shut] = uGape.value as number[];
    const e = matrixWorld.elements;
    uMaw.value.set(e[12], e[13], e[14], LIPS.wide[0] * (1 - half - shut) + LIPS.wide[1] * half + LIPS.wide[2] * shut);
    uMawAxis.value.setFromMatrixColumn(matrixWorld, 2).normalize();
    // all that is out of the sand is in there
    const { box, ball } = this;
    box.makeEmpty();
    this.joints.forEach((b, i) => this.out(i) && box.expandByPoint(this.v.setFromMatrixPosition(b.matrixWorld)));
    if (box.isEmpty()) ball.radius = 0;
    else box.getBoundingSphere(ball).radius += GIRTH;
    this.shadow.uWormAt.value.set(ball.center.x, ball.center.y, ball.center.z, ball.radius);
  }

  /** its movements wait; it swims, half out of the sand */
  private held = false;
  private swims = false;

  /** Is that joint somewhere one could meet it? */
  private out(i: number) {
    return this.over[i] > (this.swims ? BURIED.swims : BURIED.stands);
  }

  /** How far its skin is from there, metres: a chain of balls. */
  distance(p: THREE.Vector3) {
    let d = Infinity;
    const body = this.swims ? SKIN.rings : SKIN.body;
    const at = this.shadow.uWormAt.value;
    const out = Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z) - at.w;
    if (out > 60) return out;
    for (let i = 0; i < this.joints.length - 1; i++) {
      if (!this.out(i)) break;
      const [a, b] = [this.joints[i].matrixWorld.elements, this.joints[i + 1].matrixWorld.elements];
      const [ux, uy, uz] = [b[12] - a[12], b[13] - a[13], b[14] - a[14]];
      const [vx, vy, vz] = [p.x - a[12], p.y - a[13], p.z - a[14]];
      const t = Math.min(Math.max((ux * vx + uy * vy + uz * vz) / (ux * ux + uy * uy + uz * uz), 0), 1);
      d = Math.min(d, Math.hypot(vx - ux * t, vy - uy * t, vz - uz * t) - (i < 3 ? SKIN.mouth : body));
    }
    return d;
  }

  /** `at`: seconds of the movement already gone; `fade`: seconds to go from the one before to this one. */
  play(move: Move, at = 0, fade = 0) {
    const before = this.clips.get(this.move)!;
    const next = this.clips.get(move)!;
    next.reset().play();
    next.time = at;
    if (before !== next) {
      if (fade > 0) next.crossFadeFrom(before, fade, false);
      else before.stop();
    }
    this.move = move;
    this.clock = at;
    this.held = this.swims = false;
    this.slide = 0;
    this.group.visible = true;
    if (move === 'Breach') this.since.fill(NEVER);
    this.update(0);
  }

  /** A moment further. */
  update(dt: number) {
    if (!this.group.visible || this.held) return;
    // the joint that is in the hole
    const foot = this.joints.findIndex((b) => b.position.y < 0);
    const before = this.joints[foot]?.position.y ?? 0;
    this.clock += dt;
    this.mixer.update(dt);
    if (dt > 0 && foot >= 0) this.slide += ((this.joints[foot].position.y - before) / dt - this.slide) * (1 - Math.exp(-dt * 6));
    if (this.move === 'Breach' && this.clock >= this.clips.get('Breach')!.getClip().duration) this.play('Sway');
    if (this.move === 'Withdraw' && this.clock >= this.clips.get('Withdraw')!.getClip().duration) this.hide();
    this.joints.forEach((b, i) => {
      this.over[i] = b.position.y;
      if (b.position.y > 0) this.since[i] = Math.max(this.since[i], 0) + dt;
    });
    this.pose(dt);
  }

  hide() {
    this.mixer.stopAllAction();
    this.group.visible = this.veil.mesh.visible = this.held = this.swims = false;
    this.hooks.rest();
    this.shadow.uWormAt.value.w = 0;
  }

  /** What the sun sees of it. To call once it stands where it should, before the picture. */
  shade(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye?: THREE.Vector3) {
    if (!this.group.visible) return;
    if (eye) this.teeth?.near(this.v.setFromMatrixPosition(this.joints[LIPS.joint].matrixWorld).distanceTo(eye) < (this.phone ? NEAR.phone : NEAR.computer));
    if (this.ball.radius === 0) return;
    this.sun.frame(this.ball.center, this.ball.radius, sun, FAR);
    this.castGroup.matrix.copy(this.root.matrixWorld);
    this.sun.render(renderer, this.castScene);
    this.shadow.uWormShadow.value = this.sun.texture;
  }

  /** What a graphics card must have been shown before it is needed, a piece at a time: its pictures, its shadow, its parts. */
  *rehearse(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, show: (part: THREE.Object3D, flies?: boolean) => void): Generator<void> {
    for (const m of this.meshes)
      for (const name of PICTURES) {
        const picture = (m.material as THREE.ShaderMaterial).uniforms[name]?.value as THREE.Texture | null;
        if (!picture) continue;
        renderer.initTexture(picture);
        yield;
      }
    this.play('Breach', 6);
    this.shade(renderer, sun);
    this.hide(); // nobody must see that shadow
    yield;
    for (const m of [...this.meshes, this.end, ...this.hooks.parts]) {
      show(m);
      yield;
    }
    this.veil.mesh.visible = true;
    show(this.veil.mesh, true);
    this.veil.mesh.visible = false;
  }

  /** Prepares its shaders while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene, air: THREE.Scene) {
    const all: Promise<unknown>[] = [];
    for (const [part, scene] of [...[...this.meshes, this.end, ...this.hooks.parts].map((m) => [m, solid] as const), [this.veil.mesh, air] as const, ...this.casts.map((m) => [m, this.castScene] as const)]) {
      all.push(renderer.compileAsync(part, camera, scene));
      await breathe();
    }
    await Promise.all(all);
  }

  dispose() {
    this.sun.dispose();
    this.veil.dispose();
    this.hooks.dispose();
    this.end.geometry.dispose();
    (this.end.material as THREE.Material).dispose();
    for (const m of [...this.meshes, ...this.mouths]) {
      m.geometry.dispose();
      m.skeleton.dispose();
      const { uniforms } = m.material as THREE.ShaderMaterial;
      for (const name of PICTURES) (uniforms[name]?.value as THREE.Texture | null)?.dispose();
      (m.material as THREE.Material).dispose();
    }
    (this.casts[0]?.material as THREE.Material).dispose();
  }
}
