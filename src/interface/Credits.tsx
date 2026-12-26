import { useRef } from 'react';
import { useWords } from '../content/words';

/** Who measured the ground: the words they ask for, as they wrote them, behind a small link. `intro`: what was measured, the dunes if nothing is said. */
export function Credits({ lines, intro }: { lines: readonly string[]; intro?: string }) {
  const words = useWords();
  const sheet = useRef<HTMLDialogElement>(null);
  if (!lines.length) return null;
  return (
    <>
      <button type="button" className="credit" onClick={() => sheet.current?.showModal()}>
        {words.credits}
      </button>
      <dialog ref={sheet} className="credits" aria-label={words.credits} onClick={(e) => e.target === sheet.current && sheet.current.close()}>
        <div>
          <h2>{words.credits}</h2>
          <p>{intro ?? words.dunes}</p>
          {lines.map((line) => (
            <p key={line} lang="en">
              {line}
            </p>
          ))}
          <button type="button" className="again" onClick={() => sheet.current?.close()}>
            {words.close}
          </button>
        </div>
      </dialog>
    </>
  );
}
