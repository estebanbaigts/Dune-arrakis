import * as THREE from 'three';
import { stormFragment, stormVertex } from '../shaders/storm.glsl';
import type { Swelling } from '../world/Heave';
import type { Land } from '../world/Land';
import type { Worm } from '../worm/Worm';
import { VOLUTES, Volutes } from './Volutes';

/** The wind of the erg carries what flies: metres per second, east. */
const WIND = 3.4;
const G = 9.81;
/** How many pieces of cloud there may be at once. */
const MOST = { computer: 1150, phone: 460 };
/** Coarse grains and clods lose their speed in so many seconds: they end up falling at `G` times that. */
const HOLD = 4.9;
/** The first push: seconds of flight at full speed won in the first instants, and how long these last. */
const PUSH = { worth: 0.95, over: 0.28 };
/** The cloud seen from the sun, to know what is in the shade of what: boxes across and up, and how wide each one is, metres. */
const SHADE = { across: 44, up: 26, wide: 62, tall: 46, thick: 0.62 };
/** What makes a storm smaller than that of the worm: how many pieces at once, how large its boxes are beside those, the pictures of dust of another one. */
export interface Lesser {
  most: number;
  size: number;
  volutes: Volutes;
}

/** A swelling so high, metres, throws all it can: one piece of each kind for so many metres of its way. */
const WAKE = { full: 120, every: { spray: 5.5, roll: 7.5, hang: 14, jets: 13 } };

/**
 * The sand that runs down it. Sheets of it off each ring that has just come out, how many per second at first, and how
 * soon that dries up, seconds; how far from its middle they start, metres. At its foot, one billow for so many metres it
 * slides.
 */
const POUR = { sheets: 2.3, dries: 2.6, skin: 207, foot: 6.5 };

/**
 * It swims, its back out of the sand: one billow of each kind for so many metres of its way. `bow`: what its head throws up on
 * both sides; `heap`: what rolls down the banks it raises; `graze`: what its rings scrape off all along; `mist`: what is left
 * hanging beside it. `skin`: how far its skin is from its axis; `rubs`: over how many metres behind its head.
 */
const WASH = { every: { bow: 1.8, heap: 3, graze: 1.2, mist: 18 }, skin: 218, rubs: 1500, full: 34 };

/** How far from where the sand flies the dust still counts for the shadow it throws, metres. */
const GATHER = 1200;
/** How far to each side of the way it falls no jet is thrown, radians. */
const CLEAR = 1.15;
/** From how far the grains of a jet are drawn as large as they get, metres: nearer, there are more of them, and finer. */
const FINE = 1500;
/** The same for the jets of a lesser one, thrown much nearer to the eye: so much finer. */
const FINER = 0.26;

/** What a piece is: a billow, a jet of grains, a clod, a sheet of sand that falls. */
const BILLOW = 0;
const JET = 1;
const CLOD = 2;
const FALL = 3;

interface Piece {
  kind: number;
  /** a billow: where it is; the others: where they were thrown from */
  x: number;
  y: number;
  z: number;
  /** a billow: how fast it goes; a sheet: where it runs from, seen from its joint; the others: which way */
  vx: number;
  vy: number;
  vz: number;
  /** how soon it takes the speed of the air, per second; how fast it settles, metres per second */
  slow: number;
  sink: number;
  /** half-width at first and once it has opened, metres; in how many seconds it does */
  small: number;
  large: number;
  soon: number;
  turn: number;
  spin: number;
  which: number;
  flat: number;
  /** rolls on the ground: its middle that many times its half-width above the sand; 0: free */
  rolls: number;
  sand: number;
  spice: number;
  thick: number;
  /** a sheet: the joint it runs from, where its first grains left, for how long it runs (`least`) */
  tie: THREE.Object3D | null;
  bx: number;
  by: number;
  bz: number;
  /** a jet: speed of its slowest and of its fastest grains, how much it opens, share of grains */
  least: number;
  fast: number;
  open: number;
  grains: number;
  age: number;
  life: number;
  /** what is drawn */
  away: number;
  deep: number;
  wide: number;
  shade: number;
  alpha: number;
  /** a jet: how large its grains are drawn */
  fine: number;
}

const rand = (a: number, b: number) => a + (b - a) * Math.random();
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

/**
 * The sand that goes up in the air when the worm moves: billows of dust that
 * roll, rise and thin out in the wind, and jets of grains that fly off and
 * fall back. The processor moves them, sorts them from the farthest to the
 * nearest and finds out which ones are in the shade of the others.
 */
