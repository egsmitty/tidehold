import type { Action, PlayerId, TradeResponse, TradeTerms } from '../../engine/types.ts';
import { Emblem } from '../art/index.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { CardCounts } from '../components/Cards.tsx';
import { Panel } from '../components/Panel.tsx';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';
import { heldByOthers } from './TradePanel.tsx';
import { changesText, myView, remarkFor, shortageText, type MyTerms } from './terms.ts';
import { TradeForm } from './TradeForm.tsx';
import { TradeOutcome } from './TradeOutcome.tsx';
import type { PanelProps } from './types.ts';

const TermsSummary = ({ iGive, iGet, small = false }: MyTerms & { small?: boolean }) => (
  <dl className={small ? 'terms terms-small' : 'terms'}>
    <div>
      <dt>You give</dt>
      <dd>
        <CardCounts cards={iGive} size={small ? 22 : 30} />
      </dd>
    </div>
    <div>
      <dt>You get</dt>
      <dd>
        <CardCounts cards={iGet} size={small ? 22 : 30} />
      </dd>
    </div>
  </dl>
);

interface OfferProps extends PanelProps {
  terms: TradeTerms;
}

export const respond = (response: TradeResponse): Action => ({
  player: HUMAN,
  type: 'respondTrade',
  response,
});

/** Someone else's offer, waiting for your answer. */
export const IncomingOffer = ({
  snapshot,
  controller,
  act,
  terms,
  offerer,
  countering,
  setCountering,
}: OfferProps & {
  offerer: PlayerId;
  countering: boolean;
  setCountering: (on: boolean) => void;
}) => {
  const mine = myView(terms, false);
  const whyNot = controller.whyNot(respond({ kind: 'accept' }));
  const missing = shortageText(snapshot.view.own.hand, mine.iGive);
  const counter = ({ iGive, iGet }: MyTerms) =>
    respond({ kind: 'counter', terms: { give: iGet, want: iGive } });

  return (
    <Panel
      title={countering ? `Counter ${nameOf(offerer)}` : `${nameOf(offerer)} offers a trade`}
      from={`player-${offerer}`}
    >
      {countering ? (
        <>
          <TradeForm
            hand={snapshot.view.own.hand}
            mostAvailable={heldByOthers(snapshot)}
            initial={mine}
            withGoals={false}
            submitLabel="Send counter"
            whyNot={(edited) => controller.whyNot(counter(edited))}
            onSubmit={(edited) => act(counter(edited))}
          />
          <button type="button" className="button button-wide" onClick={() => setCountering(false)}>
            Back to the offer
          </button>
        </>
      ) : (
        <>
          <TermsSummary {...mine} />
          {whyNot === null ? (
            <TradeOutcome hand={snapshot.view.own.hand} terms={mine} />
          ) : (
            <p className="cannot-pay">{missing ?? whyNot}</p>
          )}
          <div className="button-row offer-answers">
            <ActionButton
              className={whyNot === null ? 'button button-primary' : 'button'}
              shortcut="A"
              reason={whyNot === null ? null : (missing ?? whyNot)}
              onClick={() => act(respond({ kind: 'accept' }))}
            >
              Accept
            </ActionButton>
            <ActionButton
              className={whyNot === null ? 'button' : 'button button-primary'}
              shortcut="D"
              first={whyNot !== null}
              onClick={() => act(respond({ kind: 'decline' }))}
            >
              Decline
            </ActionButton>
            <ActionButton shortcut="C" onClick={() => setCountering(true)}>
              Counter
            </ActionButton>
          </div>
        </>
      )}
    </Panel>
  );
};

const ANSWER_ORDER = { accept: 0, counter: 1, decline: 2 };

const answerText = (response: TradeResponse | null): string => {
  if (!response) return 'is thinking';
  if (response.kind === 'accept') return 'accepts';
  return response.kind === 'decline' ? 'declines' : 'wants other terms';
};

/** Your own offer, with everyone's answers as they come in. */
export const MyOffer = ({
  snapshot,
  controller,
  act,
  terms,
  responses,
  onChangeOffer,
}: OfferProps & {
  responses: (TradeResponse | null)[];
  /** Takes the offer back and reopens it for editing. Absent when only one offer is allowed. */
  onChangeOffer?: (terms: MyTerms) => void;
}) => {
  const original = myView(terms, true);
  const answers = responses.flatMap((response, player) =>
    player === HUMAN ? [] : [{ player, response }],
  );
  // Once everyone has answered, the useful answers go first. Earlier, moving them could cause a
  // click on the wrong one.
  if (answers.every(({ response }) => response !== null))
    answers.sort((a, b) => ANSWER_ORDER[a.response!.kind] - ANSWER_ORDER[b.response!.kind]);
  const declined = answers.every(({ response }) => response?.kind === 'decline');

  return (
    <Panel title="Your offer">
      <TermsSummary {...original} />
      <ul className="answers" aria-live="polite">
        {answers.map(({ player, response }) => {
          const complete: Action = { player: HUMAN, type: 'completeTrade', partner: player };
          const counter = response?.kind === 'counter' ? myView(response.terms, true) : null;
          return (
            <li key={player} className={`answer answer-${response?.kind ?? 'waiting'}`}>
              <Emblem player={player} size={30} />
              <div className="answer-words">
                <p>
                  <b>{nameOf(player)}</b> {answerText(response)}
                </p>
                {response && (
                  <q>
                    {remarkFor(
                      response,
                      player,
                      snapshot.opponents[player]!.personality,
                      terms,
                      snapshot.view,
                    )}
                  </q>
                )}
              </div>
              {counter && (
                <div className="counter-terms">
                  <TermsSummary {...counter} small />
                  <p className="changes">{changesText(original, counter)}</p>
                </div>
              )}
              {response && response.kind !== 'decline' && (
                <ActionButton
                  className="button button-primary button-small"
                  label={`Trade with ${nameOf(player)}`}
                  reason={controller.whyNot(complete)}
                  onClick={() => act(complete)}
                >
                  {counter ? 'Take these terms' : `Trade with ${nameOf(player)}`}
                </ActionButton>
              )}
            </li>
          );
        })}
      </ul>
      {declined && <p>Nobody wants this trade.</p>}
      <div className="button-row panel-foot">
        {onChangeOffer && (
          <button type="button" className="button" onClick={() => onChangeOffer(original)}>
            Change the offer
          </button>
        )}
        <button
          type="button"
          className="button"
          onClick={() => act({ player: HUMAN, type: 'cancelTrade' })}
        >
          {declined ? 'Drop it' : 'Withdraw'}
        </button>
      </div>
    </Panel>
  );
};
