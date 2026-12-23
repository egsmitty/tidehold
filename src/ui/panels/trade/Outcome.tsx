import { canAfford } from '../../../engine/index.ts';
import type { ResourceCounts } from '../../../engine/types.ts';
import { BUILDABLE_NAMES, type Buildable } from '../../game/availability.ts';
import { joinWords } from '../../text/describe.ts';
import { outcomeOf, type MyTerms } from '../terms.ts';

const namesOf = (kinds: Buildable[]) => joinWords(kinds.map((kind) => BUILDABLE_NAMES[kind]));

/** What the trade would let you build, and what it would cost you. */
export const Outcome = ({ hand, terms }: { hand: ResourceCounts; terms: MyTerms }) => {
  if (!canAfford(hand, terms.iGive)) return null;
  const { gained, lost } = outcomeOf(hand, terms);
  return (
    <>
      {gained.length > 0 && <p className="outcome-good">Then you can pay for {namesOf(gained)}.</p>}
      {lost.length > 0 && (
        <p className="outcome-bad">You could no longer pay for {namesOf(lost)}.</p>
      )}
    </>
  );
};
