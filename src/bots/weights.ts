import type { Personality } from './types.ts';

/** Each weight has a value for the early, middle and late game; play in between is blended. */
export type StageWeights = readonly [early: number, middle: number, late: number];

/**
 * How much one unit of each feature is worth. The scale is loose: one point of progress is worth
 * about fifteen. Kept as flat data so that a tuning script can change it.
 */
export const WEIGHTS = {
  points: [14, 17, 24],

  // Expected cards, in pips (36ths of a card per roll).
  woodPips: [0.9, 0.7, 0.5],
  brickPips: [0.9, 0.7, 0.5],
  sheepPips: [0.7, 0.65, 0.6],
  wheatPips: [1.0, 1.0, 0.9],
  rockPips: [0.9, 1.0, 1.0],
  scarcity: [0.4, 0.3, 0.2],
  blockedPips: [-0.5, -0.5, -0.5],
  resourceVariety: [3.5, 2.5, 1.5],
  numberVariety: [0.35, 0.25, 0.1],
  harbor: [0.12, 0.25, 0.25],

  openSpots: [0.8, 0.7, 0.4],

  // How ready the hand is for each build, from 0 to 1 and squared.
  settlementReady: [4, 4, 4],
  cityReady: [4, 5, 5],
  devCardReady: [1.2, 1.8, 2],
  handCards: [0.35, 0.35, 0.3],
  overSeven: [-0.7, -0.8, -0.8],

  roadProgress: [0.8, 3, 5],
  roadLead: [0.3, 0.8, 1],
  armyProgress: [1.5, 4, 6],
  armyLead: [0.3, 0.8, 1],
  knightsHeld: [2, 2.2, 2],
  otherCardsHeld: [2.5, 2.6, 2.2],

  // The others: the leader counts for more than the rest.
  opponentPips: [-0.3, -0.35, -0.4],
  opponentPoints: [-1, -1.5, -2.5],
} satisfies Record<string, StageWeights>;

export type FeatureName = keyof typeof WEIGHTS;
export type Weights = Record<FeatureName, StageWeights>;
export const FEATURES = Object.keys(WEIGHTS) as FeatureName[];

export const FEATURE_LABELS: Record<FeatureName, string> = {
  points: 'Points',
  woodPips: 'Wood production',
  brickPips: 'Brick production',
  sheepPips: 'Sheep production',
  wheatPips: 'Wheat production',
  rockPips: 'Rock production',
  scarcity: 'Produces scarce resources',
  blockedPips: 'Blocked by the robber',
  resourceVariety: 'Variety of resources',
  numberVariety: 'Variety of numbers',
  harbor: 'Useful harbors',
  openSpots: 'Room to expand',
  settlementReady: 'Close to a settlement',
  cityReady: 'Close to a city',
  devCardReady: 'Close to a development card',
  handCards: 'Cards in hand',
  overSeven: 'Risk of discarding on a 7',
  roadProgress: 'Progress to Longest Road',
  roadLead: 'Safety of Longest Road',
  armyProgress: 'Progress to Largest Army',
  armyLead: 'Safety of Largest Army',
  knightsHeld: 'Knights in hand',
  otherCardsHeld: 'Other development cards in hand',
  opponentPips: 'Opponents’ production',
  opponentPoints: 'Opponents’ points',
};

/** Personalities are gentle multipliers on the same weights, so none plays badly. */
const LEANINGS: Record<Personality, Partial<Record<FeatureName, number>>> = {
  balanced: {},
  expander: { openSpots: 1.2, roadProgress: 1.35, settlementReady: 1.15, brickPips: 1.1 },
  cityBuilder: { cityReady: 1.25, rockPips: 1.12, wheatPips: 1.08, devCardReady: 0.9 },
  army: { armyProgress: 1.4, devCardReady: 1.3, knightsHeld: 1.15, rockPips: 1.05 },
};

export const personalWeights = (base: Weights, personality: Personality): Weights => {
  const leaning = LEANINGS[personality];
  return Object.fromEntries(
    FEATURES.map((name) => [name, base[name].map((w) => w * (leaning[name] ?? 1))]),
  ) as unknown as Weights;
};

/** Blends the three columns. `stage` runs from 0 (setup) to 1 (someone is about to win). */
export const blendWeights = (weights: Weights, stage: number): Float64Array => {
  const [from, share] = stage < 0.5 ? [0, stage * 2] : [1, stage * 2 - 1];
  return Float64Array.from(FEATURES, (name) => {
    const values = weights[name];
    return values[from]! * (1 - share) + values[from + 1]! * share;
  });
};
