import { DEV_CARDS, emptyCounts, RESOURCES, stateFromView } from '../engine/index.ts';
import type { DevCard, GameState, PlayerId, ResourceCounts, Rng } from '../engine/index.ts';
import { countFromSizes, unseenDevCards } from './counting.ts';
import type { CardCount, CardCounter } from './counting.ts';
import { weightsFor } from './evaluate.ts';
import type { BotInput } from './types.ts';
import { personalWeights, WEIGHTS } from './weights.ts';
import type { Weights } from './weights.ts';

/** What separates the levels that share the hand-built evaluation. */
export interface Profile {
  weights: Weights;
  countsCards: boolean;
  /** Random amount added to every score, in evaluation units. */
  noise: number;
  /** Whether the opening looks ahead to the second settlement. */
  plansOpening: boolean;
  offersPerTurn: number;
  /** Chance of making an offer when a good one exists. */
  offerChance: number;
  counterChance: number;
}

/** The evaluation at its best. Hard starts from this and adds search. */
export const FULL_STRENGTH: Profile = {
  weights: WEIGHTS,
  countsCards: true,
  noise: 0,
  plansOpening: true,
  offersPerTurn: 2,
  offerChance: 1,
  counterChance: 0.5,
};

/**
 * A decent casual player: sound plans, but it misjudges close calls and doesn't count cards.
 * Deliberately softer than the evaluation allows, so that an ordinary player has a fair game.
 */
export const MEDIUM: Profile = { ...FULL_STRENGTH, countsCards: false, noise: 2 };

/** Same judgment, more blurred: it forgets cards, misjudges moves and rarely trades. */
export const EASY: Profile = {
  weights: WEIGHTS,
  countsCards: false,
  noise: 4,
  plansOpening: false,
  offersPerTurn: 1,
  offerChance: 0.25,
  counterChance: 0,
};

/** Everything one decision needs, worked out once at its start. */
export interface Position {
  input: BotInput;
  me: PlayerId;
  /** The view completed with the most likely hidden cards. Clone it before changing it. */
  state: GameState;
  count: CardCount;
  weights: Float64Array;
  profile: Profile;
  rng: Rng;
}

const toCounts = (list: number[]): ResourceCounts => {
  const cards = emptyCounts();
  RESOURCES.forEach((r, i) => (cards[r] = list[i]!));
  return cards;
};

/** Fills the gaps in the view with a plain best guess. Hidden card kinds are placeholders. */
const likelyState = ({ view }: BotInput, count: CardCount): GameState => {
  const unseen = unseenDevCards(view);
  const pool = DEV_CARDS.flatMap((card) => Array<DevCard>(unseen[card]).fill(card));
  const none = { knight: 0, victoryPoint: 0, roadBuilder: 0, harvest: 0, monopoly: 0 };
  return stateFromView(view, {
    hands: count.likely.map(toCounts),
    devCards: view.players.map((p) => ({ ...none, knight: p.devCount })),
    deck: Array.from({ length: view.deckSize }, (_, i) => pool[i % pool.length] ?? 'knight'),
    rng: 1,
    // Never drawn from: bots at this level judge a roll without simulating it.
    eventDeck: Array<number>(view.eventDeckSize).fill(0),
  });
};

export const readPosition = (input: BotInput, profile: Profile, counter: CardCounter): Position => {
  const { view, history } = input;
  const count = profile.countsCards ? counter.count(view, history) : countFromSizes(view);
  const state = likelyState(input, count);
  const personal = personalWeights(profile.weights, input.personality ?? 'balanced');
  const weights = weightsFor(state, personal);
  return { input, me: view.viewer, state, count, weights, profile, rng: input.rng };
};
