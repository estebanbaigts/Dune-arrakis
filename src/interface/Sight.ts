import type { Experience } from '../experience/core/Experience';
import type { Journey } from '../experience/play/Journey';

/** Alone, it goes away so many seconds after the last shot; with others there is always someone to aim at. */
const STAYS = 2.5;
/** It says for so many seconds that a bolt has hit someone. */
const HITS = 0.16;

/** Where the guns point, on the picture: what they aim at, how hot they are, whether they hit. */
export class Sight {
  private readonly heat: SVGCircleElement;
  private was = '';
  private seen = 0;

  constructor(private readonly svg: SVGSVGElement) {
    this.heat = svg.querySelector('.heat')!;
  }

  update(world: Experience, { guns, report: r }: Journey, dt: number, alone: boolean) {
    if (!guns) return;
    const { sight, heat, hot, blocked } = guns;
    const at = ((r.mode === 'flying' && !r.down) || r.mode === 'riding' || (r.mode === 'sailing' && (r.sails === 'flies' || r.sails === 'rises' || r.helm === 'anvil'))) && !r.felled && r.stirs !== 'takes' && (!alone || guns.since < STAYS || heat > 0) ? world.aimed() : null;
    this.seen += ((at ? 1 : 0) - this.seen) * (1 - Math.exp(-dt * (at ? 14 : 5)));
    this.svg.style.opacity = this.seen.toFixed(2);
    if (!at) return;
    this.svg.style.transform = `translate(${(at.x * innerWidth).toFixed(1)}px, ${(at.y * innerHeight).toFixed(1)}px)`;
    this.heat.style.strokeDashoffset = (1 - (blocked > 0 ? 1 : heat)).toFixed(3);
    const now = ['sight', sight.on && (sight.friend ? 'is-friend' : 'is-foe'), (hot || blocked > 0) && 'is-hot', guns.struck < HITS && 'is-hit'].filter(Boolean).join(' ');
    if (now !== this.was) this.svg.setAttribute('class', (this.was = now));
  }
}
