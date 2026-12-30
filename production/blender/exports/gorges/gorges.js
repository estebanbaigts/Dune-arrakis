/**
 * The Twin Walls in a Three.js scene: an example for whoever puts them in the game. It is not used by Blender, nor by any other file here.
 *
 *   const gorges = await loadGorges('gorges.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), renderer, { cliff, skin, strata, beds, falls, air, phone });
 *   scene.add(gorges.root);
 *   gorges.light({ sun, sunE, sky });       // as for the Rampart of the north: before the first picture, and each time the light of the place changes
 *   gorges.update(camera, dt);              // every frame: the sizes that are drawn, and the sand that falls (dt: seconds)
 *   const walk = await loadWalk('gorges_walk', gorges);
 *
 * The stone, its light and its shadows are those of the Rampart (../rampart/rampart.js): the same loader, told what this place needs. cliff: ../rampart/cliff.webp;
 * strata, beds: `gorges_strata.png`, `gorges_beds.png`; falls: what `gorges_falls.json` holds. More in docs/ETAT_3D.md, "Les Murs jumeaux, pour le code".
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { loadRampart, loadWalk } from '../rampart/rampart.js';

export { loadWalk };

const A = (20 * Math.PI) / 180, LEVEL = 34;
/** From metres across the crack (its right side for whoever comes from the open desert), along it, and up from the sand, to the axes of the game. */
export const placed = (u, v, h = 0) => [-(u * Math.cos(A) + v * Math.sin(A)), h + LEVEL, v * Math.cos(A) - u * Math.sin(A)];
const corners = (u, v, low, high) => Array.from({ length: 8 }, (_, i) => placed(i & 1 ? u : -u, i & 2 ? v : -v, i & 4 ? high : low));
const PLACE = {
  reach: { computer: { crack: 420, flanks: 1300, whole: 5200 }, phone: { crack: 130, flanks: 500, whole: 2800 } },
  stray: { computer: { crack: 8, flanks: 13 }, phone: { crack: 22, flanks: 38 } }, coarse: 'flanks',
  near: corners(430, 2640, -30, 1080), far: corners(2500, 3500, -30, 1180), extent: [[-2600, 0, -3500], [2600, LEVEL + 1180, 3500]],
};

