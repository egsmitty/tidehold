import { useId, type CSSProperties } from 'react';
import { COSTS, HAND_LIMIT, countCards, countDevCards } from '../../engine/index.ts';
import {
  DEV_CARDS,
  RESOURCES,
  type DevCard,
  type PlayerId,
  type PlayerView,
} from '../../engine/types.ts';
import { DEV_CARD_EFFECTS, DEV_CARD_NAMES, RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, CardBack, DevCardIcon, Die, Emblem, PieceIcon } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { CostIcons, ResourceCard } from '../components/Cards.tsx';
import type { Buildable } from '../game/availability.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { Count, Tally } from '../motion/Tally.tsx';
import type { HandPick } from '../panels/trade/useTradeDesk.ts';
import { nameOf } from '../text/describe.ts';
import { whenPlayable } from './CardView.tsx';

export type Tool = 'road' | 'settlement' | 'city' | 'trade' | 'harvest' | 'monopoly';

/** Why each thing can't be done now; null means it can. Worked out once per position. */
export interface Reasons {
  roll: string | null;
  endTurn: string | null;
  trade: string | null;
  build: Record<Buildable, string | null>;
  card: Record<DevCard, string | null>;
}

const CARD_KEYS: Partial<Record<DevCard, string>> = {
  knight: 'K',
  roadBuilder: 'B',
  harvest: 'H',
  monopoly: 'M',
};
/** Cards in a stack lie this far apart, in pixels, until there are too many to fit. */
const CARD_STEP = 11;
const STACK_WIDTH = 30;
const MOST_IN_STACK = 9;

