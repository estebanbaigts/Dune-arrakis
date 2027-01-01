import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import type { Veil } from '../lighting/Daylight';
import { CLOUDS, type Shades } from '../lighting/Shades';
import { deckFragment } from '../shaders/cloud.glsl';
import type { Weather } from './Weather';

/** The layer they are in: how high its foot is and how thick it is, metres; the side of the tile their map repeats, metres. */
const LAYER = { foot: 1900, thick: 780, tile: 15000 } as const;
/** What carries them, up there, metres a second, towards the east and the south: whatever blows on the ground. */
const CARRIED = [17, 4.5] as const;
/** From none at all to a sky all covered: from where on a place of the map is a cloud. */
const FROM = { none: 1, all: -0.32 } as const;
/** The sky becomes one cloud from side to side: from that much of it on. */
const CLOSES = [0.55, 0.98] as const;
/** The same as in `deckPars`. */
const EDGE = 0.24;
/** Points along a side of what the game itself knows of the map. */
const KNOWN = 256;

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const through = (much: number) => Math.exp(-9 * much * much);

/**
 * Where the clouds are. One map, a tile of the ground, drawn once; the hour
 * says how far the wind has carried it, the weather how much of it is a cloud.
 */
export class Clouds implements Veil {
  readonly uniforms = {
    uDeck: { value: new THREE.Vector4(2, LAYER.foot, 1 / LAYER.tile, LAYER.thick) },
    uDeckAt: { value: new THREE.Vector3(0, 0, 1) },
    uBillows: { value: null as THREE.Texture | null },
  };
  mean = 1;
  closed = 0;
  dusty = 0;
  buried = 0;
  private known: Uint8Array | null = null;

  /** There are none before: the visit does without. */
  get ready() {
    return this.uniforms.uBillows.value !== null;
  }

  /** Draws the map. `billows`: a tile of noise, for what heaps up in them. */
  prepare(renderer: THREE.WebGLRenderer, shades: Shades, billows: THREE.Texture) {
    if (this.ready) return;
    this.uniforms.uBillows.value = billows;
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: deckFragment, depthTest: false, depthWrite: false });
    const quad = new FullScreenQuad(material);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(shades.map as unknown as THREE.WebGLRenderTarget, CLOUDS);
    quad.render(renderer);
    // the game must know when one hides the sun
    const small = new THREE.WebGLRenderTarget(KNOWN, KNOWN, { depthBuffer: false });
    renderer.setRenderTarget(small);
    quad.render(renderer);
    renderer.setRenderTarget(previous);
    const read = new Uint8Array(4 * KNOWN * KNOWN);
    void renderer
      .readRenderTargetPixelsAsync(small, 0, 0, KNOWN, KNOWN, read)
      .then(() => (this.known = read))
      .catch((e: unknown) => console.warn(e))
      .finally(() => {
        small.dispose();
        quad.dispose();
        material.dispose();
      });
  }

  /** `hour`: seconds since the first day. */
  update(hour: number, { cover, wind }: Weather) {
    this.dusty = wind * wind;
    const { uDeck, uDeckAt } = this.uniforms;
    const from = cover > 0.002 && this.ready ? FROM.none + (FROM.all - FROM.none) * cover : 2;
    uDeck.value.x = from;
    const [x, z] = CARRIED.map((v) => (((-v * hour) / LAYER.tile) % 1) + 1);
    // every place of the map is as frequent as any other: what they let through on average is a sum
    let mean = 0;
    for (let i = 0; i < 32; i++) mean += through(THREE.MathUtils.clamp(((i + 0.5) / 32 - from) / EDGE, 0, 1)) / 32;
    this.mean = mean;
    this.closed = from < 2 ? THREE.MathUtils.smoothstep(cover, ...CLOSES) : 0;
    uDeckAt.value.set(x, z, mean);
  }

  /** 0..1: how much of the sun they let through there. */
  over(x: number, y: number, z: number, sun: THREE.Vector3) {
    const { uDeck, uDeckAt } = this.uniforms;
    const { known } = this;
    if (uDeck.value.x > 1) return 1;
    if (!known) return this.mean;
    const k = (LAYER.foot - y) / Math.max(sun.y, 0.1);
    const at = (v: number, moved: number) => {
      const f = (v / LAYER.tile + moved) * KNOWN - 0.5;
      const i = Math.floor(f);
      return [((i % KNOWN) + KNOWN) % KNOWN, (((i + 1) % KNOWN) + KNOWN) % KNOWN, f - i];
    };
    const [a, b, u] = at(x + sun.x * k, uDeckAt.value.x);
    const [c, d, v] = at(z + sun.z * k, uDeckAt.value.y);
    const p = (i: number, j: number) => known[4 * (j * KNOWN + i)] / 255;
    const s = (p(a, c) * (1 - u) + p(b, c) * u) * (1 - v) + (p(a, d) * (1 - u) + p(b, d) * u) * v;
    return through(THREE.MathUtils.clamp((s - uDeck.value.x) / EDGE, 0, 1));
  }
}
