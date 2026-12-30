import { useEffect, useState } from 'react';
import { PINGS, type Call } from '../content/calls';
import { useWords } from '../content/words';
import type { Controls } from '../experience/play/Controls';

/** What is on the wheel, from the top, the way the clock turns: the places one shows are together, up there. */
export const ROUND: readonly Call[] = ['there', 'foe', 'worm', 'still', 'wait', 'yes', 'board', 'follow', 'come', 'spice'];
/** Its size is 200 from the middle: the ring, and the gap between two parts of it, degrees; where the words are, and how wide they may be, shares of the whole. */
const RING = { inner: 88, outer: 198, gap: 1.1 };
const PART = 360 / ROUND.length;
const WORDS = 0.365;
/** The mouse must go so far from the middle to choose, pixels. */
const CHOOSES = 26;

/** What the mouse points at, from the middle; null: nothing yet. */
export const chosen = (at: { x: number; y: number } | null): Call | null =>
  at && Math.hypot(at.x, at.y) > CHOOSES ? ROUND[Math.round(((Math.atan2(at.x, -at.y) * 180) / Math.PI + 360) / PART) % ROUND.length] : null;

const at = (radius: number, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return `${(radius * Math.sin(a)).toFixed(2)} ${(-radius * Math.cos(a)).toFixed(2)}`;
};
const part = (i: number) => {
  const { inner, outer, gap } = RING;
  const [a, b] = [(i - 0.5) * PART, (i + 0.5) * PART];
  const thin = (gap * outer) / inner;
  return `M${at(outer, a + gap)}A${outer} ${outer} 0 0 1 ${at(outer, b - gap)}L${at(inner, b - thin)}A${inner} ${inner} 0 0 0 ${at(inner, a + thin)}Z`;
};
const PARTS = ROUND.map((_, i) => part(i));

interface Props {
  controls: Controls;
  /** a finger touches what it says; the mouse only points */
  press: ((call: Call) => object) | null;
  /** one may write too: what a finger does for it */
  write: object | null;
}

/** Everything one may say without speaking, around the middle of the picture. */
export function Wheel({ controls, press, write }: Props) {
  const { talk } = useWords();
  const [on, setOn] = useState<Call | null>(null);
  useEffect(() => {
    if (press) return;
    let id = requestAnimationFrame(function look() {
      id = requestAnimationFrame(look);
      setOn(chosen(controls.dial));
    });
    return () => cancelAnimationFrame(id);
  }, [controls, press]);
  return (
    <div className={press ? 'wheel is-touched' : 'wheel'} role="group" aria-label={talk.open}>
      <svg viewBox="-200 -200 400 400" aria-hidden="true">
        {PARTS.map((d, i) => (
          <path key={i} d={d} className={ROUND[i] === on ? 'is-on' : undefined} />
        ))}
      </svg>
      {ROUND.map((call, i) => {
        const a = (i * PART * Math.PI) / 180;
        return (
          <button
            key={call}
            type="button"
            className={ROUND[i] === on ? 'is-on' : undefined}
            style={{ left: `${(50 + 100 * WORDS * Math.sin(a)).toFixed(2)}%`, top: `${(50 - 100 * WORDS * Math.cos(a)).toFixed(2)}%` }}
            {...press?.(call)}
          >
            {PINGS.includes(call) && (
              <svg viewBox="-9 -10 18 20" aria-hidden="true">
                <path d="M0 8L-4.6 -0.6A5.4 5.4 0 1 1 4.6 -0.6Z" />
              </svg>
            )}
            {talk.calls[call]}
          </button>
        );
      })}
      <div className="wheel-heart">
        {write && press ? (
          <button type="button" {...write}>
            {talk.write}
          </button>
        ) : (
          <p>{on ? (PINGS.includes(on) ? talk.shows : talk.says) : talk.points}</p>
        )}
        {write && !press && (
          <p className="wheel-key">
            <kbd>T</kbd> {talk.write}
          </p>
        )}
      </div>
    </div>
  );
}
