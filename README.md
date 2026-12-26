# Tidehold

A hex-island trading and building game, alone against computer players or online with friends. It
runs as a desktop app or in the browser, without accounts or a game server.

## The desktop app

Two files to send to friends as they are:

- **Windows:** `release/Tidehold-Setup.exe`, made by `npm run app`.
- **Mac:** `release/Tidehold-Mac.dmg`. GitHub builds it, because that takes a Mac: run the _Mac app_
  workflow (`gh workflow run mac-app.yml`), then download `tidehold-mac` from the finished run.

Neither is signed, so both systems warn the first time. On Windows choose _More info_, _Run anyway_. On
a Mac try to open it once, then choose _Open Anyway_ in _System Settings_, _Privacy & Security_. F11
switches to full screen on Windows.

## Play with friends

Everyone needs a copy of the game, all of the same version. One person chooses _Play online_, _Create a room_ and reads out the
five-letter code; the others type it in and join. Bots fill the empty seats.
Everyone picks a color and a logo; what someone has taken is locked for the others.

- The game runs on the host's computer, so the host keeps it open. _Save For Later_ keeps the room:
  the host reopens it and the others join with the same code. If the host's computer fails, the game is
  still saved up to the last move, and can be reopened in the same way.
- Whoever loses the connection keeps their seat and gets back in by themselves. After 45 seconds a bot
  plays for them until they are back.
- The host alone chooses the board, the rules and the game speed, and can set a turn timer of 60, 90 or
  120 seconds. Speed and timer can also be changed during a game.
- Everyone rolls their own dice to see who starts. There is no coach or other help online, and each
  player can make three trade offers a turn, with up to four cards on each side.
- Two computers find each other through the free public service of [PeerJS](https://peerjs.com). It
  sees the room code and network addresses. Names and moves go straight between the players, encrypted.
  Some strict office or school networks block that.

## Play in the browser

You need Node 20.19 or newer.

```
npm install
npm run dev
```

Open the address it prints (usually http://localhost:5173), choose your opponents and press **Start
game**. _How to play_ on the first screen explains the rules, and `?` during a game lists the keys.

- **Opponents:** two or three, each Easy, Medium or Hard.
- **Boards:** Classic, random tiles, random tiles and numbers, or one you make in the editor.
- **House rules:** friendly robber, event deck, market day, trade first then build.
- **Dice:** pick them up, shake and throw them, click them, or press _Roll dice_.
- **Settings:** game speed, sound, big moments, emotes, reduced motion, the tutorial or the coach, and
  study mode, which shows how the computer players judged their moves.

The game saves itself after every move. Close the tab and press _Resume_ when you come back. _Menu_
exports a game as a small file, which can be imported again.

Dice are drawn fresh from the browser's secure random source at every roll. Nobody, including the
computer players, can know a roll in advance, and how the dice are thrown makes no difference.

## Work on it

| Command                                          | What it does                                                                   |
| ------------------------------------------------ | ------------------------------------------------------------------------------ |
| `npm run verify`                                 | Types, lint, tests and build. Run before every commit                          |
| `npm run app`                                    | The Windows installer, in `release/`                                           |
| `npm run test:browser`                           | Plays the real game in Chromium. First time: `npx playwright install chromium` |
| `npm run sim -- --games 1000 --check`            | Random games, with every rule invariant checked after every move               |
| `npm run bench -- --quick`                       | How strong the computer players are; `--full` takes about 25 minutes           |
| `npm run tune -- --generations 5 --level medium` | Searches for better evaluation weights                                         |

Where to read next:

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the pieces fit together
- [docs/AI.md](docs/AI.md): how the computer players think, and how strong they are
- [DECISIONS.md](DECISIONS.md): choices made along the way, and why
- [SPEC.md](SPEC.md): what the game is meant to be
