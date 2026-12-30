import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { useWords } from '../content/words';
import type { Look } from '../content/looks';
import { linkTo } from '../content/rooms';
import { Wardrobe } from './Wardrobe';

/** The link one sends to the others: handed to the phone to send, or copied. */
export function Invitation({ code }: { code: string }) {
  const { together } = useWords();
  const [done, setDone] = useState(false);
  const link = linkTo(code);
  const field = useRef<HTMLInputElement>(null);
  const share = matchMedia('(pointer: coarse)').matches && 'share' in navigator;
  const send = async () => {
    if (share) return void navigator.share({ url: link }).catch(() => undefined); // they changed their mind
    try {
      await navigator.clipboard.writeText(link);
    } catch {
      field.current?.select();
      document.execCommand('copy');
    }
    setDone(true);
  };
  useEffect(() => {
    if (!done) return;
    const id = window.setTimeout(() => setDone(false), 2400);
    return () => window.clearTimeout(id);
  }, [done]);
  return (
    <p className="invitation">
      <input ref={field} readOnly value={link} aria-label={together.link} onFocus={(e) => e.currentTarget.select()} />
      <button type="button" className="again" onClick={() => void send()} aria-live="polite">
        {done ? together.copied : share ? together.send : together.copy}
      </button>
    </p>
  );
}

interface Props {
  /** none: an open desert, where whoever wants comes */
  code: string | null;
  /** how many people play in those now, as far as one knows */
  crowd: number | null;
  name: string;
  /** they came by a link */
  invited: boolean;
  /** what went wrong, or what one waits for */
  says: string;
  ready: boolean;
  /** what the others will see */
  look: Look;
  onName(name: string): void;
  onLook(look: Look): void;
  /** one turns oneself, pixels */
  onTurn(by: number): void;
  onEnter(): void;
  onClose(): void;
}

/** Before one goes into a desert with others: the link, one's name, and what one looks like; one stands there oneself, beside the words. */
export function Together({ code, crowd, name, invited, says, ready, look, onName, onLook, onTurn, onEnter, onClose }: Props) {
  const words = useWords();
  const { together } = words;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  /** what is not the words is the picture: one turns oneself with it */
  const drag = useRef<{ id: number; x: number } | null>(null);
  const move = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    onTurn(e.clientX - drag.current.x);
    drag.current.x = e.clientX;
  };
  const drop = () => (drag.current = null);
  return (
    <dialog
      ref={dialog}
      className="together"
      aria-label={code ? together.title : together.open}
      onCancel={onClose}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget || drag.current) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, x: e.clientX };
      }}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={drop}
    >
      <p className="together-turn">{together.turn}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onEnter();
        }}
      >
        <div className="together-all">
          <h2>{code ? together.title : together.open}</h2>
          <Wardrobe look={look} says={code ? undefined : together.fair} onLook={onLook} />
          <label>
            {together.name}
            <input value={name} maxLength={18} autoComplete="nickname" placeholder={together.nobody} onChange={(e) => onName(e.target.value)} />
          </label>
          <p>{!code ? together.anyone : invited ? together.invited : together.how}</p>
          {code && !invited && <Invitation code={code} />}
        </div>
        <p className="ways">
          <button type="submit" className="again" disabled={!ready}>
            {code ? together.enter : together.join}
          </button>
          <button type="button" className="again" onClick={onClose}>
            {words.close}
          </button>
        </p>
        <p className="together-says" role="status">{says || (!code && crowd !== null && together.crowd(crowd))}</p>
      </form>
    </dialog>
  );
}
