import * as THREE from 'three';
import { CLOTHS, type Cloak } from '../../content/looks';
import type { Body } from '../core/Temporal';
import { SunMap } from '../lighting/SunMap';
import { glowOf } from '../sietch/Walk';
import type { Land } from '../world/Land';
import { castMaterial, Fremen, type Held, type Kind } from './Fremen';
import { BODY, type Limb } from './Limbs';
import type { Walked } from './said';

/** How tall they are, metres; at least in the picture, share of its height. */
const TALL = 1.9;
const LEAST = 0.007;
/** What moves with them is no farther than this from their waist, metres. */
const REACH = 1.7;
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
/** From one picture to the next nobody goes farther, metres: they were put somewhere else. */
const LEAP = 4;
/** How long their shadow may get, metres. */
const FAR = 500;

/** What they add to it: how much farther they bend, radians; where they hold their left hand, metres to their left, up and ahead of them, and how much of it, 0..1. */
export interface Manner {
  bow: number;
  raise: { at: THREE.Vector3; much: number } | null;
}
export const STILL: Manner = { bow: 0, raise: null };

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What must be known of them to lay their shadow: what the sun sees, their waist, how far they reach around it. */
const shadowOf = () => ({
  uCraftShadow: { value: null as THREE.Texture | null },
  uCraftMatrix: { value: new THREE.Matrix4() },
  uCraftSoft: { value: new THREE.Vector4() },
  uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, REACH) },
  uSole: { value: -1e5 },
});

/** Someone else in the desert, on foot or on the worm: where they are, how they are turned, what the sun sees of them. */
export class Figure implements Body {
  readonly group = new THREE.Group();
  readonly matrix = new THREE.Matrix4();
  readonly before = new THREE.Matrix4();
  readonly reach = REACH;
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
  private facing = NaN;
  private lean = 0;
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
    if (this.fremen) this.group.add(...this.fremen.meshes);
    this.appear();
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
  step(dt: number, { at: [x, z], speed: [vx, vz], azimuth, pitch, high, kneels }: Walked, land: Land, gaze = azimuth, hand: Held | null = null, manner: Readonly<Manner> = STILL) {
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
    this.fremen?.step(dt, {
      acts: falls ? { fall: 1 } : undefined,
      pace: (back ? -pace : pace) / size,
      look: this.look(gaze, pitch),
      bend: this.lean + manner.bow,
      raise: manner.raise,
      under: falls ? null : under,
      gathers: kneels,
      hand: hand && { ...hand, at: this.v.set(-((hand.at.x - x) * cos + (hand.at.z - z) * sin) / size, (hand.at.y - h) / size, ((hand.at.x - x) * sin - (hand.at.z - z) * cos) / size) },
    });
    this.group.position.set(x, h + (falls ? over : 0), z);
    this.group.rotation.set(0, Math.PI - this.facing, 0);
    this.group.scale.setScalar(size);
    this.stand();
  }

  /** On the worm: their feet there, turned that way, ahead along z. `k`: 0, they hang from their hooks; 1, they stand. */
  hang(dt: number, at: THREE.Vector3, turn: THREE.Quaternion, k: number, { azimuth, pitch }: Walked) {
    const { x, z } = this.v.set(0, 0, 1).applyQuaternion(turn);
    this.facing = Math.atan2(x, -z);
    this.fremen?.step(dt, { acts: { hang: 1 - k, ride: k }, look: this.look(azimuth, pitch) });
    this.group.position.copy(at);
    this.group.quaternion.copy(turn);
    this.stand();
  }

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
    this.top.set(0, TALL, 0).applyMatrix4(group.matrixWorld);
    this.matrix.copy(group.matrixWorld).setPosition(waist);
    if (v.distanceTo(waist) > LEAP) this.before.copy(this.matrix);
    this.shadow.uCraftAt.value.set(waist.x, waist.y, waist.z, REACH);
    this.shadow.uSole.value = this.group.position.y;
  }

  /** As the eye sees them: that far, metres. `focal`: pixels of the finished picture per radian. */
  see(away: number, focal: number) {
    this.fremen?.see((TALL * focal) / Math.max(away, 0.5), away);
  }

  /** What the sun sees of them; before the picture. */
  shade(renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    if (!this.fremen) return;
    this.sun.frame(this.waist, 1.55, sun, FAR);
    // lent for a moment: they belong to the desert
    this.castScene.children[0] = this.group;
    this.sun.render(renderer, this.castScene);
    this.castScene.children.length = 0;
    // not before it is drawn: a graphics card refuses to read an empty shadow
    this.shadow.uCraftShadow.value = this.sun.texture;
  }

  /** Without their cloak: it would be over their own eyes. */
  bare() {
    this.fremen?.bare();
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

  /** Where that hand is: 0 the one along x, 1 the other. */
  hand(i: 0 | 1, target: THREE.Vector3) {
    if (this.fremen) this.fremen.hand(i, target);
    else target.set(i ? -0.25 : 0.25, 1.4, 0.4);
    return target.applyMatrix4(this.group.matrixWorld);
  }

  dispose() {
    this.fremen?.dispose();
    this.sun.dispose();
    (this.castScene.overrideMaterial as THREE.Material).dispose();
  }
}
