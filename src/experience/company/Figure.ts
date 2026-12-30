import * as THREE from 'three';
import type { Arm } from '../arms/Arm';
import type { Bearing } from '../arms/Bearing';
import type { Palm } from '../arms/Loading';
import { CLOTHS, type Cloak } from '../../content/looks';
import type { Body } from '../core/Temporal';
import { SunMap } from '../lighting/SunMap';
import type { Drive } from '../rides/Drive';
import type { Ride } from '../rides/Ride';
import { glowOf } from '../sietch/Walk';
import type { Land } from '../world/Land';
import { castMaterial, Fremen, type Held, type Kind } from './Fremen';
import { BODY, type Limb } from './Limbs';
import type { Walked } from './said';

/** How tall they are, metres, without what they wear on their head and on their back; at least in the picture, share of its height. */
const TALL = 1.9;
const LEAST = 0.007;
/** What moves with them is no farther than this from their waist, metres, or a little farther than what they wear goes. */
const REACH = 1.7;
const MOVES = 0.12;
/** Metres per second from which their feet go where they go, whatever they look at. */
const GOES = 0.4;
/** They turn so much of themselves towards what they look at, radians, at most. */
const NECK = { yaw: 1.2, pitch: 0.7 };
/** A floor so little over them is still the one they stand on, metres. */
const STEP = 0.8;
/** Falling: from that high over the sand, metres, they no longer stand on it. */
const FALLS = 0.5;
/** On a slope they lean into it: radians for a metre up in one ahead. */
const LEANS = 0.3;
/**
 * Someone who had too much, seconds since: their knees have given way; they fall forward from there on, and lie on their
 * face; how far they bounce, radians; how thick they are, metres.
 */
export const DIES = { knees: 0.42, falls: 0.3, lies: 0.98, bounce: 0.07, thick: 0.13 } as const;
/** From one picture to the next nobody goes farther, metres: they were put somewhere else. */
const LEAP = 4;
/** A boot in dry sand: how deep, metres, as they walk, how much deeper as they run, and where it is steep, how deep as they go like the wind; the ball of a foot from the middle of its sole; one that slid farther than that leaves nothing that can be told. */
const SINKS = { least: 0.03, runs: 0.014, steep: 0.012, soft: 0.02, ball: 0.066 } as const;
/** and how far that one was dragged to where it is, metres: no two are alike */
const DRAGS = [0.1, 0.34] as const;
/** As the wind goes: how far they bend, radians, others and oneself; how much lower they are, metres; how soon, per second. */
const SOFT = { bends: 0.3, own: 0.1, low: 0.13, soon: 3.5 } as const;
const SLID = 0.7;
/** How long their shadow may get, metres. */
const FAR = 500;

/** What they add to it: how much farther they bend, radians; where they hold their left hand, metres to that side, up and ahead of them, and how much of it, 0..1. */
export interface Manner {
  bow: number;
  raise: { at: THREE.Vector3; much: number } | null;
}
export const STILL: Manner = { bow: 0, raise: null };

const UP: Readonly<THREE.Vector3> = new THREE.Vector3(0, 1, 0);
const ONE: Readonly<THREE.Vector3> = new THREE.Vector3(1, 1, 1);
const LEFT: Readonly<THREE.Vector3> = new THREE.Vector3(1, 0, 0);
const AHEAD: Readonly<THREE.Vector3> = new THREE.Vector3(0, 0, 1);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What must be known of them to lay their shadow: what the sun sees, their waist, how far they reach around it. */
const shadowOf = () => ({
  uCraftShadow: { value: null as THREE.Texture | null },
  uCraftMatrix: { value: new THREE.Matrix4() },
  uCraftSoft: { value: new THREE.Vector4() },
  uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, REACH) },
  uSole: { value: -1e5 },
});