export class Storm {
  readonly mesh: THREE.Mesh;
  readonly volutes: Volutes;
  /** pieces in the air, and the middle of what they make */
  alive = 0;
  readonly heart = new THREE.Vector3();
  /** its dust as a whole, for the shadow it throws: the middle, how wide, metres, none: 0; how high, how much of the sun it takes */
  readonly cloud = new THREE.Vector4();
  readonly veil = new THREE.Vector2(1, 0);
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly pieces: Piece[];
  private readonly order: Piece[];
  private readonly lit: Piece[];
  private readonly free: Piece[];
  private readonly buffers: THREE.InstancedBufferAttribute[];
  private readonly shade = new Float32Array(SHADE.across * SHADE.up);
  private turnOf = 0;

  constructor(renderer: THREE.WebGLRenderer, shared: Record<string, THREE.IUniform>, private readonly land: Land, readonly phone: boolean, private readonly lesser: Lesser | null = null) {
    this.volutes = lesser?.volutes ?? new Volutes(renderer, phone);
    const n = lesser?.most ?? (phone ? MOST.phone : MOST.computer);
    const piece = (): Piece => ({
      kind: BILLOW, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, slow: 0, sink: 0, small: 0, large: 0, soon: 1, turn: 0, spin: 0, which: 0, flat: 1, rolls: 0, sand: 0, spice: 0, thick: 0,
      tie: null, bx: 0, by: 0, bz: 0, least: 0, fast: 0, open: 0, grains: 0, age: 1, life: 1, away: 0, deep: 0, wide: 0, shade: 1, alpha: 0, fine: 0,
    });
    this.pieces = Array.from({ length: n }, piece);
    this.order = [];
    this.lit = [];
    this.free = [...this.pieces];
    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    this.geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.buffers = ['one', 'two', 'look', 'more'].map((name) => {
      const b = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4).setUsage(THREE.DynamicDrawUsage);
      this.geometry.setAttribute(name, b);
      return b;
    });
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.ShaderMaterial({
        uniforms: { ...shared, uVolutes: { value: this.volutes.first }, uVolutes2: { value: this.volutes.second } },
        vertexShader: stormVertex,
        fragmentShader: stormFragment,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.mesh.name = 'Storm';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10; // before what the wings blow away, which is nearer
    this.mesh.visible = false;
  }

  // ---- what is thrown

  private take(): Piece | null {
    const p = this.free.pop();
    if (!p) return null;
    p.age = 0;
    p.shade = 1;
    p.which = Math.floor(Math.random() * 2 * VOLUTES.across * VOLUTES.down);
    p.turn = Math.random() * 6.283;
    p.spin = rand(-0.05, 0.05);
    p.flat = 1;
    p.rolls = p.sink = p.spice = p.fine = 0;
    p.soon = 3;
    p.kind = BILLOW;
    this.order.push(p);
    this.lit.push(p);
    return p;
  }

  /** One billow. Metres and metres per second; `slow`: how soon the air stops it, per second. */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, small: number, large: number, thick: number, life: number, slow = 0.5) {
    const p = this.take();
    if (p) Object.assign(p, { x, y, z, vx, vy, vz, small, large, thick, life, slow });
    return p;
  }

  /** One jet of grains, thrown from there that way (its length does not count): speeds of its slowest and fastest grains, metres per second. */
  jet(x: number, y: number, z: number, vx: number, vy: number, vz: number, least: number, fast: number, wide: number, open: number, life: number) {
    const p = this.take();
    if (!p) return null;
    const l = 1 / Math.hypot(vx, vy, vz);
    return Object.assign(p, { kind: JET, x, y, z, vx: vx * l, vy: vy * l, vz: vz * l, least, fast, small: wide, open, life, thick: 1, grains: rand(0.6, 1), which: 1 + Math.random() * 40 });
  }

  /** One clod, thrown that fast that way. */
  clod(x: number, y: number, z: number, vx: number, vy: number, vz: number, fast: number, wide: number, life: number) {
    const p = this.take();
    if (!p) return null;
    const l = 1 / Math.hypot(vx, vy, vz);
    return Object.assign(p, { kind: CLOD, x, y, z, vx: vx * l, vy: vy * l, vz: vz * l, least: fast, fast, small: wide, open: 0, life, thick: 1, spin: rand(-1.6, 1.6), which: Math.random() * 40 });
  }

  /** A sheet of sand that runs off a ring for so many seconds, from there (metres, in the axes of its joint). */
  private sheet(tie: THREE.Object3D, ox: number, oy: number, oz: number, flow: number, wide: number) {
    const p = this.take();
    if (!p) return;
    const { x, y, z } = AXIS.set(ox, oy, oz).applyMatrix4(tie.matrixWorld);
    Object.assign(p, { kind: FALL, tie, x, y, z, bx: x, by: y, bz: z, vx: ox, vy: oy, vz: oz, least: flow, small: wide, open: rand(0.05, 0.11), life: flow + rand(6, 8), thick: rand(0.7, 1), grains: rand(0.35, 0.8), which: 1 + Math.random() * 40 });
    p.sand = this.land.height(x, z);
  }

