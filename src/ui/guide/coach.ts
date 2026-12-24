import { unseenDevCards, type TradeReason } from '../../bots/index.ts';
import {
  COSTS,
  DEV_CARDS,
  HAND_LIMIT,
  HEXES,
  LARGEST_ARMY_MINIMUM,
  LONGEST_ROAD_MINIMUM,
  canAfford,
  countCards,
  isOpenRequest,
  longestTrail,
  pips,
  supplyRates,
} from '../../engine/index.ts';
import {
  RESOURCES,
  type Action,
  type HexId,
  type PlayerId,
  type PlayerView,
  type ResourceCounts,
} from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { BUILDABLE_NAMES, type Buildable } from '../game/availability.ts';
import { HUMAN, type Suggestion } from '../game/controller.ts';
import {
  cardsText,
  describeAction,
  hexText,
  joinWords,
  nameInside,
  nameOf,
  vertexText,
} from '../text/describe.ts';
import {
  cornerFacts,
  incomeOf,
  names,
  nextGoal,
  openCorners,
  payingRolls,
  plural,
  resourceOf,
  rivalsAt,
  roadLeadsTo,
  scarceOn,
  strongestRival,
} from './facts.ts';

/** The idea behind a move, which holds for other games as well. */
export interface Idea {
  title: string;
  text: string;
}

export interface Advice {
  /** What to do. */
  move: string;
  /** What speaks for it on this board, right now. */
  why: string[];
  idea: Idea;
  /** The runner-up, and what it lacks or offers. */
  instead: string | null;
}

type Said = (string | false | null | undefined)[];
type Because = { why: Said; idea: Idea };
type Move<T extends Action['type']> = Extract<Action, { type: T }>;

/** Turns the last "and" of a list into "or". */
const either = (list: string): string => list.replace(' and ', ' or ');

/** For cards the player may hold afterwards: what they pay for that the present hand does not. */
const unlocks = (before: ResourceCounts, after: ResourceCounts): string => {
  const kinds = (Object.keys(COSTS) as Buildable[]).filter(
    (kind) => canAfford(after, COSTS[kind]) && !canAfford(before, COSTS[kind]),
  );
  return joinWords(kinds.map((kind) => BUILDABLE_NAMES[kind]));
};

const change = (
  hand: ResourceCounts,
  give: Partial<ResourceCounts>,
  get: Partial<ResourceCounts>,
): ResourceCounts => {
  const after = { ...hand };
  for (const r of RESOURCES) after[r] += (get[r] ?? 0) - (give[r] ?? 0);
  return after;
};

/** "Your closest goal is a city: 1 rock to go. You earn rock on 5 of 36 rolls." */
export const goalText = (view: PlayerView, hand = view.own.hand): string | null => {
  const goal = nextGoal(view, hand);
  if (!goal) return null;
  if (countCards(goal.missing) === 0)
    return `You have the cards for ${BUILDABLE_NAMES[goal.kind]}.`;
  const lacking = RESOURCES.filter((r) => goal.missing[r] > 0);
  const [only] = lacking;
  const rolls = lacking.length === 1 ? payingRolls(view, only) : null;
  const source =
    rolls === null
      ? ''
      : rolls === 0
        ? ` No roll gives you ${RESOURCE_NAMES[only!]} now, so trade for it.`
        : ` You get ${RESOURCE_NAMES[only!]} on ${rolls} of 36 rolls.`;
  return `Your closest goal is ${BUILDABLE_NAMES[goal.kind]}: ${cardsText(goal.missing)} to go.${source}`;
};

const isClose = (view: PlayerView, player: PlayerId): boolean =>
  view.players[player]!.visiblePoints >= view.config.targetPoints - 2;

const rivalText = (view: PlayerView, player: PlayerId): string => {
  const { visiblePoints } = view.players[player]!;
  const leads = strongestRival(view).points === visiblePoints;
  return `${nameOf(player)} has ${plural(visiblePoints, 'point')}${leads ? ', the most of your opponents' : ''}.`;
};

