import * as THREE from 'three';
import { DWELLERS } from '../../content/folk';
import type { Cast } from '../company/Cast';
import type { Figure } from '../company/Figure';
import type { Body } from '../core/Temporal';
import { breathe } from '../core/gently';
import type { Journey } from '../play/Journey';
import type { Obstacle } from '../play/Walker';
import type { Site } from '../sietch/Site';
import type { Glow } from '../sietch/Walk';
import type { Land } from '../world/Land';
import { Dweller, type Someone } from './Dweller';

/** They are brought as one comes that near to the rock; they live as long as one is that near; asked for again so many seconds after they were lost on the way. */
const NEAR = { brought: 900, lives: 420, again: 20 } as const;
/**
 * What they may cost. `seen`: nobody sees them from farther, metres. `fine`: so many of the nearest in their finest size.
 * `suns`: how many shadows are drawn anew per picture, `shaded`: how many of them have one on the ground, and up to how far, metres.
 */
const COSTS = {
  computer: { seen: 260, fine: 2, suns: 2, shaded: 6, far: 45 },
  phone: { seen: 130, fine: 0, suns: 1, shaded: 2, far: 18 },
} as const;
/** Pixels: no taller than that in the picture, as the finest size is asked for from there (company/Fremen.ts). */
const MODEST = 235;
/** What the rock hides is looked for again after so many seconds; along the way to them, metres; so much rock in a row hides somebody. */
const HIDDEN = { again: 0.3, step: 1.5, thick: 3 } as const;
/** Seconds between two who greet. */
const GREETS = 3.5;
/** The great door is shut again once nobody was near it for so long, seconds; how near, metres. */
const SHUTS = { after: 80, near: 16 } as const;
/** So much of a sun comes to somebody at least, or their shadow is not worth drawing. */
const LIT = 0.03;
/** A craft lower than that is among them, metres; its hull, metres. */
const LOW = 9;
export const HULL = { long: 7.4, wide: 2.3 } as const;

/** Somebody one hears: where, how high their voice is, Hz, how much they speak now, 0..1. */
export interface Speaker {
  x: number;
  z: number;
  voice: number;
  speaks: number;
  index: number;
}

