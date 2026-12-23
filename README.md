# Tidehold

A hex-island trading and building game for one person against two or three computer players. It runs
entirely in the browser: no server, no account, nothing sent anywhere.

## Play

You need Node 20.19 or newer.

```
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173), choose your opponents and press **Start
game**. _How to play_ on the first screen explains the rules, and `?` during a game lists the keys.

- **Opponents:** two or three, each Easy, Medium or Hard.
- **Boards:** Classic, random tiles, random tiles and numbers, or one you make in the editor.
- **House rules:** friendly robber, event deck, market day.
- **Settings:** computer speed, sound, reduced motion, hints and study mode, which shows how the
  computer players judged their moves.

The game saves itself after every move. Close the tab and press _Resume_ when you come back. _Menu_
exports a game as a small file, which can be imported again.

Dice are drawn fresh from the browser's secure random source at every roll. Nobody, including the
computer players, can know a roll in advance.

## Work on it

| Command                                          | What it does                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `npm run verify`                                 | Types, lint, tests and build. Run before every commit                          |
| `npm run test:browser`                           | Plays the real game in Chromium. First time: `npx playwright install chromium` |
| `npm run sim -- --games 1000 --check`            | Random games, with every rule invariant checked after every move               |
| `npm run bench -- --quick`                       | How strong the computer players are; `--full` takes about 25 minutes           |
| `npm run tune -- --generations 5 --level medium` | Searches for better evaluation weights                                         |

Where to read next:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together
- [docs/AI.md](docs/AI.md): how the computer players think, and how strong they are
- [DECISIONS.md](DECISIONS.md): choices made along the way, and why
- [SPEC.md](SPEC.md): what the game is meant to be
