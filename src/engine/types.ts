/** The vocabulary shared by the engine, the bots and the interface. Data only, no logic. */

export const RESOURCES = ['wood', 'brick', 'sheep', 'wheat', 'rock'] as const;
export type Resource = (typeof RESOURCES)[number];
export type ResourceCounts = Record<Resource, number>;

export type Terrain = 'forest' | 'hills' | 'pasture' | 'fields' | 'mountains' | 'desert';

export const DEV_CARDS = ['knight', 'victoryPoint', 'roadBuilder', 'harvest', 'monopoly'] as const;
export type DevCard = (typeof DEV_CARDS)[number];
export type DevCounts = Record<DevCard, number>;

/** Seat number, 0-based, in clockwise turn order. */
export type PlayerId = number;
/** Indexes into the tables in geometry.ts. */
export type HexId = number;
export type VertexId = number;
export type EdgeId = number;

export interface HouseRules {
  friendlyRobber: boolean;
  eventDeck: boolean;
  marketDay: boolean;
  tradeFirst: boolean;
}

export const BOARD_TYPES = ['classic', 'randomTiles', 'randomAll', 'custom'] as const;
/**
 * classic: the fixed beginner island. randomTiles: shuffled terrain, numbers in the usual spiral.
 * randomAll: terrain and numbers both shuffled, kept fair. custom: `customBoard`.
 */
export type BoardType = (typeof BOARD_TYPES)[number];

export interface GameConfig {
  playerCount: 3 | 4;
  boardType: BoardType;
  /** Required when boardType is 'custom', and ignored otherwise. */
  customBoard?: Board;
  /** 8 to 12; the base game is 10. */
  targetPoints: number;
  houseRules: HouseRules;
}

export interface Harbor {
  edge: EdgeId;
  /** 'any' trades 3:1; a resource trades 2:1. */
  kind: Resource | 'any';
}

export interface Board {
  /** Indexed by HexId. The desert has no number. */
  hexes: { terrain: Terrain; number: number | null }[];
  harbors: Harbor[];
}

export interface Building {
  player: PlayerId;
  kind: 'settlement' | 'city';
}

export interface Stock {
  roads: number;
  settlements: number;
  cities: number;
}

/**
 * What the offering player gives and wants. Always from the offering player's side. An offer that
 * gives nothing is an open request: others may only name a price, as a counter, or decline.
 */
export interface TradeTerms {
  give: ResourceCounts;
  want: ResourceCounts;
}

export type TradeResponse =
  | { kind: 'accept' }
  | { kind: 'decline' }
  /** `terms` are still written from the offering player's side. */
  | { kind: 'counter'; terms: TradeTerms };

/** Where play continues after a detour such as a robber move. */
export type Resume = 'beforeRoll' | 'actions';

export type Phase =
  | { kind: 'setupSettlement' }
  | { kind: 'setupRoad'; settlement: VertexId }
  | { kind: 'beforeRoll' }
  /** `owed[player]` cards still to be discarded; players may answer in any order. */
  | { kind: 'discarding'; owed: number[] }
  | { kind: 'movingRobber'; resume: Resume }
  /** Only reached when several opponents qualify. */
  | { kind: 'stealing'; victims: PlayerId[]; resume: Resume }
  | { kind: 'actions' }
  | {
      kind: 'tradePending';
      offerer: PlayerId;
      terms: TradeTerms;
      /** Indexed by player; null while undecided, and always null for the offerer. */
      responses: (TradeResponse | null)[];
      /** null in a normal turn; in a market round, the players still to have a go. */
      marketQueue: PlayerId[] | null;
    }
  | { kind: 'roadBuilding'; remaining: number; resume: Resume }
  /** House rule: queue[0] may make one offer or pass. */
  | { kind: 'marketDay'; queue: PlayerId[] }
  | { kind: 'gameOver'; winner: PlayerId };

export interface PlayerState {
  hand: ResourceCounts;
  /** Unplayed development cards, including those bought this turn. */
  devCards: DevCounts;
  /** The subset of devCards bought this turn, which can't be played yet. */
  boughtThisTurn: DevCounts;
  playedDevCards: DevCounts;
  stock: Stock;
  /** Length of the longest trail. */
  roadLength: number;
}

export interface PublicState {
  config: GameConfig;
  board: Board;
  robber: HexId;
  buildings: (Building | null)[];
  roads: (PlayerId | null)[];
  supply: ResourceCounts;
  phase: Phase;
  startingPlayer: PlayerId;
  activePlayer: PlayerId;
  /** Counts from 1 once setup is over; 0 during setup. */
  turn: number;
  /** Settlements placed so far during setup. */
  setupPlaced: number;
  devPlayedThisTurn: boolean;
  /** Something was built or bought this turn, which ends trading under the Trade first rule. */
  builtThisTurn: boolean;
  /** This turn's dice, or null before the roll. */
  dice: [number, number] | null;
  longestRoad: PlayerId | null;
  largestArmy: PlayerId | null;
}

/** Everything, secrets included. Never hand this to a bot or draw it on screen. */
export interface GameState extends PublicState {
  players: PlayerState[];
  /** The last element is the top card. */
  deck: DevCard[];
  /** Seeded generator state. */
  rng: number;
  /** House rule: dice results left to draw, as 0..35. Empty when the rule is off. */
  eventDeck: number[];
}

