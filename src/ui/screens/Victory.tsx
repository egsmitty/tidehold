import { useEffect, useMemo, useRef, type CSSProperties } from 'react';
import { countCards } from '../../engine/index.ts';
import {
  RESOURCES,
  type PlayerId,
  type PlayerPublicInfo,
  type PointBreakdown,
} from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, DevCardIcon, Emblem, PieceIcon, ResourceIcon } from '../art/index.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { collectStats, expectedRolls } from '../game/stats.ts';
import { Confetti } from '../motion/Confetti.tsx';
import { joinWords, nameOf } from '../text/describe.ts';

/** Bars for the rolls that happened, a line for the rolls that chance predicts. */
const DiceHistogram = ({ rolls, rollCount }: { rolls: number[]; rollCount: number }) => {
  const expected = expectedRolls(rollCount);
  const top = Math.max(...rolls, ...expected, 1);
  const STEP = 40;
  const HEIGHT = 150;
  const x = (i: number) => i * STEP + STEP / 2;
  const y = (value: number) => 20 + HEIGHT - (value / top) * HEIGHT;
  return (
    <figure className="histogram">
      <figcaption>
        <h2>Dice, {rollCount} rolls</h2>
        <ul className="legend" aria-hidden="true">
          <li className="legend-bar">Rolled</li>
          <li className="legend-line">Expected</li>
        </ul>
      </figcaption>
      <svg viewBox={`0 0 ${11 * STEP} ${HEIGHT + 46}`} aria-hidden="true">
        <line className="axis" x1="0" x2={11 * STEP} y1={y(0)} y2={y(0)} />
        {rolls.map((count, i) => (
          <g key={i} className="roll-column">
            <title>{`${i + 2}: rolled ${count} times, expected ${expected[i]!.toFixed(1)}`}</title>
            <rect className="hit" x={i * STEP} y="0" width={STEP} height={HEIGHT + 46} />
            {count > 0 && (
              <path
                className="bar"
                d={`M${x(i) - 13} ${y(0)}V${y(count) + 3}q0-3 3-3h20q3 0 3 3V${y(0)}Z`}
              />
            )}
            <text className="bar-label" x={x(i)} y={HEIGHT + 40}>
              {i + 2}
            </text>
          </g>
        ))}
        <polyline
          className="expected"
          points={expected.map((value, i) => `${x(i)},${y(value)}`).join(' ')}
        />
        {rolls.map((count, i) => (
          <text key={i} className="bar-count" x={x(i)} y={y(count) - 6}>
            {count}
          </text>
        ))}
      </svg>
      <table className="sr-only">
        <caption>Dice totals</caption>
        <thead>
          <tr>
            <th scope="col">Total</th>
            <th scope="col">Rolled</th>
            <th scope="col">Expected</th>
          </tr>
        </thead>
        <tbody>
          {rolls.map((count, i) => (
            <tr key={i}>
              <th scope="row">{i + 2}</th>
              <td>{count}</td>
              <td>{expected[i]!.toFixed(1)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
};

/** Best first, with the winner ahead of anyone on the same points. */
const standings = (points: PointBreakdown[], winner: PlayerId): PlayerId[] =>
  points
    .map((_, player) => player)
    .sort(
      (a, b) => Number(b === winner) - Number(a === winner) || points[b]!.total - points[a]!.total,
    );

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** What the winning points came from: "4 settlements, 2 cities and Longest Road". */
const madeOf = (points: PointBreakdown): string =>
  joinWords([
    ...(points.settlements ? [plural(points.settlements, 'settlement', 'settlements')] : []),
    ...(points.cities ? [plural(points.cities / CITY_POINTS, 'city', 'cities')] : []),
    ...(points.longestRoad ? ['Longest Road'] : []),
    ...(points.largestArmy ? ['Largest Army'] : []),
    ...(points.victoryCards
      ? [plural(points.victoryCards, 'Victory Point card', 'Victory Point cards')]
      : []),
  ]);

const CITY_POINTS = 2;
const PLACES = ['1st', '2nd', '3rd', '4th'];

const PointsTable = ({
  points,
  winner,
  players,
}: {
  points: PointBreakdown[];
  winner: PlayerId;
  players: PlayerPublicInfo[];
}) => {
  const columns = [
    {
      key: 'settlements',
      name: 'Settlements',
      icon: <PieceIcon kind="settlement" player={winner} size={34} />,
    },
    { key: 'cities', name: 'Cities', icon: <PieceIcon kind="city" player={winner} size={34} /> },
    { key: 'longestRoad', name: 'Longest Road', icon: <AwardIcon award="longestRoad" size={34} /> },
    { key: 'largestArmy', name: 'Largest Army', icon: <AwardIcon award="largestArmy" size={34} /> },
    {
      key: 'victoryCards',
      name: 'Point cards',
      icon: <DevCardIcon card="victoryPoint" size={34} />,
    },
  ] as const;
  /** Opponents who lost keep their unplayed cards secret, so their total may be higher. */
  const hidesCards = (player: PlayerId) =>
    player !== winner && player !== HUMAN && players[player]!.devCount > 0;
  return (
    <section className="score">
      <h2>
        Final score <small>Points from each source</small>
      </h2>
      <table className="points-table">
        <caption className="sr-only">Points</caption>
        <thead>
          <tr>
            <th scope="col">Player</th>
            {columns.map(({ key, name, icon }) => (
              <th key={key} scope="col">
                {icon}
                {name}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {standings(points, winner).map((player, place) => (
            <tr key={player} className={player === winner ? 'is-winner' : undefined}>
              <th scope="row">
                <span className="place-number">{PLACES[place]}</span>
                <Emblem player={player} size={36} />
                {nameOf(player)}
              </th>
              {columns.map(({ key }) => {
                const value = points[player]![key];
                if (key === 'victoryCards' && hidesCards(player))
                  return (
                    <td key={key} className="is-zero">
                      hidden
                    </td>
                  );
                return (
                  <td key={key} className={value ? undefined : 'is-zero'}>
                    {value}
                  </td>
                );
              })}
              <td className="total">{points[player]!.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {players.some((_, player) => hidesCards(player)) && (
        <p className="note">
          Only the winner shows their Victory Point cards, so a total marked hidden may be higher.
        </p>
      )}
    </section>
  );
};

interface VictoryProps {
  snapshot: GameSnapshot;
  onRematch: () => void;
  onSameBoard: () => void;
  onViewBoard: () => void;
  onNewGame: () => void;
}

export const Victory = ({
  snapshot,
  onRematch,
  onSameBoard,
  onViewBoard,
  onNewGame,
}: VictoryProps) => {
  const { events, view } = snapshot;
  const stats = useMemo(
    () => collectStats(events, view.config.playerCount),
    [events, view.config.playerCount],
  );
  // The heading, not a button: whoever ends the game with Enter must not start the next one too.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const won = events.findLast((event) => event.type === 'gameWon');
  if (!won) return null;
  const { winner, points } = won;
  const { boardType } = view.config;
  const seeded = boardType === 'randomTiles' || boardType === 'randomAll';

  const { color, light, dark, ink } = playerStyle(winner);
  const paint = {
    '--paint': color,
    '--paint-light': light,
    '--paint-dark': dark,
    '--paint-ink': ink,
  };
  const myPlace = PLACES[standings(points, winner).indexOf(HUMAN)];

  return (
    <main className="victory">
      <Confetti winner={winner} />
      <header className="victory-head" style={paint as CSSProperties}>
        <Emblem player={winner} size={132} />
        <div>
          <h1 ref={title} tabIndex={-1}>
            {winner === HUMAN ? 'You won' : `${nameOf(winner)} won`}
          </h1>
          <p>
            <b>{points[winner]!.total} points</b> after {stats.turns} turns, with{' '}
            {madeOf(points[winner]!)}.
          </p>
          {winner !== HUMAN && (
            <p>
              You came {myPlace} with {plural(points[HUMAN]!.total, 'point', 'points')}.
            </p>
          )}
        </div>
      </header>
      <nav className="victory-actions" aria-label="What next">
        <button type="button" className="block block-primary" onClick={onRematch}>
          <span>
            Rematch
            <small>{seeded ? 'Same opponents, new island' : 'Same opponents, same island'}</small>
          </span>
        </button>
        {seeded && (
          <button type="button" className="block" onClick={onSameBoard}>
            <span>
              Same board
              <small>{snapshot.setup.seed}</small>
            </span>
          </button>
        )}
        <button type="button" className="block" onClick={onNewGame}>
          <span>
            New game
            <small>Change the settings</small>
          </span>
        </button>
        <button type="button" className="block" onClick={onViewBoard}>
          <span>
            View the board
            <small>See how it ended</small>
          </span>
        </button>
      </nav>
      <PointsTable points={points} winner={winner} players={view.players} />
      <div className="victory-lower">
        <DiceHistogram rolls={stats.rolls} rollCount={stats.rollCount} />
        <section className="gained">
          <h2>Resources gained</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">Player</th>
                {RESOURCES.map((resource) => (
                  <th key={resource} scope="col">
                    <ResourceIcon resource={resource} size={30} />
                    <span>{RESOURCE_NAMES[resource]}</span>
                  </th>
                ))}
                <th scope="col">All</th>
              </tr>
            </thead>
            <tbody>
              {stats.gained.map((cards, player) => (
                <tr key={player}>
                  <th scope="row">
                    <Emblem player={player} size={28} />
                    {nameOf(player)}
                  </th>
                  {RESOURCES.map((resource) => (
                    <td key={resource} className={cards[resource] ? undefined : 'is-zero'}>
                      {cards[resource]}
                    </td>
                  ))}
                  <td className="total">{countCards(cards)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="note">
            From the dice, starting cards and Harvest. Trades and steals are not counted.
          </p>
        </section>
      </div>
    </main>
  );
};
