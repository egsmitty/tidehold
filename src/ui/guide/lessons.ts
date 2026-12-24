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
import { goalText } from './coach.ts';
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
    text: ({ config }) =>
      `You and your opponents settle the same island. The first to reach ${config.targetPoints} points wins. A settlement is worth 1 point and a city 2.`,
    because:
      'Buildings also earn the cards you build with, so every point helps you to the next one.',
    when: () => true,
  },
  {
    id: 'tiles',
    title: 'Every tile makes something',
    text: () =>
      'Forest gives wood, hills give brick, pasture gives sheep, fields give wheat and mountains give rock. The desert gives nothing.',
    because:
      'You build on the corners, where up to three tiles meet, so one settlement can earn three different things.',
    point: '.board-area',
    when: () => true,
  },
  {
    id: 'numbers',
    title: 'The numbers decide who earns',
    text: () =>
      'Each turn two dice are rolled. Every tile with that number pays everyone who has a building beside it. More dots under a number mean that it comes up more often.',
    because:
      'Two dice can make 6 or 8 in many ways, but 2 and 12 in only one. That is why 6 and 8 are red and have the most dots.',
    point: '.board-area',
    when: () => true,
  },
  {
    id: 'firstSettlement',
    title: 'Place your first settlement',
    text: () =>
      'Choose a marked corner, then confirm it. Look for many dots, and for three different kinds of land.',
    because:
      'The corners right beside a building must stay empty. That leaves everyone some room, so good places go fast.',
    point: '.board-area',
    when: (sight) =>
      mine(sight, 'setupSettlement') && sight.view.setupPlaced < sight.view.config.playerCount,
  },
  {
    id: 'firstRoad',
    title: 'Now a road',
    text: () =>
      'Each starting settlement comes with one free road. Point it at a free corner where you would like to build next.',
    because: 'You can only settle where your own roads lead, so a road is a claim on a direction.',
    point: '.board-area',
    when: (sight) => mine(sight, 'setupRoad'),
  },
  {
    id: 'secondSettlement',
    title: 'Your second settlement',
    text: () =>
      'Look for the kinds of land that your first settlement does not touch. This one also gives you 1 card from each tile around it, right now.',
    because:
      'The second round goes in reverse order. Whoever chose last the first time now chooses first, which keeps the start fair.',
    point: '.board-area',
    when: (sight) =>
      mine(sight, 'setupSettlement') && sight.view.setupPlaced >= sight.view.config.playerCount,
  },
  {
    id: 'moveRobber',
    title: 'You move the robber',
    text: () =>
      'Choose a tile. It pays nothing while the robber stands there, and you steal a card from someone who has a building beside it.',
    because:
      'It gives everyone a way to slow down the leader. Pick a tile with many dots that does not touch your own buildings.',
    point: '.board-area',
    when: (sight) => mine(sight, 'movingRobber'),
  },
  {
    id: 'discard',
    title: 'Too many cards',
    text: () =>
      `A 7 was rolled while you held more than ${HAND_LIMIT} cards, so you give back half of them. Click the cards you need least.`,
    because: 'It stops players from hoarding. Cards are meant to be spent.',
    point: '.hand',
    when: (sight) => mine(sight, 'discarding'),
  },
  {
    id: 'offer',
    title: 'Someone wants to trade',
    text: () =>
      'You can accept, decline or name another price. Take it if it gets you closer to something you want to build.',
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
    text: () =>
      'Roll them. Everyone with a building beside a tile of that number gets cards, not only you.',
    because: 'It means that there is something to win on every roll, whoever throws the dice.',
    point: '.action-main',
    when: (sight) => mine(sight, 'beforeRoll'),
  },
  {
    id: 'seven',
    title: 'What a 7 does',
    text: () =>
      `A 7 pays nobody. Anyone with more than ${HAND_LIMIT} cards loses half, and whoever rolled it moves the robber and steals a card.`,
    because:
      '7 is the most common roll with two dice. So it is risky to sit on a big hand for long.',
    when: seenSeven,
  },
  {
    id: 'settle',
    title: 'You can build a settlement',
    text: () =>
      'You have the cards and a free corner on your road. Click Settlement, then the corner. It is 1 point and earns cards from the next roll on.',
    because: 'Early settlements are worth the most, because they pay for the rest of the game.',
    point: '[data-tool="settlement"]',
    when: (sight) => mine(sight, 'actions') && canDo(sight, 'buildSettlement'),
  },
  {
    id: 'city',
    title: 'You can build a city',
    text: () =>
      'Click City, then one of your settlements. The city takes its place, counts 2 points instead of 1 and takes 2 cards from each tile.',
    because:
      'It needs no new corner. That makes cities the best way to grow once the island is full.',
    point: '[data-tool="city"]',
    when: (sight) => mine(sight, 'actions') && canDo(sight, 'buildCity'),
  },
  {
    id: 'hand',
    title: 'Your cards and what they buy',
    text: () =>
      'Your cards are on the left. Each thing you can build shows its price, and the cards you already have are lit.',
    because:
      'Roads and settlements need wood and brick, so those matter most early on. Cities need wheat and rock, so those matter more later.',
    point: '.builds',
    when: (sight) => mine(sight, 'actions'),
  },
  {
    id: 'trade',
    title: 'Trade for what you lack',
    text: () =>
      'Click Trade to make the others an offer, or to swap 4 equal cards for any 1 with the supply. Harbors make that cheaper.',
    because:
      'Hardly anyone earns all five kinds. The game wants you to talk to each other, so ask often.',
    point: '.action-trade',
    when: (sight) => mine(sight, 'actions') && countCards(sight.view.own.hand) > 0,
  },
  {
    id: 'end',
    title: 'End your turn',
    text: () =>
      'When there is nothing more you want to do, end your turn. You keep your cards for the next one.',
    because: 'Saving up is fine. Many turns pass without building anything.',
    point: '.action-main',
    when: (sight) => mine(sight, 'actions'),
  },
  {
    id: 'others',
    title: 'While the others play',
    text: () =>
      'Watch their rolls: they pay you too. The list on the left shows how many cards and points each player has.',
    because: 'What the others hold is secret. How much they hold is not, and it tells you a lot.',
    point: '.players',
    when: ({ view }) => view.turn > 0 && view.activePlayer !== HUMAN,
  },
  {
    id: 'development',
    title: 'Development cards',
    text: () =>
      'You could buy one now. Most are Knights, which move the robber. Some are worth a point, and a few give you roads or resources.',
    because: 'They are a second way to win, for when there is no good corner left to build on.',
    point: '.build[aria-keyshortcuts="4"]',
    when: (sight) => mine(sight, 'actions') && canAfford(sight.view.own.hand, COSTS.devCard),
  },
  {
    id: 'holding',
    title: 'Your development card',
    text: () =>
      'Click it to read what it does. You can play one card a turn, from the turn after you bought it. Points count by themselves.',
    because: 'Nobody sees which card you hold, so the others can never be sure how close you are.',
    point: '.dev-cards',
    when: ({ view }) => countDevCards(view.own.devCards) > 0,
  },
  {
    id: 'overSeven',
    title: 'Mind your hand',
    text: () =>
      `You hold more than ${HAND_LIMIT} cards. If anyone rolls a 7 now, you lose half of them. Build or trade before you end your turn.`,
    point: '.hand',
    when: ({ view }) => countCards(view.own.hand) > HAND_LIMIT,
  },
  {
    id: 'awards',
    title: 'Two awards worth 2 points each',
    text: () =>
      'Longest Road goes to the first unbroken road of 5. Largest Army goes to the first player to play 3 Knights. Whoever does better takes the award away.',
    because: 'They reward roads and Knights, which are worth no points on their own.',
    when: ({ view }) => view.players.some((p) => p.roadLength >= 4 || p.playedDevCards.knight >= 2),
  },
  {
    id: 'leader',
    title: 'Someone is close to winning',
    text: (view) => {
      const { player, points } = strongestRival(view);
      return `${nameOf(player)} has ${points} of ${view.config.targetPoints} points. Stop trading with them, and put the robber on their best tile.`;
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

/** One line on what to do, for when nothing new has to be explained. */
export const whatNow = (view: PlayerView): string => {
  if (!playersToAct(view.phase, view.activePlayer).includes(HUMAN))
    return `${nameOf(view.activePlayer)} is playing. You get cards when a number beside your buildings is rolled.`;
  switch (view.phase.kind) {
    case 'setupSettlement':
      return 'Choose a corner with many dots and different kinds of land.';
    case 'setupRoad':
      return 'Point the road at a free corner where you want to build next.';
    case 'beforeRoll':
      return 'Roll the dice to start your turn.';
    case 'discarding':
      return 'Choose the cards you need least.';
    case 'movingRobber':
      return 'Choose a tile with many dots that belongs to someone else.';
    case 'stealing':
      return 'Choose who to take a card from.';
    case 'roadBuilding':
      return 'Place your free roads.';
    case 'tradePending':
      return 'Accept, decline or name another price.';
    case 'marketDay':
      return 'You may make one offer to everyone.';
    default:
      return `${goalText(view) ?? 'Build, trade or buy a card.'} If there is nothing you want to do, end your turn.`;
  }
};
