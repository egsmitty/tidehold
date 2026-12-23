import type { PlayerId } from '../../../engine/types.ts';
import { Emblem } from '../../art/index.ts';
import { ActionButton } from '../../components/ActionButton.tsx';
import { nameOf } from '../../text/describe.ts';
import { OFFER_REMARKS, respond, shortageText, type MyTerms } from '../terms.ts';
import type { PanelProps } from '../types.ts';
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
  const { personality } = snapshot.opponents[offerer]!;
  return (
    <TradeWindow
      title={`${nameOf(offerer)} offers a trade`}
      mark={<Emblem player={offerer} size={38} />}
      tools={<q>{OFFER_REMARKS[personality]}</q>}
      from={`player-${offerer}`}
    >
      <Mats terms={terms} payer={hand} />
      <footer className="trade-foot">
        <div className="trade-note">
          {reason ? <p className="cannot-pay">{reason}</p> : <Outcome hand={hand} terms={terms} />}
        </div>
        <div className="answer-buttons">
          <ActionButton
            className={reason ? 'button button-big' : 'button button-big button-primary'}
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
