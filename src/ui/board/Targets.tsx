import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { Point } from '../../engine/geometry.ts';
import type { Board, Building } from '../../engine/types.ts';
import { CityPiece, RoadPiece, RobberPiece, SettlementPiece } from '../art/pieces.tsx';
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
        <g transform="translate(-42 3)">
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

/** The mark that says "you can place here". */
const Marker = ({ targets, id, pips }: { targets: BoardTargets; id: number; pips?: number }) => {
  if (targets.kind === 'hex') {
    return <path className="target-mark target-hex" d={HEX_TARGET} />;
  }
  if (targets.kind === 'edge') {
    if (targets.ghost === 'none') return <HarborMarker id={id} />;
    return (
      <g transform={`rotate(${edgePlace(id).angle})`}>
        <rect className="target-hit" x="-42" y="-24" width="84" height="48" />
        <rect className="target-mark target-slot" x="-27" y="-7" width="54" height="14" rx="4" />
      </g>
    );
  }
  const radius = targets.ghost === 'city' ? 38 : pips === undefined ? 14 : 19;
  return (
    <>
      <circle className="target-hit" r="38" />
      <circle
        className={targets.ghost === 'city' ? 'target-mark target-ring' : 'target-mark'}
        r={radius}
      />
      {pips !== undefined && (
        <text className="target-pips" y="8">
          {pips}
        </text>
      )}
    </>
  );
};

interface TargetsProps {
  board: Board;
  buildings: readonly (Building | null)[];
  targets: BoardTargets;
  selected: number | null;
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
      onSelect?.(id);
    } else {
      return;
    }
    // Keep arrows from scrolling, and Enter from reaching the game's own shortcuts as well.
    event.preventDefault();
    event.stopPropagation();
  };

  const groupLabel = editing
    ? { hex: 'Tiles', edge: 'Harbor spots', vertex: 'Corners' }[kind]
    : `Legal spots for a ${ghost}`;

  return (
    <g
      ref={group}
      className={editing ? 'targets-editing' : undefined}
      role="group"
      aria-label={groupLabel}
    >
      {ids.map((id) => {
        const isSelected = id === selected;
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
            <Marker targets={targets} id={id} pips={pips} />
            <g className="target-ghost">
              <Ghost targets={targets} id={id} />
            </g>
          </g>
        );
      })}
    </g>
  );
};
