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

const PLUS = 'M-8 0H8M0-8V8';

/** The mark that says "you can place here": bright, with a dark edge, so it shows on any terrain. */
const Marker = ({ targets, id, pips }: { targets: BoardTargets; id: number; pips?: number }) => {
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
        <rect className="target-glow" x="-44" y="-25" width="88" height="50" rx="25" />
        <rect className="target-mark" x="-32" y="-13" width="64" height="26" rx="13" />
        <path className="target-plus" d={PLUS} />
      </g>
    );
  if (ghost === 'city')
    return (
      <>
        <circle className="target-hit" r="48" />
        <circle className="target-glow target-halo" r="57" />
        <circle className="target-edge" r="44" />
        <circle className="target-mark target-ring" r="44" />
      </>
    );
  return (
    <>
      <circle className="target-hit" r="40" />
      <circle className="target-glow" r="36" />
      <circle className="target-mark" r="22" />
      {pips === undefined ? (
        <path className="target-plus" d={PLUS} />
      ) : (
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
