import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { createBotClient } from '../worker/client.ts';
import { quietTipsAfterUse } from './components/tips.ts';
import { GameController } from './game/controller.ts';
import { downloadJson } from './game/download.ts';
import { loadSavedGame, type GameSetup, type RestoredGame } from './game/saves.ts';
import { randomSeed } from './game/seeds.ts';
import { loadSettings, saveSettings, type Guide, type Settings } from './game/settings.ts';
import { saveSeen } from './guide/seen.ts';
import { Game } from './screens/Game.tsx';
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
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
  },
  seed: randomSeed(),
  opponents: ['easy', 'easy', 'easy'],
});

interface TableProps {
  controller: GameController;
  settings: Settings;
  sound: Sound;
  reducedMotion: boolean;
  tempo: number;
  pace: number;
  onMenu: (tab: MenuTab) => void;
  onNoTrades: (noTrades: boolean) => void;
  onGuide: (guide: Guide) => void;
  onPlay: (setup: GameSetup) => void;
  onLeave: () => void;
}

/** One game from the roll-off to the result. */
const Table = ({ controller, onMenu, onPlay, onLeave, ...rest }: TableProps) => {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [viewingBoard, setViewingBoard] = useState(false);
  const over = snapshot.view.phase.kind === 'gameOver';
  /** A game that was over when it was opened goes straight to its result. */
  const [ending, setEnding] = useState<'moment' | 'plank' | 'results'>(over ? 'results' : 'moment');
  const [arriving] = useState(!over);
  const showResults = useCallback(() => setEnding('results'), []);
  const won = snapshot.events.findLast((event) => event.type === 'gameWon');
  const { pace, reducedMotion } = rest;

  if (over && ending === 'results' && !viewingBoard)
    return (
      <Victory
        snapshot={snapshot}
        arriving={arriving}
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
        onWinShown={() => setEnding(pace === 0 ? 'results' : 'plank')}
        {...rest}
      />
      {won && ending === 'plank' && (
        <WinPlank won={won} events={snapshot.events} still={reducedMotion} onDone={showResults} />
      )}
      {snapshot.introOpen && (
        <RollOff
          events={snapshot.events}
          pace={rest.pace}
          still={rest.reducedMotion}
          sound={rest.sound}
          onBegin={() => controller.begin()}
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
  const [controller, setController] = useState<GameController | null>(null);
  const [saved, setSaved] = useState(loadSavedGame);
  const [previous, setPrevious] = useState<GameSetup | null>(null);
  const [settings, setSettings] = useState(loadSettings);
  const [sheet, setSheet] = useState<MenuTab | null>(null);
  const [sound] = useState(createSound);
  const systemReduced = useSyncExternalStore(watchMotion, () => matchMedia(MOTION_QUERY).matches);
  const reducedMotion = settings.reducedMotion || systemReduced;
  /** How long things take; without motion, results are still shown for a while. */
  const pace = PACE[settings.speed];
  /** The same for movement, which reduced motion turns off. */
  const tempo = reducedMotion ? 0 : pace;

  useEffect(() => {
    saveSettings(settings);
    sound.setEnabled(settings.sound);
    controller?.setSpeed(settings.speed);
    controller?.setNoTrades(settings.noTrades);
  }, [settings, sound, controller]);

  // The computer players wait while something lies over the table.
  const reading = sheet !== null;
  useEffect(() => controller?.setPaused(reading), [controller, reading]);

  useEffect(quietTipsAfterUse, []);

  useEffect(() => {
    document.documentElement.dataset.motion = reducedMotion ? 'reduced' : 'full';
    document.documentElement.style.setProperty('--tempo', String(tempo));
  }, [reducedMotion, tempo]);

  const open = (setup: GameSetup, restored?: RestoredGame) => {
    controller?.dispose();
    const next = new GameController(setup, createBotClient(), restored, createBotClient);
    next.setSpeed(settings.speed);
    setPrevious(next.setup);
    setController(next);
    if (!next.getSnapshot().introOpen) next.begin();
  };
  const resume = (game: RestoredGame) => {
    const { config, seed, opponents, personalities } = game.saved;
    open({ config, seed, opponents, ...(personalities && { personalities }) }, game);
  };
  const leave = () => {
    controller?.dispose();
    setController(null);
    setSheet(null);
    setSaved(loadSavedGame());
  };
  const quit = () => {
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
          onPlay={open}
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
          settings={settings}
          onSettings={setSettings}
          onImport={(game) => {
            close();
            resume(game);
          }}
          onLeave={leave}
          onQuit={quit}
          onClose={close}
        />
      )}
    </>
  );
};
