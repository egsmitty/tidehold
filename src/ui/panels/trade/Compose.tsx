import type { ReactNode } from 'react';
import { countCards, emptyCounts } from '../../../engine/index.ts';
import { RESOURCES, type Action, type PlayerId } from '../../../engine/types.ts';
import { RESOURCE_NAMES } from '../../../shared/strings.ts';
import { ActionButton } from '../../components/ActionButton.tsx';
import { Choice } from '../../components/controls.tsx';
import { HUMAN } from '../../game/controller.ts';
import { cardsText, nameOf } from '../../text/describe.ts';
import { changesText, respond, type MyTerms } from '../terms.ts';
import type { PanelProps } from '../types.ts';
import { GetChoices, Goals, RateChoices } from './Choices.tsx';
import { pilesPerSide, type Way } from './draft.ts';
import { Mats } from './Mats.tsx';
import { Outcome } from './Outcome.tsx';
import { TradeWindow } from './TradeWindow.tsx';
import type { TradeDesk } from './useTradeDesk.ts';

interface DeskProps extends PanelProps {
  desk: TradeDesk;
}

const HAND_HINT = 'Click cards in your hand below to put them here.';

const summary = ({ iGive, iGet }: MyTerms): string =>
  countCards(iGive) === 0
    ? `Everyone hears that you want ${cardsText(iGet)}.`
    : `${cardsText(iGive)} for ${cardsText(iGet)}.`;

/** The line under the table: why the trade can't be made yet, or what it would bring. */
const Foot = ({
  desk,
  hand,
  changes,
  reason,
  submitLabel,
  onSubmit,
  children,
}: {
  desk: TradeDesk;
  hand: TradeDesk['draft']['iGive'];
  /** How a counter differs from the offer it answers. */
  changes?: string;
  reason: string | null;
  submitLabel: string;
  onSubmit: () => void;
  children?: ReactNode;
}) => (
  <footer className="trade-foot">
    <div className="trade-note" aria-live="polite">
      {reason ? (
        <p>{reason}</p>
      ) : (
        <>
          {changes ? (
            <p className="changes">{changes}</p>
          ) : (
            desk.draft.way !== 'supply' && <p>{summary(desk.draft)}</p>
          )}
          {desk.draft.way !== 'request' && <Outcome hand={hand} terms={desk.draft} />}
        </>
      )}
    </div>
    {children}
    <ActionButton className="button button-primary button-big" reason={reason} onClick={onSubmit}>
      {submitLabel}
    </ActionButton>
  </footer>
);

const WAYS: { value: Way; label: string }[] = [
  { value: 'offer', label: 'Offer to players' },
  { value: 'request', label: 'Ask who can help' },
  { value: 'supply', label: 'Trade with supply' },
];

const offer = ({ iGive, iGet }: MyTerms): Action => ({
  player: HUMAN,
  type: 'offerTrade',
  terms: { give: iGive, want: iGet },
});

/** Lays out a trade of your own, with the other players or with the supply. */
export const Compose = ({
  snapshot,
  controller,
  act,
  desk,
  onClose,
}: DeskProps & { onClose: () => void }) => {
  const { view } = snapshot;
  const { hand } = view.own;
  const { draft } = desk;
  const { way, iGive, iGet } = draft;
  const market = view.phase.kind === 'marketDay';
  const given = RESOURCES.find((resource) => iGive[resource] > 0);
  const wanted = RESOURCES.find((resource) => iGet[resource] > 0);

  const plan = (): { submitLabel: string; action: Action | null; hint: string } => {
    if (way === 'supply')
      return {
        submitLabel:
          given && wanted
            ? `Trade ${iGive[given]} ${RESOURCE_NAMES[given]} for 1 ${RESOURCE_NAMES[wanted]}`
            : 'Trade with the supply',
        action:
          given && wanted
            ? { player: HUMAN, type: 'supplyTrade', give: given, want: wanted }
            : null,
        hint: given ? 'Now click what you want.' : 'Choose what to give. It is paid all at once.',
      };
    if (way === 'request')
      return {
        submitLabel: 'Ask for prices',
        action: wanted ? offer({ iGive: emptyCounts(), iGet }) : null,
        hint: 'Click what you want. The others each name a price, and you choose.',
      };
    return {
      submitLabel: 'Offer to everyone',
      action: given && wanted ? offer(draft) : null,
      hint: wanted
        ? 'Now give something from your hand, or use “Ask who can help” to hear prices.'
        : market
          ? 'You may make one offer, or let the chance go.'
          : 'Lay out what you give and what you get.',
    };
  };
  const { submitLabel, action, hint } = plan();

  return (
    <TradeWindow
      title={market ? 'Market day' : 'Trade'}
      onClose={market ? undefined : onClose}
      tools={
        <Choice
          legend="How to trade"
          hideLegend
          className="trade-ways"
          value={way}
          options={market ? WAYS.filter(({ value }) => value !== 'supply') : WAYS}
          onChange={desk.changeWay}
        />
      }
    >
      <div className="trade-table">
        <Mats
          terms={draft}
          emptyGive={
            way === 'request'
              ? 'They name the price.'
              : way === 'supply'
                ? 'Click a rate, or a card in your hand.'
                : HAND_HINT
          }
          emptyGet="Click a card below to ask for it."
          onTakeBack={desk.takeBack}
          underGive={way === 'supply' && <RateChoices desk={desk} hand={hand} />}
          underGet={
            <>
              <GetChoices desk={desk} supply={view.supply} />
              {way !== 'supply' && <Goals desk={desk} hand={hand} />}
            </>
          }
        />
        <Foot
          desk={desk}
          hand={hand}
          reason={action ? controller.whyNot(action) : hint}
          submitLabel={submitLabel}
          onSubmit={() => act(action!)}
        >
          {market && (
            <button
              type="button"
              className="button button-big"
              onClick={() => act({ player: HUMAN, type: 'passMarket' })}
            >
              Make no offer
            </button>
          )}
        </Foot>
      </div>
    </TradeWindow>
  );
};

/** Changes someone's offer before sending it back. */
export const Counter = ({
  snapshot,
  controller,
  act,
  desk,
  original,
  offerer,
}: DeskProps & { original: MyTerms; offerer: PlayerId }) => {
  const { hand } = snapshot.view.own;
  const { draft } = desk;
  const changes = changesText(original, draft);
  const action = respond({ kind: 'counter', terms: { give: draft.iGet, want: draft.iGive } });
  const hint = changes ? null : 'Change the cards to make your own terms.';
  // Two places more than the offer needs, so that adding a card does not move the buttons.
  const slots = Math.max(
    Math.min(RESOURCES.length, pilesPerSide(original) + 2),
    pilesPerSide(draft),
  );
  return (
    <TradeWindow title={`Counter ${nameOf(offerer)}`} slots={slots}>
      <p className="original">
        {nameOf(offerer)} offered {cardsText(original.iGet)} for {cardsText(original.iGive)}.
      </p>
      <Mats
        terms={draft}
        emptyGive={HAND_HINT}
        emptyGet="Click a card below to ask for it."
        onTakeBack={desk.takeBack}
      />
      <GetChoices desk={desk} supply={snapshot.view.supply} />
      <Foot
        desk={desk}
        hand={hand}
        changes={changes}
        reason={hint ?? controller.whyNot(action)}
        submitLabel="Send counter"
        onSubmit={() => act(action)}
      >
        <button type="button" className="button button-big" onClick={desk.clear}>
          Back to the offer
        </button>
      </Foot>
    </TradeWindow>
  );
};
