import * as THREE from 'three';
import { model, picture } from '../core/files';
import { paint } from '../world/paint';
import {
  BITES, COURT_SUN, dewFragment, dewVertex, flameFragment, flameVertex, GRAIN, haloFragment, haloVertex, KIT, LAMPS, MANY, NET, NOISE, plainVertex, POOL, shaftFragment, stoneFragment, stoneVertex, thingFragment,
  thingVertex, waterFragment, WELL_SUN, WELLS,
} from '../shaders/sietch.glsl';
import { Cast } from './Cast';
import * as deck from './Deck';
import { carve, Hoist } from './Hoist';

type Row = number[];
interface Told {
  /** east, north; height of its floor, metres; how it is turned, radians */
  place: [number, number];
  level: number;
  turn: number;
  most: { sun: number; lamp: number };
  /** where, and how bright */
  lamps: Row[];
  kit: (keyof typeof KIT)[];
  many: Record<string, Row[]>;
  doors: Record<string, { at: [number, number, number]; turn: number }>;
  blocks: { name: string; part: 'hall' | 'court' | 'rest' }[];
}
interface Block {
  part: string;
  node: THREE.Object3D;
  /** the same, with fewer and fewer triangles */
  sizes: THREE.Mesh[];
  box: THREE.Box3;
  k: number;
  reach: number;
}

/** Metres from which a block is drawn with fewer triangles (hall and court; the rest), and from which the whole rock is one piece. */
const REACH = { inner: 55, outer: 120, far: 950 };
/** Deeper than this one is in the hall: across the axes of the sietch, metres. */
const HALL = -61;
/** From a lamp to a stone it still lights, metres. */
const LIT = 14;
/** The heights the bands of the rock are measured from, metres. */
const BEDS = [-40, 260] as const;
/** Radius of a flame. */
const FLAME = 0.032;
/** How far the leaves of the great door open, degrees: the rams follow. */
const OPEN = { L: 74, R: 57 };
/** Seconds the great door takes. */
const SWING = 7;
const RAD = Math.PI / 180;
/** One of the small doors of the galleries, beside the lift: its foot, across, up and deep, metres, and how it is turned; it is made once more for the back of the cave. */
const SMALL = { at: [28.33, 38.18, 45.57], turn: 0.5562, half: 1.05, tall: 2.6 } as const;
/** A lamp of Blender, as large as the others: where, and nothing else on it but its own light. */
const hung = ([x, y, z]: number[]) => [5, 0, 0, x, 0, 5, 0, y, 0, 0, 5, z, 0.05, 0, 3];
/** The middle of the hall, from where it is seen in the water. */
const MIDDLE = new THREE.Vector3(-1, 7, -132);

/** What one looks through between the court and the hall, across and up, and how deep it is: the great door, the slits over it, the way into the hall. Metres. */
const WINDOWS = { door: [-7.6, 0, 5.8, 23, -58], slits: [-10.6, 23, 8.8, 68, -54], way: [-7.8, 0, 6, 36, -91] } as const;
type Window = (typeof WINDOWS)[keyof typeof WINDOWS];
/** The sky of the hall comes down through this part of the rock, over its vault: across, and deep, metres. */
const SKY = [-30, -166, 28, -112, 38] as const;

/** From `p`, does any of that box show through that window? */
function through(p: THREE.Vector3, { min, max }: THREE.Box3, [x0, y0, x1, y1, z]: Window) {
  const far = p.z > z ? min.z : max.z;
  if (p.z > z ? far >= z : far <= z) return false; // it is all on this side
  if (Math.abs(p.z - z) < 1.5) return true;
  // as wide as it looks from there, where the window is; what comes nearer than that is as wide as it can be
  let [u0, v0, u1, v1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of [min.z, max.z]) {
    const k = (z - p.z) / ((p.z > z ? Math.min(e, z) : Math.max(e, z)) - p.z);
    for (const x of [min.x, max.x]) [u0, u1] = [Math.min(u0, p.x + (x - p.x) * k), Math.max(u1, p.x + (x - p.x) * k)];
    for (const y of [min.y, max.y]) [v0, v1] = [Math.min(v0, p.y + (y - p.y) * k), Math.max(v1, p.y + (y - p.y) * k)];
  }
  return u0 < x1 && u1 > x0 && v0 < y1 && v1 > y0;
}
/** The way into the hall, as something one may see. */
const WAY = new THREE.Box3(new THREE.Vector3(-7.8, 0, -92), new THREE.Vector3(6, 36, -91));

