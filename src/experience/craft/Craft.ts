import * as THREE from 'three';
import { breathe } from '../core/gently';
import type { Body } from '../core/Temporal';
import { SunMap } from '../lighting/SunMap';
import { craftCastVertex, craftFragment, craftVertex, glassFragment, plumeShineFragment, plumeTintFragment, plumeVertex } from '../shaders/craft.glsl';
import { castFragment } from '../shaders/skin.glsl';
import { Joints, type Pose } from './Joints';
import { Make, type Matter, type Piece } from './Make';
import { Mirror, noiseVolume } from './Mirror';
import { Power } from './Power';
import { Startup, type Lamps } from './Startup';

/** Nearer than this, metres, it is drawn with all its points. */
const NEAR = 45;
/** Middle of the craft for its shadow, axes of the craft, and how far from it the shadow can reach, metres: its wings up, or along the hull. */
const HEART = new THREE.Vector3(0, 0.3, -2);
const SPAN = 13.6;
/** Balls that stand for the hull when the sand asks how much of the sky it hides: left, up, ahead, radius. */
const HULL = [
  [0, -0.1, 4.3, 0.75],
  [0, 0.05, 2.5, 1.2],
  [0, 0, 0.5, 1.65],
  [0, 0.05, -1.6, 1.55],
  [0, 0.1, -3.9, 1.15],
  [0, 0.1, -6.8, 0.95],
] as const;
/** Nothing one can see: a part that moves by less than this, metres. */
const STILL = 2e-4;
/** What stands for each wing when one asks where it was a moment ago: a ball around most of it, out there, metres. */
const LIMB = { at: [6.4, 0.9, -2.4], reach: 6 } as const;
/** How bright what shines in it is in the light of the site, against Blender's. */
const SHINES = { eye: 1, jets: 1, embers: 3, throat: 1, inside: 1 } as const;
/** The turbines: how fast they turn, radians per second, when it hums on the sand, and on its jets; how much they glow without them. */
const FANS = { idle: 21, jets: 46, glow: 0.22 } as const;
/** The fire: how long it is at rest, metres; how bright; how much of its light falls on the hull. */
const FLAME = { long: 4.4, shines: 130, lights: 9 } as const;

/** Blending: what is behind seen through a colour, or light added to it. Never touches the distances kept in alpha. */
const KEEPS = { blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, depthWrite: false, transparent: true } as const;
const TINT = { ...KEEPS, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor } as const;
const ADD = { ...KEEPS, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } as const;
const PANE = { ...KEEPS, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
/** The craft before the ground; what one sees through after the sky. */
const TURN: Record<Matter, number> = { metal: -2, throat: -2, inside: -2, eye: -2, jets: -2, embers: -2, mark: -1.9, glass: 8 };

/** What the sand must know of the craft: its shadow and the balls of its hull. There from the first picture, long before the craft. */
export const onSand = () => ({
  uCraftShadow: { value: null as THREE.Texture | null },
  uCraftMatrix: { value: new THREE.Matrix4() },
  uCraftSoft: { value: new THREE.Vector4() },
  /** heart of the craft, and how far from it the shadow can reach */
  uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, SPAN) },
  uCraftHull: { value: HULL.map((b) => new THREE.Vector4(0, -1e5, 0, b[3])) },
});

/** A wing, as something that moves on its own: whoever remembers the last picture asks where it was. */
class Limb implements Body {
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  readonly reach = LIMB.reach;
  fresh = true;
  /** it moves on its own, apart from the hull */
  stirs = false;
  /** from the bone that carries most of it to its middle, wings open */
  readonly from: THREE.Vector3;
  constructor(readonly bone: number, heads: Float32Array, side: 1 | -1) {
    this.from = new THREE.Vector3(side * LIMB.at[0], LIMB.at[1], LIMB.at[2]).sub(new THREE.Vector3().fromArray(heads, 3 * bone));
  }
}