  /** What runs down the rings that have just come out, and what it stirs at its foot as long as it slides. */
  pour(dt: number, worm: Worm) {
    const few = this.phone ? 0.5 : 1;
    const { joints, since, slide, group: { position: o } } = worm;
    for (let i = 1; i < joints.length - 1 && since[i] >= 0; i++) {
      if (since[i] > 4 * POUR.dries || Math.random() > few * dt * POUR.sheets * Math.exp(-since[i] / POUR.dries)) continue;
      // round the body, under what looks up: up there the sand lies still
      const e = joints[i].matrixWorld.elements;
      const t = Math.random() * 2 * Math.PI;
      const [c, k] = [Math.cos(t), Math.sin(t)];
      const up = e[1] * c + e[5] * k;
      if (up > 0.45 || up < -0.6) continue;
      const head = i < 4;
      this.sheet(joints[i], c * POUR.skin, k * POUR.skin, rand(-40, 40), rand(1.8, 5), head ? rand(16, 60) : rand(9, 26));
    }
    const fast = Math.min(Math.abs(slide) / 60, 1);
    this.owed.foot += (few * dt * Math.abs(slide)) / POUR.foot;
    for (; this.owed.foot >= 1; this.owed.foot--) {
      const a = Math.random() * 2 * Math.PI;
      const far = rand(205, 300);
      const down = slide < 0;
      const out = down ? rand(8, 74) : rand(12, 50);
      const up = rand(12, 62) * (down ? 2.3 : 1) * fast;
      const p = this.puff(o.x + Math.sin(a) * far, o.y, o.z - Math.cos(a) * far, Math.sin(a) * out, up, -Math.cos(a) * out, rand(34, 60), rand(95, 175), rand(0.6, 0.95) * (0.4 + 0.6 * fast), rand(8, 15), 0.5);
      if (p) Object.assign(p, { sink: rand(1, 4), soon: 3, spice: 0.2 * Math.random() ** 2 });
    }
  }

  /** The sand falls in behind it, and what air was left down there blows it up again. */
  close(x: number, z: number) {
    const few = this.phone ? 0.5 : 1;
    for (let i = 0; i < 110 * few; i++) {
      const a = ((i + Math.random()) / (110 * few)) * 2 * Math.PI * 3;
      const far = 260 * Math.sqrt(Math.random());
      const [px, pz] = [x + Math.sin(a) * far, z - Math.cos(a) * far];
      const y = this.land.height(px, pz);
      // the middle goes up, the edge runs off on the sand
      const [out, up] = i % 3 ? [rand(10, 60), rand(50, 190) * (1 - far / 420)] : [rand(60, 120), 0];
      const p = this.puff(px, y, pz, Math.sin(a) * out, up, -Math.cos(a) * out, rand(36, 62), rand(110, 190), rand(0.6, 0.95), rand(10, 18), 0.6);
      if (p) Object.assign(p, { sink: rand(1, 6), soon: 3, spice: 0.25 * Math.random() ** 2, age: -rand(0, 0.7) / p.life, ...(i % 3 ? {} : { rolls: rand(0.3, 0.6), flat: 0.85 }) });
    }
    for (let i = 0; i < 26 * few; i++) {
      const [a, lean] = [Math.random() * 2 * Math.PI, rand(0.05, 0.5)];
      const [px, pz] = [x + Math.sin(a) * rand(20, 170), z - Math.cos(a) * rand(20, 170)];
      const p = this.jet(px, this.land.height(px, pz) - 6, pz, Math.sin(a) * lean, 1, -Math.cos(a) * lean, 8, rand(80, 190), rand(10, 18), rand(0.05, 0.1), rand(7, 11));
      if (p) p.age = -rand(0, 0.8) / p.life;
    }
  }

