import { describe, expect, it } from 'vitest';
import {
  type Board,
  type BoardType,
  COAST,
  EDGES,
  type GameState,
  RESOURCES,
  TERRAIN_RESOURCE,
  VERTICES,
  applyInPlace,
  boardProblem,
  cloneState,
  countCards,
  createGame,
  emptyCounts,
  getLegalActions,
  pips,
} from './index.ts';
import { CONFIG, emptyIsland, refused, run } from './testkit.ts';

const tally = (items: unknown[]) => {
  const counts: Record<string, number> = {};
  for (const item of items) counts[String(item)] = (counts[String(item)] ?? 0) + 1;
  return counts;
};

describe('boards', () => {
  const make = (boardType: BoardType, seed: string) =>
    createGame({ ...CONFIG, boardType }, seed).state;
  const boards = (['classic', 'randomTiles', 'randomAll'] as const).flatMap((boardType) =>
    Array.from({ length: 100 }, (_, i) => ({ boardType, state: make(boardType, `board-${i}`) })),
  );
  const ofType = (type: BoardType) =>
    boards.filter((b) => b.boardType === type).map((b) => b.state.board);
  const distinct = (values: unknown[]) => new Set(values.map((v) => JSON.stringify(v))).size;

  it('use exactly the right tiles, tokens and harbors', () => {
    for (const { state } of boards) {
      expect(tally(state.board.hexes.map((h) => h.terrain))).toEqual({
        forest: 4,
        pasture: 4,
        fields: 4,
        hills: 3,
        mountains: 3,
        desert: 1,
      });
      expect(tally(state.board.hexes.map((h) => h.number))).toEqual({
        null: 1,
        2: 1,
        12: 1,
        ...Object.fromEntries([3, 4, 5, 6, 8, 9, 10, 11].map((n) => [n, 2])),
      });
      expect(tally(state.board.harbors.map((h) => h.kind))).toEqual({
        any: 4,
        ...Object.fromEntries(RESOURCES.map((r) => [r, 1])),
      });
      expect(state.board.hexes[state.robber]).toEqual({ terrain: 'desert', number: null });
      expect(boardProblem(state.board)).toBeNull();
    }
  });

  it('space harbors 2, 2, 3 around the coast so no corner touches two', () => {
    for (const { state } of boards) {
      const spots = state.board.harbors.map((h) => COAST.indexOf(h.edge)).sort((a, b) => a - b);
      const gaps = spots.map((s, i) => ((spots[(i + 1) % 9]! - s + 30) % 30) - 1);
      expect('2,2,3,'.repeat(6)).toContain(gaps.join());
      const corners = state.board.harbors.flatMap((h) => EDGES[h.edge]!.vertices);
      expect(new Set(corners).size).toBe(18);
    }
  });

  it('never put a 6 or 8 beside another', () => {
    for (const { state } of boards)
      for (const edge of EDGES) {
        const hot = edge.hexes.filter((h) => [6, 8].includes(state.board.hexes[h]!.number!));
        expect(hot.length).toBeLessThan(2);
      }
  });

  it('classic is always the same island', () => {
    expect(distinct(ofType('classic'))).toBe(1);
    const { hexes, harbors } = ofType('classic')[0]!;
    // Written out a second time on purpose, so that a slip in either copy shows up.
    expect(hexes.map((h) => `${h.terrain} ${h.number}`)).toEqual([
      ...['mountains 10', 'pasture 2', 'forest 9'],
      ...['fields 12', 'hills 6', 'pasture 4', 'hills 10'],
      ...['fields 9', 'forest 11', 'desert null', 'forest 3', 'mountains 8'],
      ...['forest 8', 'mountains 3', 'fields 4', 'pasture 5'],
      ...['hills 5', 'fields 6', 'pasture 11'],
    ]);
    const clockwise = [...harbors].sort((a, b) => COAST.indexOf(a.edge) - COAST.indexOf(b.edge));
    expect(clockwise.map((h) => h.kind).join()).toBe('any,wheat,rock,any,sheep,any,any,brick,wood');
  });

  it('random tiles shuffles terrain but keeps the numbers in their usual order', () => {
    const made = ofType('randomTiles');
    expect(distinct(made.map((b) => b.hexes.map((h) => h.terrain)))).toBe(100);
    // Only the desert's position can shift the numbers.
    const byDesert = new Map<number, string>();
    for (const { hexes } of made) {
      const desert = hexes.findIndex((h) => h.terrain === 'desert');
      const numbers = hexes.map((h) => h.number).join();
      expect(byDesert.get(desert) ?? numbers).toBe(numbers);
      byDesert.set(desert, numbers);
    }
    expect(byDesert.size).toBeGreaterThan(10);

    // Around the outside counterclockwise, then the inner ring, then the center.
    const path = [0, 3, 7, 12, 16, 17, 18, 15, 11, 6, 2, 1, 4, 8, 13, 14, 10, 5, 9];
    for (const { hexes } of made)
      expect(path.flatMap((h) => hexes[h]!.number ?? [])).toEqual([
        5, 2, 6, 3, 8, 10, 9, 12, 11, 4, 8, 10, 9, 4, 5, 6, 3, 11,
      ]);
    expect(distinct(made.map((b) => b.harbors))).toBeGreaterThan(90);
  });

  it('random tiles and numbers also keeps equal numbers apart', () => {
    const made = ofType('randomAll');
    expect(distinct(made.map((b) => b.hexes.map((h) => h.number)))).toBe(100);
    for (const edge of EDGES)
      for (const { hexes } of made) {
        const [a, b] = edge.hexes.map((h) => hexes[h]!.number);
        if (b !== undefined) expect(a).not.toBe(b);
      }
  });

  it('custom uses your board, and explains one that cannot be played', () => {
    const base = ofType('classic')[0]!;
    const edit = (change: (board: Board) => void) => {
      const board = structuredClone(base);
      change(board);
      return board;
    };
    const mine = edit((b) => {
      b.hexes[0] = { terrain: 'fields', number: 6 };
      b.hexes[1] = { terrain: 'desert', number: null };
      b.harbors.pop();
    });
    const { state } = createGame({ ...CONFIG, boardType: 'custom', customBoard: mine }, 'x');
    expect(state.board).toEqual(mine);
    expect(state.robber).toBe(1);

    const problems: [RegExp, Board | undefined][] = [
      [/not a board/, undefined],
      [/19 tiles/, edit((b) => b.hexes.pop())],
      [/number/, edit((b) => (b.hexes[0]!.number = 7))],
      [/number/, edit((b) => (b.hexes[0]!.number = null))],
      [/desert has no/, edit((b) => (b.hexes[9]!.number = 4))],
      [/at least one desert/, edit((b) => (b.hexes[9] = { terrain: 'forest', number: 4 }))],
      [/marked spots/, edit((b) => (b.harbors[0]!.edge = COAST[2]!))],
      [/one each/, edit((b) => (b.harbors[0]!.edge = b.harbors[1]!.edge))],
      [/kind of trade/, edit((b) => (b.harbors[0]!.kind = 'gold' as never))],
    ];
    for (const [reason, customBoard] of problems) {
      expect(boardProblem(customBoard)).toMatch(reason);
      expect(() => createGame({ ...CONFIG, boardType: 'custom', customBoard }, 'x')).toThrow(
        reason,
      );
    }
  });

  it('repeat for the same seed and differ for another', () => {
    expect(createGame(CONFIG, 'a')).toEqual(createGame(CONFIG, 'a'));
    expect(createGame(CONFIG, 'a').state.board).not.toEqual(createGame(CONFIG, 'b').state.board);
  });

  it('count pips', () => {
    expect([2, 6, 8, 12, null].map(pips)).toEqual([1, 5, 5, 1, 0]);
  });
});

