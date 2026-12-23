import {
  COSTS,
  DEV_CARDS,
  DEV_DECK,
  nextFloat,
  RESOURCES,
  shuffle,
  SUPPLY_PER_RESOURCE,
} from '../engine/index.ts';
import type {
  DevCounts,
  GameEvent,
  PlayerId,
  PlayerView,
  ResourceCounts,
  Rng,
  TradeTerms,
} from '../engine/index.ts';

/**
 * Card counting from public events only.
 *
 * Almost everything that changes a hand is announced, so hands would be known exactly if it were
 * not for steals between other players. Each hidden steal splits our picture into several possible
 * worlds, one per resource that could have gone. Later events rule worlds out: a player who builds
 * a city cannot be in a world where they lack the rock for it.
 */

const R = RESOURCES.length;
/** Enough to stay exact through several unresolved steals; beyond it the least likely are dropped. */
const MAX_WORLDS = 96;

interface World {
  /** hands[player * R + resource] */
  hands: number[];
  weight: number;
}

export interface CardCount {
  /** expected[player][resource], averaged over the worlds still possible. */
  expected: number[][];
  /** The single most likely full set of hands, always matching the public hand sizes. */
  likely: number[][];
  /** Chance that `player` holds at least `count` of the resource with index `resource`. */
  chanceOfHolding(player: PlayerId, resource: number, count: number): number;
  /** One full set of hands that could be the real one, drawn by likelihood. A fresh copy. */
  sample(rng: Rng): number[][];
}

export interface CardCounter {
  count(view: PlayerView, history: GameEvent[]): CardCount;
}

const asList = (cards: ResourceCounts): number[] => RESOURCES.map((r) => cards[r]);

const mergeWorlds = (worlds: World[]): World[] => {
  const byHands = new Map<string, World>();
  for (const world of worlds) {
    const key = world.hands.join();
    const same = byHands.get(key);
    if (same) same.weight += world.weight;
    else byHands.set(key, world);
  }
  const merged = [...byHands.values()].sort((a, b) => b.weight - a.weight).slice(0, MAX_WORLDS);
  const total = merged.reduce((sum, w) => sum + w.weight, 0);
  for (const world of merged) world.weight /= total;
  return merged;
};

class WorldSet {
  worlds: World[];
  private offer: TradeTerms | null = null;

  constructor(playerCount: number) {
    this.worlds = [{ hands: new Array<number>(playerCount * R).fill(0), weight: 1 }];
  }

  /** Adds `sign` times the cards; worlds where that would leave a negative count are impossible. */
  private add(player: PlayerId, cards: ResourceCounts, sign: 1 | -1): void {
    this.worlds = this.worlds.filter(({ hands }) => {
      let possible = true;
      for (let i = 0; i < R; i++) {
        const left = (hands[player * R + i]! += sign * cards[RESOURCES[i]!]);
        if (left < 0) possible = false;
      }
      return possible;
    });
  }

  private addOne(player: PlayerId, resource: number, amount: number): void {
    this.worlds = this.worlds.filter(({ hands }) => (hands[player * R + resource]! += amount) >= 0);
  }

  private requireHolding(player: PlayerId, cards: ResourceCounts): void {
    const needed = asList(cards);
    this.worlds = this.worlds.filter(({ hands }) =>
      needed.every((count, i) => hands[player * R + i]! >= count),
    );
  }

  private hiddenSteal(thief: PlayerId, victim: PlayerId): void {
    const next: World[] = [];
    for (const { hands, weight } of this.worlds) {
      let size = 0;
      for (let i = 0; i < R; i++) size += hands[victim * R + i]!;
      for (let i = 0; i < R; i++) {
        const held = hands[victim * R + i]!;
        if (held === 0) continue;
        const after = hands.slice();
        after[victim * R + i]!--;
        after[thief * R + i]!++;
        next.push({ hands: after, weight: (weight * held) / size });
      }
    }
    this.worlds = mergeWorlds(next);
  }

  apply(event: GameEvent): void {
    switch (event.type) {
      case 'produced':
        event.gains.forEach((cards, player) => this.add(player, cards, 1));
        break;
      case 'startingCards':
      case 'harvested':
        this.add(event.player, event.cards, 1);
        break;
      case 'discarded':
        this.add(event.player, event.cards, -1);
        break;
      case 'builtRoad':
        if (!event.free) this.add(event.player, COSTS.road, -1);
        break;
      case 'builtSettlement':
        if (!event.free) this.add(event.player, COSTS.settlement, -1);
        break;
      case 'builtCity':
        this.add(event.player, COSTS.city, -1);
        break;
      case 'boughtDevCard':
        this.add(event.player, COSTS.devCard, -1);
        break;
      case 'supplyTraded':
        this.addOne(event.player, RESOURCES.indexOf(event.give), -event.giveCount);
        this.addOne(event.player, RESOURCES.indexOf(event.want), 1);
        break;
      case 'tradeOffered':
        // An offer is only legal when the player holds what they give.
        this.requireHolding(event.player, event.terms.give);
        this.offer = event.terms;
        break;
      case 'tradeResponded':
        // So is an answer that agrees to give something.
        if (event.response.kind === 'accept' && this.offer)
          this.requireHolding(event.player, this.offer.want);
        if (event.response.kind === 'counter')
          this.requireHolding(event.player, event.response.terms.want);
        break;
      case 'traded':
        this.add(event.player, event.terms.give, -1);
        this.add(event.partner, event.terms.want, -1);
        this.add(event.player, event.terms.want, 1);
        this.add(event.partner, event.terms.give, 1);
        break;
      case 'monopolized': {
        const resource = RESOURCES.indexOf(event.resource);
        this.worlds = this.worlds.filter(({ hands }) =>
          event.taken.every(
            (taken, player) => player === event.player || hands[player * R + resource] === taken,
          ),
        );
        event.taken.forEach((taken, player) => {
          if (player === event.player) return;
          this.addOne(player, resource, -taken);
          this.addOne(event.player, resource, taken);
        });
        break;
      }
      case 'stole':
        if (event.resource === null) this.hiddenSteal(event.player, event.victim);
        else {
          const resource = RESOURCES.indexOf(event.resource);
          this.addOne(event.victim, resource, -1);
          this.addOne(event.player, resource, 1);
        }
        break;
    }
  }
}

