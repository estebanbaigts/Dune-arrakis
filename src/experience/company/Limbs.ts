import * as THREE from 'three';

/** A part of a body one cannot go through: a rod with round ends, metres. */
export interface Limb {
  a: THREE.Vector3;
  b: THREE.Vector3;
  r: number;
}

/** From one bone to another, and how thick it is there, its clothes with it, metres; `on`: so much of that way farther than the second one. */
export const BODY = [
  { from: 'hips', to: 'spine1', r: 0.2 },
  { from: 'spine1', to: 'chest', r: 0.21 },
  { from: 'chest', to: 'neck', r: 0.2 },
  { from: 'neck', to: 'head', r: 0.115, on: 0.8 },
  ...(['L', 'R'] as const).flatMap((s) => [
    { from: `upperarm.${s}`, to: `forearm.${s}`, r: 0.062 },
    { from: `forearm.${s}`, to: `hand.${s}`, r: 0.052 },
    { from: `hand.${s}`, to: `fingers1.${s}`, r: 0.045, on: 0.6 },
    { from: `thigh.${s}`, to: `shin.${s}`, r: 0.088 },
    { from: `shin.${s}`, to: `foot.${s}`, r: 0.066 },
    { from: `foot.${s}`, to: `toe.${s}`, r: 0.05, on: 0.4 },
  ]),
] as readonly { from: string; to: string; r: number; on?: number }[];

/** The ways out one looks at, radians from the one that leads straight away from the other; how much longer than it seems the last one is, and one that leads back from the side one goes by on. */
const WAYS = [0, 0.35, -0.35, 0.7, -0.7, 1.05, -1.05, 1.4, -1.4] as const;
const LONGER = 0.3;
const BACK = 1.5;
/** Two rods that far apart, metres, are never in one another; how near one looks for where they part; nobody is pushed farther than that at once. */
const FREE = 1.6;
const FINE = 5e-4;
const MOST = 0.35;

const { clamp } = THREE.MathUtils;
const [d1, d2, w, p, q] = Array.from({ length: 5 }, () => new THREE.Vector3());

/** The nearest points of two rods, the first one so far aside: `p` on it, `q` on the second. How far they are, metres. */
function nearest(one: Limb, two: Limb, x: number, z: number) {
  d1.subVectors(one.b, one.a);
  d2.subVectors(two.b, two.a);
  w.subVectors(one.a, two.a);
  [w.x, w.z] = [w.x + x, w.z + z];
  const [a, e, f] = [d1.lengthSq(), d2.lengthSq(), d2.dot(w)];
  let [s, t] = [0, 0];
  if (a < 1e-9 && e < 1e-9) [s, t] = [0, 0];
  else if (a < 1e-9) t = clamp(f / e, 0, 1);
  else {
    const c = d1.dot(w);
    if (e < 1e-9) s = clamp(-c / a, 0, 1);
    else {
      const b = d1.dot(d2);
      const flat = a * e - b * b;
      s = flat > 1e-9 ? clamp((b * f - c * e) / flat, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) [s, t] = [clamp(-c / a, 0, 1), 0];
      else if (t > 1) [s, t] = [clamp((b - c) / a, 0, 1), 1];
    }
  }
  p.copy(one.a).addScaledVector(d1, s);
  [p.x, p.z] = [p.x + x, p.z + z];
  q.copy(two.a).addScaledVector(d2, t);
  return p.distanceTo(q);
}

/** How far that way the first rod is out of the second one, metres: from outside, each step stops short of it. */
function out(m: Limb, t: Limb, x: number, z: number, from: number) {
  let k = from + FREE;
  for (let i = 0; i < 12; i++) {
    const far = nearest(m, t, x * k, z * k);
    const left = far - m.r - t.r;
    const slope = ((p.x - q.x) * x + (p.z - q.z) * z) / far;
    if (left < FINE || slope < 1e-3) break;
    k -= (left - FINE / 2) / slope;
  }
  return Math.max(k, from);
}

const pairs: [Limb, Limb][] = [];

/**
 * How far to push one body aside, east and south, so that none of its limbs is inside those of the other: the shortest of
 * the ways out. `away`: straight away from the other; `side`: the one they go by on. Nobody climbs on anybody.
 */
export function apart(mine: readonly Limb[], theirs: readonly Limb[], away: THREE.Vector2, to: THREE.Vector2, side: Readonly<THREE.Vector2> | null = null) {
  to.set(0, 0);
  pairs.length = 0;
  let inside = false;
  for (const m of mine)
    for (const t of theirs) {
      const far = nearest(m, t, 0, 0) - m.r - t.r;
      if (far < -FINE) inside = true;
      if (far < 2 * MOST) pairs.push([m, t]);
    }
  if (!inside) return to;
  let best = Infinity;
  for (const turn of WAYS) {
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const [x, z] = [away.x * c - away.y * s, away.x * s + away.y * c];
    const costs = (1 + (LONGER * Math.abs(turn)) / 1.4) * (side && x * side.x + z * side.y < -0.05 ? BACK : 1);
    let k = 0;
    // once it is out of one of them it never is in that one again farther on
    for (let again = true; again && k * costs < best; ) {
      again = false;
      for (const [m, t] of pairs)
        if (nearest(m, t, x * k, z * k) < m.r + t.r - FINE) {
          k = out(m, t, x, z, k);
          again = true;
        }
    }
    if (k * costs >= best) continue;
    best = k * costs;
    to.set(x, z).multiplyScalar(k);
  }
  if (to.length() > MOST) to.setLength(MOST);
  return to;
}

/** What one leaves between oneself and them, metres; the shortest way ahead one reckons with. */
const LEAVES = 0.04;
const LEAST = 0.12;
const spans: [number, number][] = [];

/**
 * One walks that way (a unit vector) and goes by them on one side, 1 or -1: how far aside one has to go to be clear of all
 * of their limbs, for each metre there is still to go before one is at the nearest of those in the way. 0: the way is free.
 */
export function slantRound(mine: readonly Limb[], theirs: readonly Limb[], gx: number, gz: number, side: number) {
  const { a: heart } = mine[0];
  const ahead = (v: THREE.Vector3) => (v.x - heart.x) * gx + (v.z - heart.z) * gz;
  const across = (v: THREE.Vector3) => side * ((v.z - heart.z) * gx - (v.x - heart.x) * gz);
  let [inner, outer, front] = [0, 0, 0];
  for (const { a, b, r } of mine) {
    inner = Math.min(inner, across(a) - r, across(b) - r);
    outer = Math.max(outer, across(a) + r, across(b) + r);
    front = Math.max(front, ahead(a) + r, ahead(b) + r);
  }
  spans.length = 0;
  let nearest = Infinity;
  for (const { a, b, r } of theirs) {
    if (Math.max(ahead(a), ahead(b)) + r < 0) continue;
    spans.push([Math.min(across(a), across(b)) - r, Math.max(across(a), across(b)) + r]);
    nearest = Math.min(nearest, ahead(a) - r, ahead(b) - r);
  }
  let shift = 0;
  for (let again = true; again; ) {
    again = false;
    for (const [from, to] of spans)
      if (from < shift + outer && to + LEAVES > shift + inner + 1e-4) {
        shift = to + LEAVES - inner;
        again = true;
      }
  }
  return shift / Math.max(nearest - front, LEAST);
}
