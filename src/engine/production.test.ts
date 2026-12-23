import { describe, expect, it } from 'vitest';
import { type GameState, HEXES, countCards, getLegalActions } from './index.ts';
import { cards, emptyIsland, give, place, refused, rigRoll, run, setHex } from './testkit.ts';

const roll = { player: 0, type: 'roll' } as const;
/** Two hexes with no corner in common. */
const HEX_A = 9;
const HEX_B = 18;
const cornersOf = (hex: number) => HEXES[hex]!.vertices;

const rollFor = (state: GameState, total: number) => run(rigRoll(state, total), roll);

describe('production', () => {
  it('pays 1 per settlement and 2 per city', () => {
    const state = emptyIsland();
    setHex(state, HEX_A, 'forest', 5);
    place(state, 0, cornersOf(HEX_A)[0]!);
    place(state, 1, cornersOf(HEX_A)[2]!, 'city');
    const after = rollFor(state, 5).state;
    expect(after.players.map((p) => p.hand.wood)).toEqual([1, 2, 0, 0]);
    expect(after.supply.wood).toBe(16);
    expect(rollFor(state, 4).state.players[0]!.hand.wood).toBe(0);
  });

  it('is blocked by the robber', () => {
    const state = emptyIsland();
    setHex(state, HEX_A, 'forest', 5);
    setHex(state, HEX_B, 'hills', 5);
    place(state, 0, cornersOf(HEX_A)[0]!);
    place(state, 0, cornersOf(HEX_B)[0]!);
    state.robber = HEX_A;
    expect(rollFor(state, 5).state.players[0]!.hand).toEqual(cards({ brick: 1 }));
  });

  it('gives nobody anything when several are owed more than the supply', () => {
    const state = emptyIsland();
    setHex(state, HEX_A, 'forest', 5);
    setHex(state, HEX_B, 'hills', 5);
    place(state, 0, cornersOf(HEX_A)[0]!, 'city');
    place(state, 1, cornersOf(HEX_A)[2]!);
    place(state, 1, cornersOf(HEX_B)[0]!);
    give(state, 3, { wood: 17 });
    const { state: after, events } = rollFor(state, 5);
    expect(after.players[0]!.hand.wood).toBe(0);
    // The other resource is judged separately and still pays.
    expect(after.players[1]!.hand).toEqual(cards({ brick: 1 }));
    expect(after.supply.wood).toBe(2);
    expect(events).toContainEqual(expect.objectContaining({ type: 'produced', short: ['wood'] }));
  });

  it('gives the remainder when only one player is owed', () => {
    const state = emptyIsland();
    setHex(state, HEX_A, 'forest', 5);
    place(state, 0, cornersOf(HEX_A)[0]!, 'city');
    place(state, 0, cornersOf(HEX_A)[2]!, 'city');
    give(state, 3, { wood: 16 });
    const after = rollFor(state, 5).state;
    expect(after.players[0]!.hand.wood).toBe(3);
    expect(after.supply.wood).toBe(0);
  });

  it('pays everyone when the supply is exactly enough', () => {
    const state = emptyIsland();
    setHex(state, HEX_A, 'forest', 5);
    place(state, 0, cornersOf(HEX_A)[0]!);
    place(state, 1, cornersOf(HEX_A)[2]!);
    give(state, 3, { wood: 17 });
    const after = rollFor(state, 5).state;
    expect(after.players.map((p) => p.hand.wood)).toEqual([1, 1, 0, 17]);
  });
});

