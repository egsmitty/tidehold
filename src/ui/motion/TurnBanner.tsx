import { Emblem } from '../art/index.ts';
import { HUMAN } from '../game/controller.ts';
import { nameOf } from '../text/describe.ts';
import type { StageSnapshot } from './stage.ts';

/** Says whose turn begins: a painted plank across the board for you, a small sign for others. */
export const TurnBanner = ({
  banner,
  task,
}: {
  banner: StageSnapshot['banner'];
  /** What you can do now. */
  task: string;
}) => {
  const mine = banner?.player === HUMAN;
  return (
    <>
      {/* Stays on the page, because screen readers only announce changes to what they know. */}
      <p className="sr-only" aria-live="assertive">
        {mine && 'Your turn.'}
      </p>
      {banner && (
        <div key={banner.id} className={mine ? 'banner banner-mine' : 'banner'} aria-hidden="true">
          <div className="banner-plank">
            <Emblem player={banner.player} size={mine ? 84 : 30} />
            <p>
              <b>{mine ? 'Your turn' : `${nameOf(banner.player)}’s turn`}</b>
              {mine && task && <span>{task}</span>}
            </p>
            {mine && <Emblem player={banner.player} size={84} />}
          </div>
        </div>
      )}
    </>
  );
};
