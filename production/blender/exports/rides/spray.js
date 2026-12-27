/**
 * The sand that the machines of rides.js throw: grains that fly and fall, and the dust that hangs behind them.
 *
 *   const spray = new Spray({ much: 1 });                        // 0.5 on a phone
 *   scene.add(spray.object);
 *   spray.throw(mine, dt);  ...  spray.update(dt, camera, ground);
 *   spray.light(sun, sky);                                       // colours (linear) of the sun and of the shade on the dust
 */
import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NormalBlending, PlaneGeometry, Points, ShaderMaterial, Vector3 } from 'three';

const G = 9.81, between = (a, b) => a + (b - a) * Math.random();

export class Spray {
  constructor({ much = 1, wind = [0.9, 0, -0.5] } = {}) {
    this.much = much;
    this.wind = wind;
    this.object = new Group();
    const n = (this.n = Math.round(7000 * much)), m = (this.m = Math.round(170 * much));
    // ---- grains: place, speed, age, size
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.look = new BufferAttribute(new Float32Array(n * 2), 2).setUsage(DynamicDrawUsage);        // size in metres, how much of it shows
    this.next = 0;
    const g = new BufferGeometry();
    this.place = new BufferAttribute(this.p, 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.place).setAttribute('look', this.look);
    this.grains = new ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uHigh: { value: 900 }, uColor: { value: new Color(0.40, 0.225, 0.105) } },
      vertexShader: 'attribute vec2 look; uniform float uHigh; varying float vA; void main() { vec4 e = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * e; float s = look.x * uHigh * projectionMatrix[1][1] / max(-e.z, 0.3); gl_PointSize = clamp(s, 1.2, 7.0); vA = look.y * clamp(s / 1.6, 0.12, 0.85); }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main() { if (vA <= 0.0) discard; vec2 q = gl_PointCoord * 2.0 - 1.0; float a = vA * smoothstep(1.0, 0.5, dot(q, q)); if (a < 0.01) discard; gl_FragColor = vec4(uColor, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
    });
    const points = new Points(g, this.grains);
    // ---- dust: soft lumps that grow, lean with the wind and thin out
    this.lumps = Array.from({ length: m }, () => ({ p: new Vector3(), v: new Vector3(), age: 1, long: 1, size: 0, grow: 0, thick: 0 }));
    this.lump = 0;
    const q = new InstancedBufferGeometry(), card = new PlaneGeometry(2, 2);
    q.index = card.index;
    q.setAttribute('position', card.attributes.position);
    this.at = new InstancedBufferAttribute(new Float32Array(m * 4), 4).setUsage(DynamicDrawUsage);
    this.as = new InstancedBufferAttribute(new Float32Array(m * 3), 3).setUsage(DynamicDrawUsage); // thickness, seed, height of the sand under it
    q.setAttribute('at', this.at).setAttribute('as', this.as);
    this.dust = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending, uniforms: { uSun: { value: new Vector3(0.5, 0.3, 0) }, uLit: { value: new Color(0.95, 0.62, 0.36) }, uShade: { value: new Color(0.42, 0.27, 0.18) } },
      vertexShader: 'attribute vec4 at; attribute vec3 as; varying vec2 vQ; varying vec3 vAs; varying float vY; void main() { vQ = position.xy; vAs = as; vec4 e = viewMatrix * vec4(at.xyz, 1.0); e.xy += position.xy * at.w; vec3 w = (inverse(viewMatrix) * e).xyz; vY = (w.y - as.z) / at.w; gl_Position = projectionMatrix * e; }',
      fragmentShader: /* glsl */ `
uniform vec3 uSun, uLit, uShade; varying vec2 vQ; varying vec3 vAs; varying float vY;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
float cloud(vec2 p) { return 0.55 * noise(p) + 0.28 * noise(p * 2.1 + 7.0) + 0.17 * noise(p * 4.3 + 3.0); }
void main() {
  float r = length(vQ), n = cloud(vQ * 1.7 + vAs.y * 37.0), to = cloud((vQ + 0.2 * uSun.xy) * 1.7 + vAs.y * 37.0);
  float a = smoothstep(0.0, 0.95, mix(0.62, -0.42, r) + 1.5 * (n - 0.5)) * smoothstep(1.0, 0.7, r) * smoothstep(-0.02, 0.5, vY) * vAs.x;
  if (a < 0.004) discard;
  float side = smoothstep(-0.75, 0.75, dot(vQ, uSun.xy) + 3.0 * (n - to));
  gl_FragColor = vec4(mix(uShade, uLit, side), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
    const cards = new Mesh(q, this.dust);
    for (const o of [points, cards]) { o.frustumCulled = false; o.renderOrder = 5; }
    this.object.add(cards, points);
  }

  light(lit, shade) { this.dust.uniforms.uLit.value.copy(lit); this.dust.uniforms.uShade.value.copy(shade); }

  _grain(x, y, z, vx, vy, vz, size) {
    const i = this.next = (this.next + 1) % this.n;
    this.p.set([x, y, z], 3 * i);
    this.v.set([vx, vy, vz], 3 * i);
    this.life[i] = 2.2;
    this.look.setXY(i, size, 1);
  }

  _lump(x, y, z, vx, vy, vz, size, grow, thick, long) {
    const l = this.lumps[(this.lump = (this.lump + 1) % this.m)];
    l.p.set(x, y, z);
    l.v.set(vx, vy, vz);
    Object.assign(l, { age: 0, size, grow, thick, long, seed: Math.random() });
  }

  throw(ride, dt) {
    const { now, info } = ride, s = Math.sin(now.turn), c = Math.cos(now.turn), side = (now.v * now.v * now.bend) / G, v = Math.max(now.v, 0), many = (rate) => { const k = Math.max(rate, 0) * dt * this.much; return Math.floor(k) + (Math.random() < k % 1 ? 1 : 0); };
    const world = (ahead, left) => [ahead * s + left * c, ahead * c - left * s];
    for (const f of ride.feet) {
      const load = f.over < 0.01 ? Math.min(f.press, 3) : 0;
      if (!load) continue;
      if (f.trail.kind === 'wheel') {                          // its paddles throw it back and up; most of it when it digs
        const dig = now.gas * Math.max(0, 1 - v / 16) + (0.22 + 0.25 * now.gas) * Math.min(v / 10, 1) + 0.6 * Math.abs(side);
        for (let i = many(2600 * dig * load); i--;) {
          const [ax, az] = world(-between(0.15, 0.45), between(-0.15, 0.15)), back = -between(1.5, 7.5) * (0.4 + dig), [bx, bz] = world(v * 0.45 + back, between(-0.9, 0.9) - side * 3);
          this._grain(f.x + ax, f.h + 0.05, f.z + az, bx, between(0.8, 4.6) * (0.5 + 0.6 * dig), bz, between(0.006, 0.017));
        }
        if (Math.random() < dt * 34 * (0.5 + dig) * Math.min(v / 3 + now.gas, 1)) { const [bx, bz] = world(v * 0.25, between(-0.4, 0.4)); this._lump(f.x, f.h + 0.25, f.z, bx, between(0.3, 1.1), bz, 0.35, between(1.0, 1.9), 0.26 + 0.30 * dig, between(1.1, 2.3)); }
      } else {                                                 // a skate opens the sand: a sheet on each side, the higher one out of the turn
        const wide = f.trail.wide * 0.5, k = Math.min(v / 14, 1.5);
        for (const d of [-1, 1]) {
          const more = Math.max(0.25, 1 - d * Math.sign(side) * Math.min(Math.abs(side) * 1.4, 1) * -1);
          for (let i = many(1100 * k * k * load * more * f.share * 3); i--;) {
            const [ax, az] = world(between(-0.1, 0.5), d * wide), [bx, bz] = world(v * between(0.35, 0.75), d * between(0.4, 2.6) * k * more);
            this._grain(f.x + ax, f.h + 0.03, f.z + az, bx, between(0.4, 2.6) * k * more, bz, between(0.005, 0.014));
          }
        }
        if (Math.random() < dt * 20 * k * load * (0.5 + Math.abs(side))) { const [bx, bz] = world(v * 0.35, -Math.sign(side) * Math.abs(side) * 1.5); this._lump(f.x, f.h + 0.12, f.z, bx, between(0.2, 0.7), bz, 0.25, between(0.8, 1.5), 0.20 + 0.22 * Math.abs(side), between(0.9, 1.8)); }
      }
    }
    if (info.fan && now.gale > 0.3) {                          // the breath of the turbine lifts what lies behind it
      const [ax, az] = world(-3.2, between(-0.7, 0.7)), b = now.gale;
      if (Math.random() < dt * 22 * b) { const [bx, bz] = world(-between(2, 7) * b + v * 0.5, between(-1.5, 1.5)); this._lump(ride.x + ax, ride.y + 0.3, ride.z + az, bx, between(0.3, 1.2), bz, 0.5, between(1.3, 2.4), 0.30 * b, between(1.0, 2.0)); }
      for (let i = many(110 * b); i--;) { const [bx, bz] = world(-between(3, 10) * b + v * 0.6, between(-2, 2)); this._grain(ride.x + ax, ride.y + 0.05, ride.z + az, bx, between(0.3, 1.8), bz, between(0.003, 0.007)); }
    }
    if (now.landed > 1) for (const f of ride.feet) for (let i = Math.round(Math.min(now.landed, 7) * 45 * this.much); i--;) {
      const a = between(0, 6.283), r = between(0.8, 3.2) * Math.min(now.landed / 4, 1.4);
      this._grain(f.x + 0.25 * Math.cos(a), f.h + 0.04, f.z + 0.25 * Math.sin(a), r * Math.cos(a) + v * s * 0.6, between(0.6, 3.6) * Math.min(now.landed / 4, 1.3), r * Math.sin(a) + v * c * 0.6, between(0.004, 0.011));
      if (i % 24 === 0) this._lump(f.x, f.h + 0.2, f.z, r * Math.cos(a) * 0.8 + v * s * 0.4, between(0.4, 1.1), r * Math.sin(a) * 0.8 + v * c * 0.4, 0.4, 1.8, 0.5, 1.8);
    }
  }

  update(dt, camera, ground) {
    const { p, v, life, look, n, wind } = this, drag = Math.exp(-1.1 * dt);
    for (let i = 0; i < n; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      const j = 3 * i;
      v[j] = (v[j] - wind[0]) * drag + wind[0];
      v[j + 1] = v[j + 1] * drag - G * dt;
      v[j + 2] = (v[j + 2] - wind[2]) * drag + wind[2];
      for (let k = 0; k < 3; k++) p[j + k] += v[j + k] * dt;
      if (v[j + 1] < 0 && (i + this.next) % 3 === 0 && p[j + 1] < ground(p[j], p[j + 2])) life[i] = 0;
      look.setY(i, Math.max(0, Math.min(life[i] * 3, 1)));
    }
    this.place.needsUpdate = look.needsUpdate = true;
    // far ones first
    const eye = camera.position, order = this.lumps.filter((l) => l.age < l.long);
    for (const l of order) {
      l.age += dt;
      l.v.x += (wind[0] * 1.6 - l.v.x) * dt * 1.5;
      l.v.y += (0.12 - l.v.y) * dt * 1.6;
      l.v.z += (wind[2] * 1.6 - l.v.z) * dt * 1.5;
      l.p.addScaledVector(l.v, dt);
      l.size += l.grow * dt;
      l.far = l.p.distanceToSquared(eye);
    }
    order.sort((a, b) => b.far - a.far);
    order.forEach((l, i) => {
      const u = Math.min(l.age / l.long, 1), near = Math.min(Math.sqrt(l.far) / 3, 1);
      this.at.setXYZW(i, l.p.x, l.p.y, l.p.z, l.size);
      this.as.setXYZ(i, l.thick * Math.min(u * 9, 1) * (1 - u) ** 1.5 * near * 1.6, l.seed, ground(l.p.x, l.p.z));
    });
    this.object.children[0].geometry.instanceCount = order.length;
    this.at.needsUpdate = this.as.needsUpdate = true;
  }

  /** The way to the sun, as the eye sees it; high: points from top to bottom of the picture. */
  see(camera, sun, high) {
    this.dust.uniforms.uSun.value.copy(sun).transformDirection(camera.matrixWorldInverse);
    this.grains.uniforms.uHigh.value = high * 0.5;
  }
}
