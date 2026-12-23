import { emptyCounts, pips } from '../../engine/index.ts';
import { RESOURCES, type GameEvent, type ResourceCounts } from '../../engine/types.ts';

export interface GameStats {
  /** Index 0 is a roll of 2, index 10 a roll of 12. */
  rolls: number[];
  rollCount: number;
  /** Cards each player took from the supply without paying for them. */
  gained: ResourceCounts[];
  turns: number;
}

export const collectStats = (events: readonly GameEvent[], playerCount: number): GameStats => {
  const stats: GameStats = {
    rolls: Array<number>(11).fill(0),
    rollCount: 0,
    gained: Array.from({ length: playerCount }, emptyCounts),
    turns: 0,
  };
  const gain = (player: number, cards: ResourceCounts) => {
    for (const resource of RESOURCES) stats.gained[player]![resource] += cards[resource];
  };
  for (const event of events) {
    if (event.type === 'rolled') {
      stats.rolls[event.dice[0] + event.dice[1] - 2]!++;
      stats.rollCount++;
    } else if (event.type === 'produced')
      event.gains.forEach((cards, player) => gain(player, cards));
    else if (event.type === 'startingCards' || event.type === 'harvested')
      gain(event.player, event.cards);
    else if (event.type === 'turnStarted') stats.turns = event.turn;
  }
  return stats;
};

/** How often each total from 2 to 12 should come up in `rollCount` rolls. */
export const expectedRolls = (rollCount: number): number[] =>
  Array.from({ length: 11 }, (_, i) => (rollCount * pips(i + 2)) / 36);
