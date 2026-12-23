import { describe, expect, it } from 'vitest';
import { COSTS, EDGES, HEXES, createGame, getLegalActions } from './index.ts';
import {
  CONFIG,
  cards,
  coast,
  coastCorner,
  emptyIsland,
  give,
  giveCards,
  pave,
  place,
  refused,
  rigRoll,
  run,
} from './testkit.ts';

describe('development cards', () => {
  it('come as 14 Knights, 5 points and 2 each of the rest', () => {
    const { deck } = createGame(CONFIG, 'deck').state;
    const count = (card: string) => deck.filter((c) => c === card).length;
    expect(['knight', 'victoryPoint', 'roadBuilder', 'harvest', 'monopoly'].map(count)).toEqual([
      14, 5, 2, 2, 2,
    ]);
  });

  it('cost exactly 1 sheep, 1 wheat and 1 rock', () => {
    const state = emptyIsland();
    give(state, 0, { wood: 1, brick: 1, sheep: 2, wheat: 2, rock: 2 });
    const after = run(state, { player: 0, type: 'buyDevCard' }).state;
    expect(after.players[0]!.hand).toEqual(
      cards({ wood: 1, brick: 1, sheep: 1, wheat: 1, rock: 1 }),
    );
    for (const missing of ['sheep', 'wheat', 'rock'] as const) {
      const short = emptyIsland();
      give(short, 0, { sheep: 1, wheat: 1, rock: 1, [missing]: 0 });
      expect(refused(short, { player: 0, type: 'buyDevCard' })).toMatch(/costs/);
    }
  });

  it('are bought from the top of the deck until it is empty', () => {
    const state = emptyIsland();
    give(state, 0, { sheep: 2, wheat: 2, rock: 2 });
    state.deck = ['knight', 'monopoly'];
    const buy = { player: 0, type: 'buyDevCard' } as const;
    const one = run(state, buy).state;
    expect(one.players[0]!.devCards.monopoly).toBe(1);
    expect(one.supply.rock).toBe(18);
    const two = run(one, buy).state;
    give(two, 0, COSTS.devCard);
    expect(refused(two, buy)).toMatch(/empty/);
  });

  it('cannot be played on the turn they were bought, but can the next', () => {
    const state = emptyIsland();
    give(state, 0, COSTS.devCard);
    state.deck = ['knight'];
    const bought = run(state, { player: 0, type: 'buyDevCard' }).state;
    expect(refused(bought, { player: 0, type: 'playKnight' })).toMatch(/turn you bought/);
    const later = run(bought, { player: 0, type: 'endTurn' }).state;
    later.activePlayer = 0;
    expect(run(later, { player: 0, type: 'playKnight' }).state.phase.kind).toBe('movingRobber');
  });

  it('can be played if an older copy is held', () => {
    const state = emptyIsland();
    giveCards(state, 0, { knight: 1 });
    give(state, 0, COSTS.devCard);
    state.deck.push('knight');
    const after = run(state, { player: 0, type: 'buyDevCard' }, { player: 0, type: 'playKnight' });
    expect(after.state.players[0]!.devCards.knight).toBe(1);
  });

  it('are limited to one per turn', () => {
    const state = emptyIsland();
    giveCards(state, 0, { monopoly: 1, harvest: 1 });
    const played = run(state, { player: 0, type: 'playMonopoly', resource: 'wood' }).state;
    expect(
      refused(played, { player: 0, type: 'playHarvest', resources: ['wood', 'wood'] }),
    ).toMatch(/already played/);
  });

  it('can be played again on your next turn', () => {
    let state = emptyIsland();
    giveCards(state, 0, { monopoly: 2 });
    const play = { player: 0, type: 'playMonopoly', resource: 'wood' } as const;
    state = run(state, play).state;
    expect(refused(state, play)).toMatch(/already played/);
    for (let player = 0; player < 4; player++) {
      state = run(state, { player, type: 'endTurn' }).state;
      state.phase = { kind: 'actions' };
    }
    expect(run(state, play).state.players[0]!.playedDevCards.monopoly).toBe(2);
  });

  it.each(['beforeRoll', 'actions'] as const)('steal with a Knight, then return to %s', (kind) => {
    const corners = HEXES[9]!.vertices;
    for (const victims of [[1], [1, 2]]) {
      const state = emptyIsland();
      state.phase = { kind };
      giveCards(state, 0, { knight: 1 });
      for (const victim of victims) {
        place(state, victim, corners[victim * 2]!);
        give(state, victim, { rock: 1 });
      }
      let after = run(
        state,
        { player: 0, type: 'playKnight' },
        { player: 0, type: 'moveRobber', hex: 9 },
      ).state;
      if (victims.length > 1) after = run(after, { player: 0, type: 'steal', victim: 1 }).state;
      expect(after.players[0]!.hand.rock).toBe(1);
      expect(after.players[1]!.hand.rock).toBe(0);
      expect(after.phase).toEqual({ kind });
    }
  });

  it('allow a Knight before the roll, which then still has to happen', () => {
    const state = rigRoll(emptyIsland(), 5);
    giveCards(state, 0, { knight: 2 });
    const after = run(
      state,
      { player: 0, type: 'playKnight' },
      { player: 0, type: 'moveRobber', hex: 5 },
    ).state;
    expect(after.phase).toEqual({ kind: 'beforeRoll' });
    expect(after.players[0]!.playedDevCards.knight).toBe(1);
    const rolled = run(after, { player: 0, type: 'roll' }).state;
    if (rolled.phase.kind === 'actions')
      expect(refused(rolled, { player: 0, type: 'playKnight' })).toMatch(/already played/);
  });

  it('do not make anyone discard when a Knight is played', () => {
    const state = emptyIsland();
    give(state, 1, { wood: 12 });
    giveCards(state, 0, { knight: 1 });
    const after = run(state, { player: 0, type: 'playKnight' }).state;
    expect(after.phase.kind).toBe('movingRobber');
  });
});