  /** The sand bursts open there. It will fall upon that one: no jet stands in its way (and none is seen through its body). */
  blast(x: number, z: number, prey?: THREE.Vector3) {
    const few = this.phone ? 0.45 : 1;
    const y = this.land.height(x, z);
    this.heart.set(x, y, z);
    const round = (i: number, count: number) => ((i + Math.random()) / count) * 2 * Math.PI;
    // ---- the breath that runs flat on the dunes before everything else
    for (let i = 0; i < 46 * few; i++) {
      const a = round(i, 46 * few);
      const v = rand(235, 270);
      const p = this.puff(x + Math.sin(a) * 330, y, z - Math.cos(a) * 330, Math.sin(a) * v, 0, -Math.cos(a) * v, 34, rand(70, 110), rand(0.2, 0.42), rand(5, 7.5), 0.14);
      if (p) Object.assign(p, { rolls: 0.16, flat: 0.3, soon: 1.4 });
    }
    // ---- the crown that rolls away on the sand, rank after rank
    const uneven = Array.from({ length: 5 }, () => [Math.random() * 6.283, rand(-0.09, 0.09)] as const);
    for (const [count, from, share, small, large] of [[84, 290, 0.95, 46, 112], [74, 265, 0.72, 54, 130], [54, 240, 0.48, 60, 150]] as const)
      for (let i = 0; i < count * few; i++) {
        const a = round(i, count * few);
        const lobe = 1 + uneven.reduce((s, [at, much], k) => s + much * Math.cos((k + 2) * a + at), 0);
        const far = from * rand(0.85, 1.08);
        const v = 253 * share * lobe * rand(0.86, 1.08);
        const p = this.puff(x + Math.sin(a) * far, y, z - Math.cos(a) * far, Math.sin(a) * v, 0, -Math.cos(a) * v, small * rand(0.8, 1.2), large * rand(0.8, 1.25), rand(0.85, 1), rand(13, 21), 1 / 3);
        if (p) Object.assign(p, { rolls: rand(0.3, 0.75), flat: rand(0.8, 1), soon: 2.2, spin: rand(-0.16, 0.16), spice: 0.25 * Math.random() ** 2 });
      }
    // ---- the sand that lay over it, lifted all at once: its head comes out of that
    for (let i = 0; i < 84 * few; i++) {
      const [a, r] = [Math.random() * 2 * Math.PI, Math.sqrt(Math.random())];
      const up = (330 - 190 * r * r) * rand(0.45, 1.1);
      const out = r * rand(25, 95);
      const p = this.puff(x + Math.sin(a) * 210 * r, y - 10, z - Math.cos(a) * 210 * r, Math.sin(a) * out, up, -Math.cos(a) * out, rand(38, 62), rand(105, 180), rand(0.8, 1), rand(6, 11), 0.8);
      if (p) Object.assign(p, { sink: rand(9, 26), soon: 1.6, spin: rand(-0.3, 0.3), spice: 0.3 * Math.random() ** 2 });
    }
    // ---- the heap of dust at the foot of it
    for (let i = 0; i < 90 * few; i++) {
      const a = round(i, 90 * few);
      const far = rand(170, 300);
      const [out, up] = [rand(30, 170), rand(40, 300)];
      const p = this.puff(x + Math.sin(a) * far, y + rand(0, 40), z - Math.cos(a) * far, Math.sin(a) * out, up, -Math.cos(a) * out, rand(42, 70), rand(90, 160), rand(0.75, 1), rand(11, 20), 1.5);
      if (p) Object.assign(p, { sink: rand(1, 5), soon: 2.5, spice: 0.3 * Math.random() ** 2 });
    }
    // ---- the fan of jets; dust hangs along the larger ones
    const jets = 150 * few;
    for (let i = 0; i < jets; i++) {
      const around = round(i, jets) * 7; // seven times around: no gap, no order
      const a = prey ? Math.atan2(prey.x - x, z - prey.z) + CLEAR + (around % (2 * Math.PI)) * (1 - CLEAR / Math.PI) : around;
      const lean = THREE.MathUtils.degToRad(Math.max(30 + 15 * gauss(), 2));
      const fast = rand(120, 330);
      const far = rand(130, 260);
      const [vx, vy, vz] = [Math.sin(a) * Math.sin(lean), Math.cos(lean), -Math.cos(a) * Math.sin(lean)];
      const [jx, jz] = [x + Math.sin(a) * far, z - Math.cos(a) * far];
      const late = 0.9 * Math.random() ** 2; // not all at once
      const wide = rand(13, 27);
      const p = this.jet(jx, y - 10, jz, vx, vy, vz, fast * rand(0.05, 0.16), fast, wide, rand(0.05, 0.095), rand(9, 15));
      if (p) p.age = -late / p.life;
      if (i % 3) continue;
      for (let k = 0; k < 5; k++) {
        const v = fast * (0.28 + 0.2 * k) * rand(0.9, 1.1);
        const q = this.puff(jx, y + 10, jz, vx * v, vy * v, vz * v, wide * rand(1.1, 1.6), wide * rand(3.4, 5) * (1 - 0.11 * k), rand(0.55, 0.8) * (1 - 0.14 * k), rand(7, 12), 0.95);
        if (q) Object.assign(q, { age: -late / q.life, sink: rand(4, 10), soon: 2 });
      }
    }
    // ---- clods
    for (let i = 0; i < 130 * few; i++) {
      const a = Math.random() * 2 * Math.PI;
      const lean = THREE.MathUtils.degToRad(rand(4, 58));
      const far = rand(150, 290);
      this.clod(x + Math.sin(a) * far, y, z - Math.cos(a) * far, Math.sin(a) * Math.sin(lean), Math.cos(lean), -Math.cos(a) * Math.sin(lean), rand(70, 230), 2.4 + 15 * Math.random() ** 4, rand(7, 13));
    }
  }

