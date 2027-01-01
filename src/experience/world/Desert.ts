import * as THREE from 'three';
import { flags } from '../../content/flags';
import { model } from '../core/files';
import type { Shades } from '../lighting/Shades';
import { Drift } from '../particles/Drift';
import { Ground } from './Ground';
import { Furrows } from './Furrows';
import type { Land } from './Land';
import { Prints } from './Prints';
import { sandOf } from './sand';

/**
 * The desert, one and the same from the first picture to the farthest flight:
 * its sand, what the sun does to it, the grains that run in the wind, and the
 * mountains on the horizon.
 */
export class Desert {
  readonly solid = new THREE.Group();
  readonly ground: Ground;
  readonly drift: Drift;
  /** the steps of those who walk; none: nobody does yet */
  prints: Prints | null = null;
  /** what the machines leave in it; none: nobody rides yet */
  furrows: Furrows | null = null;

  private constructor(readonly land: Land, readonly shades: Shades, readonly masks: HTMLImageElement, ground: Ground, readonly pit: Awaited<ReturnType<typeof sandOf>>['pit'], readonly court: Awaited<ReturnType<typeof sandOf>>['court'], readonly print: Awaited<ReturnType<typeof sandOf>>['print'], readonly furrow: Awaited<ReturnType<typeof sandOf>>['furrow'], private readonly far: THREE.ShaderMaterial, shared: Record<string, THREE.IUniform>, phone: boolean) {
    this.ground = ground;
    this.drift = new Drift(shared, phone ? 2 : 3);
    this.solid.add(ground.mesh);
  }

  /** `shared`: the light, the land, its shades, and all that casts a shadow on it. */
  static async load(base: string, renderer: THREE.WebGLRenderer, land: Land, shades: Shades, shared: Record<string, THREE.IUniform>, phone: boolean) {
    const sand = await sandOf(`${base}/textures/erg`, renderer, shared);
    return new Desert(land, shades, sand.masks, new Ground(land, sand.ground, phone ? 16 : 32), sand.pit, sand.court, sand.print, sand.furrow, sand.horizon, shared, phone);
  }

  /** Mountains and dunes seventeen kilometres away and beyond: hidden from the point of arrival, they come after it. */
  async horizon(base: string) {
    const { scene } = await model(`${base}/models/erg/erg_horizon.glb`, true);
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = this.far;
      m.matrixAutoUpdate = false;
    });
    this.solid.add(scene);
  }

  /** From now on the sand keeps the steps of those who walk. `own`: what it must know of the hole a hand digs. */
  keep(own: Record<string, THREE.IUniform>, phone: boolean) {
    this.prints = new Prints((more, vertex) => this.print('PIT', { ...own, ...more }, vertex), phone);
    this.land.prints = this.prints;
    this.solid.add(this.prints.group);
    return this.prints;
  }

  /** From now on it keeps the furrows of the machines, too. */
  carve(phone: boolean) {
    this.furrows = new Furrows((own, vertex) => this.furrow('OPEN', own, vertex), this.land, phone);
    this.solid.add(this.furrows.group);
    return this.furrows;
  }

  /** `now`: a picture that must be exact, whatever it costs. */
  update(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, now: boolean) {
    this.shades.update(renderer, sun, camera.position, now);
    this.ground.update(camera);
    this.prints?.draw(camera.position);
    this.furrows?.draw(camera.position);
  }

  /** The sand that runs in the wind, `much` of it, 0..1: seen from close to the ground only. */
  blow(time: number, camera: THREE.PerspectiveCamera, much = 1, gale = 0) {
    const { x, y, z } = camera.position;
    const near = flags.wind ? much * (1 - THREE.MathUtils.smoothstep(y - this.land.height(x, z), 28, 75)) : 0;
    this.drift.group.visible = near > 0;
    this.drift.uniforms.uStrength.value = near;
    if (near > 0) this.drift.update(time, camera, gale);
  }

  dispose() {
    this.solid.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.ground.dispose();
    this.prints?.dispose();
    this.furrows?.dispose();
    this.far.dispose();
    this.drift.dispose();
  }
}