const settle = (view: PlayerView, { vertex }: Move<'buildSettlement'>): Because => {
  const { board } = view;
  const corner = cornerFacts(board, vertex);
  const income = incomeOf(view, HUMAN);
  const starting = view.phase.kind === 'setupSettlement';
  const first = starting && countCards(income) === 0;
  const better = openCorners(view).filter((v) => cornerFacts(board, v).dots > corner.dots).length;
  const added = corner.resources.filter((r) => income[r] === 0);
  const still = RESOURCES.filter((r) => income[r] + corner.dotsOf[r] === 0);
  const scarce = scarceOn(board).filter((r) => corner.dotsOf[r] > 0);
  const rank =
    better === 0
      ? ', and no free corner has more'
      : better <= 4
        ? `, and only ${plural(better, 'free corner')} ${better === 1 ? 'has' : 'have'} more`
        : '';
  const { harbor } = corner;
  const spare = harbor && harbor !== 'any' ? income[harbor] + corner.dotsOf[harbor] : 0;
  const rivals = rivalsAt(view, vertex);
  return {
    why: [
      !starting && 'It is worth 1 point, and it earns cards from now on.',
      `It has ${plural(corner.dots, 'dot')}${starting ? rank : ''}. It pays you on ${corner.rolls} of 36 rolls.`,
      first &&
        corner.resources.length === 3 &&
        `It earns three different resources: ${names(corner.resources)}.`,
      !first && added.length > 0 && `It adds ${names(added)}, which you do not earn yet.`,
      !first && still.length === 0 && added.length > 0 && 'That gives you all five resources.',
      !first &&
        starting &&
        still.length > 0 &&
        `You will still earn no ${either(names(still))}, so look for that next.`,
      scarce.length > 0 &&
        `This island has little ${names(scarce)}. Whoever earns it can ask a good price.`,
      harbor === 'any' && 'Its harbor trades any 3 equal cards for 1 you need, instead of 4.',
      spare >= 4 &&
        harbor !== 'any' &&
        `Its harbor takes 2 ${RESOURCE_NAMES[harbor!]} for any card, and you will earn plenty of that.`,
      starting &&
        !first &&
        `Your second settlement pays at once: you start with ${names(corner.resources)}.`,
      rivals.length > 0 &&
        `${joinWords(rivals.map((id) => nameOf(id)))} can reach this corner too, so it may be gone soon.`,
    ],
    idea: first
      ? {
          title: 'Dots first, then variety',
          text: 'Cards decide the early game, and dots tell you how often a corner pays. Between corners with about the same dots, take the one with different resources and different numbers.',
        }
      : starting
        ? {
            title: 'Fill the gaps',
            text: 'Choose the second corner for what the first one lacks. Wood and brick let you spread early. Wheat and rock pay for cities later. A resource you never earn has to be traded for all game.',
          }
        : {
            title: 'Settle early',
            text: 'A new settlement pays on every turn that is left, so the sooner it stands, the more it is worth. Good corners also run out: each building closes the corners beside it.',
          },
  };
};

const road = (view: PlayerView, { edge }: Move<'buildRoad'>): Because => {
  const starting = view.phase.kind === 'setupRoad';
  const roads = view.roads.map((owner, e) => (e === edge ? HUMAN : owner));
  const before = view.players[HUMAN]!.roadLength;
  const after = longestTrail(roads, view.buildings, HUMAN);
  const holder = view.longestRoad;
  const toBeat = Math.max(
    LONGEST_ROAD_MINIMUM - 1,
    ...view.players.map((p, id) => (id === HUMAN ? 0 : p.roadLength)),
  );
  const takes = holder !== HUMAN && after > toBeat;
  const target = roadLeadsTo(view, edge);
  const corner = target && cornerFacts(view.board, target.vertex);
  const rivals = target ? rivalsAt(view, target.vertex) : [];
  const added = corner ? corner.resources.filter((r) => incomeOf(view, HUMAN)[r] === 0) : [];
  const racing = takes || (holder === HUMAN && after > before);
  return {
    why: [
      takes && `It makes your road ${after} long. That takes Longest Road, worth 2 points.`,
      !takes &&
        holder === HUMAN &&
        after > before &&
        `It makes your road ${after} long, which protects Longest Road.`,
      !racing && after > before && after >= 4 && `Your longest road grows to ${after}.`,
      target &&
        `${target.reached ? 'It reaches a free corner' : 'With one more road it reaches a free corner'} with ${plural(corner!.dots, 'dot')}: ${vertexText(view.board, target.vertex)}.`,
      added.length > 0 &&
        `You do not earn ${names(added)} yet, and that corner gives ${added.length === 1 ? 'it' : 'them'}.`,
      rivals.length > 0 &&
        `${joinWords(rivals.map((id) => nameOf(id)))} can build there as well, so be quick.`,
      !target && !racing && 'It costs little and keeps your network growing.',
    ],
    idea: racing
      ? {
          title: 'The road race',
          text: 'Longest Road is worth as much as a city, but it can be taken from you, along with its 2 points. Stay a road ahead, and watch for settlements that could cut yours in two.',
        }
      : starting
        ? {
            title: 'Point at your next corner',
            text: 'The next settlement must stand at least two roads away. Aim this road at a free corner that others will not reach first.',
          }
        : {
            title: 'Roads are a means',
            text: 'A road earns nothing by itself. It is worth what it leads to, so build it toward a corner you will settle soon.',
          },
  };
};

