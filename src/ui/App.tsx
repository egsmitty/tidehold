import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createBotClient } from '../worker/client.ts';
import { quietTipsAfterUse } from './components/tips.ts';
import { GameController, type GameTable } from './game/controller.ts';
import { downloadJson } from './game/download.ts';
import { loadSavedGame, type GameSetup, type RestoredGame } from './game/saves.ts';
import { randomSeed } from './game/seeds.ts';
import { loadSettings, saveSettings, type Guide, type Settings } from './game/settings.ts';
import { saveSeen } from './guide/seen.ts';
import { OnlineScreen } from './online/OnlineScreen.tsx';
import { RoomEnded, RoomNotice } from './online/RoomNotice.tsx';
import { SharedRollOff } from './online/SharedRollOff.tsx';
import { useOnline, useRoomState } from './online/useOnline.ts';
import { seatComputers } from '../shared/seating.ts';
import { Game } from './screens/Game.tsx';
import { GameStart } from './screens/GameStart.tsx';
import { Splash, wantsSplash } from './screens/Splash.tsx';
import { HowToPlay } from './screens/HowToPlay.tsx';
import { NewGame } from './screens/NewGame.tsx';
import { RollOff } from './screens/RollOff.tsx';
import { GameMenu, SettingsSheet, type MenuTab } from './screens/Sheets.tsx';
import { Victory } from './screens/Victory.tsx';
import { WinPlank } from './screens/WinPlank.tsx';
import { PACE } from './motion/stage.ts';
import { createSound, type Sound } from './sound/index.ts';

const MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const watchMotion = (onChange: () => void) => {
  const query = matchMedia(MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

const FIRST_GAME = (): GameSetup => ({
  config: {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  seed: randomSeed(),
  opponents: ['easy', 'easy', 'easy'],
});

interface TableProps {
  controller: GameTable;
  settings: Settings;
  sound: Sound;
  reducedMotion: boolean;
  tempo: number;
  pace: number;
  onMenu: (tab: MenuTab) => void;
  onNoTrades: (noTrades: boolean) => void;
  onGuide: (guide: Guide) => void;
  onShowLog: (showLog: boolean) => void;
  onPlay: (setup: GameSetup) => void;
  onLeave: () => void;
  /** Online, the host brings everyone back to the room after a game. */
  onRoom?: (() => void) | undefined;
  roomNotice?: ReactNode;
}

/** One game from the roll-off to the result. */
const Table = ({ controller, onMenu, onPlay, onLeave, onRoom, ...rest }: TableProps) => {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [viewingBoard, setViewingBoard] = useState(false);
  const over = snapshot.view.phase.kind === 'gameOver';
  /** A game that was over when it was opened goes straight to its result. */
  const [ending, setEnding] = useState<'moment' | 'plank' | 'results'>(over ? 'results' : 'moment');
  const [arriving] = useState(!over);
  /** The deck is being shuffled, after the roll-off and before the first move. */
  const [starting, setStarting] = useState(false);
  const begin = useCallback(() => {
    setStarting(false);
    controller.begin();
  }, [controller]);
  const showResults = useCallback(() => setEnding('results'), []);
  const won = snapshot.events.findLast((event) => event.type === 'gameWon');
  const { pace, reducedMotion } = rest;
  const shuffle = useCallback(() => {
    if (pace === 0) controller.begin();
    else setStarting(true);
  }, [pace, controller]);

  if (over && ending === 'results' && !viewingBoard)
    return (
      <Victory
        snapshot={snapshot}
        arriving={arriving}
        onRoom={onRoom}
        onRematch={() => onPlay({ ...controller.setup, seed: randomSeed() })}
        onSameBoard={() => onPlay(controller.setup)}
        onExport={() =>
          downloadJson(`tidehold-${controller.setup.seed}`, controller.exportReplay())
        }
        onViewBoard={() => setViewingBoard(true)}
        onNewGame={onLeave}
      />
    );
  return (
    <>
      <Game
        controller={controller}
        onMenu={(tab = 'settings') => onMenu(tab)}
        onWinShown={() => setEnding('plank')}
        {...rest}
      />
      {won && ending === 'plank' && (
        <WinPlank
          won={won}
          events={snapshot.events}
          still={reducedMotion}
          sound={rest.sound}
          onDone={showResults}
        />
      )}
      {snapshot.introOpen && !starting && snapshot.online && (
        <SharedRollOff
          events={snapshot.events}
          room={snapshot.online}
          thrown={snapshot.thrown}
          pace={pace}
          still={reducedMotion}
          sound={rest.sound}
          onThrow={() => controller.throwDice()}
          onBegin={shuffle}
        />
      )}
      {snapshot.introOpen && !starting && !snapshot.online && (
        <RollOff
          events={snapshot.events}
          pace={rest.pace}
          still={rest.reducedMotion}
          sound={rest.sound}
          onBegin={shuffle}
        />
      )}
      {starting && (
        <GameStart
          pace={pace / PACE.medium}
          still={reducedMotion}
          sound={rest.sound}
          onDone={begin}
        />
      )}
      {over && ending === 'results' && (
        <button
          type="button"
          className="button button-primary back-to-results"
          onClick={() => setViewingBoard(false)}
        >
          Back to the results
        </button>
      )}
    </>
  );
};

export const App = () => {
  const [opening, setOpening] = useState(wantsSplash);
  const opened = useCallback(() => setOpening(false), []);
  /** A game against the computer. */
  const [solo, setSolo] = useState<GameTable | null>(null);
  const [saved, setSaved] = useState(loadSavedGame);
  const [previous, setPrevious] = useState<GameSetup | null>(null);
  const [settings, setSettings] = useState(loadSettings);
  const [sheet, setSheet] = useState<MenuTab | null>(null);
  const [sound] = useState(createSound);
  const systemReduced = useSyncExternalStore(watchMotion, () => matchMedia(MOTION_QUERY).matches);
  const reducedMotion = settings.reducedMotion || systemReduced;
  const online = useOnline();
  const [atDoor, setAtDoor] = useState(false);
  const room = useRoomState(online.session);
  const controller: GameTable | null = room?.game ?? solo;
  /** Among people the host's choice counts for everyone, so that they all see the same game. */
  const speed = room?.room?.speed ?? settings.speed;
  const changeSettings = (next: Settings) => {
    if (!room) return setSettings(next);
    online.session?.host?.setSpeed(next.speed);
    // The speed of games against the computer stays as it was.
    setSettings({ ...next, speed: settings.speed });
  };
  /** How long things take; without motion, results are still shown for a while. */
  const pace = PACE[speed];
  /** The same for movement, which reduced motion turns off. */
  const tempo = reducedMotion ? 0 : pace;

  useEffect(() => {
    saveSettings(settings);
    sound.setEnabled(settings.sound);
    controller?.setSpeed(speed);
    controller?.setNoTrades(settings.noTrades);
  }, [settings, speed, sound, controller]);

  // The computer players wait while something lies over the table.
  const reading = sheet !== null;
  useEffect(() => controller?.setPaused(reading), [controller, reading]);

  // A menu left open must not lie over the lobby when the host ends the game.
  const playing = controller !== null;
  useEffect(() => {
    if (!playing) setSheet(null);
  }, [playing]);

  useEffect(quietTipsAfterUse, []);

  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'full';
    document.documentElement.style.setProperty('--tempo', String(tempo));
  }, [reducedMotion, tempo]);

  const open = (setup: GameSetup, restored?: RestoredGame) => {
    solo?.dispose();
    const next = new GameController(setup, createBotClient(), restored, createBotClient);
    next.setSpeed(settings.speed);
    setPrevious(next.setup);
    setSolo(next);
    if (!next.getSnapshot().introOpen) next.begin();
  };
  const resume = (game: RestoredGame) => {
    const { config, seed, opponents, personalities } = game.saved;
    open({ config, seed, opponents, ...(personalities && { personalities }) }, game);
  };
  const leave = () => {
    if (online.session) {
      online.leave();
      seatComputers();
    }
    solo?.dispose();
    setSolo(null);
    setSheet(null);
    setSaved(loadSavedGame());
  };
  const quit = () => {
    online.session?.host?.close(true);
    controller?.abandon();
    leave();
  };
  const close = () => setSheet(null);
  const guideBy = (guide: Guide) => setSettings((old) => ({ ...old, guide }));
  /** A first game: an easy table on the beginner island, with every lesson still to come. */
  const learn = () => {
    saveSeen([]);
    guideBy('tutorial');
    open(FIRST_GAME());
  };

  const isHost = Boolean(online.session?.host);
  const ended = room?.status === 'closed' || room?.status === 'refused';
  /** A finished game stays open to look at, even when the room has gone. */
  const gameOver = controller?.getSnapshot().view.phase.kind === 'gameOver';

  /** Closing the window would stop the game for the others too. */
  const needed =
    isHost &&
    !gameOver &&
    (room?.room?.seats.some(({ kind }, id) => id > 0 && kind === 'person') ?? false);
  useEffect(() => {
    if (!needed) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener('beforeunload', ask);
    return () => removeEventListener('beforeunload', ask);
  }, [needed]);

  return (
    <>
      {controller ? (
        <Table
          key={controller.id}
          controller={controller}
          settings={settings}
          sound={sound}
          reducedMotion={reducedMotion}
          tempo={tempo}
          pace={pace}
          onMenu={setSheet}
          onNoTrades={(noTrades) => setSettings((old) => ({ ...old, noTrades }))}
          onGuide={guideBy}
          onShowLog={(log) => setSettings((old) => ({ ...old, log }))}
          onPlay={open}
          onLeave={leave}
          onRoom={isHost ? () => online.session!.host!.backToRoom() : undefined}
          roomNotice={room && <RoomNotice room={room} host={online.session!.host} />}
        />
      ) : online.session || atDoor ? (
        <OnlineScreen
          online={online}
          reducedMotion={reducedMotion}
          onBack={() => setAtDoor(false)}
          onLeave={leave}
        />
      ) : (
        <NewGame
          saved={saved}
          previous={previous}
          reducedMotion={reducedMotion}
          onStart={open}
          onResume={resume}
          onLearn={learn}
          onOnline={() => setAtDoor(true)}
          onRules={() => setSheet('rules')}
          onSettings={() => setSheet('settings')}
        />
      )}
      {!controller && sheet === 'rules' && <HowToPlay onClose={close} />}
      {!controller && sheet === 'settings' && (
        <SettingsSheet settings={settings} onChange={setSettings} onClose={close} />
      )}
      {controller && sheet && (
        <GameMenu
          controller={controller}
          tab={sheet}
          onTab={setSheet}
          settings={{ ...settings, speed }}
          onSettings={changeSettings}
          onImport={(game) => {
            close();
            resume(game);
          }}
          onLeave={leave}
          onQuit={quit}
          online={room && (isHost ? 'host' : 'guest')}
          timer={
            room?.room
              ? {
                  limit: room.room.turnLimit,
                  onChange: (limit) => online.session?.host?.setTurnLimit(limit),
                }
              : null
          }
          onClose={close}
        />
      )}
      {opening && !reducedMotion && <Splash onDone={opened} />}
      {room?.game && ended && !gameOver && <RoomEnded message={room.message!} onLeave={leave} />}
    </>
  );
};