  /** The sand swells and goes that fast, metres per second: what it throws in the air over so many metres of its way. */
  trail(s: Swelling, length: number, pace: number) {
    const few = this.phone ? 0.5 : 1;
    const much = Math.min(s.high / WAKE.full, 1);
    if (much <= 0.02) return;
    const [sin, cos] = [Math.sin(s.way), Math.cos(s.way)];
    this.heart.set(s.x, this.land.height(s.x, s.z), s.z);
    // `along` the way it goes, `aside` to its right
    const at = (along: number, aside: number) => [s.x + sin * along + cos * aside, s.z - cos * along + sin * aside] as const;
    const due = (name: keyof typeof WAKE.every) => this.due(name, (few * length) / WAKE.every[name]);
    // ---- off its crest: what the front pushes up, and falls behind
    for (let i = due('spray'); i > 0; i--) {
      const u = rand(-0.85, 0.85);
      const [x, z] = at(rand(-60, 50), u * s.aside);
      const [f, r, up] = [pace * rand(0.45, 0.95), u * rand(10, 34), rand(24, 84) * (1 - 0.6 * u * u) * much];
      const p = this.puff(x, this.land.height(x, z), z, sin * f + cos * r, up, -cos * f + sin * r, rand(24, 44), rand(80, 150), rand(0.6, 0.95) * much, rand(5.5, 10), 0.42);
      if (p) Object.assign(p, { sink: rand(1, 4), soon: 2.4, spice: 0.2 * Math.random() ** 2 });
    }
    // ---- down its sides, rolling on the sand
    for (let i = due('roll'); i > 0; i--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const [x, z] = at(rand(-160, 90), side * s.aside * rand(0.55, 0.95));
      const [f, r] = [pace * rand(0.15, 0.4), side * rand(16, 38)];
      const p = this.puff(x, this.land.height(x, z), z, sin * f + cos * r, 0, -cos * f + sin * r, rand(30, 50), rand(95, 165), rand(0.6, 0.9) * much, rand(9, 15), 0.3);
      if (p) Object.assign(p, { rolls: rand(0.3, 0.7), flat: rand(0.75, 1), soon: 3, spin: rand(-0.14, 0.14) });
    }
    // ---- what hangs behind it
    for (let i = due('hang'); i > 0; i--) {
      const [x, z] = at(rand(-420, -160), rand(-0.8, 0.8) * s.aside);
      const p = this.puff(x, this.land.height(x, z) + rand(10, 60), z, sin * pace * 0.2, rand(4, 14), -cos * pace * 0.2, rand(44, 70), rand(130, 210), rand(0.3, 0.55) * much, rand(13, 20), 0.35);
      if (p) p.soon = 5;
    }
    // ---- grains
    for (let i = due('jets'); i > 0; i--) {
      const u = rand(-0.7, 0.7);
      const [x, z] = at(rand(0, 70), u * s.aside);
      const [f, r] = [rand(0.5, 1.1), u * rand(0.4, 1)];
      this.jet(x, this.land.height(x, z) - 4, z, sin * f + cos * r, rand(1.2, 2.6), -cos * f + sin * r, 6, rand(70, 135) * (0.5 + 0.5 * much), rand(9, 15), rand(0.05, 0.09), rand(6, 9));
    }
  }

