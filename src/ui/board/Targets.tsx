import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { EDGES, type Point } from '../../engine/geometry.ts';
import type { Board, Building } from '../../engine/types.ts';
import {
  CityPiece,
  RoadPiece,
  RobberPiece,
  RobberShadow,
  SettlementPiece,
} from '../art/pieces.tsx';
import { ROBBER_SHIFT } from './Pieces.tsx';
import {
  edgeLabel,
  harborSpotLabel,
  hexTargetLabel,
  tileLabel,
  vertexLabel,
  vertexPips,
} from './labels.ts';
import { at, edgePlace, harborPlace, hexPath, hexPoint, vertexPoint } from './layout.ts';
import { ARROW_KEYS, nextSpot } from './navigation.ts';
import type { BoardTargets } from './types.ts';

const POINT_OF = { vertex: vertexPoint, edge: edgePlace, hex: hexPoint };
const HEX_TARGET = hexPath(86);

const Ghost = ({ targets, id }: { targets: BoardTargets; id: number }) => {
  switch (targets.ghost) {
    case 'settlement':
      return <SettlementPiece player={targets.player} />;
    case 'city':
      return <CityPiece player={targets.player} />;
    case 'road':
      return <RoadPiece player={targets.player} angle={edgePlace(id).angle} />;
    case 'robber':
      return (
        <g transform={at(ROBBER_SHIFT)}>
          <RobberShadow />
          <RobberPiece />
        </g>
      );
    case 'none':
      return null;
  }
};

/** A mooring ring where a harbor boat is or could be, clear of the tiles. */
const HarborMarker = ({ id }: { id: number }) => {
  const edge = edgePlace(id);
  const { boat } = harborPlace(id);
  return (
    <g transform={at({ x: boat.x - edge.x, y: boat.y - edge.y })}>
      <circle className="target-mark target-mooring" r="40" />
    </g>
  );
};

/** A thin ring around a spot, bright between two dark edges. */
const Ring = ({ className, r, y = 0 }: { className: string; r: number; y?: number }) => (
  <g className={className}>
    <circle className="target-edge" cy={y} r={r} />
    <circle className="target-ring" cy={y} r={r} />
  </g>
);

/**
 * The mark that says "you can place here": small and bright, with a dark edge, so it shows on any
 * terrain. What can be clicked is much larger than what is drawn.
 */
const Marker = ({
  targets,
  id,
  pips,
  shift,
}: {
  targets: BoardTargets;
  id: number;
  pips?: number;
  /** How far along its edge a road's mark moves, to stay clear of a city. */
  shift: number;
}) => {
  const { kind, ghost } = targets;
  if (ghost === 'none')
    return kind === 'hex' ? (
      <path className="target-mark target-hex" d={HEX_TARGET} />
    ) : (
      <HarborMarker id={id} />
    );
  if (kind === 'hex')
    return (
      <>
        <path className="target-edge" d={HEX_TARGET} />
        <path className="target-mark target-hex" d={HEX_TARGET} />
      </>
    );
  if (kind === 'edge')
    return (
      <g transform={`rotate(${edgePlace(id).angle})`}>
        <rect className="target-hit" x="-44" y="-26" width="88" height="52" />
        <g transform={`translate(${shift} 0)`}>
          <rect className="target-glow" x="-23" y="-12" width="46" height="24" rx="12" />
          <rect className="target-mark" x="-18" y="-5" width="36" height="10" rx="5" />
        </g>
        <g className="target-chosen">
          <rect className="target-edge" x="-25.5" y="-12.5" width="51" height="29" rx="8" />
          <rect className="target-ring" x="-25.5" y="-12.5" width="51" height="29" rx="8" />
        </g>
      </g>
    );
  if (ghost === 'city')
    return (
      <>
        <circle className="target-hit" r="48" />
        <circle className="target-glow target-halo" r="38" />
        <Ring className="target-around" r={31} />
        <Ring className="target-chosen" r={37} y={-4} />
      </>
    );
  return (
    <>
      <circle className="target-hit" r="40" />
      <circle className="target-glow" r={pips === undefined ? 23 : 28} />
      <circle className="target-mark" r={pips === undefined ? 12.5 : 18} />
      {pips !== undefined && (
        <text className="target-pips" y="8">
          {pips}
        </text>
      )}
      <Ring className="target-chosen" r={30} y={-3} />
    </>
  );
};

