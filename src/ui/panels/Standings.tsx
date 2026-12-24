import { memo } from 'react';
import { visiblePoints } from '../../engine/index.ts';
import type { PlayerId, PlayerView } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { AwardIcon, DevCardIcon, Emblem, PieceIcon } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { Tally } from '../motion/Tally.tsx';
import { nameOf } from '../text/describe.ts';

const PIECES = {
  settlement: { name: 'Settlement', worth: 1 },
  city: { name: 'City', worth: 2 },
  longestRoad: { name: 'Longest Road', worth: 2 },
  largestArmy: { name: 'Largest Army', worth: 2 },
  card: { name: 'Victory Point card', worth: 1 },
} as const;
type Piece = keyof typeof PIECES;

const PieceArt = ({ piece, player, size }: { piece: Piece; player: PlayerId; size: number }) =>
  piece === 'card' ? (
    <DevCardIcon card="victoryPoint" size={size} />
  ) : piece === 'settlement' || piece === 'city' ? (
    <PieceIcon kind={piece} player={player} size={size} />
  ) : (
    <AwardIcon award={piece} size={size} />
  );

const repeat = (piece: Piece, count: number): Piece[] => Array.from({ length: count }, () => piece);

/** Everything a player has points for, as far as you may know. */
const piecesOf = (view: PlayerView, player: PlayerId): Piece[] => {
  const { settlements, cities, longestRoad, largestArmy } = visiblePoints(view, player);
  return [
    ...repeat('settlement', settlements),
    ...repeat('city', cities / PIECES.city.worth),
    ...repeat('longestRoad', longestRoad ? 1 : 0),
    ...repeat('largestArmy', largestArmy ? 1 : 0),
    ...repeat('card', player === HUMAN ? view.own.devCards.victoryPoint : 0),
  ];
};

const holder = (player: PlayerId | null, task: string) =>
  player === null ? task : player === HUMAN ? 'Yours' : nameOf(player);

/** The race: a track for each player, filled with what earned the points. The leader is on top. */
export const Standings = memo(({ view, tempo }: { view: PlayerView; tempo: number }) => {
  const target = view.config.targetPoints;
  const rows = view.players
    .map(({ visiblePoints: seen }, player) => ({
      player,
      points: player === HUMAN ? view.own.totalPoints : seen,
      pieces: piecesOf(view, player),
    }))
    .sort((a, b) => b.points - a.points || a.player - b.player);
  const best = rows[0]!.points;
  const leaders = rows.filter(({ points }) => points === best).length;
  return (
    <div className="standings">
      <p className="standings-goal">
        First to <b>{target}</b> points wins
      </p>
      <ol>
        {rows.map(({ player, points, pieces }) => {
          const filled = pieces.reduce((sum, piece) => sum + PIECES[piece].worth, 0);
          const { color, dark } = playerStyle(player);
          return (
            <li key={player} className={player === HUMAN ? 'is-you' : undefined}>
              <Emblem player={player} size={26} />
              <b className="standings-name">{nameOf(player)}</b>
              <span className="standings-left">
                {points >= target
                  ? 'Wins!'
                  : points === best && leaders === 1
                    ? `Leads, ${target - points} to go`
                    : `${target - points} to go`}
              </span>
              <span className="standings-points">
                <Tally value={points} tempo={tempo} />
                <span className="sr-only"> points</span>
              </span>
              <span
                className="track"
                style={{ gridTemplateColumns: `repeat(${Math.max(target, filled)}, 1fr)` }}
              >
                {pieces.map((piece, i) => (
                  <span
                    key={`${piece}-${pieces.slice(0, i).filter((other) => other === piece).length}`}
                    className="track-piece"
                    title={`${PIECES[piece].name}, ${PIECES[piece].worth} point${PIECES[piece].worth === 1 ? '' : 's'}`}
                    style={{
                      gridColumn: `span ${PIECES[piece].worth}`,
                      background: `linear-gradient(${color}, ${dark})`,
                    }}
                  >
                    <PieceArt piece={piece} player={player} size={20} />
                  </span>
                ))}
                {Array.from({ length: Math.max(0, target - filled) }, (_, i) => (
                  <i key={i} />
                ))}
              </span>
            </li>
          );
        })}
      </ol>
      <dl className="standings-ways">
        {(['settlement', 'city', 'card'] as const).map((piece) => (
          <div key={piece} title={PIECES[piece].name}>
            <dt>
              <PieceArt piece={piece} player={HUMAN} size={26} />
              <span className="sr-only">{PIECES[piece].name}</span>
            </dt>
            <dd>+{PIECES[piece].worth}</dd>
          </div>
        ))}
        {(
          [
            ['longestRoad', holder(view.longestRoad, '5 in a row')],
            ['largestArmy', holder(view.largestArmy, '3 Knights')],
          ] as const
        ).map(([piece, note]) => (
          <div key={piece} className="is-award" title={PIECES[piece].name}>
            <dt>
              <PieceArt piece={piece} player={HUMAN} size={26} />
              <span>
                <span className="sr-only">{PIECES[piece].name}: </span>
                {note}
              </span>
            </dt>
            <dd>+{PIECES[piece].worth}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
});
Standings.displayName = 'Standings';
