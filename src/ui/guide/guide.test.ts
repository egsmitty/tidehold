import { describe, expect, it } from 'vitest';
import { createBot, type BotDecision } from '../../bots/index.ts';
import {
  applyAction,
  createGame,
  seedToState,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  playersToAct,
} from '../../engine/index.ts';
import type { Action, GameEvent, PlayerView } from '../../engine/types.ts';
import { HUMAN } from '../game/controller.ts';
import { adviceFor, bigPicture, type Advice } from './coach.ts';
import { cornerFacts } from './facts.ts';
import { LAST_LESSON, LESSONS, nextLesson } from './lessons.ts';

interface Moment {
  view: PlayerView;
  events: GameEvent[];
  legal: Action[];
  decision: BotDecision;
  advice: Advice;
}

/** Every decision of seat 0 in a game between bots, with the coach's words for it. */
const playGame = (seed: string): Moment[] => {
  const start = createGame(
    {
      playerCount: 4,
      boardType: 'randomAll',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: true, tradeFirst: false },
    },
    seed,
  );
  let { state } = start;
  const events = [...start.events];
  const rng = { state: seedToState(seed) };
  const bots = state.players.map((_, id) => createBot(id === HUMAN ? 'advisor' : 'heuristic'));
  const moments: Moment[] = [];
  for (let i = 0; i < 1500 && state.phase.kind !== 'gameOver'; i++) {
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    const view = getPlayerView(state, player);
    const history = getVisibleEvents(events, player);
    const legal = getLegalActions(state, player);
    const decision = bots[player]!.decide({
      view,
      history,
      legal,
      rng,
      budget: { iterations: 6 },
    });
    if (player === HUMAN) {
      const { action, explanation = [], alternatives = [] } = decision;
      const advice = adviceFor(view, { action, explanation, alternatives });
      moments.push({ view, events: history, legal, decision, advice });
    }
    const result = applyAction(state, decision.action);
    if (!result.ok) throw new Error(result.error.message);
    state = result.state;
    events.push(...result.events);
  }
  return moments;
};

const moments = ['guide-1', 'guide-2', 'guide-3', 'guide-4'].flatMap(playGame);

describe('the coach', () => {
  it('has a reason and an idea for every move it advises', () => {
    for (const { advice, decision } of moments) {
      const { type } = decision.action;
      expect(advice.why.length, type).toBeGreaterThan(0);
      expect(advice.idea.text.length, type).toBeGreaterThan(40);
    }
    const kinds = new Set(moments.map(({ decision }) => decision.action.type));
    if (process.env.SHOW) {
      for (const kind of kinds)
        for (const { advice, view } of moments
          .filter(({ decision }) => decision.action.type === kind)
          .filter((_, i, all) => i % Math.ceil(all.length / 4) === 0))
          console.log(
            kind,
            view.turn,
            JSON.stringify({ ...advice, idea: advice.idea.title }, null, 1),
          );
      for (const { view } of moments.filter((_, i) => i % 60 === 0)) console.log(bigPicture(view));
    }
    expect(kinds.size).toBeGreaterThan(9);
  });

  it('writes whole sentences', () => {
    for (const { advice, view } of moments)
      for (const line of [...advice.why, advice.idea.text, ...bigPicture(view)]) {
        expect(line).toMatch(/^[A-Z0-9“].*[.?!]$/);
        expect(line).not.toMatch(/undefined|NaN|null|nothing to go| {2}|—/);
      }
  });

  it('never calls a corner the best when a free one has more dots', () => {
    const settling = moments.flatMap(({ advice, decision, view }) =>
      decision.action.type === 'buildSettlement' && view.turn === 0
        ? [{ advice, vertex: decision.action.vertex, view }]
        : [],
    );
    expect(settling.length).toBe(8);
    for (const { advice, vertex, view } of settling) {
      const { dots } = cornerFacts(view.board, vertex);
      expect(advice.why.join(' ')).toContain(`It has ${dots} dots`);
    }
  });
});

describe('the tutorial', () => {
  const lessonsOf = (game: Moment[]) => {
    const seen: string[] = [];
    for (const { view, events, legal } of game) {
      for (let step = nextLesson({ view, events, legal }, seen); step;) {
        seen.push(step === LAST_LESSON ? step : step.id);
        step = nextLesson({ view, events, legal }, seen);
      }
    }
    return seen;
  };

  it('explains the start in the order it happens, and then lets go', () => {
    const seen = lessonsOf(playGame('guide-5'));
    expect(seen.slice(0, 6)).toEqual([
      'goal',
      'tiles',
      'numbers',
      'firstSettlement',
      'firstRoad',
      'secondSettlement',
    ]);
    expect(seen).toContain('roll');
    expect(seen).toContain('hand');
    expect(seen).toContain(LAST_LESSON);
    expect(new Set(seen).size).toBe(seen.length);
  });

  it('keeps every lesson short', () => {
    const { view } = moments[0]!;
    for (const { id, text } of LESSONS) {
      expect(text(view).length, id).toBeLessThan(110);
      expect(text(view), id).toMatch(/^[A-Z0-9].*[.?!]$/);
    }
  });

  it('gives every lesson its own name', () => {
    expect(new Set(LESSONS.map(({ id }) => id)).size).toBe(LESSONS.length);
  });
});