/** A city is wide enough to touch the mark on an edge beside it. */
const shiftFromCity = (buildings: readonly (Building | null)[], id: number): number => {
  const city = EDGES[id]!.vertices.find((vertex) => buildings[vertex]?.kind === 'city');
  if (city === undefined) return 0;
  const [spot, middle] = [vertexPoint(city), edgePlace(id)];
  const turn = (middle.angle * Math.PI) / 180;
  const along = (spot.x - middle.x) * Math.cos(turn) + (spot.y - middle.y) * Math.sin(turn);
  return along > 0 ? -11 : 11;
};

interface TargetsProps {
  board: Board;
  buildings: readonly (Building | null)[];
  targets: BoardTargets;
  selected: number | null;
  picked: readonly number[];
  onSelect?: (id: number) => void;
  showPips: boolean;
}

/**
 * Legal spots. Together they are one Tab stop; arrow keys move between them, and Enter or Space
 * chooses.
 */
export const Targets = ({
  board,
  buildings,
  targets,
  selected,
  picked,
  onSelect,
  showPips,
}: TargetsProps) => {
  const group = useRef<SVGGElement>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const { kind, ids, ghost } = targets;
  const editing = ghost === 'none';
  const tabStop = current !== null && ids.includes(current) ? current : (selected ?? ids[0]);

  const label = (id: number): string => {
    if (kind === 'edge') return editing ? harborSpotLabel(board, id) : edgeLabel(board, id);
    if (kind === 'hex') {
      return editing ? tileLabel(board, id) : hexTargetLabel(board, buildings, id);
    }
    const pips = showPips ? `, ${vertexPips(board, id)} pips` : '';
    return vertexLabel(board, id) + pips;
  };

  const onKeyDown = (event: KeyboardEvent, id: number) => {
    const direction = ARROW_KEYS[event.key];
    if (direction) {
      const spots = new Map<number, Point>(ids.map((spot) => [spot, POINT_OF[kind](spot)]));
      const next = nextSpot(spots, id, direction);
      group.current?.querySelector<SVGGElement>(`[data-target="${next}"]`)?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      // Holding the key down must not choose a spot and then confirm it as well.
      if (!event.repeat) onSelect?.(id);
    } else {
      return;
    }
    // Keep arrows from scrolling, and Enter from reaching the game's own shortcuts as well.
    event.preventDefault();
    event.stopPropagation();
  };

  const chosen = selected !== null || picked.length > 0;
  const groupLabel = editing
    ? { hex: 'Tiles', edge: 'Harbor spots', vertex: 'Corners' }[kind]
    : `Legal spots for a ${ghost}`;

  return (
    <g
      ref={group}
      className={editing ? 'targets-editing' : chosen ? 'targets-decided' : undefined}
      role="group"
      aria-label={groupLabel}
    >
      {ids.map((id) => {
        const isSelected = id === selected || picked.includes(id);
        const pips = showPips && ghost === 'settlement' ? vertexPips(board, id) : undefined;
        return (
          <g
            key={`${kind}-${id}`}
            className={isSelected ? 'target target-selected' : 'target'}
            transform={at(POINT_OF[kind](id))}
            data-target={id}
            role="button"
            tabIndex={id === tabStop ? 0 : -1}
            aria-label={label(id)}
            aria-pressed={isSelected}
            onFocus={() => setCurrent(id)}
            onKeyDown={(event) => onKeyDown(event, id)}
            onClick={() => onSelect?.(id)}
          >
            <Marker
              targets={targets}
              id={id}
              pips={pips}
              shift={kind === 'edge' ? shiftFromCity(buildings, id) : 0}
            />
            <g className="target-ghost">
              <Ghost targets={targets} id={id} />
            </g>
          </g>
        );
      })}
    </g>
  );
};
