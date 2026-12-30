import * as THREE from 'three';
import type { Info } from '../craft/Make';
import type { Land } from '../world/Land';

/** The soles are this deep in the sand, metres. */
export const SUNK = 0.045;
/** It lies along the slope of so much sand around its feet, metres: aside, ahead and behind. A ripple under one of them does not tilt it: that leg bends. */
const AROUND = { aside: 1.9, along: 2.4 } as const;
const UP = new THREE.Vector3(0, 1, 0);

/** The sand it stands on, at the height of its soles: axes of the craft. */
export function soles({ marks: { sole_L: [, y, z] } }: Info) {
  return [-1, 1].flatMap((a) => [-1, 0, 1].map((b) => new THREE.Vector3(a * AROUND.aside, y, z + b * AROUND.along)));
}

/**
 * How the craft stands at x, z with its nose towards `yaw` (radians, 0: south,
 * a quarter turn: east): lying along the slope under its feet, as in Blender
 * (production/blender/scripts/lib/thopter_desert.py, stand). `from`: how high it is.
 */
export function stand(feet: THREE.Vector3[], land: Land, x: number, z: number, yaw: number, place: THREE.Vector3, turn: THREE.Quaternion, from?: number) {
  const heading = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
  const n = new THREE.Vector3();
  const w = new THREE.Vector3();
  turn.copy(heading);
  let lift = 0;
  for (let k = 0; k < 3; k++) {
    // the plane through the ground under each foot
    const s = { x: 0, z: 0, h: 0, xx: 0, xz: 0, zz: 0, xh: 0, zh: 0 };
    lift = 0;
    for (const f of feet) {
      w.copy(f).applyQuaternion(turn);
      const h = land.height(x + w.x, z + w.z, from);
      s.x += w.x; s.z += w.z; s.h += h;
      s.xx += w.x * w.x; s.xz += w.x * w.z; s.zz += w.z * w.z;
      s.xh += w.x * h; s.zh += w.z * h;
      lift += h - w.y;
    }
    const m = feet.length;
    const [xx, xz, zz] = [s.xx - (s.x * s.x) / m, s.xz - (s.x * s.z) / m, s.zz - (s.z * s.z) / m];
    const [xh, zh] = [s.xh - (s.x * s.h) / m, s.zh - (s.z * s.h) / m];
    const d = xx * zz - xz * xz;
    n.set(-(xh * zz - zh * xz) / d, 1, -(zh * xx - xh * xz) / d).normalize();
    turn.setFromUnitVectors(UP, n).multiply(heading);
  }
  lift = 0;
  for (const f of feet) {
    w.copy(f).applyQuaternion(turn);
    lift += land.height(x + w.x, z + w.z, from) - w.y;
  }
  place.set(x, lift / feet.length - SUNK, z);
}
