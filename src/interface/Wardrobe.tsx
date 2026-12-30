import { CAMPS, type Camp } from '../content/camps';
import { CLOAKS, CLOTHS, WHO, WOVEN, type Look } from '../content/looks';
import { useWords } from '../content/words';

/** The colour of a cloak, as a mark next to a name. */
export const Cloth = ({ of }: { of: Look }) => <i className="cloth" style={{ background: CLOTHS[of.cloak] ?? WOVEN[of.who].colour }} />;

/** Which side one is on, and what for; `says`: what is to know of it there. */
export function Sides({ camp, says, onCamp }: { camp: Camp; says?: string; onCamp(camp: Camp): void }) {
  const { together, camps } = useWords();
  return (
    <fieldset className="who sides">
      <legend>{together.camp}</legend>
      {CAMPS.map((one) => (
        <label key={one}>
          <input type="radio" name="camp" checked={camp === one} onChange={() => onCamp(one)} />
          <span>{camps.names[one]}</span>
        </label>
      ))}
      <p className={says && 'is-told'}>
        {camps.aim[camp]}. {says ?? together.side}.
      </p>
    </fieldset>
  );
}

/** What the others will see of one: on which side, which of the three, in which cloak. */
export function Wardrobe({ look, says, onLook }: { look: Look; says?: string; onLook(look: Look): void }) {
  const { together } = useWords();
  return (
    <>
      <Sides camp={look.camp} says={says} onCamp={(camp) => onLook({ ...look, camp })} />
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
        {CLOAKS.map((cloak) => (
          <label key={cloak} title={together.cloaks[cloak]}>
            <input type="radio" name="cloak" aria-label={together.cloaks[cloak]} checked={look.cloak === cloak} onChange={() => onLook({ ...look, cloak })} />
            <Cloth of={{ ...look, cloak }} />
          </label>
        ))}
      </fieldset>
    </>
  );
}