/** Someone else in the desert, on foot: where they are, how they are turned, what the sun sees of them. */
export class Figure implements Body {
  readonly group = new THREE.Group();
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  reach = REACH;
  readonly waist = new THREE.Vector3();
  /** top of the head */
  readonly top = new THREE.Vector3();
  readonly shadow = shadowOf();
  /** the light around them, between the walls of the sietch */
  readonly glow = glowOf();
  /** where they say they are, and how high over the sand, metres */
  readonly goes = new THREE.Vector3();
  raised = 0;
  /** how high their eyes are, metres; null: as Blender made them */
  tall: number | null = null;
  /** the graphics card knows what they look like */
  ready = false;
  /** none: what they look like has not arrived yet */
  private fremen: Fremen | null = null;
  /** the colour of their cloak; its dye, in light, the last one 0: none */
  cloak: Cloak = 'natural';
  private readonly dye = { value: new THREE.Vector4(0, 0, 0, 0) };
  private readonly sun: SunMap;
  private readonly castScene = new THREE.Scene();
  /** what they hold in both hands, or have on their back; it is drawn beside them */
  arm: Arm | null = null;
  private readonly m = new THREE.Matrix4();
  private readonly n = new THREE.Matrix4();
  private hands: readonly [Palm, Palm] | null = null;
  private facing = NaN;
  private lean = 0;
  private soft = 0;
  private readonly v = new THREE.Vector3();

  /** `own`: one sees them through their own eyes. */
  constructor(private readonly uniforms: Record<string, THREE.IUniform>, phone: boolean, private readonly own = false) {
    this.sun = new SunMap(phone ? 512 : 1024);
    this.shadow.uCraftMatrix.value = this.sun.matrix;
    this.shadow.uCraftSoft.value = this.sun.soft;
    this.castScene.overrideMaterial = castMaterial();
    this.group.name = 'Figure';
    this.group.visible = false;
  }

  /** Their cloak is of that colour. */
  wear(cloak: Cloak) {
    this.cloak = cloak;
    const { r, g, b } = new THREE.Color(CLOTHS[cloak] ?? 0);
    this.dye.value.set(r, g, b, CLOTHS[cloak] ? 1 : 0);
  }

  /** They look like that one; nobody: like nothing yet. */
  dress(kind: Kind | null) {
    if (this.fremen?.kind === kind) return;
    if (this.fremen) {
      this.group.remove(...this.fremen.meshes);
      this.fremen.dispose();
    }
    this.ready = false;
    this.fremen = kind && new Fremen(kind, { ...this.uniforms, ...this.shadow, ...this.glow, uLeast: { value: this.own ? 0 : LEAST / TALL } }, this.dye, this.own);
    this.reach = Math.max(REACH, kind ? kind.reach + MOVES : 0);
    if (this.fremen) this.group.add(...this.fremen.meshes);
    this.appear();
  }

  get carried() {
    return this.carrier !== null;
  }
  /** They can be seen. */
  get dressed() {
    return this.fremen !== null;
  }
  get kind() {
    return this.fremen?.kind ?? null;
  }

  /** They were not there a moment ago. */
  appear() {
    this.facing = NaN;
    this.fremen?.appear();
  }

