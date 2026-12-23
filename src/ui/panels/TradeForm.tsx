import { useState } from 'react';
import { COSTS, countCards, emptyCounts } from '../../engine/index.ts';
import { RESOURCES, type Resource, type ResourceCounts } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { ResourceIcon } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { Stepper } from '../components/controls.tsx';
import { missingCards, type Buildable } from '../game/availability.ts';
import type { MyTerms } from './terms.ts';
import { TradeOutcome } from './TradeOutcome.tsx';

const GOAL_NAMES: Record<Buildable, string> = {
  road: 'road',
  settlement: 'settlement',
  city: 'city',
  devCard: 'card',
};

interface TradeFormProps {
  hand: ResourceCounts;
  /** Public count of each resource in the game, the most anyone could ask for. */
  mostAvailable: ResourceCounts;
  initial?: MyTerms;
  /** Offers to fill in what a road, settlement and so on still needs. */
  withGoals?: boolean;
  submitLabel: string;
  whyNot: (terms: MyTerms) => string | null;
  onSubmit: (terms: MyTerms) => void;
}

export const TradeForm = ({
  hand,
  mostAvailable,
  initial,
  withGoals = true,
  submitLabel,
  whyNot,
  onSubmit,
}: TradeFormProps) => {
  const [terms, setTerms] = useState<MyTerms>(
    initial ?? { iGive: emptyCounts(), iGet: emptyCounts() },
  );

  /** Asking for a resource stops offering it, because a trade can't have it on both sides. */
  const change = (side: keyof MyTerms, resource: Resource, count: number) => {
    const other = side === 'iGive' ? 'iGet' : 'iGive';
    setTerms({
      ...terms,
      [side]: { ...terms[side], [resource]: count },
      [other]: count > 0 ? { ...terms[other], [resource]: 0 } : terms[other],
    });
  };

  /** Things one trade could complete: what is missing becomes what you ask for. */
  const goals = (Object.keys(COSTS) as Buildable[]).flatMap((kind) => {
    const missing = missingCards(hand, COSTS[kind]);
    return countCards(missing) > 0 ? [{ kind, missing }] : [];
  });
  const aimFor = (missing: ResourceCounts) => {
    const iGive = { ...terms.iGive };
    for (const r of RESOURCES) if (missing[r] > 0) iGive[r] = 0;
    setTerms({ iGive, iGet: missing });
  };

  return (
    <>
      {withGoals && goals.length > 0 && (
        <div className="goals" role="group" aria-label="Ask for what you are missing">
          <span>Ask for what I need to get a</span>
          {goals.map(({ kind, missing }) => (
            <button key={kind} type="button" className="goal" onClick={() => aimFor(missing)}>
              {GOAL_NAMES[kind]}
            </button>
          ))}
        </div>
      )}
      <table className="trade-table">
        <thead>
          <tr>
            <th scope="col">Resource</th>
            <th scope="col">You give</th>
            <th scope="col">You get</th>
          </tr>
        </thead>
        <tbody>
          {RESOURCES.map((resource) => (
            <tr key={resource}>
              <th scope="row">
                <ResourceIcon resource={resource} size={26} />
                <span>
                  {RESOURCE_NAMES[resource]}
                  <small>have {hand[resource]}</small>
                </span>
              </th>
              <td>
                <Stepper
                  label={`${RESOURCE_NAMES[resource]} to give`}
                  value={terms.iGive[resource]}
                  max={hand[resource]}
                  onChange={(count) => change('iGive', resource, count)}
                />
              </td>
              <td>
                <Stepper
                  label={`${RESOURCE_NAMES[resource]} to get`}
                  value={terms.iGet[resource]}
                  max={mostAvailable[resource]}
                  onChange={(count) => change('iGet', resource, count)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <TradeOutcome hand={hand} terms={terms} />
      <div className="panel-foot">
        <ActionButton
          className="button button-primary button-wide"
          reason={whyNot(terms)}
          onClick={() => onSubmit(terms)}
        >
          {submitLabel}
        </ActionButton>
      </div>
    </>
  );
};
