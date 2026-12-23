import type { CSSProperties } from 'react';
import { COSTS, countCards, countDevCards } from '../../engine/index.ts';
import { DEV_CARDS, RESOURCES, type DevCard, type PlayerView } from '../../engine/types.ts';
import { DEV_CARD_EFFECTS, DEV_CARD_NAMES, RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, CardBack, DevCardIcon, Emblem, PieceIcon } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { CostIcons, ResourceCard } from '../components/Cards.tsx';
import type { Buildable } from '../game/availability.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { Count, Tally } from '../motion/Tally.tsx';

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
/** More overlapping cards than this would hide the count they stand for. */
const MOST_IN_FAN = 5;

interface TrayProps {
  snapshot: GameSnapshot;
  /** The view as it should look at this moment of an animation. */
  view: PlayerView;
  /** The turn marker is on its way to whoever is active. */
  turnMoving: boolean;
  tempo: number;
  reasons: Reasons;
  tool: Tool | null;
  onRoll: () => void;
  onEndTurn: () => void;
  onTool: (tool: Tool) => void;
  onBuyCard: () => void;
  onPlayCard: (card: DevCard) => void;
}

const Hand = ({ view }: { view: PlayerView }) => {
  const { hand } = view.own;
  const total = countCards(hand);
  return (
    <section className="hand" aria-label={`Your hand, ${total} cards`}>
      {RESOURCES.map((resource) => {
        const count = hand[resource];
        const fanned = Math.min(count, MOST_IN_FAN);
        return (
          <div key={resource} className={count ? 'slot' : 'slot is-empty'}>
            <div className="fan" aria-hidden="true" data-anchor={`slot-${resource}`}>
              {Array.from({ length: fanned }, (_, i) => (
                <span
                  key={i}
                  className="fan-card"
                  style={{ '--place': i - (fanned - 1) / 2 } as CSSProperties}
                >
                  <ResourceCard resource={resource} />
                </span>
              ))}
            </div>
            <p>
              <Count value={count} /> {RESOURCE_NAMES[resource]}
            </p>
          </div>
        );
      })}
    </section>
  );
};

const DevCards = ({ view, reasons, onPlayCard }: TrayProps) => {
  const { devCards, boughtThisTurn } = view.own;
  return (
    <section className="dev-cards" data-anchor="cards" aria-label="Your development cards">
      {countDevCards(devCards) === 0 ? (
        <p className="empty-note">
          <CardBack size={40} />
          No development cards yet
        </p>
      ) : (
        DEV_CARDS.filter((card) => devCards[card] > 0).map((card) => (
          <ActionButton
            key={card}
            className="dev-card"
            label={`${DEV_CARD_NAMES[card]}, ${devCards[card]} held`}
            shortcut={CARD_KEYS[card]}
            hint={`${DEV_CARD_NAMES[card]}: ${DEV_CARD_EFFECTS[card]}`}
            reason={reasons.card[card]}
            onClick={() => onPlayCard(card)}
          >
            <DevCardIcon card={card} size={36} />
            <span className="dev-card-name">{DEV_CARD_NAMES[card]}</span>
            {devCards[card] > 1 && <b className="dev-count">{devCards[card]}</b>}
            {boughtThisTurn[card] > 0 && <span className="new-mark">new</span>}
          </ActionButton>
        ))
      )}
    </section>
  );
};

const Standing = ({
  view,
  turnMoving,
  tempo,
}: Pick<TrayProps, 'view' | 'turnMoving' | 'tempo'>) => {
  const me = view.players[HUMAN]!;
  const active = view.activePlayer === HUMAN && view.phase.kind !== 'gameOver';
  return (
    <section className="standing" aria-label="Your standing" data-anchor={`player-${HUMAN}`}>
      <p className="turn-flag" data-anchor={`turn-${HUMAN}`} data-on={active && !turnMoving}>
        {active && 'Your turn'}
      </p>
      <Emblem player={HUMAN} size={44} />
      <p className="standing-points">
        <Tally value={view.own.totalPoints} tempo={tempo} />
        <span>of {view.config.targetPoints} points</span>
      </p>
      <p className="standing-line">
        <span title="Longest road length">
          <PieceIcon kind="road" player={HUMAN} size={20} />
          <span className="sr-only">Longest road length</span> {me.roadLength}
          {view.longestRoad === HUMAN && (
            <>
              <AwardIcon award="longestRoad" size={20} />
              <span className="sr-only">You hold Longest Road</span>
            </>
          )}
        </span>
        <span title="Knights played">
          <DevCardIcon card="knight" size={20} />
          <span className="sr-only">Knights played</span> {me.playedDevCards.knight}
          {view.largestArmy === HUMAN && (
            <>
              <AwardIcon award="largestArmy" size={20} />
              <span className="sr-only">You hold Largest Army</span>
            </>
          )}
        </span>
      </p>
    </section>
  );
};

const PIECES = [
  { kind: 'road', key: '1', name: 'Road', stock: 'roads' },
  { kind: 'settlement', key: '2', name: 'Settlement', stock: 'settlements' },
  { kind: 'city', key: '3', name: 'City', stock: 'cities' },
] as const;

/** The player's side of the table: hand, cards and everything they can do. */
export const Tray = (props: TrayProps) => {
  const { snapshot, reasons, tool, onRoll, onEndTurn, onTool, onBuyCard } = props;
  const { stock } = snapshot.view.players[HUMAN]!;
  const rolled = reasons.roll !== null;

  return (
    <footer className="tray">
      <Standing view={props.view} turnMoving={props.turnMoving} tempo={props.tempo} />
      <Hand view={props.view} />
      <DevCards {...props} />
      <section className="actions" aria-label="Actions">
        {PIECES.map(({ kind, key, name, stock: pile }) => (
          <ActionButton
            key={kind}
            className="build"
            shortcut={key}
            reason={reasons.build[kind]}
            hint={`${stock[pile]} left to place`}
            pressed={tool === kind}
            onClick={() => onTool(kind)}
          >
            <PieceIcon kind={kind} player={HUMAN} size={34} />
            <span className="build-name">{name}</span>
            <CostIcons cost={COSTS[kind]} size={16} />
          </ActionButton>
        ))}
        <ActionButton
          className="build"
          shortcut="4"
          reason={reasons.build.devCard}
          hint="Take the top card of the deck"
          onClick={onBuyCard}
        >
          <CardBack size={34} />
          <span className="build-name">Buy card</span>
          <CostIcons cost={COSTS.devCard} size={16} />
        </ActionButton>
        <ActionButton
          className="button action-trade"
          shortcut="T"
          reason={reasons.trade}
          pressed={tool === 'trade'}
          onClick={() => onTool('trade')}
        >
          Trade
        </ActionButton>
        {rolled ? (
          <ActionButton
            className={`button action-main${reasons.endTurn === null ? ' button-primary' : ''}`}
            shortcut="E"
            reason={reasons.endTurn}
            onClick={onEndTurn}
          >
            End turn
          </ActionButton>
        ) : (
          <ActionButton className="button button-primary action-main" shortcut="R" onClick={onRoll}>
            Roll dice
          </ActionButton>
        )}
      </section>
    </footer>
  );
};
