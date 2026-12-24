import {
  AWARD_POINTS,
  COSTS,
  HEXES,
  TERRAIN_RESOURCE,
  VERTICES,
  emptyCounts,
} from '../../engine/index.ts';
import {
  RESOURCES,
  type DevCard,
  type GameEvent,
  type PlayerId,
  type PlayerView,
  type Resource,
  type ResourceCounts,
  type VertexId,
} from '../../engine/types.ts';
import { HUMAN } from '../game/controller.ts';
import { CUT_MS, newMatchPoint, type Cut } from './cuts.ts';

/** Elements marked data-anchor="..." are where things travel from and to. */
export type Anchor =
  | 'board'
  | 'supply'
  | 'deck'
  | 'dice'
  | 'cards'
  /** The development card held up to read. */
  | 'reading'
  /** The newest line of the log. */
  | 'log'
  | `hex-${number}`
  | `slot-${Resource}`
  | `player-${PlayerId}`
  | `turn-${PlayerId}`;

export type Award = 'longestRoad' | 'largestArmy';

export type Item =
  | { kind: 'resource'; resource: Resource }
  /** The back of a resource card: its face is not for these eyes. */
  | { kind: 'secret' }
  /** null while the card is somebody else's. */
  | { kind: 'devCard'; card: DevCard | null }
  | { kind: 'played'; card: DevCard; player: PlayerId }
  | { kind: 'award'; award: Award }
  | { kind: 'offer' }
  | { kind: 'turn'; player: PlayerId };

/**
 * How a thing moves: a tossed card, one taken from your own hand, one falling off the table, a
 * flourish through the middle, a card you played going into the log.
 */
export type Path = 'toss' | 'taken' | 'drop' | 'draw' | 'show' | 'shelve' | 'award' | 'glide';

export interface PlannedFlight {
  item: Item;
  from: Anchor;
  to: Anchor;
  path: Path;
  /** The player who gives it up, if anyone. Their count goes down when it sets off, not before. */
  giver: PlayerId | null;
  /** The player who receives it, if anyone. Their count goes up when it lands, not before. */
  receiver: PlayerId | null;
  /** Milliseconds from the start of the scene, at medium speed. */
  start: number;
  /** Which way the path bows, so that two sides of a trade pass each other. */
  bow: 1 | -1;
}

/** A card stolen from you: its slot shakes, it is held up over the tray, and then it is gone. */
export const SHAKE_MS = 240;
export const LIFT_MS = 200;
export const HOLD_MS = 350;
const TOSS_MS = 620;

export const PATH_MS: Record<Path, number> = {
  toss: TOSS_MS,
  taken: LIFT_MS + HOLD_MS + TOSS_MS,
  drop: 620,
  draw: 1250,
  show: 1300,
  /** You know what you played, so it goes straight out of the way. */
  shelve: 480,
  award: 1300,
  glide: 480,
};

/** The dice tumble across the board, lie there to be read, then shrink into their corner. */
export const TUMBLE_MS = 1000;
export const READ_MS = 650;
export const RETURN_MS = 420;
export const DICE_MS = TUMBLE_MS + READ_MS + RETURN_MS;
/** Without movement they simply lie there. */
export const STILL_DICE_MS = 1400;
/** From the sign with the next player's name to their first move. The sign stays up meanwhile. */
const HANDOFF_MS = 220;
/** Lets the hexes light up before their cards set off. */
const PULSE_MS = 220;
const ROBBER_MS = 760;
/** A played card is up long enough to read before its effect begins. */
const SHOWN_MS = 850;
const PIECE_MS = 520;
const CITY_MS = 930;
const CITY_LANDS_MS = 560;
/** When a card you bought is turned over. */
export const DRAWN_MS = 560;
/** The winning move: a moment of quiet, then the winner's buildings hop one after another. */
export const WIN_HOLD_MS = 400;
export const HOP_GAP_MS = 90;
export const HOP_MS = 620;

export interface Scene {
  flights: PlannedFlight[];
  /** Moments that take the whole screen. What follows waits for them. */
  cuts: { cut: Cut; start: number }[];
  /** For each event, when the log may tell it. Never earlier than for the event before it. */
  told: number[];
  /** When the winner's buildings start to hop, if this move won the game. */
  victory: number | null;
  /** When the next move may begin without talking over this one. */
  length: number;
}

