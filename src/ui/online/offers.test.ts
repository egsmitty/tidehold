import { describe, expect, it } from 'vitest';
import { emptyCounts } from '../../engine/index.ts';
import type { Action, GameEvent, Phase, ResourceCounts } from '../../engine/types.ts';
import { offerProblem } from './offers.ts';

const actions: Phase = { kind: 'actions' };
const terms = (give: Partial<ResourceCounts>, want: Partial<ResourceCounts>) => ({
  give: { ...emptyCounts(), ...give },
  want: { ...emptyCounts(), ...want },
});
const offer = (t: ReturnType<typeof terms>): Action => ({
  player: 1,
  type: 'offerTrade',
  terms: t,
});
const offered = (t: ReturnType<typeof terms>, player = 1): GameEvent => ({
  type: 'tradeOffered',
  player,
  terms: t,
});
const turn: GameEvent = { type: 'turnStarted', player: 1, turn: 5 };
const [a, b, c, d] = [1, 2, 3, 4].map((wood) => terms({ wood }, { rock: 1 })) as [
  ReturnType<typeof terms>,
  ReturnType<typeof terms>,
  ReturnType<typeof terms>,
  ReturnType<typeof terms>,
];

describe('offers among people', () => {
  it('allows three a turn, and counts again in the next', () => {
    const two = [turn, offered(a), offered(b)];
    expect(offerProblem(two, actions, offer(c))).toBeNull();
    const three = [...two, offered(c)];
    expect(offerProblem(three, actions, offer(d))).toContain('3 offers');
    expect(offerProblem([...three, turn], actions, offer(d))).toBeNull();
    // What others offered, and the one offer of a market day, are no reason.
    expect(
      offerProblem([turn, ...[a, b, c].map((t) => offered(t, 2))], actions, offer(d)),
    ).toBeNull();
    expect(offerProblem(three, { kind: 'marketDay', queue: [1] }, offer(d))).toBeNull();
  });

  it('does not take the same offer twice, unless it was a deal', () => {
    expect(offerProblem([turn, offered(a)], actions, offer(a))).toContain('already offered');
    const traded: GameEvent = { type: 'traded', player: 1, partner: 2, terms: a };
    expect(offerProblem([turn, offered(a), traded], actions, offer(a))).toBeNull();
  });

  it('keeps offers and counters to a size that means something', () => {
    const giant = terms({ wheat: 10 }, { rock: 10 });
    expect(offerProblem([turn], actions, offer(giant))).toContain('at most 4');
    expect(offerProblem([turn], actions, offer(terms({}, { rock: 5 })))).toContain('at most 4');
    const counter: Action = {
      player: 1,
      type: 'respondTrade',
      response: { kind: 'counter', terms: giant },
    };
    expect(offerProblem([turn], actions, counter)).toContain('at most 4');
  });
});
