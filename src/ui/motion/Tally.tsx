import { useEffect, useState } from 'react';

/** A number that gives a little jump when it changes, but not when it first appears. */
export const Count = ({ value, flash = false }: { value: number; flash?: boolean }) => {
  const [first] = useState(value);
  const [changed, setChanged] = useState(false);
  if (value !== first && !changed) setChanged(true);
  return (
    <b key={value} className={`count${changed ? ' is-new' : ''}${flash ? ' count-flash' : ''}`}>
      {value}
    </b>
  );
};

const STEP_MS = 170;

/** Points, counted up one at a time with a flash for each. */
export const Tally = ({ value, tempo }: { value: number; tempo: number }) => {
  const [shown, setShown] = useState(value);
  // Losing points, or having no time for a show, takes effect at once.
  if (shown !== value && (tempo === 0 || value < shown)) setShown(value);
  useEffect(() => {
    if (shown >= value) return;
    const timer = setTimeout(() => setShown(shown + 1), STEP_MS * tempo);
    return () => clearTimeout(timer);
  }, [shown, value, tempo]);
  return <Count value={shown} flash />;
};
