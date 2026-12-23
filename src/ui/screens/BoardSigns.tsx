import type { DevCard, GameEvent, PlayerId } from '../../engine/types.ts';
import { DEV_CARD_NAMES } from '../../shared/strings.ts';
import { DevCardIcon, Emblem, PieceIcon } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';

/** Stays beside the board until Road Builder is finished, counting the free roads. */
export const RoadBuilderSign = ({
  road,
  of,
  picked,
  note,
}: {
  /** The free road being placed now: 1 or 2. */
  road: number;
  of: number;
  /** Spots chosen but not yet confirmed. */
  picked: number;
  note: string | null;
}) => (
  <div className="road-sign" aria-live="polite">
    <DevCardIcon card="roadBuilder" size={58} />
    <p>
      Free road{' '}
      <b>
        {Math.min(of, road + picked)} of {of}
      </b>
    </p>
    <div className="road-sign-steps" aria-hidden="true">
      {Array.from({ length: of }, (_, i) => (
        <span key={i} data-done={i < road - 1 + picked}>
          <PieceIcon kind="road" player={HUMAN} size={40} />
        </span>
      ))}
    </div>
    {note && <p className="road-sign-note">{note}</p>}
  </div>
);

const MOST_SHOWN = 2;

/** Cards the others played since your last turn. Each opens to be read. */
export const playedByOthers = (events: readonly GameEvent[]) => {
  const isMyTurn = (event: GameEvent) => event.type === 'turnStarted' && event.player === HUMAN;
  let since = events.findLastIndex(isMyTurn);
  // During your own turn the round that led up to it is still worth a look.
  if (!events.slice(since + 1).some((event) => event.type === 'turnStarted'))
    since = events.slice(0, Math.max(0, since)).findLastIndex(isMyTurn);
  return events
    .slice(since + 1)
    .flatMap((event) => (event.type === 'playedDevCard' && event.player !== HUMAN ? [event] : []));
};

export const PlayedCards = ({
  events,
  onInspect,
}: {
  events: readonly GameEvent[];
  onInspect: (card: DevCard, by: PlayerId) => void;
}) => (
  <ul className="played-list" aria-label="Cards played by others">
    {playedByOthers(events)
      .slice(-MOST_SHOWN)
      .map(({ card, player }, i) => (
        <li key={i}>
          <button type="button" onClick={() => onInspect(card, player)}>
            <Emblem player={player} size={24} />
            <span className="sr-only">{nameOf(player)} played</span> {DEV_CARD_NAMES[card]}
            <DevCardIcon card={card} size={28} />
          </button>
        </li>
      ))}
  </ul>
);