  /** On the sand, or falling down to it. `gaze`: what they look at, when they do not face it. */
  step(dt: number, { at: [x, z], speed: [vx, vz], azimuth, pitch, high, kneels, soft = false }: Walked, land: Land, gaze = azimuth, hand: Held | null = null, manner: Readonly<Manner> = STILL, bearing: Bearing | null = null) {
    const { clamp } = THREE.MathUtils;
    const pace = Math.hypot(vx, vz);
    const fresh = Number.isNaN(this.facing);
    // the feet go where they go, the eyes where they look: never more than a shoulder apart. Backwards, one still looks ahead
    const way = Math.atan2(vx, -vz);
    const back = pace > GOES && Math.abs(wrap(way - azimuth)) > 1.9;
    const turned = pace > GOES ? clamp(wrap((back ? way + Math.PI : way) - azimuth), -0.9, 0.9) : 0;
    const goal = azimuth + turned;
    this.facing = fresh ? goal : this.facing + wrap(goal - this.facing) * (1 - Math.exp(-dt * 9));
    const [sin, cos] = [Math.sin(this.facing), Math.cos(this.facing)];
    // there may be a floor high over the sand: they stand on that one
    const goes = land.height(x, z) + high;
    const from = goes + STEP;
    const h = land.height(x, z, from);
    const over = high > 0 ? Math.max(goes - h, 0) : 0;
    const falls = over > FALLS;
    this.goes.set(x, goes, z);
    this.raised = high;
    // left of them, ahead of them: from the sand they stand on
    const size = this.tall && this.fremen ? this.tall / this.fremen.kind.eyes : 1;
    const under = (left: number, ahead: number) => (land.height(x + size * (ahead * sin - left * cos), z - size * (ahead * cos + left * sin), from) - h) / size;
    const lean = falls || pace < GOES ? 0 : LEANS * clamp((back ? -1 : 1) * (under(0, 0.6) / 0.6), -0.3, 0.7);
    this.lean += (lean - this.lean) * (fresh ? 1 : 1 - Math.exp(-dt * 5));
    this.carrier = null;
    this.soft += (Number(soft && !kneels) - this.soft) * (fresh ? 1 : 1 - Math.exp(-dt * SOFT.soon));
    if (bearing) {
      this.hands = [bearing.left, bearing.right];
      this.m.compose(this.v.set(x, h + high, z), this.q.setFromAxisAngle(UP, Math.PI - this.facing), ONE.clone().multiplyScalar(size)).invert().multiply(bearing.matrix);
    }
    this.fremen?.step(dt, {
      bears: bearing && { arm: this.m, share: bearing.share, hands: this.hands! },
      acts: falls ? { fall: 1 } : undefined,
      pace: (back ? -pace : pace) / size,
      look: this.look(gaze, pitch),
      bend: this.lean + manner.bow + (this.own ? SOFT.own : SOFT.bends) * this.soft,
      low: SOFT.low * this.soft,
      raise: manner.raise,
      under: falls ? null : under,
      gathers: kneels,
      hand: hand && { ...hand, at: this.v.set(-((hand.at.x - x) * cos + (hand.at.z - z) * sin) / size, (hand.at.y - h) / size, ((hand.at.x - x) * sin - (hand.at.z - z) * cos) / size) },
    });
    this.tread(land, x, z, sin, cos, size, pace, fresh, from, soft);
    this.group.position.set(x, h + (falls ? over : 0), z);
    this.group.rotation.set(0, Math.PI - this.facing, 0);
    this.group.scale.setScalar(size);
    this.stand();
  }

  /** On a machine of the sand, which carries them: `azimuth`, `pitch`: what they look at. */
  sit(dt: number, ride: Ride, drive: Drive, azimuth: number, pitch: number) {
    const { clamp, degToRad } = THREE.MathUtils;
    const { rider, leans } = drive.rules;
    const { group } = this;
    const up = drive.hips;
    const inside = clamp((drive.bend * drive.v * drive.v) / 9.81, -1, 1);
    this.facing = drive.heading;
    const [yaw, tilt] = this.look(azimuth, pitch);
    this.fremen?.step(dt, {
      look: [yaw, tilt + 0.45 * drive.pitch],
      rides: {
        seat: this.v.set(rider.seat[0] + 0.1 * inside, rider.seat[1] + up, rider.seat[2] + 0.25 * up), peg: rider.peg,
        bars: ride.handles(this.m), grip: rider.grip,
        lean: degToRad(rider.lean + 34 * up), tip: -drive.roll * (leans ? 0.25 : 0.8) + degToRad(6) * inside,
      },
    });
    this.goes.copy(ride.group.position);
    this.raised = 0;
    group.position.copy(ride.group.position);
    group.quaternion.copy(ride.group.quaternion);
    group.scale.setScalar(1);
    this.stand();
    this.carrier = ride;
  }
  /** what carries them: its shadow is theirs too */
  private carrier: Ride | null = null;

