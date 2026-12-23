import type { Weights } from '../weights.ts';

/**
 * Weights that predict who wins, learned from 2,400 games between full-strength heuristic bots
 * (`npm run learn`; see docs/AI.md).
 *
 * They judge where a playout ends up. They are no good for choosing moves directly: they say what
 * winners tend to have, not what is worth doing next. Ten units are one step on the log-odds scale.
 */
export const OUTLOOK: Weights = {
  points: [4.531, 7.974, 9.075],
  woodPips: [0.393, 0.591, 0.282],
  brickPips: [0.5, 0.55, 0.319],
  sheepPips: [0.464, 0.649, 0.44],
  wheatPips: [0.771, 0.647, 0.393],
  rockPips: [0.888, 0.564, 0.542],
  scarcity: [-0.021, 0.272, 0.037],
  blockedPips: [-0.217, -0.223, -0.127],
  resourceVariety: [10.482, 5.843, 3.377],
  numberVariety: [0.916, 1.464, 1.033],
  harbor: [0.278, 0.191, 0.227],
  openSpots: [1.364, 0.614, 0.732],
  settlementReady: [4.105, 2.43, 5.015],
  cityReady: [7.434, 4.917, 9.627],
  devCardReady: [1.476, 2.276, 2.515],
  handCards: [0.521, 0.396, 0.608],
  overSeven: [-0.333, 0.082, -0.038],
  roadProgress: [-5.101, 5.41, 3.721],
  roadLead: [-3.103, -3.352, 1.616],
  armyProgress: [13.246, 10.13, 4.249],
  armyLead: [-8.838, -2.901, 0.02],
  knightsHeld: [4.181, 6.319, 4.491],
  otherCardsHeld: [5.456, 7.054, 6.207],
  opponentPips: [0.001, 0.094, 0.026],
  opponentPoints: [0.649, 5.387, 2.029],
};
