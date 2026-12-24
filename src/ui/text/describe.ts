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
import { seatName } from '../../shared/seating.ts';
import { DEV_CARD_NAMES, RESOURCE_NAMES, TERRAIN_NAMES } from '../../shared/strings.ts';

/** Seat 0 is the reader, so it is "You" at the start of a sentence and "you" inside one. */
export const nameOf = seatName;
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

/** A piece of a sentence: words, or cards that the log draws as an icon. */
export type Part = string | { count: number; resource: Resource };

export const partsText = (parts: readonly Part[]): string =>
  parts
    .map((part) =>
      typeof part === 'string' ? part : `${part.count} ${RESOURCE_NAMES[part.resource]}`,
    )
    .join('');

/** The same list as cardsText, in parts. */
export const cardParts = (cards: ResourceCounts): Part[] => {
  const held = RESOURCES.filter((resource) => cards[resource] > 0);
  if (held.length === 0) return ['nothing'];
  return held.flatMap((resource, i): Part[] => {
    const card = { count: cards[resource], resource };
    return i === 0 ? [card] : [i === held.length - 1 ? ' and ' : ', ', card];
  });
};

export interface LogLine {
  /** The whole sentence in words. */
  text: string;
  /** The sentence without the name it starts with, for lines under that player's heading. */
  said: Part[];
  /** Who did it, and whose emblem goes beside the line. */
  player: PlayerId | null;
  /** Lines that change the shape of the game are set stronger. */
  major?: boolean;
  /** Talk that led to nothing. */
  muted?: boolean;
  /** The development card it is about, which the reader may want to look up. */
  card?: DevCard;
}

const lineBy = (player: PlayerId, said: Part[], major = false): LogLine => ({
  text: `${nameOf(player)} ${partsText(said)}`,
  said,
  player,
  major,
});
const lineAbout = (said: Part[], major = false): LogLine => ({
  text: partsText(said),
  said,
  player: null,
  major,
});

/**
 * One plain sentence for an event, or null for events that need no line of their own. Answers read
 * differently when they are answers to an open request (`requested`).
 */
export const describeEvent = (
  event: GameEvent,
  board: Board,
  requested = false,
): LogLine | null => {
  const line = (player: PlayerId, ...said: Part[]) => lineBy(player, [...said, '.']);
  const major = (player: PlayerId, ...said: Part[]) => lineBy(player, [...said, '.'], true);
  switch (event.type) {
    case 'rollOff':
      return line(event.startingPlayer, 'won the roll-off and will start');
    case 'rolled':
      return line(event.player, `rolled ${event.dice[0] + event.dice[1]}`);
    case 'produced': {
      const winners = event.gains.flatMap((cards, player) =>
        cardsText(cards) === 'nothing' ? [] : [player],
      );
      const said: Part[] = winners.flatMap((player, i) => [
        i === 0 ? `${nameOf(player)} got ` : `; ${nameInside(player)} got `,
        ...cardParts(event.gains[player]!),
      ]);
      if (winners.length === 0) said.push('Nobody got any cards');
      said.push('.');
      if (event.short.length > 0)
        said.push(
          ` The supply ran short of ${joinWords(event.short.map((r) => RESOURCE_NAMES[r]))}.`,
        );
      return lineAbout(said);
    }
    case 'startingCards':
      return line(event.player, 'started with ', ...cardParts(event.cards));
    case 'builtRoad':
      return line(event.player, `built a road by ${edgeText(board, event.edge)}`);
    case 'builtSettlement':
      return line(event.player, `built a settlement at ${vertexText(board, event.vertex)}`);
    case 'builtCity':
      return major(event.player, `built a city at ${vertexText(board, event.vertex)}`);
    case 'boughtDevCard':
      return line(
        event.player,
        event.card
          ? `bought a development card: ${DEV_CARD_NAMES[event.card]}`
          : 'bought a development card',
      );
    case 'playedDevCard':
      return {
        ...major(event.player, `played ${DEV_CARD_NAMES[event.card]}`),
        card: event.card,
      };
    case 'harvested':
      return line(event.player, 'took ', ...cardParts(event.cards), ' from the supply');
    case 'monopolized': {
      const count = event.taken.reduce((sum, taken) => sum + taken, 0);
      return major(event.player, 'collected ', { count, resource: event.resource });
    }
    case 'discarded':
      return line(event.player, 'discarded ', ...cardParts(event.cards));
    case 'robberMoved':
      return line(event.player, `moved the robber to ${hexText(board, event.hex)}`);
    case 'stole':
      return line(
        event.player,
        'stole ',
        event.resource ? { count: 1, resource: event.resource } : 'a card',
        ` from ${nameInside(event.victim)}`,
      );
    case 'supplyTraded':
      return line(
        event.player,
        'traded ',
        { count: event.giveCount, resource: event.give },
        ' for ',
        { count: 1, resource: event.want },
        ' with the supply',
      );
    case 'tradeOffered': {
      const { give, want } = event.terms;
      return isOpenRequest(event.terms)
        ? line(event.player, 'asked for ', ...cardParts(want))
        : line(event.player, 'offered ', ...cardParts(give), ' for ', ...cardParts(want));
    }
    case 'tradeResponded': {
      const { response } = event;
      if (response.kind === 'accept') return line(event.player, 'accepted the offer');
      if (response.kind === 'decline') return { ...line(event.player, 'declined'), muted: true };
      const { give, want } = response.terms;
      const swap = [...cardParts(want), ' for ', ...cardParts(give)];
      return line(event.player, requested ? 'would give ' : 'countered: ', ...swap);
    }
    case 'traded': {
      const { give, want } = event.terms;
      const partner = nameInside(event.partner);
      return line(
        event.player,
        `gave ${partner} `,
        ...cardParts(give),
        ' for ',
        ...cardParts(want),
      );
    }
    case 'tradeCancelled':
      return line(event.player, `withdrew the ${requested ? 'request' : 'offer'}`);
    case 'longestRoadChanged':
      return event.holder === null
        ? lineAbout(['Nobody holds Longest Road now.'], true)
        : major(event.holder, 'took Longest Road');
    case 'largestArmyChanged':
      return major(event.holder, 'took Largest Army');
    case 'eventDeckShuffled':
      return lineAbout(['The event deck was reshuffled.']);
    case 'marketOpened':
      return lineAbout(['Market day: everyone may make one offer.'], true);
    case 'marketPassed':
      return line(event.player, 'made no offer');
    case 'marketClosed':
      return lineAbout(['The market closed.']);
    case 'gameWon':
      return major(event.winner, 'won the game');
    case 'turnStarted':
      return null;
  }
};