const city = (view: PlayerView, { vertex }: Move<'buildCity'>): Because => {
  const { board } = view;
  const corner = cornerFacts(board, vertex);
  const mine = view.buildings.flatMap((b, v) =>
    b?.player === HUMAN && b.kind === 'settlement' ? [cornerFacts(board, v).dots] : [],
  );
  const blocked = HEXES[view.robber]!.vertices.includes(vertex);
  return {
    why: [
      'It is 1 more point, and each tile here now gives 2 cards instead of 1.',
      `The corner has ${plural(corner.dots, 'dot')} and earns ${names(corner.resources)}.`,
      mine.length > 1 &&
        corner.dots === Math.max(...mine) &&
        'None of your settlements earns more.',
      blocked && `The robber blocks ${hexText(board, view.robber)} here for now.`,
    ],
    idea: {
      title: 'Cities pay twice',
      text: 'A city needs no new corner and no road, and nobody can block it. It also gives you the settlement piece back. Upgrade the corner with the most dots first.',
    },
  };
};

const buyCard = (view: PlayerView): Because => {
  const unseen = unseenDevCards(view);
  const total = DEV_CARDS.reduce((sum, card) => sum + unseen[card], 0);
  const share = (count: number) => Math.round((100 * count) / total);
  const played = view.players[HUMAN]!.playedDevCards.knight + view.own.devCards.knight;
  const { hand } = view.own;
  const cantBuild = !canAfford(hand, COSTS.settlement) && !canAfford(hand, COSTS.city);
  return {
    why: [
      `The next card is a Knight in ${share(unseen.knight)}% of cases and a point in ${share(unseen.victoryPoint)}%.`,
      view.largestArmy !== HUMAN &&
        played > 0 &&
        `You have ${plural(played, 'Knight')} already, and ${LARGEST_ARMY_MINIMUM} played can earn Largest Army.`,
      cantBuild && 'Your cards do not pay for a settlement or a city now.',
      countCards(hand) > HAND_LIMIT && `It also brings your hand down from ${countCards(hand)}.`,
    ],
    idea: {
      title: 'Cards are the quiet way to win',
      text: 'Development cards cannot be stolen, and nobody sees which ones you hold. Knights chase the robber away and count toward Largest Army. Buy them with cards that would otherwise sit idle.',
    },
  };
};

const knight = (view: PlayerView): Because => {
  const played = view.players[HUMAN]!.playedDevCards.knight + 1;
  const most = Math.max(
    ...view.players.map((p, id) => (id === HUMAN ? 0 : p.playedDevCards.knight)),
  );
  const takes = view.largestArmy !== HUMAN && played >= LARGEST_ARMY_MINIMUM && played > most;
  const { robber, board } = view;
  const blocked = HEXES[robber]!.vertices.some((v) => view.buildings[v]?.player === HUMAN);
  return {
    why: [
      takes && `It is your Knight number ${played}. That takes Largest Army, worth 2 points.`,
      blocked &&
        resourceOf(board, robber) !== null &&
        `The robber stands on your ${hexText(board, robber)}, so that tile pays nothing until it moves.`,
      !takes &&
        view.largestArmy !== HUMAN &&
        `It is your Knight number ${played}. You need ${Math.max(LARGEST_ARMY_MINIMUM, most + 1)} for Largest Army.`,
      'You move the robber to a tile of your choice and may steal a card.',
    ],
    idea: {
      title: 'A Knight before the roll',
      text: 'If the robber is on one of your good tiles, play the Knight before you roll, so that this roll can already pay you. Otherwise a Knight can wait until it hurts someone most.',
    },
  };
};

