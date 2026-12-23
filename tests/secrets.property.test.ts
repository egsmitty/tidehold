import assert from 'node:assert';
import fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  type GameState,
  RESOURCES,
  type Rng,
  cloneState,
  countCards,
  countDevCards,
  emptyCounts,
  getPlayerView,
  getVisibleEvents,
  nextInt,
  pointsOf,
  seedToState,
} from '../src/engine/index.ts';
import { configs, playRandomly } from './randomPlay.ts';

/** Swaps secrets around while leaving every public count alone. */
const reshuffleSecrets = (state: GameState, viewer: number, rng: Rng): GameState => {
  const next = cloneState(state);
  const pool = RESOURCES.flatMap((r) =>
    next.players.flatMap((p, id) => (id === viewer ? [] : Array<typeof r>(p.hand[r]).fill(r))),
  );
  const draw = <T>(items: T[]) => items.splice(nextInt(rng, items.length), 1)[0]!;
  const devPool = next.players
    .flatMap((p, id) =>
      id === viewer
        ? []
        : (Object.keys(p.devCards) as (keyof typeof p.devCards)[]).flatMap((c) =>
            Array<typeof c>(p.devCards[c]).fill(c),
          ),
    )
    .concat(next.deck);
  next.players.forEach((p, id) => {
    if (id === viewer) return;
    const size = countCards(p.hand);
    const devSize = countDevCards(p.devCards);
    p.hand = emptyCounts();
    for (let i = 0; i < size; i++) p.hand[draw(pool)] += 1;
    for (const c of Object.keys(p.devCards) as (keyof typeof p.devCards)[]) p.devCards[c] = 0;
    for (let i = 0; i < devSize; i++) p.devCards[draw(devPool)] += 1;
  });
  // Any subset of the held cards could have been bought this turn.
  next.players.forEach((p, id) => {
    if (id === viewer) return;
    for (const c of Object.keys(p.devCards) as (keyof typeof p.devCards)[])
      p.boughtThisTurn[c] = nextInt(rng, p.devCards[c] + 1);
  });
  next.deck = next.deck.map(() => draw(devPool));
  next.rng = nextInt(rng, 2 ** 31);
  next.eventDeck.reverse();
  return next;
};

it('keeps hidden information out of views and visible events', () => {
  fc.assert(
    fc.property(configs, fc.string(), (config, seed) => {
      const rng: Rng = { state: seedToState(`${seed}/secrets`) };
      playRandomly(config, seed, 400, (state, _action, events) => {
        for (let viewer = 0; viewer < config.playerCount; viewer++) {
          // A view that is unchanged when every secret changes can't contain any.
          assert.deepStrictEqual(
            getPlayerView(reshuffleSecrets(state, viewer, rng), viewer),
            getPlayerView(state, viewer),
          );
          for (const event of getVisibleEvents(events, viewer)) {
            if (event.type === 'boughtDevCard')
              expect(event.card !== null).toBe(event.player === viewer);
            if (event.type === 'stole')
              expect(event.resource !== null).toBe([event.player, event.victim].includes(viewer));
            if (event.type === 'gameWon')
              event.points.forEach((p, id) => {
                if (id === viewer || id === event.winner) expect(p).toEqual(pointsOf(state, id));
                else {
                  expect(p.victoryCards).toBe(0);
                  expect(p.total).toBe(p.settlements + p.cities + p.longestRoad + p.largestArmy);
                }
              });
          }
        }
      });
    }),
    { numRuns: 8 },
  );
}, 60_000);