type Sides = Pick<PlannedFlight, 'giver' | 'receiver' | 'bow'>;

const placeOf = (player: PlayerId, resource: Resource): Anchor =>
  player === HUMAN ? `slot-${resource}` : `player-${player}`;

const listCards = (cards: Partial<ResourceCounts>): Resource[] =>
  RESOURCES.flatMap((resource) => Array<Resource>(cards[resource] ?? 0).fill(resource));

/** Which hexes a player's cards came from. The amounts always come from the engine's event. */
const sourcesOf = (view: PlayerView, player: PlayerId, resource: Resource, total: number) =>
  view.board.hexes.flatMap(({ terrain, number }, hex): Anchor[] => {
    if (TERRAIN_RESOURCE[terrain] !== resource || number !== total || hex === view.robber)
      return [];
    return HEXES[hex]!.vertices.flatMap((vertex) => {
      const building = view.buildings[vertex];
      if (building?.player !== player) return [];
      return Array<Anchor>(building.kind === 'city' ? 2 : 1).fill(`hex-${hex}`);
    });
  });

/**
 * Turns one move's events into a timed scene. The events must already be filtered for the human:
 * a card whose face is missing from them travels face down.
 */
export const planScene = (
  events: readonly GameEvent[],
  before: PlayerView,
  after: PlayerView,
  /** Whether big moments take the whole screen. */
  drama = false,
): Scene => {
  const flights: PlannedFlight[] = [];
  const cuts: Scene['cuts'] = [];
  const told: number[] = [];
  let victory: number | null = null;
  let clock = 0;
  let end = 0;
  let total = 0;
  let settled: VertexId | null = null;

  const send = (
    item: Item,
    from: Anchor,
    to: Anchor,
    path: Path,
    { giver = null, receiver = null, delay = 0, bow = 1 }: Partial<Sides> & { delay?: number },
  ) => {
    const start = clock + delay;
    flights.push({ item, from, to, path, giver, receiver, start, bow });
    end = Math.max(end, start + PATH_MS[path]);
  };
  /** Everything after it waits until it is over. */
  const cutTo = (cut: Cut) => {
    if (!drama) return;
    cuts.push({ cut, start: clock });
    clock += CUT_MS[cut.kind];
    end = Math.max(end, clock);
  };
  /** Deals several cards one after another; a big payout deals faster, not longer. */
  const deal = (
    moves: ({ resource: Resource; from: Anchor; to: Anchor } & Partial<Sides>)[],
    path: Path = 'toss',
  ) => {
    const gap = Math.min(75, 750 / Math.max(1, moves.length));
    moves.forEach(({ resource, from, to, ...sides }, i) =>
      send({ kind: 'resource', resource }, from, to, path, { ...sides, delay: i * gap }),
    );
  };
  const pay = (player: PlayerId, cost: ResourceCounts, path?: Path) =>
    deal(
      listCards(cost).map((resource) => ({
        resource,
        from: placeOf(player, resource),
        to: 'supply',
        giver: player,
      })),
      path,
    );
  const handOver = (cards: Resource[], from: PlayerId, to: PlayerId, bow: 1 | -1 = 1) =>
    deal(
      cards.map((resource) => ({
        resource,
        from: placeOf(from, resource),
        to: placeOf(to, resource),
        giver: from,
        receiver: to,
        bow,
      })),
    );

  const won = events.some(({ type }) => type === 'gameWon');
  for (const event of events) {
    /** Most lines appear as their move begins; some wait for what would give them away. */
    let tell = clock;
    const landed = end;
    switch (event.type) {
      case 'rolled':
        total = event.dice[0] + event.dice[1];
        clock += TUMBLE_MS + READ_MS;
        tell = clock;
        if (total === 7) cutTo({ kind: 'seven' });
        // The cards already set off while the dice go back to their corner.
        end = Math.max(end, tell + RETURN_MS);
        break;
      case 'produced': {
        clock += PULSE_MS;
        tell = clock;
        deal(
          event.gains.flatMap((gained, player) =>
            RESOURCES.flatMap((resource) => {
              const sources = sourcesOf(before, player, resource, total);
              return Array.from({ length: gained[resource] }, (_, i) => ({
                resource,
                from: sources[i] ?? 'board',
                to: placeOf(player, resource),
                receiver: player,
              }));
            }),
          ),
        );
        break;
      }
      case 'startingCards': {
        clock += PIECE_MS;
        tell = clock;
        const around = settled === null ? [] : VERTICES[settled]!.hexes;
        const used = new Set<number>();
        deal(
          listCards(event.cards).map((resource) => {
            const hex = around.find(
              (id) =>
                !used.has(id) && TERRAIN_RESOURCE[after.board.hexes[id]!.terrain] === resource,
            );
            if (hex !== undefined) used.add(hex);
            return {
              resource,
              from: hex === undefined ? 'board' : `hex-${hex}`,
              to: placeOf(event.player, resource),
              receiver: event.player,
            };
          }),
        );
        break;
      }
      case 'builtRoad':
      case 'builtSettlement':
        if (event.type === 'builtSettlement') settled = event.vertex;
        if (!event.free)
          pay(event.player, COSTS[event.type === 'builtRoad' ? 'road' : 'settlement']);
        end = Math.max(end, clock + PIECE_MS);
        break;
      case 'builtCity':
        pay(event.player, COSTS.city);
        end = Math.max(end, clock + CITY_MS);
        // It lands in the middle of the piece's own animation and holds nothing up.
        if (drama)
          cuts.push({ cut: { kind: 'city', player: event.player }, start: clock + CITY_LANDS_MS });
        break;
      case 'boughtDevCard':
        pay(event.player, COSTS.devCard);
        send(
          { kind: 'devCard', card: event.card },
          'deck',
          event.player === HUMAN ? 'cards' : `player-${event.player}`,
          'draw',
          { receiver: event.player, delay: 260 },
        );
        tell = clock + DRAWN_MS;
        break;
      case 'playedDevCard':
        send(
          { kind: 'played', card: event.card, player: event.player },
          event.player === HUMAN ? 'reading' : `player-${event.player}`,
          event.player === HUMAN ? 'log' : 'board',
          event.player === HUMAN ? 'shelve' : 'show',
          {},
        );
        clock += event.player === HUMAN ? SHOWN_MS / 2 : SHOWN_MS;
        if (event.card === 'knight') cutTo({ kind: 'knight', player: event.player });
        break;
      case 'harvested':
        deal(
          listCards(event.cards).map((resource) => ({
            resource,
            from: 'supply',
            to: placeOf(event.player, resource),
            receiver: event.player,
          })),
        );
        break;
      case 'monopolized':
        cutTo({
          kind: 'monopoly',
          player: event.player,
          resource: event.resource,
          count: event.taken.reduce((sum, count) => sum + count, 0),
        });
        event.taken.forEach((count, from) =>
          handOver(Array<Resource>(count).fill(event.resource), from, event.player),
        );
        break;
      case 'discarded':
        pay(event.player, event.cards, 'drop');
        break;
      case 'robberMoved':
        clock += ROBBER_MS;
        break;
      case 'stole': {
        const mine = event.victim === HUMAN;
        // Only for the two who know which card it was.
        if (event.resource)
          cutTo({
            kind: 'heist',
            thief: event.player,
            victim: event.victim,
            resource: event.resource,
          });
        if (mine) clock += SHAKE_MS;
        tell = clock;
        send(
          event.resource ? { kind: 'resource', resource: event.resource } : { kind: 'secret' },
          event.resource ? placeOf(event.victim, event.resource) : `player-${event.victim}`,
          event.resource ? placeOf(event.player, event.resource) : `player-${event.player}`,
          mine ? 'taken' : 'toss',
          { giver: event.victim, receiver: event.player },
        );
        break;
      }
      case 'supplyTraded':
        pay(event.player, { ...emptyCounts(), [event.give]: event.giveCount });
        deal([
          {
            resource: event.want,
            from: 'supply',
            to: placeOf(event.player, event.want),
            receiver: event.player,
            bow: -1,
          },
        ]);
        break;
      case 'tradeOffered':
        // An offer to the human arrives as its panel. The human's own offer goes out as slips.
        if (event.player === HUMAN)
          after.players.forEach((_, to) => {
            if (to !== HUMAN)
              send({ kind: 'offer' }, `player-${HUMAN}`, `player-${to}`, 'glide', {
                delay: to * 70,
              });
          });
        break;
      case 'traded':
        handOver(listCards(event.terms.give), event.player, event.partner);
        handOver(listCards(event.terms.want), event.partner, event.player, -1);
        break;
      case 'longestRoadChanged':
      case 'largestArmyChanged': {
        const award = event.type === 'longestRoadChanged' ? 'longestRoad' : 'largestArmy';
        const last = before[award];
        const from: Anchor = last === null ? 'board' : `player-${last}`;
        const to: Anchor = event.holder === null ? 'board' : `player-${event.holder}`;
        if (event.holder !== null && !won) {
          if (drama) clock = Math.max(clock, end);
          cutTo({ kind: 'award', award, holder: event.holder, last });
        }
        send({ kind: 'award', award }, from, to, 'award', {
          giver: last,
          receiver: event.holder,
          delay: PIECE_MS,
        });
        tell = clock + PIECE_MS;
        break;
      }
      case 'turnStarted':
        if (before.activePlayer !== event.player && before.turn > 0)
          send(
            { kind: 'turn', player: event.player },
            `turn-${before.activePlayer}`,
            `turn-${event.player}`,
            'glide',
            { receiver: event.player },
          );
        // The marker and the sign carry on while the next player moves.
        end = Math.max(clock, landed) + HANDOFF_MS;
        break;
      case 'gameWon': {
        victory = Math.max(end, clock) + WIN_HOLD_MS;
        tell = victory;
        const hops = after.buildings.filter((building) => building?.player === event.winner).length;
        end = victory + Math.max(0, hops - 1) * HOP_GAP_MS + HOP_MS;
        break;
      }
      default:
        break;
    }
    end = Math.max(end, clock);
    told.push(Math.max(tell, told.at(-1) ?? 0));
  }
  const player = newMatchPoint(events, before, after);
  if (player !== null) {
    clock = end;
    cutTo({ kind: 'matchPoint', player });
  }
  return { flights, cuts, told, victory, length: end };
};

