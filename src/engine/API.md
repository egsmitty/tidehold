# Engine contract

Import everything from `src/engine/index.ts`. Data shapes are in `types.ts`; ids index the tables in
`geometry.ts` (`HEXES`, `VERTICES`, `EDGES`, `COAST`, `edgeBetween`; positions use a hex side of 1).

```ts
createGame(config: GameConfig, seed: string, entropy?: number): { state: GameState; events: GameEvent[] }
createBoard(config, seed): Board                    // same board createGame will use; for previews
boardProblem(board): string | null                  // why a custom board can't be played
HARBOR_EDGES: EdgeId[9]                             // the only edges a harbor may use
applyAction(state, action): ApplyResult            // pure
applyInPlace(state, action, events?: GameEvent[]): RuleError | null // mutates; for search
cloneState(state): GameState
getLegalActions(state, player): Action[]
  // Lists every legal action except offerTrade, discard and counters, whose contents the caller
  // chooses. respondTrade accept/decline ARE listed. An empty list does not mean the player has
  // nothing to do: see playersToAct.
playersToAct(phase, activePlayer): PlayerId[]      // who the game is waiting for; [] when over
checkAction(state, action): RuleError | null       // why an action is illegal, as a sentence
getPlayerView(state, player): PlayerView
getVisibleEvents(events, player): GameEvent[]
stateFromView(view, hidden: { hands: ResourceCounts[]; devCards: DevCounts[]; deck: DevCard[];
  rng: number; eventDeck: number[] }): GameState   // a guessed full state, for bot search
supplyRates(state | view, player): ResourceCounts  // 2, 3 or 4 for each resource
pointsOf(state, player): PointBreakdown
canAfford(hand, cost): boolean; COSTS.road | settlement | city | devCard: ResourceCounts
emptyCounts(): ResourceCounts; countCards(counts): number; pips(number | null): number
TERRAIN_RESOURCE: Record<Terrain, Resource | null>
playReplay(replay): { state; events }
Rng, seedToState, nextFloat, nextInt, shuffle      // rng.ts, seeded generator
```

Bots (`src/bots/index.ts`):

```ts
type BotLevel = 'random' | 'weightedRandom' | 'easy' | 'medium' | 'hard' | 'advisor' | 'heuristic';
interface BotInput { view: PlayerView; history: GameEvent[] /* visible to this player */;
  legal: Action[]; rng: Rng; budget: { iterations: number; deadline?: () => boolean };
  personality?: Personality }
interface BotDecision { action: Action; explanation?: { label: string; value: number }[] }
interface Bot { decide(input: BotInput): BotDecision }
createBot(level: BotLevel): Bot
PERSONALITIES: Record<Personality, { name: string; blurb: string }>
type Personality = 'expander' | 'cityBuilder' | 'army' | 'balanced'
```
