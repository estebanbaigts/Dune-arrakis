import { memo } from 'react';
import { CAMPS, GOAL, type Camp } from '../content/camps';
import { useWords } from '../content/words';
import { BEARS } from '../experience/play/Harm';

/** As many notches left as that share of them, or fewer: they are written in amber. */
const FEW = 1 / 3;

/** What the hits of the others hurt: the craft one is in, or oneself. */
export type Bearer = keyof typeof BEARS;

/** How many more bolts the craft one is in, or oneself, can take: a notch for each. One that mends fills up little by little. */
export const Vigour = memo(function Vigour({ of, left }: { of: Bearer; left: number }) {
  const words = useWords();
  const all = BEARS[of];
  return (
    <div className={`vigour is-${of}${left <= FEW * all ? ' is-low' : ''}`} role="img" aria-label={words.vigour[of](Math.floor(left), all)}>
      <svg viewBox="-10 -10 20 20" aria-hidden="true">
        {of === 'craft' ? <path d="M0 -7L2 -1L9 3L2 2L1 6L-1 6L-2 2L-9 3L-2 -1Z" /> : <path d="M-2.7 -5.6A2.7 2.7 0 1 0 2.7 -5.6A2.7 2.7 0 1 0 -2.7 -5.6M-5.5 8.5C-5.5 1.5 -4 -1.4 0 -1.4S5.5 1.5 5.5 8.5Z" />}
      </svg>
      {Array.from({ length: all }, (_, i) => (
        <i key={i}>
          <b style={{ transform: `scaleX(${Math.min(Math.max(left - i, 0), 1)})` }} />
        </i>
      ))}
    </div>
  );
});

/** What each side has brought home in this round, one's own first; a line is full once it has won. */
export const Score = memo(function Score({ camp, rock, machine }: { camp: Camp; rock: number; machine: number }) {
  const { camps } = useWords();
  const grams = { rock, machine };
  return (
    <div className="score" role="img" aria-label={camps.scores(rock, machine, GOAL)}>
      {[camp, ...CAMPS.filter((c) => c !== camp)].map((c) => (
        <p key={c} className={c === camp ? 'is-ours' : 'is-theirs'}>
          <span>{camps.names[c]}</span>
          <span>{grams[c]} g</span>
          <i>
            <b style={{ transform: `scaleX(${Math.min(grams[c] / GOAL, 1)})` }} />
          </i>
        </p>
      ))}
    </div>
  );
});
