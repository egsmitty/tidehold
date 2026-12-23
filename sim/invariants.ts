import { countCards, DEV_CARDS, EDGES, RESOURCES, VERTICES } from '../src/engine/index.ts';
import type { DevCard, GameState, PlayerId, VertexId } from '../src/engine/index.ts';

const DECK: Record<DevCard, number> = {
  knight: 14,
  victoryPoint: 5,
  roadBuilder: 2,
  harvest: 2,
  monopoly: 2,
};
const CARDS_PER_RESOURCE = 19;

/**
 * Longest trail by plain exhaustive search. It is written separately from the engine's version on
 * purpose: two independent answers that agree are worth more than one.
 */
export const longestTrail = (state: GameState, player: PlayerId): number => {
  const used = new Set<number>();
  const extend = (at: VertexId): number => {
    const building = state.buildings[at];
    if (building && building.player !== player && used.size > 0) return 0;
    let best = 0;
    for (const edge of VERTICES[at]!.edges) {
      if (state.roads[edge] !== player || used.has(edge)) continue;
      const [a, b] = EDGES[edge]!.vertices;
      used.add(edge);
      best = Math.max(best, 1 + extend(a === at ? b : a));
      used.delete(edge);
    }
    return best;
  };
  return Math.max(...VERTICES.map((_, vertex) => extend(vertex)));
};

/** Every rule of bookkeeping the state breaks, as sentences. Empty when all is well. */
export const findViolations = (state: GameState): string[] => {
  const problems: string[] = [];
  const expect = (ok: boolean, problem: string) => {
    if (!ok) problems.push(problem);
  };
  const expectCount = (count: number, name: string) =>
    expect(Number.isInteger(count) && count >= 0, `${name} is ${count}`);
  const { players, supply, deck, buildings, roads } = state;

  for (const resource of RESOURCES) {
    expectCount(supply[resource], `supply of ${resource}`);
    const total = players.reduce((sum, p) => sum + p.hand[resource], supply[resource]);
    expect(total === CARDS_PER_RESOURCE, `${total} ${resource} cards exist, not 19`);
  }

  for (const card of DEV_CARDS) {
    const inDeck = deck.filter((other) => other === card).length;
    const total = players.reduce(
      (sum, p) => sum + p.devCards[card] + p.playedDevCards[card],
      inDeck,
    );
    expect(total === DECK[card], `${total} ${card} cards exist, not ${DECK[card]}`);
  }

  players.forEach((player, id) => {
    for (const resource of RESOURCES) {
      expectCount(player.hand[resource], `player ${id}'s ${resource}`);
    }
    for (const card of DEV_CARDS) {
      expectCount(player.devCards[card], `player ${id}'s ${card}`);
      expectCount(player.playedDevCards[card], `player ${id}'s played ${card}`);
      expectCount(player.boughtThisTurn[card], `player ${id}'s ${card} bought this turn`);
      expect(
        player.boughtThisTurn[card] <= player.devCards[card],
        `player ${id} bought more ${card} cards this turn than they hold`,
      );
    }

    const owned = (kind: 'settlement' | 'city') =>
      buildings.filter((b) => b?.player === id && b.kind === kind).length;
    const pieces = [
      ['roads', roads.filter((owner) => owner === id).length, player.stock.roads, 15],
      ['settlements', owned('settlement'), player.stock.settlements, 5],
      ['cities', owned('city'), player.stock.cities, 4],
    ] as const;
    for (const [name, onBoard, inStock, limit] of pieces) {
      expectCount(inStock, `player ${id}'s stock of ${name}`);
      expect(
        onBoard + inStock === limit,
        `player ${id} has ${onBoard} ${name} on the board and ${inStock} in stock, not ${limit}`,
      );
    }

    const trail = longestTrail(state, id);
    expect(
      player.roadLength === trail,
      `player ${id}'s road length is ${player.roadLength}, but the longest trail is ${trail}`,
    );
  });

  EDGES.forEach(({ vertices: [a, b] }) =>
    expect(!(buildings[a] && buildings[b]), `buildings at ${a} and ${b} are adjacent`),
  );

  /** The holder must deserve an award, and nobody may be left waiting for one they have earned. */
  const checkAward = (name: string, holder: PlayerId | null, scores: number[], least: number) => {
    const best = Math.max(...scores);
    if (holder === null) {
      const leaders = scores.filter((score) => score === best).length;
      expect(best < least || leaders > 1, `nobody holds ${name}, but one player has ${best}`);
      return;
    }
    const score = scores[holder]!;
    expect(score >= least, `player ${holder} holds ${name} with only ${score}`);
    expect(score === best, `player ${holder} holds ${name} with ${score}, but someone has ${best}`);
  };
  const lengths = players.map((p) => p.roadLength);
  const knights = players.map((p) => p.playedDevCards.knight);
  checkAward('Longest Road', state.longestRoad, lengths, 5);
  checkAward('Largest Army', state.largestArmy, knights, 3);

  if (state.phase.kind === 'discarding') {
    state.phase.owed.forEach((owed, id) =>
      expect(
        owed <= countCards(players[id]!.hand),
        `player ${id} owes ${owed} cards but holds fewer`,
      ),
    );
  }
  return problems;
};
