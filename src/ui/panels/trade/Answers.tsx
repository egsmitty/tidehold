import { isOpenRequest } from '../../../engine/index.ts';
import type {
  Action,
  PlayerId,
  ResourceCounts,
  TradeResponse,
  TradeTerms,
} from '../../../engine/types.ts';
import { Emblem } from '../../art/index.ts';
import { ActionButton } from '../../components/ActionButton.tsx';
import { CardCounts } from '../../components/Cards.tsx';
import { HUMAN } from '../../game/controller.ts';
import { nameOf } from '../../text/describe.ts';
import { changesText, myView, remarkFor, shortageText, type MyTerms } from '../terms.ts';
import type { PanelProps } from '../types.ts';
import type { Side, Way } from './draft.ts';
import { Mats, SIDE_NAMES, SideArrow } from './Mats.tsx';
import { Outcome } from './Outcome.tsx';
import { TradeWindow } from './TradeWindow.tsx';

const MARKS = {
  accept: 'M3 9l4 4 8-9',
  decline: 'M4 4l10 10M14 4L4 14',
  counter: 'M3 6h11l-3-3M15 12H4l3 3',
  waiting: 'M3.5 9h.1M9 9h.1M14.5 9h.1',
};
type Status = keyof typeof MARKS;

const statusText = (status: Status, requested: boolean): string => {
  if (status === 'waiting') return 'is thinking';
  if (status === 'accept') return 'accepts';
  if (status === 'counter') return requested ? 'names a price' : 'has other terms';
  return 'declines';
};

const TermsLine = ({ side, cards }: { side: Side; cards: ResourceCounts }) => (
  <p className={`terms-line terms-${side}`}>
    <span>
      <SideArrow side={side} />
      <span aria-hidden="true">{side === 'iGive' ? 'Give' : 'Get'}</span>
      <span className="sr-only">{SIDE_NAMES[side]}</span>
    </span>
    <CardCounts cards={cards} size={22} />
  </p>
);

interface AnswersProps extends PanelProps {
  terms: TradeTerms;
  responses: readonly (TradeResponse | null)[];
  /** Takes the offer back and lays it out again. Absent when only one offer is allowed. */
  onReopen?: (terms: MyTerms, way?: Way) => void;
  /** Hurries the answers along. Present while somebody is still thinking. */
  onSkip?: () => void;
}

/** One opponent's place at the table, with their answer and one button to take it. */
const Answer = ({
  snapshot,
  controller,
  act,
  terms,
  player,
  response,
  onReopen,
}: Omit<AnswersProps, 'responses' | 'onSkip'> & {
  player: PlayerId;
  response: TradeResponse | null;
}) => {
  const requested = isOpenRequest(terms);
  const status = response?.kind ?? 'waiting';
  const theirs = response?.kind === 'counter' ? myView(response.terms, true) : null;
  const deal = theirs ?? myView(terms, true);
  const complete: Action = { player: HUMAN, type: 'completeTrade', partner: player };
  const open = status === 'accept' || status === 'counter';
  const whyNot = open ? controller.whyNot(complete) : null;
  const shortage = whyNot && shortageText(snapshot.view.own.hand, deal.iGive);
  const reason = shortage || whyNot;
  return (
    <li className={`answer answer-${status}`}>
      <header>
        <Emblem player={player} size={36} />
        <p>
          <b>{nameOf(player)}</b>
          <span className="answer-status">
            <svg viewBox="0 0 18 18" aria-hidden="true">
              <path d={MARKS[status]} />
            </svg>
            {statusText(status, requested)}
          </span>
        </p>
      </header>
      {response && !theirs && <q>{remarkFor(response, player, snapshot, terms)}</q>}
      {theirs && (
        <div className="answer-terms">
          <TermsLine side="iGive" cards={theirs.iGive} />
          <TermsLine side="iGet" cards={theirs.iGet} />
          {!requested && <p className="changes">{changesText(myView(terms, true), theirs)}</p>}
        </div>
      )}
      {reason && <p className="cannot-pay">{reason}</p>}
      {open && !reason && <Outcome hand={snapshot.view.own.hand} terms={deal} />}
      {shortage && requested && onReopen ? (
        <button
          type="button"
          className="button"
          onClick={() => onReopen(myView(terms, true), 'offer')}
        >
          Offer something else
        </button>
      ) : (
        open && (
          <ActionButton
            className="button button-primary"
            reason={reason}
            onClick={() => act(complete)}
          >
            <span>
              {status === 'accept' ? 'Trade' : requested ? 'Take this price' : 'Take these terms'}
              <span className="sr-only"> with {nameOf(player)}</span>
            </span>
          </ActionButton>
        )
      )}
    </li>
  );
};

/** Your own offer or request, with everyone's answers side by side as they come in. */
export const Answers = ({ responses, onReopen, onSkip, ...props }: AnswersProps) => {
  const { terms, act } = props;
  const mine = myView(terms, true);
  const requested = isOpenRequest(terms);
  const noun = requested ? 'request' : 'offer';
  const answers = responses.flatMap((response, player) =>
    player === HUMAN ? [] : [{ player, response }],
  );
  const refused = answers.every(({ response }) => response?.kind === 'decline');
  const waiting = answers.some(({ response }) => response === null);
  return (
    <TradeWindow title={`Your ${noun}`}>
      <Mats terms={mine} emptyGive="They name the price." low />
      <ul className="answers" aria-live="polite">
        {answers.map((answer) => (
          <Answer key={answer.player} {...props} {...answer} onReopen={onReopen} />
        ))}
      </ul>
      <footer className="trade-foot">
        {onSkip && (
          <button type="button" className="button button-big" onClick={onSkip}>
            Skip <kbd aria-hidden="true">Space</kbd>
          </button>
        )}
        <div className="trade-note" aria-live="polite">
          {refused && (
            <p>{requested ? 'Nobody names a price this time.' : 'Nobody wants this trade.'}</p>
          )}
          {!refused && !waiting && <p>Everyone has answered.</p>}
        </div>
        {onReopen && (
          <button type="button" className="button button-big" onClick={() => onReopen(mine)}>
            Change the {noun}
          </button>
        )}
        <button
          type="button"
          className="button button-big"
          onClick={() => act({ player: HUMAN, type: 'cancelTrade' })}
        >
          {refused ? 'Drop it' : 'Withdraw'}
        </button>
      </footer>
    </TradeWindow>
  );
};
