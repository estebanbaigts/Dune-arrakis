/**
 * The two guns of the Lame and of the Rafale of rides.js: their fire, their barrels that kick back and redden, their cases, what their rounds lift from the sand.
 *
 *   const guns = new Guns(mine, { spray, furrows });               // one for each machine; spray.js and furrows.js may be left out
 *   scene.add(guns.object);
 *   guns.update(dt, camera, { fire: true, aim });                  // every frame, after mine.update; aim: a place they turn towards, a little; null: straight ahead
 *   guns.onStart = () => ..., guns.onEnd = (seconds) => ...        // the sound: the take starts; let go, it gives way to its last echoes
 *                                                                // where dt is cut short on slow pictures, pass { heard } as well: the true seconds, so that sight and sound stay together
 *   guns.onRound = (at, way, i) => ..., guns.onHit = (at, way) => ...
 *   guns.meets = (from, to) => at | null                           // what else a round may hit, besides the sand
 *
 * Each round leaves when it is heard in the recording (sounds/guns.wav of each machine): `rounds`, seconds from its start. A burst is the whole take, never a loop;
 * when it is over the barrels are red, and they have to cool. guns.heat: 0..1, guns.hot: they refuse, guns.kick: 0..1, for the camera.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, MathUtils, Matrix4, Mesh, MeshStandardMaterial, PointLight, Quaternion, ShaderMaterial, Vector3 } from 'three';

const { clamp } = MathUtils, between = (a, b) => a + (b - a) * Math.random();
/** part: what carries them; out, up, ahead: the mouths, metres, in the axes of the machine; from: where the barrel comes out of its sleeve; wide: its reach;
 *  rounds: when each one is heard; echo: where the take has only its echoes left; kick: how hard it pushes the machine. */
export const GUNS = {
  lame: { part: 'bars', out: 0.165, up: 0.745, ahead: 1.355, from: 1.03, wide: 0.036, slides: 0.045, kick: 0.16, size: 1,
    rounds: [0.004, 0.113, 0.235, 0.357, 0.482, 0.600, 0.720, 0.835, 0.955, 1.073, 1.185, 1.298, 1.410, 1.522, 1.635, 1.752, 1.860, 1.970, 2.083, 2.185], echo: 2.27 },
  rafale: { part: 'body', out: 0.235, up: 0.900, ahead: 1.695, from: 1.285, wide: 0.040, slides: 0.055, kick: 0.05, size: 1.25,
    rounds: [0.004, 0.125, 0.250, 0.370, 0.490, 0.613, 0.733, 0.860, 0.975, 1.095, 1.215, 1.343, 1.468], echo: 1.55 },
};
const FAST = 430, FAR = 700, TURNS = 0.16, STRAY = 0.0035, COOLS = 0.75, AGAIN = 0.12, CASES = 48, ROUNDS = 24, SHOWS = 0.055;

export class Guns {
  constructor(ride, { spray = null, furrows = null } = {}) {
    Object.assign(this, { ride, spray, furrows, heat: 0, hot: false, kick: 0, onStart: null, onEnd: null, onRound: null, onHit: null, meets: null });
    this.K = GUNS[ride.info.name];
    this.at = -1;                                              // seconds into the take, -1: silent
    this.next = 0;
    this.side = 0;
    this.back = [0, 0];                                        // how far each barrel has gone back, 0..1
    this.seen = [9, 9];                                        // seconds since each mouth flashed
    this.air = [];
    this.object = new Group();
    this._barrels();
    this._flash();
    this._streaks();
    this._cases();
    this.light = new PointLight(new Color(1, 0.45, 0.14), 0, 16, 2);
    this.object.add(this.light);
  }

