/**
 * The Gouffre in a Three.js scene: an example for whoever puts it in the site. It is not used by Blender, nor by any other file here.
 *
 *   const gouffre = await loadGouffre('gouffre.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), 'grain.webp');
 *   scene.add(gouffre.root);        // already in the middle of its arena, in the axes of the site
 *   gouffre.play('Rise');           // it screws itself out of the sand, then watches by itself; 'Roar', 'Strike', 'Swallow', 'Sink'; 'Swim' under the sand
 *   gouffre.update(seconds);        // every frame, with the time since the one before
 *
 * Its ahead is +z, its left +x, up +y, metres; the origin is where the axis of its shell meets the plain. To strike someone, turn `root` towards them first.
 * Tried with three 0.188. What the shader does is explained in docs/MATERIALS.md, "Gouffre"; how the plain opens under it, in sand.js.
 */
import { AnimationMixer, LoopOnce, LoopRepeat, RepeatWrapping, ShaderChunk, TextureLoader, Vector2, Vector3 } from 'three';

const PLACE = [-1400, 8.29, -2150], TURN = (-116 * Math.PI) / 180;

/** What each matter does: how much sand lies on it, how many times the grain is repeated over its picture, how deep it is, whether it is nacre. */
const MATTERS = {
  Gouffre_Shell: { sand: 0.45, grain: [40, 38], deep: 0.5 },
  Gouffre_Arms: { sand: 0.4, grain: [9, 12], deep: 0.4 },
  Gouffre_Head: { sand: 0.35, grain: [26, 26], deep: 0.4 },
  Gouffre_Pearl: { sand: 0.25, grain: [30, 15], deep: 0.25, pearl: 1 },
  Gouffre_Horn: { sand: 0.3, grain: [8, 10], deep: 0.35 },
};

/** The grain of its matter close to; sand on whatever looks up, now that it stands as it does. */
const LIES = /* glsl */ `
float keeps = 2.0 * texture2D(map, vMapUv).a - 1.0;
float up = normalize((vec4(normal, 0.0) * viewMatrix).xyz).y;
float dust = uSand * clamp((up + keeps - 0.55) * 2.0, 0.0, 1.0);
diffuseColor.rgb = mix(diffuseColor.rgb * (0.55 + 0.9 * grain.b), vec3(0.50, 0.335, 0.19), dust);
roughnessFactor = mix(roughnessFactor, 0.95, dust);`;

/** Nacre: leaves as thin as a wave of light, whose colour turns with the eye. */
const PEARL = /* glsl */ `
{
  float waves = (2.9 + 0.7 * keeps) * sqrt(1.0 - 0.33 * (1.0 - pow2(saturate(dot(normal, normalize(vViewPosition))))));
  vec3 leaf = 0.5 + 0.5 * cos(6.2832 * (waves * vec3(0.85, 1.0, 1.2) + 0.5));
  material.specularColor = mix(material.specularColor, 0.05 + 0.07 * mix(vec3(0.5), leaf, 0.7), 1.0 - dust);
  material.specularColorBlended = material.specularColor;
}`;

/** How much of the sun is left here: none on a side that turns its back to it, whatever its small relief says, less in the hollows of this relief, none deep inside. to: towards the sun. */
const SUN = /* glsl */ `
float sunLeft(vec3 to, vec3 n) {
  float open = texture2D(aoMap, vAoMapUv).r;
  return smoothstep(-0.02, 0.42, dot(normalize(vNormal), to)) * smoothstep(0.03, 0.20, vColor.a) * mix(1.0, saturate(dot(n, to) + 2.0 * open * open - 1.0), 0.7);
}`;
const LIT = 'getDirectionalLightInfo( directionalLight, directLight );';

