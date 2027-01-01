import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { shadesPack, shadesRelief } from '../shaders/shades.glsl';
import type { Land } from '../world/Land';
import type { Relief } from '../world/Relief';
import { Bounce } from './Bounce';
import { fromAbove, pair, Sweep } from './Sweep';
import { Turns } from './Turns';

/** Points along a side of each picture. */
const SIZE = 1024;
/** The surroundings have two of them. */
const AROUND = 4;
/** The last one is not of the dunes: what hides the sun from up there (weather/Clouds.ts). A tile, it goes on and on. */
export const CLOUDS = 6;
/** How far the finest relief looks for a crest, in points: the relief of the erg tells what stands beyond. */
const NEAR = 512;
/** The surroundings are made anew once the eye is that far from their middle, and at once when it is really far: shares of their side. */
const STRAY = 0.09;
const LOST = 0.28;
/** The sun has moved, radians: a fraction of its own width. */
const MOVED = 0.0004;
/** Passes per picture while the sun moves; while it only follows its way across the sky, that far behind at most, radians. */
const PASSES = 4;
const BEHIND = 0.02;

/**
 * What the sun does to the dunes: their shadows, and the light they throw back
 * at one another. The sun is so low that shadows run for kilometres. They are
 * computed on the relief itself, seen from above, in three pictures: the erg,
 * the country around it, and on the finest relief the surroundings of the eye,
 * which follow it (a crest is as sharp as a blade: on a relief with a point
 * every eight metres it loses a metre or two, and the sun gets through where
 * Blender leaves the slope in the shade).
 *
 * Fifty passes in all. While the sun moves they are done a few per picture,
 * behind what is seen, and the eye glides from one state to the next (`Turns`):
 * between two heights of the sun, the altitude where the shade ends moves in a
 * straight line, so nothing jumps and nothing is late to be drawn.
 */
