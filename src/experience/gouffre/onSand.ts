import * as THREE from 'three';

/** What the sand must know of it: its shadow, and that of the dust. There from the first picture, long before it is there. */
export const gouffreOnSand = () => ({
  uGouffreShadow: { value: null as THREE.Texture | null },
  uGouffreMatrix: { value: new THREE.Matrix4() },
  uGouffreSoft: { value: new THREE.Vector4() },
  /** the middle of what is out, and how far around it that reaches; nothing is out: 0 */
  uGouffreAt: { value: new THREE.Vector4() },
  uCloud: { value: new THREE.Vector4() },
  uCloudMore: { value: new THREE.Vector2(1, 0) },
});