describe('randomness', () => {
  it('keeps the board but changes the deck when entropy changes', () => {
    const [a, b] = [1, 2].map((entropy) => createGame(CONFIG, 'same', entropy).state);
    expect(a!.board).toEqual(b!.board);
    expect(a!.deck).not.toEqual(b!.deck);
    expect(() => createGame(CONFIG, 'same', -1)).toThrow();
  });

  it('rolls fair, independent dice from real entropy', () => {
    const start = emptyIsland();
    start.phase = { kind: 'beforeRoll' };
    start.dice = null;
    const rolls = 36_000;
    const seeds = new Uint32Array(rolls);
    // eslint-disable-next-line no-restricted-globals -- real randomness is what is tested here
    for (let i = 0; i < rolls; i += 10_000) crypto.getRandomValues(seeds.subarray(i, i + 10_000));
    const faces = Array<number>(36).fill(0);
    for (const entropy of seeds) {
      const state = cloneState(start);
      applyInPlace(state, { player: 0, type: 'roll', entropy });
      faces[(state.dice![0] - 1) * 6 + state.dice![1] - 1]! += 1;
    }
    // Chi-squared with 35 degrees of freedom exceeds 90 about once in a million honest runs.
    const chiSquared = faces.reduce((sum, n) => sum + (n - rolls / 36) ** 2 / (rolls / 36), 0);
    expect(chiSquared).toBeLessThan(90);
  }, 30_000);

  it('refuses malformed entropy', () => {
    const state = { ...emptyIsland(), phase: { kind: 'beforeRoll' } as const };
    for (const entropy of [-1, 1.5, 2 ** 32, NaN])
      expect(refused(state, { player: 0, type: 'roll', entropy })).toMatch(/entropy/);
  });
});

