import * as THREE from 'three';
import { json, model } from '../core/files';
import { breathe } from '../core/gently';
import { SunMap } from '../lighting/SunMap';
import {
  castFragment, castVertex, craftVertex, glassShineFragment, glassTintFragment, hullFragment, leafFragment, plumeShineFragment, plumeTintFragment,
} from '../shaders/craft.glsl';
import { BONES, Rig, type Pose, type RigFile } from './Rig';
import { Wings } from './Gait';
import { Power } from './Power';
import { Startup, type Lamps } from './Startup';
import { Mirror, noiseVolume } from './Mirror';
import { Pieces } from './Pieces';
import { kitOf, tones } from './kit';
import { Blur, type Beat } from './Blur';

export interface Zone {
  name: string;
  kind: 'solid' | 'glass' | 'leaf' | 'plume';
  bone: number;
  twin: boolean;
  points: [number, number];
  /** start and count in the index, for each version, the closest one first */
  levels: [number, number][];
  middle: [number, number, number];
  reach: number;
}
export interface CraftFile {
  metres: number;
  uv: { from: [number, number]; step: number };
  edge_m: number;
  materials: string[];
  fine: { errors: number[]; zones: Zone[] };
  light: { errors: number[]; zones: Zone[] };
  rig: RigFile;
}

const LOOKS = ['hull', 'film', 'leaf', 'glassTint', 'glassShine', 'plumeTint', 'plumeShine'] as const;
type Look = (typeof LOOKS)[number];
/** Lamps a piece belongs to: what Blender drives with one light of the craft. */
const LAMPS = [
  [/^(plume|hearth)_/, 1],
  [/^(eyes|head_glass)_/, 2],
  [/^beam_/, 3],
  [/^beacons/, 4],
] as const;
/** A version is good enough when it strays by less than this from the closest one, pixels drawn. */
const STRAY = 0.7;
/** Moments of a beat the table of the bones has room for; the row after them holds the right side. */
const MOMENTS = 32;
const RIGHT = MOMENTS + 1;
/** Nothing one can see: a part that moves by less than this, metres. */
const STILL = 2e-4;
/** Middle of the craft for its shadow: between the antennae and the end of the tail, metres. */
const HEART = new THREE.Vector3(0, 0, -1.5);
const WINGS = { from: 9, to: 33 };
/** Balls that stand for the hull when the sand asks how much of the sky it hides: left, up, ahead, radius. */
const HULL = [
  [0, -0.1, 6.3, 1.35],
  [0, 0.2, 3.9, 1.6],
  [0, 0.25, 1.2, 1.95],
  [0, 0.45, -1.5, 1.7],
  [0, 0.6, -4.3, 1.35],
  [0, 0.8, -7.4, 0.9],
] as const;

/** The shadow never leaves a ball this large around the heart, metres. */
const SPAN = 16;

/** Blending: what is behind seen through a colour, or light added to it. Never touches the distances kept in alpha. */
const TINT = { blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const ADD = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
/** The weave of the wings is open on a sixth of its surface. */
const WEAVE = {
  blending: THREE.CustomBlending, blendAlpha: 0.83,
  blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor,
} as const;

/** What the sand must know of the craft: its shadow and the balls of its hull. There from the first picture, long before the craft. */
export const onSand = () => ({
  uCraftShadow: { value: null as THREE.Texture | null },
  uCraftMatrix: { value: new THREE.Matrix4() },
  uCraftSoft: { value: new THREE.Vector4() },
  /** heart of the craft, and how far from it the shadow can reach */
  uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, SPAN) },
  uCraftHull: { value: HULL.map((b) => new THREE.Vector4(0, -1e5, 0, b[3])) },
});

/**
 * The ornithopter of the Blender scene: its own points, its own materials, its
 * own skeleton. Each piece is drawn in the lightest version the eye cannot tell
 * from the Blender one at the distance it is seen from.
 */
