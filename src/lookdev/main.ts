// Erg import test / look-matching viewer (phase 1.7 and phase 2 of the plan).
// Loads the Blender-exported erg chunks, rebuilds the sand material in GLSL and
// frames the same cameras and lights as the Cycles lookdev renders, so the two
// can be compared side by side. URL: ?shot=aerial&light=arrakis[&orbit=1]
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Atmosphere, type LightPreset } from '../experience/lighting/Atmosphere';
import { ErgTerrain } from '../experience/world/ErgTerrain';
import { createSandMaterial, withPatch } from '../experience/world/SandMaterial';
import { Heightfield, type HeightfieldMeta } from '../experience/world/Heightfield';
import { WindSand, WIND_SAND_DESKTOP, WIND_SAND_MOBILE } from '../experience/particles/WindSand';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import '../styles/lookdev.css';

interface Layout {
  cameras: Record<string, { position: [number, number, number]; target: [number, number, number]; fov_deg: number }>;
  lights: Record<string, LightPreset>;
  textures: { masks: string; relief: string };
  terrain_manifest: string;
  hero_extent_m: number;
  wind_direction: [number, number, number];
  heightfield: HeightfieldMeta;
}

/** How hot the air is for each light: shimmer, boiling haze and mirage. */
const HEAT: Record<string, number> = { neutral: 0, hard: 1, warm: 0.55, backlight: 0.45, arrakis: 1 };

declare global {
  interface Window {
    __ARRAKIS_HEIGHT__?: (x: number, z: number) => number;
    __ARRAKIS_FRAME__?: (time: number, pos: number[], target: number[], fov?: number) => string;
    __ARRAKIS__?: {
      ready: boolean;
      frames: number;
      bytes: number;
      drawCalls: number;
      triangles: number;
      ms: number[];
      heightError?: { mean: number; max: number; samples: number };
    };
  }
}

const params = new URLSearchParams(location.search);
const shot = params.get('shot') ?? 'aerial';
const lightName = params.get('light') ?? 'arrakis';
// ?capture=1: no animation loop; frames are rendered on demand at an exact
// time and camera pose (offline video, deterministic, independent of fps)
const capture = params.get('capture') === '1';
const stats: NonNullable<Window["__ARRAKIS__"]> = { ready: false, frames: 0, bytes: 0, drawCalls: 0, triangles: 0, ms: [] };
window.__ARRAKIS__ = stats;

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const status = document.querySelector<HTMLElement>('#status')!;

function fail(msg: string) {
  status.textContent = msg;
  status.classList.add('error');
}