/** The opponents beside a tile, with what it earns them. */
const ownersOf = (view: PlayerView, hex: HexId) => {
  const weights = new Map<PlayerId, number>();
  for (const v of HEXES[hex]!.vertices) {
    const building = view.buildings[v];
    if (!building || building.player === HUMAN) continue;
    const weight = building.kind === 'city' ? 2 : 1;
    weights.set(building.player, (weights.get(building.player) ?? 0) + weight);
  }
  return [...weights].map(([player, weight]) => ({
    player,
    dots: weight * pips(view.board.hexes[hex]!.number),
  }));
};

const robber = (view: PlayerView, { hex }: Move<'moveRobber'>): Because => {
  const { board } = view;
  const resource = resourceOf(board, hex);
  const owners = ownersOf(view, hex);
  const victims = owners.filter(({ player }) => view.players[player]!.handCount > 0);
  const wasMine =
    resourceOf(board, view.robber) !== null &&
    HEXES[view.robber]!.vertices.some((v) => view.buildings[v]?.player === HUMAN);
  const cutOff = owners.filter(
    ({ player }) => resource !== null && incomeOf(view, player, hex)[resource] === 0,
  );
  const top = owners.toSorted(
    (a, b) => view.players[b.player]!.visiblePoints - view.players[a.player]!.visiblePoints,
  )[0];
  const rolls = pips(board.hexes[hex]!.number);
  return {
    why: [
      owners.length > 0 &&
        rolls > 0 &&
        `A ${board.hexes[hex]!.number} comes up on ${rolls} of 36 rolls, and it will pay ${joinWords(owners.map(({ player }) => nameInside(player)))} nothing here.`,
      cutOff.length > 0 &&
        `It is the only place where ${joinWords(cutOff.map(({ player }) => nameOf(player)))} ${cutOff.length === 1 ? 'earns' : 'earn'} ${RESOURCE_NAMES[resource!]}.`,
      top && rivalText(view, top.player),
      victims.length > 0 &&
        `You can steal from ${joinWords(victims.map(({ player }) => `${nameInside(player)} (${plural(view.players[player]!.handCount, 'card')})`)).replace(' and ', ' or ')}.`,
      wasMine && `It also frees your ${hexText(board, view.robber)}.`,
      owners.length > 0 &&
        rolls === 0 &&
        'Nothing is blocked there, so this move is only about the card you steal.',
      owners.length === 0 && 'It keeps the robber away from your own tiles.',
    ],
    idea: {
      title: 'Slow down the right player',
      text: 'The robber hurts most on a 6 or an 8 with a city beside it. Aim it at whoever is closest to winning, and never at a tile you live on yourself.',
    },
  };
};

const steal = (view: PlayerView, { victim }: Move<'steal'>): Because => ({
  why: [
    `${nameOf(victim)} holds ${plural(view.players[victim]!.handCount, 'card')}. You take one at random.`,
    rivalText(view, victim),
  ],
  idea: {
    title: 'Two effects in one',
    text: 'A theft gives you a card and costs someone else one. Take it from the player who is ahead, or from someone who has been collecting the resource you need.',
  },
});

const discard = (view: PlayerView, { cards }: Move<'discard'>): Because => {
  const kept = change(view.own.hand, cards, {});
  return {
    why: [`You keep ${cardsText(kept)}.`, goalText(view, kept)],
    idea: {
      title: 'Keep a plan, not a pile',
      text: `Decide what you want to build next and keep the cards for it. To avoid this, spend down to ${HAND_LIMIT} cards before your turn ends: a 7 is the most common roll.`,
    },
  };
};

