import type { Action } from '../../engine/types.ts';
import type { GameTable, GameSnapshot } from '../game/controller.ts';

export interface PanelProps {
  snapshot: GameSnapshot;
  controller: GameTable;
  /** Plays a move and closes whatever tool was open. */
  act: (action: Action) => void;
}
