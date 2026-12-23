import { memo, useId } from 'react';
import { countCards } from '../../engine/index.ts';
import { RESOURCES } from '../../engine/types.ts';
import { PERSONALITIES } from '../../bots/personalities.ts';
import { LEVEL_NAMES, RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, CardBack, DevCardIcon, Emblem, PieceIcon, ResourceIcon } from '../art/index.ts';
import type { PlayerId, PlayerView } from '../../engine/types.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { Count, Tally } from '../motion/Tally.tsx';
import { nameOf } from '../text/describe.ts';

interface OpponentsProps {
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

/** What an opponent holds, in short words. The full names appear on hover and on focus. */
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

/** What everyone at the table can see about each opponent. */
export const Opponents = memo(({ snapshot, view, turnOf, turnMoving, tempo }: OpponentsProps) => {
  const { opponents } = snapshot;
  // The table's seating, starting from the player on your left.
  return (
    <section className="opponents" aria-label="Opponents">
      {view.players.map((player, id) => {
        const info = opponents[id];
        if (id === HUMAN || !info) return null;
        const active = turnOf === id;
        return (
          <article
            key={id}
            className={active ? 'opponent is-active' : 'opponent'}
            data-anchor={`player-${id}`}
          >
            <header>
              <Emblem player={id} size={44} />
              <div className="opponent-name">
                <h2>{nameOf(id)}</h2>
                <p title={PERSONALITIES[info.personality].blurb}>
                  {LEVEL_NAMES[info.level]}, {PERSONALITIES[info.personality].name.toLowerCase()}
                </p>
              </div>
              <p className="points">
                <Tally value={player.visiblePoints} tempo={tempo} />
                <span>{player.visiblePoints === 1 ? 'point' : 'points'}</span>
              </p>
            </header>
            <Holdings id={id} player={player} view={view} />
            <p className="turn-flag" data-anchor={`turn-${id}`} data-on={active && !turnMoving}>
              {active && 'Playing now'}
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
Opponents.displayName = 'Opponents';
