import { canAfford, COSTS, EDGES, emptyCounts, VERTICES } from '../../engine/index.ts';
import { RESOURCES, type Action, type ResourceCounts } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { joinWords } from '../text/describe.ts';
import { HUMAN, type GameController, type GameSnapshot } from './controller.ts';

export type Buildable = keyof typeof COSTS;

const attempts: Record<Buildable, () => Action[]> = {
  road: () => EDGES.map((_, edge) => ({ player: HUMAN, type: 'buildRoad', edge })),
  settlement: () =>
    VERTICES.map((_, vertex) => ({ player: HUMAN, type: 'buildSettlement', vertex })),
  city: () => VERTICES.map((_, vertex) => ({ player: HUMAN, type: 'buildCity', vertex })),
  devCard: () => [{ player: HUMAN, type: 'buyDevCard' }],
};

export const BUILDABLE_NAMES: Record<Buildable, string> = {
  road: 'a road',
  settlement: 'a settlement',
  city: 'a city',
  devCard: 'a development card',
};

/** The cards still needed to pay a cost. */
export const missingCards = (hand: ResourceCounts, cost: ResourceCounts): ResourceCounts => {
  const missing = emptyCounts();
  for (const r of RESOURCES) missing[r] = Math.max(0, cost[r] - hand[r]);
  return missing;
};

const missingText = (hand: ResourceCounts, cost: ResourceCounts): string => {
  const missing = missingCards(hand, cost);
  return joinWords(
    RESOURCES.filter((r) => missing[r] > 0).map((r) => `${missing[r]} more ${RESOURCE_NAMES[r]}`),
  );
};

/**
 * Why nothing of this kind can be built, or null when something can. The engine judges every spot;
 * when all of them fail for the same reason that reason is shown, otherwise no spot is free.
 */
export const whyNotBuild = (
  kind: Buildable,
  { view }: GameSnapshot,
  controller: GameController,
): string | null => {
  const reasons = new Set<string | null>();
  for (const action of attempts[kind]()) reasons.add(controller.whyNot(action));
  if (reasons.has(null)) return null;
  if (reasons.size > 1) return `There is no legal spot for a ${kind} right now.`;
  const [reason] = reasons;
  const yourActions = view.phase.kind === 'actions' && view.activePlayer === HUMAN;
  // The engine names the full price. What is missing is more use to the player.
  if (yourActions && reason!.includes('cost') && !canAfford(view.own.hand, COSTS[kind]))
    return `You need ${missingText(view.own.hand, COSTS[kind])}.`;
  return reason!;
};
