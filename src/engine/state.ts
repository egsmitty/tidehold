import { boardProblem, createBoard } from './board.ts';
import {
  DEV_DECK,
  EVENT_DECK_SIZE,
  PIECE_LIMITS,
  SUPPLY_PER_RESOURCE,
  emptyCounts,
  emptyDevCounts,
} from './constants.ts';
import { EDGES, VERTICES } from './geometry.ts';
import { type Rng, isEntropy, nextInt, seedToState, shuffle } from './rng.ts';
import {
  DEV_CARDS,
  type GameConfig,
  type GameEvent,
  type GameState,
  type PlayerId,
  type PlayerState,
} from './types.ts';

const newPlayer = (): PlayerState => ({
  hand: emptyCounts(),
  devCards: emptyDevCounts(),
  boughtThisTurn: emptyDevCounts(),
  playedDevCards: emptyDevCounts(),
  stock: { ...PIECE_LIMITS },
  roadLength: 0,
});

/** Everyone rolls two dice; those tied for highest roll again. */
const rollForStart = (rng: Rng, playerCount: number) => {
  const rolls: ([number, number] | null)[][] = [];
  let contenders: PlayerId[] = Array.from({ length: playerCount }, (_, i) => i);
  while (contenders.length > 1) {
    const round = Array<[number, number] | null>(playerCount).fill(null);
    for (const player of contenders) round[player] = [nextInt(rng, 6) + 1, nextInt(rng, 6) + 1];
    rolls.push(round);
    const totals = round.map((dice) => (dice ? dice[0] + dice[1] : 0));
    const best = Math.max(...totals);
    contenders = contenders.filter((player) => totals[player] === best);
  }
  return { rolls, startingPlayer: contenders[0]! };
};

export const newEventDeck = (rng: Rng): number[] =>
  shuffle(
    rng,
    Array.from({ length: EVENT_DECK_SIZE }, (_, i) => i),
  );

export const createGame = (
  config: GameConfig,
  seed: string,
  entropy?: number,
): { state: GameState; events: GameEvent[] } => {
  if (config.playerCount !== 3 && config.playerCount !== 4) {
    throw new Error('A game needs 3 or 4 players');
  }
  if (!Number.isInteger(config.targetPoints) || config.targetPoints < 8 || config.targetPoints > 12)
    throw new Error('The target must be a whole number from 8 to 12');

  if (entropy !== undefined && !isEntropy(entropy))
    throw new Error('Entropy must be a 32-bit number');
  if (config.boardType === 'custom') {
    const invalid = boardProblem(config.customBoard);
    if (invalid) throw new Error(invalid);
  }

  const board = createBoard(config, seed);
  const rng: Rng = { state: entropy ?? seedToState(`${seed}/play`) };
  const deck = shuffle(
    rng,
    DEV_CARDS.flatMap((card) => Array(DEV_DECK[card]).fill(card) as (typeof card)[]),
  );
  const eventDeck = config.houseRules.eventDeck ? newEventDeck(rng) : [];
  const { rolls, startingPlayer } = rollForStart(rng, config.playerCount);

  const supply = emptyCounts();
  for (const key of Object.keys(supply) as (keyof typeof supply)[])
    supply[key] = SUPPLY_PER_RESOURCE;

  return {
    state: {
      config,
      board,
      robber: board.hexes.findIndex((hex) => hex.terrain === 'desert'),
      buildings: Array(VERTICES.length).fill(null),
      roads: Array(EDGES.length).fill(null),
      supply,
      phase: { kind: 'setupSettlement' },
      startingPlayer,
      activePlayer: startingPlayer,
      turn: 0,
      setupPlaced: 0,
      devPlayedThisTurn: false,
      builtThisTurn: false,
      dice: null,
      longestRoad: null,
      largestArmy: null,
      players: Array.from({ length: config.playerCount }, newPlayer),
      deck,
      rng: rng.state,
      eventDeck,
    },
    events: [{ type: 'rollOff', rolls, startingPlayer }],
  };
};

/**
 * Copies everything that `applyInPlace` changes. The board and config never change, and phases
 * and buildings are always replaced rather than edited, so those are shared.
 */
export const cloneState = (state: GameState): GameState => ({
  ...state,
  buildings: state.buildings.slice(),
  roads: state.roads.slice(),
  supply: { ...state.supply },
  deck: state.deck.slice(),
  eventDeck: state.eventDeck.slice(),
  players: state.players.map((p) => ({
    hand: { ...p.hand },
    devCards: { ...p.devCards },
    boughtThisTurn: { ...p.boughtThisTurn },
    playedDevCards: { ...p.playedDevCards },
    stock: { ...p.stock },
    roadLength: p.roadLength,
  })),
});
