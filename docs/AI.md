# How the computer players think

Every bot gets the same thing a person would: what is visible from its seat, the public history and
its legal moves. None of them ever see a hidden card, and tests prove it by dealing the hidden cards
again and checking that the decision stays the same.

| Level                  | How it plays                                                                                                                                           |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Random, WeightedRandom | Yardsticks for testing; not offered in the game                                                                                                        |
| Easy                   | The evaluation below, with a lot of misjudgment                                                                                                        |
| Medium                 | The same, with less misjudgment. Doesn't count cards                                                                                                   |
| Hard                   | Thinks about half its decisions through: counts cards, judges exactly and plays its best ideas forward. Plays the rest on gut feeling, as Medium would |
| Advisor                | Hard without the lapses. Powers _Suggest a move_; not an opponent                                                                                      |

## Judging a position

`evaluate.ts` turns a position into about 25 numbers: expected cards of each resource, how varied
they are, open building spots, how close the hand is to a purchase, the road and army races, and so
on. `weights.ts` says how much each is worth early, midway and late in the game. The score is the
sum. A move is judged by the position it leads to.

This is easy to read, quick (a couple of milliseconds a move) and easy to explain, which is why
study mode can show the breakdown.

**Counting cards** (`counting.ts`): most cards change hands in public, so a careful player can work
out most of what others hold. Robberies hide a card, so the counter keeps the possibilities.

**Trading** (`trading.ts`): a bot compares each side's position before and after a deal. When
answering an offer it wants a gain that clearly exceeds its partner's; when choosing among answers to
its own offer, a clear gain for itself is enough. It refuses to help anyone close to winning, and won't
pay more than the supply would charge for a card the supply has. Undoing a trade is worth exactly
what the trade cost, so a chain of trades can't milk it.

**Medium is held back on purpose.** Its unsoftened version is called `FULL_STRENGTH`. To make Medium
harder or easier, change `noise` in `position.ts`.

## Searching ahead (Advisor, and Hard when it is paying attention)

Two approaches were built and measured. Win rates are against three of the strongest non-searching
bot at that time, so 25% is an even match.

| Approach                                                                  | Win rate     | Games                 |
| ------------------------------------------------------------------------- | ------------ | --------------------- |
| A. Plan the whole turn: try sequences of builds and trades, judge the end | 21% to 26.5% | 80 to 200 per setting |
| B. Playouts, judged by the hand-made weights                              | 28%          | 64                    |
| B. Playouts, judged by weights learned from who won                       | 32.5% to 39% | 160 per setting       |

A gained nothing: judging one move at a time already finds nearly every good sequence. Its code was
removed. B looks past the end of the turn, which A can't.

How B decides (`src/bots/search`):

1. **Shortlist.** The evaluation picks up to six moves. Its favorite is the "instinct".
2. **Guess** (`guess.ts`). Deal the hidden cards in a way that fits everything seen so far.
3. **Play out** (`playout.ts`). Make the move, then let a quick rule-based player take every seat
   for 16 turns. One playout takes about 3 ms.
4. **Judge** (`outlook.ts`). Estimate the chance of winning from where things ended up.
5. **Repeat** up to 300 times with new guesses, dropping moves that fall clearly behind.
6. **Overrule** the instinct only if another move is ahead by more than the noise.

Three things made the difference:

- **Shared luck.** In each round all moves face the same guess and the same dice, so the comparison
  is about the moves. Without this, dice swamp the small differences.
- **The same horizon.** Ending the turn once looked good only because its playouts ran a turn
  longer. The last turn is now fixed before the move is made, and Hard went from losing nearly
  every game to winning.
- **Learned judgment.** The weights in `outlook.ts` come from `npm run learn`: a logistic model fitted to about
  160,000 positions from 2,400 games between full-strength bots, some of them erring on purpose. On 600 games held back it named the
  eventual winner 52% of the time, against 48.5% for the hand-made weights. They only work for judging
  a playout. Used to choose moves directly they win just 14%, because they describe what winners
  have rather than what to do next.

More thinking helped little, so the browser and the benchmark both use 300 playouts. A decision also
stops after about 1.2 seconds on a slow computer.

## Results

`npm run bench -- --full`: 1,000 games per row, one bot against three, taking every seat on each of
250 random boards. Measured after computer players were limited to one offer a turn.

| Matchup                             | Win rate | 95% interval  | Target       |
| ----------------------------------- | -------- | ------------- | ------------ |
| Medium against three Random         | 100.0%   | 99.6 to 100.0 | at least 95% |
| Medium against three WeightedRandom | 99.9%    | 99.4 to 100.0 | at least 85% |
| Hard against three Medium           | 43.3%    | 40.3 to 46.4  | at least 35% |
| Easy against three Medium           | 10.3%    | 8.6 to 12.3   | at most 20%  |

**Both opponents are softened**, so that a person can compete. Medium was softened after the targets
were set, which makes Hard's target easier to reach. The search itself was therefore also tested at
full strength: the advisor won **34.8%** (31.1 to 38.7, 600 games) against three full-strength bots
that don't search, where 25% is even (`npm run bench -- --full --only advisor-heuristic --games 600`).

From the other side of the table, a Medium bot beat three Hard opponents in 12.3% of games
(9.4 to 15.8, `--only medium-hard --games 400`). `HARD_LAPSES` in `src/bots/index.ts` is the dial: 0 never lapses, 1 is Medium.

## Limits

- Hard searches building, the robber, knights and the opening. Trades, discards and the choices
  inside Harvest and Monopoly come from the evaluation.
- The quick player in the playouts trades only with the supply.
- Strength was measured between bots. How each level feels to a person is a matter of playing.