function dress(m, grain) {
  const { sand, grain: [a, b], deep, pearl } = MATTERS[m.name];
  const own = { uSand: { value: sand }, uGrain: { value: grain }, uTimes: { value: new Vector2(a, b) }, uDeep: { value: deep } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSand, uDeep; uniform vec2 uTimes; uniform sampler2D uGrain;')
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.rgb;') // the fourth number of the points is how much open air they see
      .replace('#include <normal_fragment_maps>', `vec3 grain = texture2D(uGrain, vMapUv * uTimes).rgb;
        vec3 mapN = texture2D(normalMap, vNormalMapUv).xyz * 2.0 - 1.0;
        mapN.xy = mapN.xy * normalScale + (grain.xy * 2.0 - 1.0) * uDeep;
        normal = normalize(tbn * mapN);${LIES}`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>${pearl ? PEARL : ''}`)
      .replace('#include <aomap_fragment>', AO)
      .replace('void main() {', `${SUN}\nvoid main() {`)
      .replace('#include <lights_fragment_begin>', ShaderChunk.lights_fragment_begin.replace(LIT, `${LIT} directLight.color *= sunLeft(directLight.direction, geometryNormal);`));
  };
  m.customProgramCacheKey = () => (pearl ? 'gouffre pearl' : 'gouffre');
}

/** As three does it, with what the points know of the open air as well as the picture. */
const AO = /* glsl */ `
float ambientOcclusion = texture2D(aoMap, vAoMapUv).r * vColor.a;
reflectedLight.indirectDiffuse *= computeMultiBounceOcclusion(ambientOcclusion, material.diffuseContribution);
reflectedLight.indirectSpecular *= computeMultiBounceOcclusion(computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), ambientOcclusion, material.roughness), material.specularColorBlended);`;

/** Seconds of each movement when its arms are all inside: they are not drawn. */
const INSIDE = { Rise: [0, 14.35], Sink: [4.4, 99], Swim: [0, 99] };

export async function loadGouffre(url, loader, grainUrl) {
  const [{ scene, animations }, grain] = await Promise.all([loader.loadAsync(url), new TextureLoader().loadAsync(grainUrl)]);
  grain.wrapS = grain.wrapT = RepeatWrapping;
  grain.anisotropy = 4;
  const root = scene.children[0], arms = [], meshes = {}; // its numbers are in root.userData: where its door, its mouth and its eyes are while it watches, when each arm falls, `sand` for sand.js
  root.removeFromParent();
  root.position.set(...PLACE);
  root.rotation.y = TURN;
  let skeleton = null;
  const dressed = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    meshes[o.name] = o;
    o.frustumCulled = false; // it goes far out of the box measured at rest
    o.castShadow = o.receiveShadow = true;
    if (o.isSkinnedMesh) skeleton ? (o.skeleton = skeleton) : (skeleton = o.skeleton); // the same bones for all: moved once
    if (MATTERS[o.material.name] && !dressed.has(o.material)) dress(o.material, grain), dressed.add(o.material);
  });
  if (meshes.Gouffre_Glass) meshes.Gouffre_Glass.castShadow = false;
  arms.push(meshes.Gouffre_Arms, meshes.Gouffre_Hooks);

  const mixer = new AnimationMixer(root);
  const clips = Object.fromEntries(animations.map((a) => [a.name, mixer.clipAction(a)]));
  for (const [name, clip] of Object.entries(clips)) {
    clip.setLoop(name === 'Watch' || name === 'Swim' ? LoopRepeat : LoopOnce, Infinity);
    clip.clampWhenFinished = true;
  }
  let now = null;
  const gouffre = {
    root,
    meshes,
    clips,
    held: root.getObjectByName('Held'), // what the arm in the middle carries to its mouth hangs from this, during Swallow
    get playing() {
      return now?.getClip().name ?? null;
    },
    get second() {
      return now?.time ?? 0;
    },
    /** Every movement but Rise and Swim starts and ends as Watch starts. fade: seconds to go from one to the other. */
    play(name, fade = name === 'Rise' || name === 'Swim' || !now ? 0 : 0.5) {
      const next = clips[name];
      next.reset().play();
      if (now && now !== next) fade ? next.crossFadeFrom(now, fade, false) : now.stop();
      now = next;
    },
    update(seconds) {
      mixer.update(seconds);
      const [a, b] = INSIDE[gouffre.playing] ?? [1, 0];
      for (const m of arms) m.visible = !(gouffre.second > a - 1e-3 && gouffre.second < b);
    },
  };
  mixer.addEventListener('finished', ({ action }) => action === now && now !== clips.Sink && gouffre.play('Watch', 0.4));
  return gouffre;
}

/**
 * A place on the back of its shell, in the axes of `root` while it watches: for whoever climbs it. One goes up as f goes down.
 * f: radians round the shell from its door, 0, to its point, -16 pi; q: radians round the tube, 0 straight out, PI / 2 on top of it, where one walks.
 */
export function onShell(f, q, out = new Vector3()) {
  const GROWS = Math.log(1.46) / (2 * Math.PI), k = Math.exp(GROWS * f), a = f - (81.6 * Math.PI) / 180, away = k * (33 + 25 * Math.cos(q)), high = k * (28 * Math.sin(q) - 136);
  const x = away * Math.cos(a), y = away * Math.sin(a), lean = (-11 * Math.PI) / 180, c = Math.cos(lean), s = Math.sin(lean);
  return out.set(y, -s * x + c * high + 166, c * x + s * high + 166 * Math.tan(lean)).multiplyScalar(10);
}
