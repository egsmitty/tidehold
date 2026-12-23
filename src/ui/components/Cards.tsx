import type { CSSProperties } from 'react';
import { RESOURCES, type Resource, type ResourceCounts } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { ResourceIcon } from '../art/index.ts';
import { cardsText } from '../text/describe.ts';

/** Small icons with counts, read out as one phrase such as "2 wheat and 3 rock". */
export const CardCounts = ({ cards, size = 20 }: { cards: ResourceCounts; size?: number }) => (
  <span className="card-counts">
    <span className="sr-only">{cardsText(cards)}</span>
    {RESOURCES.filter((r) => cards[r] > 0).map((resource) => (
      <span
        key={resource}
        className="card-count"
        aria-hidden="true"
        title={RESOURCE_NAMES[resource]}
      >
        {cards[resource]}
        <ResourceIcon resource={resource} size={size} />
      </span>
    ))}
  </span>
);

interface CostIconsProps {
  cost: ResourceCounts;
  size?: number;
  /** Marks which of the cards this hand already has. */
  hand?: ResourceCounts;
}

/** One card per piece, the way costs are printed on a reference card. */
export const CostIcons = ({ cost, size = 18, hand }: CostIconsProps) => (
  <span className="cost">
    <span className="sr-only">Costs {cardsText(cost)}</span>
    {RESOURCES.flatMap((resource) =>
      Array.from({ length: cost[resource] }, (_, i) => (
        <span
          key={`${resource}${i}`}
          className={hand && (i < hand[resource] ? 'cost-held' : 'cost-missing')}
          aria-hidden="true"
        >
          <ResourceIcon resource={resource} size={size} />
        </span>
      )),
    )}
  </span>
);

/** A resource card face. */
export const ResourceCard = ({ resource, size = 34 }: { resource: Resource; size?: number }) => (
  <span
    className="resource-card"
    style={{ '--card-color': `var(--resource-${resource})` } as CSSProperties}
    aria-hidden="true"
  >
    <ResourceIcon resource={resource} size={size} />
  </span>
);
