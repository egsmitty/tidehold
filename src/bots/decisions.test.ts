import { describe, expect, it } from 'vitest';
import {
  COSTS,
  createGame,
  getLegalActions,
  getPlayerView,
  HEXES,
  pips,
  TERRAIN_RESOURCE,
  VERTICES,
} from '../engine/index.ts';
import type { Action, GameEvent, GameState, PlayerId } from '../engine/index.ts';
import { cards, CONFIG, emptyIsland, give, giveCards, place, setHex } from '../engine/testkit.ts';
import { evaluate, explain, weightsFor } from './evaluate.ts';
import { createHeuristicBot } from './heuristic.ts';
import { WEIGHTS } from './index.ts';
import { FULL_STRENGTH } from './position.ts';
import type { Personality } from './index.ts';

/** What Medium does, with a history that reveals every hand to card counters. */
const decide = (state: GameState, player: PlayerId = 0, personality?: Personality): Action => {
  const history: GameEvent[] = [
    { type: 'produced', gains: state.players.map((p) => ({ ...p.hand })), short: [] },
  ];
  return createHeuristicBot(FULL_STRENGTH).decide({
    view: getPlayerView(state, player),
    history,
    legal: getLegalActions(state, player),
    rng: { state: 1 },
    budget: { iterations: 1 },
    personality,
  }).action;
};

const inland = (hex: number) => HEXES[hex]!.vertices.filter((v) => VERTICES[v]!.hexes.length === 3);

describe('opening placement', () => {
  it('takes rich, varied corners', () => {
    for (const seed of ['open-1', 'open-2', 'open-3', 'open-4']) {
      const { state } = createGame(CONFIG, seed);
      const action = decide(state, state.activePlayer);
      if (action.type !== 'buildSettlement') throw new Error('Expected a settlement');
      const hexes = VERTICES[action.vertex]!.hexes.map((hex) => state.board.hexes[hex]!);
      const total = hexes.reduce((sum, hex) => sum + pips(hex.number), 0);
      const best = Math.max(
        ...VERTICES.map((v) =>
          v.hexes.reduce((sum, hex) => sum + pips(state.board.hexes[hex]!.number), 0),
        ),
      );
      expect(total).toBeGreaterThanOrEqual(best - 3);
      expect(new Set(hexes.map((hex) => TERRAIN_RESOURCE[hex.terrain])).size).toBeGreaterThan(1);
    }
  });
});

describe('the robber', () => {
  /** Players 1 and 2 have equally good hexes; ours is the best of all. */
  const position = (): GameState => {
    const state = emptyIsland();
    setHex(state, 2, 'fields', 6);
    setHex(state, 11, 'forest', 8);
    setHex(state, 16, 'forest', 8);
    place(state, 0, inland(2)[0]!);
    place(state, 1, inland(11)[0]!);
    place(state, 2, inland(16)[0]!);
    state.phase = { kind: 'movingRobber', resume: 'actions' };
    return state;
  };

  it('goes to the leader and never to ourselves', () => {
    const state = position();
    state.largestArmy = 2;
    state.players[2]!.playedDevCards.knight = 3;
    expect(decide(state)).toEqual({ player: 0, type: 'moveRobber', hex: 16 });
    state.largestArmy = null;
    state.longestRoad = 1;
    expect(decide(state)).toEqual({ player: 0, type: 'moveRobber', hex: 11 });
  });

  it('steals the card we need', () => {
    const state = position();
    give(state, 0, { wheat: 2, rock: 2 });
    give(state, 1, { wood: 1 });
    give(state, 2, { rock: 1 });
    state.phase = { kind: 'stealing', victims: [1, 2], resume: 'actions' };
    expect(decide(state)).toEqual({ player: 0, type: 'steal', victim: 2 });
  });
});