interface TrayProps {
  snapshot: GameSnapshot;
  /** The view as it should look at this moment of an animation. */
  view: PlayerView;
  /** Whose turn to show; null before the first and after the last. */
  turnOf: PlayerId | null;
  /** The turn marker is on its way to whoever is active. */
  turnMoving: boolean;
  tempo: number;
  reasons: Reasons;
  tool: Tool | null;
  onRoll: () => void;
  onEndTurn: () => void;
  onTool: (tool: Tool) => void;
  onBuyCard: () => void;
  /** Holds a card up to read, from where it can be played. */
  onInspect: (card: DevCard) => void;
  /** Set while cards of the hand can be laid on the trading table. */
  pick: HandPick | null;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

const Hand = ({ view, pick }: Pick<TrayProps, 'view' | 'pick'>) => {
  const { hand } = view.own;
  const total = countCards(hand);
  const risky = total > HAND_LIMIT;
  const tipId = useId();
  return (
    <section className="hand" aria-label={`Your hand, ${plural(total, 'card')}`}>
      <div className="tip-anchor">
        <p
          className={risky ? 'pile-label is-risky' : 'pile-label'}
          tabIndex={0}
          aria-describedby={tipId}
        >
          <Count value={total} /> {total === 1 ? 'card' : 'cards'}
          {risky && <span>Over {HAND_LIMIT}</span>}
        </p>
        <span role="tooltip" id={tipId} className={risky ? 'tip tip-reason' : 'tip'}>
          {risky
            ? `If anyone rolls a 7 now, you discard ${Math.floor(total / 2)} of your ${total} cards.`
            : `With more than ${HAND_LIMIT} cards in hand, you discard half of them when a 7 is rolled.`}
        </span>
      </div>
      <div className="slots">
        {RESOURCES.map((resource) => {
          const count = pick ? pick.hand[resource] - pick.taken[resource] : hand[resource];
          const drawn = Math.min(count, MOST_IN_STACK);
          const step = Math.min(CARD_STEP, STACK_WIDTH / Math.max(1, drawn - 1));
          const cards = (
            <>
              <span
                className="fan"
                aria-hidden="true"
                data-anchor={`slot-${resource}`}
                style={{ '--step': `${step}px` } as CSSProperties}
              >
                {count === 0 && <ResourceCard resource={resource} />}
                {Array.from({ length: drawn }, (_, i) => (
                  <span
                    key={i}
                    className="fan-card"
                    style={{ '--place': i - (drawn - 1) / 2 } as CSSProperties}
                  >
                    <ResourceCard resource={resource} />
                  </span>
                ))}
              </span>
              <span className="slot-count">
                <Count value={count} /> {RESOURCE_NAMES[resource]}
              </span>
            </>
          );
          const look = count ? 'slot' : 'slot is-empty';
          return pick ? (
            <ActionButton
              key={resource}
              className={`${look} slot-pick`}
              label={pick.label(resource)}
              reason={pick.reason(resource)}
              onClick={() => pick.pick(resource)}
            >
              {cards}
            </ActionButton>
          ) : (
            <div key={resource} className={look}>
              {cards}
            </div>
          );
        })}
      </div>
    </section>
  );
};

const DevCards = ({ view, reasons, onInspect }: TrayProps) => {
  const { devCards, boughtThisTurn } = view.own;
  const total = countDevCards(devCards);
  return (
    <section className="dev-cards" aria-label={`Your development cards, ${total} held`}>
      <p className="pile-label">
        <Count value={total} /> <abbr title="development">dev</abbr>{' '}
        {total === 1 ? 'card' : 'cards'}
      </p>
      <div className="dev-row" data-anchor="cards">
        {total === 0 ? (
          <p className="empty-note">
            <CardBack size={40} />
            None yet
          </p>
        ) : (
          DEV_CARDS.filter((card) => devCards[card] > 0).map((card) => (
            <ActionButton
              key={card}
              className={reasons.card[card] === null ? 'dev-card is-ready' : 'dev-card'}
              label={`${DEV_CARD_NAMES[card]}, ${devCards[card]} held`}
              shortcut={CARD_KEYS[card]}
              hint={`${DEV_CARD_NAMES[card]}: ${DEV_CARD_EFFECTS[card]} ${whenPlayable(card, view, reasons.card[card])}`}
              onClick={() => onInspect(card)}
            >
              <DevCardIcon card={card} size={44} />
              <span className="dev-card-name">{DEV_CARD_NAMES[card]}</span>
              <b className="dev-count">{devCards[card]}</b>
              {boughtThisTurn[card] > 0 && <span className="new-mark">new</span>}
            </ActionButton>
          ))
        )}
      </div>
    </section>
  );
};

const Standing = ({
  view,
  turnOf,
  turnMoving,
  tempo,
}: Pick<TrayProps, 'view' | 'turnOf' | 'turnMoving' | 'tempo'>) => {
  const me = view.players[HUMAN]!;
  const active = turnOf === HUMAN;
  return (
    <section
      className="standing"
      aria-label="Your standing"
      data-anchor={`player-${HUMAN}`}
      // Where the focus goes when its button is gone: pressing Enter here does nothing.
      tabIndex={-1}
      data-home
    >
      <Emblem player={HUMAN} size={52} />
      <p className="standing-points">
        <Tally value={view.own.totalPoints} tempo={tempo} />
        <span>of {view.config.targetPoints} points</span>
      </p>
      <p className="standing-line">
        <span title="Longest road length">
          <PieceIcon kind="road" player={HUMAN} size={28} />
          <span className="sr-only">Longest road length</span> <b>{me.roadLength}</b>
          {view.longestRoad === HUMAN && (
            <>
              <AwardIcon award="longestRoad" size={24} />
              <span className="sr-only">You hold Longest Road</span>
            </>
          )}
        </span>
        <span title="Knights played">
          <DevCardIcon card="knight" size={26} />
          <span className="sr-only">Knights played</span> <b>{me.playedDevCards.knight}</b>
          {view.largestArmy === HUMAN && (
            <>
              <AwardIcon award="largestArmy" size={24} />
              <span className="sr-only">You hold Largest Army</span>
            </>
          )}
        </span>
      </p>
      <p className="turn-plate" data-anchor={`turn-${HUMAN}`} data-on={active && !turnMoving}>
        {active ? 'Your turn' : turnOf !== null && `${nameOf(turnOf)} plays`}
      </p>
    </section>
  );
};

const PIECES = [
  { kind: 'road', key: '1', name: 'Road', stock: 'roads' },
  { kind: 'settlement', key: '2', name: 'Settlement', stock: 'settlements' },
  { kind: 'city', key: '3', name: 'City', stock: 'cities' },
] as const;

const TradeIcon = () => (
  <svg className="trade-icon" viewBox="0 0 40 32" aria-hidden="true">
    <path d="M3 10H26V3L38 13 26 23V16H3Z" transform="translate(0 -2)" />
    <path d="M37 24H14V31L2 21 14 11V18H37Z" transform="translate(0 1)" />
  </svg>
);

/** The player's side of the table: hand, cards and everything they can do. */
export const Tray = (props: TrayProps) => {
  const { snapshot, reasons, tool, turnOf, onRoll, onEndTurn, onTool, onBuyCard } = props;
  const { stock } = snapshot.view.players[HUMAN]!;
  const rolled = reasons.roll !== null;

  return (
    <footer className={turnOf === HUMAN ? 'tray is-mine' : 'tray'}>
      <Standing
        view={props.view}
        turnOf={turnOf}
        turnMoving={props.turnMoving}
        tempo={props.tempo}
      />
      <Hand view={props.view} pick={props.pick} />
      <DevCards {...props} />
      <section className="actions" aria-label="Actions">
        <div className="builds">
          {PIECES.map(({ kind, key, name, stock: pile }) => (
            <ActionButton
              key={kind}
              className="build"
              shortcut={key}
              reason={reasons.build[kind]}
              hint={`${stock[pile]} left to place`}
              pressed={tool === kind}
              tool={kind}
              onClick={() => onTool(kind)}
            >
              <PieceIcon kind={kind} player={HUMAN} size={46} />
              <span className="build-name">{name}</span>
              <CostIcons cost={COSTS[kind]} size={19} />
            </ActionButton>
          ))}
          <ActionButton
            className="build"
            shortcut="4"
            reason={reasons.build.devCard}
            hint="Take the top card of the deck"
            onClick={onBuyCard}
          >
            <CardBack size={42} />
            <span className="build-name">Buy card</span>
            <CostIcons cost={COSTS.devCard} size={19} />
          </ActionButton>
        </div>
        <div className="mains">
          <ActionButton
            className="action-trade"
            shortcut="T"
            reason={reasons.trade}
            pressed={tool === 'trade'}
            onClick={() => onTool('trade')}
          >
            <TradeIcon />
            Trade
          </ActionButton>
          {rolled ? (
            <ActionButton
              // Different keys, so that the focus on Roll does not carry over to End turn.
              key="end"
              className="action-main"
              shortcut="E"
              reason={reasons.endTurn}
              onClick={onEndTurn}
            >
              End turn
            </ActionButton>
          ) : (
            <ActionButton key="roll" className="action-main is-roll" shortcut="R" onClick={onRoll}>
              <span aria-hidden="true">
                <Die value={5} size={34} />
              </span>
              Roll dice
            </ActionButton>
          )}
        </div>
      </section>
    </footer>
  );
};
