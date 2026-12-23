import type { TradeReason } from '../../bots/index.ts';
import { LEVEL_NAMES } from '../../shared/strings.ts';
import { Emblem } from '../art/index.ts';
import { Panel } from '../components/Panel.tsx';
import type { BotMove, GameSnapshot, OpponentInfo, Suggestion } from '../game/controller.ts';
import { describeAction, nameOf } from '../text/describe.ts';

type Part = Suggestion['explanation'][number];

/** The bots' codes for why they traded or refused, in words. */
const TRADE_REASON_TEXT: Record<TradeReason, string> = {
  'trade:accept-unlocks-build': 'This trade makes it possible to build something.',
  'trade:accept-good-value': 'The cards coming in are worth more than the cards going out.',
  'trade:counter': 'The offer was close, but the price was not right.',
  'trade:decline-close-to-winning': 'The other player is too close to winning to be helped.',
  'trade:decline-supply-is-better': 'The supply gives a deal that is at least as good.',
  'trade:decline-helps-them-more': 'The trade would help the other player more.',
  'trade:decline-not-interested': 'The trade does not help, or the cards are not there to give.',
  'trade:offer-for-settlement': 'The missing cards would pay for a settlement.',
  'trade:offer-for-road': 'The missing cards would pay for a road.',
  'trade:offer-for-city': 'The missing cards would pay for a city.',
  'trade:offer-for-card': 'The missing cards would pay for a development card.',
  'trade:complete-best-partner': 'This was the best of the answers.',
  'trade:cancel-no-good-answer': 'None of the answers was good enough.',
};
const isTradeReason = (label: string): label is TradeReason => label in TRADE_REASON_TEXT;

/** The bots explain a trade with the reason first and then its worth to each side. */
const splitTrade = (parts: Part[]) => {
  const [first, mine, theirs, ...position] = parts;
  return first && mine && theirs && isTradeReason(first.label)
    ? { reason: TRADE_REASON_TEXT[first.label], worth: [mine.value, theirs.value], position }
    : { reason: null, worth: null, position: parts };
};

const signed = (value: number): string => {
  const size = Math.abs(value).toFixed(1);
  if (size === '0.0') return '0';
  return `${value > 0 ? '+' : '−'}${size}`;
};

/** Bars to the right help the player, bars to the left count against them. */
const ScoreParts = ({ parts, largest }: { parts: Part[]; largest: number }) => (
  <ul className="score-parts">
    {parts.map((part) => (
      <li key={part.label}>
        <span>{part.label}</span>
        <span className="score-value">{signed(part.value)}</span>
        <span className="score-track" aria-hidden="true">
          <span
            className={part.value < 0 ? 'score-bar is-negative' : 'score-bar'}
            style={{ width: `${(Math.abs(part.value) / largest) * 50}%` }}
          />
        </span>
      </li>
    ))}
  </ul>
);

/** Enough to see what matters. The rest is there for the curious. */
const MAIN_PARTS = 5;

const Reasoning = ({ explanation, mine }: { explanation: Part[]; mine: boolean }) => {
  const { reason, worth, position } = splitTrade(explanation);
  const largest = Math.max(...position.map((part) => Math.abs(part.value)), 0.001);
  const rest = position.slice(MAIN_PARTS);
  return (
    <div className="reasoning">
      {reason && <p className="trade-reason">{reason}</p>}
      {worth && (
        <dl className="trade-worth">
          <div>
            <dt>{mine ? 'Worth to you' : 'Worth to them'}</dt>
            <dd>{signed(worth[0]!)}</dd>
          </div>
          <div>
            <dt>To the other side</dt>
            <dd>{signed(worth[1]!)}</dd>
          </div>
        </dl>
      )}
      {position.length > 0 && (
        <>
          <p className="note">
            How {mine ? 'your' : 'their'} position scores after this move. Plus helps, minus hurts.
          </p>
          <ScoreParts parts={position.slice(0, MAIN_PARTS)} largest={largest} />
          {rest.length > 0 && (
            <details>
              <summary>
                {rest.length} smaller {rest.length === 1 ? 'part' : 'parts'}
              </summary>
              <ScoreParts parts={rest} largest={largest} />
            </details>
          )}
        </>
      )}
    </div>
  );
};

export const SuggestionPanel = ({
  suggestion,
  board,
  onPlay,
  onClose,
}: {
  suggestion: Suggestion;
  board: GameSnapshot['view']['board'];
  onPlay: () => void;
  onClose: () => void;
}) => (
  <Panel title="Suggested move" onClose={onClose}>
    <p className="suggested">{describeAction(suggestion.action, board)}</p>
    {suggestion.explanation.length > 0 && (
      <details>
        <summary>Why this move</summary>
        <Reasoning explanation={suggestion.explanation} mine />
      </details>
    )}
    <div className="choice-foot">
      <button
        type="button"
        className="button button-primary button-big button-wide"
        onClick={onPlay}
      >
        Play this move
      </button>
    </div>
  </Panel>
);

const StudyMove = ({
  move,
  opponent,
  board,
}: {
  move: BotMove;
  opponent: OpponentInfo;
  board: GameSnapshot['view']['board'];
}) => (
  <details className="study-move">
    <summary>
      <Emblem player={move.player} size={30} />
      <span>
        <b>{nameOf(move.player)}</b> <small>{LEVEL_NAMES[opponent.level]}</small>
        <span className="study-action">{describeAction(move.action, board)}</span>
      </span>
    </summary>
    <Reasoning explanation={move.explanation} mine={false} />
  </details>
);

export const StudyPanel = ({ snapshot }: { snapshot: GameSnapshot }) => {
  const { lastMoves, opponents, view } = snapshot;
  const moves = lastMoves.filter((move) => move !== null);
  return (
    <section className="study" aria-label="Study mode, contains spoilers">
      <header>
        <h2>Study mode</h2>
        <p className="spoiler">
          <b>Spoiler</b> This can give away the cards opponents hold.
        </p>
      </header>
      {moves.length === 0 ? (
        <p>The thinking behind each opponent&apos;s last move will appear here.</p>
      ) : (
        moves.map((move) => (
          <StudyMove
            key={move.player}
            move={move}
            opponent={opponents[move.player]!}
            board={view.board}
          />
        ))
      )}
    </section>
  );
};