export class Shades {
  readonly bounce: Bounce;
  readonly uniforms;
  /** pictures until all is as the sun wants it */
  settled = true;
  /** the sun has hardly moved: what is seen now is nearly as it wants it */
  close = true;
  private readonly erg = new Turns(0);
  private readonly country = new Turns(2);
  private readonly around = new Turns(AROUND);
  /** the surroundings in each of their two pictures: middle (east, north) and side, metres */
  private readonly places = [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 0, 1)];
  readonly map = new THREE.WebGLArrayRenderTarget(SIZE, SIZE, CLOUDS + 1, {
    type: THREE.HalfFloatType,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
  });
  /** the passes over the erg keep theirs: what is made afterwards starts from their result */
  private readonly wide = pair(SIZE);
  private readonly work = pair(SIZE);
  private readonly near = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.FloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  private readonly sweep = new Sweep();
  private readonly quad = new FullScreenQuad();
  private readonly cut: THREE.ShaderMaterial;
  private readonly pack: THREE.ShaderMaterial;
  private readonly beyond: Relief;
  /** the sun of the last passes */
  private readonly sun = new THREE.Vector3(9, 9, 9);
  private readonly eye = new THREE.Vector3();
  /** the passes still to come */
  private making: Generator<void> | null = null;
  /** pictures it takes to do them all: as long as going from one state to the next */
  private round = 12;
  private spent = 0;

  /** `relief`: the erg from afar. `fine`: detail of the light the dunes send back. */
  constructor(private readonly land: Land, private readonly relief: Relief, fine: number) {
    // dunes a few kilometres away: their shadows do not need more than a point every thirty metres
    this.beyond = land.country.relief(SIZE, land.radius);
    this.bounce = new Bounce(relief, fine);
    const { uFineHeights, uFineScale, uBend } = land.uniforms;
    this.cut = fromAbove(shadesRelief, { uHeights: uFineHeights, uScale: uFineScale, uCorner: { value: new THREE.Vector2() }, uBend });
    this.pack = fromAbove(shadesPack, { uFrom: { value: null }, uRelief: { value: null }, uFarther: { value: null }, uPlace: { value: new THREE.Vector4() } });
    this.uniforms = {
      uShades: { value: this.map.texture },
      uErgAt: { value: this.erg.at },
      uCountryAt: { value: this.country.at },
      uAroundAt: { value: this.around.at },
      uAround: { value: this.places },
      ...this.bounce.uniforms,
    };
  }

  /** `now`: all at once, for a picture that must be exact. */
  update(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye: THREE.Vector3, now: boolean) {
    const turns = [this.erg, this.country, this.around, this.bounce.turns];
    const middle = this.places[this.around.at.y - AROUND];
    this.eye.copy(eye);
    const turned = this.sun.distanceTo(sun);
    const away = Math.max(Math.abs(eye.x - middle.x), Math.abs(-eye.z - middle.y)) / (SIZE * this.land.erg.cell);
    now ||= away > LOST;
    this.close = turned < BEHIND;
    for (const t of turns) t.step(now ? 1 : 1 / this.round);
    if (now) this.making = null; // begun for another moment
    if (!this.making) {
      if (turned > (now ? 1e-7 : MOVED)) {
        this.making = this.all(renderer, this.sun.copy(sun));
        this.spent = 0;
      } else if (away > (now ? 0 : STRAY)) this.making = this.surroundings(renderer);
    }
    if (this.making) {
      const previous = renderer.getRenderTarget();
      this.spent++;
      const passes = this.close && away < STRAY ? 1 : PASSES;
      for (let i = 0; this.making && (now || i < passes); i++) if (this.making.next().done) this.making = null;
      renderer.setRenderTarget(previous);
      if (now) for (const t of turns) t.step(1);
    }
    this.settled = !this.making && turns.every((t) => t.free);
  }

  /** How far the sun is from where it was when all this was made, radians. */
  far(sun: THREE.Vector3) {
    return this.sun.distanceTo(sun);
  }

  /** The sand is no longer what it was: everything is to be made anew. */
  renew() {
    this.making = null;
    this.sun.set(9, 9, 9);
  }

  private *all(renderer: THREE.WebGLRenderer, sun: THREE.Vector3): Generator<void> {
    const shadow = yield* this.sweep.passes(renderer, this.relief, sun, this.wide);
    this.pack.uniforms.uFarther.value = shadow;
    yield* this.write(renderer, this.erg, shadow, this.relief.texture);
    yield* this.surroundings(renderer);
    yield* this.bounce.passes(renderer, sun, shadow);
    yield* this.write(renderer, this.country, yield* this.sweep.passes(renderer, this.beyond, sun, this.work), this.beyond.texture);
    if (this.spent > 1) this.round = this.spent;
  }

  private *surroundings(renderer: THREE.WebGLRenderer): Generator<void> {
    const { cell, extent, size } = this.land.erg;
    const corner = [this.eye.x, -this.eye.z].map((v) => Math.round((v / extent + 0.5) * size) - SIZE / 2);
    this.cut.uniforms.uCorner.value.set(corner[0], corner[1]);
    this.draw(renderer, this.cut, this.near);
    yield;
    const relief = { texture: this.near.texture, size: SIZE, extent: SIZE * cell, cell, tall: this.relief.tall };
    yield* this.write(renderer, this.around, yield* this.sweep.passes(renderer, relief, this.sun, this.work, NEAR), relief.texture, corner);
  }

  /** Puts a finished shadow and its relief in the place nobody looks at. `corner`: first point of the surroundings. */
  private *write(renderer: THREE.WebGLRenderer, to: Turns, from: THREE.Texture, relief: THREE.Texture, corner?: number[]): Generator<void> {
    while (!to.free) yield;
    const u = this.pack.uniforms;
    const { cell, extent } = this.land.erg;
    u.uFrom.value = from;
    u.uRelief.value = relief;
    u.uPlace.value.w = corner ? 1 : 0;
    if (corner) {
      const k = cell / this.relief.cell;
      u.uPlace.value.set((corner[0] + 0.5) * k - 0.5, (corner[1] + 0.5) * k - 0.5, k, 1);
      const [east, north] = corner.map((i) => (i + SIZE / 2) * cell - extent / 2);
      this.places[to.next - AROUND].set(east, north, SIZE * cell);
    }
    this.draw(renderer, this.pack, this.map, to.next);
    to.turn();
    yield;
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | THREE.WebGLArrayRenderTarget, layer = 0) {
    this.quad.material = material;
    renderer.setRenderTarget(to as THREE.WebGLRenderTarget, layer);
    this.quad.render(renderer);
  }

  dispose() {
    for (const t of [this.map, ...this.wide, ...this.work, this.near]) t.dispose();
    this.beyond.texture.dispose();
    this.bounce.dispose();
    this.sweep.dispose();
    this.cut.dispose();
    this.pack.dispose();
    this.quad.dispose();
  }
}
