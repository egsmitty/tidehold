# How Tidehold fits together

Tidehold is a game engine with two kinds of customers: an interface for people and programs that
play. The engine knows every rule; nothing else does.

```mermaid
flowchart LR
  subgraph Browser
    UI["src/ui<br/>screens, board, controller"]
    Client["src/worker/client.ts"]
    Worker["src/worker/bot.worker.ts<br/>(its own thread)"]
  end
  Engine["src/engine<br/>rules, state, replays"]
  Bots["src/bots<br/>evaluation, search"]
  Sim["sim<br/>tournaments, tuning"]

  UI -- "actions" --> Engine
  Engine -- "views, visible events" --> UI
  UI -- "view + history" --> Client --> Worker --> Bots
  Bots -- "one action" --> UI
  Sim --> Engine
  Sim --> Bots
  Bots -- "try out moves" --> Engine
```

ESLint enforces the arrows: an import that goes the wrong way fails `npm run verify`.

## The engine (`src/engine`)

The whole game is one plain object, `GameState`, and one function, `applyAction(state, action)`. It
returns a new state and a list of events, or the reason the action is illegal. It never changes its
input, reads the clock or touches the page.

| File                     | Job                                                     |
| ------------------------ | ------------------------------------------------------- |
| `types.ts`               | The vocabulary: state, actions, events, views           |
| `geometry.ts`            | The fixed shape of the island and which parts touch     |
| `board.ts`               | The four board modes, and checks for custom boards      |
| `check.ts`               | Is this action legal, and if not, why?                  |
| `apply.ts`               | What each action does                                   |
| `legal.ts`               | Lists the legal actions                                 |
| `queries.ts`, `roads.ts` | Questions about a position: rates, points, longest road |
| `view.ts`                | What each player may know                               |
| `replay.ts`              | Rebuilds a game from its seed and actions               |

**The turn is a state machine.** `state.phase` is always exactly one of a dozen kinds, such as
`beforeRoll`, `discarding` or `tradePending`, and each carries only the data it needs. There is no
way to be "rolling and trading at once", because no phase says so.

**Checking and doing are separate.** `checkAction` explains problems in sentences, and the
interface shows those same sentences on disabled buttons. So the interface never has to know a
rule.

**Two ways to apply.** `applyInPlace` holds the logic and changes the state it is given, which
keeps bot search quick. `applyAction` copies first. A test plays random games both ways and
compares every step.

## Randomness

Boards come from a visible seed. Dice are different: the browser draws fresh random bits at the
moment of each roll and puts them in the action (`entropy`). The engine stays predictable, a saved
game replays exactly, and nobody can know a roll before it happens. Benchmarks leave the entropy
out, so their results can be repeated.

## Secrets

`getPlayerView` and `getVisibleEvents` are the only ways out of the engine for anything that a
player sees. Bots and screens never receive the full state. (The search may build full states of its own, by
guessing what it can't see.) One test swaps around everything a
player can't see and checks that their view does not change; another checks that bots still make the
same decision.

## Bots (`src/bots`)

A bot gets a view, the public history, its legal actions and its own random generator, and returns
one action. [AI.md](AI.md) explains how they think. In the browser they run in a Web Worker. If a
bot crashes or takes too long, `client.ts` restarts the worker and plays a legal fallback, so the
game never freezes.

## Online rooms (`src/ui/online`)

`GameTable` in `controller.ts` is what the screens need from a game. Alone, `GameController` provides
it; online, `OnlineGame` does, from what the host sends.

- `host.ts` (`RoomHost`) is the referee: seats, rules, bots and saving. It knows nothing about screens.
- `client.ts` (`RoomClient`) holds one player's place and gets back in after a lost connection.
- `clock.ts` is the host's stopwatch for the turn timer. `offers.ts` holds the limits on trade offers, which
  the host enforces.
- `protocol.ts` lists every message. `peer.ts` carries them between computers, `localLink.ts` within
  the host's own. Tests use `localLink` too.
- `seats.ts` turns views, events and moves so that every player is seat 0 on their own screen.

`app/main.js` is the desktop app: a window around the built game.

## Movement (`src/ui/motion`)

The engine knows no time. `scene.ts` plans what a move looks like and when, `stage.ts` plays it, and
the screens draw the table as it is at that moment. `tumble.ts` rolls dice that were thrown by hand; the
numbers they show were already decided by the engine.

## Saving

A save is a replay: the options, the seed and the list of actions. Loading one plays it through the
engine, so a damaged or edited file is refused at the first illegal action instead of half-loading.
