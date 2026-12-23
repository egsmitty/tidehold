import { memo } from 'react';

const SWELLS = [
  { className: 'sea-swell sea-swell-near', width: 240, height: 92, wave: 'M24 46q26-17 52 0t52 0' },
  {
    className: 'sea-swell sea-swell-far',
    width: 320,
    height: 128,
    wave: 'M168 88q20-13 40 0t40 0 40 0',
  },
];

/**
 * Open water behind the island. It is separate from the board's SVG so the browser can slide it
 * as a finished picture, without redrawing the island on every frame.
 */
export const Sea = memo(({ id }: { id: string }) => (
  <div className="sea" aria-hidden="true">
    {SWELLS.map(({ className, width, height, wave }, i) => (
      <svg key={className} className={className}>
        <pattern id={`${id}-swell${i}`} width={width} height={height} patternUnits="userSpaceOnUse">
          <path d={wave} fill="none" strokeLinecap="round" />
        </pattern>
        <rect width="100%" height="100%" fill={`url(#${id}-swell${i})`} />
      </svg>
    ))}
  </div>
));
