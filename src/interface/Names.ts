import type { Words } from '../content/words';
import type { Mark } from '../experience/company/Company';

/** Closer than this, metres, the distance says nothing. */
const CLOSE = 12;
/** What is written at the border keeps this far from it, pixels. */
const INSIDE = 74;

interface Shown {
  el: HTMLElement;
  says: HTMLElement;
  who: HTMLElement;
  far: HTMLElement;
  way: HTMLElement;
  text: string;
  speaks: boolean;
  side: string;
}

/** How far someone is, in words; nothing when they are closer than `close`, metres. */
export const far = (away: number, close = CLOSE) => (away < close ? '' : away < 995 ? `${away < 100 ? Math.round(away) : Math.round(away / 10) * 10} m` : `${(away / 1000).toFixed(1)} km`);

/** The names of the others, over their heads, and what they just said; the places they mean; the way to both, out of sight. */
export class Names {
  private readonly shown = new Map<number, Shown>();

  constructor(private readonly page: HTMLElement) {}

  private make(there: boolean): Shown {
    const el = document.createElement('p');
    const [says, waves, who, away, way] = ['says', 'waves', 'who', 'far', 'way'].map((name) => {
      const span = document.createElement('span');
      span.className = name;
      el.append(span);
      return span;
    });
    waves.append(...[0, 1, 2].map(() => document.createElement('i')));
    el.classList.toggle('is-there', there);
    this.page.append(el);
    return { el, says, who, far: away, way, text: '', speaks: false, side: '' };
  }

  update(marks: readonly Mark[], { together, talk }: Words) {
    const seen = new Set<number>();
    const { clientWidth: w, clientHeight: h } = this.page;
    for (const m of marks) {
      seen.add(m.id);
      let s = this.shown.get(m.id);
      if (!s) this.shown.set(m.id, (s = this.make(m.there)));
      const one = m.name || together.unnamed(m.place + 1);
      // over a place, only who means it
      const name = !m.there ? one : m.mine ? talk.mine : talk.there(one);
      const says = m.says ? (m.says.call ? talk.calls[m.says.call] : m.says.text) : '';
      const metres = far(m.away);
      const text = `${says}|${name}|${metres}|${m.turn !== null}`;
      if (text !== s.text) {
        s.text = text;
        s.says.textContent = says;
        s.who.textContent = name;
        s.far.textContent = metres;
        s.el.classList.toggle('is-out', m.turn !== null);
      }
      const side = m.there ? '' : m.shame || m.hostile ? 'is-traitor' : m.friend ? 'is-friend' : '';
      if (side !== s.side) {
        s.el.classList.remove('is-traitor', 'is-friend');
        if ((s.side = side)) s.el.classList.add(side);
      }
      if (m.speaks !== s.speaks) s.el.classList.toggle('is-heard', (s.speaks = m.speaks));
      if (m.turn !== null) s.way.style.transform = `rotate(${(-m.turn).toFixed(3)}rad)`;
      const x = m.turn === null ? m.x * w : Math.min(Math.max(m.x * w, INSIDE), w - INSIDE);
      s.el.style.transform = `translate(${x.toFixed(1)}px, ${(m.y * h).toFixed(1)}px) translate(-50%, ${m.turn === null ? -100 : -50}%)`;
    }
    for (const [id, { el }] of this.shown) {
      if (seen.has(id)) continue;
      el.remove();
      this.shown.delete(id);
    }
  }
}