export interface PlayerPublicInfo {
  handCount: number;
  devCount: number;
  playedDevCards: DevCounts;
  stock: Stock;
  roadLength: number;
  /** Buildings and awards; excludes hidden Victory Point cards. */
  visiblePoints: number;
}

/** What one player may know. */
export interface PlayerView extends PublicState {
  viewer: PlayerId;
  players: PlayerPublicInfo[];
  /** The viewer's own secrets. */
  own: {
    hand: ResourceCounts;
    devCards: DevCounts;
    boughtThisTurn: DevCounts;
    /** Includes Victory Point cards. */
    totalPoints: number;
  };
  deckSize: number;
  eventDeckSize: number;
}

export type Action = { player: PlayerId } &
  /** `entropy` (0 to 2^32 - 1) feeds true randomness in; without it the game's own seed is used. */
  (
    | { type: 'roll'; entropy?: number }
    | { type: 'endTurn' }
    /** Roads and settlements are free during setup, and roads during Road Builder. */
    | { type: 'buildRoad'; edge: EdgeId }
    | { type: 'buildSettlement'; vertex: VertexId }
    | { type: 'buildCity'; vertex: VertexId }
    | { type: 'buyDevCard' }
    | { type: 'playKnight' }
    | { type: 'playRoadBuilder' }
    /** Two resources, or fewer only when the supply holds fewer than two cards. */
    | { type: 'playHarvest'; resources: Resource[] }
    | { type: 'playMonopoly'; resource: Resource }
    | { type: 'moveRobber'; hex: HexId }
    | { type: 'steal'; victim: PlayerId }
    | { type: 'discard'; cards: ResourceCounts }
    /** Gives cards at the player's best rate for one card of `want`. */
    | { type: 'supplyTrade'; give: Resource; want: Resource }
    | { type: 'offerTrade'; terms: TradeTerms }
    | { type: 'respondTrade'; response: TradeResponse }
    /** Completes `partner`'s acceptance or counter. */
    | { type: 'completeTrade'; partner: PlayerId }
    | { type: 'cancelTrade' }
    | { type: 'passMarket' }
  );
export type ActionType = Action['type'];

export interface PointBreakdown {
  settlements: number;
  cities: number;
  longestRoad: number;
  largestArmy: number;
  victoryCards: number;
  total: number;
}

/** `null` in a secret field means "you are not allowed to know". */
export type GameEvent =
  /** Rounds of dice, indexed by player. `null` means the player was already out of a tie-break. */
  | { type: 'rollOff'; rolls: ([number, number] | null)[][]; startingPlayer: PlayerId }
  | { type: 'turnStarted'; player: PlayerId; turn: number }
  | { type: 'rolled'; player: PlayerId; dice: [number, number] }
  /** `gains` is indexed by player. `short` lists resources the supply could not pay in full. */
  | { type: 'produced'; gains: ResourceCounts[]; short: Resource[] }
  | { type: 'startingCards'; player: PlayerId; cards: ResourceCounts }
  | { type: 'builtRoad'; player: PlayerId; edge: EdgeId; free: boolean }
  | { type: 'builtSettlement'; player: PlayerId; vertex: VertexId; free: boolean }
  | { type: 'builtCity'; player: PlayerId; vertex: VertexId }
  | { type: 'boughtDevCard'; player: PlayerId; card: DevCard | null }
  | { type: 'playedDevCard'; player: PlayerId; card: DevCard }
  | { type: 'harvested'; player: PlayerId; cards: ResourceCounts }
  /** `taken` is indexed by player. */
  | { type: 'monopolized'; player: PlayerId; resource: Resource; taken: number[] }
  | { type: 'discarded'; player: PlayerId; cards: ResourceCounts }
  | { type: 'robberMoved'; player: PlayerId; hex: HexId }
  | { type: 'stole'; player: PlayerId; victim: PlayerId; resource: Resource | null }
  | { type: 'supplyTraded'; player: PlayerId; give: Resource; giveCount: number; want: Resource }
  | { type: 'tradeOffered'; player: PlayerId; terms: TradeTerms }
  | { type: 'tradeResponded'; player: PlayerId; response: TradeResponse }
  | { type: 'traded'; player: PlayerId; partner: PlayerId; terms: TradeTerms }
  | { type: 'tradeCancelled'; player: PlayerId }
  | { type: 'longestRoadChanged'; holder: PlayerId | null }
  | { type: 'largestArmyChanged'; holder: PlayerId }
  | { type: 'eventDeckShuffled' }
  | { type: 'marketOpened' }
  | { type: 'marketPassed'; player: PlayerId }
  | { type: 'marketClosed' }
  | { type: 'gameWon'; winner: PlayerId; points: PointBreakdown[] };

export interface RuleError {
  /** A sentence that can be shown to the player. */
  message: string;
}

export type ApplyResult =
  { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: RuleError };

/** Enough to reproduce a game exactly. */
export interface Replay {
  version: 1;
  config: GameConfig;
  /** Decides the board. */
  seed: string;
  /** Decides the deck, the roll-off and any roll without its own entropy. Derived from the seed if absent. */
  entropy?: number;
  actions: Action[];
}
