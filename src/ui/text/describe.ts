import { EDGES, VERTICES, isOpenRequest } from '../../engine/index.ts';
import {
  RESOURCES,
  type Action,
  type Board,
  type DevCard,
  type GameEvent,
  type HexId,
  type PlayerId,
  type Resource,
  type ResourceCounts,
  type VertexId,
} from '../../engine/types.ts';
import {
  DEV_CARD_NAMES,
  PLAYER_NAMES,
  RESOURCE_NAMES,
  TERRAIN_NAMES,
} from '../../shared/strings.ts';

/** Seat 0 is the reader, so it is "You" at the start of a sentence and "you" inside one. */
export const nameOf = (player: PlayerId): string => PLAYER_NAMES[player] ?? `Player ${player + 1}`;
export const nameInside = (player: PlayerId): string => (player === 0 ? 'you' : nameOf(player));

export const joinWords = (words: string[]): string =>
  words.length <= 1
    ? (words[0] ?? '')
    : `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`;

export const cardsText = (cards: ResourceCounts): string =>
  joinWords(RESOURCES.filter((r) => cards[r] > 0).map((r) => `${cards[r]} ${RESOURCE_NAMES[r]}`)) ||
  'nothing';

export const hexText = (board: Board, hex: HexId): string => {
  const { terrain, number } = board.hexes[hex]!;
  return number === null ? TERRAIN_NAMES[terrain] : `${TERRAIN_NAMES[terrain]} ${number}`;
};

export const vertexText = (board: Board, vertex: VertexId): string =>
  VERTICES[vertex]!.hexes.map((hex) => hexText(board, hex)).join(', ');

const edgeText = (board: Board, edge: number): string =>
  EDGES[edge]!.hexes.map((hex) => hexText(board, hex)).join(' and ');

export interface LogLine {
  text: string;
  /** Whose emblem to show beside the line. */
  player: PlayerId | null;
  /** Lines that change the shape of the game are set stronger. */
  major?: boolean;
  /** The development card it is about, which the reader may want to look up. */
  card?: DevCard;
}

/**
 * One plain sentence for an event, or null for events that need no line of their own. Answers read
 * differently when they are answers to an open request (`requested`).
 */
export const describeEvent = (
  event: GameEvent,
  board: Board,
  requested = false,
): LogLine | null => {
  const line = (player: PlayerId, rest: string, major = false): LogLine => ({
    text: `${nameOf(player)} ${rest}.`,
    player,
    major,
  });
  switch (event.type) {
    case 'rollOff':
      return line(event.startingPlayer, 'won the roll-off and will start');
    case 'rolled':
      return line(event.player, `rolled ${event.dice[0] + event.dice[1]}`);
    case 'produced': {
      const parts = event.gains.flatMap((cards, player) => {
        const text = cardsText(cards);
        return text === 'nothing' ? [] : [`${nameInside(player)} got ${text}`];
      });
      const gained = parts.length ? parts.join('; ') : 'nobody got any cards';
      const short = event.short.length
        ? ` The supply ran short of ${joinWords(event.short.map((r) => RESOURCE_NAMES[r]))}.`
        : '';
      return { text: `${gained[0]!.toUpperCase()}${gained.slice(1)}.${short}`, player: null };
    }
    case 'startingCards':
      return line(event.player, `started with ${cardsText(event.cards)}`);
    case 'builtRoad':
      return line(event.player, `built a road by ${edgeText(board, event.edge)}`);
    case 'builtSettlement':
      return line(event.player, `built a settlement at ${vertexText(board, event.vertex)}`);
    case 'builtCity':
      return line(event.player, `built a city at ${vertexText(board, event.vertex)}`, true);
    case 'boughtDevCard':
      return line(
        event.player,
        event.card
          ? `bought a development card: ${DEV_CARD_NAMES[event.card]}`
          : 'bought a development card',
      );
    case 'playedDevCard':
      return {
        ...line(event.player, `played ${DEV_CARD_NAMES[event.card]}`, true),
        card: event.card,
      };
    case 'harvested':
      return line(event.player, `took ${cardsText(event.cards)} from the supply`);
    case 'monopolized': {
      const total = event.taken.reduce((sum, count) => sum + count, 0);
      return line(event.player, `collected ${total} ${RESOURCE_NAMES[event.resource]}`, true);
    }
    case 'discarded':
      return line(event.player, `discarded ${cardsText(event.cards)}`);
    case 'robberMoved':
      return line(event.player, `moved the robber to ${hexText(board, event.hex)}`);
    case 'stole':
      return line(
        event.player,
        `stole ${event.resource ? `1 ${RESOURCE_NAMES[event.resource]}` : 'a card'} from ${nameInside(event.victim)}`,
      );
    case 'supplyTraded':
      return line(
        event.player,
        `traded ${event.giveCount} ${RESOURCE_NAMES[event.give]} for 1 ${RESOURCE_NAMES[event.want]} with the supply`,
      );
    case 'tradeOffered':
      if (isOpenRequest(event.terms))
        return line(event.player, `asked for ${cardsText(event.terms.want)}`);
      return line(
        event.player,
        `offered ${cardsText(event.terms.give)} for ${cardsText(event.terms.want)}`,
      );
    case 'tradeResponded': {
      const { response } = event;
      if (response.kind === 'accept') return line(event.player, 'accepted the offer');
      if (response.kind === 'decline') return line(event.player, 'declined');
      if (requested)
        return line(
          event.player,
          `would give ${cardsText(response.terms.want)} for ${cardsText(response.terms.give)}`,
        );
      return line(
        event.player,
        `countered: ${cardsText(response.terms.want)} for ${cardsText(response.terms.give)}`,
      );
    }
    case 'traded':
      return line(
        event.player,
        `gave ${nameInside(event.partner)} ${cardsText(event.terms.give)} for ${cardsText(event.terms.want)}`,
      );
    case 'tradeCancelled':
      return line(event.player, `withdrew the ${requested ? 'request' : 'offer'}`);
    case 'longestRoadChanged':
      return event.holder === null
        ? { text: 'Nobody holds Longest Road now.', player: null, major: true }
        : line(event.holder, 'took Longest Road', true);
    case 'largestArmyChanged':
      return line(event.holder, 'took Largest Army', true);
    case 'eventDeckShuffled':
      return { text: 'The event deck was reshuffled.', player: null };
    case 'marketOpened':
      return { text: 'Market day: everyone may make one offer.', player: null, major: true };
    case 'marketPassed':
      return line(event.player, 'made no offer');
    case 'marketClosed':
      return { text: 'The market closed.', player: null };
    case 'gameWon':
      return line(event.winner, 'won the game', true);
    case 'turnStarted':
      return null;
  }
};

