import { expect, it } from 'vitest';
import { checkInvariants, playRandomly } from '../../tests/randomPlay.ts';
import {
  type Action,
  EDGES,
  HEXES,
  RESOURCES,
  VERTICES,
  checkAction,
  getLegalActions,
} from './index.ts';
import { CONFIG } from './testkit.ts';

/** Asks about every action there is, without any shortcuts. */
const everyAction = (player: number): Action[] => [
  ...(
    [
      'roll',
      'endTurn',
      'buyDevCard',
      'playKnight',
      'playRoadBuilder',
      'cancelTrade',
      'passMarket',
    ] as const
  ).map((type): Action => ({ player, type })),
  ...EDGES.map((_, edge) => ({ player, type: 'buildRoad', edge }) as const),
  ...VERTICES.map((_, vertex) => ({ player, type: 'buildSettlement', vertex }) as const),
  ...VERTICES.map((_, vertex) => ({ player, type: 'buildCity', vertex }) as const),
  ...HEXES.map((_, hex) => ({ player, type: 'moveRobber', hex }) as const),
  ...[0, 1, 2, 3].flatMap((other) => [
    { player, type: 'steal', victim: other } as const,
    { player, type: 'completeTrade', partner: other } as const,
  ]),
  ...(['accept', 'decline'] as const).map(
    (kind) => ({ player, type: 'respondTrade', response: { kind } }) as const,
  ),
  ...RESOURCES.map((resource) => ({ player, type: 'playMonopoly', resource }) as const),
  ...RESOURCES.map((r) => ({ player, type: 'playHarvest', resources: [r] }) as Action),
  ...RESOURCES.flatMap((a, i) =>
    RESOURCES.slice(i).map((b) => ({ player, type: 'playHarvest', resources: [a, b] }) as Action),
  ),
  ...RESOURCES.flatMap((give) =>
    RESOURCES.map((want) => ({ player, type: 'supplyTrade', give, want }) as const),
  ),
];

it.each(['a', 'b', 'c', 'd'])(
  'lists exactly the legal actions in game %s',
  (seed) => {
    const sorted = (actions: Action[]) => actions.map((a) => JSON.stringify(a)).sort();
    const houseRules = {
      friendlyRobber: true,
      eventDeck: false,
      marketDay: true,
      tradeFirst: false,
    };
    playRandomly({ ...CONFIG, houseRules }, seed, 500, (state) => {
      checkInvariants(state);
      for (const player of [0, 1, 2, 3]) {
        const slow = everyAction(player).filter((action) => !checkAction(state, action));
        expect(sorted(getLegalActions(state, player)).join()).toBe(sorted(slow).join());
      }
    });
  },
  30_000,
);
