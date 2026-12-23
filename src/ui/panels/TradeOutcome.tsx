import { canAfford, COSTS, countCards, emptyCounts } from '../../engine/index.ts';
import { RESOURCES, type ResourceCounts } from '../../engine/types.ts';
import { BUILDABLE_NAMES, type Buildable } from '../game/availability.ts';
import { cardsText, joinWords } from '../text/describe.ts';
import type { MyTerms } from './terms.ts';

/** What your hand would look like afterwards, and what the trade would let you build. */
export const TradeOutcome = ({ hand, terms }: { hand: ResourceCounts; terms: MyTerms }) => {
  const { iGive, iGet } = terms;
  const canDo = canAfford(hand, iGive) && countCards(iGive) + countCards(iGet) > 0;
  if (!canDo) return null;
  const after = emptyCounts();
  for (const r of RESOURCES) after[r] = hand[r] - iGive[r] + iGet[r];
  const kinds = Object.keys(COSTS) as Buildable[];
  const names = (list: Buildable[]) => joinWords(list.map((kind) => BUILDABLE_NAMES[kind]));
  const gained = kinds.filter((k) => canAfford(after, COSTS[k]) && !canAfford(hand, COSTS[k]));
  const lost = kinds.filter((k) => !canAfford(after, COSTS[k]) && canAfford(hand, COSTS[k]));
  return (
    <div className="outcome">
      <p>You would hold {cardsText(after)}.</p>
      {gained.length > 0 && <p className="outcome-good">Enough for {names(gained)}.</p>}
      {lost.length > 0 && <p className="outcome-bad">No longer enough for {names(lost)}.</p>}
    </div>
  );
};
