import type { PlayerId } from '../../../engine/types.ts';
import { Emblem } from '../../art/index.ts';
import { ActionButton } from '../../components/ActionButton.tsx';
import { nameOf } from '../../text/describe.ts';
import { OFFER_REMARKS, outcomeOf, respond, shortageText, type MyTerms } from '../terms.ts';
import type { PanelProps } from '../types.ts';
import { pilesPerSide } from './draft.ts';
import { Mats } from './Mats.tsx';
import { Outcome } from './Outcome.tsx';
import { TradeWindow } from './TradeWindow.tsx';

/** Someone else's offer, waiting for your answer. */
export const Incoming = ({
  snapshot,
  controller,
  act,
  terms,
  offerer,
  onCounter,
}: PanelProps & { terms: MyTerms; offerer: PlayerId; onCounter: () => void }) => {
  const { hand } = snapshot.view.own;
  const whyNot = controller.whyNot(respond({ kind: 'accept' }));
  const reason = whyNot && (shortageText(hand, terms.iGive) ?? whyNot);
  // A trade that costs you a building gets no push: then all three answers look the same.
  const advisable = !reason && outcomeOf(hand, terms).lost.length === 0;
  const { personality } = snapshot.opponents[offerer]!;
  return (
    <TradeWindow
      title={`${nameOf(offerer)} offers a trade`}
      slots={pilesPerSide(terms)}
      mark={<Emblem player={offerer} size={38} />}
      from={`player-${offerer}`}
    >
      <q>{OFFER_REMARKS[personality]}</q>
      <Mats terms={terms} payer={hand} />
      <footer className="trade-foot">
        <div className="trade-note">
          {reason ? <p className="cannot-pay">{reason}</p> : <Outcome hand={hand} terms={terms} />}
        </div>
        <div className="answer-buttons">
          <ActionButton
            className={advisable ? 'button button-big button-primary' : 'button button-big'}
            shortcut="A"
            reason={reason}
            onClick={() => act(respond({ kind: 'accept' }))}
          >
            Accept
          </ActionButton>
          <ActionButton className="button button-big" shortcut="C" onClick={onCounter}>
            Counter
          </ActionButton>
          <ActionButton
            className={reason ? 'button button-big button-primary' : 'button button-big'}
            shortcut="D"
            first={reason !== null}
            onClick={() => act(respond({ kind: 'decline' }))}
          >
            Decline
          </ActionButton>
        </div>
      </footer>
    </TradeWindow>
  );
};
