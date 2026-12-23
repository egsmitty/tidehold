import { myView, type MyTerms } from '../terms.ts';
import type { PanelProps } from '../types.ts';
import { Answers } from './Answers.tsx';
import { Compose, Counter } from './Compose.tsx';
import { Incoming } from './Incoming.tsx';
import type { Way } from './draft.ts';
import type { TradeDesk } from './useTradeDesk.ts';

interface TradeTableProps extends PanelProps {
  desk: TradeDesk;
  onClose: () => void;
  /** Takes your offer back and lays its cards out again. */
  onReopen: (terms: MyTerms, way?: Way) => void;
  /** Hurries the answers to your offer along. Absent when there is nothing to wait for. */
  onSkip?: () => void;
}

/** The trade window for this moment of the game, or nothing. */
export const TradeTable = ({ desk, onClose, onReopen, onSkip, ...props }: TradeTableProps) => {
  const { phase } = props.snapshot.view;
  if (desk.stage === 'compose') return <Compose {...props} desk={desk} onClose={onClose} />;
  if (phase.kind !== 'tradePending' || desk.stage === null) return null;
  const { terms, offerer, responses, marketQueue } = phase;
  if (desk.stage === 'answers')
    return (
      <Answers
        {...props}
        terms={terms}
        responses={responses}
        onReopen={marketQueue === null ? onReopen : undefined}
        onSkip={onSkip}
      />
    );
  const theirs = myView(terms, false);
  if (desk.countering)
    return <Counter {...props} desk={desk} original={theirs} offerer={offerer} />;
  // One bot may make two offers in a row. The key hands over each as a new one.
  const offerId = props.snapshot.events.findLastIndex((event) => event.type === 'tradeOffered');
  return (
    <Incoming key={offerId} {...props} terms={theirs} offerer={offerer} onCounter={desk.counter} />
  );
};
