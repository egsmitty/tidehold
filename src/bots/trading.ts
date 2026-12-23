import {
  canAfford,
  COSTS,
  countCards,
  emptyCounts,
  isOpenRequest,
  nextFloat,
  RESOURCES,
} from '../engine/index.ts';
import type {
  Action,
  GameEvent,
  PlayerId,
  ResourceCounts,
  TradeResponse,
  TradeTerms,
} from '../engine/index.ts';
import { boardInfo } from './boardInfo.ts';
import { gameStage, handPlan, handValue, HIDDEN_POINTS } from './evaluate.ts';
import type { HandPlan } from './evaluate.ts';
import type { Position } from './position.ts';

/** A trade must help us by this much more than it helps the other side, more so late on. */
const MARGIN = 0.2;
const LATE_MARGIN = 0.4;
const LEADER_MARGIN = 12;
/** An offer must be worth at least this much to us before we bother anyone with it. */
const WORTH_ASKING = 0.8;
/** The least a counter must be worth for us to complete it. */
const WORTH_TAKING = 0.5;
/** An offer needs somebody who probably holds the cards, and who might well say yes. */
const LIKELY_HELD = 0.5;
const PLAUSIBLE = 0.3;
/** A refusal this close to acceptable is worth a counter. */
const CLOSE_ENOUGH = 2;
/** What a spare card is worth on an average board to a player who does not produce it. */
const CARD_WORTH = 0.6;
/** Extra worth of being able to build at once, beyond being a card closer to it. */
const BUILD_NOW = { city: 2.5, settlement: 2.5, road: 0.3, card: 0.5 };
/** We are less sure what a deal unlocks for others than what it unlocks for us. */
const OTHERS_SHARE = 0.5;

/**
 * Why a trade decision was made; the first label of its explanation. Only the two declines may be
 * shown to other players: there is one vague "no", because anything more exact would tell whether
 * we hold the cards. The rest can give away our hand: they say what an offer or deal lets us build.
 */
export const TRADE_REASONS = [
  'trade:accept-unlocks-build',
  'trade:accept-good-value',
  'trade:counter',
  'trade:decline-close-to-winning',
  'trade:decline-not-interested',
  'trade:offer-for-settlement',
  'trade:offer-for-road',
  'trade:offer-for-city',
  'trade:offer-for-card',
  'trade:complete-best-partner',
  'trade:cancel-no-good-answer',
] as const;
export type TradeReason = (typeof TRADE_REASONS)[number];

export interface TradeDecision<T> {
  choice: T;
  reason: TradeReason;
  /** The value of the trade for us and for the other side, in evaluation units. */
  mine: number;
  theirs: number;
}

/** Visible points plus what development cards may hide, as a share of the target. */
const closeness = (position: Position, player: PlayerId): number => {
  const { players, config } = position.input.view;
  const { visiblePoints, devCount } = players[player]!;
  return (visiblePoints + devCount * HIDDEN_POINTS) / config.targetPoints;
};

/** Within two points of the target: nobody should help them at all. */
export const isCloseToWinning = (position: Position, player: PlayerId): boolean => {
  const { targetPoints } = position.input.view.config;
  return closeness(position, player) * targetPoints >= targetPoints - 2;
};

/** How much better than the partner we must do: more late in the game, and more for a leader. */
const marginAgainst = (position: Position, partner: PlayerId): number => {
  const lead = Math.max(0, closeness(position, partner) - 0.4);
  return MARGIN + LATE_MARGIN * gameStage(position.state) + LEADER_MARGIN * lead * lead;
};

const swapped = (
  hand: ResourceCounts,
  gives: ResourceCounts,
  gets: ResourceCounts,
): ResourceCounts => {
  const after = emptyCounts();
  for (const r of RESOURCES) after[r] = hand[r] - gives[r] + gets[r];
  return after;
};

export const sameTerms = (a: TradeTerms, b: TradeTerms): boolean =>
  RESOURCES.every((r) => a.give[r] === b.give[r] && a.want[r] === b.want[r]);

type BuildName = 'settlement' | 'city' | 'card' | 'road';

/** The best build the hand comes within `within` cards of, that it was not that close to before. */
const reachedBuild = (
  before: ResourceCounts,
  after: ResourceCounts,
  plan: HandPlan,
  within: number,
): BuildName | null => {
  const missing = (hand: ResourceCounts, cost: ResourceCounts) =>
    RESOURCES.reduce((sum, r) => sum + Math.max(0, cost[r] - hand[r]), 0);
  const reached = (cost: ResourceCounts) =>
    missing(after, cost) <= within && missing(before, cost) > within;

  if (plan.canUpgrade && reached(COSTS.city)) return 'city';
  if (plan.roadsToSpot === 0 && reached(COSTS.settlement)) return 'settlement';
  if (within === 0 && plan.roadsToSpot > 0 && reached(COSTS.road)) return 'road';
  if (within === 0 && plan.canBuyCard && reached(COSTS.devCard)) return 'card';
  return null;
};

