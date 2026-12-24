import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/theme.css';
import './styles/base.css';
import './styles/new-game.css';
import './styles/game.css';
import './styles/tray.css';
import './styles/table.css';
import './styles/table-sizes.css';
import './styles/panels.css';
import './styles/guide.css';
import './styles/sheets.css';
import './styles/victory.css';
import './styles/motion.css';
import './styles/game-start.css';
import './styles/cuts.css';
import './styles/emotes.css';
import './styles/online.css';
import './styles/splash.css';
import { GAME_TITLE } from '../shared/strings.ts';
import { App } from './App.tsx';
import { ErrorBoundary } from './ErrorBoundary.tsx';

document.title = GAME_TITLE;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
