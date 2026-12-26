import { forwardRef, useImperativeHandle, useRef } from 'react';
import type { Journey } from '../experience/play/Journey';
import { RULES } from '../experience/arms/kinds';
import { useWords } from '../content/words';

/** It says for so many seconds that a shot has hit someone. */
const HITS = 0.18;
/** Fewer rounds than this share of what it holds: they are written in amber. */
const FEW = 0.25;
/** The four marks are never closer to the middle, pixels, nor farther. */
const OPEN = [5, 90] as const;

export interface ReticleHandle {
  update(journey: Journey): void;
}

/** What one sees of the arm in one's hands over the picture: where it may shoot, through its glass, what is left in it. */
export const Reticle = forwardRef<ReticleHandle, { touch: boolean; onLoad(): void }>(function Reticle({ touch, onLoad }, ref) {
  const words = useWords();
  const marks = useRef<SVGSVGElement>(null);
  const glass = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLButtonElement>(null);
  const was = useRef({ look: '', left: '' });

  useImperativeHandle(ref, () => ({
    update({ arms, fov, report: r }) {
      if (!marks.current || !glass.current || !left.current) return;
      const out = arms !== null && arms.drawn && arms.out > 0.6 && r.mode === 'walking';
      const deep = out ? arms.glass : 0;
      glass.current.style.opacity = deep.toFixed(2);
      const k = was.current;
      // the marks: gone once one looks along the arm itself, all but the one that tells of a hit
      const look = !out ? 'reticle' : ['reticle', 'is-out', arms.sight.on && (arms.sight.friend ? 'is-friend' : 'is-foe'), arms.struck < HITS && 'is-hit', (arms.aim > 0.4 || arms.low > 0.5 || arms.loading !== null) && 'is-aimed'].filter(Boolean).join(' ');
      if (look !== k.look) marks.current.setAttribute('class', (k.look = look));
      if (out) {
        const open = (arms.stray / Math.tan((fov * Math.PI) / 360)) * (innerHeight / 2);
        marks.current.style.setProperty('--open', `${Math.min(Math.max(open, OPEN[0]), OPEN[1]).toFixed(1)}px`);
      }
      const { holds } = arms ? RULES[arms.kind] : { holds: 1 };
      const said = !out ? '' : `${arms.loading !== null ? 'loads' : r.rounds <= FEW * holds ? 'few' : ''}|${words.arms.names[arms.kind]}|${r.rounds}`;
      if (said === k.left) return;
      k.left = said;
      const [state, name, rounds] = said.split('|');
      left.current.hidden = !said;
      left.current.className = `rounds is-${state}`;
      left.current.innerHTML = said ? `<span></span><b></b><i>${holds}</i>` : '';
      if (said) {
        left.current.children[0].textContent = name;
        left.current.children[1].textContent = rounds;
      }
    },
  }), [words]);

  return (
    <>
      <div ref={glass} className="glass" aria-hidden="true">
        <svg viewBox="-100 -100 200 200">
          <circle className="rim" r="98" />
          {/* a hair to each side and one from below; the dunes far away are measured against the steps of the last */}
          <path d="M-96 0H-14M14 0H96M0 96V10M-3 0H3M0 -3V3" />
          <path className="steps" d="M-5 20H5M-4 32H4M-5 46H5M-3.5 62H3.5M-40 -2.4V2.4M-27 -2.4V2.4M40 -2.4V2.4M27 -2.4V2.4" />
          <path className="arch" d="M-14 0A14 14 0 0 1 14 0" />
        </svg>
      </div>
      <svg ref={marks} className="reticle" viewBox="-60 -60 120 120" aria-hidden="true">
        <path className="mark" d="M0 0V-7" />
        <path className="mark" d="M0 0H7" />
        <path className="mark" d="M0 0V7" />
        <path className="mark" d="M0 0H-7" />
        <circle r="1.3" />
        <path className="hit" d="M-13 -13L-7 -7M13 -13L7 -7M-13 13L-7 7M13 13L7 7" />
      </svg>
      <button ref={left} type="button" className="rounds" hidden tabIndex={-1} aria-label={touch ? words.arms.load : undefined} disabled={!touch} onPointerUp={onLoad} />
    </>
  );
});
