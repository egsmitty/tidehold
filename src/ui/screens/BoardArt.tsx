import type { BoardType, Terrain } from '../../engine/types.ts';
import { TerrainSwatch } from '../art/index.ts';

type Tile = { land: Terrain | '?' | '+'; chip?: string };

/** A question mark stands for whatever is shuffled; everything else is what you will get. */
const TILES: Record<BoardType, [Tile, Tile]> = {
  classic: [
    { land: 'forest', chip: '9' },
    { land: 'mountains', chip: '8' },
  ],
  randomTiles: [
    { land: '?', chip: '9' },
    { land: '?', chip: '6' },
  ],
  randomAll: [
    { land: '?', chip: '?' },
    { land: '?', chip: '?' },
  ],
  custom: [{ land: 'fields', chip: '4' }, { land: '+' }],
};

// The same measures as TerrainSwatch, so that blank tiles match the painted ones.
const HEX = 'M0-91 78.8-45.5V45.5L0 91-78.8 45.5V-45.5Z';
const NEXT_TILE = 170;

const Blank = ({ mark }: { mark: '?' | '+' }) => (
  <>
    <path className="blank-side" d={HEX} transform="translate(0 10)" />
    <path className="blank-top" d={HEX} />
    {mark === '?' ? (
      <text className="blank-mark" y="-1">
        ?
      </text>
    ) : (
      <path className="blank-plus" d="M-40 0H40M0-40V40" />
    )}
  </>
);

/** Two tiles that show at a glance what a kind of board leaves to chance. */
export const BoardArt = ({ type }: { type: BoardType }) => (
  <svg className="board-art-mini" viewBox="-86 -98 342 206" aria-hidden="true" focusable="false">
    {TILES[type].map(({ land, chip }, i) => (
      <g key={i} transform={`translate(${i * NEXT_TILE} 0)`}>
        {land === '?' || land === '+' ? (
          <Blank mark={land} />
        ) : (
          <g transform="translate(-103 -98)">
            <TerrainSwatch terrain={land} size={206} />
          </g>
        )}
        {chip && (
          <g className={chip === '6' || chip === '8' ? 'mini-chip is-hot' : 'mini-chip'}>
            <circle cy="54" r="39" />
            <text y="72">{chip}</text>
          </g>
        )}
      </g>
    ))}
  </svg>
);
