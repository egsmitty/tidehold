import type { GameController, GameSnapshot } from '../game/controller.ts';

/** One large way in to everything that isn't part of the turn. */
export const MenuButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="menu-button" onClick={onClick}>
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M3 5.5h18M3 12h18M3 18.5h18" />
    </svg>
    Menu
  </button>
);

/** Turns the coach on. Once it is on, its panel has the button to turn it off. */
export const CoachButton = ({ onClick }: { onClick: () => void }) => (
  <button type="button" className="coach-button" onClick={onClick}>
    Coach
  </button>
);

/** Things that went wrong and that the player should know about. */
export const Notices = ({
  snapshot,
  controller,
}: {
  snapshot: GameSnapshot;
  controller: GameController;
}) => (
  <>
    {snapshot.problems.length > 0 && (
      <div className="notice" role="alert">
        <p>{snapshot.problems[snapshot.problems.length - 1]}</p>
        <p>You can copy a bug report from the menu.</p>
        <button
          type="button"
          className="button button-small"
          onClick={() => controller.clearProblems()}
        >
          Dismiss
        </button>
      </div>
    )}
    {snapshot.saveStatus !== 'saved' && (
      <p className="notice" role="alert">
        {snapshot.saveStatus === 'failed'
          ? 'This browser is not letting the game save.'
          : 'A game was opened in another tab, so this one is no longer saved.'}{' '}
        Export the replay from the menu to keep it.
      </p>
    )}
  </>
);
