import { LittleIsland } from '../components/LittleIsland.tsx';
import { BackButton } from './BackButton.tsx';

interface ConnectingProps {
  title: string;
  /** Why it failed; until then the island keeps building itself. */
  problem?: string | null;
  onBack?: () => void;
}

/** While a room is being opened or looked for, and when that did not work. */
export const Connecting = ({ title, problem = null, onBack }: ConnectingProps) => (
  <div className="entrance connecting">
    {onBack && <BackButton onClick={onBack} />}
    <h2>{problem ? 'Not connected' : title}</h2>
    {!problem && <LittleIsland loop />}
    <p className={problem ? 'notice' : undefined} role="status">
      {problem ?? 'This can take a few seconds.'}
    </p>
  </div>
);