const box = (a: [number, number, number], b: [number, number, number]) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));
const values = <T extends Record<string, unknown>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, value]) => [k, { value }])) as { [K in keyof T]: { value: T[K] } };
const ease = (a: number, b: number, x: number) => {
  const t = THREE.MathUtils.clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Light is added to what is there, and the distance kept in alpha stays. */
const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/** Soft beds and hard ones, sixty-four metres of them: tone and slope. */
function thinBeds() {
  const n = 4096;
  const long = 64;
  const h = new Float32Array(n);
  const px = new Uint8Array(4 * n);
  const at = (i: number, p: number, s: number) => {
    const x = Math.sin((((i % p) + p) % p) * 127.1 + s * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  let t = 0;
  for (let o = 0, a = 1, p = Math.round(2.3 * long); o < 5; o++, a *= 0.62, p *= 2) {
    t += a;
    for (let i = 0; i < n; i++) {
      const x = (i / n) * p;
      const k = Math.floor(x);
      const u = (x - k) ** 2 * (3 - 2 * (x - k));
      h[i] += a * (at(k, p, o) * (1 - u) + at(k + 1, p, o) * u);
    }
  }
  for (let i = 0; i < n; i++) {
    const s = (((h[(i + 1) % n] - h[(i + n - 1) % n]) / t) * n) / (2 * long);
    px.set([(255 * h[i]) / t, 127.5 + 127.5 * THREE.MathUtils.clamp(s / 12, -1, 1), 0, 255], 4 * i);
  }
  const map = new THREE.DataTexture(px, n, 1);
  return Object.assign(map, { wrapS: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true });
}

/** One band per height of the rock. */
async function band(url: string, colour: boolean) {
  const t = await picture(url);
  t.colorSpace = THREE.NoColorSpace;
  t.flipY = false;
  t.generateMipmaps = colour;
  t.minFilter = colour ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  return t;
}

/** The sun has turned that much, radians: the shadows it throws are drawn again; that much, and it is another hour. */
const CREEPS = 0.0035;
const LEAPS = 0.05;

/**
 * The sietch of the Blender scene: a rock two hundred metres high, a cleft one
 * walks through, a court open to the sky, a great door, and the hall of the
 * water behind it. It stands where Blender put it, in the light of the site.
 * Its court and its hall keep a sun of their own: that of the desert is too low
 * to go down there.
 */
export class Sietch {
  readonly told: Told;
  readonly uniforms;
  /** towards the sun, and what it brings, in the light it was last drawn for */
  readonly doors: Record<string, { pivot: THREE.Group; turn: number }> = {};
  readonly hoist: Hoist;
  /** 0 shut .. 1 wide open; where it is going */
  open = 0;
  wide = 0;
  /** something of it moves where one sees it: water, cloth, flames, the door */
  stirs = false;
  /** the eye, in its axes: x across, y up, z towards the cleft */
  readonly eye = new THREE.Vector3(0, 0, 1e5);
  private readonly blocks: Block[] = [];
  private readonly far: THREE.Object3D;
  private readonly outer: THREE.Object3D[] = [];
  private readonly hall: THREE.Object3D[] = [];
  private readonly stones: THREE.Object3D[] = [];
  private readonly shafts: THREE.Mesh[] = [];
  /** the lift, and the door of the cave: no shadow of theirs is drawn */
  private readonly moving: THREE.Object3D[] = [];
  private readonly casts: Record<'near' | 'far' | 'court' | 'well', Cast>;
  private readonly cube: THREE.WebGLCubeRenderTarget;
  private readonly painted: THREE.WebGLRenderTarget[] = [];
  private readonly materials: Record<'stone' | 'inner' | 'fallen' | 'metal' | 'cloth' | 'water' | 'flame' | 'halo', THREE.ShaderMaterial>;
  private readonly sun = new THREE.Vector3();
  private swung = -1;
  private readonly p = new THREE.Vector3();

  static async load(base: string, rock: string, shared: Record<string, THREE.IUniform>, renderer: THREE.WebGLRenderer, phone: boolean) {
    const [{ scene }, strata, beds] = await Promise.all([model(`${base}/${phone ? 'sietch_light' : 'sietch'}.glb`, true), band(`${rock}/sietch_strata.png`, true), band(`${rock}/sietch_beds.png`, false)]);
    let root = scene as THREE.Object3D;
    scene.traverse((o) => o.userData.doors && (root = o));
    return new Sietch(root, strata, beds, shared, renderer, phone);
  }

  private constructor(readonly root: THREE.Object3D, strata: THREE.Texture, beds: THREE.Texture, shared: Record<string, THREE.IUniform>, renderer: THREE.WebGLRenderer, phone: boolean) {
    const told = (this.told = root.userData as Told);
    root.userData = {};
    root.removeFromParent();
    const named = new Map<string, THREE.Object3D>();
    root.traverse((o) => named.set(o.name, o));
    root.position.set(told.place[0], told.level, -told.place[1]);
    root.rotation.y = told.turn;
    root.updateMatrixWorld(true);
    const own = root.matrixWorld.clone().invert();
    const turned = new THREE.Matrix3().setFromMatrix4(own);
    const fine = Math.min(phone ? 2 : 6, renderer.capabilities.getMaxAnisotropy());

    // ---- its light
    const size = (a: number, b: number) => (phone ? ([a / 2, b / 2] as const) : ([a, b] as const));
    const casts = (this.casts = {
      court: new Cast(box([-76, -2, -90], [76, 112, 72]), size(2048, 2048)),
      near: new Cast(box([-85, -2, -75], [85, 95, 215]), size(4096, 2048)),
      far: new Cast(box([-340, -12, -330], [340, 240, 350]), size(4096, 1024)),
      well: new Cast(box([-42, -1.5, -182], [40, 3, -84]), size(2048, 2048)),
    });
    this.cube = new THREE.WebGLCubeRenderTarget(phone ? 128 : 256, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const drawn = (what: string, points: number, type: THREE.TextureDataType, anisotropy: number) => {
      const t = paint(renderer, what, points, type, anisotropy);
      this.painted.push(t);
      return t.texture;
    };
    const many = phone ? MANY.phone : MANY.computer;
    const none = Array.from({ length: many }, () => new THREE.Vector4(0, -1e3, 0, 0));
    const drops = [[0, 0, 0], ...[2.1, 3.4, 5.0, 0.6, 4.3, 1.3].map((a, i) => [[4, 7, 5.5, 8.6, 3.4, 6.2][i] * Math.cos(a), [4, 7, 5.5, 8.6, 3.4, 6.2][i] * Math.sin(a), [0.13, 0.62, 0.35, 0.81, 0.47, 0.94][i]])];
    const uniforms = {
      ...shared,
      ...values({
        uOwn: own,
        uOwnTurn: turned,
        uTurned: turned,
        uTurn_: turned.clone().transpose(),
        uSunAt: new THREE.Vector3(0, 1, 0),
        uMost: new THREE.Vector2(told.most.sun, told.most.lamp),
        uTime_: 0,
        uRoom: null as THREE.Texture | null,
        uSunNear: casts.near.target.depthTexture,
        uSunFar: casts.far.target.depthTexture,
        uSunWell: casts.well.target.depthTexture,
        uSunCourt: casts.court.target.depthTexture,
        uSunNearAt: casts.near.at,
        uSunFarAt: casts.far.at,
        uSunWellAt: casts.well.at,
        uSunCourtAt: casts.court.at,
        uSoft: [casts.near.soft, casts.far.soft, casts.well.soft, casts.court.soft],
        uCourtly: 1,
        uStrata: strata,
        uBedsMap: beds,
        uBeds: new THREE.Vector2(...BEDS),
        uBites: drawn(BITES, 1024, THREE.HalfFloatType, fine),
        uGrain_: drawn(GRAIN, 1024, THREE.UnsignedByteType, fine),
        uNoise_: drawn(NOISE, 512, THREE.HalfFloatType, 1),
        uNet: drawn(NET, 512, THREE.HalfFloatType, 1),
        uThin: thinBeds(),
        uKit_: told.kit.map((n) => KIT[n]).flatMap((k) => [new THREE.Vector4(...k.slice(0, 4)), new THREE.Vector4(...k.slice(4, 8)), new THREE.Vector4(k[8])]),
        uLamps: none,
        uDrops: drops.map(([x, y, z]) => new THREE.Vector4(POOL[0] + x, POOL[1] + y, z, 0)),
        uEyeAt: this.eye,
        uTall: 1000,
      }),
      uSunLight: shared.uSunE as THREE.IUniform<THREE.Vector3>,
      uDay: shared.uDay as THREE.IUniform<THREE.Vector3>,
    };
    this.uniforms = uniforms;
    const make = (vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...more, defines: { LAMPS_: many, ...more.defines } });
    const of = (this.materials = {
      stone: make(stoneVertex, stoneFragment),
      inner: make(stoneVertex, stoneFragment, { defines: { HALL_: '' } }),
      fallen: make(stoneVertex, stoneFragment),
      metal: make(thingVertex, thingFragment, { side: THREE.DoubleSide }),
      cloth: make(thingVertex, thingFragment, { side: THREE.DoubleSide, defines: { CLOTH_: '' } }),
      water: make(plainVertex, waterFragment),
      flame: make(flameVertex, flameFragment),
      halo: make(haloVertex, haloFragment, ADD),
    });

    // ---- the lamps nearest to each piece of stone
    for (const list of [told.many.lamp_0, told.many.globe_0]) list.push(...deck.lamps.map(hung));
    const lamps = [...told.lamps, ...deck.lamps].map(([x, y, z, w]) => new THREE.Vector4(x, z, -y, w * 189));
    const lampsFor = (m: THREE.Object3D, list: THREE.Vector4[]) => {
      m.onBeforeRender = (_r, _s, _c, _g, material) => {
        const { uniforms: u } = material as THREE.ShaderMaterial;
        if (!u?.uLamps) return;
        u.uLamps.value = list;
        (material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
      };
    };
    const near = (b: THREE.Box3) =>
      [
        ...lamps
          .map((l) => [b.distanceToPoint(this.p.set(l.x, l.y, l.z)), l] as const)
          .filter(([d]) => d < LIT)
          .sort((a, c) => a[0] - c[0])
          .slice(0, many)
          .map(([, l]) => l),
        ...none,
      ].slice(0, many);

    // ---- the rock
    for (const b of told.blocks) {
      const node = named.get(b.name)!;
      const sizes = [0, 1].map((k) => named.get(`${b.name}_${k}`) as THREE.Mesh | undefined).filter((m) => m !== undefined);
      if (!sizes.length) continue;
      for (const m of sizes) m.material = b.part === 'hall' ? of.inner : of.stone;
      sizes[0].geometry.computeBoundingBox();
      const room = sizes[0].geometry.boundingBox!.clone().applyMatrix4(node.matrix);
      const list = near(room);
      for (const m of sizes) lampsFor(m, list);
      this.blocks.push({ part: b.part, node, sizes, box: room, k: 0, reach: b.part === 'rest' ? REACH.outer : REACH.inner });
    }
    this.far = named.get('far')!;
    const whole = named.get('far_0') as THREE.Mesh;
    whole.material = of.stone;
    lampsFor(whole, none);
    const parts: [string, THREE.ShaderMaterial, THREE.Object3D[]][] = [
      ['stairs', of.stone, this.outer],
      ['metal', of.metal, this.outer],
      ['metal_high', of.metal, this.outer],
      ['cloths', of.cloth, this.outer],
      ['metal_hall', of.metal, this.hall],
      ['pool', of.water, this.hall],
      ...Object.keys(told.doors).map((k): [string, THREE.ShaderMaterial, THREE.Object3D[]] => [k, of.metal, this.outer]),
    ];
    for (const [name, material, list] of parts) {
      const o = named.get(`${name}_0`) as THREE.Mesh | undefined;
      if (!o) continue;
      o.material = material;
      list.push(o);
      if (material === of.stone) lampsFor(o, none);
      const door = told.doors[name];
      if (!door) continue;
      const pivot = new THREE.Group();
      pivot.position.set(...door.at);
      root.add(pivot);
      pivot.add(named.get(name)!);
      this.doors[name] = { pivot, turn: door.turn };
    }

    this.hoist = this.lift(named.get('metal_0') as THREE.Mesh, own);

    // ---- what is there many times
    const strewn = (mesh: THREE.Mesh, list: Row[], material: THREE.Material) => {
      const geometry = mesh.geometry.clone();
      const holder = mesh.parent!;
      const scale = new THREE.Matrix4().compose(holder.position, holder.quaternion, holder.scale);
      const k = Math.hypot(list[0][0], list[0][4], list[0][8]);
      const M = new THREE.Matrix4();
      const light = new Float32Array(4 * list.length);
      const o = new THREE.InstancedMesh(geometry, material, list.length);
      list.forEach((q, i) => {
        // the axes of Blender: x, y, z -> x, -z, y
        M.set(q[0] / k, q[2] / k, -q[1] / k, q[3], q[8] / k, q[10] / k, -q[9] / k, q[11], -q[4] / k, -q[6] / k, q[5] / k, -q[7], 0, 0, 0, 1);
        o.setMatrixAt(i, M.multiply(scale));
        light.set([Math.hypot(q[0], q[4], q[8]) / k, q[12], q[13], q[14]], 4 * i);
      });
      geometry.setAttribute('fallen', new THREE.InstancedBufferAttribute(light, 4));
      holder.removeFromParent();
      o.frustumCulled = false;
      root.add(o);
      return o;
    };
    for (const [name, list] of Object.entries(told.many))
      if (name.startsWith('Boulder')) {
        const o = strewn(named.get(`${name}_0`) as THREE.Mesh, list, of.fallen);
        lampsFor(o, none);
        this.stones.push(o);
        this.outer.push(o);
      }
    const deep = (q: Row) => q[7] >= -HALL;
    const lamp = named.get('lamp_0_0') as THREE.Mesh;
    const twin = lamp.parent!.clone();
    root.add(twin);
    this.outer.push(strewn(lamp, told.many.lamp_0.filter((q) => !deep(q)), of.metal));
    this.hall.push(strewn(twin.children[0] as THREE.Mesh, told.many.lamp_0.filter(deep), of.metal));
    // the flames, and the light around them that the eye sees
    const ball = new THREE.SphereGeometry(1, 14, 10);
    for (const inside of [false, true]) {
      const list = told.many.globe_0.filter((q) => deep(q) === inside);
      const o = new THREE.InstancedMesh(ball, of.flame, list.length);
      const M = new THREE.Matrix4();
      const at = new Float32Array(3 * list.length);
      list.forEach((q, j) => {
        at.set([q[3], q[11], -q[7]], 3 * j);
        const s = FLAME * Math.hypot(q[0], q[4], q[8]);
        o.setMatrixAt(j, M.makeScale(s, s, s).setPosition(q[3], q[11], -q[7]));
      });
      const glow = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(at, 3)), of.halo);
      o.frustumCulled = glow.frustumCulled = false;
      glow.renderOrder = 7;
      root.add(o, glow);
      (inside ? this.hall : this.outer).push(o, glow);
    }
    // the drops of the harp
    const dew = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 6, 5), make(dewVertex, dewFragment), told.many.dew.length);
    told.many.dew.forEach(([x, y, z, r], i) => dew.setMatrixAt(i, new THREE.Matrix4().makeScale(r, r, r).setPosition(x, y, z)));
    dew.frustumCulled = false;
    root.add(dew);
    this.hall.push(dew);
    // the sun of the wells in the dust
    const long = 62;
    for (const [x, y, r] of WELLS) {
      const material = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uWell: { value: new THREE.Vector4(x, y, r, 0.055) } }, vertexShader: plainVertex, fragmentShader: shaftFragment, side: THREE.BackSide, ...ADD });
      const o = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.02, r * 1.02, long, 24, 1, false), material);
      o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), WELL_SUN);
      o.position.set(x, 60, -y).addScaledVector(WELL_SUN, -long / 2 + 1);
      o.frustumCulled = false;
      o.renderOrder = 6;
      root.add(o);
      this.hall.push(o);
      this.shafts.push(o);
    }
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const { isMesh, material, renderOrder } = o as THREE.Mesh;
      if (isMesh && !renderOrder && !(material as THREE.Material).transparent) o.renderOrder = -1; // before the ground: what it hides is not drawn
      if (Object.values(this.doors).some((d) => d.pivot === o)) return;
      o.matrixAutoUpdate = false;
    });
    this.swing();
  }

  /** The cage of the lift and its ropes, taken out of the metal of the court: they move from now on. And a door for the cave. */
  private lift(metal: THREE.Mesh, own: THREE.Matrix4) {
    const { root } = this;
    const home = own.clone().multiply(metal.matrixWorld);
    const { at: [x, y, d], turn, half, tall } = SMALL;
    const [door] = carve(metal, home, (p) => Math.hypot(p.x - x, p.z + d) < half && p.y > y - 0.2 && p.y < y + tall);
    const [cage, more] = carve(metal, home, (p) => Hoist.of(p) !== null);
    metal.geometry = more;
    const [ropes, rest] = carve(metal, home, Hoist.rope);
    metal.geometry = rest;
    const add = (geometry: THREE.BufferGeometry, to: THREE.Matrix4) => {
      const [holder, o] = [new THREE.Group(), new THREE.Mesh(geometry, metal.material)];
      o.matrixAutoUpdate = holder.matrixAutoUpdate = false;
      o.matrix.copy(to).multiply(home);
      holder.add(o);
      root.add(holder);
      this.moving.push(o);
      return holder;
    };
    const M = () => new THREE.Matrix4();
    const { across, deep, tall: large } = deck.DOOR;
    add(door, M().makeTranslation(across, deck.DECK.high, -deep).multiply(M().makeRotationY(turn)).multiply(M().makeScale(large, large, large)).multiply(M().makeTranslation(-x, -y, d)));
    return new Hoist(add(cage, Hoist.turned), add(ropes, M()));
  }

  /** The leaves of the great door and their rams: a foot on the wall, a pin on the leaf. */
  private swing() {
    if (this.open === this.swung) return;
    this.swung = this.open;
    const ram = (m: number, a: number) => {
      const x = -0.9 + m * 5.55 - 2.5 * m * Math.cos(a) + 0.38 * m * Math.sin(a) - (-0.9 + m * 5.9);
      const y = 2.5 * Math.sin(a) + 0.38 * Math.cos(a) - 3.3;
      return [Math.atan2(y, x), Math.hypot(x, y)];
    };
    for (const [name, d] of Object.entries(this.doors)) {
      const side = /ram_(L|R)/.exec(name)?.[1] as 'L' | 'R' | undefined;
      if (side) {
        const m = side === 'L' ? -1 : 1;
        const [way, length] = ram(m, OPEN[side] * RAD * this.open);
        d.pivot.rotation.y = way;
        d.pivot.scale.x = length / ram(m, OPEN[side] * RAD)[1];
      } else d.pivot.rotation.y = d.turn * RAD * this.open;
    }
  }

  /** The rock in the light of that sun: its shadows, drawn anew. */
  light(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    const { root, uniforms: u, blocks, casts, materials: of } = this;
    this.sun.copy(sun);
    u.uSunAt.value.copy(sun).applyMatrix3(u.uTurned.value).normalize();
    this.swing();
    root.updateMatrixWorld(true);
    const meshes = (list: readonly THREE.Object3D[]) => list.filter((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== of.flame) as THREE.Mesh[];
    const solid = meshes(this.outer);
    const rock = blocks.filter((b) => b.part !== 'hall');
    const all = rock.map((b) => b.sizes[0]); // all of the same size: between two sizes, light would come through
    casts.near.draw(renderer, root, u.uSunAt.value, [...all, ...solid], 0.05);
    casts.far.draw(renderer, root, u.uSunAt.value, [...rock.map((b) => b.sizes[b.sizes.length - 1]), ...solid], 0.2);
    this.drawn.near.copy(sun);
    this.drawn.far.copy(sun);
    casts.court.draw(renderer, root, COURT_SUN, [...all, ...solid], 0.06);
    const metal = meshes(this.hall).filter((o) => o.material === of.metal && !(o as THREE.InstancedMesh).isInstancedMesh);
    casts.well.draw(renderer, root, WELL_SUN, [...blocks.filter((b) => b.part === 'hall').map((b) => b.sizes[0]), ...rock.map((b) => b.sizes[b.sizes.length - 1]), ...metal], 0.12);
  }

  /** The stone of the rock, but for its hall: with the fewest triangles, where it stands. */
  rock() {
    return this.blocks.filter((b) => b.part !== 'hall').map((b) => b.sizes[b.sizes.length - 1]);
  }

  /** The sun has moved on: the court and the wells keep theirs, only the shadows of the outside are drawn again, one map for each picture. */
  follow(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    const { root, uniforms: u, blocks, casts, drawn } = this;
    this.sun.copy(sun);
    u.uSunAt.value.copy(sun).applyMatrix3(u.uTurned.value).normalize();
    const far = drawn.near.angleTo(sun) > LEAPS; // it was another hour
    for (const which of ['near', 'far'] as const) {
      if (drawn[which].angleTo(sun) < CREEPS) continue;
      root.updateMatrixWorld(true);
      const solid = this.outer.filter((o) => (o as THREE.Mesh).isMesh && (o as THREE.Mesh).material !== this.materials.flame) as THREE.Mesh[];
      const rock = blocks.filter((b) => b.part !== 'hall').map((b) => b.sizes[which === 'near' ? 0 : b.sizes.length - 1]);
      casts[which].draw(renderer, root, u.uSunAt.value, [...rock, ...solid], which === 'near' ? 0.05 : 0.2);
      drawn[which].copy(sun);
      if (!far) return;
    }
  }
  private readonly drawn = { near: new THREE.Vector3(0, 1, 0), far: new THREE.Vector3(0, 1, 0) };

  /** What the water, the wet stone and the metal of the hall show: the hall itself, drawn once from its middle. */
  mirror(renderer: THREE.WebGLRenderer) {
    const { root, hall, far, shafts, uniforms: u, materials: of } = this;
    const back = root.parent;
    const stage = new THREE.Scene();
    const eye = new THREE.CubeCamera(0.3, 400, this.cube);
    const hidden = hall.filter((o) => (o as THREE.Mesh).material === of.water || (o as THREE.Points).isPoints || shafts.includes(o as THREE.Mesh));
    const black = new THREE.WebGLCubeRenderTarget(1);
    const seen = root.visible;
    u.uRoom.value = black.texture;
    this.sizes(MIDDLE, true);
    far.visible = false;
    root.visible = true;
    for (const o of hall) o.visible = !hidden.includes(o);
    stage.add(root);
    eye.position.copy(MIDDLE).applyMatrix4(root.matrixWorld);
    stage.add(eye);
    // always as in the middle of the day: the picture is dimmed afterwards
    const day = u.uDay.value.clone();
    u.uDay.value.set(1, 1, 1);
    eye.update(renderer, stage);
    u.uDay.value.copy(day);
    u.uRoom.value = this.cube.texture;
    for (const o of hidden) o.visible = true;
    stage.remove(root);
    root.visible = seen;
    back?.add(root);
    black.dispose();
  }

  /** Which blocks, and with how many triangles. `p`: the eye, in the axes of the sietch. */
  private sizes(p: THREE.Vector3, always = false) {
    const away = Math.hypot(Math.max(Math.abs(p.x) - 200, 0), Math.max(p.y - 120, 0), Math.max(Math.abs(p.z) - 200, 0));
    const whole = !always && away > REACH.far;
    const within = p.z < WINDOWS.slits[4] && p.z > -190 && Math.abs(p.x) < 60 && p.y < 72;
    const beside = !within && p.z < 78 && p.z > -90 && Math.abs(p.x + 1) < 75 && p.y < 170;
    const seen = (b: THREE.Box3) => through(p, b, WINDOWS.slits) || (this.open > 0.01 && through(p, b, WINDOWS.door));
    const inside = always || within || (beside && seen(WAY));
    this.far.visible = whole;
    for (const b of this.blocks) {
      // from the hall one sees the court through the door and the slits, and the sky through the wells; and the other way round
      const [x0, z0, x1, z1, high] = SKY;
      const { min, max } = b.box;
      const over = max.y > high && min.x < x1 && max.x > x0 && min.z < z1 && max.z > z0;
      b.node.visible = !whole && (b.part === 'hall' ? always || within || (beside && seen(b.box)) : !within || over || (seen(b.box) && (p.z > WINDOWS.way[4] || through(p, b.box, WINDOWS.way))) || (p.z > -92 && min.z < WINDOWS.slits[4]));
      if (!b.node.visible) continue;
      const d = b.box.distanceToPoint(p);
      if (d > b.reach * (b.k ? 0.92 : 1.08)) b.k = 1;
      else if (d < b.reach * 0.92) b.k = 0;
      b.sizes.forEach((m, k) => (m.visible = k === Math.min(b.k, b.sizes.length - 1)));
    }
    for (const o of this.hall) o.visible = inside;
    for (const o of this.outer) o.visible = !whole || (o as THREE.Points).isPoints;
    for (const o of this.moving) o.visible = !whole;
    for (const o of this.stones) o.visible = !whole && (!within || (p.z > WINDOWS.way[4] && this.open > 0.01));
    return { whole, within, inside };
  }

  /** The great door goes where it is told, a moment further. */
  step(dt: number, calm: boolean) {
    this.uniforms.uTime_.value += dt;
    const go = this.wide - this.open;
    this.open += calm ? go : THREE.MathUtils.clamp(go, -dt / SWING, dt / SWING);
  }

  /** As this eye sees it; `tall`: height of the picture, pixels. */
  update(camera: THREE.PerspectiveCamera, tall: number) {
    const u = this.uniforms;
    u.uTall.value = tall / 2;
    const moved = this.hoist.draw() || this.open !== this.swung;
    this.swing();
    this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(u.uOwn.value);
    const { inside } = this.sizes(this.eye);
    // from above, the court is lit like everything else
    u.uCourtly.value = 1 - ease(75, 125, this.eye.y);
    this.stirs = moved || inside || (Math.hypot(this.eye.x, this.eye.z) < 140 && this.eye.y < 120);
  }

  /** Stops: how much more the eye opens there than under the sky. */
  iris(position: THREE.Vector3) {
    const p = this.p.copy(position).applyMatrix4(this.uniforms.uOwn.value);
    const x = ease(110, 60, Math.abs(p.x)) * ease(110, 60, p.y);
    const cleft = x * ease(185, 165, p.z);
    const court = x * ease(60, 30, p.z);
    const inner = ease(-52, -72, p.z) * ease(-230, -200, p.z) * x;
    return 1.2 * cleft * (1 - court) + 0.4 * court * (1 - inner) + 1.55 * inner + 0.9 * deck.inside(p.x, p.y, -p.z);
  }

  /** 0..1: how little the hour changes there: the hall and the cave have their own lamps, the court and the cleft some of them, that tell only by night. */
  shut(position: THREE.Vector3, night: boolean) {
    const p = this.p.copy(position).applyMatrix4(this.uniforms.uOwn.value);
    const x = ease(110, 60, Math.abs(p.x)) * ease(110, 60, p.y);
    const inner = ease(-52, -72, p.z) * ease(-230, -200, p.z) * x;
    return Math.max(inner, night ? 0.45 * x * ease(185, 165, p.z) : 0, deck.inside(p.x, p.y, -p.z));
  }

  /** Everything the card has never seen, a piece at a time. */
  *rehearse(show: (part: THREE.Object3D) => void): Generator<void> {
    const pieces: THREE.Object3D[] = [];
    this.root.traverse((o) => ((o as THREE.Mesh).isMesh || (o as THREE.Points).isPoints) && pieces.push(o));
    let n = 0;
    for (const o of pieces) {
      const [culled, seen] = [o.frustumCulled, o.visible];
      o.frustumCulled = false;
      o.visible = true;
      show(o);
      o.frustumCulled = culled;
      o.visible = seen;
      if (++n % 8 === 0) yield;
    }
    yield;
  }

  dispose() {
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of Object.values(this.materials)) m.dispose();
    for (const c of Object.values(this.casts)) c.dispose();
    for (const t of this.painted) t.dispose();
    for (const o of this.shafts) (o.material as THREE.Material).dispose();
    for (const t of [this.uniforms.uStrata, this.uniforms.uBedsMap, this.uniforms.uThin]) t.value.dispose();
    this.cube.dispose();
  }
}

export { LAMPS };
