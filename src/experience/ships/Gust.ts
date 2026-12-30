import * as THREE from 'three';
import { Dust } from '../particles/Dust';
import type { Spray } from '../particles/Spray';
import type { Furrows, Presses } from '../world/Furrows';
import type { Land } from '../world/Land';
import type { Fleet } from './Fleet';
import type { Skimmer } from './Skimmer';

/** The fans of a ray blow on the sand from so high, metres; how hard at most as it rushes by, as it hovers. */
const FANS = { from: 9, rushes: 0.7, hovers: 0.85 } as const;
/** The tips of its wings touch the sand under that height, metres; the furrow they leave: how wide, how deep, metres; grains per second at full speed. */
const TIPS = { under: 0.24, wide: 0.42, deep: 0.075, grains: 2400 } as const;
/**
 * What the Enclume stands on in the air blows the sand away: from so high, metres; from around so far, metres; how many puffs
 * per second, how fast they leave, how large they are, how much they grow; grains per second.
 */
const LIFTS = { from: 46, around: [7, 20], puffs: { computer: 34, phone: 14 }, fast: [7, 17], size: [1.6, 3.4], grow: [3.2, 6.4], grains: 900 } as const;
/** It comes down: that many puffs, that fast. */
const LANDS = { puffs: { computer: 46, phone: 20 }, fast: [8, 20] } as const;
/** Farther than that nobody sees any of it, metres. */
const SEEN = 1600;

const { clamp } = THREE.MathUtils;
const between = (a: number, b: number) => a + (b - a) * Math.random();

/** The sand the two ships lift: under the fans of a ray, behind the tips of its wings, all around the Enclume as it leaves and comes down. */
export class Gust {
  readonly group = new THREE.Group();
  private readonly fans: readonly Dust[];
  private readonly lift: Dust;
  private readonly tracks: readonly Presses[];
  private readonly at = new THREE.Vector3();
  private due = 0;

  constructor(shared: Record<string, THREE.IUniform>, private readonly land: Land, private readonly phone: boolean, private readonly fleet: Fleet) {
    this.fans = fleet.skimmers.map(() => new Dust(shared, land, phone, phone ? 44 : 100));
    this.lift = new Dust(shared, land, phone, phone ? 60 : 170);
    for (const d of [...this.fans, this.lift]) this.group.add(d.mesh);
    const trail = { wide: TIPS.wide, deep: TIPS.deep, kind: 'skate', early: 0 } as const;
    this.tracks = fleet.skimmers.map(() => ({ v: 0, turn: 0, bend: 0, y: 0, feet: ['L', 'R'].map((name) => ({ name, x: 0, z: 0, over: 1, press: 0, trail })) }));
  }

  step(dt: number, eye: Readonly<THREE.Vector3>, spray: Spray, furrows: Furrows | null) {
    this.fleet.skimmers.forEach((s, i) => this.ray(dt, s, i, eye, spray, furrows));
    this.haul(dt, eye, spray);
  }

