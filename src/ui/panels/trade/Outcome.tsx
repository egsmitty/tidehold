import { canAfford, COSTS, emptyCounts } from '../../../engine/index.ts';
import { RESOURCES, type ResourceCounts } from '../../../engine/types.ts';
import { BUILDABLE_NAMES, type Buildable } from '../../game/availability.ts';
import { joinWords } from '../../text/describe.ts';
import type { MyTerms } from '../terms.ts';

const KINDS = Object.keys(COSTS) as Buildable[];
const namesOf = (kinds: Buildable[]) => joinWords(kinds.map((kind) => BUILDABLE_NAMES[kind]));

/** What the trade would let you build, and what it would cost you. */
export const Outcome = ({ hand, terms }: { hand: ResourceCounts; terms: MyTerms }) => {
  if (!canAfford(hand, terms.iGive)) return null;
  const after = emptyCounts();
  for (const r of RESOURCES) after[r] = hand[r] - terms.iGive[r] + terms.iGet[r];
  const gained = KINDS.filter((k) => canAfford(after, COSTS[k]) && !canAfford(hand, COSTS[k]));
  const lost = KINDS.filter((k) => !canAfford(after, COSTS[k]) && canAfford(hand, COSTS[k]));
  return (
    <>
      {gained.length > 0 && <p className="outcome-good">Then you can pay for {namesOf(gained)}.</p>}
      {lost.length > 0 && (
        <p className="outcome-bad">You could no longer pay for {namesOf(lost)}.</p>
      )}
    </>
  );
};