  /** It swims at the surface and went on so far, metres: the sand it opens and that closes behind it. `out`: 0..1, how much of it is out. */
  wash(worm: Worm, length: number, pace: number, out: number) {
    const few = this.phone ? 0.5 : 1;
    const much = Math.min(pace / WASH.full, 1.3) * out;
    if (much <= 0.02) return;
    const { joints, over } = worm;
    const due = (name: keyof typeof WASH.every) => this.due(name, (few * length) / WASH.every[name]);
    // where its skin goes into the sand: so far behind its first joint, on that side; the way it goes there, and outwards
    const at = (far: number, side: number, off = 0) => {
      const k = Math.min(Math.max(far / 80, 0), joints.length - 2);
      const i = Math.floor(k);
      const [a, b] = [joints[i].matrixWorld.elements, joints[i + 1].matrixWorld.elements];
      const high = over[i] + (over[i + 1] - over[i]) * (k - i);
      const flat = Math.hypot(a[8], a[10]) || 1;
      const [fx, fz] = [a[8] / flat, a[10] / flat];
      const wide = Math.sqrt(Math.max(WASH.skin ** 2 - high ** 2, 0)) + off;
      const ahead = Math.max(-far, 0);
      const [x, z] = [a[12] + (b[12] - a[12]) * (k - i) + fx * ahead - fz * side * wide, a[14] + (b[14] - a[14]) * (k - i) + fz * ahead + fx * side * wide];
      return { x, z, y: this.land.height(x, z), fx, fz, ox: -fz * side, oz: fx * side, there: Math.abs(high) < WASH.skin };
    };
    const head = at(120, 1);
    this.heart.set(head.x, head.y, head.z);
    const side = () => (Math.random() < 0.5 ? -1 : 1);
    for (let i = due('bow'); i > 0; i--) {
      // the nearer the tip of its head, the more of it goes up in front of it
      const far = rand(-170, 240);
      const { x, y, z, fx, fz, ox, oz } = at(far, side(), far < -60 ? -rand(0, 180) : rand(-10, 50));
      const [f, r, up] = [pace * rand(0.4, 1.05), rand(6, 30) * much, rand(8, 36) * much];
      const p = this.puff(x, y, z, fx * f + ox * r, up, fz * f + oz * r, rand(20, 38), rand(62, 118), rand(0.6, 0.95) * much, rand(4.5, 8), 0.5);
      if (p) Object.assign(p, { sink: rand(2, 8), soon: 2.2, spin: rand(-0.2, 0.2), spice: 0.22 * Math.random() ** 2 });
    }
    for (let i = due('heap'); i > 0; i--) {
      const { x, y, z, fx, fz, ox, oz } = at(rand(-60, 700), side(), rand(5, 45));
      const [f, r] = [pace * rand(0.1, 0.5), rand(4, 14) * much];
      const p = this.puff(x, y, z, fx * f + ox * r, 0, fz * f + oz * r, rand(16, 30), rand(55, 105), rand(0.4, 0.75) * much, rand(7, 12), 0.35);
      if (p) Object.assign(p, { rolls: rand(0.3, 0.7), flat: rand(0.7, 1), soon: 3, spin: rand(-0.16, 0.16) });
    }
    for (let i = due('graze'); i > 0; i--) {
      const { x, y, z, fx, fz, ox, oz, there } = at(WASH.rubs * Math.random(), side(), rand(-6, 8));
      if (!there) continue;
      const [f, r] = [pace * rand(0.4, 0.9), rand(1, 7)];
      const p = this.puff(x, y, z, fx * f + ox * r, rand(3, 14), fz * f + oz * r, rand(8, 16), rand(26, 52), rand(0.4, 0.75) * much, rand(4.5, 8), 0.7);
      if (p) Object.assign(p, { sink: rand(0, 3), soon: 2.5 });
    }
    for (let i = due('mist'); i > 0; i--) {
      const { x, y, z, fx, fz, ox, oz } = at(rand(200, 1700), side(), rand(-60, 120));
      const p = this.puff(x, y + rand(5, 30), z, fx * pace * 0.2 + ox * 5, rand(1, 5), fz * pace * 0.2 + oz * 5, rand(34, 55), rand(95, 150), rand(0.14, 0.3) * much, rand(9, 14), 0.35);
      if (p) p.soon = 5;
    }
  }

  private readonly owed = { spray: 0, roll: 0, hang: 0, jets: 0, foot: 0, bow: 0, heap: 0, graze: 0, mist: 0 };

  /** How many whole pieces of that kind there are to throw, with what was left of the last time. */
  private due(name: keyof Storm['owed'], more: number) {
    this.owed[name] += more;
    const n = Math.floor(this.owed[name]);
    this.owed[name] -= n;
    return n;
  }

  /** The air is clear again. */
  clear() {
    for (const p of this.order) this.free.push(p);
    this.order.length = this.lit.length = this.alive = 0;
    this.mesh.visible = false;
  }

  // ---- a moment further

  step(dt: number) {
    if (!this.order.length) return;
    this.turnOf = (this.turnOf + 1) % 4;
    let i = 0;
    for (const p of this.order) {
      p.age += dt / p.life;
      if (p.kind === FALL && p.age * p.life < p.least) {
        const e = p.tie!.matrixWorld.elements;
        // the head leans, and that side of it looks up by now: nothing runs off there any more
        if (e[1] * p.vx + e[5] * p.vy > 0.55 * POUR.skin) p.age = 1;
        const { x, y, z } = AXIS.set(p.vx, p.vy, p.vz).applyMatrix4(p.tie!.matrixWorld);
        [p.x, p.y, p.z] = [x, y, z];
      }
      if (p.kind !== BILLOW || p.age < 0) continue;
      const k = 1 - Math.exp(-p.slow * dt);
      p.vx += (WIND - p.vx) * k;
      p.vz -= p.vz * k;
      p.vy += (-p.sink * (1 - smooth(0, 0.5, p.age)) + 0.6 - p.vy) * k;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      // rolling on the sand, it turns with the speed it has
      p.turn += p.spin * dt * (p.rolls ? 1 + 0.03 * Math.hypot(p.vx, p.vz) : 1);
      if (i++ % 4 === this.turnOf) p.sand = this.land.height(p.x, p.z);
    }
    for (const list of [this.order, this.lit]) {
      let n = 0;
      for (const p of list) if (p.age < 1) list[n++] = p;
        else if (list === this.order) this.free.push(p);
      list.length = n;
    }
    this.alive = this.order.length;
  }

