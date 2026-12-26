import { CAMPS, campOf, CLOAKS_OF } from '../content/camps';
import { CLOTHS, WHO, WOVEN, type Look } from '../content/looks';
import { useWords } from '../content/words';

/** The colour of a cloak, as a mark next to a name. */
export const Cloth = ({ of }: { of: Look }) => <i className="cloth" style={{ background: CLOTHS[of.cloak] ?? WOVEN[of.who].colour }} />;

/** What the others will see of one: which of the three, in which cloak. */
export function Wardrobe({ look, onLook }: { look: Look; onLook(look: Look): void }) {
  const { together, camps } = useWords();
  return (
    <>
      <fieldset className="who">
        <legend>{together.who}</legend>
        {WHO.map((who) => (
          <label key={who}>
            <input type="radio" name="who" checked={look.who === who} onChange={() => onLook({ ...look, who })} />
            <span>{together.names[who]}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="cloaks">
        <legend>
          {together.cloak} <b>{together.cloaks[look.cloak]}</b>
        </legend>
        {CAMPS.map((camp) => (
          <div key={camp} role="group" aria-label={camps.names[camp]} className={campOf(look.cloak) === camp ? 'is-mine' : undefined}>
            <span>{camps.names[camp]}</span>
            {CLOAKS_OF[camp].map((cloak) => (
              <label key={cloak} title={together.cloaks[cloak]}>
                <input type="radio" name="cloak" aria-label={together.cloaks[cloak]} checked={look.cloak === cloak} onChange={() => onLook({ ...look, cloak })} />
                <Cloth of={{ ...look, cloak }} />
              </label>
            ))}
          </div>
        ))}
        <p>
          {camps.aim[campOf(look.cloak)]}. {together.side}
        </p>
      </fieldset>
    </>
  );
}
