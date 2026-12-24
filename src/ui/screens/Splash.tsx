import { useEffect, useState } from 'react';
import { GAME_TITLE } from '../../shared/strings.ts';
import { LittleIsland } from '../components/LittleIsland.tsx';

const LENGTH_MS = 2400;
/** Set to "off" to open without the animation. The browser tests do. */
const SPLASH_KEY = 'tidehold.splash';

/** Once each time the game is opened, not again when the page is only reloaded. */
export const wantsSplash = (): boolean => {
  try {
    return (
      localStorage.getItem(SPLASH_KEY) !== 'off' && sessionStorage.getItem(SPLASH_KEY) === null
    );
  } catch {
    return false;
  }
};

/** The island falls into place out of the sea, and the name rises. Any click or key moves on. */
export const Splash = ({ onDone }: { onDone: () => void }) => {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    sessionStorage.setItem(SPLASH_KEY, 'shown');
    const timer = setTimeout(() => setLeaving(true), LENGTH_MS);
    const skip = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      setLeaving(true);
    };
    addEventListener('click', skip, true);
    addEventListener('keydown', skip, true);
    return () => {
      clearTimeout(timer);
      removeEventListener('click', skip, true);
      removeEventListener('keydown', skip, true);
    };
  }, []);
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(onDone, 380);
    return () => clearTimeout(timer);
  }, [leaving, onDone]);
  return (
    <div
      className="splash"
      data-leaving={leaving}
      role="status"
      aria-label={`Opening ${GAME_TITLE}`}
    >
      <LittleIsland />
      <p className="splash-title" aria-hidden="true">
        {GAME_TITLE}
      </p>
      <div className="splash-bar" aria-hidden="true">
        <i />
      </div>
    </div>
  );
};
