import type { PlayerId } from '../../engine/types.ts';
import { Emblem } from '../art/index.ts';
import { Panel } from '../components/Panel.tsx';
import type { GameSnapshot, Suggestion } from '../game/controller.ts';
import { describeAction, nameOf } from '../text/describe.ts';

/** Bars to the right help the move, bars to the left count against it. */
const ScoreBreakdown = ({ parts }: { parts: Suggestion['explanation'] }) => {
  const largest = Math.max(...parts.map((part) => Math.abs(part.value)), 0.001);
  return (
    <ul className="score-parts">
      {parts.map((part) => (
        <li key={part.label}>
          <span>{part.label}</span>
          <span className="score-track" aria-hidden="true">
            <span
              className={part.value < 0 ? 'score-bar is-negative' : 'score-bar'}
              style={{ width: `${(Math.abs(part.value) / largest) * 50}%` }}
            />
          </span>
          <span className="score-value">
            {part.value > 0 ? '+' : ''}
            {part.value.toFixed(Math.abs(part.value) < 10 ? 2 : 0)}
          </span>
        </li>
      ))}
    </ul>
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
    <p className="suggested">{describeAction(suggestion.action, board)}.</p>
    {suggestion.explanation.length > 0 && (
      <details>
        <summary>Why this move</summary>
        <ScoreBreakdown parts={suggestion.explanation} />
      </details>
    )}
    <button type="button" className="button button-primary button-wide" onClick={onPlay}>
      Play this move
    </button>
  </Panel>
);

export const StudyPanel = ({ snapshot }: { snapshot: GameSnapshot }) => {
  const moves = snapshot.lastMoves.flatMap((move) => (move ? [move] : []));
  const levelOf = (player: PlayerId) => snapshot.opponents[player]!.level;
  return (
    <section className="study" aria-label="Study mode, contains spoilers">
      <header>
        <h2>Study mode</h2>
        <p className="spoiler">Spoiler: this can give away the cards opponents hold.</p>
      </header>
      {moves.length === 0 ? (
        <p>The thinking behind each opponent&apos;s last move will appear here.</p>
      ) : (
        moves.map((move) => (
          <details key={move.player}>
            <summary>
              <Emblem player={move.player} size={22} />
              <span>
                <b>{nameOf(move.player)}</b>, {levelOf(move.player)}:{' '}
                {describeAction(move.action, snapshot.view.board).toLowerCase()}
              </span>
            </summary>
            <ScoreBreakdown parts={move.explanation} />
          </details>
        ))
      )}
    </section>
  );
};
