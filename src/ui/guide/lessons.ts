import {
  COSTS,
  HAND_LIMIT,
  canAfford,
  countCards,
  countDevCards,
  playersToAct,
} from '../../engine/index.ts';
import type { Action, GameEvent, PlayerView } from '../../engine/types.ts';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';
import { strongestRival } from './facts.ts';

/** What the tutorial looks at to decide what is worth explaining now. */
export interface Sight {
  view: PlayerView;
  events: readonly GameEvent[];
  legal: readonly Action[];
}

export interface Lesson {
  id: string;
  title: string;
  /** What it is and what to do. */
  text: (view: PlayerView) => string;
  art?: 'points' | 'tiles' | 'dots' | 'awards';
  /** Why the game works this way. */
  because?: string;
  /** What on the screen it is about, as a selector. */
  point?: string;
  when: (sight: Sight) => boolean;
}

const mine = ({ view }: Sight, kind: PlayerView['phase']['kind']): boolean =>
  view.phase.kind === kind && playersToAct(view.phase, view.activePlayer).includes(HUMAN);
const canDo = ({ legal }: Sight, type: Action['type']): boolean =>
  legal.some((action) => action.type === type);
const seenSeven = ({ events }: Sight): boolean =>
  events.some((event) => event.type === 'rolled' && event.dice[0] + event.dice[1] === 7);

/**
 * In order of importance: the first that fits and hasn't been read yet is shown. Whatever needs an
 * answer now comes before what can wait.
 */
