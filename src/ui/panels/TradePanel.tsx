import { useState } from 'react';
import { SUPPLY_PER_RESOURCE, supplyRates } from '../../engine/index.ts';
import { RESOURCES, type Action, type Resource, type ResourceCounts } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { ResourceIcon } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { Choice } from '../components/controls.tsx';
import { Panel } from '../components/Panel.tsx';
import { HUMAN } from '../game/controller.ts';
import type { PanelProps } from './types.ts';
import type { MyTerms } from './terms.ts';
import { TradeForm } from './TradeForm.tsx';

/** Every card that is not in the supply or your own hand could be in someone else's. */
export const heldByOthers = ({ view }: PanelProps['snapshot']): ResourceCounts =>
  Object.fromEntries(
    RESOURCES.map((r) => [r, SUPPLY_PER_RESOURCE - view.supply[r] - view.own.hand[r]]),
  ) as ResourceCounts;

const SupplyTrade = ({ snapshot, controller, act }: PanelProps) => {
  const { view, legal } = snapshot;
  const rates = supplyRates(view, HUMAN);
  const [give, setGive] = useState<Resource | null>(null);
  const [want, setWant] = useState<Resource | null>(null);
  const trades = legal.filter((action) => action.type === 'supplyTrade');

  /** The engine's own reason why this resource can't be given for anything. */
  const giveReason = (resource: Resource): string | null => {
    if (trades.some((trade) => trade.give === resource)) return null;
    const other = RESOURCES.find((r) => r !== resource)!;
    return controller.whyNot({ player: HUMAN, type: 'supplyTrade', give: resource, want: other });
  };
  const action: Action | null =
    give && want ? { player: HUMAN, type: 'supplyTrade', give, want } : null;

  return (
    <>
      <h3>You give</h3>
      <div className="pick-row">
        {RESOURCES.map((resource) => (
          <ActionButton
            key={resource}
            className="pick"
            label={`Give ${rates[resource]} ${RESOURCE_NAMES[resource]}`}
            pressed={give === resource}
            reason={giveReason(resource)}
            onClick={() => {
              setGive(resource);
              if (want === resource) setWant(null);
            }}
          >
            <ResourceIcon resource={resource} size={34} />
            <b>{rates[resource]}</b>
            <span>{RESOURCE_NAMES[resource]}</span>
          </ActionButton>
        ))}
      </div>
      <h3>You get</h3>
      <div className="pick-row">
        {RESOURCES.map((resource) => (
          <ActionButton
            key={resource}
            className="pick"
            label={`Get 1 ${RESOURCE_NAMES[resource]}`}
            pressed={want === resource}
            reason={
              give
                ? controller.whyNot({ player: HUMAN, type: 'supplyTrade', give, want: resource })
                : 'Choose what to give first.'
            }
            onClick={() => setWant(resource)}
          >
            <ResourceIcon resource={resource} size={34} />
            <b>1</b>
            <span>{RESOURCE_NAMES[resource]}</span>
          </ActionButton>
        ))}
      </div>
      <ActionButton
        className="button button-primary button-wide"
        reason={action ? controller.whyNot(action) : 'Choose what to give and what to get.'}
        onClick={() => act(action!)}
      >
        {give && want
          ? `Trade ${rates[give]} ${RESOURCE_NAMES[give]} for 1 ${RESOURCE_NAMES[want]}`
          : 'Trade with the supply'}
      </ActionButton>
    </>
  );
};

/** Starts a trade with the other players or with the supply. */
export const TradePanel = (
  props: PanelProps & {
    /** An earlier offer to start from. */
    initial?: MyTerms;
    onClose?: () => void;
  },
) => {
  const { snapshot, controller, act, initial, onClose } = props;
  const { view } = snapshot;
  const market = view.phase.kind === 'marketDay';
  const [partner, setPartner] = useState<'players' | 'supply'>('players');

  const offer = ({ iGive, iGet }: MyTerms): Action => ({
    player: HUMAN,
    type: 'offerTrade',
    terms: { give: iGive, want: iGet },
  });

  return (
    <Panel title={market ? 'Market day' : 'Trade'} onClose={onClose}>
      {market ? (
        <p>You may make one offer to the whole table, or let the chance go.</p>
      ) : (
        <Choice
          legend="Trade with"
          hideLegend
          value={partner}
          options={[
            { value: 'players', label: 'With players' },
            { value: 'supply', label: 'With the supply' },
          ]}
          onChange={setPartner}
        />
      )}
      {market || partner === 'players' ? (
        <TradeForm
          hand={view.own.hand}
          mostAvailable={heldByOthers(snapshot)}
          initial={initial}
          submitLabel="Offer to everyone"
          whyNot={(terms) => controller.whyNot(offer(terms))}
          onSubmit={(terms) => act(offer(terms))}
        />
      ) : (
        <SupplyTrade {...props} />
      )}
      {market && (
        <button
          type="button"
          className="button button-wide"
          onClick={() => act({ player: HUMAN, type: 'passMarket' })}
        >
          Make no offer
        </button>
      )}
    </Panel>
  );
};
