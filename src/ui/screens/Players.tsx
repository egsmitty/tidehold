import { memo, useId } from 'react';
import { countCards } from '../../engine/index.ts';
import { RESOURCES } from '../../engine/types.ts';
import { PERSONALITIES } from '../../bots/personalities.ts';
import { LEVEL_NAMES, RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, CardBack, DevCardIcon, Emblem, PieceIcon, ResourceIcon } from '../art/index.ts';
import type { PlayerId, PlayerView } from '../../engine/types.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import type { Seat } from '../online/protocol.ts';
import { Count, Tally } from '../motion/Tally.tsx';
import { nameOf } from '../text/describe.ts';

interface PlayersProps {
  snapshot: GameSnapshot;
  /** The view as it should look at this moment of an animation. */
  view: PlayerView;
  /** Whose turn to mark; null before the first and after the last. */
  turnOf: PlayerId | null;
  /** The turn marker is on its way to whoever is active. */
  turnMoving: boolean;
  tempo: number;
}

const HAND_LIMIT = 7;
const MOST_BACKS = 3;

/** Face-down cards in a small fan; a faded one when there are none. */
const Fan = ({ count, of }: { count: number; of: 'resource' | 'devCard' }) => (
  <span className="mini-fan" data-empty={count === 0} aria-hidden="true">
    {Array.from({ length: Math.min(Math.max(count, 1), MOST_BACKS) }, (_, i) => (
      <CardBack key={i} of={of} size={26} />
    ))}
  </span>
);

const plural = (count: number, one: string, many = `${one}s`) =>
  `${count} ${count === 1 ? one : many}`;

/** What a player holds, in short words. The full names appear on hover and on focus. */
const Holdings = ({
  id,
  player,
  view,
}: {
  id: PlayerId;
  player: PlayerView['players'][number];
  view: PlayerView;
}) => {
  const tipId = useId();
  const { handCount, devCount, roadLength } = player;
  const knights = player.playedDevCards.knight;
  const longestRoad = view.longestRoad === id;
  const largestArmy = view.largestArmy === id;
  const tooMany = handCount > HAND_LIMIT;
  return (
    <div className="holdings tip-anchor" role="group" tabIndex={0} aria-describedby={tipId}>
      <ul>
        <li className={tooMany ? 'is-over' : undefined}>
          <Fan count={handCount} of="resource" />
          <span>
            <Count value={handCount} /> <i>{handCount === 1 ? 'card' : 'cards'}</i>
          </span>
        </li>
        <li>
          <Fan count={devCount} of="devCard" />
          <span>
            <Count value={devCount} /> <i>dev</i>
          </span>
        </li>
        <li className={largestArmy ? 'has-award' : undefined}>
          {largestArmy ? (
            <AwardIcon award="largestArmy" size={26} />
          ) : (
            <DevCardIcon card="knight" size={26} />
          )}
          <span>
            <b>{knights}</b> <i>{knights === 1 ? 'knight' : 'knights'}</i>
          </span>
        </li>
        <li className={longestRoad ? 'has-award' : undefined}>
          {longestRoad ? (
            <AwardIcon award="longestRoad" size={26} />
          ) : (
            <PieceIcon kind="road" player={id} size={26} />
          )}
          <span>
            <i>road</i> <b>{roadLength}</b>
          </span>
        </li>
      </ul>
      <span role="tooltip" id={tipId} className="tip">
        <span>
          {plural(handCount, 'resource card')}
          {tooMany && `, over the limit of ${HAND_LIMIT} when a 7 is rolled`}
        </span>
        <span>{plural(devCount, 'unplayed development card')}</span>
        <span>
          {plural(knights, 'Knight')} played{largestArmy && ': holds Largest Army, 2 points'}
        </span>
        <span>
          Longest road: {plural(roadLength, 'piece')}
          {longestRoad && '. Holds Longest Road, 2 points'}
        </span>
      </span>
    </div>
  );
};

const PersonStatus = ({ seat, isHost }: { seat: Seat; isHost: boolean }) =>
  seat.kind === 'person' && !seat.here ? (
    <p className="is-away">Disconnected</p>
  ) : (
    <p>{isHost ? 'Host' : 'Online'}</p>
  );

/** Everyone at the table, you first, with what the others can see too. Whose turn it is stands out. */
export const Players = memo(({ snapshot, view, turnOf, turnMoving, tempo }: PlayersProps) => {
  const { opponents, online } = snapshot;
  // The table's seating: after you comes the player on your left.
  return (
    <section className="players" aria-label="Players">
      <h2 className="players-title">Players</h2>
      {view.players.map((player, id) => {
        const info = opponents[id];
        const you = id === HUMAN;
        const active = turnOf === id;
        // Your own points include the cards that only you know of.
        const points = you ? view.own.totalPoints : player.visiblePoints;
        return (
          <article
            key={id}
            className={`player-panel${you ? ' is-you' : ''}${active ? ' is-active' : ''}`}
            data-anchor={`player-${id}`}
          >
            <header>
              <Emblem player={id} size={44} />
              <div className="player-name">
                <h3>{nameOf(id)}</h3>
                {info ? (
                  <p title={PERSONALITIES[info.personality].blurb}>
                    {LEVEL_NAMES[info.level]}, {PERSONALITIES[info.personality].name.toLowerCase()}
                  </p>
                ) : online && !you ? (
                  <PersonStatus seat={online.seats[id]!} isHost={id === online.host} />
                ) : (
                  <p>First to {view.config.targetPoints} wins</p>
                )}
              </div>
              <p className="points">
                <Tally value={points} tempo={tempo} />
                <span>{points === 1 ? 'point' : 'points'}</span>
              </p>
            </header>
            <Holdings id={id} player={player} view={view} />
            <p className="turn-flag" data-anchor={`turn-${id}`} data-on={active && !turnMoving}>
              {active && (you ? 'Your turn' : 'Playing now')}
            </p>
          </article>
        );
      })}
      <div className="supply" data-anchor="supply">
        <h2>Supply</h2>
        <ul>
          {RESOURCES.map((resource) => (
            <li key={resource} title={RESOURCE_NAMES[resource]}>
              <ResourceIcon resource={resource} size={40} />
              <span className="sr-only">{RESOURCE_NAMES[resource]}</span>
              <b>{view.supply[resource]}</b>
            </li>
          ))}
          <li title="Development cards left" data-anchor="deck">
            <CardBack of="devCard" size={40} />
            <span className="sr-only">Development cards left</span>
            <b>{view.deckSize}</b>
          </li>
        </ul>
        <span className="sr-only">{countCards(view.supply)} cards in all</span>
      </div>
    </section>
  );
});
Players.displayName = 'Players';
