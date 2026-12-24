import { useEffect } from 'react';
import type { PlayerView } from '../../engine/types.ts';
import { GAME_TITLE } from '../../shared/strings.ts';
import { HUMAN, type GameTable } from '../game/controller.ts';
import type { Stage, StageSnapshot } from '../motion/stage.ts';

/** What the banner says there is to do. In the other phases a window lies where it would be. */
export const BANNER_TASKS: Partial<Record<PlayerView['phase']['kind'], string>> = {
  setupSettlement: 'Place a settlement',
  setupRoad: 'Place a road',
  beforeRoll: 'Roll the dice',
  movingRobber: 'Move the robber',
  actions: 'Trade, build or end your turn',
};

/** Announces your turn when the table opens, and takes the banner away as soon as you act. */
export const useTurnCues = (
  controller: GameTable,
  stage: Stage,
  banner: StageSnapshot['banner'],
  introOpen: boolean,
  yourMove: boolean,
): void => {
  // For whoever is looking at another window. The desktop app flashes in the taskbar as well.
  useEffect(() => {
    if (introOpen || !yourMove) return;
    document.title = `Your turn - ${GAME_TITLE}`;
    return () => {
      document.title = GAME_TITLE;
    };
  }, [introOpen, yourMove]);
  // The roll-off has just ended, or a saved game was opened: whose turn is it?
  useEffect(() => {
    const { view: now, yourMove } = controller.getSnapshot();
    const free = now.phase.kind in BANNER_TASKS;
    if (!introOpen && yourMove && free && now.activePlayer === HUMAN) stage.announce(HUMAN);
  }, [controller, stage, introOpen]);
  // The banner is in the way of nobody who already knows.
  const announcing = banner?.player === HUMAN;
  useEffect(() => {
    if (!announcing) return;
    const dismiss = () => stage.dismissBanner();
    addEventListener('pointerdown', dismiss);
    addEventListener('keydown', dismiss);
    return () => {
      removeEventListener('pointerdown', dismiss);
      removeEventListener('keydown', dismiss);
    };
  }, [announcing, stage]);
};
