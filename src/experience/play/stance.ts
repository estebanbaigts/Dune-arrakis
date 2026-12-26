import * as THREE from 'three';
import type { Rig } from '../craft/Rig';
import type { Land } from '../world/Land';

/** The soles are this deep in the sand, metres. */
export const SUNK = 0.045;
const UP = new THREE.Vector3(0, 1, 0);

/** Where the six feet touch the ground, under their ankle, their ball and their claws: axes of the craft. */
export function soles(rig: Rig) {
  return Object.values(rig.file.legs).flatMap((l) => l.joints.slice(3, 6).flatMap(([x, , z]) => [new THREE.Vector3(x, rig.file.ground, z), new THREE.Vector3(-x, rig.file.ground, z)]));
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
