/**
 * The three arms one carries on foot in Ocrane, in a Three.js scene: an example for whoever puts them in the game.
 *
 *   const breaker = await loadArm('breaker.glb', new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));    // or needle, rattle
 *   const mine = breaker.spawn();                                  // as many as one likes: they share the shapes and the pictures
 *   scene.add(mine.root);
 *   mine.put(matrix);                                              // where it is: the matrix of Bearing.ts
 *   mine.see(metres);                                              // how far the eye is: which of its two sizes is drawn
 *   mine.move(dt, { since, shots, charge, heat, pressed, loading, store, gone, bolt, lid, spin });      // every frame, see below
 *   mine.muzzle(target);                                           // where its shots leave it, in the world
 *
 * Its parts (body store bolt trigger spin lid) are nodes with the names and the axes of src/experience/arms/Arm.ts: metres from the middle of the right hand, x to
 * its left, y up, z to the muzzle. The hands, the sights, the muzzle, the drum, the lever and the lid are where the game has them: its matrices move them as they are.
 *
 * Its matters: `<name>` (all that does not burn; its emissive picture is what the ember throws on it), `<name>_ember` (the fire in it), `<name>_cell` (the windows on the rounds that are left), `<name>_glass` (the
 * sight one looks through: the Breaker alone). They carry two numbers:
 *   _hot     on the first: how much the metal there glows once it has shot too much, 0..1
 *   _share   on the last: the window goes out when fewer rounds than that share are left; past 1: millimetres along the arm, where the light runs at each shot.
 */
import { Group, MathUtils, Matrix4, Vector3 } from 'three';

const { smoothstep } = MathUtils, M = new Matrix4();
const PLAIN = 9;                                              // metres: from there on the lighter size is enough
const CALMS = { breaker: 13, needle: 2.6, rattle: 16 };       // how soon the ember calms down after a shot, per second
const RUNS = 9, OPENS = 1.5;                                  // how fast the light runs along the needle, metres per second; how far the lid opens, radians

export async function loadArm(url, loader) {
  const { scene } = await loader.loadAsync(url);
  const root = ['breaker', 'needle', 'rattle'].map((n) => scene.getObjectByName(n)).find(Boolean);
  root.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = !o.material.transparent; });
  return { info: root.userData, spawn: () => new Arm(root) };
}

