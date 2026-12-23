import { useEffect, useRef, type RefObject } from 'react';
import type { PlayerView } from '../../engine/types.ts';
import { focusQuietly } from '../components/tips.ts';
import type { Tool } from './Tray.tsx';

interface TableFocus {
  boardArea: RefObject<HTMLElement | null>;
  /** Spots on the board are waiting for a choice. */
  placing: boolean;
  canRoll: boolean;
  tool: Tool | null;
  phaseKind: PlayerView['phase']['kind'];
  freeRoads: number | null;
}

/** Keeps the keyboard focus somewhere useful as spots and buttons come and go. */
export const useTableFocus = ({
  boardArea,
  placing,
  canRoll,
  tool,
  phaseKind,
  freeRoads,
}: TableFocus): void => {
  // Keyboard players start on the first legal spot. Losing focus to a vanished button is worse.
  useEffect(() => {
    if (!placing) return;
    const spot = boardArea.current?.querySelector<SVGElement>('[data-target][tabindex="0"]');
    if (!document.querySelector('dialog[open]')) spot?.focus({ preventScroll: true });
  }, [placing, phaseKind, freeRoads, tool, boardArea]);
  // When the spots or the Roll button go away, so does the focus. It goes back to the build button
  // that was used, or to a place in the tray where a stray Enter does no harm.
  const lastTool = useRef<Tool | null>(null);
  useEffect(() => {
    if (tool) lastTool.current = tool;
  }, [tool]);
  useEffect(() => {
    if (placing || canRoll) return;
    const button = document.querySelector<HTMLElement>(`[data-tool="${lastTool.current}"]`);
    lastTool.current = null;
    if (document.activeElement === document.body)
      focusQuietly(button ?? document.querySelector<HTMLElement>('[data-home]'));
  }, [placing, canRoll]);
};