export class Craft {
  readonly group = new THREE.Group();
  readonly rig: Rig;
  readonly wings: Wings;
  readonly startup: Startup;
  /** its wings, or its jets */
  readonly power: Power;
  /** row 0: the pose drawn; the next ones: moments of the beat, for the wings that move too fast to be seen; the last one: the right side */
  readonly bones: THREE.DataTexture;
  readonly geometry: THREE.BufferGeometry;
  readonly zones: Zone[];
  readonly own: Record<string, THREE.IUniform>;
  triangles = 0;
  /** the wings, once they beat too fast to be seen */
  readonly blur: Blur;
  beat: Beat;
  /** changes every time something of the craft changes: a light, a flame */
  stirred = 0;
  /** how far its parts have moved on their own so far, the one that moved most each time, metres */
  moved = 0;

  private readonly sun: SunMap;
  private readonly mirror: Mirror;
  private readonly noise: THREE.WebGL3DRenderTarget;
  private readonly sides: Record<Look, Pieces>[] = [];
  private readonly casts: Pieces[] = [];
  private readonly castScene = new THREE.Scene();
  private readonly castGroup = new THREE.Group();
  private readonly looks: Look[][];
  private readonly from: number[];
  private readonly errors: number[];
  private readonly centres: THREE.Vector3[];
  private readonly frustum = new THREE.Frustum();
  private readonly seen = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();
  private readonly lamps = new Float32Array(10);
  /** both sides, as they were when they last moved */
  private readonly seenBones: Float32Array;
  /** for each bone, a ball around what it carries, in the pose it was modelled in: x, y, z, radius */
  private readonly carried: (readonly [number, number, number, number] | null)[];
  private readonly wake = { from: new THREE.Vector3(), to: new THREE.Vector3() };
  private shadowOf = '';
  private readonly shadowSun = new THREE.Vector3(9, 9, 9);

  /** `shadow`: what `onSand` gave to the sand. */
  static async load(base: string, renderer: THREE.WebGLRenderer, shared: Record<string, THREE.IUniform>, shadow: ReturnType<typeof onSand>, phone: boolean) {
    const [file, { scene, bytes }] = await Promise.all([json<CraftFile>(`${base}/craft.json`), model(`${base}/${phone ? 'craft_light' : 'craft'}.glb`)]);
    const levels: THREE.BufferGeometry[] = [];
    scene.traverse((o) => (o as THREE.Mesh).isMesh && levels.push((o as THREE.Mesh).geometry));
    return new Craft(file, phone ? 'light' : 'fine', levels, bytes, renderer, shared, shadow, phone);
  }

  /** Another one, that someone else flies: the same points and the same programs, its own joints, lamps and shadow. */
  twin() {
    const { file, version, bytes, renderer, shared, phone } = this;
    return new Craft(file, version, [], bytes, renderer, shared, onSand(), phone, this);
  }

