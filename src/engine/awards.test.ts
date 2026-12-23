import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  COSTS,
  EDGES,
  type GameState,
  HEXES,
  VERTICES,
  edgeBetween,
  getVisibleEvents,
  longestTrail,
  pointsOf,
} from './index.ts';
import {
  coast,
  coastCorner,
  emptyIsland,
  give,
  giveCards,
  inlandEdge,
  pave,
  place,
  refused,
  rigRoll,
  run,
} from './testkit.ts';

const lengthOf = (edges: readonly number[], prepare?: (state: GameState) => void) => {
  const state = emptyIsland();
  prepare?.(state);
  pave(state, 0, edges);
  return state.players[0]!.roadLength;
};
const CENTER = 9;
const ring = (hex: number) => HEXES[hex]!.edges;
const tailOf = (hex: number) =>
  VERTICES[HEXES[hex]!.vertices[0]!]!.edges.find((e) => !ring(hex).includes(e))!;

describe('road length', () => {
  it('measures a straight road', () => expect(lengthOf(coast(3, 7))).toBe(7));

  it('does not add branches together', () => {
    const hub = HEXES[CENTER]!.vertices[0]!;
    const arms = VERTICES[hub]!.edges.flatMap((edge) => {
      const end = EDGES[edge]!.vertices.find((v) => v !== hub)!;
      return [edge, VERTICES[end]!.edges.find((e) => e !== edge)!];
    });
    expect(new Set(arms).size).toBe(6);
    expect(lengthOf(arms)).toBe(4);
  });

  it('counts a whole loop, and a loop with a tail', () => {
    expect(lengthOf(ring(CENTER))).toBe(6);
    expect(lengthOf([...ring(CENTER), tailOf(CENTER)])).toBe(7);
  });

  it('counts two loops sharing an edge', () => {
    const both = new Set([...ring(CENTER), ...ring(HEXES[CENTER]!.neighbors[0]!)]);
    expect(both.size).toBe(11);
    expect(lengthOf([...both])).toBe(11);
  });

  it('counts two loops joined by a road', () => {
    const bridge = tailOf(CENTER);
    const far = EDGES[bridge]!.vertices.find((v) => !HEXES[CENTER]!.vertices.includes(v))!;
    const other = VERTICES[far]!.hexes.find((h) => !ring(h).includes(bridge))!;
    expect(lengthOf([...ring(CENTER), bridge, ...ring(other)])).toBe(13);
  });

  it('is not interrupted by your own building', () =>
    expect(lengthOf(coast(0, 6), (s) => place(s, 0, coastCorner(2)))).toBe(6));

  it('may end at an opponent’s building but not pass it', () => {
    expect(lengthOf(coast(0, 6), (s) => place(s, 1, coastCorner(5)))).toBe(6);
    expect(lengthOf(coast(0, 6), (s) => place(s, 1, coastCorner(1)))).toBe(4);
  });

  it('agrees with a different method on random networks', () => {
    /**
     * A set of edges forms one trail exactly when it is connected and at most two corners have an
     * odd number of them. Corners an opponent holds count as a separate loose end for each road.
     */
    const byEuler = (edges: number[], blocked: Set<number>) => {
      let best = 0;
      for (let mask = 1; mask < 1 << edges.length; mask++) {
        const chosen = edges.filter((_, i) => mask & (1 << i));
        if (chosen.length <= best) continue;
        const ends = chosen.map((e) =>
          EDGES[e]!.vertices.map((v) => (blocked.has(v) ? `${v}/${e}` : `${v}`)),
        );
        const degree = new Map<string, number>();
        for (const v of ends.flat()) degree.set(v, (degree.get(v) ?? 0) + 1);
        if ([...degree.values()].filter((d) => d % 2 === 1).length > 2) continue;
        const reached = new Set([ends[0]![0]!]);
        for (let grew = true; grew;) {
          grew = false;
          for (const [a, b] of ends as [string, string][])
            if (reached.has(a) !== reached.has(b)) {
              reached.add(a).add(b);
              grew = true;
            }
        }
        if (reached.size === degree.size) best = chosen.length;
      }
      return best;
    };
    fc.assert(
      fc.property(
        fc.nat(71),
        fc.array(fc.nat(1000), { minLength: 3, maxLength: 11 }),
        fc.array(fc.nat(53), { maxLength: 4 }),
        (first, picks, blockers) => {
          const edges = [first];
          for (const pick of picks) {
            const frontier = [...new Set(edges.flatMap((e) => EDGES[e]!.neighbors))].filter(
              (e) => !edges.includes(e),
            );
            edges.push(frontier[pick % frontier.length]!);
          }
          const roads = EDGES.map((_, e) => (edges.includes(e) ? 0 : null));
          const buildings = VERTICES.map((_, v) =>
            blockers.includes(v) ? ({ player: 1, kind: 'settlement' } as const) : null,
          );
          expect(longestTrail(roads, buildings, 0)).toBe(byEuler(edges, new Set(blockers)));
        },
      ),
      { numRuns: 300 },
    );
  });
});

