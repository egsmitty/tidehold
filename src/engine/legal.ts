import { checkAction } from './check.ts';
import { COSTS, canAfford } from './constants.ts';
import { EDGES, VERTICES } from './geometry.ts';
import { robberSpots, roadSpots } from './queries.ts';
import { type Action, type GameState, type PlayerId, RESOURCES } from './types.ts';

/** Every spot worth asking `checkAction` about; the rules themselves live there. */
const candidates = (state: GameState, player: PlayerId): Action[] => {
  const { phase } = state;
  const own = state.players[player]!;
  const list: Action[] = [];

  const addCards = () => {
    if (state.devPlayedThisTurn) return;
    if (own.devCards.knight) list.push({ player, type: 'playKnight' });
    if (own.devCards.roadBuilder) list.push({ player, type: 'playRoadBuilder' });
    if (own.devCards.harvest)
      RESOURCES.forEach((a, i) => {
        list.push({ player, type: 'playHarvest', resources: [a] });
        for (const b of RESOURCES.slice(i))
          list.push({ player, type: 'playHarvest', resources: [a, b] });
      });
    if (own.devCards.monopoly)
      for (const resource of RESOURCES) list.push({ player, type: 'playMonopoly', resource });
  };
  const addRoads = () => {
    for (const edge of roadSpots(state, player)) list.push({ player, type: 'buildRoad', edge });
  };

  switch (phase.kind) {
    case 'setupSettlement':
      VERTICES.forEach((_, vertex) => list.push({ player, type: 'buildSettlement', vertex }));
      break;
    case 'setupRoad':
      EDGES.forEach((_, edge) => list.push({ player, type: 'buildRoad', edge }));
      break;
    case 'beforeRoll':
      list.push({ player, type: 'roll' });
      addCards();
      break;
    case 'movingRobber':
      for (const hex of robberSpots(state, player)) list.push({ player, type: 'moveRobber', hex });
      break;
    case 'stealing':
      for (const victim of phase.victims) list.push({ player, type: 'steal', victim });
      break;
    case 'roadBuilding':
      addRoads();
      break;
    case 'marketDay':
      list.push({ player, type: 'passMarket' });
      break;
    case 'tradePending':
      if (player === phase.offerer) {
        state.players.forEach((_, partner) =>
          list.push({ player, type: 'completeTrade', partner }),
        );
        list.push({ player, type: 'cancelTrade' });
      } else {
        list.push({ player, type: 'respondTrade', response: { kind: 'accept' } });
        list.push({ player, type: 'respondTrade', response: { kind: 'decline' } });
      }
      break;
    case 'actions':
      if (canAfford(own.hand, COSTS.road)) addRoads();
      if (canAfford(own.hand, COSTS.settlement))
        VERTICES.forEach((_, vertex) => list.push({ player, type: 'buildSettlement', vertex }));
      if (canAfford(own.hand, COSTS.city))
        VERTICES.forEach((_, vertex) => list.push({ player, type: 'buildCity', vertex }));
      list.push({ player, type: 'buyDevCard' });
      addCards();
      for (const give of RESOURCES) {
        if (own.hand[give] < 2) continue;
        for (const want of RESOURCES) list.push({ player, type: 'supplyTrade', give, want });
      }
      list.push({ player, type: 'endTurn' });
      break;
    case 'discarding':
    case 'gameOver':
      break;
  }
  return list;
};

/**
 * Every legal action except trade offers, counters and discards, whose contents are the player's
 * to choose. Empty for a player who has nothing to do.
 */
export const getLegalActions = (state: GameState, player: PlayerId): Action[] =>
  candidates(state, player).filter((action) => checkAction(state, action) === null);
