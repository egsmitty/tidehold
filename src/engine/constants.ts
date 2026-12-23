import {
  type DevCard,
  type DevCounts,
  type Resource,
  RESOURCES,
  type ResourceCounts,
  type Terrain,
} from './types.ts';

export const SUPPLY_PER_RESOURCE = 19;
export const HAND_LIMIT = 7;
export const LONGEST_ROAD_MINIMUM = 5;
export const LARGEST_ARMY_MINIMUM = 3;
export const AWARD_POINTS = 2;
export const EVENT_DECK_SIZE = 36;
export const EVENT_DECK_RESHUFFLE_AT = 6;

export const PIECE_LIMITS = { roads: 15, settlements: 5, cities: 4 } as const;

export const DEV_DECK: Readonly<DevCounts> = {
  knight: 14,
  victoryPoint: 5,
  roadBuilder: 2,
  harvest: 2,
  monopoly: 2,
};

const counts = (part: Partial<ResourceCounts>): ResourceCounts => ({
  wood: 0,
  brick: 0,
  sheep: 0,
  wheat: 0,
  rock: 0,
  ...part,
});

export const COSTS = {
  road: counts({ wood: 1, brick: 1 }),
  settlement: counts({ wood: 1, brick: 1, sheep: 1, wheat: 1 }),
  city: counts({ wheat: 2, rock: 3 }),
  devCard: counts({ sheep: 1, wheat: 1, rock: 1 }),
} as const;

export const TERRAIN_RESOURCE: Record<Terrain, Resource | null> = {
  forest: 'wood',
  hills: 'brick',
  pasture: 'sheep',
  fields: 'wheat',
  mountains: 'rock',
  desert: null,
};

export const TERRAIN_COUNTS: Record<Terrain, number> = {
  forest: 4,
  pasture: 4,
  fields: 4,
  hills: 3,
  mountains: 3,
  desert: 1,
};

export const NUMBER_TOKENS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12];

export const emptyCounts = (): ResourceCounts => counts({});
export const emptyDevCounts = (): DevCounts => ({
  knight: 0,
  victoryPoint: 0,
  roadBuilder: 0,
  harvest: 0,
  monopoly: 0,
});

export const countCards = (c: ResourceCounts): number =>
  c.wood + c.brick + c.sheep + c.wheat + c.rock;

export const countDevCards = (c: Record<DevCard, number>): number =>
  c.knight + c.victoryPoint + c.roadBuilder + c.harvest + c.monopoly;

export const canAfford = (hand: ResourceCounts, cost: ResourceCounts): boolean =>
  RESOURCES.every((r) => hand[r] >= cost[r]);

/** Dots on a number token: how many of the 36 dice results roll it. */
export const pips = (number: number | null): number =>
  number === null ? 0 : 6 - Math.abs(7 - number);
