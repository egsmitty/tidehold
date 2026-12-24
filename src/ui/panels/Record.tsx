import type { ComponentProps } from 'react';
import type { PlayerView } from '../../engine/types.ts';
import { Log } from './Log.tsx';
import { Standings } from './Standings.tsx';

interface RecordProps extends Omit<ComponentProps<typeof Log>, 'open'> {
  /** The view as it should look at this moment of an animation. */
  view: PlayerView;
  tempo: number;
  showLog: boolean;
  onShowLog: (showLog: boolean) => void;
}

/** Beside the board: who has how many points, or the log. */
export const Record = ({ view, tempo, showLog, onShowLog, ...log }: RecordProps) => (
  <section className="record" data-shows={showLog ? 'log' : 'points'} aria-label="Points and log">
    <div className="record-tabs" role="group" aria-label="Show">
      <button type="button" aria-pressed={!showLog} onClick={() => onShowLog(false)}>
        Points
      </button>
      <button type="button" aria-pressed={showLog} onClick={() => onShowLog(true)}>
        Log
      </button>
    </div>
    {!showLog && <Standings view={view} tempo={tempo} />}
    <Log {...log} open={showLog} />
  </section>
);
