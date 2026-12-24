/** What each player is allowed to know. Bots and the interface only ever see this. */
import { countCards, countDevCards } from './constants.ts';
import { pointsOf, visiblePointsOf } from './queries.ts';
import { cloneState } from './state.ts';
import type {
  DevCard,
  DevCounts,
  GameEvent,
  GameState,
  PlayerId,
  PlayerView,
  PublicState,
  ResourceCounts,
} from './types.ts';

const publicPart = (s: PublicState): PublicState => ({
  config: s.config,
  board: s.board,
  robber: s.robber,
  buildings: s.buildings.slice(),
  roads: s.roads.slice(),
  supply: { ...s.supply },
  phase: s.phase,
  startingPlayer: s.startingPlayer,
  activePlayer: s.activePlayer,
  turn: s.turn,
  setupPlaced: s.setupPlaced,
  devPlayedThisTurn: s.devPlayedThisTurn,
  builtThisTurn: s.builtThisTurn,
  dice: s.dice,
  longestRoad: s.longestRoad,
  largestArmy: s.largestArmy,
});

export const getPlayerView = (state: GameState, viewer: PlayerId): PlayerView => {
  const own = state.players[viewer]!;
  return {
    ...publicPart(state),
    viewer,
    players: state.players.map((p, id) => ({
      handCount: countCards(p.hand),
      devCount: countDevCards(p.devCards),
      playedDevCards: { ...p.playedDevCards },
      stock: { ...p.stock },
      roadLength: p.roadLength,
      visiblePoints: visiblePointsOf(state, id),
    })),
    own: {
      hand: { ...own.hand },
      devCards: { ...own.devCards },
      boughtThisTurn: { ...own.boughtThisTurn },
      totalPoints: pointsOf(state, viewer).total,
    },
    deckSize: state.deck.length,
    eventDeckSize: state.eventDeck.length,
  };
};

const redact = (event: GameEvent, viewer: PlayerId): GameEvent => {
  switch (event.type) {
    case 'boughtDevCard':
      return event.player === viewer ? event : { ...event, card: null };
    case 'stole':
      return event.player === viewer || event.victim === viewer
        ? event
        : { ...event, resource: null };
    case 'gameWon':
      // Only the winner reveals their Victory Point cards.
      return {
        ...event,
        points: event.points.map((p, id) =>
          id === viewer || id === event.winner
            ? p
            : { ...p, victoryCards: 0, total: p.total - p.victoryCards },
        ),
      };
    default:
      return event;
  }
};

export const getVisibleEvents = (events: GameEvent[], viewer: PlayerId): GameEvent[] =>
  events.map((event) => redact(event, viewer));

/** Guesses for everything a view leaves out. The viewer's own entries are ignored. */
export interface HiddenGuess {
  hands: ResourceCounts[];
  devCards: DevCounts[];
  deck: DevCard[];
  rng: number;
  eventDeck: number[];
}

/** Builds a complete state from a view plus guesses, so that bots can look ahead. */
export const stateFromView = (view: PlayerView, hidden: HiddenGuess): GameState =>
  cloneState({
    ...publicPart(view),
    players: view.players.map((p, id) => ({
      hand: id === view.viewer ? view.own.hand : hidden.hands[id]!,
      devCards: id === view.viewer ? view.own.devCards : hidden.devCards[id]!,
      boughtThisTurn:
        id === view.viewer
          ? view.own.boughtThisTurn
          : { knight: 0, victoryPoint: 0, roadBuilder: 0, harvest: 0, monopoly: 0 },
      playedDevCards: p.playedDevCards,
      stock: p.stock,
      roadLength: p.roadLength,
    })),
    deck: hidden.deck,
    rng: hidden.rng,
    eventDeck: hidden.eventDeck,
  });