const supply = (view: PlayerView, { give, want }: Move<'supplyTrade'>): Because => {
  const { hand } = view.own;
  const rate = supplyRates(view, HUMAN)[give];
  const after = change(hand, { [give]: rate }, { [want]: 1 });
  const gained = unlocks(hand, after);
  return {
    why: [
      gained ? `With that card you can pay for ${either(gained)}.` : goalText(view, after),
      `You have ${hand[give]} ${RESOURCE_NAMES[give]} and pay ${rate}${rate < 4 ? ', thanks to your harbor' : ''}.`,
      payingRolls(view, want) === 0 && `No roll gives you ${RESOURCE_NAMES[want]} at the moment.`,
    ],
    idea: {
      title: 'The price of certainty',
      text: 'The supply never says no, but it is dear. Ask the other players first. Trade with the supply when the card lets you build now, or when a big hand could be halved by a 7.',
    },
  };
};

const OFFER_FOR: Partial<Record<TradeReason, Buildable>> = {
  'trade:offer-for-settlement': 'settlement',
  'trade:offer-for-road': 'road',
  'trade:offer-for-city': 'city',
  'trade:offer-for-card': 'devCard',
};

const FAIR_TRADES: Idea = {
  title: 'Trade to build, not to swap',
  text: 'A trade is good when it lets you build something you could not build before. Look at what it does for the other side too: a trade that lets the leader build is rarely worth it.',
};

const offer = (
  view: PlayerView,
  { terms }: Move<'offerTrade'>,
  reason: TradeReason | undefined,
): Because => {
  const { hand } = view.own;
  const wanted = RESOURCES.filter((r) => terms.want[r] > 0);
  const spare = RESOURCES.filter((r) => terms.give[r] > 0);
  const goal = reason && OFFER_FOR[reason];
  const never = wanted.filter((r) => payingRolls(view, r) === 0);
  const open = isOpenRequest(terms);
  return {
    why: [
      goal && `You need ${cardsText(terms.want)} for ${BUILDABLE_NAMES[goal]}.`,
      never.length > 0 && `No roll gives you ${names(never)} at the moment.`,
      !open &&
        `You hold ${joinWords(spare.map((r) => `${hand[r]} ${RESOURCE_NAMES[r]}`))}, so you can spare that.`,
      'If nobody agrees, it has cost you nothing.',
    ],
    idea: {
      title: 'Ask before you pay the supply',
      text: 'Someone nearly always has too much of what you need. Offer what they lack, and offer early in your turn, while you can still change your plan.',
    },
  };
};

const answer = (
  view: PlayerView,
  { response }: Move<'respondTrade'>,
  reason: TradeReason | undefined,
): Because => {
  const { phase } = view;
  if (phase.kind !== 'tradePending') return { why: [], idea: FAIR_TRADES };
  const { offerer } = phase;
  // The offerer gives `give`, so that is what comes in.
  const terms = response.kind === 'counter' ? response.terms : phase.terms;
  const { hand } = view.own;
  const after = change(hand, terms.want, terms.give);
  const affordable = RESOURCES.every((r) => after[r] >= 0);
  const gained = affordable ? unlocks(hand, after) : '';
  const close = isClose(view, offerer);
  return {
    why: [
      response.kind !== 'decline' && gained && `It lets you pay for ${either(gained)}.`,
      response.kind === 'accept' &&
        !gained &&
        'The cards you get are worth more to you than the ones you give.',
      response.kind === 'decline' && !affordable && 'You do not have the cards for it.',
      response.kind === 'decline' &&
        affordable &&
        !close &&
        (gained
          ? `It would pay for ${gained}, but the price is too high.`
          : 'It does not bring you closer to anything you want to build.'),
      response.kind === 'counter' && 'The idea is good, but you can ask for a better price.',
      (close || reason === 'trade:decline-close-to-winning') &&
        `${nameOf(offerer)} has ${plural(view.players[offerer]!.visiblePoints, 'point')} and needs ${view.config.targetPoints} to win. Do not help now.`,
    ],
    idea: FAIR_TRADES,
  };
};

const complete = (view: PlayerView, { partner }: Move<'completeTrade'>): Because => {
  const { phase } = view;
  const response = phase.kind === 'tradePending' ? phase.responses[partner] : null;
  if (phase.kind !== 'tradePending' || !response) return { why: [], idea: FAIR_TRADES };
  const terms = response.kind === 'counter' ? response.terms : phase.terms;
  const { hand } = view.own;
  const gained = unlocks(hand, change(hand, terms.give, terms.want));
  return {
    why: [
      `You give ${cardsText(terms.give)} and get ${cardsText(terms.want)}.`,
      gained && `Then you can pay for ${either(gained)}.`,
      rivalText(view, partner),
    ],
    idea: FAIR_TRADES,
  };
};

