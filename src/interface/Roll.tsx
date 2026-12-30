import { useEffect, useState } from 'react';
import { GOAL } from '../content/camps';
import { useWords } from '../content/words';
import { MOST } from '../content/rooms';
import type { Here } from '../experience/company/Company';
import { Mouth } from './Mouth';
import { far } from './Names';
import { Cloth } from './Wardrobe';

/** Seconds between two looks at where they are. */
const SOON = 0.2;
/** More than that are written smaller, in two columns where there is room. */
const MANY = 9;

/** Who is in this desert: what they look like, what they do, how far they are and which way. */
export function Roll({ name, here, scores }: { name: string; here(): Here[]; scores(): readonly [rock: number, machine: number] }) {
  const { together, voice, spice, camps } = useWords();
  const [all, setAll] = useState(here);
  useEffect(() => {
    const id = window.setInterval(() => setAll(here()), 1000 * SOON);
    return () => window.clearInterval(id);
  }, [here]);
  return (
    <div className={all.length > MANY ? 'roll is-many' : 'roll'} role="dialog" aria-label={together.people}>
      <h2>{together.count(all.filter((one) => !one.bot).length, MOST)}</h2>
      <p className="roll-scores">{camps.scores(...scores(), GOAL)}</p>
      <ul>
        {all.map((one, i) => (
          <li key={one.id}>
            {one.look ? <Cloth of={one.look} /> : <i className="cloth" />}
            <span className="roll-name">
              <b>{(i ? one.name : name) || together.unnamed(one.place + 1)}</b>
              {i === 0 && ` (${together.you})`}
              {one.bot && <i className="roll-bot"> {together.bot}</i>}
              {one.open && <Mouth speaks={one.speaks} name={voice.on} />}
              {one.look && (
                <small>
                  {together.names[one.look.who]}, {camps.names[one.look.camp]}
                  {(i > 0 || one.shame) && <em className={one.shame ? 'is-traitor' : one.friend ? 'is-friend' : 'is-foe'}>{together.sides[one.shame ? 'shame' : one.friend ? 'friend' : 'foe']}</em>}
                </small>
              )}
              {one.stored + one.held >= 0.5 && <small className="roll-spice">{spice.owns(one.stored, one.held)}</small>}
            </span>
            <span>{together.doing[one.doing]}</span>
            <span className="roll-far">
              {one.away !== null && (
                <>
                  {far(one.away, 0)}
                  <i className="way" style={{ transform: `rotate(${one.turn - Math.PI / 2}rad)` }} />
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