/** The matter as the file has it, and the few lines that make it live. */
function alive(material, beat, heat) {
  const m = material.clone(), kind = m.name.endsWith('_ember') ? 'ember' : m.name.endsWith('_cell') ? 'cell' : 'solid';
  m.customProgramCacheKey = () => `arm-${kind}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uBeat: beat, uHeat: heat });
    const has = kind === 'ember' ? null : kind === 'cell' ? '_share' : '_hot';
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${has ? `attribute float ${has}; varying float vTold;` : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${has ? `vTold = ${has};` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
uniform vec4 uBeat;            // how much ember is left, 0..1; where the light runs, millimetres; a clock, seconds; how it jumps at a shot, 0..1
uniform float uHeat;           // 0..1: how hot the last shots left it
${has ? 'varying float vTold;' : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${{
        ember: `  float slow = 0.5 + 0.25 * sin(1.7 * uBeat.z + 60.0 * vEmissiveMapUv.x) + 0.25 * sin(2.9 * uBeat.z + 47.0 * vEmissiveMapUv.y);
  totalEmissiveRadiance *= (0.25 + 0.75 * uBeat.x) * (0.8 + 0.4 * slow) + 1.1 * uBeat.w + 0.6 * uHeat * uHeat;`,
        cell: `  float d = vTold - uBeat.y;
  float lit = vTold > 1.0 ? 0.25 + 0.75 * uBeat.x + 2.2 * exp(-d * d / 5000.0) + (d < 0.0 ? 0.9 * uBeat.w : 0.0) : 0.006 + smoothstep(-0.03, 0.03, uBeat.x - vTold + 0.03) * (1.0 + 0.5 * uBeat.w);
  totalEmissiveRadiance *= 0.55 * lit;      // Blender softens their edges before it sets the tones, which leaves them more orange than a browser does`,
        solid: '  totalEmissiveRadiance = totalEmissiveRadiance * ((0.25 + 0.75 * uBeat.x) + 1.2 * uBeat.w + 0.6 * uHeat * uHeat) + vec3(1.0, 0.11, 0.01) * 3.0 * vTold * vTold * pow(uHeat, 4.0);',
      }[kind]}`);
  };
  return m;
}

class Arm {
  constructor(model) {
    this.info = model.userData;
    this.kind = this.info.name;
    this.root = new Group();
    this.root.matrixAutoUpdate = false;
    this.figure = model.clone(true);
    this.root.add(this.figure);
    this.beat = { value: { x: 1, y: -9e3, z: 0, w: 0, isVector4: true } };
    this.heat = { value: 0 };
    this.parts = {};
    this.sizes = { near: [], far: [] };
    const own = new Map();
    for (const part of this.figure.children) {
      this.parts[part.name] = part;
      part.matrixAutoUpdate = false;
      for (const size of part.children) {
        this.sizes[size.name.endsWith('_near') ? 'near' : 'far'].push(size);
        size.traverse((o) => {
          if (!o.isMesh) return;
          o.frustumCulled = false;
          if (o.material.transparent) return;
          if (!own.has(o.material)) own.set(o.material, alive(o.material, this.beat, this.heat));
          o.material = own.get(o.material);
        });
      }
    }
    this.materials = [...own.values()];
    this.turned = this.given = 0;
    this.see(0);
  }

  see(away) {
    const size = this.sizes.near.length && away < PLAIN ? 'near' : 'far';
    for (const [name, list] of Object.entries(this.sizes)) for (const o of list) o.visible = name === size;
  }

  put(matrix) {
    this.root.matrix.copy(matrix);
    this.root.updateMatrixWorld(true);
  }

  /**
   * since: seconds since its last shot; shots: how many so far; charge: how much of its rounds is left, 0..1; heat: 0..1; pressed: a finger is on its trigger; loading: 0..1 or null.
   * store (Vector3), gone: how far what holds the rounds was taken out, it is not there: Bearing.ts. bolt, lid, spin: how far through loading, `along(LOADING[kind].bolt, t)` …
   */
  move(dt, { since = 99, shots = 0, charge = 1, heat = 0, pressed = false, loading = null, store = null, gone = false, bolt = 0, lid = 0, spin = 0 }) {
    const { kind, info, parts, beat: { value: beat } } = this, part = (n) => parts[n].matrix.identity();
    this.heat.value = heat;
    const wakes = loading === null ? 0 : smoothstep(loading, 0.82, 0.88) * (1 - smoothstep(loading, 0.9, 1));
    beat.x += (charge - beat.x) * (loading !== null && loading < 0.8 ? 1 : 1 - Math.exp(-14 * dt));
    beat.w = Math.max(Math.exp(-CALMS[kind] * since), 0.8 * wakes);
    beat.z += dt;
    beat.y = kind === 'needle' ? Math.min(200 + 1e3 * RUNS * (loading !== null && loading > 0.86 ? (loading - 0.86) * 0.98 : since), 9e3) : -9e3;

    if (kind === 'breaker') part('bolt').setPosition(0, 0, -0.034 * Math.max(bolt, 1 - smoothstep(since, 0.012, 0.06)));
    else if (kind === 'rattle') part('bolt').makeTranslation(0, 0.088, -0.06).multiply(M.makeRotationX(-0.22 * Math.max(bolt, 1 - smoothstep(since, 0.01, 0.05)))).multiply(M.makeTranslation(0, -0.088, 0.06));
    else part('bolt').makeTranslation(0, 0.078, -0.046 * Math.max(bolt - 1, 0)).multiply(M.makeRotationZ(-0.95 * Math.min(bolt, 1))).multiply(M.makeTranslation(0, -0.078, 0));

    const held = part('store');
    parts.store.visible = !gone;
    if (kind === 'rattle') {
      const goal = shots + spin;
      this.turned += (goal - this.turned) * (Math.abs(goal - this.turned) > 20 ? 1 : 1 - Math.exp(-32 * dt));
      if (loading !== null) this.given = spin; else if (this.given) { this.turned -= Math.round(this.given); this.given = 0; }      // what the hand gave it is over
      about(held, info.wheel, (this.turned * Math.PI) / 6);
      part('spin').makeTranslation(0, info.bore, 0).multiply(M.makeRotationZ((this.turned * Math.PI) / 3)).multiply(M.makeTranslation(0, -info.bore, 0));
      about(part('lid'), info.hinge, OPENS * lid);
    }
    if (store) held.premultiply(M.makeTranslation(store.x, store.y, store.z));
    part('trigger').makeTranslation(0, 0, pressed ? -0.006 : 0);
    this.root.updateMatrixWorld(true);
  }

  muzzle(target = new Vector3()) {
    return target.set(...this.info.muzzle).applyMatrix4(this.root.matrixWorld);
  }

  dispose() {
    this.materials.forEach((m) => m.dispose());
    this.root.removeFromParent();
  }
}
/** Turned about something that lies across the arm there, metres: ahead, up. */
const about = (m, [z, y], turn) => m.makeTranslation(0, y, z).multiply(M.makeRotationX(turn)).multiply(M.makeTranslation(0, -y, -z));
