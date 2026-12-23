import { describe, expect, it } from 'vitest';
import {
  applyInPlace,
  createGame,
  getLegalActions,
  getPlayerView,
  getVisibleEvents,
  longestTrail,
  playersToAct,
} from '../../engine/index.ts';
import type { Action, GameConfig, GameEvent, GameState, PlayerView } from '../../engine/types.ts';
import { HUMAN } from '../game/controller.ts';
import { planScene, viewSoFar, type Scene } from './scene.ts';
import { longestRoadEdges } from './trail.ts';

const config: GameConfig = {
  playerCount: 4,
  boardType: 'classic',
  targetPoints: 12,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: true },
};

interface Move {
  scene: Scene;
  events: GameEvent[];
  before: PlayerView;
  after: PlayerView;
  state: GameState;
}

/** Plays random legal moves and hands over the scene of each, as the human would see it. */
const watchGame = (seed: string, moves: number, visit: (move: Move) => void) => {
  const { state } = createGame(config, seed, 7);
  let dice = 99;
  const random = () => (dice = (Math.imul(dice, 1103515245) + 12345) >>> 0) / 2 ** 32;
  for (let i = 0; i < moves && state.phase.kind !== 'gameOver'; i++) {
    const player = playersToAct(state.phase, state.activePlayer)[0]!;
    let action: Action;
    if (state.phase.kind === 'discarding') {
      const cards = { wood: 0, brick: 0, sheep: 0, wheat: 0, rock: 0 };
      let owed = state.phase.owed[player]!;
      for (const [name, count] of Object.entries(state.players[player]!.hand)) {
        const taken = Math.min(owed, count);
        cards[name as keyof typeof cards] = taken;
        owed -= taken;
      }
      action = { player, type: 'discard', cards };
    } else {
      const legal = getLegalActions(state, player);
      const useful = legal.filter(({ type }) => type !== 'endTurn' && type !== 'cancelTrade');
      const from = useful.length && random() < 0.75 ? useful : legal;
      action = from[Math.floor(random() * from.length)]!;
    }
    const before = getPlayerView(state, HUMAN);
    const events: GameEvent[] = [];
    expect(applyInPlace(state, action, events)).toBeNull();
    const after = getPlayerView(state, HUMAN);
    const visible = getVisibleEvents(events, HUMAN);
    visit({ scene: planScene(visible, before, after), events, before, after, state });
  }
};

describe('planScene', () => {
  it('never shows a face the human may not see', () => {
    let secrets = 0;
    for (const seed of ['a', 'b', 'c'])
      watchGame(seed, 900, ({ scene, events }) => {
        for (const event of events) {
          if (event.type === 'boughtDevCard' && event.player !== HUMAN) {
            secrets++;
            const card = scene.flights.find(({ item }) => item.kind === 'devCard')!;
            expect(card.item).toEqual({ kind: 'devCard', card: null });
          }
          if (event.type === 'stole' && event.player !== HUMAN && event.victim !== HUMAN) {
            secrets++;
            expect(scene.flights.map(({ item }) => item)).toEqual([{ kind: 'secret' }]);
          }
        }
      });
    expect(secrets).toBeGreaterThan(20);
  });

  it('starts every count where it was, so numbers never jump ahead of the cards', () => {
    let checked = 0;
    for (const seed of ['d', 'e'])
      watchGame(seed, 900, ({ scene, before, after, events }) => {
        const gains = events.every(({ type }) =>
          ['rolled', 'produced', 'harvested', 'monopolized', 'stole', 'robberMoved'].includes(type),
        );
        if (!gains || scene.flights.length === 0) return;
        checked++;
        const start = viewSoFar(after, scene.flights);
        start.players.forEach(({ handCount }, player) =>
          expect(handCount).toBeLessThanOrEqual(before.players[player]!.handCount),
        );
        expect(viewSoFar(after, [])).toBe(after);
      });
    expect(checked).toBeGreaterThan(40);
  });

  it('keeps the point of a drawn card back until the card has been seen', () => {
    let drawn = 0;
    watchGame('h', 1500, ({ scene, events, before, after }) => {
      const bought = events.find((event) => event.type === 'boughtDevCard');
      if (bought?.player !== 0 || bought.card !== 'victoryPoint') return;
      drawn++;
      expect(after.own.totalPoints).toBe(before.own.totalPoints + 1);
      expect(viewSoFar(after, scene.flights).own.totalPoints).toBe(before.own.totalPoints);
    });
    expect(drawn).toBeGreaterThan(0);
  });

  it('sends production from hexes that carry the number, never from the robber', () => {
    let cards = 0;
    watchGame('f', 900, ({ scene, events, before }) => {
      const rolled = events.find((event) => event.type === 'rolled');
      if (!rolled) return;
      for (const { from, item } of scene.flights) {
        if (item.kind !== 'resource') continue;
        cards++;
        const hex = Number(/^hex-(\d+)$/.exec(from)![1]);
        expect(hex).not.toBe(before.robber);
        expect(before.board.hexes[hex]!.number).toBe(rolled.dice[0] + rolled.dice[1]);
      }
    });
    expect(cards).toBeGreaterThan(30);
  });

  it('keeps even the busiest move short', () => {
    watchGame('g', 900, ({ scene }) => expect(scene.length).toBeLessThan(4500));
  });
});

describe('longestRoadEdges', () => {
  it('finds as many roads as the engine counts, all of them connected', () => {
    let longest = 0;
    watchGame('h', 1500, ({ after, events }) => {
      const built = events.find((event) => event.type === 'builtRoad');
      if (!built) return;
      const length = longestTrail(after.roads, after.buildings, built.player);
      const edges = longestRoadEdges(after, built.player);
      longest = Math.max(longest, length);
      expect(new Set(edges).size).toBe(length);
      edges.forEach((edge) => expect(after.roads[edge]).toBe(built.player));
    });
    expect(longest).toBeGreaterThan(4);
  });
});
