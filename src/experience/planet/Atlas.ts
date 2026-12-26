import * as THREE from 'three';
import { REGIONS, type Region } from '../../content/regions';
import { Planet } from './Planet';
import { Voyage } from './Voyage';

/** A region in the picture: from its left and from its top, 0..1; how much of it one sees, 0..1. */
export interface Spot {
  name: Region;
  x: number;
  y: number;
  seen: number;
}

/** Points drawn at most, before each is drawn several times: a big screen gets the same planet, a little softer. */
const POINTS = { phone: 1.3e6, computer: 2.6e6 } as const;
/** When pictures take longer than that, milliseconds, for so many of them, fewer points are drawn; never fewer than that share. */
const SLOW = { ms: 21, count: 45, less: 0.82, least: 0.4 } as const;

const copyVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = 0.5 * position.xy + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
/** The colours are already those of the screen. */
const copyFragment = /* glsl */ `
uniform sampler2D uPicture;
uniform float uLight;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(textureLod(uPicture, vUv, 0.0).rgb * uLight, 1.0);
}`;

/** The map of the game: the planet, the camera around it, and the picture they make. It is a scene of its own, not a thing of the desert. */
export class Atlas {
  readonly trip: Voyage;
  /** 0..1: the light left in the picture */
  light = 1;
  /** milliseconds between two pictures; which share of the points of the canvas is drawn, on each side */
  mean = 16;
  scale = 1;
  private share = 1;
  private late = 0;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(26, 1, 0.01, 10);
  /** the canvas itself has no depth: the planet is drawn here, then copied */
  private readonly target: THREE.WebGLRenderTarget;
  private readonly copy;
  private readonly page = new THREE.Scene();
  private readonly spots: Spot[] = REGIONS.map((name) => ({ name, x: 0, y: 0, seen: 0 }));
  private readonly v = new THREE.Vector3();

  static async load(base: string, renderer: THREE.WebGLRenderer, phone: boolean) {
    const atlas = new Atlas(await Planet.load(base, renderer, phone), phone);
    await renderer.compileAsync(atlas.scene, atlas.camera);
    return atlas;
  }

  private constructor(readonly planet: Planet, private readonly phone: boolean) {
    this.scene.add(planet.root);
    this.trip = new Voyage(planet, this.camera);
    this.target = new THREE.WebGLRenderTarget(1, 1, { samples: phone ? 2 : 4, generateMipmaps: false });
    const triangle = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.copy = new THREE.ShaderMaterial({ uniforms: { uPicture: { value: this.target.texture }, uLight: { value: 1 } }, vertexShader: copyVertex, fragmentShader: copyFragment, depthTest: false, depthWrite: false });
    const sheet = new THREE.Mesh(triangle, this.copy);
    sheet.frustumCulled = false;
    this.page.add(sheet);
  }

  /** A moment further, drawn straight to the canvas. */
  draw(renderer: THREE.WebGLRenderer, dt: number) {
    const { width: w, height: h } = renderer.domElement;
    if (dt > 0) this.adapt(1000 * dt);
    this.scale = Math.min(1, Math.sqrt(POINTS[this.phone ? 'phone' : 'computer'] / (w * h))) * this.share;
    const [width, height] = [Math.round(w * this.scale), Math.round(h * this.scale)];
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);
    this.camera.aspect = w / h;
    this.trip.step(dt);
    this.planet.step(dt, renderer.getPixelRatio() * this.scale);
    this.copy.uniforms.uLight.value = this.light;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.render(this.page, this.camera);
  }

  private adapt(ms: number) {
    this.mean += (ms - this.mean) * 0.05;
    this.late = this.mean > SLOW.ms ? this.late + 1 : 0;
    if (this.late < SLOW.count || this.share === SLOW.least) return;
    this.share = Math.max(this.share * SLOW.less, SLOW.least);
    this.late = 0;
  }

  /** Where each region is in the picture, for its name. */
  marks(): readonly Spot[] {
    for (const s of this.spots) {
      const { x, y, z } = this.planet.where(s.name, this.camera, this.v);
      Object.assign(s, { x: 0.5 + x / 2, y: 0.5 - y / 2, seen: z });
    }
    return this.spots;
  }

  /** The region at that place of the picture, from its left and from its top, 0..1. */
  under(x: number, y: number) {
    return this.planet.at(2 * x - 1, 1 - 2 * y, this.camera);
  }

  dispose() {
    this.planet.dispose();
    this.target.dispose();
    this.copy.dispose();
    (this.page.children[0] as THREE.Mesh).geometry.dispose();
  }
}
