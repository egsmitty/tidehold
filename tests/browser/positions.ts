import {
  applyInPlace,
  countCards,
  createGame,
  emptyCounts,
  getLegalActions,
  playersToAct,
  robberVictims,
} from '../../src/engine/index.ts';
import {
  RESOURCES,
  type Action,
  type GameConfig,
  type GameState,
  type ResourceCounts,
} from '../../src/engine/types.ts';

const config: GameConfig = {
  playerCount: 4,
  boardType: 'classic',
  targetPoints: 12,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: true, tradeFirst: false },
};

const discardAny = (hand: ResourceCounts, owed: number): ResourceCounts => {
  const cards = emptyCounts();
  for (const resource of RESOURCES) {
    cards[resource] = Math.min(hand[resource], owed);
    owed -= cards[resource];
  }
  return cards;
};

/** A one for one swap between two players that both can pay, if there is one. */
const swap = (state: GameState, from: number, to: number) => {
  const holds = (player: number) => RESOURCES.filter((r) => state.players[player]!.hand[r] > 0);
  for (const give of holds(from))
    for (const want of holds(to))
      if (give !== want)
        return {
          give: { ...emptyCounts(), [give]: 1 },
          want: { ...emptyCounts(), [want]: 1 },
        };
  return null;
};

const offerBy = (state: GameState, player: number, other: number): Action | null => {
  const terms = swap(state, player, other);
  return terms && { player, type: 'offerTrade', terms };
};

const myPhase = (kind: GameState['phase']['kind']) => (state: GameState) =>
  state.phase.kind === kind && state.activePlayer === 0;

/** An offer to the human for something they do not hold. */
const offerTooDear = (state: GameState): Action | null => {
  const give = RESOURCES.find((r) => state.players[1]!.hand[r] > 0);
  const want = RESOURCES.find((r) => r !== give && state.players[0]!.hand[r] === 0);
  if (!give || !want) return null;
  const terms = { give: { ...emptyCounts(), [give]: 1 }, want: { ...emptyCounts(), [want]: 1 } };
  return { player: 1, type: 'offerTrade', terms };
};

/** Where the robber finds you alone, so that the theft is part of the same move. */
export const robbingHex = (state: GameState): number | null => {
  for (const action of getLegalActions(state, state.activePlayer)) {
    if (action.type !== 'moveRobber') continue;
    const victims = robberVictims(state, state.activePlayer, action.hex);
    if (victims.length === 1 && victims[0] === 0) return action.hex;
  }
  return null;
};

const canPlay = (state: GameState, type: Action['type']) =>
  myPhase('actions')(state) && getLegalActions(state, 0).some((action) => action.type === type);

