import {
  applyInPlace,
  createGame,
  emptyCounts,
  getLegalActions,
  playersToAct,
} from '../../src/engine/index.ts';
import { RESOURCES, type Action, type GameConfig } from '../../src/engine/types.ts';

const configWith = (boardType: 'classic' | 'randomAll'): GameConfig => ({
  playerCount: 4,
  boardType,
  targetPoints: 8,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
});

/** A save of a game that is over, played to its end at random with a fixed seed. */
export const finishedGame = (
  boardType: 'classic' | 'randomAll' = 'classic',
  wanted: (winner: number, last: Action) => boolean = () => true,
): string => {
  const config = configWith(boardType);
  let random = 7;
  const pick = <T>(items: T[]): T => {
    random = (Math.imul(random, 1103515245) + 12345) >>> 0;
    return items[Math.floor((random / 2 ** 32) * items.length)]!;
  };
  for (let game = 0; game < 50; game++) {
    const seed = `finished-${game}`;
    const { state } = createGame(config, seed);
    const actions: Action[] = [];
    while (state.phase.kind !== 'gameOver' && actions.length < 4000) {
      const player = playersToAct(state.phase, state.activePlayer)[0]!;
      let action: Action;
      if (state.phase.kind === 'discarding') {
        const cards = emptyCounts();
        let owed = state.phase.owed[player]!;
        for (const resource of RESOURCES) {
          cards[resource] = Math.min(state.players[player]!.hand[resource], owed);
          owed -= cards[resource];
        }
        action = { player, type: 'discard', cards };
      } else action = pick(getLegalActions(state, player));
      const problem = applyInPlace(state, action, []);
      if (problem) throw new Error(problem.message);
      actions.push(action);
    }
    if (state.phase.kind === 'gameOver' && wanted(state.phase.winner, actions.at(-1)!))
      return JSON.stringify({
        version: 1,
        config,
        seed,
        actions,
        opponents: ['easy', 'easy', 'easy'],
        begun: true,
      });
  }
  throw new Error('No random game came to an end.');
};

/** The same, one move before the human wins by building, and the spot to build on. */
export const almostWon = (): { save: string; kind: 'settlement' | 'city'; spot: number } => {
  const game = JSON.parse(
    finishedGame(
      'classic',
      (winner, { type }) => winner === 0 && (type === 'buildSettlement' || type === 'buildCity'),
    ),
  ) as { actions: Action[] };
  const last = game.actions.pop()!;
  if (last.type !== 'buildSettlement' && last.type !== 'buildCity') throw new Error(last.type);
  const kind = last.type === 'buildCity' ? 'city' : 'settlement';
  return { save: JSON.stringify(game), kind, spot: last.vertex };
};
