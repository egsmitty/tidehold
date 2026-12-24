import { useEffect, useId, useState } from 'react';
import { VERTICES } from '../../engine/geometry.ts';
import './board.css';
import { CoachMark } from './CoachMark.tsx';
import { Island } from './Island.tsx';
import { MissingNumber, NumberChip } from './NumberChip.tsx';
import { House, LitRoad, Road, Robber } from './Pieces.tsx';
import { Sea } from './Sea.tsx';
import { Targets } from './Targets.tsx';
import { hexLabel, houseLabel, roadLabel } from './labels.ts';
import { VIEW_BOX, at, hexPath, hexPoint, vertexPoint } from './layout.ts';
import type { BoardViewProps } from './types.ts';

export type { BoardTargets, BoardViewProps } from './types.ts';

const LIT_HEX = hexPath(90);
const NONE: readonly number[] = [];

/** The island and everything on it. Fills its container; give the container a height. */
export const BoardView = ({
  board,
  robber,
  buildings,
  roads,
  targets = null,
  selected = null,
  picked = NONE,
  onSelect,
  showPips = false,
  advised = null,
  highlightNumber = null,
  litRoad = NONE,
  cheering = null,
  reducedMotion = false,
}: BoardViewProps) => {
  const id = useId();
  // Pieces already in place when the board opens should not all drop at once.
  const [opened, setOpened] = useState(false);
  useEffect(() => setOpened(true), []);

  const producing = board.hexes.map(
    ({ number }, hex) => number !== null && number === highlightNumber && hex !== robber,
  );
  // Farther pieces first, so nearer ones overlap them.
  const houses = buildings
    .flatMap((building, vertex) => (building ? [{ ...building, vertex }] : []))
    .sort((a, b) => vertexPoint(a.vertex).y - vertexPoint(b.vertex).y);

  const editing = targets?.ghost === 'none';
  /** What a settlement on the chosen spot would earn from. */
  const paying =
    targets?.ghost === 'settlement' && picked.length > 0
      ? VERTICES[picked[0]!]!.hexes.filter((hex) => board.hexes[hex]!.number !== null)
      : NONE;

  /** The winner's buildings celebrate one after another, from left to right. */
  const cheerOrder = houses
    .filter(({ player }) => player === cheering)
    .map(({ vertex }) => vertex)
    .sort((a, b) => vertexPoint(a).x - vertexPoint(b).x);

  const spots = targets && (
    <Targets
      board={board}
      buildings={buildings}
      targets={targets}
      selected={selected}
      picked={picked}
      onSelect={onSelect}
      showPips={showPips}
    />
  );

  return (
    <div
      className={reducedMotion ? 'board board-still' : 'board'}
      role="group"
      aria-label="Island board"
    >
      <Sea id={id} />
      <div className="sea-shade" />
      <svg className="board-art board-land" viewBox={VIEW_BOX}>
        <Island board={board} id={id} />
      </svg>
      {/* A layer of its own, so that moving pieces never cause the scenery to be redrawn. */}
      <svg className="board-art board-play" viewBox={VIEW_BOX}>
        {board.hexes.map((_, hex) => (
          <path
            key={hex}
            data-anchor={`hex-${hex}`}
            d="M-1-1H1V1H-1Z"
            fill="none"
            transform={at(hexPoint(hex))}
          />
        ))}
        {producing.map(
          (lit, hex) =>
            lit && <path key={hex} className="hex-lit" d={LIT_HEX} transform={at(hexPoint(hex))} />,
        )}
        {/* In the editor a tile is lit under its number. */}
        {editing && targets.kind === 'hex' && spots}
        {paying.map((hex) => (
          <path key={hex} className="hex-paying" d={LIT_HEX} transform={at(hexPoint(hex))} />
        ))}
        {board.hexes.map(
          ({ terrain, number }, hex) =>
            terrain !== 'desert' && (
              <g key={hex} transform={at(hexPoint(hex))}>
                {number === null ? (
                  <MissingNumber />
                ) : (
                  <NumberChip number={number} lit={producing[hex]!} blocked={hex === robber} />
                )}
              </g>
            ),
        )}
        {!editing && targets?.kind === 'hex' && spots}
        {roads.map(
          (player, edge) =>
            player !== null && (
              <Road
                key={edge}
                edge={edge}
                player={player}
                fresh={opened}
                label={roadLabel(board, player, edge)}
              />
            ),
        )}
        {/* Under the buildings, so that no mark for a road ever hides one. */}
        {targets?.kind === 'edge' && spots}
        {houses.map(({ vertex, player, kind }) => (
          <House
            key={`${vertex}-${kind}`}
            vertex={vertex}
            player={player}
            kind={kind}
            fresh={opened}
            cheer={player === cheering ? cheerOrder.indexOf(vertex) : null}
            label={houseLabel(board, { player, kind }, vertex)}
          />
        ))}
        {litRoad.map((edge, i) => (
          <LitRoad key={edge} edge={edge} order={i} />
        ))}
        {robber !== null && (
          <Robber
            hex={robber}
            label={`Robber, ${hexLabel(board, robber)}`}
            idle={!targets || targets.kind === 'hex'}
            leaving={targets?.ghost === 'robber'}
          />
        )}
        {targets?.kind === 'vertex' && spots}
        {advised && <CoachMark key={`${advised.kind}-${advised.id}`} spot={advised} />}
      </svg>
    </div>
  );
};
