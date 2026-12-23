import { memo } from 'react';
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
              <Emblem player={id} size={38} />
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
            <dl className="opponent-stats">
              <div title="Resource cards">
                <dt>
                  <CardBack size={22} />
                  <span className="sr-only">Resource cards</span>
                </dt>
                <dd>
                  <Count value={player.handCount} />
                </dd>
              </div>
              <div title="Development cards">
                <dt>
                  <span className="dev-back">
                    <CardBack size={22} />
                  </span>
                  <span className="sr-only">Development cards</span>
                </dt>
                <dd>
                  <Count value={player.devCount} />
                </dd>
              </div>
              <div title="Knights played">
                <dt>
                  <DevCardIcon card="knight" size={22} />
                  <span className="sr-only">Knights played</span>
                </dt>
                <dd>{player.playedDevCards.knight}</dd>
              </div>
              <div title="Longest road length">
                <dt>
                  <PieceIcon kind="road" player={id} size={22} />
                  <span className="sr-only">Longest road length</span>
                </dt>
                <dd>{player.roadLength}</dd>
              </div>
            </dl>
            {(view.longestRoad === id || view.largestArmy === id) && (
              <p className="awards">
                {view.longestRoad === id && (
                  <span>
                    <AwardIcon award="longestRoad" size={20} /> Longest Road
                  </span>
                )}
                {view.largestArmy === id && (
                  <span>
                    <AwardIcon award="largestArmy" size={20} /> Largest Army
                  </span>
                )}
              </p>
            )}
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
              <ResourceIcon resource={resource} size={22} />
              <span className="sr-only">{RESOURCE_NAMES[resource]}</span>
              {view.supply[resource]}
            </li>
          ))}
          <li title="Development cards left" data-anchor="deck">
            <span className="dev-back">
              <CardBack size={22} />
            </span>
            <span className="sr-only">Development cards left</span>
            {view.deckSize}
          </li>
        </ul>
        <span className="sr-only">{countCards(view.supply)} cards in all</span>
      </div>
    </section>
  );
});
Opponents.displayName = 'Opponents';