describe('rolling a 7', () => {
  it('makes hands over 7 discard half, rounded down, roller included', () => {
    const state = emptyIsland();
    give(state, 0, { wood: 9 });
    give(state, 1, { brick: 7 });
    give(state, 2, { sheep: 8 });
    give(state, 3, { wheat: 15 });
    const rolled = rollFor(state, 7).state;
    expect(rolled.phase).toEqual({ kind: 'discarding', owed: [4, 0, 4, 7] });
    expect(refused(rolled, { player: 0, type: 'moveRobber', hex: 3 })).toBeTruthy();
    expect(
      refused(rolled, { player: 1, type: 'discard', cards: cards({ brick: 3 }) }),
    ).toBeTruthy();
    expect(refused(rolled, { player: 0, type: 'discard', cards: cards({ wood: 3 }) })).toMatch(/4/);
    expect(refused(rolled, { player: 0, type: 'discard', cards: cards({ rock: 4 }) })).toMatch(
      /do not have/,
    );
    const after = run(
      rolled,
      { player: 3, type: 'discard', cards: cards({ wheat: 7 }) },
      { player: 0, type: 'discard', cards: cards({ wood: 4 }) },
      { player: 2, type: 'discard', cards: cards({ sheep: 4 }) },
    ).state;
    expect(after.players.map((p) => countCards(p.hand))).toEqual([5, 7, 4, 8]);
    expect(after.supply.wood).toBe(14);
    expect(after.phase).toEqual({ kind: 'movingRobber', resume: 'actions' });
  });

  it('does not count development cards toward the limit', () => {
    const state = emptyIsland();
    give(state, 0, { wood: 7 });
    state.players[0]!.devCards.knight = 5;
    expect(rollFor(state, 7).state.phase.kind).toBe('movingRobber');
  });

  it('must move the robber, and the desert is allowed', () => {
    const state = emptyIsland();
    setHex(state, 0, 'forest', 5);
    const rolled = rollFor(state, 7).state;
    expect(refused(rolled, { player: 0, type: 'moveRobber', hex: 0 })).toMatch(/different/);
    expect(getLegalActions(rolled, 0)).toHaveLength(18);
    const after = run(rolled, { player: 0, type: 'moveRobber', hex: 1 }).state;
    expect(after.board.hexes[1]!.terrain).toBe('desert');
    expect(after.robber).toBe(1);
    expect(after.phase).toEqual({ kind: 'actions' });
  });
});

describe('stealing', () => {
  const beforeMove = () => {
    const state = emptyIsland();
    const corners = cornersOf(HEX_A);
    place(state, 0, corners[0]!);
    place(state, 1, corners[2]!);
    place(state, 2, corners[4]!);
    give(state, 0, { rock: 2 });
    state.phase = { kind: 'movingRobber', resume: 'actions' };
    return state;
  };
  const moveTo = (hex: number) => ({ player: 0, type: 'moveRobber', hex }) as const;

  it('takes nothing when nobody on the hex has cards', () => {
    const state = beforeMove();
    give(state, 3, { wood: 3 }); // has cards but no building there
    const { state: after, events } = run(state, moveTo(HEX_A));
    expect(after.phase.kind).toBe('actions');
    expect(events.some((e) => e.type === 'stole')).toBe(false);
  });

  it('takes from the only opponent who qualifies, never from yourself', () => {
    const state = beforeMove();
    give(state, 2, { wheat: 1 });
    const after = run(state, moveTo(HEX_A)).state;
    expect(after.players[0]!.hand).toEqual(cards({ rock: 2, wheat: 1 }));
    expect(countCards(after.players[2]!.hand)).toBe(0);
  });

  it('lets the roller choose among several', () => {
    const state = beforeMove();
    give(state, 1, { wood: 1 });
    give(state, 2, { wheat: 1 });
    give(state, 3, { sheep: 1 });
    const moved = run(state, moveTo(HEX_A)).state;
    expect(moved.phase).toMatchObject({ kind: 'stealing', victims: [1, 2] });
    for (const victim of [0, 3])
      expect(refused(moved, { player: 0, type: 'steal', victim })).toBeTruthy();
    const after = run(moved, { player: 0, type: 'steal', victim: 1 }).state;
    expect(after.players[0]!.hand.wood).toBe(1);
    expect(after.phase.kind).toBe('actions');
  });

  it('picks cards at random in proportion to the hand', () => {
    const state = beforeMove();
    give(state, 1, { wood: 3, brick: 1 });
    let wood = 0;
    for (let rng = 0; rng < 2000; rng++)
      wood += run({ ...state, rng: rng * 7919 }, moveTo(HEX_A)).state.players[0]!.hand.wood;
    expect(wood / 2000).toBeGreaterThan(0.7);
    expect(wood / 2000).toBeLessThan(0.8);
  });
});