/**
 * The view as the table looks while things are still in the air: a card stays with its giver until
 * it sets off (`left`), and counts for its receiver once it has landed. What nobody gives or
 * receives comes from the supply or goes back to it. For drawing only; what may be done never waits
 * for an animation.
 */
export const viewSoFar = (
  view: PlayerView,
  flights: readonly (Pick<PlannedFlight, 'item' | 'giver' | 'receiver'> & { left?: boolean })[],
): PlayerView => {
  if (flights.length === 0) return view;
  const hand = { ...view.own.hand };
  const devCards = { ...view.own.devCards };
  const supply = { ...view.supply };
  let { deckSize, longestRoad, largestArmy } = view;
  let { totalPoints } = view.own;
  const players = view.players.map((player) => ({ ...player }));
  const plus = (count: number, by: number) => Math.max(0, count + by);
  /** Undoes one side of a flight: `by` is 1 for what has not left and -1 for what has not come. */
  const adjust = (item: Item, side: PlayerId | null, by: 1 | -1) => {
    const player = side === null ? null : players[side]!;
    const mine = side === HUMAN;
    if (item.kind === 'resource' || item.kind === 'secret') {
      if (player) player.handCount = plus(player.handCount, by);
      if (item.kind === 'secret') return;
      if (mine) hand[item.resource] = plus(hand[item.resource], by);
      if (!player) supply[item.resource] = plus(supply[item.resource], by);
    } else if (item.kind === 'devCard') {
      if (!player) deckSize = plus(deckSize, by);
      else player.devCount = plus(player.devCount, by);
      if (mine && item.card) devCards[item.card] = plus(devCards[item.card], by);
      // A point card counts from the moment it is drawn, and the total would give it away.
      if (mine && item.card === 'victoryPoint') totalPoints = plus(totalPoints, by);
    } else if (item.kind === 'award' && player) {
      player.visiblePoints = plus(player.visiblePoints, by * AWARD_POINTS);
      if (mine) totalPoints = plus(totalPoints, by * AWARD_POINTS);
    }
  };
  for (const { item, giver, receiver, left } of flights) {
    adjust(item, receiver, -1);
    if (!left) adjust(item, giver, 1);
    if (item.kind !== 'award') continue;
    const holder = left ? null : giver;
    if (item.award === 'longestRoad') longestRoad = holder;
    else largestArmy = holder;
  }
  return {
    ...view,
    longestRoad,
    largestArmy,
    players,
    supply,
    deckSize,
    own: { ...view.own, hand, devCards, totalPoints },
  };
};
