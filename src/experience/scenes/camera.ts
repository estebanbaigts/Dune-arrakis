import * as THREE from 'three';
import { smooth } from '../animation/track';

const DEG = Math.PI / 180;

/** Vertical angle of the picture, degrees. Same framing as Blender: the lens covers the longer side of the picture. */
export function angle(aspect: number, lens: number) {
  return (2 * Math.atan(18 / lens / Math.max(aspect, 1))) / DEG;
}

/** 0 a tall picture .. 1 a wide one: the words stand under what one looks at, or beside it. */
export const wideness = (aspect: number) => smooth(0.85, 1.25, aspect);

/** Degrees: azimuth from the north through the east, height above the horizon. */
export function orient(camera: THREE.PerspectiveCamera, azimuth: number, pitch: number) {
  camera.rotation.set(pitch * DEG, -azimuth * DEG, 0, 'YXZ');
}

/** Where to look, degrees, for a point to stand at (across, down) in the picture: 0..1 from its top left corner. */
export function lay(from: THREE.Vector3, to: THREE.Vector3, across: number, down: number, fov: number, aspect: number) {
  const tall = Math.tan((fov * DEG) / 2);
  const [x, y, z] = [to.x - from.x, to.y - from.y, to.z - from.z];
  return {
    azimuth: (Math.atan2(x, -z) - Math.atan((2 * across - 1) * tall * aspect)) / DEG,
    pitch: (Math.atan2(y, Math.hypot(x, z)) + Math.atan((2 * down - 1) * tall)) / DEG,
  };
}
