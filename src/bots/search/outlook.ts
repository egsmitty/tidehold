import type { Weights } from '../weights.ts';

/**
 * Weights that predict who wins, learned from 2,400 games between full-strength heuristic bots
 * (see docs/AI.md).
 *
 * They judge where a playout ends up. They are no good for choosing moves directly: they say what
 * winners tend to have, not what is worth doing next. Ten units are one step on the log-odds scale.
 */
export const OUTLOOK: Weights = {
  points: [5.102, 7.85, 9.976],
  woodPips: [0.135, 0.541, 0.482],
  brickPips: [0.243, 0.531, 0.406],
  sheepPips: [0.324, 0.538, 0.451],
  wheatPips: [0.778, 0.532, 0.458],
  rockPips: [0.569, 0.477, 0.455],
  scarcity: [-0.19, 0.037, 0.095],
  blockedPips: [-0.322, -0.219, -0.121],
  resourceVariety: [8.944, 5.845, 0.46],
  numberVariety: [1.029, 1.422, 0.644],
  harbor: [0.49, 0.308, 0.287],
  openSpots: [1.041, 0.898, 0.817],
  settlementReady: [7.122, 0.92, 5.555],
  cityReady: [3.699, 5.978, 10.064],
  devCardReady: [0.607, 2.85, 2.154],
  handCards: [0.527, 0.468, 0.793],
  overSeven: [0.105, -0.023, 0.291],
  roadProgress: [2.925, 3.844, 4.225],
  roadLead: [-8.699, -2.412, 2.456],
  armyProgress: [12.125, 11.392, 5.41],
  armyLead: [-12.287, -3.63, 1.836],
  knightsHeld: [5.592, 6.845, 4.864],
  otherCardsHeld: [5.519, 7.835, 4.953],
  opponentPips: [0.002, 0.084, 0.017],
  opponentPoints: [0.181, 4.588, 3.002],
};