  private ray(dt: number, s: Skimmer, i: number, eye: Readonly<THREE.Vector3>, spray: Spray, furrows: Furrows | null) {
    const { at, turn, v, high, state } = s;
    const [sin, cos] = [Math.sin(turn), Math.cos(turn)];
    const away = at.distanceTo(eye);
    const rushes = clamp((v - 10) / 30, 0, 1);
    const deck = s.on !== null || this.fleet.haul.deckAt(at.x, at.z, at.y) !== null;
    const blows = state === 'wakes' ? 0.5 : s.flying ? THREE.MathUtils.lerp(FANS.hovers, FANS.rushes, rushes) : 0;
    const wash = deck || away > SEEN ? 0 : blows * clamp(1 - high / FANS.from, 0, 1);
    this.fans[i].step(dt, at, wash, sin * v, cos * v);
    // ---- the tips of its wings open it
    const track = this.tracks[i];
    const bend = v > 1 ? s.turning / v : 0;
    Object.assign(track, { v, turn, bend, y: at.y - 2 });
    for (const [n, side] of [[0, 'L'], [1, 'R']] as const) {
      const tip = s.tips[side];
      const press = clamp((TIPS.under - tip.w) * 6, 0, 1.4);
      Object.assign(track.feet[n], { x: tip.x, z: tip.z, over: press ? 0 : 1, press });
      if (!press || state !== 'flies' || away > SEEN) continue;
      const out = n ? -1 : 1;
      const k = Math.min(v / 50, 1.3) * Math.min(press, 1);
      spray.fling(TIPS.grains * k * dt, away, () => [
        tip.x - between(0, 0.6) * sin, tip.y + 0.03, tip.z - between(0, 0.6) * cos,
        between(0.25, 0.6) * v * sin + out * between(0.5, 4) * k * cos, between(0.8, 5.5) * k, between(0.25, 0.6) * v * cos - out * between(0.5, 4) * k * sin, between(0.006, 0.015),
      ]);
      if (Math.random() < 26 * k * dt)
        this.lift.toss({ x: tip.x, y: tip.y + 0.3, z: tip.z, vx: 0.3 * v * sin + out * 2 * cos, vy: between(1, 3), vz: 0.3 * v * cos - out * 2 * sin, size: 0.5, grow: between(1.6, 3.2), thick: 0.42, life: between(1.1, 2.2) });
    }
    if (state === 'flies' && furrows) furrows.press(track);
  }

  private haul(dt: number, eye: Readonly<THREE.Vector3>, spray: Spray) {
    const { haul } = this.fleet;
    const { at, landed } = haul;
    haul.landed = false;
    this.lift.step(dt, at, 0, 0, 0);
    const away = at.distanceTo(eye);
    if (away > SEEN) return;
    const near = this.phone ? 'phone' : 'computer';
    if (landed) for (let i = LANDS.puffs[near]; i > 0; i--) this.puff(between(...LANDS.fast), 0.62, 1.25);
    const high = haul.stands ? 0 : haul.over;
    const force = haul.anvil.power.lift * clamp(1 - high / LIFTS.from, 0, 1);
    if (force < 0.03) return;
    this.due = Math.min(this.due + LIFTS.puffs[near] * force * dt, 5);
    for (; this.due >= 1; this.due--) this.puff(between(...LIFTS.fast) * force, 0.5 * Math.min(force + 0.15, 1), 1);
    spray.fling(LIFTS.grains * force * dt, Math.min(away, 150), () => {
      const [x, z, sin, cos] = this.ring();
      const fast = between(5, 18) * force;
      return [x, this.land.height(x, z) + 0.05, z, fast * sin, between(0.4, 3.4) * force, fast * cos, between(0.008, 0.018)];
    });
  }

  /** Somewhere around it, and which way is out. */
  private ring(): [x: number, z: number, sin: number, cos: number] {
    const { at } = this.fleet.haul;
    const a = between(0, 2 * Math.PI);
    const r = between(...LIFTS.around);
    const [sin, cos] = [Math.sin(a), Math.cos(a)];
    return [at.x + r * sin, at.z + r * cos, sin, cos];
  }

  private puff(fast: number, thick: number, big: number) {
    const [x, z, sin, cos] = this.ring();
    const size = big * between(...LIFTS.size);
    this.at.set(x, this.land.height(x, z) + 0.3 * size, z);
    this.lift.toss({ x, y: this.at.y, z, vx: fast * sin, vy: between(0.4, 2.4), vz: fast * cos, size, grow: big * between(...LIFTS.grow), thick: thick * between(0.6, 1.1), life: between(2, 4) });
  }

  clear() {
    for (const d of [...this.fans, this.lift]) d.clear();
  }

  dispose() {
    for (const d of [...this.fans, this.lift]) d.dispose();
  }
}