/** Those who live in the rock. Nothing of them is there until one comes near. */
export class Folk {
  readonly solid = new THREE.Group();
  readonly air = new THREE.Group();
  readonly all: Dweller[] = [];
  /** somebody says hello */
  onGreet: ((who: Speaker, guards: boolean) => void) | null = null;
  private coming = false;
  private failed = -Infinity;
  private lives = false;
  private greeted = -Infinity;
  private quiet = 0;
  private now = 0;
  private readonly costs;
  /** the great door: the middle of where they live */
  readonly heart: THREE.Vector3;
  private readonly view = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1.3);
  private readonly by: Dweller[] = [];

  constructor(private readonly site: Site, private readonly land: Land, private readonly uniforms: Record<string, THREE.IUniform>, private readonly box: THREE.BoxGeometry, private readonly cast: Cast, private readonly calm: boolean) {
    this.costs = cast.phone ? COSTS.phone : COSTS.computer;
    this.heart = site.gate.clone();
  }

  /** One after the other, while the game goes on. */
  private async bring() {
    if (this.coming || this.now - this.failed < NEAR.again) return;
    this.coming = true;
    try {
      const some = DWELLERS.filter((d) => d.phone || !this.cast.phone);
      for (const who of some.slice(this.all.length)) {
        const kind = await this.cast.call(who.look.who);
        const circle = DWELLERS.filter((d) => d.circle !== undefined && d.circle === who.circle);
        const one = new Dweller(who, DWELLERS.indexOf(who), circle.indexOf(who), circle.length, this.site, this.land, this.uniforms, this.box, this.calm);
        one.figure.dress(kind);
        one.figure.group.visible = false;
        this.solid.add(one.figure.group);
        this.air.add(one.shade.mesh);
        this.all.push(one);
        await breathe();
      }
    } catch (e) {
      console.warn(e);
      this.coming = false;
      this.failed = this.now;
    }
  }

  /** `hour`: seconds since the first day, the same for everyone; `guests`: the others who play, on their feet; `hulls`: their craft. */
  step(dt: number, hour: number, { eye, mode, walker, flight, report }: Journey, guests: Iterable<Readonly<THREE.Vector3>>, hulls: Obstacle[]) {
    this.now += dt;
    const far = this.site.on ? Math.hypot(eye.x - this.heart.x, eye.z - this.heart.z) : Infinity;
    if (far < NEAR.brought) void this.bring();
    const lives = far < NEAR.lives;
    if (lives && !this.lives) for (const d of this.all) d.appear();
    this.lives = lives;
    if (!lives) return;
    const others: Someone[] = [];
    if (mode === 'walking' || mode === 'kneeling' || mode === 'riding' || mode === 'sailing') others.push({ x: walker.position.x, z: walker.position.z, plays: true });
    for (const { x, z } of guests) others.push({ x, z, plays: true });
    if (report.height < LOW || mode === 'walking') {
      const { x, z } = flight.position;
      if (flight.position.y - this.land.height(x, z) < LOW) hulls.push({ x, z, heading: flight.heading, ...HULL });
    }
    let knocks = false;
    for (const d of this.all) {
      d.step(dt, hour, others, this.all, hulls, () => {
        if (this.now - this.greeted < GREETS) return false;
        this.greeted = this.now;
        this.onGreet?.(this.speaker(d), d.told.guards ?? false);
        return true;
      });
      d.looked += dt;
      knocks ||= d.knocks;
    }
    this.mind(dt, knocks, others);
  }

  /** Those of the rock open its door as they come, and shut it once nobody needs it. Everyone sees it at the same moment, whoever says it first. */
  private mind(dt: number, knocks: boolean, others: readonly Someone[]) {
    const { site } = this;
    const { x, z } = site.gate;
    const near = (a: number, b: number) => Math.hypot(a - x, b - z) < SHUTS.near;
    if (knocks || others.some((o) => near(o.x, o.z)) || this.all.some((d) => !d.told.guards && near(d.at.x, d.at.y))) this.quiet = 0;
    else this.quiet += dt;
    if (knocks && !site.wide) site.push();
    else if (site.wide && this.quiet > SHUTS.after && !this.calm && this.all.length) site.push();
  }

  private speaker({ at, told, speaks, index }: Dweller): Speaker {
    return { x: at.x, z: at.y, voice: told.voice, speaks, index };
  }

  /** Those one may hear from there, the nearest ones first. */
  speakers(x: number, z: number, near: number): Speaker[] {
    if (!this.lives) return [];
    const far = (s: { x: number; z: number }) => Math.hypot(s.x - x, s.z - z);
    return this.all.filter((d) => d.speaks > 0.05).map((d) => this.speaker(d)).filter((s) => far(s) < near).sort((a, b) => far(a) - far(b));
  }

  /** Those one could walk into there: they are as solid as the others who play. */
  *close(at: Readonly<THREE.Vector3>, near: number): Generator<Figure> {
    if (this.lives) for (const d of this.all) if (Math.hypot(d.at.x - at.x, d.at.y - at.z) < near && d.seen) yield d.figure;
  }

  /** In the picture, as this eye sees them; those who are go to `bodies`. True: one of them is. */
  draw(dt: number, renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera, sun: THREE.Vector3, focal: number, light: ((at: THREE.Vector3, glow: Glow) => void) | null, bodies: Body[]) {
    const eye = this.v.setFromMatrixPosition(camera.matrixWorld);
    const { by, costs, view, ball } = this;
    by.length = 0;
    view.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const d of this.all) {
      d.figure.group.visible = d.shade.mesh.visible = false;
      const was = d.seen;
      d.seen = false;
      if (!this.lives) continue;
      const y = this.land.height(d.at.x, d.at.y);
      ball.center.set(d.at.x, y + 0.9, d.at.y);
      d.away = ball.center.distanceTo(eye);
      if (d.away > costs.seen || (d.away > 3 && !view.intersectsSphere(ball))) continue;
      if (d.looked > HIDDEN.again) {
        d.looked = 0.1 * HIDDEN.again * (d.index % 5); // not all of them in the same picture
        d.hidden = this.hides(eye, ball.center);
      }
      if (d.hidden) continue;
      d.seen = true;
      if (!was) {
        d.figure.appear();
        d.stale = Infinity;
      }
      by.push(d);
    }
    by.sort((a, b) => a.away - b.away);
    by.forEach((d, i) => {
      const { figure } = d;
      d.move(dt);
      figure.see(d.away, i < costs.fine ? focal : Math.min(focal, (MODEST * Math.max(d.away, 0.5)) / 1.9));
      light?.(figure.waist, figure.glow.uGlow.value);
      figure.group.visible = true;
      bodies.push(figure);
      d.stale++;
    });
    this.shade(renderer, sun, eye);
    return by.length > 0;
  }
  private readonly v = new THREE.Vector3();

  /** The shadows cost the most: a few of them per picture, those that are the most out of date. */
  private shade(renderer: THREE.WebGLRenderer, sun: THREE.Vector3, eye: THREE.Vector3) {
    const { costs } = this;
    const some = this.by.filter((d) => d.away < costs.far).slice(0, costs.shaded);
    const lit = (d: Dweller) => {
      const [above, below, side] = d.figure.glow.uGlow.value;
      return above.w > 0.5 ? below.w > LIT : side.w > LIT;
    };
    const due = (d: Dweller) => (d.stale === Infinity ? 1e6 / (1 + d.away) : !lit(d) ? 0 : (d.stale * (d.standing ? 1 : 6)) / (3 + d.away));
    const now = [...some].sort((a, b) => due(b) - due(a)).slice(0, costs.suns);
    for (const d of now) {
      if (due(d) < 0.3) continue;
      d.figure.shade(renderer, d.figure.sunward(sun));
      d.stale = 0;
    }
    for (const d of some) if (d.stale !== Infinity) d.shade.lay(d.figure.waist, d.figure.reach, d.figure.sunward(sun), this.land, eye);
  }

  /** Is there rock between the eye and somebody? The map of its walls says so, for an eye that is between them. */
  private hides(eye: Readonly<THREE.Vector3>, at: Readonly<THREE.Vector3>) {
    const { walk, sietch } = this.site;
    const level = sietch.told.level;
    const deep = (p: Readonly<THREE.Vector3>) => walk.own(p.x, p.z)[1];
    const inside = deep(at) > 60;
    // from over the walls one sees into the court, never into the hall
    if (eye.y > level + 14 && !(deep(eye) > 60 && eye.y < level + 45)) return inside;
    const [dx, dz] = [at.x - eye.x, at.z - eye.z];
    const far = Math.hypot(dx, dz);
    let rock = 0;
    for (let s = HIDDEN.step; s < far - 1; s += HIDDEN.step) {
      const [x, z] = [eye.x + (dx * s) / far, eye.z + (dz * s) / far];
      const wall = walk.wall(x, z);
      // the water is a wall for who walks, not for who looks
      const [, b] = walk.own(x, z);
      const door = Math.abs(b - 58) < HIDDEN.step / 2 + 0.05 && sietch.open < 0.02;
      if (door) return true;
      rock = wall !== null && wall < 0 && walk.pool(x, z) > 0.5 ? rock + HIDDEN.step : 0;
      if (rock >= HIDDEN.thick) return true;
    }
    return false;
  }

  /** One goes back to the visit. */
  rest() {
    this.lives = false;
    for (const d of this.all) d.seen = d.figure.group.visible = d.shade.mesh.visible = false;
  }

  dispose() {
    for (const d of this.all) d.dispose();
  }
}