const completedBuild = (before: ResourceCounts, after: ResourceCounts, plan: HandPlan) =>
  reachedBuild(before, after, plan, 0);

/** A build that becomes possible now, or that will be one card away. */
const unlockedBuild = (before: ResourceCounts, after: ResourceCounts, plan: HandPlan) =>
  completedBuild(before, after, plan) ?? reachedBuild(before, after, plan, 1);

/** Judges swaps from either side of the table, remembering each player's situation. */
export class Appraiser {
  private readonly position: Position;
  private readonly known = new Map<PlayerId, { plan: HandPlan; before: number; worth: number[] }>();

  constructor(position: Position) {
    this.position = position;
  }

  private look(player: PlayerId) {
    let known = this.known.get(player);
    if (!known) {
      const { state, weights } = this.position;
      const plan = handPlan(state, player);
      const { scarcity } = boardInfo(state.board);
      known = {
        plan,
        before: handValue(state.players[player]!.hand, plan, weights),
        // A card is precious when the board yields little of it and we collect none ourselves,
        // and cheap when plenty comes in. A good supply rate makes any spare card useful.
        worth: RESOURCES.map(
          (_, i) =>
            CARD_WORTH * Math.max(scarcity[i]! / (1 + plan.pips[i]! / 5), 1 / plan.rates[i]!),
        ),
      };
      this.known.set(player, known);
    }
    return known;
  }

  plan(player: PlayerId): HandPlan {
    return this.look(player).plan;
  }

  /** What the cards unlock now or soon, plus what they are worth on this board to this player. */
  private gain(player: PlayerId, gives: ResourceCounts, gets: ResourceCounts): number {
    const { state, weights } = this.position;
    const { plan, before, worth } = this.look(player);
    let gain = handValue(swapped(state.players[player]!.hand, gives, gets), plan, weights) - before;
    RESOURCES.forEach((r, i) => (gain += (gets[r] - gives[r]) * worth[i]!));
    return gain;
  }

  /**
   * The gain, plus a premium when the cards complete a build and minus the same when they break one
   * up. Without the second half, two trades that undo each other could both look good, and a person
   * could milk a bot for cards.
   */
  private benefit(
    player: PlayerId,
    gives: ResourceCounts,
    gets: ResourceCounts,
    premium: number,
  ): number {
    const { hand } = this.position.state.players[player]!;
    const after = swapped(hand, gives, gets);
    const won = completedBuild(hand, after, this.plan(player));
    const lost = completedBuild(after, hand, this.plan(player));
    const builds = (won ? BUILD_NOW[won] : 0) - (lost ? BUILD_NOW[lost] : 0);
    return this.gain(player, gives, gets) + premium * builds;
  }

  /** What a swap is worth to the player making it. */
  own(player: PlayerId, gives: ResourceCounts, gets: ResourceCounts): number {
    return this.benefit(player, gives, gets, 1);
  }

  /** What a swap looks worth to somebody across the table, never less than nothing. */
  others(player: PlayerId, gives: ResourceCounts, gets: ResourceCounts): number {
    return Math.max(0, this.benefit(player, gives, gets, OTHERS_SHARE));
  }

  /** Whether the supply would give the player at least as many cards for what they give up. */
  supplyIsBetter(player: PlayerId, gives: ResourceCounts, gets: ResourceCounts): boolean {
    const { supply } = this.position.state;
    if (!canAfford(supply, gets)) return false;
    const { rates } = this.look(player).plan;
    const fromSupply = RESOURCES.reduce((sum, r, i) => sum + Math.floor(gives[r] / rates[i]!), 0);
    return fromSupply >= countCards(gets);
  }
}

/** Every bundle of one or two cards. */
const BUNDLES: ResourceCounts[] = RESOURCES.flatMap((a, i) => [
  { ...emptyCounts(), [a]: 1 },
  ...RESOURCES.slice(i).map((b) => {
    const cards = emptyCounts();
    cards[a]++;
    cards[b]++;
    return cards;
  }),
]);