  /** To call before a picture: what is drawn, from the farthest to the nearest. */
  update(eye: THREE.Vector3, sun: THREE.Vector3) {
    this.mesh.visible = this.alive > 0;
    this.cloud.w = 0;
    if (!this.alive) return;
    const { heart } = this;
    for (const p of this.order) this.settle(p, eye, sun, heart);
    sort(this.lit, (p) => -p.deep);
    this.shadow(sun, heart);
    this.gather(sun, heart);
    sort(this.order, (p) => -p.away);
    const [one, two, look, more] = this.buffers.map((b) => b.array as Float32Array);
    let o = 0;
    for (const p of this.order) {
      if (p.alpha <= 0) continue;
      if (p.kind === CLOD) {
        const [a] = ends(p);
        one[o] = a[0];
        one[o + 1] = a[1];
        one[o + 2] = a[2];
        one[o + 3] = p.small;
        two[o] = p.turn + p.spin * p.age * p.life;
        two[o + 1] = p.which;
        two[o + 2] = 1;
      } else if (p.kind !== BILLOW) {
        const [a, b] = ends(p);
        one[o] = a[0];
        one[o + 1] = a[1];
        one[o + 2] = a[2];
        two[o] = b[0];
        two[o + 1] = b[1];
        two[o + 2] = b[2];
        one[o + 3] = a[3];
        two[o + 3] = b[3];
        more[o] = p.grains;
        more[o + 1] = 0.95 * (1 - smooth(0.15, 0.9, p.age));
        more[o + 2] = p.which;
        more[o + 3] = p.fine ||= THREE.MathUtils.clamp(p.away / FINE, 0.12, 1) * (this.lesser ? FINER : 1);
      } else {
        one[o] = p.x;
        one[o + 1] = p.y;
        one[o + 2] = p.z;
        one[o + 3] = p.wide;
        two[o] = p.turn;
        two[o + 1] = p.which;
        two[o + 2] = p.flat;
      }
      look[o] = p.alpha;
      look[o + 1] = p.shade;
      look[o + 2] = p.spice;
      look[o + 3] = p.kind === FALL ? JET : p.kind;
      o += 4;
    }
    this.geometry.instanceCount = o / 4;
    for (const b of this.buffers) {
      b.clearUpdateRanges();
      b.addUpdateRange(0, o);
      b.needsUpdate = true;
    }
  }

  /** How wide and how thick it is by now, how far from the eye, how far towards the sun. */
  private settle(p: Piece, eye: THREE.Vector3, sun: THREE.Vector3, heart: THREE.Vector3) {
    if (p.age < 0) {
      p.alpha = 0;
      return;
    }
    let [x, y, z] = [p.x, p.y, p.z];
    if (p.kind !== BILLOW) {
      const [a, b] = ends(p);
      [x, y, z] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      p.wide = 0.5 * (a[3] + b[3]);
      p.alpha = p.kind === CLOD ? (y > p.y - 60 ? 1 : 0) : p.kind === FALL ? (a[1] > b[1] + 1 ? p.thick * smooth(0, 0.05, p.age) * (1 - smooth(0.6, 1, p.age)) : 0) : p.thick * smooth(0, 0.02, p.age) * (1 - smooth(0.45, 1, p.age));
    } else {
      // it opens at once, then the air spreads it
      p.wide = p.small + (p.large - p.small) * (0.75 * (1 - Math.exp((-p.age * p.life) / p.soon)) + 0.35 * p.age);
      if (p.rolls) p.y = p.sand + p.rolls * p.wide * (1 + 0.5 * p.age);
      else p.y = Math.max(p.y, p.sand + 0.25 * p.wide);
      y = p.y;
      const out = 1 - p.age;
      p.alpha = p.thick * smooth(0, 0.035, p.age) * Math.min(1, 1.6 * out) * out ** 0.6;
    }
    p.away = Math.hypot(x - eye.x, y - eye.y, z - eye.z);
    p.deep = (x - heart.x) * sun.x + (y - heart.y) * sun.y + (z - heart.z) * sun.z;
  }

  /** Where the dust is thickest, how far it spreads, seen from the sun. */
  private gather(sun: THREE.Vector3, heart: THREE.Vector3) {
    const [cx, cz] = [sun.z / Math.hypot(sun.x, sun.z), -sun.x / Math.hypot(sun.x, sun.z)];
    let [n, x, y, z, aa, a, yy] = [0, 0, 0, 0, 0, 0, 0];
    for (const p of this.order) {
      if (p.kind !== BILLOW || p.alpha <= 0 || Math.hypot(p.x - heart.x, p.z - heart.z) > GATHER) continue;
      const w = p.alpha * p.wide * p.wide * p.flat;
      const across = (p.x - heart.x) * cx + (p.z - heart.z) * cz;
      n += w;
      x += w * p.x;
      y += w * p.y;
      z += w * p.z;
      a += w * across;
      aa += w * (across * across + 0.25 * p.wide * p.wide);
      yy += w * (p.y * p.y + 0.25 * p.wide * p.wide * p.flat * p.flat);
    }
    if (n < 1) return;
    const wide = 1.7 * Math.sqrt(Math.max(aa / n - (a / n) ** 2, 1));
    const high = 1.7 * Math.sqrt(Math.max(yy / n - (y / n) ** 2, 1));
    this.cloud.set(x / n, y / n, z / n, wide);
    this.veil.set(high, 0.85 * (1 - Math.exp((-0.9 * n) / (wide * high))));
  }