describe('setup', () => {
  /** Plays setup with the first legal choice each time, recording who placed. */
  const playSetup = (start: GameState) => {
    let state = start;
    const steps: { player: number; vertex: number; gained: number; state: GameState }[] = [];
    while (state.turn === 0) {
      const player = state.activePlayer;
      const settle = getLegalActions(state, player)[7]!;
      if (settle.type !== 'buildSettlement') throw new Error('expected a settlement');
      const before = countCards(state.players[player]!.hand);
      state = run(state, settle).state;
      steps.push({
        player,
        vertex: settle.vertex,
        gained: countCards(state.players[player]!.hand) - before,
        state,
      });
      state = run(state, getLegalActions(state, player)[0]!).state;
    }
    return { state, steps };
  };

  it.each([3, 4] as const)('goes round and back again with %i players', (playerCount) => {
    const start = createGame({ ...CONFIG, playerCount }, 'snake').state;
    const { state, steps } = playSetup(start);
    const first = start.startingPlayer;
    const round = Array.from({ length: playerCount }, (_, i) => (first + i) % playerCount);
    expect(steps.map((s) => s.player)).toEqual([...round, ...[...round].reverse()]);
    expect(state.activePlayer).toBe(first);
    expect(state.phase).toEqual({ kind: 'beforeRoll' });
    expect(state.turn).toBe(1);
  });

  it('gives starting cards for the second settlement only', () => {
    const { state, steps } = playSetup(createGame(CONFIG, 'cards').state);
    steps.slice(0, 4).forEach((step) => expect(step.gained).toBe(0));
    for (const step of steps.slice(4)) {
      const expected = emptyCounts();
      for (const hex of VERTICES[step.vertex]!.hexes) {
        const resource = TERRAIN_RESOURCE[state.board.hexes[hex]!.terrain];
        if (resource) expected[resource] += 1;
      }
      expect(state.players[step.player]!.hand).toEqual(expected);
    }
  });

  it('applies the distance rule and ties the road to the new settlement', () => {
    const start = createGame(CONFIG, 'distance').state;
    const first = start.activePlayer;
    const placed = run(start, { player: first, type: 'buildSettlement', vertex: 20 }).state;
    const far = EDGES.findIndex((e) => !e.vertices.includes(20));
    expect(refused(placed, { player: first, type: 'buildRoad', edge: far })).toMatch(/just placed/);
    const edge = VERTICES[20]!.edges[0]!;
    const next = run(placed, { player: first, type: 'buildRoad', edge }).state;
    const player = next.activePlayer;
    expect(refused(next, { player, type: 'buildSettlement', vertex: 20 })).toMatch(/already/);
    for (const vertex of VERTICES[20]!.neighbors)
      expect(refused(next, { player, type: 'buildSettlement', vertex })).toMatch(/too close/);
  });

  it('has the starting player win the roll-off', () => {
    for (let i = 0; i < 50; i++) {
      const { state, events } = createGame(CONFIG, `roll-${i}`);
      const event = events[0]!;
      if (event.type !== 'rollOff') throw new Error('expected a roll-off');
      expect(event.rolls.flat(2).every((die) => die === null || (die >= 1 && die <= 6))).toBe(true);
      const last = event.rolls.at(-1)!.map((dice) => (dice ? dice[0] + dice[1] : 0));
      const best = Math.max(...last);
      expect(last.filter((n) => n === best)).toHaveLength(1);
      expect(last.indexOf(best)).toBe(state.startingPlayer);
    }
  });
});
