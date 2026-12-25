import { useEffect, useRef, useState } from 'react';
import { useWords } from '../content/words';
import { linkTo } from '../content/rooms';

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
  code: string;
  name: string;
  /** they came by a link */
  invited: boolean;
  /** what went wrong, or what one waits for */
  says: string;
  ready: boolean;
  onName(name: string): void;
  onEnter(): void;
  onClose(): void;
}

/** Before one goes into a desert with others: the link, one's name. */
export function Together({ code, name, invited, says, ready, onName, onEnter, onClose }: Props) {
  const words = useWords();
  const { together } = words;
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = dialog.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog ref={dialog} className="credits together" aria-label={together.title} onCancel={onClose} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) onEnter();
        }}
      >
        <h2>{together.title}</h2>
        <p>{invited ? together.invited : together.how}</p>
        <Invitation code={code} />
        <label>
          {together.name}
          <input value={name} maxLength={18} autoComplete="nickname" placeholder={together.nobody} onChange={(e) => onName(e.target.value)} />
        </label>
        <p className="ways">
          <button type="submit" className="again" disabled={!ready}>
            {together.enter}
          </button>
          <button type="button" className="again" onClick={onClose}>
            {words.close}
          </button>
        </p>
        <p className="together-says" role="status">{says}</p>
      </form>
    </dialog>
  );
}
