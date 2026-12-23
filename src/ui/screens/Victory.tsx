import { useMemo } from 'react';
import { countCards } from '../../engine/index.ts';
import { RESOURCES, type PointBreakdown } from '../../engine/types.ts';
import { RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, DevCardIcon, Emblem, PieceIcon, ResourceIcon } from '../art/index.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { collectStats, expectedRolls } from '../game/stats.ts';
import { Confetti } from '../motion/Confetti.tsx';
import { nameOf } from '../text/describe.ts';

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

const PointsTable = ({ points, winner }: { points: PointBreakdown[]; winner: number }) => {
  const order = points
    .map((_, player) => player)
    .sort(
      (a, b) => Number(b === winner) - Number(a === winner) || points[b]!.total - points[a]!.total,
    );
  const columns = [
    {
      key: 'settlements',
      name: 'Settlements',
      icon: <PieceIcon kind="settlement" player={winner} size={28} />,
    },
    { key: 'cities', name: 'Cities', icon: <PieceIcon kind="city" player={winner} size={28} /> },
    { key: 'longestRoad', name: 'Longest Road', icon: <AwardIcon award="longestRoad" size={28} /> },
    { key: 'largestArmy', name: 'Largest Army', icon: <AwardIcon award="largestArmy" size={28} /> },
    {
      key: 'victoryCards',
      name: 'Point cards',
      icon: <DevCardIcon card="victoryPoint" size={28} />,
    },
  ] as const;
  return (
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
        {order.map((player) => (
          <tr key={player} className={player === winner ? 'is-winner' : undefined}>
            <th scope="row">
              <Emblem player={player} size={30} />
              {nameOf(player)}
            </th>
            {columns.map(({ key }) => (
              <td key={key} className={points[player]![key] ? undefined : 'is-zero'}>
                {points[player]![key]}
              </td>
            ))}
            <td className="total">{points[player]!.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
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
  const won = events.findLast((event) => event.type === 'gameWon');
  if (!won) return null;
  const { winner, points } = won;
  const { boardType } = view.config;
  const seeded = boardType === 'randomTiles' || boardType === 'randomAll';

  return (
    <main className="victory">
      <Confetti winner={winner} />
      <header className="victory-head">
        <Emblem player={winner} size={104} />
        <div>
          <h1>{winner === HUMAN ? 'You won' : `${nameOf(winner)} won`}</h1>
          <p>
            {points[winner]!.total} points after {stats.turns} turns
            {seeded && (
              <>
                {' '}
                on board <span className="seed">{snapshot.setup.seed}</span>
              </>
            )}
            .
          </p>
        </div>
        <div className="victory-actions">
          <button type="button" className="button button-primary" onClick={onRematch} autoFocus>
            Rematch
          </button>
          <button type="button" className="button" onClick={onSameBoard}>
            Same board
          </button>
          <button type="button" className="button" onClick={onViewBoard}>
            View the board
          </button>
          <button type="button" className="button" onClick={onNewGame}>
            New game
          </button>
        </div>
      </header>
      <PointsTable points={points} winner={winner} />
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
                    <ResourceIcon resource={resource} size={26} />
                    <span className="sr-only">{RESOURCE_NAMES[resource]}</span>
                  </th>
                ))}
                <th scope="col">All</th>
              </tr>
            </thead>
            <tbody>
              {stats.gained.map((cards, player) => (
                <tr key={player}>
                  <th scope="row">
                    <Emblem player={player} size={24} />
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