  /** They had too much, `t` seconds ago: their knees give way, they fall on their face, and lie as the sand lies. */
  die(dt: number, { at: [x, z], azimuth, high }: Walked, land: Land, t: number) {
    const { clamp, smoothstep } = THREE.MathUtils;
    if (Number.isNaN(this.facing)) this.facing = azimuth;
    const k = clamp((t - DIES.falls) / (DIES.lies - DIES.falls), 0, 1);
    const lies = k * k;
    const knees = smoothstep(t, 0, DIES.knees) * (1 - lies);
    const after = t - DIES.lies;
    const bounce = after > 0 ? DIES.bounce * Math.exp(-8 * after) * Math.abs(Math.sin(13 * after)) : 0;
    const [sin, cos] = [Math.sin(this.facing), Math.cos(this.facing)];
    const from = land.height(x, z) + high + STEP;
    const h = land.height(x, z, from);
    this.goes.set(x, h, z);
    this.raised = high;
    const size = this.tall && this.fremen ? this.tall / this.fremen.kind.eyes : 1;
    const under = (left: number, ahead: number) => (land.height(x + size * (ahead * sin - left * cos), z - size * (ahead * cos + left * sin), from) - h) / size;
    const slope = Math.atan(under(0, 1.4) / 1.4);
    const aside = Math.atan((under(0.4, 0.9) - under(-0.4, 0.9)) / 0.8);
    this.carrier = null;
    this.fremen?.step(dt, { under: (left, ahead) => under(left, ahead) * (1 - lies), dies: { knees, lies } });
    const { group } = this;
    group.position.set(x, h + DIES.thick * lies, z);
    group.quaternion.setFromAxisAngle(UP, Math.PI - this.facing)
      .multiply(this.q.setFromAxisAngle(AHEAD, aside * lies))
      .multiply(this.q.setFromAxisAngle(LEFT, (Math.PI / 2 - slope) * lies - bounce));
    group.scale.setScalar(size);
    this.stand();
  }

  /** Where each boot stood, the sand keeps its shape once it is gone. */
  private tread(land: Land, x: number, z: number, sin: number, cos: number, size: number, pace: number, fresh: boolean, from: number, soft: boolean) {
    this.fremen?.feet.forEach(({ down, sole }, i) => {
      const t = this.treads[i];
      const [px, pz] = [x + size * (sole.y * sin - sole.x * cos), z - size * (sole.y * cos + sole.x * sin)];
      if (fresh) t.down = false;
      if (down) {
        if (!t.down) Object.assign(t, { down, from: [px, pz], fast: 0 });
        Object.assign(t, { to: [px, pz], way: Math.atan2(sole.w * sin - sole.z * cos, sole.w * cos + sole.z * sin), fast: Math.max(t.fast, pace) });
        return;
      }
      if (!t.down) return;
      t.down = false;
      const [dx, dz] = [t.to[0] - t.from[0], t.to[1] - t.from[1]];
      if (Math.hypot(dx, dz) > SLID) return; // something carried them away
      const [sx, sz] = [Math.sin(t.way), Math.cos(t.way)];
      const steep = Math.abs(land.height(px + 0.3, pz, from) - land.height(px - 0.3, pz, from)) + Math.abs(land.height(px, pz + 0.3, from) - land.height(px, pz - 0.3, from));
      const deep = soft ? SINKS.soft : SINKS.least + SINKS.runs * THREE.MathUtils.smoothstep(t.fast, 3, 6) + SINKS.steep * THREE.MathUtils.smoothstep(steep, 0.15, 0.5);
      // it bent about its ball: the sole goes from there to the heel
      land.tread({ x: t.from[0] + dx / 2 - SINKS.ball * size * sx, z: t.from[1] + dz / 2 + SINKS.ball * size * sz, way: t.way, left: i === 0, deep: deep * (0.88 + 0.24 * Math.random()), drag: soft ? DRAGS[0] + (DRAGS[1] - DRAGS[0]) * Math.random() : 0 }, from);
    });
  }
  private readonly treads = [0, 1].map(() => ({ down: false, from: [0, 0], to: [0, 0], way: 0, fast: 0 }));

  /** Where an arm hangs on their back. */
  back() {
    this.fremen?.back(this.n);
    return this.n.premultiply(this.group.matrixWorld);
  }
  private readonly q = new THREE.Quaternion();

  /** What they look at, from the way they face. */
  private look(azimuth: number, pitch: number) {
    const { clamp } = THREE.MathUtils;
    return [clamp(-wrap(azimuth - this.facing), -NECK.yaw, NECK.yaw), clamp(pitch, -NECK.pitch, NECK.pitch)] as const;
  }

