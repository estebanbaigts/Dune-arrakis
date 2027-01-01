import * as THREE from 'three';
import type { Gather } from '../play/Gather';
import { MIDDLE } from '../play/Gather';
import type { Daylight } from '../lighting/Daylight';
import { Grains } from './grains';
import { Lens } from './Lens';
import { Spice } from './Spice';

/** How finely the grains are drawn: samples for each point; how much of the finished picture's size, at least and at most. */
const FINE = { computer: { samples: 4, least: 0.6, most: 1 }, phone: { samples: 4, least: 0.55, most: 0.85 } } as const;
/** Opening of the lens, metres: 35 millimetres at f/9. */
const OPENING = 0.0039;
/** The desert, as one saw it last, grows as one comes closer; the grains shrink as one leaves them. */
const GROWS = 0.55;
/** Grains that jump when what comes makes the sand tremble: how many places per second, how high. */
const TREMBLES = { rate: 9, strong: 0.5 } as const;
/** Points of the tile of the ripples one may kneel at. */
const SPOTS = 1024;

/** What one sees on one's knees: the spice, through a lens. It takes the place of the desert, and gives it back. */
export class Close {
  readonly spice: Spice;
  readonly lens: Lens;
  readonly camera = new THREE.PerspectiveCamera(36, 1.6, 0.004, 80);
  private readonly fine;
  private kneels = -1;
  /** no sand flies over it */
  readonly nothing = Object.assign(new THREE.DataTexture(new Uint8Array(4), 1, 1), { needsUpdate: true });

  static async load(base: string, ripples: THREE.Texture, around: THREE.Texture, phone: boolean) {
    return new Close(new Spice(await Grains.load(base), ripples, { value: around }, phone ? 'phone' : 'computer'), phone);
  }

  private constructor(spice: Spice, phone: boolean) {
    this.spice = spice;
    this.fine = FINE[phone ? 'phone' : 'computer'];
    this.lens = new Lens(spice.uniforms, this.fine.samples);
    spice.uniforms.uOptics.value.x = OPENING;
  }

  private open = 1;

  /** One has just knelt: the ground of that place, lit as it is there; `open`: 0..1, how much of the sun the clouds let through. */
  private settle(renderer: THREE.WebGLRenderer, gather: Gather, light: Daylight, open: number) {
    this.kneels = gather.looks;
    this.open = open;
    this.spice.light(light.uniforms, gather.sunny * open);
    const { seed } = gather;
    this.spice.settle(renderer, [(seed * 37) % SPOTS, (seed * 61) % SPOTS], seed, gather.seen, MIDDLE);
  }

  /** The next picture of it, `width` x `height` points at `scale`; `quake`: 0..1; `open`: 0..1, how much of the sun the clouds let through. */
  draw(renderer: THREE.WebGLRenderer, dt: number, gather: Gather, light: Daylight, how: { open: number; quake: number; width: number; height: number; scale: number }) {
    const { spice, lens, camera } = this;
    if (this.kneels !== gather.looks) this.settle(renderer, gather, light, how.open);
    else if (Math.abs(how.open - this.open) > 0.04) this.spice.light(light.uniforms, gather.sunny * (this.open = how.open)); // the shade of a cloud goes over it
    lens.resize(how.width, how.height, THREE.MathUtils.clamp(how.scale, this.fine.least, this.fine.most));
    for (const { from, to, was, is, press } of gather.strokes) spice.rake(renderer, from, to, was, is, press);
    if (gather.strokes.length) spice.touch(gather.hand.x, gather.hand.y, gather.speed.x, gather.speed.y);
    gather.strokes.length = 0;
    if (Math.random() < how.quake * TREMBLES.rate * dt) spice.touch(MIDDLE[0] + 160 * (Math.random() - 0.5), MIDDLE[1] + 160 * (Math.random() - 0.5), 0, 0, how.quake * TREMBLES.strong);
    spice.wind = gather.calm ? 0 : 1;
    spice.uniforms.uOptics.value.y = gather.pose(camera);
    spice.update(dt, camera, lens.height);
    lens.draw(renderer, spice.scene, spice.air, spice.powder, camera);
  }

  /** What is seen in the end: some of the grains, some of the desert. */
  over(renderer: THREE.WebGLRenderer, gather: Gather, desert: THREE.Texture, veils: THREE.Texture) {
    const { share, calm } = gather;
    const rises = gather.grip === 'rises';
    return this.lens.blend(renderer, desert, veils, share, rises || calm ? 1 : 1 + GROWS * share, rises && !calm ? 1 / (1 + GROWS * (1 - share)) : 1);
  }

  /** The first time it draws something a graphics card stops for a moment: once, where nobody sees it. */
  *rehearse(renderer: THREE.WebGLRenderer, light: Daylight): Generator<void> {
    this.spice.bake(renderer);
    yield;
    this.spice.light(light.uniforms, 1);
    this.spice.settle(renderer, [706, 548], 4, 1, MIDDLE);
    yield;
    const { camera } = this;
    camera.position.set(-0.034, 0.066, 0.06);
    camera.lookAt(0.018, 0, -0.062);
    this.lens.resize(64, 48, 1);
    this.spice.update(0.1, camera, 48);
    this.lens.draw(renderer, this.spice.scene, this.spice.air, this.spice.powder, camera);
    yield;
    this.spice.rake(renderer, new THREE.Vector2(0, 0), new THREE.Vector2(4, 0), new THREE.Vector2(0, 1), new THREE.Vector2(0, 1), 1);
    this.lens.blend(renderer, this.nothing, this.nothing, 1, 1, 1);
    renderer.setRenderTarget(null);
  }

  async compile(renderer: THREE.WebGLRenderer) {
    await Promise.all([this.spice.compile(renderer, this.camera), this.lens.compile(renderer)]);
  }

  dispose() {
    this.spice.dispose();
    this.lens.dispose();
    this.nothing.dispose();
  }
}
