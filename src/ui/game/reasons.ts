import { tradingOver } from '../../engine/index.ts';
import type { Action, DevCard } from '../../engine/types.ts';
import { whyNotBuild, type Buildable } from './availability.ts';
import { HUMAN, type GameTable, type GameSnapshot } from './controller.ts';

/** Why each thing can't be done now; null means it can. Worked out once per position. */
export interface Reasons {
  roll: string | null;
  endTurn: string | null;
  trade: string | null;
  build: Record<Buildable, string | null>;
  card: Record<DevCard, string | null>;
}

/** For times when even a reason would give something away. */
export const allFor = (reason: string): Reasons => ({
  roll: reason,
  endTurn: reason,
  trade: reason,
  build: { road: reason, settlement: reason, city: reason, devCard: reason },
  card: {
    knight: reason,
    roadBuilder: reason,
    harvest: reason,
    monopoly: reason,
    victoryPoint: reason,
  },
});

export const findReasons = (snapshot: GameSnapshot, controller: GameTable): Reasons => {
  const why = (action: Action) => controller.whyNot(action);
  const legalHarvest = snapshot.legal.some((action) => action.type === 'playHarvest');
  return {
    roll: why({ player: HUMAN, type: 'roll' }),
    endTurn: why({ player: HUMAN, type: 'endTurn' }),
    // Trading is open when a turn could also be ended, unless a house rule has closed it.
    trade: why({ player: HUMAN, type: 'endTurn' }) ?? tradingOver(snapshot.view),
    build:
      snapshot.view.phase.kind === 'roadBuilding'
        ? allFor('Place your free roads first.').build
        : {
            road: whyNotBuild('road', snapshot, controller),
            settlement: whyNotBuild('settlement', snapshot, controller),
            city: whyNotBuild('city', snapshot, controller),
            devCard: whyNotBuild('devCard', snapshot, controller),
          },
    card: {
      knight: why({ player: HUMAN, type: 'playKnight' }),
      roadBuilder: why({ player: HUMAN, type: 'playRoadBuilder' }),
      harvest: legalHarvest
        ? null
        : why({ player: HUMAN, type: 'playHarvest', resources: ['wood', 'wood'] }),
      monopoly: why({ player: HUMAN, type: 'playMonopoly', resource: 'wood' }),
      victoryPoint: 'This already counts toward your points. It is never played.',
    },
  };
};