/** Every swap worth considering: one for one, two for one, and one for two. */
const SWAPS: TradeTerms[] = BUNDLES.flatMap((give) =>
  BUNDLES.filter(
    (want) =>
      countCards(give) + countCards(want) <= 3 && RESOURCES.every((r) => !give[r] || !want[r]),
  ).map((want) => ({ give, want })),
);

/** How likely an opponent is to hold these cards, by card counting. */
const chanceOfHolding = ({ count }: Position, player: PlayerId, cards: ResourceCounts): number =>
  RESOURCES.reduce(
    (chance, r, i) => (cards[r] > 0 ? chance * count.chanceOfHolding(player, i, cards[r]) : chance),
    1,
  );

/** Answers an offer. The bot sits on the "want" side of the terms. */
export const respond = (position: Position): TradeDecision<TradeResponse> => {
  const { state, me, rng, profile, input } = position;
  const { phase } = state;
  if (phase.kind !== 'tradePending') throw new Error('There is no offer to answer');
  const { offerer, terms } = phase;
  const { hand } = state.players[me]!;

  const appraiser = new Appraiser(position);
  const mine = appraiser.own(me, terms.want, terms.give);
  const theirs = appraiser.others(offerer, terms.give, terms.want);
  const decide = (choice: TradeResponse, reason: TradeReason) => ({ choice, reason, mine, theirs });

  if (isCloseToWinning(position, offerer))
    return decide({ kind: 'decline' }, 'trade:decline-close-to-winning');

  const margin = marginAgainst(position, offerer);
  if (isOpenRequest(terms))
    return (
      bestPrice(position, appraiser, offerer, terms, margin) ??
      decide({ kind: 'decline' }, 'trade:decline-not-interested')
    );
  const canAccept = input.legal.some(
    (a) => a.type === 'respondTrade' && a.response.kind === 'accept',
  );
  const supplyIsBetter = appraiser.supplyIsBetter(me, terms.want, terms.give);
  if (canAccept && !supplyIsBetter && mine > 0 && mine - theirs >= margin) {
    const unlocks = unlockedBuild(hand, swapped(hand, terms.want, terms.give), appraiser.plan(me));
    return decide(
      { kind: 'accept' },
      unlocks ? 'trade:accept-unlocks-build' : 'trade:accept-good-value',
    );
  }

  const isClose = canAccept && mine - theirs >= margin - CLOSE_ENOUGH;
  if (isClose && nextFloat(rng) < profile.counterChance) {
    const counter = bestCounter(position, appraiser, offerer, terms, margin);
    if (counter) return counter;
  }

  return decide({ kind: 'decline' }, 'trade:decline-not-interested');
};

/** Of the deals good enough for us, the one the offerer is most likely to take. */
const bestCounter = (
  position: Position,
  appraiser: Appraiser,
  offerer: PlayerId,
  original: TradeTerms,
  margin: number,
): TradeDecision<TradeResponse> | null => {
  const { state, me } = position;
  const { hand } = state.players[me]!;
  let best: TradeDecision<TradeResponse> | null = null;
  let bestTheirs = 0.2;
  for (const terms of SWAPS) {
    const { give, want } = terms;
    if (!canAfford(hand, want) || sameTerms(terms, original)) continue;
    // Stay on the subject: they must get something they asked for.
    if (!RESOURCES.some((r) => want[r] > 0 && original.want[r] > 0)) continue;
    if (appraiser.supplyIsBetter(me, want, give) || appraiser.supplyIsBetter(offerer, give, want))
      continue;
    const mine = appraiser.own(me, want, give);
    const theirs = appraiser.others(offerer, give, want);
    if (mine - theirs < margin || theirs <= bestTheirs) continue;
    if (chanceOfHolding(position, offerer, give) < LIKELY_HELD) continue;
    best = { choice: { kind: 'counter', terms }, reason: 'trade:counter', mine, theirs };
    bestTheirs = theirs;
  }
  return best;
};

/**
 * Names a price for cards somebody asked for. Of the deals good enough for us, it picks the one
 * that suits them best, and it only asks for cards they probably hold.
 */