const roll = (view: PlayerView): Because => ({
  why: [
    `Your tiles pay you on ${payingRolls(view)} of 36 rolls.`,
    view.own.devCards.knight > view.own.boughtThisTurn.knight &&
      'Your Knight is worth more later than right now, so keep it.',
  ],
  idea: {
    title: 'What the roll can do',
    text: 'You cannot trade or build before you roll. A 7 comes up on 6 of 36 rolls and pays nobody. The further a number is from 7, the rarer it is.',
  },
});

const endTurn = (view: PlayerView): Because => {
  const { hand } = view.own;
  const total = countCards(hand);
  const payable = (Object.keys(COSTS) as Buildable[]).filter((k) => canAfford(hand, COSTS[k]));
  const risky = total > HAND_LIMIT;
  return {
    why: [
      payable.length === 0
        ? 'Your cards do not pay for anything yet.'
        : `You could pay for ${joinWords(payable.map((k) => BUILDABLE_NAMES[k])).replace(' and ', ' or ')}, but saving for something better is stronger here.`,
      goalText(view),
      risky &&
        `You keep ${total} cards. A 7 comes up once in 6 rolls and would cost you ${Math.floor(total / 2)} of them.`,
    ],
    idea: {
      title: 'Not every turn needs a build',
      text: 'Saving for a settlement or a city usually beats spending cards on roads that lead nowhere. Just keep an eye on the size of your hand.',
    },
  };
};

const harvest = (view: PlayerView, { resources }: Move<'playHarvest'>): Because => {
  const { hand } = view.own;
  const get = { ...hand };
  for (const r of resources) get[r]++;
  const gained = unlocks(hand, get);
  return {
    why: [gained ? `With those cards you can pay for ${either(gained)}.` : goalText(view, get)],
    idea: {
      title: 'Finish something',
      text: 'Harvest is best when it completes a build on the same turn. Take the cards you find hardest to get.',
    },
  };
};

const monopoly = (view: PlayerView, { resource }: Move<'playMonopoly'>): Because => {
  const others = view.players.reduce((sum, p, id) => sum + (id === HUMAN ? 0 : p.handCount), 0);
  return {
    why: [
      `Your opponents hold ${plural(others, 'card')} in all, and what the log shows points to ${RESOURCE_NAMES[resource]}.`,
      goalText(view, view.own.hand),
    ],
    idea: {
      title: 'Wait for the full hand',
      text: 'Remember what the others have earned lately. Monopoly is strongest just after a roll that paid one resource to several players.',
    },
  };
};

const because = (view: PlayerView, action: Action, reason?: TradeReason): Because => {
  switch (action.type) {
    case 'buildSettlement':
      return settle(view, action);
    case 'buildRoad':
      return road(view, action);
    case 'buildCity':
      return city(view, action);
    case 'buyDevCard':
      return buyCard(view);
    case 'playKnight':
      return knight(view);
    case 'moveRobber':
      return robber(view, action);
    case 'steal':
      return steal(view, action);
    case 'discard':
      return discard(view, action);
    case 'supplyTrade':
      return supply(view, action);
    case 'offerTrade':
      return offer(view, action, reason);
    case 'respondTrade':
      return answer(view, action, reason);
    case 'completeTrade':
      return complete(view, action);
    case 'roll':
      return roll(view);
    case 'endTurn':
      return endTurn(view);
    case 'playHarvest':
      return harvest(view, action);
    case 'playMonopoly':
      return monopoly(view, action);
    case 'playRoadBuilder':
      return {
        why: [
          'Two roads for free save you 2 wood and 2 brick.',
          `Your longest road is ${view.players[HUMAN]!.roadLength} now.`,
        ],
        idea: {
          title: 'Two roads at once',
          text: 'Use them to reach a corner before someone else does, or to jump ahead in the race for Longest Road.',
        },
      };
    case 'cancelTrade':
      return {
        why: ['None of the answers is worth taking. You keep your cards.'],
        idea: FAIR_TRADES,
      };
    case 'passMarket':
      return { why: ['There is no trade here that helps you enough.'], idea: FAIR_TRADES };
  }
};