  private constructor(
    readonly file: CraftFile,
    private readonly version: 'fine' | 'light',
    levels: THREE.BufferGeometry[],
    readonly bytes: number,
    private readonly renderer: THREE.WebGLRenderer,
    private readonly shared: Record<string, THREE.IUniform>,
    /** what the sand must know of it */
    readonly shadow: ReturnType<typeof onSand>,
    private readonly phone: boolean,
    /** the one it is a twin of */
    private readonly kin: Craft | null = null,
  ) {
    this.zones = file[version].zones;
    this.errors = file[version].errors;
    this.rig = new Rig(file.rig);
    this.wings = new Wings(this.rig);
    this.startup = new Startup(this.rig, this.wings);
    this.power = new Power(this.wings);
    this.centres = this.zones.map(() => new THREE.Vector3());

    // every version of every piece in one index: they share the same points
    this.from = kin?.from ?? [];
    this.geometry = kin?.geometry ?? this.join(levels);

    const film = new Set(['Thopter_Mark_Dark', 'Thopter_Mark_Rust'].map((m) => file.materials.indexOf(m)));
    const slot = this.geometry.getAttribute('_part');
    this.looks = this.zones.map((z) => {
      if (z.kind === 'glass') return ['glassTint', 'glassShine'];
      if (z.kind === 'plume') return ['plumeTint', 'plumeShine'];
      if (z.kind === 'leaf') return ['leaf'];
      return [film.has(slot.getY(z.points[0])) ? 'film' : 'hull'];
    });

    const rows = RIGHT + 1;
    this.seenBones = new Float32Array(24 * BONES);
    this.carried = Array.from({ length: BONES }, (_, b) => {
      const mine = this.zones.filter((z) => z.bone === b);
      if (b < 2 || !mine.length) return null;
      const box = new THREE.Box3();
      for (const { middle, reach } of mine) box.union(new THREE.Box3().setFromCenterAndSize(new THREE.Vector3(...middle), new THREE.Vector3().setScalar(2 * reach)));
      const { center, radius } = box.getBoundingSphere(new THREE.Sphere());
      return [center.x, center.y, center.z, radius] as const;
    });
    this.bones = new THREE.DataTexture(new Float32Array(4 * 3 * BONES * rows), 3 * BONES, rows, THREE.RGBAFormat, THREE.FloatType);
    this.bones.minFilter = this.bones.magFilter = THREE.NearestFilter;
    this.sun = new SunMap((phone ? 1024 : 2048) / (kin ? 2 : 1));
    this.mirror = kin?.mirror ?? new Mirror(shared);
    this.noise = kin?.noise ?? noiseVolume(renderer);
    const nozzle = this.nozzle();
    shadow.uCraftMatrix.value = this.sun.matrix;
    shadow.uCraftSoft.value = this.sun.soft;
    this.own = {
      uBones: { value: this.bones },
      uReach: { value: file.metres },
      uUv: { value: new THREE.Vector4(...file.uv.from, file.uv.step, file.uv.step) },
      uEdge: { value: file.edge_m },
      uLamps: { value: this.lamps },
      uOpen: { value: [0, 0, 0] },
      uNozzle: { value: nozzle },
      uKit: { value: kitOf(file.materials) },
      uTones: { value: tones },
      uVolume: { value: this.noise.texture },
      uMirror: { value: this.mirror.texture },
      uDays: { value: 0.25 },
      uGroundY: { value: 0 },
      uLift: { value: 0 },
      uFlow: { value: 0 },
      uFlame: { value: 62 },
      uLens: { value: file.materials.indexOf('Thopter_Lens') },
      uLeaf: { value: file.materials.indexOf('Thopter_Leaf') },
      ...shadow,
    };

    const both = { side: THREE.DoubleSide } as const;
    const recipe: Record<Look, THREE.ShaderMaterialParameters> = {
      hull: { vertexShader: craftVertex, fragmentShader: hullFragment, ...both },
      film: { vertexShader: craftVertex, fragmentShader: hullFragment, defines: { FILM: 1 }, ...both },
      leaf: { vertexShader: craftVertex, fragmentShader: leafFragment, defines: { LEAF: 1 }, transparent: true, ...both, ...WEAVE },
      glassTint: { vertexShader: craftVertex, fragmentShader: glassTintFragment, depthWrite: false, transparent: true, ...both, ...TINT },
      glassShine: { vertexShader: craftVertex, fragmentShader: glassShineFragment, depthWrite: false, transparent: true, ...both, ...ADD },
      plumeTint: { vertexShader: craftVertex, fragmentShader: plumeTintFragment, defines: { PLUME: 1 }, depthWrite: false, transparent: true, ...both, ...TINT },
      plumeShine: { vertexShader: craftVertex, fragmentShader: plumeShineFragment, defines: { PLUME: 1 }, depthWrite: false, transparent: true, ...both, ...ADD },
    };
    for (const side of [1, -1]) {
      const uniforms = { ...shared, ...this.own, uSide: { value: side } };
      const set = {} as Record<Look, Pieces>;
      LOOKS.forEach((look, i) => {
        const m = new Pieces(this.geometry, new THREE.ShaderMaterial({ ...recipe[look], uniforms }), this.zones.length);
        m.name = `Craft_${look}_${side > 0 ? 'L' : 'R'}`;
        m.matrix.makeScale(side, 1, 1);
        m.renderOrder = i < 2 ? -2 + i : 6 + i; // the craft before the ground, what one sees through after the sky
        set[look] = m;
        this.group.add(m);
      });
      this.sides.push(set);
      const cast = new Pieces(
        this.geometry,
        new THREE.ShaderMaterial({ vertexShader: castVertex, fragmentShader: castFragment, uniforms, side: THREE.DoubleSide, colorWrite: false }),
        this.zones.length,
      );
      cast.matrix.makeScale(side, 1, 1);
      this.casts.push(cast);
      this.castGroup.add(cast);
    }
    const coarse = this.errors.findIndex((e) => e >= 0.05);
    this.blur = new Blur(
      this.rig,
      this.geometry,
      this.zones.flatMap((z) => (this.isWing(z) ? [{ zone: z, start: this.from[coarse] + z.levels[coarse][0], count: z.levels[coarse][1] }] : [])),
      { ...shared, ...this.own },
      this.bones,
      phone,
    );
    this.beat = { at: 0, rate: 0, blades: () => this.wings.parked };
    this.group.name = 'Ornithopter';
    this.castGroup.matrixAutoUpdate = false;
    this.castScene.add(this.castGroup);
    this.pose({ blades: this.wings.parked, legs: [0, 0, 0], tailPitch: 0, tailYaw: 0 }, { eyes: [0, 0], nav: 0, beam: [0, 0], jet: [0, 0] });
  }

