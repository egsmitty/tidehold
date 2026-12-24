import { AwardIcon, PieceIcon, ResourceIcon, TerrainSwatch } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import type { Lesson } from './lessons.ts';

const TILES = [
  ['forest', 'wood'],
  ['hills', 'brick'],
  ['pasture', 'sheep'],
  ['fields', 'wheat'],
  ['mountains', 'rock'],
] as const;

/** A lesson in a picture, for what is quicker to see than to read. */
export const LessonArt = ({ art }: { art: NonNullable<Lesson['art']> }) => (
  <div className="tutor-art" data-art={art} aria-hidden="true">
    {art === 'tiles' &&
      TILES.map(([terrain, resource]) => (
        <span key={terrain}>
          <TerrainSwatch terrain={terrain} size={48} />
          <ResourceIcon resource={resource} size={30} />
        </span>
      ))}
    {art === 'points' && (
      <>
        <span>
          <PieceIcon kind="settlement" player={HUMAN} size={46} />
          <b>1 point</b>
        </span>
        <span>
          <PieceIcon kind="city" player={HUMAN} size={46} />
          <b>2 points</b>
        </span>
      </>
    )}
    {art === 'awards' && (
      <>
        <span>
          <AwardIcon award="longestRoad" size={46} />
          <b>5 roads</b>
        </span>
        <span>
          <AwardIcon award="largestArmy" size={46} />
          <b>3 Knights</b>
        </span>
      </>
    )}
    {art === 'dots' && (
      <>
        <span>
          <i className="tutor-chip is-often">
            8<small>•••••</small>
          </i>
          <b>Often</b>
        </span>
        <span>
          <i className="tutor-chip">
            12<small>•</small>
          </i>
          <b>Rarely</b>
        </span>
      </>
    )}
  </div>
);
