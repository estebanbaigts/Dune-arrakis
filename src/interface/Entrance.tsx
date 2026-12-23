import { NAMES, SOUND, type Lang } from '../content/words';

const TONGUES = ['fr', 'en'] as const;

/**
 * Two doors in the night, one per language. The click that opens one also lets
 * the sound in: browsers keep silent before it.
 */
export function Entrance({ open, onChoose }: { open: boolean; onChoose: (lang: Lang) => void }) {
  return (
    <div className={open ? 'doors is-open' : 'doors'} inert={open}>
      <p className="wordmark">Dune</p>
      <div className="doors-names" role="group" aria-label="Langue, language">
        {TONGUES.map((l) => (
          <button key={l} type="button" lang={l} onClick={() => onChoose(l)}>
            {NAMES[l]}
          </button>
        ))}
      </div>
      <p className="doors-sound">
        {TONGUES.map((l) => (
          <span key={l} lang={l}>
            {SOUND[l]}
          </span>
        ))}
      </p>
    </div>
  );
}
