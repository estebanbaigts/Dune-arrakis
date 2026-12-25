import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { CALLS, LONGEST, type Call } from '../content/calls';
import { useWords } from '../content/words';

export interface TalkHandle {
  /** someone said something: null, oneself */
  hear(name: string | null, call: Call | null, text: string): void;
  /** a key of the game: true when it was one of ours */
  key(code: string): boolean;
}

interface Props {
  touch: boolean;
  /** nobody can answer yet */
  alone: boolean;
  paused: boolean;
  onSay(call: Call | null, text: string): void;
  /** what stands over the lines */
  children?: ReactNode;
}

/** Lines one still sees, and for how long, seconds; for how long one is told the key that opens it, as long as one has not used it. */
const KEPT = 5;
const STAYS = 14;
const TAUGHT = 40;
/** Seconds between two things one says. */
const BREATH = 0.6;
/** The click a browser makes of a touch comes no later than this, milliseconds. */
const CLICKS = 800;

/** What people say to one another: the last lines of it, eight calls, and a line to write on. */
export const Talk = forwardRef<TalkHandle, Props>(function Talk({ touch, alone, paused, onSay, children }, ref) {
  const { talk } = useWords();
  const [lines, setLines] = useState<{ id: number; name: string | null; call: Call | null; text: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [taught, setTaught] = useState(false);
  const count = useRef(0);
  const last = useRef(-Infinity);
  const field = useRef<HTMLInputElement>(null);
  const clocks = useRef(new Set<number>());

  useEffect(() => {
    const running = clocks.current;
    return () => running.forEach(clearTimeout);
  }, []);
  // with a keyboard one writes at once; on a phone the keyboard would hide the calls
  useLayoutEffect(() => {
    if (open && !touch) field.current?.focus({ preventScroll: true });
  }, [open, touch]);
  useEffect(() => {
    if (paused) setOpen(false);
  }, [paused]);
  useEffect(() => {
    if (alone) return;
    const id = window.setTimeout(() => setTaught(true), 1000 * TAUGHT);
    return () => window.clearTimeout(id);
  }, [alone]);

  const hear = (name: string | null, call: Call | null, said: string) => {
    const id = ++count.current;
    setLines((l) => [...l, { id, name, call, text: said }].slice(-KEPT));
    const clock = window.setTimeout(() => {
      clocks.current.delete(clock);
      setLines((l) => l.filter((x) => x.id !== id));
    }, 1000 * STAYS);
    clocks.current.add(clock);
  };
  const say = (call: Call | null, said = '') => {
    const now = performance.now() / 1000;
    if (now - last.current < BREATH) return;
    last.current = now;
    setTaught(true);
    setOpen(false);
    setText('');
    onSay(call, said);
  };
  // browsers make no click of a second finger, and the first one may be walking: a finger that leaves a button presses it
  const touched = useRef(-Infinity);
  const press = (go: () => void) => ({
    onPointerUp: (e: PointerEvent) => {
      if (e.pointerType !== 'touch') return;
      touched.current = e.timeStamp;
      go();
    },
    onClick: (e: MouseEvent) => {
      if (e.timeStamp - touched.current > CLICKS) go();
    },
  });
  const callOf = (code: string) => CALLS[Number(/^(?:Digit|Numpad)([1-8])$/.exec(code)?.[1] ?? 0) - 1] ?? null;

  useImperativeHandle(ref, () => ({
    hear,
    key(code) {
      const call = callOf(code);
      if (call) say(call);
      // at once: the next letter is already for the line, not for the game
      else if (code === 'KeyT') flushSync(() => setOpen(true));
      return call !== null || code === 'KeyT';
    },
  }));

  return (
    <div className={`talk${open ? ' is-open' : ''}`}>
      {touch && (
        <button type="button" className="bubble" aria-label={open ? talk.close : talk.open} aria-expanded={open} {...press(() => setOpen((o) => !o))}>
          <svg viewBox="-12 -12 24 24" aria-hidden="true">
            {open ? <path d="M-6 -6L6 6M6 -6L-6 6" /> : <path d="M-9 -7H9V4H0L-5 9V4H-9Z" />}
          </svg>
        </button>
      )}
      {children}
      <ol className="talk-lines" role="log" aria-live="polite">
        {lines.map((l) => (
          <li key={l.id} className={l.name === null ? 'is-mine' : undefined}>
            <b>{l.name ?? talk.you}</b> {l.call ? talk.calls[l.call] : l.text}
          </li>
        ))}
      </ol>
      {!touch && !open && !taught && !alone && (
        <p className="talk-key">
          <kbd>T</kbd> {talk.open}
        </p>
      )}
      {open && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const said = text.trim();
            if (said) say(null, said);
            else setOpen(false);
          }}
        >
          <div className="talk-calls">
            {CALLS.map((c, i) => (
              <button key={c} type="button" {...press(() => say(c))}>
                {!touch && <kbd>{i + 1}</kbd>}
                {talk.calls[c]}
              </button>
            ))}
          </div>
          <p className="talk-write">
            <input
              ref={field}
              value={text}
              maxLength={LONGEST}
              placeholder={talk.write}
              aria-label={talk.write}
              enterKeyHint="send"
              autoComplete="off"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                e.stopPropagation();
                // nothing written yet: a figure is a call
                const call = text ? null : callOf(e.code);
                if (call && !touch) {
                  e.preventDefault();
                  say(call);
                } else if (e.key === 'Escape') setOpen(false);
              }}
            />
            {touch && text.trim() && <button type="submit">{talk.send}</button>}
          </p>
        </form>
      )}
    </div>
  );
});
