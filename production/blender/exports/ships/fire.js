/**
 * What the ray and the Enclume of ships.js burn, shoot and blow away: an example, light on the graphics card.
 *
 *   const flames = new Flames(mine, 'jets'); ... flames.update(power, seconds);             // one for each mouth of fire; the Enclume has 'lift' and 'jets'
 *   const streaks = new Streaks(); scene.add(streaks.mesh);
 *   streaks.shot(at, way, { speed, long, wide, color });                                  // a round of the guns or of the turrets
 *   streaks.arc(from, to);                                                                // the lightning of the sting: call it every frame while mine.now.spark is 1
 *   streaks.update(dt, camera);
 *   blow(spray, x, z, ground, radius, force, dt);                                         // what an engine that pushes down lifts from the sand; spray: rides/spray.js
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, MathUtils, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three';

const Z = new Vector3(0, 0, 1), between = (a, b) => a + (b - a) * Math.random();
/** the mouths of each craft: what burns there, how long its flame is beside its width */
const LONG = { ray: { jets: 9 }, anvil: { jets: 3.4, lift: 3.8 } };

export class Flames {
  constructor(mine, what) {
    const { info, bones } = mine, list = [];
    if (info.name === 'ray') for (const s of [1, -1]) list.push({ at: [info.marks?.jet_L?.[1]], mark: bones[s > 0 ? 'jet_L' : 'jet_R'], way: [info.jet.way[0] * s, info.jet.way[1], info.jet.way[2]], wide: info.jet.wide * 0.86, high: info.jet.high * 0.80 });
    else for (const j of info.jets) if ((what === 'lift') === (j.way[1] < -0.5)) for (const s of j.twin ? [1, -1] : [1]) list.push({ at: [j.at[0] * s, j.at[1], j.at[2]], way: j.way, wide: j.radius * 0.72, high: j.radius * 0.72 });
    this.power = { value: 0 };
    this.time = { value: 0 };
    this.group = new Group();
    const g = new CylinderGeometry(1, 1, 1, 28, 18, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    this.matter = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uPower: this.power, uTime: this.time },
      vertexShader: /* glsl */ `
uniform float uPower, uTime; varying float vAlong, vEdge; varying vec2 vAround;
void main() {
  vAlong = position.z; vec3 p = position;
  float shake = 1.0 + 0.05 * sin(uTime * 61.0 + position.z * 9.0 + modelMatrix[3].x) + 0.04 * sin(uTime * 97.0);
  p.xy *= (1.0 - 0.62 * pow(p.z, 0.8)) * (0.80 + 0.20 * min(uPower, 1.0)); p.z *= (0.25 + 0.75 * uPower) * shake;
  vAround = vec2(atan(position.y, position.x), position.z);
  vec4 e = modelViewMatrix * vec4(p, 1.0);
  vEdge = abs(dot(normalize(normalMatrix * vec3(position.xy, 0.0)), normalize(e.xyz)));
  gl_Position = projectionMatrix * e;
}`,
      fragmentShader: /* glsl */ `
uniform float uPower, uTime; varying float vAlong, vEdge; varying vec2 vAround;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  float n = noise(vec2(vAround.x * 2.4, vAlong * 5.0 - uTime * 16.0)), core = pow(vEdge, 2.2), a = core * pow(1.0 - vAlong, 1.7) * smoothstep(0.0, 0.05, vAlong) * (0.55 + 0.9 * n);
  vec3 c = mix(vec3(1.0, 0.13, 0.02), vec3(1.0, 0.46, 0.14), core * (1.0 - vAlong) * (1.0 - vAlong));
  gl_FragColor = vec4(c * a * min(uPower, 1.4) * 1.1, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    for (const j of list) {
      const m = new Mesh(g, this.matter), way = new Vector3(...j.way);
      m.quaternion.copy(new Quaternion().setFromUnitVectors(Z, way));
      m.scale.set(j.wide, j.high, j.wide * LONG[info.name][what]);
      if (j.mark) m.position.copy(j.mark.position).add(bones.body.position).addScaledVector(way, -0.34); else m.position.set(...j.at).addScaledVector(way, -0.1 * j.wide);
      m.renderOrder = 6;
      this.group.add(m);
    }
    mine.model.add(this.group);
  }

  update(power, seconds) { this.power.value = power; this.time.value = seconds % 60; this.group.visible = power > 0.02; }

  dispose() { this.group.removeFromParent(); this.matter.dispose(); this.group.children[0]?.geometry.dispose(); }
}

/** Bright strokes that face the eye. */
export class Streaks {
  constructor(most = 260) {
    const g = new BufferGeometry(), v = most * 4, index = new Uint16Array(most * 6);
    this.most = most;
    this.at = new BufferAttribute(new Float32Array(v * 3), 3).setUsage(DynamicDrawUsage);
    this.tint = new BufferAttribute(new Float32Array(v * 4), 4).setUsage(DynamicDrawUsage);              // colour, across
    g.setAttribute('position', this.at).setAttribute('tint', this.tint);
    for (let i = 0; i < most; i++) index.set([0, 1, 2, 2, 1, 3].map((k) => 4 * i + k), 6 * i);
    g.setIndex(new BufferAttribute(index, 1));
    this.mesh = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'attribute vec4 tint; varying vec4 vT; void main() { vT = tint; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec4 vT; void main() { float a = 1.0 - abs(vT.w); gl_FragColor = vec4(vT.rgb * (a * a + 1.6 * pow(a, 8.0)), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.shots = [];
    this.arcs = [];
  }

  shot(at, way, { speed = 420, long = 9, wide = 0.05, color = new Color(5, 1.5, 0.35), life = 1.6 } = {}) { this.shots.push({ p: at.clone(), way: way.clone(), speed, long, wide, color, life, run: 0 }); if (this.shots.length > 60) this.shots.shift(); }

  arc(from, to, { wide = 0.022, color = new Color(0.55, 0.95, 3.2) } = {}) {
    if (this.arcs.length && this.arcs[0].age < 0.045) { this.arcs.forEach((a) => a.points[0].copy(from)); return; }
    this.arcs = [0, 1, 2].map((k) => {
      const n = k ? 12 : 26, long = from.distanceTo(to), end = k ? new Vector3().lerpVectors(from, to, between(0.35, 0.8)).add(new Vector3(between(-1, 1), between(-1, 1), between(-1, 1)).multiplyScalar(long * 0.16)) : to.clone();
      const points = Array.from({ length: n }, (_, i) => { const t = i / (n - 1), j = Math.sin(Math.PI * Math.min(t * 1.2, 1)) * long * 0.034; return new Vector3().lerpVectors(from, end, t).add(new Vector3(between(-j, j), between(-j, j), between(-j, j))); });
      return { points, wide: k ? wide * 0.5 : wide, color, age: 0 };
    });
  }

  update(dt, camera) {
    let n = 0;
    const eye = camera.position, a = V[0], b = V[1], side = V[2], stroke = (p, q, wide, color, k) => {
      if (n >= this.most) return;
      side.subVectors(q, p).cross(V[3].subVectors(eye, p)).normalize();
      const w = Math.max(wide, p.distanceTo(eye) * 0.0011);
      [[p, -1], [p, 1], [q, -1], [q, 1]].forEach(([e, s], j) => { this.at.setXYZ(4 * n + j, e.x + side.x * w * s, e.y + side.y * w * s, e.z + side.z * w * s); this.tint.setXYZW(4 * n + j, color.r * k, color.g * k, color.b * k, s); });
      n++;
    };
    this.shots = this.shots.filter((s) => (s.life -= dt) > 0);
    for (const s of this.shots) { s.p.addScaledVector(s.way, s.speed * dt); s.run += s.speed * dt; stroke(a.copy(s.p).addScaledVector(s.way, -Math.min(s.long, s.run)), b.copy(s.p), s.wide, s.color, Math.min(s.life * 2, 1)); }
    this.arcs = this.arcs.filter((s) => (s.age += dt) < 0.09);
    for (const s of this.arcs) for (let i = 0; i + 1 < s.points.length; i++) stroke(s.points[i], s.points[i + 1], s.wide, s.color, between(0.6, 1.2));
    this.mesh.geometry.setDrawRange(0, n * 6);
    this.mesh.visible = n > 0;
    this.at.needsUpdate = this.tint.needsUpdate = true;
  }
}

/** The sand flees from under an engine, all round. radius: metres; force: 0..1 */
export function blow(spray, x, z, ground, radius, force, dt) {
  const many = (rate) => { const k = rate * force * dt * spray.much; return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); }, big = MathUtils.clamp(radius / 6, 0.25, 2.6);
  for (let i = many(42); i--;) {
    const a = between(0, 6.283), r = radius * between(0.5, 1.25), s = Math.sin(a), c = Math.cos(a), v = between(3, 8) * (0.5 + 0.5 * big) * force, px = x + r * s, pz = z + r * c;
    spray._lump(px, ground(px, pz) + 0.3 * big, pz, v * s, between(0.3, 1.4) * big, v * c, between(0.5, 1.1) * big, between(1.4, 2.8) * big, 0.42 * force, between(1.4, 2.8));
  }
  for (let i = many(700); i--;) {
    const a = between(0, 6.283), r = radius * between(0.2, 1.1), s = Math.sin(a), c = Math.cos(a), v = between(3, 14) * force, px = x + r * s, pz = z + r * c;
    spray._grain(px, ground(px, pz) + 0.05, pz, v * s, between(0.3, 2.6) * force, v * c, between(0.006, 0.016));
  }
}

const V = Array.from({ length: 4 }, () => new Vector3());
void MathUtils;
