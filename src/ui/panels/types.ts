import type { Action } from '../../engine/types.ts';
import type { GameController, GameSnapshot } from '../game/controller.ts';

export interface PanelProps {
  snapshot: GameSnapshot;
  controller: GameController;
  /** Plays a move and closes whatever tool was open. */
  act: (action: Action) => void;
}