/** Each finds a position; it may add one last move to get there. */
const WANTED = {
  discard: (state) => state.phase.kind === 'discarding' && state.phase.owed[0]! > 0,
  robber: myPhase('movingRobber'),
  stealing: myPhase('stealing'),
  roadBuilder: myPhase('roadBuilding'),
  /** Road Builder in hand, with both roads to come. */
  roadCard: (state) => canPlay(state, 'playRoadBuilder') && state.players[0]!.stock.roads >= 2,
  /** Road Builder in hand, with only one road piece left. */
  lastRoad: (state) => canPlay(state, 'playRoadBuilder') && state.players[0]!.stock.roads === 1,
  /** About to buy a card that can be played later. */
  buyCard: (state) => canPlay(state, 'buyDevCard') && state.deck.at(-1) === 'knight',
  /** A road and a settlement can both be built. */
  builder: (state) => canPlay(state, 'buildRoad') && canPlay(state, 'buildSettlement'),
  /** Enough to buy two cards, and the first is a point. */
  buyPoint: (state) =>
    canPlay(state, 'buyDevCard') &&
    state.deck.at(-1) === 'victoryPoint' &&
    (['sheep', 'wheat', 'rock'] as const).every((r) => state.players[0]!.hand[r] >= 2),
  /** Holding a point card. */
  pointCard: (state) => myPhase('actions')(state) && state.players[0]!.devCards.victoryPoint > 0,
  market: (state) => state.phase.kind === 'marketDay' && state.phase.queue[0] === 0,
  roll: (state) => myPhase('beforeRoll')(state) && state.turn > 30,
  myOffer: (state) => myPhase('actions')(state) && state.turn > 20 && offerBy(state, 0, 2),
  botOffer: (state) =>
    state.phase.kind === 'actions' && state.activePlayer === 1 && offerBy(state, 1, 0),
  /** Plenty to pay with on the human's turn. */
  richTurn: (state) =>
    myPhase('actions')(state) &&
    RESOURCES.filter((r) => state.players[0]!.hand[r] >= 2).length >= 3 &&
    state.players.slice(1).every(({ hand }) => countCards(hand) >= 4),
  /** On the human's turn, with a resource that no opponent holds. */
  noneHeld: (state) =>
    myPhase('actions')(state) &&
    RESOURCES.some((r) => state.players.every((player, id) => id === 0 || player.hand[r] === 0)),
  dearOffer: (state) =>
    state.phase.kind === 'actions' && state.activePlayer === 1 && offerTooDear(state),
  /** A computer player is about to roll its dice after ending the one before; see script.ts. */
  botEnds: (state) => state.phase.kind === 'actions' && state.activePlayer === 1 && state.turn > 20,
  /** A computer player is moving the robber, and can take one of your cards with it. */
  robbed: (state) =>
    state.phase.kind === 'movingRobber' &&
    state.activePlayer !== 0 &&
    countCards(state.players[0]!.hand) > 1 &&
    robbingHex(state) !== null,
  /** A Knight in hand that can be played. */
  knightCard: (state) => canPlay(state, 'playKnight'),
} satisfies Record<string, (state: GameState) => boolean | Action | null>;

/** From this game on the human saves Road Builder and builds every road they can. */
const ROAD_GAMES = 40;
const movesFor = (state: GameState, player: number, saveCard: boolean): Action[] => {
  const legal = getLegalActions(state, player);
  if (!saveCard || player !== 0) return legal;
  const roads = legal.filter(({ type }) => type === 'buildRoad');
  // Stop with one piece left, which is the point.
  if (roads.length > 0 && state.players[0]!.stock.roads > 1) return roads;
  return legal.filter(({ type }) => type !== 'playRoadBuilder' && type !== 'buildRoad');
};

export type Position = keyof typeof WANTED;

let found: Record<Position, string> | null = null;

/** Saved games stopped at each kind of moment, found by playing at random with a fixed seed. */
export const savedPositions = (): Record<Position, string> => {
  if (found) return found;
  const saves: Partial<Record<Position, string>> = {};
  const missing = new Set(Object.keys(WANTED) as Position[]);
  let random = 7;
  const pick = <T>(items: T[]): T => {
    random = (Math.imul(random, 1103515245) + 12345) >>> 0;
    return items[Math.floor((random / 2 ** 32) * items.length)]!;
  };
  for (let game = 0; missing.size > 0 && game < ROAD_GAMES + 60; game++) {
    const seed = `reload-${game}`;
    const { state } = createGame(config, seed);
    const actions: Action[] = [];
    while (state.phase.kind !== 'gameOver' && actions.length < 1500) {
      for (const name of missing) {
        const match = WANTED[name](state);
        if (!match) continue;
        const played = match === true ? actions : [...actions, match];
        const opponents = ['easy', 'easy', 'easy'];
        saves[name] = JSON.stringify({ version: 1, config, seed, actions: played, opponents });
        missing.delete(name);
      }
      const player = playersToAct(state.phase, state.activePlayer)[0]!;
      const action: Action =
        state.phase.kind === 'discarding'
          ? {
              player,
              type: 'discard',
              cards: discardAny(state.players[player]!.hand, state.phase.owed[player]!),
            }
          : pick(movesFor(state, player, game >= ROAD_GAMES));
      const problem = applyInPlace(state, action, []);
      if (problem) throw new Error(problem.message);
      actions.push(action);
    }
  }
  if (missing.size > 0) throw new Error(`Not found: ${[...missing].join(', ')}`);
  return (found = saves as Record<Position, string>);
};
