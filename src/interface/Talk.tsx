import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { LONGEST, type Call } from '../content/calls';
import { useWords } from '../content/words';
import type { Controls } from '../experience/play/Controls';
import { chosen, Wheel } from './Wheel';

export interface TalkHandle {
  /** someone said something: null, oneself */
  hear(name: string | null, call: Call | null, text: string): void;
  /** a key of the game goes down: true when it was one of ours; it comes up; milliseconds */
  key(code: string, at: number): boolean;
  letGo(code: string, at: number): void;
}

interface Props {
  controls: Controls;
  /** nobody shares this desert: nothing to write, but one may still show oneself a place */
  solo: boolean;
  touch: boolean;
  /** nobody can answer yet */
  alone: boolean;
  paused: boolean;
  onSay(call: Call | null, text: string): void;
  /** what stands over the lines */
  children?: ReactNode;
}

/** The key of the wheel, and the one that writes. Touched for less than that, milliseconds, and nothing chosen yet, the wheel stays open until a click, or the key again. */
const WHEEL = 'KeyN';
const WRITE = 'KeyT';
const TAP = 350;
/** Lines one still sees, and for how long, seconds; for how long one is told the key that opens it, as long as one has not used it. */
const KEPT = 5;
const STAYS = 14;
const TAUGHT = 40;
/** Seconds between two things one says. */
const BREATH = 0.6;
/** The click a browser makes of a touch comes no later than this, milliseconds. */
const CLICKS = 800;

/** What people say to one another: the last lines of it, the wheel of what one may say, and a line to write on. */
export const Talk = forwardRef<TalkHandle, Props>(function Talk({ controls, solo, touch, alone, paused, onSay, children }, ref) {
  const { talk } = useWords();
  const [lines, setLines] = useState<{ id: number; name: string | null; call: Call | null; text: string }[]>([]);
  const [open, setOpen] = useState<'wheel' | 'line' | null>(null);
  /** the wheel: since when, and whether it stays without a hand on its key */
  const wheel = useRef({ since: 0, stays: false });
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
  useLayoutEffect(() => {
    if (open === 'line') field.current?.focus({ preventScroll: true });
  }, [open]);
  useEffect(() => {
    if (paused) setOpen(null);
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
    setOpen(null);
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
  /** What the mouse points at is said, if it points at anything. */
  const close = (says: boolean) => {
    const call = says ? chosen(controls.dial) : null;
    controls.dial = null;
    setOpen((o) => (o === 'wheel' ? null : o));
    if (call) say(call);
  };
  useEffect(() => {
    if (open !== 'wheel' || touch) return;
    controls.onPick = () => close(true);
    return () => void (controls.onPick = null);
  });

  useImperativeHandle(ref, () => ({
    hear,
    key(code, at) {
      if (code === WHEEL && !touch) {
        if (controls.dial) close(true);
        else {
          controls.dial = { x: 0, y: 0 };
          wheel.current = { since: at, stays: false };
          setOpen('wheel');
        }
      } else if (code === WRITE && !solo) {
        controls.dial = null;
        // at once: the next letter is already for the line, not for the game
        flushSync(() => setOpen('line'));
      } else return false;
      return true;
    },
    letGo(code, at) {
      if (code !== WHEEL) return;
      const { since, stays } = wheel.current;
      if (!controls.dial) setOpen((o) => (o === 'wheel' ? null : o)); // the keys were taken away
      else if (!stays && at - since < TAP && !chosen(controls.dial)) wheel.current.stays = true;
      else if (!stays) close(true);
    },
  }));

  return (
    <div className={`talk${open === 'line' || (open && touch) ? ' is-open' : ''}`}>
      {open === 'wheel' && <Wheel controls={controls} press={touch ? (call) => press(() => say(call)) : null} write={solo ? null : press(() => flushSync(() => setOpen('line')))} />}
      {touch && !solo && (
        <button type="button" className="bubble" aria-label={open ? talk.close : talk.open} aria-expanded={open !== null} {...press(() => setOpen((o) => (o ? null : 'wheel')))}>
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
          <kbd>N</kbd> {talk.open}
        </p>
      )}
      {open === 'line' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const said = text.trim();
            if (said) say(null, said);
            else setOpen(null);
          }}
        >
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
                if (e.key === 'Escape') setOpen(null);
              }}
            />
            {touch && text.trim() && <button type="submit">{talk.send}</button>}
          </p>
        </form>
      )}
    </div>
  );
});
