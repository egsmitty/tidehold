/** Fills in what a bot can't see with a random guess that fits everything it can. */
import {
  type DevCard,
  type DevCounts,
  DEV_CARDS,
  EVENT_DECK_SIZE,
  type GameState,
  RESOURCES,
  type Rng,
  emptyCounts,
  nextInt,
  shuffle,
  stateFromView,
} from '../../engine/index.ts';
import { unseenDevCards } from '../counting.ts';
import type { Position } from '../position.ts';
import type { BotInput } from '../types.ts';

/** With the event deck, results drawn since the last shuffle can't come again until the next. */
const guessEventDeck = ({ view, history }: BotInput, rng: Rng): number[] => {
  const left = new Set(Array.from({ length: EVENT_DECK_SIZE }, (_, card) => card));
  for (let i = history.length - 1; i >= 0; i--) {
    const event = history[i]!;
    if (event.type === 'eventDeckShuffled') break;
    if (event.type === 'rolled') left.delete((event.dice[0] - 1) * 6 + event.dice[1] - 1);
  }
  return shuffle(rng, [...left]).slice(0, view.eventDeckSize);
};

export const guessState = ({ input, count, me }: Position, rng: Rng): GameState => {
  const { view } = input;
  const hands = count.sample(rng).map((list) => {
    const hand = emptyCounts();
    RESOURCES.forEach((r, i) => (hand[r] = list[i]!));
    return hand;
  });

  const unseen = unseenDevCards(view);
  const pool = shuffle(
    rng,
    DEV_CARDS.flatMap((card) => Array<DevCard>(unseen[card]).fill(card)),
  );
  const devCards = view.players.map((player, id) => {
    const held: DevCounts = {
      knight: 0,
      victoryPoint: 0,
      roadBuilder: 0,
      harvest: 0,
      monopoly: 0,
    };
    if (id !== me) for (let i = 0; i < player.devCount; i++) held[pool.pop() ?? 'knight'] += 1;
    return held;
  });

  return stateFromView(view, {
    hands,
    devCards,
    deck: pool.slice(0, view.deckSize),
    rng: nextInt(rng, 2 ** 32),
    eventDeck: view.eventDeckSize > 0 ? guessEventDeck(input, rng) : [],
  });
};
