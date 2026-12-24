/**
 * The sandworm in a Three.js scene: an example for whoever puts it in the site. It is not used by Blender, nor by any other file here.
 *
 *   const worm = await loadSandworm('sandworm.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
 *   scene.add(worm.root);      // already in the middle of its arena, in the axes of the site
 *   worm.play('Breach');       // it comes out, then sways by itself; 'Withdraw' sends it back
 *   worm.update(seconds);      // every frame, with the time since the one before
 *   worm.mouth = 0.4;          // 0 shut, 1 wide open; null gives it back to its movements
 *
 * Tried with three 0.188. The two pieces of shader are explained in docs/MATERIALS.md, "Sandworm".
 */
import { AnimationMixer, LoopOnce, LoopRepeat, ShaderChunk } from 'three';

const PLACE = [-1400, 8.29, -2150], TURN = (-56 * Math.PI) / 180;

/** What is left of the sun behind the ring in front, and in the hollows of the relief. `to`: towards the sun, in the space of the view. */
const SUN_LEFT = /* glsl */ `
float sunLeft(vec3 to) {
  vec4 o = texture2D(aoMap, vAoMapUv);
  float n = dot(normalize(vNormal), to), ahead = -dot(normalize(vBitangent), to), h = o.b / max(1.0 - o.b, 0.05);
  float ring = smoothstep(-0.03, 0.06, n - h * max(ahead, 0.0));
  return ring * mix(1.0, clamp(n + 2.0 * o.r * o.r - 1.0, 0.0, 1.0), 0.8);
}`;

/** Sand lies on whatever looks up, now that the worm stands as it does. */
const SAND = /* glsl */ `
float keeps = texture2D(map, vMapUv).a * 1.5 - 0.5;
float up = normalize((vec4(normal, 0.0) * viewMatrix).xyz).y;
float lies = clamp((keeps + up - 0.25) / 0.73, 0.0, 1.0), there = clamp((keeps - 0.25) / 0.73, 0.0, 1.0);
float film = 0.29 * clamp(up, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.43, 0.26), 0.95 * max(max(lies - there, 0.0) / max(1.0 - 0.95 * there, 0.05), film));
roughnessFactor = mix(roughnessFactor, 0.95, lies);`;

function dress(hide) {
  const light = 'getDirectionalLightInfo( directionalLight, directLight );';
  hide.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', `${SUN_LEFT}\nvoid main() {`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${SAND}`)
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(light, `${light}\ndirectLight.color *= sunLeft( directLight.direction );`));
  };
  hide.customProgramCacheKey = () => 'sandworm hide';
}

export async function loadSandworm(url, loader) {
  const { scene: root, animations } = await loader.loadAsync(url);
  root.position.set(...PLACE);
  root.rotation.y = TURN;
  const mouths = [], dressed = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false; // it goes far out of the box measured at rest
    o.castShadow = o.receiveShadow = true;
    if (o.name.startsWith('Worm_Tail')) o.visible = false; // under the sand in all three movements
    if (o.morphTargetInfluences) mouths.push(o);
    if (o.material.map && !dressed.has(o.material)) dress(o.material), dressed.add(o.material); // the crystal needs nothing
  });

  const mixer = new AnimationMixer(root);
  const clips = Object.fromEntries(animations.map((a) => [a.name, mixer.clipAction(a)]));
  for (const [name, clip] of Object.entries(clips)) {
    clip.setLoop(name === 'Sway' ? LoopRepeat : LoopOnce, Infinity);
    clip.clampWhenFinished = true;
  }
  let now = null;
  const worm = {
    root,
    mouth: null,
    /** 'Breach' 19 s, 'Sway' 11.4 s, starts where Breach ends, 'Withdraw' 14 s. fade: seconds to go from one to the other. */
    play(name, fade = name === 'Breach' ? 0 : 0.8) {
      const next = clips[name];
      next.reset().play();
      if (now && now !== next) fade ? next.crossFadeFrom(now, fade, false) : now.stop();
      now = next;
    },
    update(seconds) {
      mixer.update(seconds);
      if (worm.mouth === null) return;
      const g = worm.mouth, half = g > 0.5 ? 2 - 2 * g : 2 * g, shut = Math.max(0, 1 - 2 * g);
      for (const m of mouths) (m.morphTargetInfluences[0] = half), (m.morphTargetInfluences[1] = shut);
    },
  };
  mixer.addEventListener('finished', ({ action }) => action === clips.Breach && worm.play('Sway'));
  return worm;
}