/**
 * A guess from hand sizes and supply alone: every card not in the supply or our hand is dealt
 * out in proportion to hand sizes. Used by bots that do not count, and when the history is missing.
 */
export const countFromSizes = (view: PlayerView): CardCount => {
  const own = asList(view.own.hand);
  const unseen = RESOURCES.map((r, i) =>
    Math.max(0, SUPPLY_PER_RESOURCE - view.supply[r] - own[i]!),
  );
  const total = unseen.reduce((a, b) => a + b, 0);
  const pool = unseen.slice();
  const expected = view.players.map((p, id) =>
    id === view.viewer ? own : unseen.map((n) => (total > 0 ? (n * p.handCount) / total : 0)),
  );
  const likely = view.players.map((p, id) => {
    if (id === view.viewer) return own;
    const hand = new Array<number>(R).fill(0);
    for (let card = 0; card < p.handCount; card++) {
      // Deal whichever resource is furthest behind its expected share.
      let best = 0;
      let bestGap = -Infinity;
      for (let i = 0; i < R; i++) {
        const gap = pool[i]! > 0 ? expected[id]![i]! - hand[i]! : -Infinity;
        if (gap > bestGap) {
          best = i;
          bestGap = gap;
        }
      }
      hand[best]!++;
      pool[best]!--;
    }
    return hand;
  });
  return {
    expected,
    likely,
    chanceOfHolding: (player, resource, count) => {
      const mean = expected[player]![resource]!;
      return player === view.viewer ? Number(mean >= count) : Math.min(1, mean / count);
    },
    sample: (rng) => {
      const cards = shuffle(
        rng,
        unseen.flatMap((n, i) => Array<number>(n).fill(i)),
      );
      let next = 0;
      return view.players.map((p, id) => {
        if (id === view.viewer) return own.slice();
        const hand = new Array<number>(R).fill(0);
        for (const card of cards.slice(next, next + p.handCount)) hand[card]!++;
        next += p.handCount;
        return hand;
      });
    },
  };
};

const summarize = (view: PlayerView, worlds: World[]): CardCount => {
  const expected = view.players.map((_, player) =>
    RESOURCES.map((_, i) =>
      worlds.reduce((sum, w) => sum + w.weight * w.hands[player * R + i]!, 0),
    ),
  );
  const best = worlds.reduce((a, b) => (b.weight > a.weight ? b : a));
  const handsOf = ({ hands }: World) =>
    view.players.map((_, player) => hands.slice(player * R, (player + 1) * R));
  return {
    expected,
    likely: handsOf(best),
    chanceOfHolding: (player, resource, count) =>
      worlds.reduce((sum, w) => sum + (w.hands[player * R + resource]! >= count ? w.weight : 0), 0),
    sample: (rng) => {
      let pick = nextFloat(rng);
      const world = worlds.find(({ weight }) => (pick -= weight) < 0);
      return handsOf(world ?? best);
    },
  };
};

/** The worlds that agree with what the view shows: our own hand and everyone's hand size. */
const consistent = (view: PlayerView, worlds: World[]): World[] => {
  const own = asList(view.own.hand);
  return worlds.filter(({ hands }) =>
    view.players.every((p, player) => {
      let size = 0;
      for (let i = 0; i < R; i++) {
        size += hands[player * R + i]!;
        if (player === view.viewer && hands[player * R + i] !== own[i]) return false;
      }
      return size === p.handCount;
    }),
  );
};

export const createCardCounter = (): CardCounter => {
  // Replaying a whole game's events for every decision would be wasteful, so the counter carries
  // on from last time when the new history visibly extends the old one. The answer is the same.
  let set = new WorldSet(0);
  let players = 0;
  let done = 0;
  let first: GameEvent | undefined;
  let last: GameEvent | undefined;

  return {
    count(view, history) {
      const extendsLast =
        done > 0 &&
        players === view.players.length &&
        history.length >= done &&
        history[0] === first &&
        history[done - 1] === last;
      if (!extendsLast) {
        set = new WorldSet(view.players.length);
        players = view.players.length;
        done = 0;
      }
      for (; done < history.length; done++) set.apply(history[done]!);
      first = history[0];
      last = history[done - 1];

      const worlds = consistent(view, set.worlds);
      if (worlds.length === 0) return countFromSizes(view);
      return summarize(view, mergeWorlds(worlds.map((w) => ({ ...w }))));
    },
  };
};

/** Development cards nobody has shown us: in the deck or face down with opponents. */
export const unseenDevCards = (view: PlayerView): DevCounts => {
  const unseen = { ...DEV_DECK };
  for (const card of DEV_CARDS) {
    unseen[card] -= view.own.devCards[card];
    for (const player of view.players) unseen[card] -= player.playedDevCards[card];
    unseen[card] = Math.max(0, unseen[card]);
  }
  return unseen;
};
