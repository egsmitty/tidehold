import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { GAME_TITLE } from '../shared/strings.ts';

document.title = GAME_TITLE;
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <h1>{GAME_TITLE}</h1>
  </StrictMode>,
);
