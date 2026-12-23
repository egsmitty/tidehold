import type { ReactNode } from 'react';
import { COSTS, countCards } from '../../../engine/index.ts';
import { RESOURCES, type Resource, type ResourceCounts } from '../../../engine/types.ts';
import { RESOURCE_NAMES } from '../../../shared/strings.ts';
import { CardBack, PieceIcon } from '../../art/index.ts';
import { ActionButton } from '../../components/ActionButton.tsx';
import { ResourceCard } from '../../components/Cards.tsx';
import { missingCards, type Buildable } from '../../game/availability.ts';
import { HUMAN } from '../../game/controller.ts';
import { MOST_TO_ASK } from '../terms.ts';
import type { TradeDesk } from './useTradeDesk.ts';

const Choices = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="choices" role="group" aria-label={title}>
    <p aria-hidden="true">{title}</p>
    <div className="choices-row">{children}</div>
  </div>
);

/** One of each resource, to add to what you get. Always all five, whatever others may hold. */
export const GetChoices = ({ desk, supply }: { desk: TradeDesk; supply: ResourceCounts }) => {
  const { draft } = desk;
  const reasonFor = (resource: Resource): string | null => {
    if (draft.way === 'supply')
      return supply[resource] > 0 ? null : `The supply has no ${RESOURCE_NAMES[resource]} left.`;
    return draft.iGet[resource] < MOST_TO_ASK ? null : `The game has only ${MOST_TO_ASK} of each.`;
  };
  return (
    <Choices title="Click what you want">
      {RESOURCES.map((resource) => (
        <ActionButton
          key={resource}
          className="card-choice"
          label={`Get 1 ${RESOURCE_NAMES[resource]}`}
          reason={reasonFor(resource)}
          onClick={() => desk.get(resource)}
        >
          <ResourceCard resource={resource} size={26} />
          <span>{RESOURCE_NAMES[resource]}</span>
        </ActionButton>
      ))}
    </Choices>
  );
};

/** What the supply takes for one card, at your best rate for each resource. */
export const RateChoices = ({ desk, hand }: { desk: TradeDesk; hand: ResourceCounts }) => (
  <Choices title="Click what to give, at your best rate">
    {RESOURCES.map((resource) => {
      const reason = desk.giveReason(resource);
      const rate = desk.rates[resource];
      const name = RESOURCE_NAMES[resource];
      return (
        <ActionButton
          key={resource}
          className={reason === null ? 'card-choice has-rate can-pay' : 'card-choice has-rate'}
          label={`Give ${rate} ${name} for 1 card, you have ${hand[resource]}`}
          reason={reason}
          onClick={() => desk.give(resource)}
        >
          <ResourceCard resource={resource} size={26} />
          <b className="rate">{rate}:1</b>
          <span>{reason === null ? name : `have ${hand[resource]}`}</span>
        </ActionButton>
      );
    })}
  </Choices>
);

const GOALS: { kind: Buildable; name: string }[] = [
  { kind: 'road', name: 'Road' },
  { kind: 'settlement', name: 'Settlement' },
  { kind: 'city', name: 'City' },
  { kind: 'devCard', name: 'Card' },
];

/** Shortcuts: what a thing still needs becomes what you ask for. */
export const Goals = ({ desk, hand }: { desk: TradeDesk; hand: ResourceCounts }) => {
  const goals = GOALS.flatMap(({ kind, name }) => {
    const missing = missingCards(hand, COSTS[kind]);
    return countCards(missing) > 0 ? [{ kind, name, missing }] : [];
  });
  if (goals.length === 0) return <div />;
  return (
    <Choices title="Or ask for what I still need for a">
      {goals.map(({ kind, name, missing }) => (
        <button key={kind} type="button" className="goal" onClick={() => desk.aim(missing)}>
          {kind === 'devCard' ? (
            <CardBack size={30} />
          ) : (
            <PieceIcon kind={kind} player={HUMAN} size={34} />
          )}
          <span>{name}</span>
        </button>
      ))}
    </Choices>
  );
};
