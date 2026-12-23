import type { Weights } from '../weights.ts';

/**
 * Weights that predict who wins, learned from 2,000 games between Medium bots (see docs/AI.md).
 *
 * They judge where a playout ends up. They are no good for choosing moves directly: they say what
 * winners tend to have, not what is worth doing next. Ten units are one step on the log-odds scale.
 */
export const OUTLOOK: Weights = {
  points: [2.773, 7.224, 8.795],
  woodPips: [0.634, 0.49, 0.415],
  brickPips: [0.652, 0.504, 0.479],
  sheepPips: [0.458, 0.621, 0.347],
  wheatPips: [1.055, 0.683, 0.438],
  rockPips: [0.983, 0.556, 0.478],
  scarcity: [0.236, 0.297, 0.144],
  blockedPips: [-0.163, -0.148, -0.094],
  resourceVariety: [7.362, 2.793, 3.268],
  numberVariety: [0.428, 1.751, 0.212],
  harbor: [0.173, 0.201, 0.154],
  openSpots: [1.149, 0.649, 0.504],
  settlementReady: [5.219, 3.239, 3.686],
  cityReady: [6.883, 3.127, 8.85],
  devCardReady: [1.273, 3.028, -0.026],
  handCards: [0.448, 0.407, 0.874],
  overSeven: [-0.485, 0.238, -0.076],
  roadProgress: [3.424, 5.796, 5.182],
  roadLead: [-5.533, -3.451, 0.794],
  armyProgress: [13.95, 10.059, 10.661],
  armyLead: [-4.387, -4.673, -1.948],
  knightsHeld: [3.418, 6.434, 3.813],
  otherCardsHeld: [6.286, 7.369, 4.102],
  opponentPips: [-0.024, 0.032, 0.034],
  opponentPoints: [0.441, 3.378, 2.26],
};