it('discards down to the next build', () => {
  const state = emptyIsland();
  setHex(state, 2, 'mountains', 6);
  place(state, 0, inland(2)[0]!);
  give(state, 0, { wheat: 2, rock: 3, wood: 3, sheep: 2 });
  state.phase = { kind: 'discarding', owed: [5, 0, 0, 0] };
  const action = decide(state);
  if (action.type !== 'discard') throw new Error('Expected a discard');
  expect(action.cards).toEqual(cards({ wood: 3, sheep: 2 }));
});

describe('Knights before the roll', () => {
  const position = (): GameState => {
    const state = emptyIsland();
    setHex(state, 2, 'mountains', 6);
    setHex(state, 11, 'forest', 8);
    place(state, 0, inland(2)[0]!);
    place(state, 1, inland(11)[0]!);
    state.phase = { kind: 'beforeRoll' };
    state.dice = null;
    giveCards(state, 0, { knight: 1 });
    return state;
  };

  it('waits when nothing is at stake', () => {
    expect(decide(position()).type).toBe('roll');
  });

  it('frees a blocked hex', () => {
    const state = position();
    state.robber = 2;
    expect(decide(state).type).toBe('playKnight');
  });

  it('takes Largest Army', () => {
    const state = position();
    state.players[0]!.playedDevCards.knight = 2;
    expect(decide(state).type).toBe('playKnight');
  });
});

describe('Monopoly', () => {
  const position = (theirs: number): GameState => {
    const state = emptyIsland();
    setHex(state, 2, 'fields', 6);
    place(state, 0, inland(2)[0]!);
    giveCards(state, 0, { monopoly: 1 });
    give(state, 0, { wheat: 2 });
    give(state, 1, { rock: theirs });
    give(state, 2, { rock: theirs });
    return state;
  };

  it('waits until counting says that it pays', () => {
    expect(decide(position(2))).toEqual({ player: 0, type: 'playMonopoly', resource: 'rock' });
    expect(decide(position(0)).type).not.toBe('playMonopoly');
  });
});

describe('the turn', () => {
  it('builds a city when it can', () => {
    const state = emptyIsland();
    setHex(state, 2, 'fields', 6);
    const vertex = inland(2)[0]!;
    place(state, 0, vertex);
    give(state, 0, COSTS.city);
    expect(decide(state)).toEqual({ player: 0, type: 'buildCity', vertex });
  });

  it.each<Personality>(['balanced', 'expander', 'cityBuilder', 'army'])(
    'takes the winning point as %s',
    (personality) => {
      const state = emptyIsland();
      const vertex = inland(2)[0]!;
      place(state, 0, vertex);
      giveCards(state, 0, { victoryPoint: 4 });
      state.longestRoad = 0;
      state.largestArmy = 0;
      give(state, 0, { ...COSTS.city, wood: 3, brick: 3, sheep: 3 });
      expect(decide(state, 0, personality)).toEqual({ player: 0, type: 'buildCity', vertex });
    },
  );
});

describe('the evaluation', () => {
  it('ignores which cards opponents hold', () => {
    const score = (hand: Parameters<typeof cards>[0], card: 'knight' | 'victoryPoint') => {
      const state = emptyIsland();
      give(state, 1, hand);
      giveCards(state, 1, { [card]: 2 });
      return evaluate(state, 0, weightsFor(state, WEIGHTS));
    };
    expect(score({ wood: 3 }, 'knight')).toBe(score({ rock: 3 }, 'victoryPoint'));
  });

  it('explains exactly what it adds up', () => {
    const { state } = createGame(CONFIG, 'explain');
    place(state, 0, 20);
    give(state, 0, { wood: 2, rock: 1 });
    const weights = weightsFor(state, WEIGHTS);
    const total = explain(state, 0, weights).reduce((sum, { value }) => sum + value, 0);
    // Contributions too small to show are left out.
    expect(Math.abs(total - evaluate(state, 0, weights))).toBeLessThan(0.3);
  });
});
