import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef } from 'react';
import { PROFILE } from '../content/profile';
import { SCENES } from '../content/scenes';
import { useWords } from '../content/words';

export interface ProgressLineHandle {
  /** share of the line already drawn while the desert loads */
  load(share: number): void;
  /** place along the journey, counted in scenes */
  travel(scene: number): void;
}

const W = 1000;
const H = 46;

/** A point of the profile, `scene` counted from 0 (fractions allowed). */
function along(scene: number): readonly [number, number] {
  const f = ((scene + 0.35) / SCENES.length) * (PROFILE.length - 1);
  const i = Math.min(Math.floor(f), PROFILE.length - 2);
  const t = f - i;
  return [PROFILE[i][0] + (PROFILE[i + 1][0] - PROFILE[i][0]) * t, PROFILE[i][1] + (PROFILE[i + 1][1] - PROFILE[i][1]) * t];
}

/** The journey, drawn on the real profile of the dunes it crosses. */
export const ProgressLine = forwardRef<ProgressLineHandle, { onVisit: (place: number) => void; loading: boolean }>(function ProgressLine(
  { onVisit, loading },
  ref,
) {
  const words = useWords();
  const share = useRef(0);
  const nav = useRef<HTMLElement>(null);
  const done = useRef<SVGRectElement>(null);
  const whole = useRef<SVGRectElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const path = useMemo(() => 'M' + PROFILE.map((p) => p.join(' ')).join('L'), []);

  useImperativeHandle(ref, () => ({
    load(now) {
      share.current = now;
      whole.current?.setAttribute('width', String(now * W + 4));
      wait();
    },
    travel(scene) {
      const [x, y] = along(scene);
      dot.current?.setAttribute('cx', String(x));
      dot.current?.setAttribute('cy', String(y));
      done.current?.setAttribute('width', String(x + 4));
      const name = words.scenes[Math.min(Math.floor(scene + 0.12), SCENES.length - 1)];
      if (label.current && label.current.textContent !== name) label.current.textContent = name;
      place(x);
    },
  }));

  useEffect(() => {
    if (loading) wait();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [words]);

  /** How far the desert is; nothing once it is there. */
  function wait() {
    if (!label.current) return;
    label.current.textContent = share.current < 1 ? words.loading(Math.round(share.current * 100)) : '';
    place(0);
  }

  function place(x: number) {
    const n = nav.current;
    const l = label.current;
    if (!n || !l) return;
    const half = l.offsetWidth / 2;
    const at = Math.min(Math.max((x / W) * n.clientWidth, half), n.clientWidth - half);
    l.style.transform = `translateX(${at - half}px)`;
  }

  return (
    <nav ref={nav} className={loading ? 'journey is-loading' : 'journey'} aria-label={words.scenesName}>
      <span ref={label} className="journey-label" aria-live="polite" />
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <clipPath id="journey-drawn">
          <rect ref={whole} x={-4} y={-20} width={0} height={H + 40} />
        </clipPath>
        <clipPath id="journey-walked">
          <rect ref={done} x={-4} y={-20} width={0} height={H + 40} />
        </clipPath>
        <g clipPath="url(#journey-drawn)">
          <path d={path} className="journey-whole" />
        </g>
        <g clipPath="url(#journey-walked)">
          <path d={path} className="journey-done" />
        </g>
        <circle ref={dot} r={9} className="journey-dot" cx={0} cy={PROFILE[0][1]} />
      </svg>
      <ol>
        {SCENES.map((s, i) => {
          const [x, y] = along(i);
          return (
            <li key={s.id} style={{ left: `${(x / W) * 100}%`, top: `${(y / H) * 100}%` }}>
              <button type="button" disabled={s.at === null} aria-label={s.at === null ? words.closed(words.scenes[i]) : words.scenes[i]} onClick={() => s.at !== null && onVisit(s.at)} />
            </li>
          );
        })}
      </ol>
    </nav>
  );
});
