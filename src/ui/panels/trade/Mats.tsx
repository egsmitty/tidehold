import type { CSSProperties, ReactNode } from 'react';
import { countCards } from '../../../engine/index.ts';
import { RESOURCES, type Resource, type ResourceCounts } from '../../../engine/types.ts';
import { RESOURCE_NAMES } from '../../../shared/strings.ts';
import { ResourceCard } from '../../components/Cards.tsx';
import { cardsText } from '../../text/describe.ts';
import type { MyTerms } from '../terms.ts';
import type { Side } from './draft.ts';

export const SIDE_NAMES: Record<Side, string> = { iGive: 'You give', iGet: 'You get' };
const MOST_DRAWN = 4;

/** Points away from you for what you give, and toward you for what you get. */
export const SideArrow = ({ side }: { side: Side }) => (
  <svg className="side-arrow" viewBox="0 0 16 16" aria-hidden="true">
    <path d={side === 'iGive' ? 'M8 1l6 7h-4v7H6V8H2Z' : 'M8 15l6-7h-4V1H6v7H2Z'} />
  </svg>
);

const PileFace = ({
  resource,
  count,
  note,
}: {
  resource: Resource;
  count: number;
  note?: string;
}) => {
  const drawn = Math.min(count, MOST_DRAWN);
  return (
    <>
      <span className="pile-cards" style={{ '--drawn': drawn } as CSSProperties} aria-hidden="true">
        {Array.from({ length: drawn }, (_, i) => (
          <span key={i} className="pile-card" style={{ '--place': i } as CSSProperties}>
            <ResourceCard resource={resource} />
          </span>
        ))}
        <b className="pile-count">{count}</b>
      </span>
      <span className="pile-name" aria-hidden="true">
        {note ?? RESOURCE_NAMES[resource]}
      </span>
    </>
  );
};

interface MatProps {
  side: Side;
  cards: ResourceCounts;
  /** What the mat says while nothing lies on it. */
  empty?: ReactNode;
  /** Lets the cards be taken back. */
  onTakeBack?: (side: Side, resource: Resource) => void;
  /** The hand that has to pay, to mark the piles it is too small for. */
  payer?: ResourceCounts;
  /** What can be laid on this mat. */
  children?: ReactNode;
}

const Mat = ({ side, cards, empty, onTakeBack, payer, children }: MatProps) => (
  <section className={`mat mat-${side}`} aria-label={`${SIDE_NAMES[side]}: ${cardsText(cards)}`}>
    <h3>
      <SideArrow side={side} />
      {SIDE_NAMES[side]}
    </h3>
    <div className="piles">
      {countCards(cards) === 0 && <p className="mat-empty">{empty}</p>}
      {RESOURCES.filter((resource) => cards[resource] > 0).map((resource) => {
        const count = cards[resource];
        const short = payer !== undefined && payer[resource] < count;
        const face = (
          <PileFace
            resource={resource}
            count={count}
            note={short ? `have ${payer[resource]}` : undefined}
          />
        );
        if (!onTakeBack)
          return (
            <div key={resource} className={short ? 'pile is-short' : 'pile'}>
              {face}
            </div>
          );
        return (
          <button
            key={resource}
            type="button"
            className="pile"
            aria-label={`Take back ${RESOURCE_NAMES[resource]}, ${count} on the table`}
            onClick={(event) => {
              // With its last card the pile goes away. The focus must not go with it.
              if (count === 1) event.currentTarget.closest<HTMLElement>('[role=dialog]')?.focus();
              onTakeBack(side, resource);
            }}
          >
            {face}
          </button>
        );
      })}
    </div>
    {children}
  </section>
);

interface MatsProps {
  terms: MyTerms;
  emptyGive?: ReactNode;
  emptyGet?: ReactNode;
  onTakeBack?: MatProps['onTakeBack'];
  payer?: ResourceCounts;
  /** What stands below the cards on either side. */
  underGive?: ReactNode;
  underGet?: ReactNode;
  /** Leaves more room for the answers below. */
  low?: boolean;
}

/** Both halves of the table. What you give is always on the left, what you get on the right. */
export const Mats = ({
  terms,
  emptyGive,
  emptyGet,
  onTakeBack,
  payer,
  underGive,
  underGet,
  low,
}: MatsProps) => (
  <div className={low ? 'mats is-low' : 'mats'}>
    <Mat side="iGive" cards={terms.iGive} empty={emptyGive} {...{ onTakeBack, payer }}>
      {underGive}
    </Mat>
    <Mat side="iGet" cards={terms.iGet} empty={emptyGet} {...{ onTakeBack }}>
      {underGet}
    </Mat>
    <svg className="mats-swap" viewBox="0 0 40 40" aria-hidden="true">
      <circle cx="20" cy="20" r="18" />
      <path d="M9 16h15v-5l8 7.5H9ZM31 24H16v5l-8-7.5h23Z" />
    </svg>
  </div>
);
