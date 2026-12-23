import { isOpenRequest } from '../../engine/index.ts';
import type { PlayerId } from '../../engine/types.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { nameInside, nameOf } from '../text/describe.ts';
import type { Tool } from './Tray.tsx';

/** Which of Road Builder's roads is being placed. */
export interface FreeRoads {
  road: number;
  of: number;
}

const PLACE_PROMPTS: Partial<Record<Tool, string>> = {
  road: 'Choose where to build a road.',
  settlement: 'Choose where to build a settlement.',
  city: 'Choose a settlement to turn into a city.',
};

const waitingText = (player: PlayerId, { view }: GameSnapshot): string => {
  switch (view.phase.kind) {
    case 'setupSettlement':
    case 'setupRoad':
      return `${nameOf(player)} is choosing a starting place.`;
    case 'discarding':
      return `${nameOf(player)} is discarding.`;
    case 'movingRobber':
    case 'stealing':
      return `${nameOf(player)} is moving the robber.`;
    case 'tradePending':
      return `${nameOf(player)} is considering a trade.`;
    case 'marketDay':
      return `${nameOf(player)} has the market.`;
    default:
      return `${nameOf(player)} is playing.`;
  }
};

/** One sentence that says what the game is waiting for. */
export const promptFor = (
  snapshot: GameSnapshot,
  tool: Tool | null,
  freeRoads: FreeRoads | null,
): string => {
  const { view, yourMove, waitingFor } = snapshot;
  const { phase } = view;
  if (phase.kind === 'gameOver') return `${nameOf(phase.winner)} won the game.`;
  if (!yourMove) return waitingText(waitingFor ?? view.activePlayer, snapshot);
  switch (phase.kind) {
    case 'setupSettlement':
      return view.setupPlaced < view.config.playerCount
        ? 'Place your first settlement.'
        : 'Place your second settlement. It earns one card for each hex it touches.';
    case 'setupRoad':
      return 'Place a road beside your new settlement.';
    case 'beforeRoll':
      return 'Your turn. Roll the dice.';
    case 'discarding':
      return 'Choose which cards to discard.';
    case 'movingRobber':
      return view.config.houseRules.friendlyRobber
        ? 'Move the robber. It leaves players with 2 or fewer visible points alone.'
        : 'Move the robber to another hex.';
    case 'stealing':
      return 'Choose who to steal from.';
    case 'roadBuilding':
      return freeRoads
        ? `Free road ${freeRoads.road} of ${freeRoads.of}: choose a spot.`
        : 'Choose where to build a road.';
    case 'marketDay':
      return 'Market day. You may make one offer.';
    case 'tradePending':
      if (phase.offerer !== HUMAN)
        return `${nameOf(phase.offerer)} made ${nameInside(HUMAN)} an offer.`;
      if (isOpenRequest(phase.terms))
        return waitingFor === null
          ? 'The answers to your request are in.'
          : 'The others are thinking about a price.';
      return waitingFor === null
        ? 'The answers to your offer are in.'
        : 'The others are considering your offer.';
    case 'actions':
      return (tool && PLACE_PROMPTS[tool]) ?? 'Trade, build or end your turn.';
  }
};