async function main() {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: capture, // frame grabs for offline video
    });
  } catch {
    fail('WebGL is not available on this device.');
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCFSoft was removed in r18x
  if (params.get('shadows') === '0') renderer.shadowMap.enabled = false;

  const base = import.meta.env.BASE_URL + 'assets';
  const layout: Layout = await (await fetch(`${base}/environments/erg_layout.json`)).json();
  const cam = layout.cameras[shot] ?? layout.cameras.aerial;
  const light = layout.lights[lightName] ?? layout.lights.arrakis;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(cam.fov_deg, window.innerWidth / window.innerHeight, 0.5, 90000);
  camera.position.set(...cam.position);
  camera.lookAt(new THREE.Vector3(...cam.target));

  const texLoader = new THREE.TextureLoader();
  const [masks, relief] = await Promise.all([
    texLoader.loadAsync(`${base.replace(/assets$/, '')}${layout.textures.masks}`),
    texLoader.loadAsync(`${base.replace(/assets$/, '')}${layout.textures.relief}`),
  ]);
  for (const t of [masks, relief]) {
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    t.flipY = true;
  }
  const sand = createSandMaterial(masks, relief);
  const atmosphere = new Atmosphere(scene, camera, 2048);
  atmosphere.csm.setupMaterial(sand.material);
  withPatch(sand.material, sand.patch);
  atmosphere.apply(light, renderer);
  sand.uniforms.uHazeColor.value.setRGB(...light.haze_color);
  sand.uniforms.uVisibility.value = light.visibility_m;

  const heat = Number(params.get('heat') ?? HEAT[lightName] ?? 0.7);
  const mirage = light.sky ? new THREE.Color().setRGB(...light.sky.horizon) : new THREE.Color(0.9, 0.82, 0.7);
  sand.uniforms.uHeat.value = heat;
  if (params.get('detail')) sand.uniforms.uDetail.value = Number(params.get('detail'));
  sand.uniforms.uMirageColor.value.copy(mirage).multiplyScalar(1.04);

  // far field (32 km) and horizon ring (140 km): same sand, no hero masks
  const flat = (r: number, g: number, b: number, a: number) => {
    const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1);
    t.needsUpdate = true;
    return t;
  };
  const farSand = createSandMaterial(flat(255, 0, 0, 0), flat(40, 30, 20, 255));
  atmosphere.csm.setupMaterial(farSand.material);
  withPatch(farSand.material, farSand.patch);
  farSand.uniforms.uHazeColor.value.copy(sand.uniforms.uHazeColor.value);
  farSand.uniforms.uVisibility.value = light.visibility_m;
  farSand.uniforms.uHeat.value = heat;
  farSand.uniforms.uHeroClip.value = layout.hero_extent_m / 2 - 8;
  farSand.uniforms.uMirageColor.value.copy(sand.uniforms.uMirageColor.value);
  const gltfLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const far = await Promise.all(
    ['erg_far', 'erg_horizon'].map(async (name) => {
      const buf = await (await fetch(`${base}/models/erg/${name}.glb`)).arrayBuffer();
      stats.bytes += buf.byteLength;
      const gltf = await gltfLoader.parseAsync(buf, '');
      gltf.scene.name = name;
      gltf.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.material = farSand.material;
          m.receiveShadow = name === 'erg_far';
          m.frustumCulled = false;
        }
      });
      return gltf.scene;
    }),
  );
  scene.add(...far);

  const terrain = new ErgTerrain(`${base}/models/erg`, sand.material);
  await terrain.init();
  scene.add(terrain.group);

  // wind-blown sand on the heightfield
  const heights = await Heightfield.load(
    `${base.replace(/assets$/, '')}${layout.heightfield.file}`,
    layout.heightfield,
    layout.hero_extent_m,
  );
  const mobile = Math.min(window.innerWidth, window.innerHeight) < 600;
  const wd = layout.wind_direction;
  const wind = new WindSand(heights, mobile ? WIND_SAND_MOBILE : WIND_SAND_DESKTOP, new THREE.Vector2(wd[0], wd[2]));
  wind.uniforms.uWindSpeed.value = Number(params.get('wind') ?? 9);
  wind.uniforms.uHazeColor.value.setRGB(...light.haze_color);
  wind.uniforms.uVisibility.value = light.visibility_m;
  if (params.get('wind') !== '0') scene.add(wind.group);
  const sunDir = new THREE.Vector3(...light.sun_direction).normalize();
  const sunColor = new THREE.Color().setRGB(...light.sun_color);
  status.textContent = 'Streaming the erg…';
  await terrain.stream(camera.position, 2600, (d, t) => (status.textContent = `Streaming the erg · ${d}/${t}`));
  stats.bytes += terrain.bytesLoaded + heights.data.byteLength / 2;
  stats.heightError = checkHeights(terrain.group, heights, camera.position);
  status.textContent = `${shot} · ${lightName}`;

  let controls: OrbitControls | null = null;
  if (params.get('orbit')) {
    controls = new OrbitControls(camera, canvas);
    controls.target.set(...cam.target);
    controls.update();
  }

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    atmosphere.csm.updateFrustums();
  });

  const renderAt = (time: number) => {
    sand.uniforms.uTime.value = farSand.uniforms.uTime.value = time;
    camera.updateMatrixWorld();
    wind.update(time, camera, renderer.domElement.height, sunDir, sunColor);
    atmosphere.update();
    renderer.render(scene, camera);
  };
  if (capture) {
    window.__ARRAKIS_HEIGHT__ = (x, z) => heights.heightAt(x, z);
    window.__ARRAKIS_FRAME__ = (time, pos, target, fov) => {
      camera.position.set(pos[0], pos[1], pos[2]);
      camera.lookAt(target[0], target[1], target[2]);
      if (fov) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
        atmosphere.csm.updateFrustums();
      }
      renderAt(time);
      return canvas.toDataURL('image/jpeg', 0.93);
    };
    renderAt(0);
    stats.ready = true;
    return;
  }

  // ?time=12.5 freezes the clock (repeatable screenshots)
  const frozen = params.get('time');
  const t0 = performance.now();
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const time = frozen !== null ? Number(frozen) : (now - t0) / 1000;
    sand.uniforms.uTime.value = farSand.uniforms.uTime.value = time;
    wind.update(time, camera, renderer.domElement.height, sunDir, sunColor);
    stats.ms.push(now - last);
    if (stats.ms.length > 240) stats.ms.shift();
    last = now;
    controls?.update();
    camera.updateMatrixWorld();
    atmosphere.update();
    renderer.render(scene, camera);
    stats.frames++;
    stats.drawCalls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    if (stats.frames === 6) stats.ready = true;
  });
}

/** Heightfield vs the exported meshes (validates axes and row order). */
function checkHeights(group: THREE.Object3D, heights: Heightfield, around: THREE.Vector3) {
  group.updateMatrixWorld(true);
  const ray = new THREE.Raycaster();
  let sum = 0;
  let max = 0;
  let n = 0;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const r = 150 + (i % 6) * 220;
    const x = around.x + Math.cos(a) * r;
    const z = around.z + Math.sin(a) * r;
    if (Math.abs(x) > 4000 || Math.abs(z) > 4000) continue;
    ray.set(new THREE.Vector3(x, 2000, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObject(group, true)[0];
    if (!hit) continue;
    const e = Math.abs(hit.point.y - heights.heightAt(x, z));
    sum += e;
    max = Math.max(max, e);
    n++;
  }
  return { mean: n ? sum / n : NaN, max, samples: n };
}

main().catch((e) => {
  console.error(e);
  fail(String(e));
});