/** The fire of the two jets: skins that turn around their way. */
function flames() {
  const [around, along] = [18, 14];
  const [position, gas, index]: [number[], number[], number[]] = [[], [], []];
  for (const side of [1, -1])
    for (const core of [0, 1]) {
      const first = position.length / 3;
      for (let i = 0; i <= along; i++) {
        const x = i / along;
        const wide = core ? (0.66 + 0.5 * x) * (1 - x) ** 0.6 : (0.98 + 1.5 * x) * (1 - x) ** 0.42;
        for (let j = 0; j <= around; j++) {
          const a = (2 * Math.PI * j) / around;
          position.push(Math.cos(a), Math.sin(a), 0);
          gas.push(core ? 0.72 * x : x, core, side, wide);
          if (i < along && j < around) {
            const p = first + i * (around + 1) + j;
            index.push(p, p + 1, p + around + 1, p + 1, p + around + 2, p + around + 1);
          }
        }
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('gas', new THREE.Float32BufferAttribute(gas, 4));
  g.setIndex(index);
  return g;
}

/** The martinet of Blender: its own shape, its own pictures, its own moves. */
export class Craft {
  readonly group = new THREE.Group();
  readonly startup = new Startup();
  /** its wings, or its jets */
  readonly power = new Power();
  readonly joints: Joints;
  /** how many times its wings have beaten, how often they do, a second, and how much of a full beat it is, 0..1 */
  beat = { at: 0, rate: 0, much: 0 };
  /** changes every time something of the craft changes: a light, a flame */
  stirred = 0;
  /** how far the parts of its hull have moved on their own so far, the one that moved most each time, metres; its wings are apart */
  moved = 0;
  /** its two wings */
  readonly limbs: readonly [Limb, Limb];
  /** what the sand must know of it */
  readonly shadow: ReturnType<typeof onSand>;
  readonly own: Record<string, THREE.IUniform>;
  /** how far its turbines have turned */
  fan = 0;

  private readonly bones: THREE.DataTexture;
  private readonly sun: SunMap;
  private readonly mirror: Mirror;
  private readonly noise: THREE.WebGL3DRenderTarget;
  private readonly fire: THREE.BufferGeometry;
  private readonly plumes: THREE.Mesh[] = [];
  private readonly sizes: Record<'near' | 'far', THREE.Mesh[]> = { near: [], far: [] };
  private readonly casts = new THREE.Scene();
  private readonly castGroup = new THREE.Group();
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly fires: Record<'eye' | 'jets' | 'embers', THREE.Vector2> = { eye: new THREE.Vector2(), jets: new THREE.Vector2(), embers: new THREE.Vector2() };
  private readonly bends: readonly THREE.IUniform<number>[] = [{ value: 0 }, { value: 0 }];
  private readonly jets = new THREE.Vector2();
  private readonly nozzle: THREE.Vector3;
  private readonly way: THREE.Vector3;
  /** joints of the hull one may see move, and where they were */
  private readonly watched: number[];
  private readonly were: Float32Array;
  private readonly frustum = new THREE.Frustum();
  private readonly seen = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly wake = { from: new THREE.Vector3(), to: new THREE.Vector3() };
  /** where the hull is, and was */
  private readonly at = new THREE.Matrix4();
  private readonly was = new THREE.Matrix4();
  private readonly m = new THREE.Matrix4();
  private readonly v = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private shadowOf = '';
  private readonly shadowSun = new THREE.Vector3(9, 9, 9);

  /** `shadow`: what `onSand` gave to the sand. */
  static async load(base: string, renderer: THREE.WebGLRenderer, shared: Record<string, THREE.IUniform>, shadow: ReturnType<typeof onSand>, phone: boolean) {
    const make = await Make.load(base, phone);
    await make.send(renderer);
    return new Craft(make, renderer, shared, shadow, phone);
  }

  /** Another one, that someone else flies: the same points and the same programs, its own joints, lamps and shadow. */
  twin() {
    return new Craft(this.make, this.renderer, this.shared, onSand(), this.phone, this);
  }

  private constructor(
    readonly make: Make,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly shared: Record<string, THREE.IUniform>,
    shadow: ReturnType<typeof onSand>,
    private readonly phone: boolean,
    /** the one it is a twin of */
    private readonly kin: Craft | null = null,
  ) {
    this.shadow = shadow;
    const { info } = make;
    this.joints = new Joints(make);
    this.limbs = [new Limb(make.bone('fore_L'), make.heads, 1), new Limb(make.bone('fore_R'), make.heads, -1)];
    this.watched = make.names.flatMap((n, i) => (/^(foot|claw\d|toe0_0)_/.test(n) ? [i] : []));
    this.were = new Float32Array(3 * this.watched.length);
    this.bones = new THREE.DataTexture(this.joints.out, 3 * make.names.length, 1, THREE.RGBAFormat, THREE.FloatType);
    this.bones.minFilter = this.bones.magFilter = THREE.NearestFilter;
    this.sun = new SunMap((phone ? 1024 : 2048) / (kin ? 2 : 1));
    this.mirror = kin?.mirror ?? new Mirror(shared);
    this.noise = kin?.noise ?? noiseVolume(renderer);
    this.fire = kin?.fire ?? flames();
    this.nozzle = new THREE.Vector3(...info.marks.jet_L);
    this.way = new THREE.Vector3(...info.jet.way).normalize();
    shadow.uCraftMatrix.value = this.sun.matrix;
    shadow.uCraftSoft.value = this.sun.soft;
    const b = make.bone('body');
    this.own = {
      uBones: { value: this.bones },
      uRest: { value: new THREE.Vector4(...make.binds.subarray(3 * b, 3 * b + 3), make.scale) },
      uMirror: { value: this.mirror.texture },
      uVolume: { value: this.noise.texture },
      uGroundY: { value: -1e5 },
      uFlames: { value: [new THREE.Vector4(), new THREE.Vector4()] },
      uNozzle: { value: this.nozzle },
      uWay: { value: new THREE.Vector4(this.way.x, this.way.y, this.way.z, info.jet.radius) },
      uLong: { value: FLAME.long },
      uJets: { value: this.jets },
      uFlow: { value: 0 },
      uFlame: { value: FLAME.shines },
      ...shadow,
    };

    const { group } = this;
    group.name = 'Martinet';
    const uniforms = { ...shared, ...this.own };
    const known = new Map<string, THREE.ShaderMaterial>();
    const cast = (wing: Piece['wing']) => this.keep(known, `cast ${wing}`, () => new THREE.ShaderMaterial({
      uniforms: this.bending(uniforms, wing), defines: wing ? { WING: 1 } : {}, vertexShader: craftCastVertex, fragmentShader: castFragment, side: THREE.DoubleSide, colorWrite: false,
    }));
    const far = make.pieces.some((p) => !p.near);
    for (const piece of make.pieces) {
      const mesh = new THREE.Mesh(piece.geometry, this.dress(piece, uniforms, known));
      mesh.name = `Martinet_${piece.wing ? `wing_${piece.wing}` : 'hull'}_${piece.matter}_${piece.near ? 'near' : 'far'}`;
      mesh.renderOrder = TURN[piece.matter];
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.sizes[piece.near ? 'near' : 'far'].push(mesh);
      group.add(mesh);
      // its shadow is that of its simpler shape
      if (piece.near === far || piece.matter === 'glass' || piece.matter === 'mark') continue;
      const shade = new THREE.Mesh(piece.geometry, cast(piece.wing));
      shade.frustumCulled = false;
      this.castGroup.add(shade);
    }
    for (const [i, look] of [{ fragmentShader: plumeTintFragment, ...TINT }, { fragmentShader: plumeShineFragment, ...ADD }].entries()) {
      const m = new THREE.ShaderMaterial({ uniforms, vertexShader: plumeVertex, side: THREE.DoubleSide, ...look });
      this.materials.push(m);
      const mesh = new THREE.Mesh(this.fire, m);
      mesh.name = `Martinet_fire_${i}`;
      mesh.renderOrder = 9 + i;
      mesh.frustumCulled = false;
      mesh.matrixAutoUpdate = false;
      this.plumes.push(mesh);
      group.add(mesh);
    }
    this.castGroup.matrixAutoUpdate = false;
    this.casts.add(this.castGroup);
    for (const o of this.sizes.near) o.visible = !this.sizes.far.length;
    this.pose({ wings: this.startup.wings(0), beats: 0, load: 1, lift: 0, tailPitch: 0, tailYaw: 0, legs: [0, 0], reaches: 0, fan: 0 }, this.startup.lamps(0, [0, 0]));
  }

  private keep(known: Map<string, THREE.ShaderMaterial>, name: string, make: () => THREE.ShaderMaterial) {
    let m = known.get(name);
    if (!m) {
      known.set(name, (m = make()));
      this.materials.push(m);
    }
    return m;
  }

  private bending(uniforms: Record<string, THREE.IUniform>, wing: Piece['wing']) {
    return wing ? { ...uniforms, uLoad: this.bends[wing === 'L' ? 0 : 1] } : uniforms;
  }

  /** What Blender painted, for the light of the site. */
  private dress({ matter, from, wing }: Piece, uniforms: Record<string, THREE.IUniform>, known: Map<string, THREE.ShaderMaterial>) {
    return this.keep(known, `${matter} ${wing}`, () => {
      const both = { vertexShader: craftVertex, side: THREE.DoubleSide } as const;
      const { map, normalMap, roughnessMap, emissiveMap, emissive, emissiveIntensity, color } = from;
      if (matter === 'glass') return new THREE.ShaderMaterial({ ...both, ...PANE, fragmentShader: glassFragment, uniforms: { ...uniforms, uGlass: { value: new THREE.Vector4(color.r, color.g, color.b, from.opacity) } } });
      const lit = matter === 'throat' ? 'jets' : matter === 'inside' ? 'embers' : matter === 'metal' || matter === 'mark' ? null : matter;
      const glows = new THREE.Vector3(emissive.r, emissive.g, emissive.b).multiplyScalar(lit ? emissiveIntensity * SHINES[matter as keyof typeof SHINES] : 0);
      return new THREE.ShaderMaterial({
        ...both, fragmentShader: craftFragment,
        defines: { ...(wing && { WING: 1 }), ...(matter === 'mark' && { MARK: 1 }), ...(emissiveMap && { EMBER: 1 }) },
        uniforms: {
          ...this.bending(uniforms, wing),
          uColour: { value: map }, uRelief: { value: normalMap }, uShine: { value: roughnessMap }, uEmber: { value: emissiveMap },
          uTint: { value: new THREE.Vector3(color.r, color.g, color.b) }, uGlows: { value: glows }, uFire: { value: lit ? this.fires[lit] : new THREE.Vector2() },
        },
      });
    });
  }

  /** Sky and sand all around, for whatever else shines. */
  get around() {
    return this.mirror.texture;
  }

  /** A noise, for whatever else is made of metal. */
  get grain() {
    return this.noise.texture;
  }

  /** 0..1: how far its eyes are open; then its landing light may be lit. */
  get awake() {
    return Math.min(this.fires.eye.x, 1);
  }

  /** How strongly its jets burn, and where they do. */
  burns(side: number, target: THREE.Vector3) {
    const { x, y, z, w } = (this.own.uFlames.value as THREE.Vector4[])[side];
    target.set(x, y, z);
    return w / FLAME.lights;
  }

  /** The joints and the lamps. To call whenever they change. */
  pose(p: Pose, lamps: Lamps) {
    const { joints, watched, were, fires, jets } = this;
    joints.pose(p);
    let most = 0;
    watched.forEach((b, i) => {
      let far = 0;
      for (let k = 0; k < 3; k++) far += (joints.placed[3 * b + k] - were[3 * i + k]) ** 2;
      most = Math.max(most, far);
    });
    if (most > STILL * STILL) {
      this.moved += Math.sqrt(most);
      watched.forEach((b, i) => were.set(joints.placed.subarray(3 * b, 3 * b + 3), 3 * i));
    }
    this.bends[0].value = joints.loads[0];
    this.bends[1].value = joints.loads[1];
    this.bones.needsUpdate = true;
    jets.set(...lamps.jet);
    fires.eye.setScalar(lamps.eyes);
    fires.embers.setScalar(lamps.embers);
    fires.jets.copy(jets).multiplyScalar(1.4).addScalar(FANS.glow * lamps.turbines);
    this.stirred++;
  }

  /** The gas of the jets streams on, the turbines turn. `turning`: 0..1, how much they are asked to; `thrust`: 0..1. */
  flow(dt: number, turning: number, thrust: number) {
    this.own.uFlow.value = (this.own.uFlow.value + dt * (6 + 16 * thrust)) % 12.8;
    this.fan = (this.fan + dt * (FANS.idle * turning + (FANS.jets - FANS.idle) * this.power.lit)) % (2 * Math.PI);
  }

  /** Height, heading and attitude come from `group`; the ground from whoever knows it. Once for each picture. */
  settle(ground: number) {
    const { group, own, joints, limbs, nozzle, way, v, q } = this;
    this.was.copy(this.at);
    group.updateMatrixWorld(true);
    this.at.copy(group.matrixWorld);
    own.uGroundY.value = ground;
    v.copy(HEART).applyMatrix4(group.matrixWorld);
    this.shadow.uCraftAt.value.set(v.x, v.y, v.z, SPAN);
    HULL.forEach(([x, y, z, r], i) => {
      v.set(x, y, z).applyMatrix4(group.matrixWorld);
      this.shadow.uCraftHull.value[i].set(v.x, v.y, v.z, r);
    });
    for (const [i, side] of [1, -1].entries()) {
      const lit = i ? this.jets.y : this.jets.x;
      v.set(side * (nozzle.x + 1.1 * way.x), nozzle.y + 1.1 * way.y, nozzle.z + 1.1 * way.z).applyMatrix4(group.matrixWorld);
      (own.uFlames.value as THREE.Vector4[])[i].set(v.x, v.y, v.z, lit > 0.01 ? FLAME.lights * lit : 0);
    }
    for (const limb of limbs) {
      limb.before.copy(limb.matrix);
      q.fromArray(joints.turned, 4 * limb.bone);
      v.copy(limb.from).applyQuaternion(q);
      for (const [k, axis] of (['x', 'y', 'z'] as const).entries()) v[axis] += joints.placed[3 * limb.bone + k];
      limb.matrix.makeRotationFromQuaternion(q).setPosition(v).premultiply(group.matrixWorld);
      if (limb.fresh || v.setFromMatrixPosition(limb.before).distanceTo(this.wake.to.setFromMatrixPosition(limb.matrix)) > 9) limb.before.copy(limb.matrix);
      limb.fresh = false;
      // carried along by the hull, where would it be?
      const [out, back] = [v.set(0, 0, 0).applyMatrix4(limb.matrix), this.wake.to.set(0, 0, 0).applyMatrix4(limb.before)];
      limb.stirs = out.applyMatrix4(this.m.copy(this.at).invert()).distanceTo(back.applyMatrix4(this.m.copy(this.was).invert())) > STILL * 5;
    }
  }

  /**
   * The hot air behind a jet, on the picture: where it starts and where it is lost, in heights of the picture from its
   * bottom left; how wide it is there and there; how hot. `side`: 0 left, 1 right.
   */
  exhaust(side: number, camera: THREE.PerspectiveCamera, ends: THREE.Vector4, heat: THREE.Vector3) {
    const burn = this.group.visible ? (side ? this.jets.y : this.jets.x) : 0;
    heat.set(0, 0, 0);
    if (burn < 0.05) return;
    const { nozzle, way } = this;
    const tall = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const [from, to] = [this.wake.from, this.wake.to];
    const mirror = side ? -1 : 1;
    from.set(mirror * nozzle.x, nozzle.y, nozzle.z - 0.3);
    to.set(mirror * way.x, way.y, way.z).multiplyScalar(4 + 15 * burn).add(from);
    for (const p of [from, to]) p.applyMatrix4(this.group.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
    if (from.z > -1 && to.z > -1) return; // behind the lens
    // what comes too near the lens is left out
    const cut = to.z > -2.5 ? (from.z + 2.5) / (from.z - to.z) : 1;
    to.lerpVectors(from, to, Math.max(cut, 0));
    const on = (p: THREE.Vector3) => [p.x / (-p.z * tall) + camera.aspect / 2, p.y / (-p.z * tall) + 0.5];
    if (from.z > -1) return;
    ends.set(...(on(from) as [number, number]), ...(on(to) as [number, number]));
    heat.set(0.45 / (-from.z * tall), (0.45 + 1.25 * cut) / (-to.z * tall), burn);
  }

  /** Where one of its two guns ends, 1 the left one, -1 the right one; 0: between them. */
  muzzle(side: number, target: THREE.Vector3) {
    const [x, y, z] = this.make.info.marks.muzzle_L;
    return target.set(side * x, y, z).applyMatrix4(this.group.matrixWorld);
  }

  /** The size this eye deserves. */
  choose(camera: THREE.PerspectiveCamera) {
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.seen);
    const { x, y, z } = this.shadow.uCraftAt.value;
    this.ball.set(this.v.set(x, y, z), SPAN + 5);
    const seen = this.frustum.intersectsSphere(this.ball);
    const { near, far } = this.sizes;
    const close = !far.length || (near.length > 0 && this.v.distanceTo(camera.position) < NEAR);
    for (const o of near) o.visible = seen && close;
    for (const o of far) o.visible = seen && !close;
    for (const o of this.plumes) o.visible = seen && this.jets.x + this.jets.y > 0.004;
  }

  /** What the sun sees of the craft; drawn again when the craft or the sun moved. */
  update(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    this.mirror.update(renderer, sun);
    const key = [this.moved, ...this.joints.placed.subarray(3 * this.limbs[0].bone, 3 * this.limbs[0].bone + 3), ...this.limbs[0].matrix.elements, ...this.limbs[1].matrix.elements, ...this.group.matrixWorld.elements].join();
    if (key === this.shadowOf && this.shadowSun.distanceTo(sun) < 0.0004) return;
    this.shadowOf = key;
    this.shadowSun.copy(sun);
    const heart = this.shadow.uCraftAt.value;
    this.sun.frame(this.v.set(heart.x, heart.y, heart.z), SPAN, sun, 3200, 0.02);
    this.castGroup.matrix.copy(this.group.matrixWorld);
    this.sun.render(renderer, this.casts);
    // not before it is drawn: a card refuses to draw sand that would read an empty shadow
    this.shadow.uCraftShadow.value = this.sun.texture;
  }

  /** Prepares every shader of the craft while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene) {
    const all: Promise<unknown>[] = [];
    for (const [parts, scene] of [[this.group.children, solid], [this.castGroup.children, this.casts]] as const)
      for (const part of parts) {
        all.push(renderer.compileAsync(part, camera, scene));
        await breathe();
      }
    await Promise.all(all);
  }

  /** Every piece of the craft in turn: for the graphics card to have met them all. */
  *parts() {
    for (const o of this.group.children) {
      const shown = o.visible;
      o.visible = true;
      yield o;
      o.visible = shown;
    }
  }

  dispose() {
    this.bones.dispose();
    this.sun.dispose();
    for (const m of this.materials) m.dispose();
    if (!this.kin) for (const lent of [this.make, this.mirror, this.noise, this.fire]) lent.dispose();
  }
}