  /** The barrels are painted with the rest: the shader takes what lies in their sleeves' axis, slides it and lets it glow. */
  _barrels() {
    const { ride, K } = this, part = ride.parts[K.part], pin = part.userData.pin;
    this.uniforms = { uBack: { value: [0, 0] }, uRed: { value: 0 } };
    part.updateMatrixWorld(true);
    const base = part.matrixWorld.clone().invert();
    part.traverse((o) => {
      if (!o.isMesh || o.material.transparent) return;
      const to = new Matrix4().makeTranslation(pin).multiply(base).multiply(o.matrixWorld), from = to.clone().invert(), was = o.material, mine = was.clone();
      mine.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.uniforms, { uTo: { value: to }, uFrom: { value: from } });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uTo, uFrom; uniform float uBack[2]; varying float vRed;')
          .replace('#include <project_vertex>', /* glsl */ `
vec3 inMachine = (uTo * vec4(position, 1.0)).xyz;
vRed = 0.0;
if (inMachine.z > ${K.from.toFixed(3)} && length(vec2(abs(inMachine.x) - ${K.out.toFixed(3)}, inMachine.y - ${K.up.toFixed(3)})) < ${K.wide.toFixed(3)}) {
  transformed += mat3(uFrom) * vec3(0.0, 0.0, -${K.slides.toFixed(3)} * (inMachine.x > 0.0 ? uBack[0] : uBack[1]));
  vRed = smoothstep(${(K.from - 0.02).toFixed(3)}, ${(K.ahead - 0.06).toFixed(3)}, inMachine.z) * (1.0 - 0.45 * smoothstep(${(K.ahead - 0.06).toFixed(3)}, ${K.ahead.toFixed(3)}, inMachine.z));
}
#include <project_vertex>`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRed; varying float vRed;')
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat red = uRed * uRed * vRed; totalEmissiveRadiance += vec3(0.85, 0.040 + 0.10 * red, 0.004) * red * red * (0.35 + 1.3 * dot(diffuseColor.rgb, vec3(1.0)));');
      };
      mine.customProgramCacheKey = () => `guns ${ride.info.name}`;
      o.material = mine;
      ride.materials.push(mine);
    });
  }

  /** The fire at the mouths: two sheets along the barrel and a star across it, torn by noise, never twice the same. */
  _flash() {
    const at = [], uv = [], kind = [], index = [];
    const card = (a, b, c, d, k) => { const n = at.length / 3; for (const [p, q] of [[a, [0, -1]], [b, [0, 1]], [c, [1, -1]], [d, [1, 1]]]) { at.push(...p); uv.push(...q); kind.push(k); } index.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); };
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3, x = Math.cos(a), y = Math.sin(a); card([-x, -y, 0], [x, y, 0], [-x, -y, 1], [x, y, 1], 0); }
    card([-1, -1, 0.06], [-1, 1, 0.06], [1, -1, 0.06], [1, 1, 0.06], 1);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)).setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)).setAttribute('kind', new BufferAttribute(new Float32Array(kind), 1));
    g.setIndex(index);
    this.fires = [0, 1].map(() => {
      const m = new Mesh(g, new ShaderMaterial({
        transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, uniforms: { uAge: { value: 1 }, uSeed: { value: 0 } },
        vertexShader: 'attribute float kind; varying vec2 vQ; varying float vK, vFace; void main() { vQ = uv; vK = kind; vec4 e = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * (kind > 0.5 ? vec3(0, 0, 1) : vec3(-position.y, position.x, 0))); vFace = abs(dot(n, normalize(e.xyz))); gl_Position = projectionMatrix * e; }',
        fragmentShader: /* glsl */ `
uniform float uAge, uSeed; varying vec2 vQ; varying float vK, vFace;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
void main() {
  float a, n;
  if (vK < 0.5) {                                              // a tongue: narrow at the mouth, a belly, then shreds
    float x = vQ.x, y = vQ.y;
    n = 0.6 * noise(vec2(x * 5.0 - uAge * 5.0 + uSeed, y * 2.6 + uSeed * 3.0)) + 0.4 * noise(vec2(x * 12.0 - uAge * 9.0, y * 6.0 + uSeed * 7.0));
    float wide = mix(0.10, 0.62, smoothstep(0.0, 0.32, x)) * (1.0 - smoothstep(0.30, 1.0, x)) + 0.03;
    a = smoothstep(1.0, 0.0, abs(y) / wide) * smoothstep(0.10, 0.75, n + 0.75 - x * 0.95);
  } else {
    float r = length(vQ2()), t = atan(vQ.y, vQ.x * 2.0 - 1.0);
    n = noise(vec2(t * 2.2 + uSeed * 9.0, uSeed)) * 0.7 + 0.3 * noise(vec2(t * 6.0, uSeed * 5.0));
    a = smoothstep(0.30 + 0.75 * n * n, 0.0, r) * 0.85;
  }
  a *= (1.0 - uAge) * smoothstep(0.05, 0.45, vFace);
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.62, 0.07, 0.008), vec3(2.3, 0.95, 0.24), a * a) * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`.replace('void main() {\n  float a, n;', 'vec2 vQ2() { return vec2(vQ.x * 2.0 - 1.0, vQ.y); }\nvoid main() {\n  float a, n;') }));
      m.frustumCulled = false;
      m.renderOrder = 8;
      m.visible = false;
      this.object.add(m);
      return m;
    });
  }

  /** The rounds in the air: strokes that face the eye. */
  _streaks() {
    const g = new BufferGeometry(), index = [];
    this.place = new BufferAttribute(new Float32Array(ROUNDS * 12), 3).setUsage(DynamicDrawUsage);
    this.look = new BufferAttribute(new Float32Array(ROUNDS * 12), 3).setUsage(DynamicDrawUsage);        // across, along, how bright
    for (let i = 0; i < ROUNDS; i++) index.push(...[0, 1, 2, 2, 1, 3].map((k) => 4 * i + k));
    g.setAttribute('position', this.place).setAttribute('look', this.look);
    g.setIndex(index);
    this.streaks = new Mesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
      vertexShader: 'attribute vec3 look; varying vec3 vL; void main() { vL = look; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec3 vL; void main() { float a = (1.0 - vL.x * vL.x) * pow(vL.y, 1.6) * vL.z; gl_FragColor = vec4(mix(vec3(0.85, 0.11, 0.012), vec3(1.7, 0.62, 0.15), a) * a, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
    this.streaks.frustumCulled = false;
    this.streaks.renderOrder = 7;
    this.object.add(this.streaks);
  }

  /** The empty cases: they fly out hot, fall, and stay a while on the sand. */
  _cases() {
    const g = new CylinderGeometry(0.0085, 0.0095, 0.062, 7);
    this.shells = new InstancedMesh(g, new MeshStandardMaterial({ color: 0xffffff, metalness: 0.9, roughness: 0.38 }), CASES);
    this.shells.instanceMatrix.setUsage(DynamicDrawUsage);
    this.shells.frustumCulled = false;
    this.shells.castShadow = true;
    this.cases = Array.from({ length: CASES }, (_, i) => { this.shells.setMatrixAt(i, M.makeScale(0, 0, 0)); this.shells.setColorAt(i, C.set(0, 0, 0)); return { p: new Vector3(), v: new Vector3(), q: new Quaternion(), axis: new Vector3(1, 0, 0), spin: 0, age: 99, lies: false }; });
    this.case = 0;
    this.object.add(this.shells);
  }

  /** The mouth of a gun in the world, and the way its barrel looks. side: 0 its left, 1 its right. */
  mouth(side, at, way) {
    const { ride, K } = this, part = ride.parts[K.part], pin = part.userData.pin, s = side ? -1 : 1;
    ride.root.updateMatrixWorld();
    at.set(K.out * s, K.up, K.ahead).sub(pin).applyMatrix4(part.matrixWorld);
    way?.set(0, 0, 1).transformDirection(part.matrixWorld);
    return at;
  }

  /** Where a round fired now would meet the sand: for the sight. */
  sight(out = new Vector3()) {
    this.mouth(0, A, W);
    this.mouth(1, B);
    out.addVectors(A, B).multiplyScalar(0.5);
    for (let d = 0; d < FAR; d += 3) { out.addScaledVector(W, 3); if (out.y < this.ride.ground(out.x, out.z)) break; }
    return out;
  }

  /** `late`: seconds since it left, when the picture comes after it. */
  _round(late, aim) {
    const { K, ride } = this, side = (this.side = 1 - this.side), at = new Vector3(), way = new Vector3();
    this.mouth(side, at, way);
    if (aim) {                                                 // they turn towards it, no further than they can
      B.subVectors(aim, at).normalize();
      const off = way.angleTo(B);
      if (off > 1e-4) way.lerp(B, Math.min(TURNS / off, 1)).normalize();
    }
    way.x += between(-STRAY, STRAY); way.y += between(-STRAY, STRAY); way.z += between(-STRAY, STRAY);
    way.normalize();
    this.air.push({ p: at.clone(), way, run: 0, late, from: at.clone() });
    if (this.air.length > ROUNDS) this.air.shift();
    this.back[side] = 1;
    this.seen[side] = late;
    const fire = this.fires[side];
    fire.material.uniforms.uSeed.value = Math.random() * 40;
    const long = between(0.34, 0.62) * K.size;
    fire.scale.set(long * 0.27, long * 0.27, long);
    this.kick = 1;
    this.heat = Math.min(this.heat + 1 / K.rounds.length, 1);
    if (!ride.now.flying) ride.now.v -= 0.05 * K.kick;
    ride.vp += K.kick * (ride.now.flying ? 0.3 : 1);
    ride.vh += 0.10;
    // the case leaves by the outside of the breech
    const c = this.cases[(this.case = (this.case + 1) % CASES)], out = side ? -1 : 1, part = ride.parts[K.part], { now } = ride;
    c.p.set((K.out + 0.045) * out, K.up + 0.01, K.from - 0.30).sub(part.userData.pin).applyMatrix4(part.matrixWorld);
    c.v.set(between(1.5, 2.6) * out, between(1.3, 2.4), between(-0.7, 0.2)).transformDirection(part.matrixWorld).multiplyScalar(between(2.2, 3.3));
    c.v.x += Math.sin(now.turn) * now.v; c.v.z += Math.cos(now.turn) * now.v;
    c.axis.set(between(-1, 1), between(-0.4, 0.4), between(-1, 1)).normalize();
    c.q.setFromAxisAngle(c.axis, between(0, 6));
    Object.assign(c, { spin: between(16, 34), age: 0, lies: false });
    // a thread of smoke, and the sand that the blast lifts under the mouth
    const s = this.spray;
    if (s) {
      if (Math.random() < 0.7 * s.much + 0.2) s._lump(at.x + way.x * 0.3, at.y, at.z + way.z * 0.3, way.x * 5 + Math.sin(now.turn) * now.v * 0.9, 0.5, way.z * 5 + Math.cos(now.turn) * now.v * 0.9, 0.05, between(0.5, 0.9), 0.10, between(0.4, 0.8));
      const gx = at.x + way.x * 0.5, gz = at.z + way.z * 0.5, h = ride.ground(gx, gz), close = clamp(1.5 - (at.y - h), 0, 1);
      for (let i = Math.round(46 * close * s.much); i--;) { const a = between(0, 6.283), r = between(0.5, 3); s._grain(gx + 0.2 * Math.cos(a), h + 0.02, gz + 0.2 * Math.sin(a), r * Math.cos(a) + way.x * 2 + Math.sin(now.turn) * now.v * 0.5, between(0.3, 1.5), r * Math.sin(a) + way.z * 2 + Math.cos(now.turn) * now.v * 0.5, between(0.003, 0.008)); }
      if (close > 0.1 && Math.random() < 0.5) s._lump(gx, h + 0.08, gz, way.x * 3 + Math.sin(now.turn) * now.v * 0.7, 0.35, way.z * 3 + Math.cos(now.turn) * now.v * 0.7, 0.16, between(1.0, 1.7), 0.20 * close, between(0.6, 1.1));
    }
    this.onRound?.(at, way, this.next);
  }

  /** The sand it strikes: a jet that leans back towards the gun, a ring of dust, a pit that stays. */
  _strike(at, way) {
    const s = this.spray, near = clamp(1.4 - at.distanceTo(this.eye) / 260, 0.25, 1);
    if (s) {
      for (let i = Math.round(70 * near * s.much); i--;) {
        const a = between(0, 6.283), r = Math.random() ** 2 * 2.6, up = between(1.5, 8.5) * (1 - r / 4);
        s._grain(at.x, at.y + 0.03, at.z, r * Math.cos(a) - way.x * between(0, 1.6), up, r * Math.sin(a) - way.z * between(0, 1.6), between(0.006, 0.017));
      }
      s._lump(at.x, at.y + 0.15, at.z, -way.x * 0.5, 3.4, -way.z * 0.5, 0.14, between(0.7, 1.1), 0.55, between(0.9, 1.5));
      s._lump(at.x, at.y + 0.12, at.z, between(-0.6, 0.6), 0.9, between(-0.6, 0.6), 0.22, between(0.9, 1.5), 0.42, between(1.2, 2.2));
    }
    this.furrows?.pit(at.x, at.z, between(0.10, 0.15), between(0.05, 0.075));
    this.onHit?.(at, way);
  }

  update(dt, camera, { fire = false, aim = null, heard = dt } = {}) {
    const { K, ride } = this, ground = ride.ground;
    this.eye = camera.position;
    // ---- the burst
    if (this.at < 0) {
      this.heat = Math.max(0, this.heat - COOLS * dt);
      if (this.hot && this.heat < AGAIN) this.hot = false;
      if (fire && !this.hot && !(this.held && this.spent)) { this.at = 0; this.next = 0; this.spent = false; this.onStart?.(); }
    } else this.at += heard;
    this.held = fire;
    if (!fire) this.spent = false;
    if (this.at >= 0) {
      while (this.next < K.rounds.length && K.rounds[this.next] <= this.at) {
        this._round(this.at - K.rounds[this.next], aim);
        this.next++;
      }
      if (this.next >= K.rounds.length) { this.at = -1; this.hot = true; this.spent = true; }         // the take goes on alone, to its end
      else if (!fire && this.next > 0) { this.onEnd?.(K.echo); this.at = -1; }
    }
    // ---- the barrels
    for (const i of [0, 1]) {
      this.back[i] *= Math.exp(-16 * dt);
      this.uniforms.uBack.value[i] = this.back[i];
      const f = this.fires[i], age = this.seen[i] / SHOWS;
      f.visible = age < 1;
      if (f.visible) {
        this.mouth(i, f.position, W);
        f.quaternion.setFromUnitVectors(Z, W);
        f.material.uniforms.uAge.value = age;
      }
      this.seen[i] += dt;
    }
    this.uniforms.uRed.value += (this.heat - this.uniforms.uRed.value) * Math.min(dt * 5, 1);
    this.kick *= Math.exp(-11 * dt);
    const lit = Math.max(0, 1 - (Math.min(...this.seen) - dt) / SHOWS);
    this.light.intensity = 8 * K.size * lit;
    if (lit) { this.mouth(this.side, this.light.position, W); this.light.position.addScaledVector(W, 0.35); }
    // ---- the rounds
    let n = 0;
    this.air = this.air.filter((r) => {
      const step = FAST * (dt + r.late);
      r.late = 0;
      let left = Math.min(step, FAR - r.run), hit = null;
      while (left > 0 && !hit) {
        const d = Math.min(left, 2.5);
        A.copy(r.p);
        r.p.addScaledVector(r.way, d);
        const met = this.meets?.(A, r.p);
        if (met) hit = met.clone();
        else if (r.p.y < ground(r.p.x, r.p.z)) {
          let lo = 0, hi = d;
          for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; B.copy(A).addScaledVector(r.way, m); if (B.y < ground(B.x, B.z)) hi = m; else lo = m; }
          hit = A.clone().addScaledVector(r.way, hi);
          this._strike(hit, r.way);
        }
        if (met) this.onHit?.(hit, r.way);
        left -= d;
        r.run += d;
      }
      const end = hit ?? r.p, long = Math.min(r.run, 11);
      A.copy(end).addScaledVector(r.way, -long);
      E.subVectors(end, A).cross(F.subVectors(camera.position, end)).normalize();
      [[A, -1, 0], [A, 1, 0], [end, -1, 1], [end, 1, 1]].forEach(([p, s, y], j) => { const w = Math.max(0.011, p.distanceTo(camera.position) * 0.0011); this.place.setXYZ(4 * n + j, p.x + E.x * w * s, p.y + E.y * w * s, p.z + E.z * w * s); this.look.setXYZ(4 * n + j, s, y, 1); });
      n++;
      return !hit && r.run < FAR;
    });
    this.streaks.geometry.setDrawRange(0, n * 6);
    this.streaks.visible = n > 0;
    this.place.needsUpdate = this.look.needsUpdate = true;
    // ---- the cases
    this.cases.forEach((c, i) => {
      if (c.age > 30) return;
      c.age += dt;
      if (!c.lies) {
        c.v.y -= 9.81 * dt;
        c.p.addScaledVector(c.v, dt);
        c.q.premultiply(Q.setFromAxisAngle(c.axis, c.spin * dt));
        const h = ground(c.p.x, c.p.z);
        if (c.p.y < h + 0.006) {
          c.p.y = h + 0.004;
          if (Math.abs(c.v.y) < 1.3) { c.lies = true; c.q.setFromUnitVectors(Y, E.set(c.axis.x, 0.12, c.axis.z).normalize()); } else { c.v.multiplyScalar(0.28); c.v.y = Math.abs(c.v.y) * 0.7; c.spin *= 0.4; }
          for (let k = Math.round(5 * (this.spray?.much ?? 0)); k--;) this.spray._grain(c.p.x, h + 0.01, c.p.z, between(-0.6, 0.6), between(0.3, 1.1), between(-0.6, 0.6), between(0.003, 0.006));
        }
      }
      const gone = clamp((30 - c.age) / 2, 0, 1), hot = Math.exp(-c.age * 1.6);
      this.shells.setMatrixAt(i, M.compose(c.p, c.q, E.setScalar(gone)));
      this.shells.setColorAt(i, C.setRGB(0.40 + 0.35 * hot, 0.27 + 0.04 * hot, 0.115));
    });
    this.shells.instanceMatrix.needsUpdate = this.shells.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
    this.shells.dispose();
    this.object.removeFromParent();
  }
}
const [A, B, W, E, F] = Array.from({ length: 5 }, () => new Vector3()), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1), M = new Matrix4(), Q = new Quaternion(), C = new Color();
