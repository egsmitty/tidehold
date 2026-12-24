import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { countCards } from '../../engine/index.ts';
import { RESOURCES, type PlayerId, type PointBreakdown } from '../../engine/types.ts';
import { playerStyle } from '../../shared/playerStyle.ts';
import { GAME_TITLE, RESOURCE_NAMES } from '../../shared/strings.ts';
import { AwardIcon, DevCardIcon, Emblem, PieceIcon, ResourceIcon } from '../art/index.ts';
import { Ask } from '../components/Ask.tsx';
import { bestMoment } from '../game/bestMoment.ts';
import { HUMAN, type GameSnapshot } from '../game/controller.ts';
import { standings, type Standing } from '../game/standings.ts';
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
const placeName = (place: number): string => PLACES[place - 1]!;

/** "2nd", "Tied 2nd", or "2nd or 3rd" when secret cards leave it open. */
const placeText = ({ bestPlace, worstPlace, tied }: Standing): string =>
  bestPlace !== worstPlace
    ? `${placeName(bestPlace)} ${worstPlace - bestPlace > 1 ? 'to' : 'or'} ${placeName(worstPlace)}`
    : tied
      ? `Tied ${placeName(bestPlace)}`
      : placeName(bestPlace);

/** How the human did in a game that someone else won. */
const myResult = (mine: Standing): string => {
  const points = plural(mine.points, 'point', 'points');
  if (mine.bestPlace !== mine.worstPlace)
    return `You came ${placeText(mine)} with ${points}. Hidden Victory Point cards decide which.`;
  return `You ${mine.tied ? 'tied for' : 'came'} ${placeName(mine.bestPlace)} with ${points}.`;
};

const PointsTable = ({
  points,
  winner,
  order,
}: {
  points: PointBreakdown[];
  winner: PlayerId;
  order: Standing[];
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
  const hidesCards = ({ points: known, most }: Standing) => most > known;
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
          {order.map((standing) => {
            const { player } = standing;
            return (
              <tr key={player} className={player === winner ? 'is-winner' : undefined}>
                <th scope="row">
                  <div className="score-player">
                    <span className="place-number">{placeText(standing)}</span>
                    <Emblem player={player} size={36} />
                    {nameOf(player)}
                  </div>
                </th>
                {columns.map(({ key }) => {
                  const value = points[player]![key];
                  if (key === 'victoryCards' && hidesCards(standing))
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
                <td className="total">
                  {hidesCards(standing) && <small>at least</small>} {standing.points}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {order.some(hidesCards) && (
        <p className="note">
          Only the winner shows their Victory Point cards, so the others may have more points than
          this.
        </p>
      )}
    </section>
  );
};

/** Only the desktop app can close itself. */
const IN_APP = globalThis.location?.protocol === 'tidehold:';

const HOUSE = 'M3 11.5 12 3l9 8.5h-2.6V21h-5v-6h-2.8v6h-5v-9.5Z';

/** One way to go on from here. */
const Way = ({
  title,
  detail,
  primary = false,
  home = false,
  quit = false,
  onClick,
}: {
  title: string;
  detail: string;
  primary?: boolean;
  home?: boolean;
  quit?: boolean;
  onClick: () => void;
}) => (
  <button
    type="button"
    className={
      primary
        ? 'block block-primary'
        : home
          ? 'block block-home'
          : quit
            ? 'block block-quit'
            : 'block'
    }
    onClick={onClick}
  >
    {home && (
      <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true">
        <path d={HOUSE} fill="currentColor" />
      </svg>
    )}
    <span>
      {title}
      <small>{detail}</small>
    </span>
  </button>
);

interface VictoryProps {
  snapshot: GameSnapshot;
  /** The game has just been won, so the results slide up over the board. */
  arriving?: boolean;
  onRematch: () => void;
  onSameBoard: () => void;
  /** Saves the replay and returns the file's name. */
  onExport: () => string;
  onViewBoard: () => void;
  onNewGame: () => void;
  /** Online: takes everyone back to the room. Only the host can. */
  onRoom?: (() => void) | undefined;
}

export const Victory = ({
  snapshot,
  arriving = false,
  onRematch,
  onSameBoard,
  onExport,
  onViewBoard,
  onNewGame,
  onRoom,
}: VictoryProps) => {
  const { events, view, online } = snapshot;
  const stats = useMemo(
    () => collectStats(events, view.config.playerCount),
    [events, view.config.playerCount],
  );
  // The heading, not a button: whoever ends the game with Enter must not start the next one too.
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const [message, setMessage] = useState('');
  const [asking, setAsking] = useState<'quit' | 'home' | null>(null);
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
  const order = standings(points, winner, view.players);

  return (
    <main className={arriving ? 'victory is-arriving' : 'victory'}>
      {winner === HUMAN && <Confetti winner={winner} />}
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
              {myResult(order.find(({ player }) => player === HUMAN)!)} {bestMoment(events)}
            </p>
          )}
        </div>
      </header>
      <div className="victory-stats">
        <PointsTable points={points} winner={winner} order={order} />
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
      </div>
      <nav className="victory-actions" aria-label="What next">
        <h2>What next?</h2>
        {online && onRoom && (
          <Way primary title="Back to the lobby" detail="Everyone goes along" onClick={onRoom} />
        )}
        {online && !onRoom && (
          <p role="status">The host can take everyone back to the lobby for another game.</p>
        )}
        {!online && (
          <Way
            primary
            title="Rematch"
            detail={seeded ? 'Same opponents, new island' : 'Same opponents, same island'}
            onClick={onRematch}
          />
        )}

        <Way
          home
          title="Home"
          detail={
            !online
              ? 'New game or other settings'
              : onRoom
                ? 'Closes the room for everyone'
                : 'Leaves the room'
          }
          onClick={online && onRoom ? () => setAsking('home') : onNewGame}
        />
        {IN_APP && (
          <Way
            quit
            title="Quit"
            detail={`Closes ${GAME_TITLE}`}
            onClick={() => setAsking('quit')}
          />
        )}
        <h2>More</h2>
        {seeded && !online && (
          <Way title="Same board" detail="Same island, new dice" onClick={onSameBoard} />
        )}
        <Way title="View the board" detail="See how it ended" onClick={onViewBoard} />
        {!online && (
          <Way
            title="Export replay"
            detail="Save this game to a file"
            onClick={() => setMessage(`Saved ${onExport()} to your downloads.`)}
          />
        )}
        <p className="victory-message" role="status">
          {message}
        </p>
      </nav>
      {asking === 'quit' && (
        <Ask
          title={`Quit ${GAME_TITLE}?`}
          no="Stay"
          yes="Quit"
          onNo={() => setAsking(null)}
          onYes={() => window.close()}
        >
          Are you sure? The game closes.
          {online && (onRoom ? ' The room closes for everyone.' : ' You leave the room.')}
        </Ask>
      )}
      {asking === 'home' && (
        <Ask
          title="Close the room?"
          no="Stay"
          yes="Close it"
          onNo={() => setAsking(null)}
          onYes={onNewGame}
        >
          Everyone is sent out of the room. To play again together, choose Back to the lobby.
        </Ask>
      )}
    </main>
  );
};