/** What another corner has or lacks beside the advised one. */
const compareCorners = (view: PlayerView, chosen: number, other: number): string => {
  const [a, b] = [cornerFacts(view.board, chosen), cornerFacts(view.board, other)];
  const more = b.dots - a.dots;
  const lacks = a.resources.filter((r) => !b.resources.includes(r));
  const dots =
    more === 0
      ? 'the same dots'
      : `${plural(Math.abs(more), 'dot')} ${more > 0 ? 'more' : 'fewer'}`;
  const gap = lacks.length > 0 ? `${more > 0 ? ' but' : ' and'} no ${either(names(lacks))}` : '';
  return `It has ${dots}${gap}.`;
};

const insteadOf = (view: PlayerView, action: Action, others: readonly Action[]): string | null => {
  const other = others.find(({ type }) => type !== 'endTurn' && type !== 'roll');
  if (!other) return null;
  const text = describeAction(other, view.board);
  if (action.type === 'buildSettlement' && other.type === 'buildSettlement')
    return `${text}. ${compareCorners(view, action.vertex, other.vertex)}`;
  return `${text}.`;
};

/** The advice in words: what to do, what speaks for it here, and the idea behind it. */
export const adviceFor = (view: PlayerView, suggestion: Suggestion): Advice => {
  const { action, explanation, alternatives } = suggestion;
  const label = explanation[0]?.label;
  const reason = label?.startsWith('trade:') ? (label as TradeReason) : undefined;
  const { why, idea } = because(view, action, reason);
  return {
    move: describeAction(action, view.board),
    why: why.filter((line): line is string => Boolean(line)),
    idea,
    instead: insteadOf(view, action, alternatives),
  };
};

/** Where you stand and how to win from here, in a few lines. Empty until you earn something. */
export const bigPicture = (view: PlayerView): string[] => {
  const income = incomeOf(view, HUMAN);
  const total = countCards(income);
  if (total === 0 || view.turn === 0) return [];
  const { targetPoints } = view.config;
  const { totalPoints } = view.own;
  const rival = strongestRival(view);
  const missing = RESOURCES.filter((r) => income[r] === 0);
  const strong = (a: 'wood' | 'wheat', b: 'brick' | 'rock', share: number) =>
    income[a] > 0 && income[b] > 0 && income[a] + income[b] >= share * total;
  const way = strong('wheat', 'rock', 0.5)
    ? 'You earn a lot of wheat and rock. Cities and development cards are your way to win.'
    : strong('wood', 'brick', 0.45)
      ? 'You earn a lot of wood and brick. Spread out early and go for Longest Road.'
      : 'Your income is mixed. Settle where you can, then turn your best corners into cities.';
  const { playedDevCards, roadLength } = view.players[HUMAN]!;
  const army = playedDevCards.knight + view.own.devCards.knight;
  const mostKnights = Math.max(
    LARGEST_ARMY_MINIMUM - 1,
    ...view.players.map((p, id) => (id === HUMAN ? 0 : p.playedDevCards.knight)),
  );
  const mostRoads = Math.max(
    LONGEST_ROAD_MINIMUM - 1,
    ...view.players.map((p, id) => (id === HUMAN ? 0 : p.roadLength)),
  );
  const roadsToGo = mostRoads + 1 - roadLength;
  return [
    way,
    ...(missing.length > 0
      ? [`You earn no ${either(names(missing))}. Look for a corner or a harbor that fixes that.`]
      : []),
    ...(view.longestRoad !== HUMAN && roadsToGo <= 2
      ? [
          `Longest Road is within reach: ${plural(roadsToGo, 'more road')} in a row ${roadsToGo === 1 ? 'takes' : 'take'} it.`,
        ]
      : []),
    ...(view.largestArmy !== HUMAN && army > 0 && mostKnights + 1 - army <= 1
      ? [`Largest Army is within reach: it takes ${mostKnights + 1} Knights, and you have ${army}.`]
      : []),
    rival.points >= targetPoints - 2
      ? `${nameOf(rival.player)} has ${rival.points} of ${targetPoints} points. Do not trade with them, and send the robber their way.`
      : `You have ${totalPoints} of ${targetPoints} points. The best opponent shows ${rival.points}.`,
  ];
};