describe('Longest Road award', () => {
  const extend = (state: GameState, player: number, edge: number) => {
    state.activePlayer = player;
    give(state, player, COSTS.road);
    return run(state, { player, type: 'buildRoad', edge }).state;
  };
  /** The first coast corner from `from` that leads inland, as an index for coastCorner. */
  const inlandFrom = (from: number) => {
    let i = from;
    while (inlandEdge(coastCorner(i)) === undefined) i++;
    return i;
  };
  /** Player 1 settles on coast corner i, reached by an inland road. */
  const cutAt = (state: GameState, i: number) => {
    pave(state, 1, [inlandEdge(coastCorner(i))!]);
    give(state, 1, COSTS.settlement);
    state.activePlayer = 1;
    return run(state, { player: 1, type: 'buildSettlement', vertex: coastCorner(i) });
  };

  it('starts at 5 roads and is worth 2 points', () => {
    const state = emptyIsland();
    pave(state, 0, coast(0, 3));
    const four = extend(state, 0, coast(3, 1)[0]!);
    expect(four.longestRoad).toBeNull();
    const five = extend(four, 0, coast(4, 1)[0]!);
    expect(five.longestRoad).toBe(0);
    expect(pointsOf(five, 0)).toMatchObject({ longestRoad: 2, total: 2 });
  });

  it('stays on a tie and moves on strictly more', () => {
    const state = emptyIsland();
    pave(state, 0, coast(0, 5));
    state.longestRoad = 0;
    pave(state, 1, coast(10, 4));
    const tied = extend(state, 1, coast(14, 1)[0]!);
    expect(tied.longestRoad).toBe(0);
    expect(extend(tied, 1, coast(15, 1)[0]!).longestRoad).toBe(1);
  });

  it('is lost when cut below 5 with nobody else at 5', () => {
    const i = inlandFrom(2);
    const state = emptyIsland();
    pave(state, 0, coast(i - 2, 6));
    state.longestRoad = 0;
    const { state: after, events } = cutAt(state, i);
    expect(after.players[0]!.roadLength).toBe(3);
    expect(after.longestRoad).toBeNull();
    expect(events).toContainEqual({ type: 'longestRoadChanged', holder: null });
  });

  it('passes to the only player who is now longest', () => {
    const i = inlandFrom(2);
    const state = emptyIsland();
    pave(state, 0, coast(i - 2, 6));
    pave(state, 2, coast(i + 8, 5));
    state.longestRoad = 0;
    expect(cutAt(state, i).state.longestRoad).toBe(2);
  });

  it('is kept by a cut holder who still ties for longest', () => {
    const i = inlandFrom(1);
    const state = emptyIsland();
    pave(state, 0, coast(i - 1, 7)); // cut into 2 and 5
    pave(state, 2, coast(i + 10, 5));
    state.longestRoad = 0;
    const after = cutAt(state, i).state;
    expect(after.players[0]!.roadLength).toBe(5);
    expect(after.longestRoad).toBe(0);
  });

  it('is unheld when a cut leaves two others tied, until one is strictly longest', () => {
    const i = inlandFrom(2);
    const state = emptyIsland();
    pave(state, 0, coast(i - 2, 6));
    pave(state, 2, coast(i + 8, 5));
    pave(state, 3, coast(i + 16, 5));
    state.longestRoad = 0;
    const after = cutAt(state, i).state;
    expect(after.longestRoad).toBeNull();
    const claimed = extend(after, 3, coast(i + 21, 1)[0]!);
    expect(claimed.longestRoad).toBe(3);
  });

  it('ignores your own new settlement', () => {
    const state = emptyIsland();
    pave(state, 0, coast(0, 6));
    state.longestRoad = 0;
    give(state, 0, COSTS.settlement);
    const vertex = coastCorner(2);
    const after = run(state, { player: 0, type: 'buildSettlement', vertex }).state;
    expect(after.players[0]!.roadLength).toBe(6);
    expect(after.longestRoad).toBe(0);
  });
});

