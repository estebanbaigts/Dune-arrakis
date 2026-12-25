import * as THREE from 'three';
import type { Body } from '../core/Temporal';
import { SunMap } from '../lighting/SunMap';
import type { Land } from '../world/Land';
import { castMaterial, Fremen, ROLES, type Kind } from './Fremen';
import type { Walked } from './said';

/** How tall they are, metres; at least in the picture, share of its height. */
const TALL = 1.9;
const LEAST = 0.007;
/** One dye for each of the eight: sand, indigo, rust, soot, bone, olive, wine, ochre. */
const DYES = [[1, 1, 1], [0.34, 0.5, 0.86], [1.3, 0.56, 0.3], [0.36, 0.36, 0.38], [2.3, 2.3, 2.2], [0.66, 0.86, 0.5], [0.95, 0.32, 0.34], [1.8, 1.15, 0.36]] as const;
/** What moves with them is no farther than this from their waist, metres. */
const REACH = 1.7;
/** Metres per second from which their feet go where they go, whatever they look at. */
const GOES = 0.4;
/** They turn so much of themselves towards what they look at, radians, at most. */
const NECK = { yaw: 1.2, pitch: 0.7 };
/** Falling: from that high over the sand, metres, they no longer stand on it. */
const FALLS = 0.5;
/** On a slope they lean into it: radians for a metre up in one ahead. */
const LEANS = 0.3;
/** From one picture to the next nobody goes farther, metres: they were put somewhere else. */
const LEAP = 4;
/** How long their shadow may get, metres. */
const FAR = 500;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** What must be known of them to lay their shadow: what the sun sees, their waist, how far they reach around it. */
const shadowOf = () => ({
  uCraftShadow: { value: null as THREE.Texture | null },
  uCraftMatrix: { value: new THREE.Matrix4() },
  uCraftSoft: { value: new THREE.Vector4() },
  uCraftAt: { value: new THREE.Vector4(0, -1e5, 0, REACH) },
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
  /** none: what they look like has not arrived yet */
  private fremen: Fremen | null = null;
  private readonly dye = { value: new THREE.Vector3(1, 1, 1) };
  private readonly sun: SunMap;
  private readonly castScene = new THREE.Scene();
  private place = 0;
  private facing = NaN;
  private lean = 0;
  private readonly v = new THREE.Vector3();

  constructor(private readonly uniforms: Record<string, THREE.IUniform>, phone: boolean) {
    this.sun = new SunMap(phone ? 512 : 1024);
    this.shadow.uCraftMatrix.value = this.sun.matrix;
    this.shadow.uCraftSoft.value = this.sun.soft;
    this.castScene.overrideMaterial = castMaterial();
    this.group.name = 'Figure';
    this.group.visible = false;
  }

  /** Theirs is the cloak of that place. */
  wear(place: number) {
    this.dye.value.fromArray(DYES[place % DYES.length]);
    if (place % ROLES.length !== this.place % ROLES.length) this.dress(null);
    this.place = place;
  }

  /** They look like that one; nobody: like nothing yet. */
  dress(kind: Kind | null) {
    if (this.fremen?.kind === kind) return;
    if (this.fremen) {
      this.group.remove(...this.fremen.meshes);
      this.fremen.dispose();
    }
    this.fremen = kind && new Fremen(kind, { ...this.uniforms, ...this.shadow, uLeast: { value: LEAST / TALL } }, this.dye);
    if (this.fremen) this.group.add(...this.fremen.meshes);
    this.appear();
  }

  /** They can be seen. */
  get dressed() {
    return this.fremen !== null;
  }

  /** They were not there a moment ago. */
  appear() {
    this.facing = NaN;
    this.fremen?.appear();
  }

  /** On the sand, or falling down to it. */
  step(dt: number, { at: [x, z], speed: [vx, vz], azimuth, pitch, high }: Walked, land: Land) {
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
    const h = land.height(x, z);
    const falls = high > FALLS;
    // left of them, ahead of them: from the sand they stand on
    const under = (left: number, ahead: number) => land.height(x + ahead * sin - left * cos, z - ahead * cos - left * sin) - h;
    const lean = falls || pace < GOES ? 0 : LEANS * clamp((back ? -1 : 1) * (under(0, 0.6) / 0.6), -0.3, 0.7);
    this.lean += (lean - this.lean) * (fresh ? 1 : 1 - Math.exp(-dt * 5));
    this.fremen?.step(dt, {
      acts: falls ? { fall: 1 } : undefined,
      pace: back ? -pace : pace,
      look: this.look(azimuth, pitch),
      bend: this.lean,
      under: falls ? null : under,
    });
    this.group.position.set(x, h + high, z);
    this.group.rotation.set(0, Math.PI - this.facing, 0);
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