export interface LogEntry extends Omit<LogLine, 'said'> {
  id: number;
  /** The number of the turn that begins here; the line is then its player's heading. */
  turn: number | null;
  /** The sentence as it stands in the log. */
  parts: Part[];
  /** The line stands under its player's heading, so it needs no name or emblem. */
  underOwnName: boolean;
}

const startLarge = ([first, ...rest]: Part[]): Part[] =>
  typeof first === 'string'
    ? [first.charAt(0).toUpperCase() + first.slice(1), ...rest]
    : [first!, ...rest];

/**
 * Turns events into log lines. Refusals in a row share one line, and an offer everyone refused
 * becomes one quiet line in all; otherwise trade talk would drown out the game.
 */
export const describeEvents = (
  events: readonly GameEvent[],
  board: Board,
  playerCount: number,
): LogEntry[] => {
  const lines: LogEntry[] = [];
  let refusers: PlayerId[] = [];
  let requested = false;
  let turnOf: PlayerId | null = null;
  const add = (id: number, { said, ...line }: LogLine) => {
    const { player } = line;
    const underOwnName = player !== null && player === turnOf;
    const named = player === null ? said : [`${nameOf(player)} `, ...said];
    const parts = underOwnName ? startLarge(said) : named;
    lines.push({ ...line, id, turn: null, parts, underOwnName });
  };
  events.forEach((event, id) => {
    if (event.type === 'tradeOffered') requested = isOpenRequest(event.terms);
    if (event.type === 'tradeResponded' && event.response.kind === 'decline') {
      if (refusers.length > 0) lines.pop();
      refusers.push(event.player);
      const names = refusers.map((player, i) => (i === 0 ? nameOf(player) : nameInside(player)));
      const text = `${joinWords(names)} declined.`;
      const refusal = { text, parts: [text], player: refusers[0]!, muted: true };
      lines.push({ ...refusal, id, turn: null, underOwnName: false });
      return;
    }
    const everyoneRefused = refusers.length === playerCount - 1;
    refusers = [];
    if (event.type === 'tradeCancelled' && everyoneRefused) {
      // Nobody haggled in between, so the offer and its refusal can share a line.
      const offer = lines.at(-2);
      if (events[offer?.id ?? -1]?.type === 'tradeOffered') {
        lines.splice(-2);
        const end = ' Everyone declined.';
        lines.push({
          ...offer!,
          parts: [...offer!.parts, end],
          text: offer!.text + end,
          muted: true,
        });
      }
      return;
    }
    if (event.type === 'turnStarted') {
      turnOf = event.player;
      const { player, turn } = event;
      lines.push({ id, turn, player, text: '', parts: [], underOwnName: true });
      return;
    }
    const line = describeEvent(event, board, requested);
    if (line) add(id, line);
  });
  return lines;
};

/** Says what a move would do, for the coach and study mode. */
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

/** After a roll-off. */
export const firstText = (player: PlayerId): string =>
  player === 0 ? 'You go first' : `${nameOf(player)} goes first`;

/** Who has to roll again after this round, and why. */
export const tieText = (tied: readonly PlayerId[], total: number): string => {
  const names = tied.map((player, i) => (i === 0 ? nameOf(player) : nameInside(player)));
  return `${joinWords(names)} tied on ${total}. ${tied.includes(0) ? 'Roll again.' : 'They roll again.'}`;
};
