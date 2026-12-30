import type { Words } from '../content/words';
import type { Mark } from '../experience/company/Company';

/** Closer than this, metres, the distance says nothing. */
const CLOSE = 12;
/** What is written at the border keeps this far from it, pixels. */
const INSIDE = 74;
/** Words and buttons that are there already: nobody's name is written over them. Where they are is read again every so many milliseconds. */
const TAKEN = '.cockpit :is(.compass, button, .say-line, .teach, .flight, .news, .talk-key)';
const READ = 400;

interface Shown {
  el: HTMLElement;
  says: HTMLElement;
  who: HTMLElement;
  far: HTMLElement;
  way: HTMLElement;
  text: string;
  speaks: boolean;
  side: string;
  /** how large it is, pixels; it would lie over something else */
  wide: number;
  tall: number;
  under: boolean;
}

/** How far someone is, in words; nothing when they are closer than `close`, metres. */
export const far = (away: number, close = CLOSE) => (away < close ? '' : away < 995 ? `${away < 100 ? Math.round(away) : Math.round(away / 10) * 10} m` : `${(away / 1000).toFixed(1)} km`);

/** The names of the others, over their heads, and what they just said; the places they mean; the way to both, out of sight. */
export class Names {
  private readonly shown = new Map<number, Shown>();
  private taken: DOMRect[] = [];
  private read = -Infinity;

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
    return { el, says, who, far: away, way, text: '', speaks: false, side: '', wide: 90, tall: 34, under: false };
  }

  /** Where the rest of the screen is, and how large each name is: all at once, seldom, since the page is laid out for it. */
  private look() {
    const now = performance.now();
    if (now - this.read < READ) return;
    this.read = now;
    const { left, top } = this.page.getBoundingClientRect();
    this.taken = [...document.querySelectorAll(TAKEN)].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 1 && r.height > 1).map((r) => new DOMRect(r.x - left, r.y - top, r.width, r.height));
    for (const s of this.shown.values()) [s.wide, s.tall] = [s.el.offsetWidth, s.el.offsetHeight];
  }

  update(marks: readonly Mark[], { together, talk }: Words) {
    const seen = new Set<number>();
    if (marks.length) this.look();
    const { clientWidth: w, clientHeight: h } = this.page;
    for (const m of marks) {
      seen.add(m.id);
      let s = this.shown.get(m.id);
      if (!s) this.shown.set(m.id, (s = this.make(m.there !== null)));
      const one = m.name || together.unnamed(m.place + 1);
      // over a place, only who means it
      const what = m.there && (talk.spots[m.there] ?? talk.spots.there!);
      const name = !what ? one : m.mine ? what : talk.there(what, one);
      const says = m.says ? (m.says.call ? talk.calls[m.says.call] : m.says.text) : '';
      const metres = far(m.away) + (m.turn === null && (m.friend || m.foe || m.shame) ? `, ${together.sides[m.shame ? 'shame' : m.friend ? 'friend' : 'foe']}` : '');
      const text = `${says}|${name}|${metres}|${m.turn !== null}`;
      if (text !== s.text) {
        s.text = text;
        s.says.textContent = says;
        s.who.textContent = name;
        s.far.textContent = metres;
        s.el.classList.toggle('is-out', m.turn !== null);
      }
      const side = m.there ? '' : m.shame || m.hostile ? 'is-traitor' : m.friend ? 'is-friend' : m.foe ? 'is-foe' : '';
      if (side !== s.side) {
        s.el.classList.remove('is-traitor', 'is-friend', 'is-foe');
        if ((s.side = side)) s.el.classList.add(side);
      }
      if (m.speaks !== s.speaks) s.el.classList.toggle('is-heard', (s.speaks = m.speaks));
      if (m.turn !== null) s.way.style.transform = `rotate(${(-m.turn).toFixed(3)}rad)`;
      const x = m.turn === null ? m.x * w : Math.min(Math.max(m.x * w, INSIDE), w - INSIDE);
      const y = m.y * h;
      s.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${m.turn === null ? -100 : -50}%)`;
      // what someone says, or a place they mean, is shown all the same
      const [left, top] = [x - s.wide / 2, y - (m.turn === null ? s.tall : s.tall / 2)];
      const under = !says && !m.there && this.taken.some((r) => left < r.right && left + s.wide > r.left && top < r.bottom && top + s.tall > r.top);
      if (under !== s.under) s.el.classList.toggle('is-under', (s.under = under));
    }
    for (const [id, { el }] of this.shown) {
      if (seen.has(id)) continue;
      el.remove();
      this.shown.delete(id);
    }
  }
}
