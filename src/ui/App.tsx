import { useEffect, useState, useSyncExternalStore } from 'react';
import { createBotClient } from '../worker/client.ts';
import { quietTipsAfterUse } from './components/tips.ts';
import { GameController } from './game/controller.ts';
import { downloadJson } from './game/download.ts';
import { loadSavedGame, type GameSetup, type RestoredGame } from './game/saves.ts';
import { randomSeed } from './game/seeds.ts';
import { loadSettings, saveSettings, type Settings, type Speed } from './game/settings.ts';
import { Game } from './screens/Game.tsx';
import { HowToPlay } from './screens/HowToPlay.tsx';
import { NewGame } from './screens/NewGame.tsx';
import { RollOff } from './screens/RollOff.tsx';
import { MenuSheet, SettingsSheet, ShortcutSheet } from './screens/Sheets.tsx';
import { Victory } from './screens/Victory.tsx';
import { finishAnimations } from './motion/finish.ts';
import { PACE } from './motion/stage.ts';
import { createSound, type Sound } from './sound/index.ts';

type Sheet = 'rules' | 'settings' | 'keys' | 'menu';

const MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const watchMotion = (onChange: () => void) => {
  const query = matchMedia(MOTION_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
};

interface TableProps {
  controller: GameController;
  settings: Settings;
  sound: Sound;
  reducedMotion: boolean;
  tempo: number;
  pace: number;
  onSpeed: (speed: Speed) => void;
  onSheet: (sheet: Sheet) => void;
  onPlay: (setup: GameSetup) => void;
  onLeave: () => void;
}

/** The winner's pieces celebrate on the board before the results appear. */
const CHEER_MS = 2100;

/** One game from the roll-off to the result. */
const Table = ({ controller, onSheet, onPlay, onLeave, ...rest }: TableProps) => {
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [viewingBoard, setViewingBoard] = useState(false);
  const over = snapshot.view.phase.kind === 'gameOver';
  const [cheered, setCheered] = useState(over);
  const { tempo } = rest;
  useEffect(() => {
    if (!over || cheered) return;
    const since = performance.now();
    const finish = (event: Event) => {
      // The click that won the game is still on its way up the page.
      if (event.timeStamp <= since) return;
      finishAnimations();
      setCheered(true);
    };
    const timer = setTimeout(() => setCheered(true), CHEER_MS * tempo);
    addEventListener('click', finish);
    addEventListener('keydown', finish);
    return () => {
      clearTimeout(timer);
      removeEventListener('click', finish);
      removeEventListener('keydown', finish);
    };
  }, [over, cheered, tempo]);

  if (over && cheered && !viewingBoard)
    return (
      <Victory
        snapshot={snapshot}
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
        onMenu={() => onSheet('menu')}
        onRules={() => onSheet('rules')}
        onKeys={() => onSheet('keys')}
        {...rest}
      />
      {snapshot.introOpen && (
        <RollOff
          events={snapshot.events}
          pace={rest.pace}
          still={rest.reducedMotion}
          sound={rest.sound}
          onBegin={() => controller.begin()}
        />
      )}
      {over && cheered && (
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
  const [sheet, setSheet] = useState<Sheet | null>(null);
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
  const close = () => setSheet(null);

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
          onSpeed={(speed) => setSettings({ ...settings, speed })}
          onSheet={setSheet}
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
          onRules={() => setSheet('rules')}
          onSettings={() => setSheet('settings')}
        />
      )}
      {sheet === 'rules' && <HowToPlay onClose={close} />}
      {sheet === 'settings' && (
        <SettingsSheet settings={settings} onChange={setSettings} onClose={close} />
      )}
      {sheet === 'keys' && <ShortcutSheet onClose={close} />}
      {sheet === 'menu' && controller && (
        <MenuSheet
          controller={controller}
          onSettings={() => setSheet('settings')}
          onImport={(game) => {
            close();
            resume(game);
          }}
          onLeave={leave}
          onClose={close}
        />
      )}
    </>
  );
};