export const LESSONS: readonly Lesson[] = [
  {
    id: 'goal',
    title: 'Welcome to the island',
    art: 'points',
    text: ({ config }) =>
      `Be the first to ${config.targetPoints} points. Buildings are how you get them.`,
    because:
      'Buildings also earn the cards you build with, so every point helps you to the next one.',
    point: '.standings',
    when: () => true,
  },
  {
    id: 'tiles',
    title: 'Every tile makes something',
    art: 'tiles',
    text: () => 'Build beside a tile to collect what it makes.',
    because:
      'You build on the corners, where up to three tiles meet, so one settlement can earn three different things.',
    point: '.board-area',
    when: () => true,
  },
  {
    id: 'numbers',
    title: 'The numbers decide who earns',
    art: 'dots',
    text: () => 'Roll a number, and its tiles pay out. More dots means it comes up more often.',
    because:
      'Two dice can make 6 or 8 in many ways, but 2 and 12 in only one. That is why 6 and 8 are red and have the most dots.',
    point: '.board-area',
    when: () => true,
  },
  {
    id: 'firstSettlement',
    title: 'Place your first settlement',
    text: () => 'Pick a glowing corner. Look for lots of dots and different tiles.',
    because:
      'The corners right beside a building must stay empty. That leaves everyone some room, so good places go fast.',
    point: '.board-area',
    when: (sight) =>
      mine(sight, 'setupSettlement') && sight.view.setupPlaced < sight.view.config.playerCount,
  },
  {
    id: 'firstRoad',
    title: 'Now a road',
    text: () => 'Point it toward a corner you want next.',
    because: 'You can only settle where your own roads lead, so a road is a claim on a direction.',
    point: '.board-area',
    when: (sight) => mine(sight, 'setupRoad'),
  },
  {
    id: 'secondSettlement',
    title: 'Your second settlement',
    text: () => 'Pick tiles you do not have yet. You get a card from each one right away.',
    because:
      'The second round goes in reverse order. Whoever chose last the first time now chooses first, which keeps the start fair.',
    point: '.board-area',
    when: (sight) =>
      mine(sight, 'setupSettlement') && sight.view.setupPlaced >= sight.view.config.playerCount,
  },
  {
    id: 'moveRobber',
    title: 'You move the robber',
    text: () => 'Pick a tile to block. Then you steal a card from someone beside it.',
    because:
      'It gives everyone a way to slow down the leader. Pick a tile with many dots that does not touch your own buildings.',
    point: '.board-area',
    when: (sight) => mine(sight, 'movingRobber'),
  },
  {
    id: 'discard',
    title: 'Too many cards',
    text: () =>
      `A 7 was rolled and you had more than ${HAND_LIMIT} cards. Click the ones you need least.`,
    because: 'It stops players from hoarding. Cards are meant to be spent.',
    point: '.hand',
    when: (sight) => mine(sight, 'discarding'),
  },
  {
    id: 'offer',
    title: 'Someone wants to trade',
    text: () => 'Say yes if it helps you build something. Saying no is free.',
    because: 'Saying no costs nothing. Be careful with a player who is close to winning.',
    point: '.trade-window',
    when: (sight) =>
      sight.view.phase.kind === 'tradePending' &&
      sight.view.phase.offerer !== HUMAN &&
      mine(sight, 'tradePending'),
  },
  {
    id: 'roll',
    title: 'Your turn starts with the dice',
    text: () => 'Roll the dice. Everyone beside that number gets cards.',
    because: 'It means that there is something to win on every roll, whoever throws the dice.',
    point: '.action-main',
    when: (sight) => mine(sight, 'beforeRoll'),
  },
  {
    id: 'seven',
    title: 'A 7 pays nobody',
    text: () =>
      `Nobody gets cards. Hands over ${HAND_LIMIT} lose half, and the roller moves the robber.`,
    because:
      '7 is the most common roll with two dice. So it is risky to sit on a big hand for long.',
    when: seenSeven,
  },
  {
    id: 'settle',
    title: 'You can build a settlement',
    text: () => 'Click Settlement, then a glowing corner. That is 1 more point.',
    because: 'Early settlements are worth the most, because they pay for the rest of the game.',
    point: '[data-tool="settlement"]',
    when: (sight) => mine(sight, 'actions') && canDo(sight, 'buildSettlement'),
  },
  {
    id: 'city',
    title: 'You can build a city',
    text: () => 'Click City, then one of your settlements. It pays double.',
    because:
      'It needs no new corner. That makes cities the best way to grow once the island is full.',
    point: '[data-tool="city"]',
    when: (sight) => mine(sight, 'actions') && canDo(sight, 'buildCity'),
  },
  {
    id: 'hand',
    title: 'What your cards buy',
    text: () => 'Each button shows its price. The lit cards are the ones you have.',
    because:
      'Roads and settlements need wood and brick, so those matter most early on. Cities need wheat and rock, so those matter more later.',
    point: '.builds',
    when: (sight) => mine(sight, 'actions'),
  },
  {
    id: 'trade',
    title: 'Trade for what you lack',
    text: () => 'Missing a card? Ask the others, or swap 4 of a kind for any 1.',
    because:
      'Hardly anyone earns all five kinds. The game wants you to talk to each other, so ask often.',
    point: '.action-trade',
    when: (sight) => mine(sight, 'actions') && countCards(sight.view.own.hand) > 0,
  },
  {
    id: 'end',
    title: 'End your turn',
    text: () => 'Nothing left to do? End your turn. You keep your cards.',
    because: 'Saving up is fine. Many turns pass without building anything.',
    point: '.action-main',
    when: (sight) => mine(sight, 'actions'),
  },
  {
    id: 'others',
    title: 'While the others play',
    text: () => 'Watch their rolls. They can pay you too.',
    because: 'What the others hold is secret. How much they hold is not, and it tells you a lot.',
    point: '.players',
    when: ({ view }) => view.turn > 0 && view.activePlayer !== HUMAN,
  },
  {
    id: 'development',
    title: 'Development cards',
    text: () => 'You can buy one now. It could be a Knight, a point or a bonus.',
    because: 'They are a second way to win, for when there is no good corner left to build on.',
    point: '.build[aria-keyshortcuts="4"]',
    when: (sight) => mine(sight, 'actions') && canAfford(sight.view.own.hand, COSTS.devCard),
  },
  {
    id: 'holding',
    title: 'Your development card',
    text: () => 'Click it to see what it does. You can play it from your next turn on.',
    because: 'Nobody sees which card you hold, so the others can never be sure how close you are.',
    point: '.dev-cards',
    when: ({ view }) => countDevCards(view.own.devCards) > 0,
  },
  {
    id: 'overSeven',
    title: 'Mind your hand',
    text: () =>
      `You hold more than ${HAND_LIMIT} cards. If a 7 comes up, you lose half. Spend some now.`,
    point: '.hand',
    when: ({ view }) => countCards(view.own.hand) > HAND_LIMIT,
  },
  {
    id: 'awards',
    title: 'Two prizes, 2 points each',
    art: 'awards',
    text: () => 'Get 5 roads in a row, or play 3 Knights. Someone who beats you takes it.',
    because: 'They reward roads and Knights, which are worth no points on their own.',
    point: '.standings',
    when: ({ view }) => view.players.some((p) => p.roadLength >= 4 || p.playedDevCards.knight >= 2),
  },
  {
    id: 'leader',
    title: 'Someone is close to winning',
    text: (view) => {
      const { player, points } = strongestRival(view);
      return `${nameOf(player)} has ${points} of ${view.config.targetPoints} points. Stop trading with them and block their best tile.`;
    },
    because: 'Nobody can stop a leader alone, but the whole table together can.',
    point: '.players',
    when: ({ view }) => strongestRival(view).points >= view.config.targetPoints - 3,
  },
];

export const LAST_LESSON = 'graduate';
/** The usual course of a game has been seen by then. */
const isExperienced = ({ view }: Sight): boolean => view.turn >= 24 || view.own.totalPoints >= 6;

export type Step = Lesson | typeof LAST_LESSON | null;

/** What to explain now, or null when there is nothing new. */
export const nextLesson = (sight: Sight, seen: readonly string[]): Step => {
  if (sight.view.phase.kind === 'gameOver') return null;
  const lesson = LESSONS.find(({ id, when }) => !seen.includes(id) && when(sight));
  if (lesson) return lesson;
  return isExperienced(sight) && !seen.includes(LAST_LESSON) ? LAST_LESSON : null;
};
