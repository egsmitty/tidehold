import { applyInPlace } from './apply.ts';
import { createGame } from './state.ts';
import type { GameEvent, GameState, Replay } from './types.ts';

/** Replays a game from the start. Throws if any action is illegal, so a bad file can't half-load. */
export const playReplay = (replay: Replay): { state: GameState; events: GameEvent[] } => {
  const { state, events } = createGame(replay.config, replay.seed, replay.entropy);
  replay.actions.forEach((action, i) => {
    const error = applyInPlace(state, action, events);
    if (error) throw new Error(`Action ${i + 1} is not legal: ${error.message}`);
  });
  return { state, events };
};
