import type { Mark } from '../experience/company/Company';

/** Closer than this, metres, the distance says nothing. */
const CLOSE = 12;

/** The names of the others, over their heads. */
export class Names {
  private readonly shown = new Map<number, { el: HTMLElement; who: HTMLElement; far: HTMLElement; text: string }>();

  constructor(private readonly page: HTMLElement) {}

  update(marks: readonly Mark[], nobody: (place: number) => string) {
    const seen = new Set<number>();
    const { clientWidth: w, clientHeight: h } = this.page;
    for (const m of marks) {
      seen.add(m.id);
      let s = this.shown.get(m.id);
      if (!s) {
        const el = document.createElement('p');
        const [who, far] = [document.createElement('span'), document.createElement('span')];
        el.append(who, far);
        this.page.append(el);
        this.shown.set(m.id, (s = { el, who, far, text: '' }));
      }
      const metres = m.away < CLOSE ? '' : m.away < 995 ? `${m.away < 100 ? Math.round(m.away) : Math.round(m.away / 10) * 10} m` : `${(m.away / 1000).toFixed(1)} km`;
      const name = m.name || nobody(m.place);
      const text = `${name}|${metres}`;
      if (text !== s.text) {
        s.text = text;
        s.who.textContent = name;
        s.far.textContent = metres;
      }
      s.el.style.transform = `translate(${(m.x * w).toFixed(1)}px, ${(m.y * h).toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const [id, { el }] of this.shown) {
      if (seen.has(id)) continue;
      el.remove();
      this.shown.delete(id);
    }
  }
}
