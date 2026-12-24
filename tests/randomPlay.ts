/** Random play shared by the property tests. */
import fc from 'fast-check';
import {
  type Action,
  EDGES,
  type GameConfig,
  type GameEvent,
  type GameState,
  PIECE_LIMITS,
  RESOURCES,
  type Rng,
  applyAction,
  checkAction,
  countDevCards,
  createGame,
  emptyCounts,
  getLegalActions,
  nextFloat,
  nextInt,
  playersToAct,
  seedToState,
} from '../src/engine/index.ts';

/** A plain check: these run millions of times, and `expect` is too slow for that. */
const need = (condition: boolean, problem: string) => {
  if (!condition) throw new Error(`Invariant broken: ${problem}`);
};

export const configs: fc.Arbitrary<GameConfig> = fc.record({
  playerCount: fc.constantFrom(3 as const, 4 as const),
  boardType: fc.constantFrom('classic' as const, 'randomTiles' as const, 'randomAll' as const),
  targetPoints: fc.integer({ min: 8, max: 12 }),
  houseRules: fc.record({
    friendlyRobber: fc.boolean(),
    eventDeck: fc.boolean(),
    marketDay: fc.boolean(),
    tradeFirst: fc.boolean(),
  }),
});

const randomCards = (rng: Rng, limit: number) => {
  const cards = emptyCounts();
  for (let i = nextInt(rng, limit) + 1; i > 0; i--) cards[RESOURCES[nextInt(rng, 5)]!] += 1;
  return cards;
};

/** A random legal action, with trades and counters mixed in and building preferred. */
const pickAction = (state: GameState, rng: Rng): Action => {
  const waiting = playersToAct(state.phase, state.activePlayer);
  const player = waiting[nextInt(rng, waiting.length)]!;
  if (state.phase.kind === 'discarding') {
    const left = { ...state.players[player]!.hand };
    const cards = emptyCounts();
    for (let i = state.phase.owed[player]!; i > 0; i--) {
      const held = RESOURCES.filter((r) => left[r] > 0);
      const r = held[nextInt(rng, held.length)]!;
      left[r] -= 1;
      cards[r] += 1;
    }
    return { player, type: 'discard', cards };
  }
  if (nextFloat(rng) < 0.3) {
    // Now and then an open request, which gives nothing.
    const give = nextFloat(rng) < 0.2 ? emptyCounts() : randomCards(rng, 2);
    const terms = { give, want: randomCards(rng, 2) };
    const guess: Action =
      state.phase.kind === 'tradePending'
        ? { player, type: 'respondTrade', response: { kind: 'counter', terms } }
        : { player, type: 'offerTrade', terms };
    if (!checkAction(state, guess)) return guess;
  }
  const legal = getLegalActions(state, player);
  if (legal[0]?.type === 'roll' && nextFloat(rng) < 0.5)
    return { player, type: 'roll', entropy: nextInt(rng, 2 ** 32) };
  const builds = legal.filter((a) => ['buildCity', 'buildSettlement'].includes(a.type));
  const pool = builds.length > 0 && nextFloat(rng) < 0.8 ? builds : legal;
  need(pool.length > 0, `no legal action in ${state.phase.kind}`);
  return pool[nextInt(rng, pool.length)]!;
};

export const checkInvariants = (state: GameState) => {
  for (const r of RESOURCES) {
    let total = state.supply[r];
    need(state.supply[r] >= 0, `negative supply of ${r}`);
    for (const p of state.players) {
      need(p.hand[r] >= 0, `negative hand of ${r}`);
      total += p.hand[r];
    }
    need(total === 19, `${total} cards of ${r}`);
  }

  let devCards = state.deck.length;
  for (const p of state.players)
    devCards += countDevCards(p.devCards) + countDevCards(p.playedDevCards);
  need(devCards === 25, `${devCards} development cards`);

  state.players.forEach((p, id) => {
    const built = (kind: string) =>
      state.buildings.filter((b) => b?.player === id && b.kind === kind).length;
    const { roads, settlements, cities } = p.stock;
    need(Math.min(roads, settlements, cities) >= 0, 'negative stock');
    need(roads + state.roads.filter((r) => r === id).length === PIECE_LIMITS.roads, 'roads');
    need(settlements + built('settlement') === PIECE_LIMITS.settlements, 'settlements');
    need(cities + built('city') === PIECE_LIMITS.cities, 'cities');
  });

  for (const { vertices } of EDGES)
    need(
      vertices.some((v) => state.buildings[v] === null),
      'two buildings are adjacent',
    );

  const lengths = state.players.map((p) => p.roadLength);
  const longest = Math.max(...lengths);
  if (state.longestRoad !== null)
    need(longest >= 5 && lengths[state.longestRoad] === longest, 'Longest Road holder');
  else if (longest >= 5)
    need(lengths.filter((n) => n === longest).length > 1, 'Longest Road was not awarded');

  const knights = state.players.map((p) => p.playedDevCards.knight);
  const most = Math.max(...knights);
  if (state.largestArmy !== null)
    need(most >= 3 && knights[state.largestArmy] === most, 'Largest Army holder');
  else need(most < 3, 'Largest Army was not awarded');
};

export const playRandomly = (
  config: GameConfig,
  seed: string,
  steps: number,
  visit: (state: GameState, action: Action, events: GameEvent[]) => void,
  entropy?: number,
) => {
  // Not the engine's own seed, or our choices would follow the shuffled deck.
  const rng: Rng = { state: seedToState(`${seed}/choices`) };
  const { state: start, events } = createGame(config, seed, entropy);
  let state = start;
  const actions: Action[] = [];
  for (let i = 0; i < steps && state.phase.kind !== 'gameOver'; i++) {
    const action = pickAction(state, rng);
    const result = applyAction(state, action);
    if (!result.ok) throw new Error(`${action.type}: ${result.error.message}`);
    state = result.state;
    actions.push(action);
    events.push(...result.events);
    visit(state, action, result.events);
  }
  return { state, actions, events };
};
