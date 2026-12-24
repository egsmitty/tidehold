import type { CSSProperties } from 'react';
import type { Terrain } from '../../engine/types.ts';
import { TerrainSwatch } from '../art/index.ts';

/** Where the seven tiles lie, counted in tiles, the middle one last. */
const TILES: readonly [Terrain, number, number][] = [
  ['forest', -0.5, -1],
  ['mountains', 0.5, -1],
  ['fields', 1, 0],
  ['hills', 0.5, 1],
  ['pasture', -0.5, 1],
  ['fields', -1, 0],
  ['desert', 0, 0],
];

/** An island that falls into place tile by tile, and a bar below it. With `loop` over and over. */
export const LittleIsland = ({ loop = false }: { loop?: boolean }) => (
  <>
    <div className="splash-island" data-loop={loop} aria-hidden="true">
      <i className="splash-ring" />
      <i className="splash-ring" />
      {TILES.map(([terrain, x, y], i) => (
        <span key={i} style={{ '--x': x, '--y': y, '--i': i } as CSSProperties}>
          <TerrainSwatch terrain={terrain} size={150} />
        </span>
      ))}
    </div>
    {loop && (
      <div className="splash-bar" data-loop="true" aria-hidden="true">
        <i />
      </div>
    )}
  </>
);
