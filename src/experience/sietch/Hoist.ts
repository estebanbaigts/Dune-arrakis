import * as THREE from 'three';
import * as deck from './Deck';

/** The front of the court is that far from its middle, metres. */
const COURT = 44;
/** Its angle on the curve of the front, radians; how far from the front, and how much that front leans back for each metre up; where Blender left it, metres. */
const RAIL = { turn: 0.585, off: 6.2, leans: 0.045, stop: 38.5 } as const;
/** The cage: how high it is, half its floor across and deep, the room that leaves to whoever stands in it; where its ropes end, metres. */
const CAGE = { tall: 2.9, half: [1.18, 1.02], room: [0.68, 0.52], ropes: 79.6 } as const;
/** Metres per second at most, and per second more; an empty one hurries. */
const PACE = { rides: 4.4, comes: 9, more: 2.6 } as const;
/** The door shuts behind one, then one is somewhere else: seconds. */
const DARK = { in: 0.55, stays: 0.35, out: 0.9 } as const;
/** One steps into it from so near, metres. */
const NEAR = 3.2;
/** Someone else was in it that long ago, seconds: it is still theirs. */
const THEIRS = 1.5;
/** So near its end nobody says how high they are any more: not heard of for so long, seconds, under that height, metres, they are going down. */
const LANDS = { after: 0.2, under: 2.6 } as const;

/** What one may do about it from where one stands. */
export type Offer = 'descends' | 'rises' | 'calls' | 'busy';

const [SIN, COS] = [Math.sin(RAIL.turn), Math.cos(RAIL.turn)];
/** Its floor at that height: across, up, and towards the cleft, in the axes of the sietch. */
const floor = (h: number, to: THREE.Vector3) => {
  const r = COURT + RAIL.leans * h - RAIL.off;
  return to.set(SIN * r, h, -COS * r);
};

/** The triangles of a mesh whose three points pass that test, and the others: they share their points. */
export function carve(mesh: THREE.Mesh, home: THREE.Matrix4, holds: (p: THREE.Vector3) => boolean) {
  const g = mesh.geometry;
  const at = g.getAttribute('position');
  const index = g.getIndex()!.array;
  const v = new THREE.Vector3();
  const in_ = Uint8Array.from({ length: at.count }, (_, i) => (holds(v.fromBufferAttribute(at, i).applyMatrix4(home)) ? 1 : 0));
  const [cut, rest]: [number[], number[]] = [[], []];
  for (let t = 0; t < index.length; t += 3) (in_[index[t]] && in_[index[t + 1]] && in_[index[t + 2]] ? cut : rest).push(index[t], index[t + 1], index[t + 2]);
  return [cut, rest].map((list) => {
    const part = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) part.setAttribute(name, a);
    part.setIndex(new THREE.BufferAttribute(new Uint32Array(list), 1));
    part.computeBoundingSphere();
    return part;
  }) as [cut: THREE.BufferGeometry, rest: THREE.BufferGeometry];
}

/**
 * The lift of the court. Blender left its cage high up; it goes now. Behind the
 * door at the back of the cave one steps into it, and it takes one down along
 * the front of the court, or up again to where the craft land.
 */
export class Hoist {
  /** how high its floor is */
  high: number = RAIL.stop;
  /** oneself is in it */
  rides = false;
  /** 0..1: how dark it is for whoever goes through the door */
  dark = 0;
  /** it moves, metres per second */
  pace = 0;
  /** how many times it has stopped */
  stops = 0;
  /** where one is all at once: across, up, deep; where one looks, along what way; then it is forgotten */
  puts: { place: THREE.Vector3; way: THREE.Vector3 } | null = null;
  private goal: number = RAIL.stop;
  private blind: { t: number; then: () => void } | null = null;
  private theirs = Infinity;
  private drawn = NaN;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private readonly rest = floor(RAIL.stop, new THREE.Vector3());

  /** `cage`, `ropes`: what Blender made, in the axes of the sietch; its lowest floor is `low`, metres. */
  constructor(private readonly cage: THREE.Object3D, private readonly ropes: THREE.Object3D, private readonly low = 0.14) {
    this.draw();
  }

  /** From where one stands: across, up, deep. */
  offers(across: number, high: number, deep: number): Offer | null {
    if (this.rides || this.blind) return null;
    const up = deck.atDoor(across, high, deep);
    floor(this.low, this.a);
    const down = !up && high < 3 && Math.hypot(across - this.a.x, -deep - this.a.z) < NEAR;
    if (!up && !down) return null;
    if (this.theirs < THEIRS) return 'busy';
    if (up) return 'descends';
    return this.pace ? null : this.high > this.low + 0.1 ? 'calls' : 'rises';
  }

  /** One does it. */
  take(offer: Offer) {
    if (offer === 'busy') return;
    if (offer === 'calls') return void (this.goal = this.low);
    if (offer === 'rises') {
      this.rides = true;
      this.goal = RAIL.stop;
      this.puts = this.within();
      return;
    }
    this.blind = {
      t: 0,
      then: () => {
        this.high = RAIL.stop;
        this.goal = this.low;
        this.pace = 0;
        this.rides = true;
        this.puts = this.within();
      },
    };
  }

  /** In the middle of its floor, the court in front of one. */
  private within() {
    return { place: floor(this.high, new THREE.Vector3()), way: new THREE.Vector3(-SIN, 0, COS) };
  }

