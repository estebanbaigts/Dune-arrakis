import * as THREE from 'three';
import type { Land } from '../world/Land';
import { nothing, type Wish } from './Controls';
import { towards, type Flight, type Gaze } from './Flight';
import type { Solids } from './Solids';

/**
 * Where it comes down: how far its heart from the visitor, metres, farther only when stones take all the room; on which
 * sides of them, radians away from the one it comes from; what one radian aside is worth against one radian of slope;
 * how often it looks again, seconds.
 */
const PLACE = { away: [15.5, 19.5, 26, 34, 44], sides: [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.8, -1.8, 2.4, -2.4, Math.PI], aside: 0.12, again: 0.5 };
/** how high it flies over the sand, and from which height it leaves the place where it stood, metres */
const HIGH = 26;
const CLEAR = { from: 3, to: 11 };
/** stones on its way: how far it sees them, how much room it wants beside them, metres; it climbs over them */
const STONES = { sight: 170, room: 11, near: 14, slow: 55 };
/** back beside its visitor it waits, wings beating, for so long, seconds, and as long as they stay this close, metres */
const WAIT = { time: 45, far: 70 };

/** Up to a rock: how high it comes in over that place, how near it goes to where it turns towards it, metres. */
const DECK = { over: 17, turns: 26 } as const;
/** A place high in a rock where it may land: its middle, where it lands, and from where one comes to it. */
export interface Deck {
  at: Readonly<THREE.Vector3>;
  air: Readonly<THREE.Vector3>;
  places: readonly Readonly<THREE.Vector3>[];
}

const clamp = (x: number, a = 0, b = 1) => Math.min(Math.max(x, a), b);

/**
 * Nobody on board. Called from afar the craft wakes, leaves, comes over the
 * dunes and lands in front of its visitor. It is flown as they would fly it:
 * by the same wishes and the same gaze, on its wings.
 */
export class Pilot {
  /** it was called, and is not there yet */
  coming = false;
  readonly gaze: Gaze = { azimuth: 0, pitch: 0 };
  private readonly wish: Wish = nothing();
  /** it has left the place where it stood */
  private left = false;
  /** seconds since it came back, while nobody has stepped aboard yet; null when it was not called */
  private waited: number | null = null;
  private readonly place = new THREE.Vector2();
  private readonly goal = new THREE.Vector2();
  private again = 0;
  private readonly v = new THREE.Vector3();
  /** the place high in a rock where it is wanted, how one comes to it; it is past the rock */
  private deck: Deck | null = null;
  private clear = false;

  constructor(private readonly flight: Flight, private readonly land: Land, private readonly solids: Solids) {}

  /** `at`: where in the score of the start-up it wakes, seconds. `deck`: they are up there. */
  call(visitor: THREE.Vector3, at: number, deck: Deck | null = null) {
    if (this.coming) return;
    this.flight.wake(at);
    this.coming = true;
    this.flight.bystander = visitor;
    this.left = false;
    this.waited = null;
    this.again = 0;
    this.deck = deck;
    this.clear = false;
  }

  /** Someone else holds the controls, or it is put back in its place. */
  rest() {
    this.coming = false;
    this.waited = this.flight.bystander = null;
  }

  /** What it asks of the craft; null when it asks nothing. */
  step(dt: number, visitor: THREE.Vector3): Wish | null {
    const { flight, wish, gaze } = this;
    const p = flight.position;
    if (this.waited !== null) {
      this.waited += dt;
      if (this.waited > WAIT.time || Math.hypot(visitor.x - p.x, visitor.z - p.z) > WAIT.far) {
        this.waited = null;
        flight.sleep();
      }
    }
    if (!this.coming || flight.engines !== 'running') return null;
    Object.assign(wish, nothing());
    if (flight.grounded) {
      if (this.left) {
        this.coming = false;
        this.waited = 0;
        return null;
      }
      wish.rise = 1;
      gaze.azimuth = flight.heading;
      return wish;
    }
    this.left = true;
    if (flight.landing) return wish; // the rest it knows how to do
    this.again -= dt;
    if (this.again <= 0) {
      this.again = PLACE.again;
      this.choose(visitor);
    }

    // ---- towards that place, slowly as long as it has to turn round; up to a rock, from its open side
    const { deck } = this;
    if (deck && !this.clear && Math.hypot(deck.air.x - p.x, deck.air.z - p.z) < DECK.turns && p.y > deck.at.y + DECK.over - 6) this.clear = true;
    const to = deck && !this.clear ? this.goal.set(deck.air.x, deck.air.z) : this.place;
    const [dx, dz] = [to.x - p.x, to.y - p.z];
    const far = Math.max(Math.hypot(dx, dz), 1e-3);
    gaze.azimuth = Math.atan2(dx, -dz);
    const off = towards(flight.heading, gaze.azimuth);
    const sight = clamp(far - STONES.near, 0, STONES.sight);
    const room = sight > 0 ? this.solids.free(p, this.v.set(dx / far, 0, dz / far), STONES.room, sight) : 0;
    const stones = room < sight - 1;
    wish.ahead = clamp(Math.cos(off), 0.2, 1) * THREE.MathUtils.smoothstep(flight.height, CLEAR.from, CLEAR.to) * (stones ? clamp(room / STONES.slow) : 1);
    wish.rise = stones ? 1 : clamp((HIGH - flight.height) / 14, -0.6, 1);
    if (deck) {
      wish.rise = clamp((deck.at.y + DECK.over - p.y) / 14, -0.6, 1);
      if (!this.clear) wish.ahead *= clamp(far / 60, 0.25, 1) * (stones ? 0.4 : 1);
      else wish.ahead = Math.max(wish.ahead, 0.25) * clamp(far / 90, 0.3, 1);
    }
    // its wings stop it in so many metres: it comes down just in time
    wish.land = (deck ? this.clear && flight.height < DECK.over + 12 : flight.height > CLEAR.to) && far < flight.halt + 1.5;
    return wish;
  }

  /** The flattest sand close to the visitor, away from the stones, rather on the side it comes from. */
  private choose(visitor: THREE.Vector3) {
    const { flight, land } = this;
    if (this.deck) {
      // up there, as far from them as there is room
      let most = -1;
      for (const { x, z } of this.deck.places) {
        const away = Math.hypot(x - visitor.x, z - visitor.z);
        if (away > most) [most] = [away, this.place.set(x, z)];
      }
      return;
    }
    const from = Math.atan2(flight.position.x - visitor.x, visitor.z - flight.position.z);
    this.place.set(visitor.x + Math.sin(from) * PLACE.away[0], visitor.z - Math.cos(from) * PLACE.away[0]);
    let best = Infinity;
    for (const away of PLACE.away) {
      for (const side of PLACE.sides) {
        const x = visitor.x + Math.sin(from + side) * away;
        const z = visitor.z - Math.cos(from + side) * away;
        const cost = Math.acos(clamp(land.normal(x, z, this.v, 5).y)) + PLACE.aside * Math.abs(side);
        if (cost >= best || !flight.roomy(x, z)) continue;
        best = cost;
        this.place.set(x, z);
      }
      if (best < Infinity) return;
    }
  }
}
