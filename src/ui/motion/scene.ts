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

/** Elements marked data-anchor="..." are where things travel from and to. */
export type Anchor =
  | 'board'
  | 'supply'
  | 'deck'
  | 'dice'
  | 'cards'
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

/** How a thing moves: a tossed card, one falling off the table, a flourish through the middle. */
export type Path = 'toss' | 'drop' | 'draw' | 'show' | 'showOwn' | 'award' | 'glide';

export interface PlannedFlight {
  item: Item;
  from: Anchor;
  to: Anchor;
  path: Path;
  /** The player who receives it, if anyone. Their count goes up when it lands, not before. */
  receiver: PlayerId | null;
  /** Milliseconds from the start of the scene, at medium speed. */
  start: number;
  /** Which way the path bows, so that two sides of a trade pass each other. */
  bow: 1 | -1;
}

export const PATH_MS: Record<Path, number> = {
  toss: 620,
  drop: 620,
  draw: 1250,
  show: 1300,
  /** You know what you played, and may want to use the board under it. */
  showOwn: 800,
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
/** Before the next player does anything. */
const HANDOFF_MS = 850;
/** Lets the hexes light up before their cards set off. */
const PULSE_MS = 220;
const ROBBER_MS = 760;
/** A played card is up long enough to read before its effect begins. */
const SHOWN_MS = 850;
const PIECE_MS = 460;
const CITY_MS = 900;

export interface Scene {
  flights: PlannedFlight[];
  /** When the next move may begin without talking over this one. */
  length: number;
}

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
): Scene => {
  const flights: PlannedFlight[] = [];
  let clock = 0;
  let end = 0;
  let total = 0;
  let settled: VertexId | null = null;

  const send = (
    item: Item,
    from: Anchor,
    to: Anchor,
    path: Path,
    receiver: PlayerId | null,
    delay = 0,
    bow: 1 | -1 = 1,
  ) => {
    const start = clock + delay;
    flights.push({ item, from, to, path, receiver, start, bow });
    end = Math.max(end, start + PATH_MS[path]);
  };
  /** Deals several cards one after another; a big payout deals faster, not longer. */
  const deal = (
    moves: { resource: Resource; from: Anchor; to: Anchor; receiver: PlayerId | null }[],
    { path = 'toss' as Path, bow = 1 as 1 | -1 } = {},
  ) => {
    const gap = Math.min(75, 750 / Math.max(1, moves.length));
    moves.forEach(({ resource, from, to, receiver }, i) =>
      send({ kind: 'resource', resource }, from, to, path, receiver, i * gap, bow),
    );
  };
  const pay = (player: PlayerId, cost: ResourceCounts) =>
    deal(
      listCards(cost).map((resource) => ({
        resource,
        from: placeOf(player, resource),
        to: 'supply',
        receiver: null,
      })),
    );
  const handOver = (cards: Resource[], from: PlayerId, to: PlayerId, bow: 1 | -1 = 1) =>
    deal(
      cards.map((resource) => ({
        resource,
        from: placeOf(from, resource),
        to: placeOf(to, resource),
        receiver: to,
      })),
      { bow },
    );

  for (const event of events) {
    switch (event.type) {
      case 'rolled':
        total = event.dice[0] + event.dice[1];
        clock += DICE_MS;
        break;
      case 'produced': {
        clock += PULSE_MS;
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
        break;
      case 'boughtDevCard':
        pay(event.player, COSTS.devCard);
        send(
          { kind: 'devCard', card: event.card },
          'deck',
          event.player === HUMAN ? 'cards' : `player-${event.player}`,
          'draw',
          event.player,
          260,
        );
        break;
      case 'playedDevCard':
        send(
          { kind: 'played', card: event.card, player: event.player },
          event.player === HUMAN ? 'cards' : `player-${event.player}`,
          'board',
          event.player === HUMAN ? 'showOwn' : 'show',
          null,
        );
        clock += event.player === HUMAN ? SHOWN_MS / 2 : SHOWN_MS;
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
        event.taken.forEach((count, from) =>
          handOver(Array<Resource>(count).fill(event.resource), from, event.player),
        );
        break;
      case 'discarded':
        deal(
          listCards(event.cards).map((resource) => ({
            resource,
            from: placeOf(event.player, resource),
            to: 'supply',
            receiver: null,
          })),
          { path: 'drop' },
        );
        break;
      case 'robberMoved':
        clock += ROBBER_MS;
        break;
      case 'stole':
        send(
          event.resource ? { kind: 'resource', resource: event.resource } : { kind: 'secret' },
          event.resource ? placeOf(event.victim, event.resource) : `player-${event.victim}`,
          event.resource ? placeOf(event.player, event.resource) : `player-${event.player}`,
          'toss',
          event.player,
        );
        break;
      case 'supplyTraded':
        pay(event.player, { ...emptyCounts(), [event.give]: event.giveCount });
        deal(
          [
            {
              resource: event.want,
              from: 'supply',
              to: placeOf(event.player, event.want),
              receiver: event.player,
            },
          ],
          { bow: -1 },
        );
        break;
      case 'tradeOffered':
        // An offer to the human arrives as its panel. The human's own offer goes out as slips.
        if (event.player === HUMAN)
          after.players.forEach((_, to) => {
            if (to !== HUMAN)
              send({ kind: 'offer' }, `player-${HUMAN}`, `player-${to}`, 'glide', null, to * 70);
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
        send({ kind: 'award', award }, from, to, 'award', event.holder, PIECE_MS);
        break;
      }
      case 'turnStarted':
        if (before.activePlayer !== event.player && before.turn > 0)
          send(
            { kind: 'turn', player: event.player },
            `turn-${before.activePlayer}`,
            `turn-${event.player}`,
            'glide',
            event.player,
          );
        end = Math.max(end, clock + HANDOFF_MS);
        break;
      default:
        break;
    }
    end = Math.max(end, clock);
  }
  return { flights, length: end };
};

/**
 * The view as the table looks while things are still in the air: a card counts once it has landed.
 * For drawing only; what may be done never waits for an animation.
 */
export const viewSoFar = (
  view: PlayerView,
  flights: readonly Pick<PlannedFlight, 'item' | 'receiver'>[],
): PlayerView => {
  const coming = flights.filter(({ receiver }) => receiver !== null);
  if (coming.length === 0) return view;
  const hand = { ...view.own.hand };
  const devCards = { ...view.own.devCards };
  let { totalPoints } = view.own;
  let { longestRoad, largestArmy } = view;
  const players = view.players.map((player) => ({ ...player }));
  const less = (count: number, by = 1) => Math.max(0, count - by);
  for (const { item, receiver } of coming) {
    const player = players[receiver!]!;
    const mine = receiver === HUMAN;
    if (item.kind === 'resource' || item.kind === 'secret') {
      player.handCount = less(player.handCount);
      if (mine && item.kind === 'resource') hand[item.resource] = less(hand[item.resource]);
    } else if (item.kind === 'devCard') {
      player.devCount = less(player.devCount);
      if (mine && item.card) devCards[item.card] = less(devCards[item.card]);
      // A point card counts from the moment it is drawn, and the total would give it away.
      if (mine && item.card === 'victoryPoint') totalPoints = less(totalPoints);
    } else if (item.kind === 'award') {
      player.visiblePoints = less(player.visiblePoints, AWARD_POINTS);
      if (mine) totalPoints = less(totalPoints, AWARD_POINTS);
      if (item.award === 'longestRoad') longestRoad = null;
      else largestArmy = null;
    }
  }
  return {
    ...view,
    longestRoad,
    largestArmy,
    players,
    own: { ...view.own, hand, devCards, totalPoints },
  };
};