  /** One is taken away, or starts again somewhere else. */
  leave() {
    this.rides = false;
    this.blind = this.puts = null;
    this.dark = 0;
  }

  step(dt: number, calm: boolean) {
    this.theirs += dt;
    const { blind } = this;
    if (blind) {
      const before = blind.t;
      blind.t += dt;
      const turns = DARK.in + DARK.stays;
      if (before < DARK.in && blind.t >= DARK.in) blind.then();
      this.dark = blind.t < DARK.in ? blind.t / DARK.in : 1 - THREE.MathUtils.clamp((blind.t - turns) / DARK.out, 0, 1);
      if (blind.t > turns + DARK.out) [this.blind, this.dark] = [null, 0];
      if (blind.t < turns) return void (this.pace = 0);
    }
    if (!this.rides && this.theirs > LANDS.after && this.theirs < THEIRS && this.high < LANDS.under) this.goal = this.low;
    const left = this.goal - this.high;
    if (Math.abs(left) < 0.01) {
      if (this.pace) this.stops++;
      this.pace = 0;
      this.high = this.goal;
      if (this.rides && !this.blind) this.arrives();
      return;
    }
    // as fast as it may and still stop in time
    const most = this.rides ? PACE.rides : PACE.comes;
    const v = Math.min(Math.abs(this.pace) + PACE.more * dt, most, Math.sqrt(2 * PACE.more * Math.abs(left)) + 0.05);
    this.pace = Math.sign(left) * (calm ? Math.min(v, most) : v);
    const go = this.pace * dt;
    this.high = Math.abs(go) >= Math.abs(left) ? this.goal : this.high + go;
  }

  private arrives() {
    if (this.goal === this.low) return void (this.rides = false);
    // up there, through the rock, to the cave
    this.blind = {
      t: 0,
      then: () => {
        this.rides = false;
        const [x, d] = deck.THRESHOLD;
        this.puts = { place: new THREE.Vector3(x, deck.DECK.high, -d), way: new THREE.Vector3(0, 0, 1) };
      },
    };
  }

  /** Whoever is in it stays in it: moves that place, in the axes of the sietch. */
  keep(p: THREE.Vector3) {
    const c = floor(this.high, this.a);
    const [dx, dz] = [p.x - c.x, p.z - c.z];
    const { clamp } = THREE.MathUtils;
    const q = clamp(dx * COS + dz * SIN, -CAGE.room[0], CAGE.room[0]);
    const r = clamp(dx * SIN - dz * COS, -CAGE.room[1], CAGE.room[1]);
    return p.set(c.x + COS * q + SIN * r, c.y, c.z + SIN * q - COS * r);
  }

  /** Someone else is at that height where it goes: it is with them. */
  follow(across: number, high: number, deep: number) {
    if (this.rides || this.blind || high < 1.2 || high > RAIL.stop + 1) return;
    const c = floor(high, this.a);
    if (Math.hypot(across - c.x, -deep - c.z) > 1.8) return;
    this.theirs = 0;
    this.high = this.goal = high;
    this.pace = 0;
  }

  /** Its floor is under that place, for someone at that height; null: it is not. */
  holds(across: number, high: number, deep: number) {
    if (this.high < this.low + 0.3 || Math.abs(high - this.high) > 1.7) return null;
    const c = floor(this.high, this.a);
    return Math.hypot(across - c.x, -deep - c.z) < 2.4 ? this.high : null;
  }

  /** It has gone somewhere since it was last drawn. */
  draw() {
    if (this.drawn === this.high) return false;
    this.drawn = this.high;
    const d = floor(this.high, this.b).sub(this.rest);
    this.cage.position.copy(d);
    this.cage.updateMatrix();
    // its ropes hold on up there: the lower end goes with it
    const from = RAIL.stop + CAGE.tall;
    const k = 1 / (from - CAGE.ropes);
    this.ropes.matrix.set(1, d.x * k, 0, -CAGE.ropes * d.x * k, 0, 1 + d.y * k, 0, -CAGE.ropes * d.y * k, 0, d.z * k, 1, -CAGE.ropes * d.z * k, 0, 0, 0, 1);
    for (const o of [this.cage, this.ropes]) o.updateMatrixWorld(true);
    return true;
  }

  /** Is that point, in the axes of the sietch, of its cage, or of its ropes? */
  static of(p: THREE.Vector3) {
    const [r, q] = [COURT + RAIL.leans * p.y - (p.x * SIN - p.z * COS), p.x * COS + p.z * SIN];
    if (Math.abs(q) > 1.3 || r < 5.09 || r > 7.5) return null;
    if (p.y > RAIL.stop - 0.15 && p.y < RAIL.stop + CAGE.tall + 0.1) return 'cage';
    return null;
  }
  static rope(p: THREE.Vector3) {
    const [r, q] = [COURT + RAIL.leans * p.y - (p.x * SIN - p.z * COS), p.x * COS + p.z * SIN];
    return Math.abs(Math.abs(q) - 0.35) < 0.045 && r > 6.1 && r < 6.4 && (Math.abs(p.y - RAIL.stop - CAGE.tall) < 0.05 || Math.abs(p.y - CAGE.ropes) < 0.05);
  }
  /** Turned round: its open side is towards the court. */
  static readonly turned = (() => {
    const c = floor(RAIL.stop, new THREE.Vector3());
    return new THREE.Matrix4().makeTranslation(c).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(c.negate()));
  })();
}
