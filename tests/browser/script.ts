import type { Page } from '@playwright/test';
import { createGame, applyInPlace, getLegalActions } from '../../src/engine/index.ts';
import type { Action, GameState } from '../../src/engine/types.ts';

/** The position a save stops at. */
export const stateOf = (save: string): GameState => {
  const { config, seed, entropy, actions } = JSON.parse(save);
  const { state } = createGame(config, seed, entropy);
  for (const action of actions as Action[]) applyInPlace(state, action);
  return state;
};

/** Randomness that makes the next roll come up as wanted. */
export const entropyFor = (state: GameState, wanted: (total: number) => boolean): number => {
  for (let entropy = 1; ; entropy++) {
    const next = structuredClone(state);
    applyInPlace(next, { type: 'roll', player: next.activePlayer, entropy });
    if (next.dice && wanted(next.dice[0] + next.dice[1])) return entropy;
  }
};

/**
 * Lets the computer players make these moves instead of thinking, then the first legal one that
 * comes along. Every roll uses `entropy`.
 */
export const scriptBots = (page: Page, moves: Action[], entropy = 1): Promise<unknown> =>
  page.addInitScript(
    ([script, number]) => {
      const left = [...script];
      class ScriptedWorker {
        onmessage: ((event: { data: unknown }) => void) | null = null;
        onerror = null;
        constructor() {
          setTimeout(() => this.onmessage?.({ data: { type: 'ready' } }));
        }
        postMessage({ id, input }: { id: number; input: { legal: Action[] } }) {
          const action = left.shift() ?? input.legal[0];
          const decision = { action, explanation: [] };
          setTimeout(() => this.onmessage?.({ data: { type: 'decided', id, decision } }));
        }
        terminate() {
          this.onmessage = null;
        }
      }
      Object.assign(window, { Worker: ScriptedWorker });
      crypto.getRandomValues = (array) => {
        (array as unknown as Uint32Array).fill(number);
        return array;
      };
    },
    [moves, entropy] as const,
  );

/** A game that you win by building the city or settlement returned with it. */
export const winningGame = (): { save: string; action: Action } => {
  const config = {
    playerCount: 4 as const,
    boardType: 'classic' as const,
    targetPoints: 8,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  };
  let random = 7;
  const pick = <T>(items: T[]): T => {
    random = (Math.imul(random, 1103515245) + 12345) >>> 0;
    return items[Math.floor((random / 2 ** 32) * items.length)]!;
  };
  for (let game = 0; game < 300; game++) {
    const seed = `win-${game}`;
    const { state } = createGame(config, seed);
    const actions: Action[] = [];
    while (state.phase.kind !== 'gameOver' && actions.length < 3000) {
      // A hand is never allowed to grow so large that a 7 costs cards.
      if (state.phase.kind === 'discarding') break;
      const builds = getLegalActions(state, state.activePlayer).filter(({ type }) =>
        ['buildCity', 'buildSettlement'].includes(type),
      );
      if (state.activePlayer === 0)
        for (const action of builds) {
          const next = structuredClone(state);
          applyInPlace(next, action);
          if (next.phase.kind !== 'gameOver') continue;
          const opponents = ['easy', 'easy', 'easy'];
          const save = { version: 1, config, seed, actions, opponents, begun: true };
          return { save: JSON.stringify(save), action };
        }
      const legal = getLegalActions(state, state.activePlayer);
      const action = builds.length > 0 ? pick(builds) : pick(legal);
      if (applyInPlace(state, action)) break;
      actions.push(action);
    }
  }
  throw new Error('No game was about to be won.');
};