const bestPrice = (
  position: Position,
  appraiser: Appraiser,
  offerer: PlayerId,
  request: TradeTerms,
  margin: number,
): TradeDecision<TradeResponse> | null => {
  const { state, me } = position;
  const { hand } = state.players[me]!;
  let best: TradeDecision<TradeResponse> | null = null;
  let bestValue = -Infinity;
  for (const terms of SWAPS) {
    const { give, want } = terms;
    if (!canAfford(hand, want) || !canAfford(request.want, want)) continue;
    if (appraiser.supplyIsBetter(me, want, give) || appraiser.supplyIsBetter(offerer, give, want))
      continue;
    const mine = appraiser.own(me, want, give);
    const theirs = appraiser.others(offerer, give, want);
    if (mine <= 0 || mine - theirs < margin) continue;
    if (chanceOfHolding(position, offerer, give) < LIKELY_HELD) continue;
    // Bringing more of what they asked for matters most, then what the deal seems worth to them.
    // Between equal deals, the least greedy one wins.
    const value = 3 * countCards(want) + theirs - 0.1 * mine;
    if (value > bestValue) {
      best = { choice: { kind: 'counter', terms }, reason: 'trade:counter', mine, theirs };
      bestValue = value;
    }
  }
  return best;
};

/** Chooses which answer to our own offer to complete, or cancels. */
export const settle = (position: Position): TradeDecision<Action> => {
  const { state, me, input } = position;
  const { phase } = state;
  if (phase.kind !== 'tradePending') throw new Error('There is no offer to complete');
  const appraiser = new Appraiser(position);
  let best: TradeDecision<Action> = {
    choice: { player: me, type: 'cancelTrade' },
    reason: 'trade:cancel-no-good-answer',
    mine: 0,
    theirs: 0,
  };
  let bestValue = -Infinity;
  for (const action of input.legal) {
    if (action.type !== 'completeTrade' || isCloseToWinning(position, action.partner)) continue;
    const response = phase.responses[action.partner]!;
    const { give, want } = response.kind === 'counter' ? response.terms : phase.terms;
    const mine = appraiser.own(me, give, want);
    const theirs = appraiser.others(action.partner, want, give);
    if (mine < WORTH_TAKING || appraiser.supplyIsBetter(me, give, want)) continue;
    // Between equal deals, take the partner furthest from winning.
    const value = mine - 0.3 * theirs - 2 * closeness(position, action.partner);
    if (value > bestValue) {
      best = { choice: action, reason: 'trade:complete-best-partner', mine, theirs };
      bestValue = value;
    }
  }
  return best;
};

/** Our offers since this turn began, or null when the history does not cover the turn. */
const offersThisTurn = (history: GameEvent[], me: PlayerId, turn: number): TradeTerms[] | null => {
  const offers: TradeTerms[] = [];
  for (let i = history.length - 1; i >= 0; i--) {
    const event = history[i]!;
    if (event.type === 'turnStarted') return event.turn === turn ? offers : null;
    if (event.type === 'tradeOffered' && event.player === me) offers.push(event.terms);
  }
  return null;
};

/**
 * Looks for one offer that gets us something soon and that somebody would plausibly take.
 * Offers already made are read from the public history, so the bot can never nag or loop.
 */
export const chooseOffer = (position: Position): TradeDecision<TradeTerms> | null => {
  const { state, me, input, profile, rng } = position;
  const made = offersThisTurn(input.history, me, state.turn);
  if (!made || made.length >= profile.offersPerTurn) return null;
  if (nextFloat(rng) >= profile.offerChance) return null;

  const { hand } = state.players[me]!;
  const appraiser = new Appraiser(position);
  const partners = state.players
    .map((_, id) => id)
    .filter((id) => id !== me && !isCloseToWinning(position, id));

  let best: TradeDecision<TradeTerms> | null = null;
  let bestValue = 0;
  for (const terms of SWAPS) {
    const { give, want } = terms;
    if (!canAfford(hand, give) || made.some((old) => sameTerms(old, terms))) continue;
    if (appraiser.supplyIsBetter(me, give, want)) continue;
    const mine = appraiser.own(me, give, want);
    if (mine < WORTH_ASKING) continue;
    const build = unlockedBuild(hand, swapped(hand, give, want), appraiser.plan(me));
    if (!build) continue;

    for (const partner of partners) {
      const held = chanceOfHolding(position, partner, want);
      if (held < LIKELY_HELD || appraiser.supplyIsBetter(partner, want, give)) continue;
      const theirs = appraiser.own(partner, want, give);
      if (theirs <= 0) continue;
      // They will weigh the deal as we would: against what it seems to do for us.
      const edge = theirs - appraiser.others(me, give, want) - marginAgainst(position, me);
      const agrees = 1 / (1 + Math.exp(-edge / 0.5));
      const chance = held * agrees;
      if (chance < PLAUSIBLE) continue;
      const value = chance * (mine - 0.3 * theirs - closeness(position, partner));
      if (value > bestValue) {
        best = { choice: terms, reason: `trade:offer-for-${build}`, mine, theirs };
        bestValue = value;
      }
    }
  }
  return best;
};