  /** Every version of every piece in one index. */
  private join(levels: THREE.BufferGeometry[]) {
    const total = levels.reduce((n, g) => (this.from.push(n), n + g.index!.count), 0);
    const index = new Uint32Array(total);
    levels.forEach((g, k) => index.set(g.index!.array, this.from[k]));
    const geometry = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(levels[0].attributes)) geometry.setAttribute(name, a);
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
    this.number(geometry);
    return geometry;
  }

  /** Sky and sand all around, for whatever else shines. */
  get around() {
    return this.mirror.texture;
  }

  /** The noise its metal is made of, for whatever else is made of metal. */
  get grain() {
    return this.noise.texture;
  }

  /** Writes in the points of each lit piece the number of its lamp. */
  private number(geometry: THREE.BufferGeometry) {
    const part = geometry.getAttribute('_part');
    for (const z of this.zones) {
      const lamp = LAMPS.find(([name]) => name.test(z.name));
      if (!lamp) continue;
      if (z.bone !== 1) throw new Error(`${z.name} should not move`);
      for (let i = z.points[0]; i < z.points[0] + z.points[1]; i++) part.setZ(i, lamp[1]);
    }
    part.needsUpdate = true;
  }

  /** Where the flame leaves the jet. */
  private nozzle() {
    const z = this.zones.find((q) => q.kind === 'plume')!;
    const p = this.geometry.getAttribute('position');
    let front = -1e9;
    for (let i = z.points[0]; i < z.points[0] + z.points[1]; i++) front = Math.max(front, p.getZ(i) * this.file.metres);
    return new THREE.Vector3(z.middle[0], z.middle[1], front);
  }

  /** The joints and the lamps. To call whenever they change. */
  pose(p: Pose, lamps: Lamps) {
    const data = this.bones.image.data as Float32Array;
    const row = 12 * BONES;
    this.rig.other(p, data, RIGHT * row);
    this.rig.pose(p, data);
    const stray = Math.max(this.stray(data, 0, 0), this.stray(data, RIGHT * row, row));
    if (stray > STILL) {
      this.seenBones.set(data.subarray(0, row), 0);
      this.seenBones.set(data.subarray(RIGHT * row, (RIGHT + 1) * row), row);
      this.moved += stray;
    }
    this.bones.needsUpdate = true;
    this.zones.forEach((z, i) => this.centres[i].set(...this.rig.carry(z.bone, z.middle)));
    this.own.uOpen.value = p.blades.map((b) => b.open);
    this.lamps.set([0, 0, ...lamps.jet, ...lamps.eyes, ...lamps.beam, lamps.nav, lamps.nav]);
    this.stirred++;
  }

  /** How far the part of one side that moved most is from where it was last seen, metres. Beating too fast to be seen, the wings do not count. */
  private stray(data: Float32Array, now: number, then: number) {
    let most = 0;
    this.carried.forEach((ball, b) => {
      if (!ball || (this.blur.on && b >= WINGS.from && b < WINGS.to)) return;
      let [far, turned] = [0, 0];
      for (let k = 0; k < 3; k++) {
        const i = 12 * b + 4 * k;
        let d = data[now + i + 3] - this.seenBones[then + i + 3];
        for (let c = 0; c < 3; c++) {
          const r = data[now + i + c] - this.seenBones[then + i + c];
          d += r * ball[c];
          turned += r * r;
        }
        far += d * d;
      }
      most = Math.max(most, Math.sqrt(far) + ball[3] * Math.sqrt(turned / 2));
    });
    return most;
  }

  /** The gas of the jets streams on, metres. */
  flow(metres: number) {
    this.own.uFlow.value = (this.own.uFlow.value + metres) % 1000;
  }

  /** Height, heading and attitude come from `group`; the ground from whoever knows it. */
  settle(ground: number) {
    this.group.updateMatrixWorld(true);
    this.blur.update(this.beat, this.group.matrixWorld);
    this.own.uGroundY.value = ground;
    const at = new THREE.Vector3().copy(HEART).applyMatrix4(this.group.matrixWorld);
    this.shadow.uCraftAt.value.set(at.x, at.y, at.z, SPAN);
    HULL.forEach(([x, y, z, r], i) => {
      at.set(x, y, z).applyMatrix4(this.group.matrixWorld);
      this.shadow.uCraftHull.value[i].set(at.x, at.y, at.z, r);
    });
  }

  /**
   * The hot air behind a jet, on the picture: where it starts and where it is lost, in heights of the picture from its
   * bottom left; how wide it is there and there; how hot. `side`: 0 left, 1 right.
   */
  exhaust(side: number, camera: THREE.PerspectiveCamera, ends: THREE.Vector4, heat: THREE.Vector3) {
    const burn = this.group.visible ? this.lamps[2 + side] : 0;
    heat.set(0, 0, 0);
    if (burn < 0.05) return;
    const nozzle = this.own.uNozzle.value as THREE.Vector3;
    const tall = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const [from, to] = [this.wake.from, this.wake.to];
    from.set(side ? -nozzle.x : nozzle.x, nozzle.y, nozzle.z - 0.3);
    to.copy(from).z -= 4 + 15 * burn;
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

  private fill(pieces: Pieces[], z: number, level: number) {
    const [start, count] = this.zones[z].levels[level];
    for (const p of pieces) p.push(this.from[level] + start, count);
    this.triangles += (count / 3) * pieces.length;
  }

  private isWing(z: Zone) {
    return z.bone >= WINGS.from && z.bone < WINGS.to;
  }

  /** The version of each piece this eye deserves. `focal`: pixels drawn per radian. */
  choose(camera: THREE.PerspectiveCamera, focal: number) {
    this.triangles = 0;
    this.own.uLift.value = 0;
    this.seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.seen);
    for (const set of this.sides) for (const look of LOOKS) set[look].empty();
    this.zones.forEach((z, i) => {
      if (this.blur.on && this.isWing(z)) return;
      if (z.kind === 'plume' && this.lamps[2] + this.lamps[3] < 0.004) return;
      for (let side = 0; side < (z.twin ? 2 : 1); side++) {
        const set = this.sides[side];
        this.ball.center.copy(this.centres[i]);
        if (side) this.ball.center.x *= -1;
        this.ball.center.applyMatrix4(this.group.matrixWorld);
        this.ball.radius = z.reach * (this.isWing(z) ? 1.15 : z.kind === 'plume' ? 3.8 : 1);
        if (!this.frustum.intersectsSphere(this.ball)) continue;
        const near = Math.max(this.ball.center.distanceTo(camera.position) - this.ball.radius, 0.25);
        const allowed = (STRAY * near) / focal;
        let level = 0;
        while (level < this.errors.length - 1 && this.errors[level + 1] <= allowed) level++;
        for (const look of this.looks[i]) this.fill([set[look]], i, level);
        if (this.looks[i][0] === 'film') this.own.uLift.value = Math.max(this.own.uLift.value, 0.003 + 2 * allowed);
      }
    });
    for (const set of this.sides) for (const look of LOOKS) set[look].close();
  }

  /** What the sun sees of the craft; drawn again when the craft or the sun moved. */
  update(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    this.mirror.update(renderer, sun);
    const key = [this.moved, this.blur.on, ...this.group.matrixWorld.elements].join();
    if (key === this.shadowOf && this.shadowSun.distanceTo(sun) < 0.0004) return;
    this.shadowOf = key;
    this.shadowSun.copy(sun);
    const heart = this.shadow.uCraftAt.value;
    this.ball.center.set(heart.x, heart.y, heart.z);
    this.sun.frame(this.ball.center, 15.6, sun, 3200, 0.02);
    const drawn = this.triangles;
    const texel = 31.2 / this.sun.size;
    let level = 0;
    while (level < this.errors.length - 1 && this.errors[level + 1] <= 1.6 * texel) level++;
    for (const c of this.casts) c.empty();
    this.zones.forEach((z, i) => {
      if (z.kind === 'glass' || z.kind === 'plume' || this.looks[i][0] === 'film') return;
      if (this.blur.on && this.isWing(z)) return;
      this.fill(z.twin ? this.casts : [this.casts[0]], i, level);
    });
    for (const c of this.casts) c.close();
    this.triangles = drawn;
    this.castGroup.matrix.copy(this.group.matrixWorld);
    this.sun.render(renderer, this.castScene);
    // not before it is drawn: a card refuses to draw sand that would read an empty shadow
    this.shadow.uCraftShadow.value = this.sun.texture;
  }

  /** Prepares every shader of the craft while something else is on the screen. */
  async compile(renderer: THREE.WebGLRenderer, camera: THREE.Camera, solid: THREE.Scene, air: THREE.Scene) {
    const parts: [THREE.Object3D, THREE.Scene][] = [];
    for (const m of this.group.children) parts.push([m, solid]);
    for (const m of this.blur.group.children) parts.push([m, air]);
    for (const m of this.casts) parts.push([m, this.castScene]);
    const all: Promise<unknown>[] = [];
    for (const [part, scene] of parts) {
      all.push(renderer.compileAsync(part, camera, scene));
      await breathe();
    }
    await Promise.all(all);
  }

  /** Every look of the craft in turn, with one piece in it: for the graphics card to have met them all. */
  *parts() {
    for (const [side, set] of this.sides.entries())
      for (const look of LOOKS) {
        const i = this.zones.findIndex((z, k) => this.looks[k].includes(look) && (side === 0 || z.twin));
        if (i < 0) continue;
        set[look].empty();
        this.fill([set[look]], i, this.errors.length - 1);
        set[look].close();
        yield set[look];
      }
  }

  dispose() {
    this.blur.dispose();
    this.bones.dispose();
    this.sun.dispose();
    if (!this.kin) for (const shared of [this.geometry, this.mirror, this.noise]) shared.dispose();
    for (const m of [...this.sides.flatMap((s) => LOOKS.map((l) => s[l])), ...this.casts]) m.material.dispose();
  }
}