/**
 * Turns events into log lines. Refusals in a row share one line, and an offer everyone refused
 * needs no line to say it was withdrawn; otherwise trade talk would drown out the game.
 */
export const describeEvents = (
  events: readonly GameEvent[],
  board: Board,
  playerCount: number,
): (LogLine & { id: number; turn: number | null })[] => {
  const lines: (LogLine & { id: number; turn: number | null })[] = [];
  let refusers: PlayerId[] = [];
  let requested = false;
  events.forEach((event, id) => {
    if (event.type === 'tradeOffered') requested = isOpenRequest(event.terms);
    if (event.type === 'tradeResponded' && event.response.kind === 'decline') {
      if (refusers.length > 0) lines.pop();
      refusers.push(event.player);
      const names = refusers.map((player, i) => (i === 0 ? nameOf(player) : nameInside(player)));
      lines.push({ id, turn: null, text: `${joinWords(names)} declined.`, player: refusers[0]! });
      return;
    }
    const everyoneRefused = refusers.length === playerCount - 1;
    refusers = [];
    if (event.type === 'tradeCancelled' && everyoneRefused) return;
    if (event.type === 'turnStarted') {
      lines.push({ id, turn: event.turn, text: '', player: event.player });
      return;
    }
    const line = describeEvent(event, board, requested);
    if (line) lines.push({ id, turn: null, ...line });
  });
  return lines;
};

/** Says what a move would do, for "Suggest a move" and study mode. */
export const describeAction = (action: Action, board: Board): string => {
  const list = (resources: Resource[]) => joinWords(resources.map((r) => RESOURCE_NAMES[r]));
  switch (action.type) {
    case 'roll':
      return 'Roll the dice';
    case 'endTurn':
      return 'End the turn';
    case 'buildRoad':
      return `Build a road by ${edgeText(board, action.edge)}`;
    case 'buildSettlement':
      return `Build a settlement at ${vertexText(board, action.vertex)}`;
    case 'buildCity':
      return `Build a city at ${vertexText(board, action.vertex)}`;
    case 'buyDevCard':
      return 'Buy a development card';
    case 'playKnight':
      return 'Play a Knight';
    case 'playRoadBuilder':
      return 'Play Road Builder';
    case 'playHarvest':
      return `Play Harvest for ${list(action.resources)}`;
    case 'playMonopoly':
      return `Play Monopoly on ${RESOURCE_NAMES[action.resource]}`;
    case 'moveRobber':
      return `Move the robber to ${hexText(board, action.hex)}`;
    case 'steal':
      return `Steal from ${nameInside(action.victim)}`;
    case 'discard':
      return `Discard ${cardsText(action.cards)}`;
    case 'supplyTrade':
      return `Trade ${RESOURCE_NAMES[action.give]} for ${RESOURCE_NAMES[action.want]} with the supply`;
    case 'offerTrade':
      if (isOpenRequest(action.terms)) return `Ask for ${cardsText(action.terms.want)}`;
      return `Offer ${cardsText(action.terms.give)} for ${cardsText(action.terms.want)}`;
    case 'respondTrade':
      return action.response.kind === 'accept'
        ? 'Accept the offer'
        : action.response.kind === 'decline'
          ? 'Decline the offer'
          : `Counter: ${cardsText(action.response.terms.want)} for ${cardsText(action.response.terms.give)}`;
    case 'completeTrade':
      return `Trade with ${nameInside(action.partner)}`;
    case 'cancelTrade':
      return 'Withdraw the offer';
    case 'passMarket':
      return 'Make no offer';
  }
};