const LIT = (air, sunMap) => /* glsl */ `
precision highp float;
${air.pars}
${sunMap}
uniform vec3 uSunAt, uSunLight; uniform sampler2D uNoise_; uniform float uTime;
vec3 skyOn(vec3 n) { return ${air.sky}; }
vec3 toEye_(vec3 light, vec3 world) { return ${air.through}; }
float dunesSun(vec3 world) { return ${air.sun ?? '1.0'}; }
/** Grains in the air: they send the sun on towards whoever looks at it through them. */
vec3 grains(vec3 world, float open) {
  vec3 to = normalize(world - cameraPosition); float on = max(dot(to, uSunAt), 0.0), sun = uSunAt.y > 0.0 ? rampartSun(world, uSunAt) * dunesSun(world) : 0.0;
  return toEye_(vec3(0.80, 0.60, 0.40) / 3.14159 * (uSunLight * sun * (0.55 + 1.5 * on * on * on * on) + 1.25 * open * vec3(1.0, 0.74, 0.50) * skyOn(vec3(0.0, 1.0, 0.0)) + uSunLight * 0.030 * max(uSunAt.y, 0.0)), world);
}`;
/** The sand that pours over the lip: thin sheets whose streaks run down, and what rises where it lands. */
function pouring(told, stone, air, phone) {
  const uniforms = { ...stone.U, uTime: { value: 0 } }, group = new Group(), lit = LIT({ pars: 'uniform vec3 uPlainSky;', sky: 'uPlainSky', through: 'light', ...air }, stone.sunMap.glsl);
  const sheets = new BufferGeometry();
  sheets.setAttribute('position', new BufferAttribute(new Float32Array(told.points), 3)); sheets.setAttribute('told', new BufferAttribute(new Float32Array(told.told), 4)); sheets.setIndex(told.index);
  const falling = new Mesh(sheets, new ShaderMaterial({ uniforms, side: DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 told; varying vec4 vTold; varying vec3 vAt; uniform float uTime;
      void main() { vTold = told; vec3 p = position; p.xz += 0.012 * told.y * vec2(sin(uTime * 0.31 + told.y * 0.013 + told.x * 0.01), cos(uTime * 0.23 + told.y * 0.017)); vAt = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `${lit}
      varying vec4 vTold; varying vec3 vAt;
      float streaks(float across, float down, float speed, float seed) { return texture(uNoise_, vec2(vTold.x / across + seed, (uTime * speed - vTold.y) / down) / 8.0).r; }
      void main() {
        float a = 0.82 * mix(0.04, 1.0, smoothstep(0.32, 0.60, streaks(1.4, 30.0, 17.0, 0.0))) * mix(0.6, 1.0, smoothstep(0.30, 0.66, streaks(0.26, 6.0, 21.0, 3.1))) * mix(0.35, 1.0, smoothstep(0.28, 0.58, streaks(6.0, 80.0, 13.0, 5.7)));
        a *= vTold.w * smoothstep(1.0, 0.2, abs(vTold.z)) * smoothstep(1.0, 9.0, distance(vAt, cameraPosition)) * mix(1.0, 0.5, smoothstep(250.0, 1300.0, distance(vAt, cameraPosition)));      // far away the streaks melt together
        if (a < 0.004) discard;
        gl_FragColor = vec4(clamp(grains(vAt, 0.5), 0.0, 6e4), a);
      }` }));
  // what rises: puffs that grow, and go with the wind towards the other wall
  const each = phone ? 6 : 12, puffs = new InstancedBufferGeometry(), own = new Float32Array(4 * each * told.foot.length), from = new Float32Array(3 * each * told.foot.length);
  puffs.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); puffs.setIndex([0, 1, 2, 0, 2, 3]);
  told.foot.forEach((p, k) => { for (let i = 0; i < each; i++) { const n = k * each + i, r = (s) => { const v = Math.sin(n * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }; from.set(p, 3 * n); own.set([(i + r(1)) / each, r(2), r(3), r(4)], 4 * n); } });
  puffs.setAttribute('foot', new InstancedBufferAttribute(from, 3)); puffs.setAttribute('own', new InstancedBufferAttribute(own, 4)); puffs.instanceCount = each * told.foot.length;
  const [wx, , wz] = placed(-1, 0), dust = new Mesh(puffs, new ShaderMaterial({ uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec3 foot; attribute vec4 own; varying vec2 vQ; varying vec4 vOwn; varying vec3 vAt; varying float vLife; uniform float uTime;
      void main() {
        float life = fract(own.x + uTime / 9.0), big = 5.0 + 17.0 * sqrt(life);
        vec3 c = foot + vec3(${wx.toFixed(4)}, 0.0, ${wz.toFixed(4)}) * (4.0 + 34.0 * life * (0.6 + own.y)) + vec3(own.z - 0.5, 0.0, own.w - 0.5) * 12.0; c.y += 2.0 + 13.0 * life * own.w - 16.0 * life * (0.6 + own.y) * 0.55;
        vec3 right = vec3(viewMatrix[0].x, viewMatrix[1].x, viewMatrix[2].x), up = vec3(viewMatrix[0].y, viewMatrix[1].y, viewMatrix[2].y);
        vQ = position.xy; vOwn = own; vLife = life; vAt = c + (right * position.x + up * position.y * 0.7) * big; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.0);
      }`,
    fragmentShader: `${lit}
      varying vec2 vQ; varying vec4 vOwn; varying vec3 vAt; varying float vLife;
      void main() {
        float n = texture(uNoise_, vQ * 0.09 + vOwn.yz + vec2(0.0, vLife * 0.05)).g * 0.65 + texture(uNoise_, vQ * 0.31 + vOwn.zw).b * 0.35, a = smoothstep(1.0, 0.15, length(vQ) + 1.1 * (0.5 - n) * 1.6);
        a *= 0.30 * smoothstep(0.0, 0.12, vLife) * pow(1.0 - vLife, 1.3) * smoothstep(3.0, 30.0, distance(vAt, cameraPosition));
        if (a < 0.004) discard;
        gl_FragColor = vec4(clamp(grains(vAt, 0.5), 0.0, 6e4), a);
      }` }));
  for (const o of [falling, dust]) { o.frustumCulled = false; group.add(o); }
  falling.renderOrder = 2; dust.renderOrder = 3;
  return { group, uniforms };
}

export async function loadGorges(url, loader, renderer, { falls, ...with_ }) {
  const stone = await loadRampart(url, loader, renderer, { bedsFrom: [-300, 1600], place: PLACE, ...with_ }), sand = pouring(falls, stone, with_.air ?? {}, with_.phone);
  stone.root.add(sand.group);
  const { update } = stone, eye = new Vector3();
  stone.update = (camera, dt = 0) => { update.call(stone, camera); sand.uniforms.uTime.value += dt; sand.group.visible = camera.getWorldPosition(eye).length() < 9000; };
  return stone;
}