  /** Everything that follows from where they are. */
  private stand() {
    const { group, waist, v } = this;
    this.before.copy(this.matrix);
    group.updateMatrixWorld(true);
    v.copy(waist);
    waist.set(0, 0.9, 0).applyMatrix4(group.matrixWorld);
    this.top.set(0, Math.max(TALL, this.fremen?.kind.tall ?? 0), 0).applyMatrix4(group.matrixWorld);
    this.matrix.copy(group.matrixWorld).setPosition(waist);
    if (v.distanceTo(waist) > LEAP) this.before.copy(this.matrix);
    this.shadow.uCraftAt.value.set(waist.x, waist.y, waist.z, this.reach);
    this.shadow.uSole.value = this.group.position.y;
  }

  /** As the eye sees them: that far, metres. `focal`: pixels of the finished picture per radian. */
  see(away: number, focal: number) {
    this.fremen?.see((TALL * focal) / Math.max(away, 0.5), away);
  }

  /** What the sun sees of them; before the picture. What carries them does it for both (rides/Ride.ts). */
  shade(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    if (!this.fremen) return;
    const { shadow, carrier } = this;
    shadow.uCraftMatrix.value = carrier?.shadow.uCraftMatrix.value ?? this.sun.matrix;
    shadow.uCraftSoft.value = carrier?.shadow.uCraftSoft.value ?? this.sun.soft;
    if (carrier) return void (shadow.uCraftShadow.value = carrier.shadow.uCraftShadow.value ?? this.sun.texture);
    this.sun.frame(this.waist, this.reach - 0.15, sun, FAR);
    // lent for a moment: they belong to the desert
    this.castScene.children[0] = this.group;
    if (this.arm?.group.visible) this.castScene.children[1] = this.arm.group;
    this.sun.render(renderer, this.castScene);
    this.castScene.children.length = 0;
    // not before it is drawn: a graphics card refuses to read an empty shadow
    this.shadow.uCraftShadow.value = this.sun.texture;
  }

  /** Without their cloak: it would be over their own eyes. */
  bare() {
    this.fremen?.bare();
  }

  /** What they hold of the sand, as others see it. */
  get handful() {
    return this.fremen?.handful ?? null;
  }

  /** The hollow of their left hand: its thumb along x, out of the palm along y, the fingers along z. */
  palm(target: THREE.Matrix4) {
    this.fremen?.palm(target);
    return target.premultiply(this.group.matrixWorld);
  }

  /** Towards the sun they stand in: that of the desert, or the one between the walls of the sietch. */
  sunward(sun: THREE.Vector3) {
    const [above, , , , way] = this.glow.uGlow.value;
    return above.w > 0.5 ? this.there.set(way.x, way.y, way.z) : sun;
  }
  private readonly there = new THREE.Vector3();

  /** Their body, bone by bone: nobody goes through it. As long as nobody knows what they look like, someone who stands there. */
  limbs(): readonly Limb[] {
    if (this.fremen) return this.fremen.limbs(this.body, this.group.matrixWorld);
    this.body.length = 1;
    const one = (this.body[0] ??= { a: new THREE.Vector3(), b: new THREE.Vector3(), r: BODY[0].r });
    one.a.set(0, 0.3, 0).applyMatrix4(this.group.matrixWorld);
    one.b.set(0, 1.55, 0).applyMatrix4(this.group.matrixWorld);
    return this.body;
  }
  private readonly body: Limb[] = [];

  /** Down on one knee, how far their head is from where they stand, metres: to their left, up, ahead of them; how far down they are, 0..1. */
  bowed(target: THREE.Vector4) {
    if (!this.fremen) return target.set(0, 0, 0, 0);
    const { w } = this.fremen.bowed(target);
    return target.multiplyScalar(this.group.scale.x).setW(w);
  }

  /** Where that hand is: 0 the one along x, 1 the other. */
  hand(i: 0 | 1, target: THREE.Vector3) {
    if (this.fremen) this.fremen.hand(i, target);
    else target.set(i ? -0.25 : 0.25, 1.4, 0.4);
    return target.applyMatrix4(this.group.matrixWorld);
  }

  dispose() {
    this.arm?.dispose();
    this.fremen?.dispose();
    this.sun.dispose();
    (this.castScene.overrideMaterial as THREE.Material).dispose();
  }
}
