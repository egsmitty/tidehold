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
import {
  DICE_MS,
  READ_MS,
  TUMBLE_MS,
  WIN_HOLD_MS,
  planScene,
  viewSoFar,
  type Scene,
} from './scene.ts';
import { longestRoadEdges } from './trail.ts';

const config: GameConfig = {
  playerCount: 4,
  boardType: 'classic',
  targetPoints: 12,
  houseRules: { friendlyRobber: false, eventDeck: false, marketDay: true, tradeFirst: false },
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

  it('leaves every card with its giver until it sets off, whatever the move', () => {
    const seen = new Set<string>();
    for (const seed of ['d', 'e', 'f'])
      watchGame(seed, 1200, ({ scene, before, after, events }) => {
        if (scene.flights.length === 0) return;
        events.forEach(({ type }) => seen.add(type));
        const start = viewSoFar(after, scene.flights);
        start.players.forEach(({ handCount }, player) =>
          expect(handCount).toBe(before.players[player]!.handCount),
        );
        expect(start.own.hand).toEqual(before.own.hand);
        expect(start.supply).toEqual(before.supply);
        expect(start.deckSize).toBe(before.deckSize);
        expect([start.longestRoad, start.largestArmy]).toEqual([
          before.longestRoad,
          before.largestArmy,
        ]);
        // Once everything has set off, the givers are without it and nobody has it yet.
        const flying = scene.flights.map((flight) => ({ ...flight, left: true }));
        viewSoFar(after, flying).players.forEach(({ handCount }, player) => {
          const lost = scene.flights.filter(
            ({ item, giver }) => /resource|secret/.test(item.kind) && giver === player,
          );
          expect(handCount).toBe(before.players[player]!.handCount - lost.length);
        });
      });
    for (const type of ['stole', 'monopolized', 'discarded', 'supplyTraded', 'builtCity'])
      expect(seen).toContain(type);
  }, 30_000);

  it('keeps both sides of a trade in their hands until the cards set off', () => {
    const { state } = createGame(config, 'trade', 7);
    state.players[0]!.hand.wood = 2;
    state.players[2]!.hand.rock = 1;
    const before = getPlayerView(state, HUMAN);
    state.players[0]!.hand = { wood: 0, brick: 0, sheep: 0, wheat: 0, rock: 1 };
    state.players[2]!.hand = { wood: 2, brick: 0, sheep: 0, wheat: 0, rock: 0 };
    const after = getPlayerView(state, HUMAN);
    const none = { wood: 0, brick: 0, sheep: 0, wheat: 0, rock: 0 };
    const terms = { give: { ...none, wood: 2 }, want: { ...none, rock: 1 } };
    const { flights } = planScene(
      [{ type: 'traded', player: 0, partner: 2, terms }],
      before,
      after,
    );
    const start = viewSoFar(after, flights);
    expect(start.own.hand).toEqual(before.own.hand);
    expect(start.players.map(({ handCount }) => handCount)).toEqual([2, 0, 1, 0]);
  });

  it('tells of a theft only when the card sets off, after the robber has landed', () => {
    let thefts = 0;
    for (const seed of ['a', 'b', 'c'])
      watchGame(seed, 900, ({ scene, events }) => {
        expect(scene.told).toHaveLength(events.length);
        expect(scene.told).toEqual([...scene.told].sort((a, b) => a - b));
        const theft = events.findIndex(({ type }) => type === 'stole');
        if (theft < 0 || events[0]!.type !== 'robberMoved') return;
        thefts++;
        expect(scene.told[0]).toBe(0);
        expect(scene.told[theft]).toBeGreaterThanOrEqual(760);
        expect(scene.told[theft]).toBe(scene.flights[0]!.start);
      });
    expect(thefts).toBeGreaterThan(5);
  });

  it('holds a card stolen from you up before it goes, and tosses the others', () => {
    const paths = new Set<string>();
    for (const seed of ['a', 'b', 'c'])
      watchGame(seed, 900, ({ scene, events }) => {
        const theft = events.find((event) => event.type === 'stole');
        if (!theft) return;
        expect(scene.flights[0]!.path).toBe(theft.victim === HUMAN ? 'taken' : 'toss');
        paths.add(scene.flights[0]!.path);
      });
    expect(paths.size).toBe(2);
  });

  it('starts the next turn under the sign, and deals while the dice go back', () => {
    let turns = 0;
    let deals = 0;
    watchGame('f', 900, ({ scene, events }) => {
      if (events.length === 1 && events[0]!.type === 'turnStarted') {
        turns++;
        expect(scene.length).toBeLessThanOrEqual(350);
      }
      if (events[0]!.type !== 'rolled' || scene.flights.length === 0) return;
      deals++;
      expect(scene.flights[0]!.start).toBeLessThan(DICE_MS);
      expect(scene.flights[0]!.start).toBeGreaterThanOrEqual(TUMBLE_MS + READ_MS);
    });
    expect(Math.min(turns, deals)).toBeGreaterThan(10);
  });

  it('never sends your own card across the board', () => {
    let played = 0;
    for (const seed of ['d', 'e'])
      watchGame(seed, 900, ({ scene, events }) => {
        const card = events.find((event) => event.type === 'playedDevCard');
        if (!card) return;
        played++;
        const flight = scene.flights.find(({ item }) => item.kind === 'played')!;
        expect(flight.to).toBe(card.player === HUMAN ? 'log' : 'board');
      });
    expect(played).toBeGreaterThan(5);
  });

  it('gives the winning move a moment before the celebration', () => {
    const { state } = createGame(config, 'win', 7);
    const view = getPlayerView(state, HUMAN);
    const buildings = view.buildings.slice();
    buildings[0] = { player: 0, kind: 'city' };
    buildings[4] = { player: 0, kind: 'settlement' };
    const after = { ...view, buildings };
    const won: GameEvent = { type: 'gameWon', winner: 0, points: [] };
    const built: GameEvent = { type: 'builtCity', player: 0, vertex: 0 };
    const plain = planScene([built], view, after);
    const scene = planScene([built, won], view, after);
    expect(plain.victory).toBeNull();
    expect(scene.victory).toBe(plain.length + WIN_HOLD_MS);
    expect(scene.told[1]).toBe(scene.victory);
    expect(scene.length).toBeGreaterThan(scene.victory! + 90);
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