describe('Largest Army', () => {
  const playKnight = (state: GameState, player: number) => {
    giveCards(state, player, { knight: 1 });
    return run(
      { ...state, activePlayer: player, devPlayedThisTurn: false, phase: { kind: 'actions' } },
      {
        player,
        type: 'playKnight',
      },
    ).state;
  };

  it('starts at 3 Knights and changes hands only on strictly more', () => {
    let state = emptyIsland();
    state = playKnight(playKnight(state, 0), 0);
    expect(state.largestArmy).toBeNull();
    state = playKnight(state, 0);
    expect(state.largestArmy).toBe(0);
    expect(pointsOf(state, 0).largestArmy).toBe(2);
    for (let i = 0; i < 3; i++) state = playKnight(state, 1);
    expect(state.largestArmy).toBe(0);
    state = playKnight(state, 1);
    expect(state.largestArmy).toBe(1);
  });
});

describe('winning', () => {
  /** Nine points for `player`: four cities and a settlement. */
  const ninePoints = (player: number) => {
    const state = emptyIsland();
    [0, 3, 6, 9].forEach((i) => place(state, player, coastCorner(i), 'city'));
    place(state, player, coastCorner(12));
    return state;
  };

  it('happens at once when a point card is bought', () => {
    const state = ninePoints(0);
    give(state, 0, COSTS.devCard);
    state.deck = [...state.deck.filter((c) => c === 'knight'), 'victoryPoint'];
    const { state: after, events } = run(state, { player: 0, type: 'buyDevCard' });
    expect(after.phase).toEqual({ kind: 'gameOver', winner: 0 });
    expect(events.at(-1)).toMatchObject({ type: 'gameWon', winner: 0 });
    expect(pointsOf(after, 0)).toMatchObject({ victoryCards: 1, total: 10 });
    expect(refused(after, { player: 0, type: 'endTurn' })).toMatch(/over/);
  });

  it('waits for your own turn, then comes before the roll', () => {
    // Player 1 has 9 points and gains Longest Road when player 0 cuts player 2's road.
    const state = ninePoints(1);
    const hexes = [CENTER];
    const loop = hexes.flatMap(ring);
    pave(state, 2, loop.slice(0, 5));
    pave(state, 1, coast(20, 5));
    state.longestRoad = 2;
    const corners = HEXES[CENTER]!.vertices;
    const middle = corners[2]!;
    pave(state, 0, [VERTICES[middle]!.edges.find((e) => !loop.includes(e))!]);
    give(state, 0, COSTS.settlement);
    const cut = run(state, { player: 0, type: 'buildSettlement', vertex: middle }).state;
    expect(cut.longestRoad).toBe(1);
    expect(pointsOf(cut, 1).total).toBe(11);
    expect(cut.phase.kind).toBe('actions');
    const { state: over, events } = run(cut, { player: 0, type: 'endTurn' });
    expect(over.phase).toEqual({ kind: 'gameOver', winner: 1 });
    expect(events.map((e) => e.type)).toEqual(['turnStarted', 'gameWon']);
  });

  it('can come from a Knight, before the robber moves', () => {
    const state = ninePoints(0);
    state.players[0]!.playedDevCards.knight = 2;
    giveCards(state, 0, { knight: 1 });
    const after = run(state, { player: 0, type: 'playKnight' }).state;
    expect(after.phase).toEqual({ kind: 'gameOver', winner: 0 });
  });

  it('reveals the winner’s point cards to everyone, and nobody else’s', () => {
    const state = ninePoints(0);
    giveCards(state, 1, { victoryPoint: 2 });
    give(state, 0, COSTS.devCard);
    state.deck = [...state.deck.filter((c) => c !== 'victoryPoint'), 'victoryPoint'];
    const { events } = run(state, { player: 0, type: 'buyDevCard' });
    const seenBy = (viewer: number) => {
      const won = getVisibleEvents(events, viewer).at(-1)!;
      if (won.type !== 'gameWon') throw new Error('expected a win');
      return won.points.map((p) => [p.victoryCards, p.total]);
    };
    expect(seenBy(2)).toEqual([
      [1, 10],
      [0, 0],
      [0, 0],
      [0, 0],
    ]);
    expect(seenBy(1)).toEqual([
      [1, 10],
      [2, 2],
      [0, 0],
      [0, 0],
    ]);
  });

  it('respects the target', () => {
    const state = ninePoints(0);
    expect(run(rigRoll(state, 5), { player: 0, type: 'roll' }).state.phase.kind).toBe('actions');
    const short = { ...state, config: { ...state.config, targetPoints: 9 } };
    expect(run(rigRoll(short, 5), { player: 0, type: 'roll' }).state.phase.kind).toBe('gameOver');
  });
});

it('finds edges between neighbors', () => {
  const [a, b] = EDGES[10]!.vertices;
  expect(edgeBetween(a, b)).toBe(10);
});
