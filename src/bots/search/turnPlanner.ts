/**
 * Search approach A: look through whole sequences of our own actions this turn, and judge where
 * each one ends by averaging over every total the next roll could show.
 */
import {
  type Action,
  type GameState,
  type PlayerId,
  applyInPlace,
  cloneState,
  createGame,
  getLegalActions,
} from '../../engine/index.ts';
import type { Position } from '../position.ts';
import { evaluate } from '../evaluate.ts';
import { winChance } from './playout.ts';

/** Generator states that make the next roll show each total, found once by trying them. */
const findRolls = (): { entropy: number; chance: number }[] => {
  const { state } = createGame(
    {
      playerCount: 3,
      boardType: 'classic',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
    },
    'rolls',
  );
  state.phase = { kind: 'beforeRoll' };
  state.turn = 1;
  const found = new Map<number, number>();
  for (let entropy = 0; found.size < 11; entropy++) {
    const next = cloneState(state);
    applyInPlace(next, { player: next.activePlayer, type: 'roll', entropy });
    const total = next.dice![0] + next.dice![1];
    if (!found.has(total)) found.set(total, entropy);
  }
  return [...found].map(([total, entropy]) => ({
    entropy,
    chance: (6 - Math.abs(7 - total)) / 36,
  }));
};
let rolls: ReturnType<typeof findRolls> | undefined;

/** The average chance of winning after ending the turn here and seeing the next roll. */
const afterNextRoll = (
  state: GameState,
  me: PlayerId,
  judge: (state: GameState) => number,
): number => {
  if (state.phase.kind === 'gameOver') return judge(state);
  const ended = cloneState(state);
  // Mid-robber or mid-card positions can't end the turn yet, so judge them as they stand.
  if (applyInPlace(ended, { player: me, type: 'endTurn' }) || ended.phase.kind === 'gameOver')
    return judge(ended);
  rolls ??= findRolls();
  let value = 0;
  for (const { entropy, chance } of rolls) {
    const next = cloneState(ended);
    applyInPlace(next, { player: next.activePlayer, type: 'roll', entropy });
    value += chance * judge(next);
  }
  return value;
};

const WORTH_PLANNING = new Set(['buildRoad', 'buildSettlement', 'buildCity', 'supplyTrade']);

/** Best-first search over sequences. Each expanded position costs one iteration. */
export const planTurn = (
  { state: start, me, weights, input: { budget } }: Position,
  firstMoves: Action[],
  spread: number,
): Action => {
  // A spread of 0 means: judge by our own evaluation alone.
  const judge = (state: GameState) =>
    spread > 0 ? winChance(state, me, weights, spread) : evaluate(state, me, weights);

  interface Node {
    state: GameState;
    root: number;
    value: number;
  }
  const best = firstMoves.map(() => -Infinity);
  const open: Node[] = [];
  const seen = new Set<string>();
  const visit = (state: GameState, root: number) => {
    // Building A then B reaches the same place as B then A.
    const { hand, stock } = state.players[me]!;
    let places = 0;
    for (let e = 0; e < state.roads.length; e++)
      if (state.roads[e] === me) places = (places * 73 + e + 1) % 2147483647;
    for (let v = 0; v < state.buildings.length; v++)
      if (state.buildings[v]?.player === me)
        places = (places * 61 + v + (state.buildings[v]!.kind === 'city' ? 100 : 1)) % 2147483647;
    const key = `/${places}/${Object.values(hand).join()}/${Object.values(stock).join()}`;
    if (seen.has(`${root}${key}`)) return;
    seen.add(`${root}${key}`);
    const value = afterNextRoll(state, me, judge);
    best[root] = Math.max(best[root]!, value);
    open.push({ state, root, value });
  };

  firstMoves.forEach((move, root) => {
    const next = cloneState(start);
    if (move.type !== 'endTurn') applyInPlace(next, move);
    visit(next, root);
  });
  for (let used = 0; used < budget.iterations && open.length > 0; used++) {
    if (budget.deadline?.()) break;
    let pick = 0;
    for (let i = 1; i < open.length; i++) if (open[i]!.value > open[pick]!.value) pick = i;
    const [node] = open.splice(pick, 1);
    if (firstMoves[node!.root]!.type === 'endTurn' || node!.state.phase.kind !== 'actions')
      continue;
    for (const move of getLegalActions(node!.state, me)) {
      if (!WORTH_PLANNING.has(move.type)) continue;
      const next = cloneState(node!.state);
      applyInPlace(next, move);
      visit(next, node!.root);
    }
  }
  return firstMoves[best.indexOf(Math.max(...best))]!;
};
