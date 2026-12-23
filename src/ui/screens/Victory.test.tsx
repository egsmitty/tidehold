import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { PointBreakdown } from '../../engine/types.ts';
import type { GameSnapshot } from '../game/controller.ts';
import { Victory } from './Victory.tsx';

/** The text of the result when these players finish with these points and unplayed cards. */
const result = (totals: number[], devCounts: number[], winner: number): string => {
  const points = totals.map((total): PointBreakdown => ({
    settlements: total,
    cities: 0,
    longestRoad: 0,
    largestArmy: 0,
    victoryCards: 0,
    total,
  }));
  const snapshot = {
    setup: { seed: 'cove' },
    events: [{ type: 'gameWon', winner, points }],
    view: {
      config: { boardType: 'classic', playerCount: totals.length },
      players: devCounts.map((devCount) => ({ devCount })),
    },
  } as unknown as GameSnapshot;
  const nothing = () => undefined;
  const page = renderToStaticMarkup(
    <Victory
      snapshot={snapshot}
      onRematch={nothing}
      onSameBoard={nothing}
      onExport={() => ''}
      onViewBoard={nothing}
      onNewGame={nothing}
    />,
  );
  return page.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
};

it('states a place only when it is certain', () => {
  expect(result([6, 10, 5, 4], [3, 0, 0, 0], 1)).toContain('You came 2nd with 6 points.');
  const open = result([6, 10, 5, 4], [0, 0, 2, 0], 1);
  expect(open).toContain('You came 2nd or 3rd with 6 points.');
  expect(open).toMatch(/Tobias .*?hidden at least 5/);
});

it('shows a tie as a tie, whoever sits first', () => {
  const tie = result([6, 10, 6, 4], [0, 0, 0, 0], 1);
  expect(tie).toContain('You tied for 2nd with 6 points.');
  expect(tie.match(/Tied 2nd/g)).toHaveLength(2);
  expect(tie).toContain('4th Ines');
  expect(tie).not.toContain('at least');
});