describe('Road Builder', () => {
  const play = { player: 0, type: 'playRoadBuilder' } as const;

  it('places two free roads, the second joined to the first', () => {
    const state = emptyIsland();
    place(state, 0, coastCorner(0));
    giveCards(state, 0, { roadBuilder: 1 });
    const [first, second] = coast(1, 2) as [number, number];
    const started = run(state, play).state;
    expect(refused(started, { player: 0, type: 'buildRoad', edge: second })).toMatch(/connect/);
    const one = run(started, { player: 0, type: 'buildRoad', edge: first }).state;
    expect(one.phase).toMatchObject({ kind: 'roadBuilding', remaining: 1 });
    const two = run(one, { player: 0, type: 'buildRoad', edge: second }).state;
    expect(two.phase).toEqual({ kind: 'actions' });
    expect(two.supply.wood).toBe(19);
  });

  it('works before the roll', () => {
    const state = rigRoll(emptyIsland(), 5);
    place(state, 0, coastCorner(0));
    giveCards(state, 0, { roadBuilder: 1 });
    const [a, b] = coast(1, 2) as [number, number];
    const after = run(
      state,
      play,
      { player: 0, type: 'buildRoad', edge: a },
      { player: 0, type: 'buildRoad', edge: b },
    ).state;
    expect(after.phase).toEqual({ kind: 'beforeRoll' });
  });

  it('places one road with one piece left, and none with no pieces', () => {
    const state = emptyIsland();
    pave(state, 0, coast(0, 14));
    giveCards(state, 0, { roadBuilder: 1 });
    const edge = coast(14, 1)[0]!;
    const after = run(state, play, { player: 0, type: 'buildRoad', edge }).state;
    expect(after.phase).toEqual({ kind: 'actions' });
    after.devPlayedThisTurn = false;
    after.players[0]!.devCards.roadBuilder = 1;
    expect(refused(after, play)).toMatch(/no roads left/);
  });

  it('places one road when only one legal spot is left', () => {
    const state = emptyIsland();
    // Player 0's road is boxed in: one free edge, with an opponent's building at its far end.
    const road = coast(0, 1)[0]!;
    pave(state, 0, [road]);
    const around = EDGES[road]!.neighbors;
    const free = around[0]!;
    pave(state, 1, around.slice(1));
    const far = EDGES[free]!.vertices.find((v) => !EDGES[road]!.vertices.includes(v))!;
    place(state, 1, far);
    giveCards(state, 0, { roadBuilder: 1 });
    const started = run(state, play).state;
    expect(getLegalActions(started, 0)).toEqual([{ player: 0, type: 'buildRoad', edge: free }]);
    const after = run(started, { player: 0, type: 'buildRoad', edge: free }).state;
    expect(after.phase).toEqual({ kind: 'actions' });
    after.devPlayedThisTurn = false;
    after.players[0]!.devCards.roadBuilder = 1;
    expect(refused(after, play)).toMatch(/nowhere/);
  });
});

describe('Harvest', () => {
  const take = (...resources: ('wood' | 'rock')[]) =>
    ({ player: 0, type: 'playHarvest', resources }) as const;

  it('takes any two cards, same or different', () => {
    const state = emptyIsland();
    giveCards(state, 0, { harvest: 1 });
    expect(run(state, take('wood', 'wood')).state.players[0]!.hand).toEqual(cards({ wood: 2 }));
    expect(run(state, take('wood', 'rock')).state.players[0]!.hand).toEqual(
      cards({ wood: 1, rock: 1 }),
    );
    expect(refused(state, take('wood'))).toMatch(/two/);
  });

  it('is limited to what the supply holds', () => {
    const state = emptyIsland();
    giveCards(state, 0, { harvest: 1 });
    give(state, 1, { wood: 18, brick: 19, sheep: 19, wheat: 19, rock: 18 });
    expect(refused(state, take('wood', 'wood'))).toMatch(/supply/);
    expect(run(state, take('wood', 'rock')).state.supply).toEqual(cards({}));
    give(state, 1, { rock: 1 });
    expect(run(state, take('wood')).state.players[0]!.hand).toEqual(cards({ wood: 1 }));
    expect(getLegalActions(state, 0)).toContainEqual(take('wood'));
    give(state, 1, { wood: 1 });
    expect(refused(state, take())).toMatch(/empty/);
  });
});

it('Monopoly takes every card of one resource from every opponent', () => {
  const state = emptyIsland();
  giveCards(state, 0, { monopoly: 1 });
  give(state, 0, { sheep: 1 });
  give(state, 1, { sheep: 3, wood: 2 });
  give(state, 3, { sheep: 1 });
  const { state: after, events } = run(state, {
    player: 0,
    type: 'playMonopoly',
    resource: 'sheep',
  });
  expect(after.players.map((p) => p.hand.sheep)).toEqual([5, 0, 0, 0]);
  expect(after.players[1]!.hand.wood).toBe(2);
  expect(events).toContainEqual(expect.objectContaining({ taken: [0, 3, 0, 1] }));
});