  /** From the sun's side to the other, each piece takes some of the light from those behind it. */
  private shadow(sun: THREE.Vector3, heart: THREE.Vector3) {
    const { across, up, thick } = SHADE;
    const size = this.lesser?.size ?? 1;
    const [wide, tall] = [SHADE.wide * size, SHADE.tall * size];
    const { shade } = this;
    shade.fill(0);
    const flat = Math.hypot(sun.x, sun.z);
    const [ex, ez] = [-sun.z / flat, sun.x / flat];
    const [ux, uy, uz] = [-sun.x * (sun.y / flat), flat, -sun.z * (sun.y / flat)];
    for (const p of this.lit) {
      if (p.alpha <= 0 || p.kind === CLOD) continue;
      let [x, y, z, r] = [p.x, p.y, p.z, p.wide];
      if (p.kind !== BILLOW) {
        const [a, b] = ends(p);
        // most of its sand is where it starts
        [x, y, z] = [a[0] + 0.3 * (b[0] - a[0]), a[1] + 0.3 * (b[1] - a[1]), a[2] + 0.3 * (b[2] - a[2])];
        r = 45 * size;
      }
      [x, y, z] = [x - heart.x, y - heart.y, z - heart.z];
      const [s, t] = [(x * ex + z * ez) / wide + across / 2, (x * ux + y * uy + z * uz) / tall + 5];
      const [rs, rt] = [r / wide + 0.5, r / tall + 0.5];
      const [i0, i1] = [Math.max(Math.ceil(s - rs - 0.5), 0), Math.min(Math.floor(s + rs - 0.5), across - 1)];
      const [j0, j1] = [Math.max(Math.ceil(t - rt - 0.5), 0), Math.min(Math.floor(t + rt - 0.5), up - 1)];
      let [sum, all] = [0, 0];
      const own = (p.kind === BILLOW ? 1 : 0.25) * thick * p.alpha;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const d = 1 - ((i + 0.5 - s) / rs) ** 2 - ((j + 0.5 - t) / rt) ** 2;
          if (d <= 0) continue;
          const k = j * across + i;
          sum += d * shade[k];
          all += d;
          shade[k] += own * Math.min(d * 1.6, 1);
        }
      p.shade = all > 0 ? Math.exp(-sum / all) : 1;
    }
  }

  dispose() {
    this.geometry.dispose();
    if (!this.lesser) this.volutes.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const AXIS = new THREE.Vector3();

/** A number around zero, rarely more than two. */
const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.283 * Math.random());

const A = [0, 0, 0, 0];
const B = [0, 0, 0, 0];
/** How far a grain has fallen after so many seconds, metres. */
const fallen = (t: number) => (t > 0 ? G * HOLD * (t - HOLD * (1 - Math.exp(-t / HOLD))) : 0);

/**
 * Where a jet starts and ends by now, and how wide it is there: its slowest and its fastest grains, slowed down and
 * falling alike. A sheet: from the ring it runs off, or from its last grains, down to its first ones.
 */
function ends(p: Piece) {
  const t = p.age * p.life;
  if (p.kind === FALL) {
    const far = fallen(t);
    A[0] = p.x;
    A[1] = Math.max(p.y - fallen(t - p.least), p.sand);
    A[2] = p.z;
    A[3] = p.small;
    B[0] = p.bx + 0.5 * WIND * t;
    B[1] = Math.max(p.by - far, p.sand);
    B[2] = p.bz;
    B[3] = p.small + p.open * far;
    return [A, B];
  }
  const held = HOLD * (1 - Math.exp(-t / HOLD));
  const run = held + PUSH.worth * (1 - Math.exp(-t / PUSH.over));
  const drop = G * HOLD * (t - held);
  const blown = WIND * (t - held);
  const put = (to: number[], v: number) => {
    to[0] = p.x + p.vx * v * run + blown;
    to[1] = p.y + p.vy * v * run - drop;
    to[2] = p.z + p.vz * v * run;
    to[3] = p.small + p.open * v * run;
  };
  put(A, p.least);
  put(B, p.fast);
  return [A, B];
}

/** Smallest first. From one picture to the next almost nothing changes place: few steps. */
function sort(list: Piece[], by: (p: Piece) => number) {
  for (let i = 1; i < list.length; i++) {
    const p = list[i];
    const k = by(p);
    let j = i - 1;
    while (j >= 0 && by(list[j]) > k) {
      list[j + 1] = list[j];
      j--;
    }
    list[j + 1] = p;
  }
}
