import { useEffect, useMemo, useRef, useState } from 'react';
import { createBoard, getPlayerView } from '../../engine/index.ts';
import { BOARD_TYPES, type Board, type GameConfig, type HouseRules } from '../../engine/types.ts';
import { BOARD_TYPE_TEXT, GAME_TITLE, HOUSE_RULE_TEXT, LEVEL_NAMES } from '../../shared/strings.ts';
import { Emblem } from '../art/index.ts';
import { BoardView } from '../board/BoardView.tsx';
import { Choice, Stepper, Toggle } from '../components/controls.tsx';
import {
  loadCustomBoard,
  readReplay,
  saveCustomBoard,
  type GameSetup,
  type LoadResult,
  type OpponentLevel,
  type RestoredGame,
} from '../game/saves.ts';
import { HUMAN } from '../game/controller.ts';
import { randomSeed } from '../game/seeds.ts';
import { nameOf } from '../text/describe.ts';
import { BoardArt } from './BoardArt.tsx';
import { BoardEditor } from './BoardEditor.tsx';
import { ReplaceGame, turnText } from './ReplaceGame.tsx';

interface NewGameProps {
  saved: LoadResult;
  /** Last game's choices, so that a new game starts from them. */
  previous: GameSetup | null;
  reducedMotion: boolean;
  onStart: (setup: GameSetup) => void;
  onResume: (game: RestoredGame) => void;
  /** Starts a first game with the tutorial. */
  onLearn: () => void;
  onOnline: () => void;
  onRules: () => void;
  onSettings: () => void;
}

const LEVEL_OPTIONS = (Object.keys(LEVEL_NAMES) as OpponentLevel[]).map((value) => ({
  value,
  label: LEVEL_NAMES[value],
}));

/** What to expect from each level, measured in docs/AI.md and by playing. */
const LEVEL_TEXT: Record<OpponentLevel, string> = {
  easy: 'For a new player',
  medium: 'A decent casual player',
  hard: 'Tough, but beatable',
};

const lengthText = (points: number): string =>
  points === 10 ? 'The usual game' : points < 10 ? 'A shorter game' : 'A longer game';

const ResumeCard = ({
  game,
  onResume,
}: {
  game: RestoredGame;
  onResume: (game: RestoredGame) => void;
}) => {
  const { turn, config, phase } = game.state;
  const { totalPoints } = getPlayerView(game.state, HUMAN).own;
  if (phase.kind === 'gameOver')
    return (
      <section className="resume" aria-labelledby="resume-title">
        <Emblem player={phase.winner} size={52} />
        <div>
          <h2 id="resume-title">Last game</h2>
          <p>
            {nameOf(phase.winner)} won after {turn} turns.
          </p>
        </div>
        <button type="button" className="block" onClick={() => onResume(game)}>
          See the last result
        </button>
      </section>
    );
  return (
    <section className="resume" aria-labelledby="resume-title">
      <Emblem player={HUMAN} size={52} />
      <div>
        <h2 id="resume-title">Game in progress</h2>
        <p>
          {turnText(turn)}. You have {totalPoints} of {config.targetPoints} points.
        </p>
      </div>
      <button
        type="button"
        className="block block-primary"
        aria-describedby="resume-title"
        onClick={() => onResume(game)}
      >
        Resume
      </button>
    </section>
  );
};

const LINK_ICONS = {
  solo: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM2.5 22c0-5 3.800-8 9.500-8s9.500 3 9.500 8Z',
  online:
    'M8 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm8.5 0a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8ZM1 20c0-4.4 3-7 7-7s7 2.600 7 7v1H1Zm15.800 1H23v-1c0-3.800-2.500-6.400-6.400-6.400-.8 0-1.500.1-2.100.3 1.500 1.500 2.300 3.500 2.300 6.100Z',
  learn:
    'M12 3 .8 8.600 12 14.200 20.400 10v6.600h2.200V8.900ZM5 12.900v4.200c1.700 1.900 4.100 2.900 7 2.900s5.300-1 7-2.900v-4.200l-7 3.500Z',
  rules:
    'M11 5.600C8.800 4.200 5.600 3.600 2 3.700v14.800c3.600-.1 6.800.5 9 1.900Zm2 0c2.200-1.400 5.400-2 9-1.900v14.800c-3.600-.1-6.800.5-9 1.900Z',
  settings:
    'M10.200 1.500h3.600l.6 2.900 1.900.8 2.500-1.600 2.500 2.500-1.600 2.500.8 1.900 2.900.6v3.600l-2.900.6-.8 1.900 1.600 2.500-2.500 2.500-2.500-1.600-1.900.8-.6 2.900h-3.600l-.6-2.900-1.900-.8-2.500 1.600-2.500-2.500 1.600-2.500-.8-1.900-2.900-.6v-3.600l2.900-.6.8-1.900-1.600-2.500 2.500-2.500 2.500 1.600 1.900-.8ZM12 8.200a3.800 3.800 0 1 0 0 7.600 3.800 3.800 0 0 0 0-7.600Z',
  replay: 'M10 2h4v8h4.500L12 16.500 5.500 10H10ZM2.500 14.500h3V19h13v-4.500h3V22h-19Z',
} as const;

const LinkIcon = ({ name }: { name: keyof typeof LINK_ICONS }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={LINK_ICONS[name]} fill="currentColor" fillRule="evenodd" />
  </svg>
);

export const NewGame = ({
  saved,
  previous,
  reducedMotion,
  onStart,
  onResume,
  onLearn,
  onOnline,
  onRules,
  onSettings,
}: NewGameProps) => {
  const [config, setConfig] = useState<GameConfig>(
    previous?.config ?? {
      playerCount: 4,
      boardType: 'classic',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
    },
  );
  const [levels, setLevels] = useState<OpponentLevel[]>(
    previous
      ? ([...previous.opponents, 'medium'].slice(0, 3) as OpponentLevel[])
      : ['medium', 'medium', 'medium'],
  );
  const [seed, setSeed] = useState(randomSeed);
  const [importError, setImportError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const usedSeed = seed.trim();
  /** Classic and hand-made boards are always the same, so a seed would do nothing. */
  const usesSeed = config.boardType === 'randomTiles' || config.boardType === 'randomAll';
  const preview = useMemo(() => createBoard(config, usedSeed), [config, usedSeed]);
  const [editing, setEditing] = useState(false);
  /** Restored when the editor is cancelled, so that an unfinished board never reaches Start. */
  const [beforeEditing, setBeforeEditing] = useState(config);
  const customChoice = useRef<HTMLInputElement>(null);
  const wasEditing = useRef(false);
  // The editor replaces this whole screen, so the focus has to be brought back by hand.
  useEffect(() => {
    if (wasEditing.current && !editing) customChoice.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  const openEditor = () => {
    setBeforeEditing(config);
    setEditing(true);
  };
  /** The game that starting or importing another would overwrite. */
  const unfinished = saved?.ok && saved.game.state.phase.kind !== 'gameOver' ? saved.game : null;
  /** What to do once the player agrees to lose it. */
  const [replacing, setReplacing] = useState<(() => void) | null>(null);
  const replaceWith = (go: () => void) => (unfinished ? setReplacing(() => go) : go());
  const opponentCount = config.playerCount - 1;

  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = readReplay(await chosen.text());
    if (result.ok) replaceWith(() => onResume(result.game));
    else setImportError(result.message);
  };

  const chooseBoard = (boardType: GameConfig['boardType']) => {
    if (boardType !== 'custom') return setConfig({ ...config, boardType });
    // Your last board, or else the one now showing.
    const customBoard = config.customBoard ?? loadCustomBoard() ?? preview;
    setConfig({ ...config, boardType, customBoard });
  };
  const setCustomBoard = (customBoard: Board) => setConfig({ ...config, customBoard });

  if (editing)
    return (
      <BoardEditor
        board={config.customBoard!}
        reducedMotion={reducedMotion}
        onChange={setCustomBoard}
        onDone={() => {
          saveCustomBoard(config.customBoard!);
          setEditing(false);
        }}
        onCancel={() => {
          setConfig(beforeEditing);
          setEditing(false);
        }}
      />
    );

  return (
    <main className="new-game">
      <section className="preview" aria-label="Board preview">
        <h1>{GAME_TITLE}</h1>
        <div className="preview-board" inert>
          <BoardView
            board={preview}
            robber={null}
            buildings={[]}
            roads={[]}
            reducedMotion={reducedMotion}
          />
        </div>
      </section>

      <form
        className="setup"
        onSubmit={(event) => {
          event.preventDefault();
          const started = usesSeed ? usedSeed : randomSeed();
          if (started)
            replaceWith(() =>
              onStart({ config, seed: started, opponents: levels.slice(0, opponentCount) }),
            );
        }}
      >
        {saved?.ok && <ResumeCard game={saved.game} onResume={onResume} />}
        {saved && !saved.ok && (
          <p className="notice" role="alert">
            The last saved game could not be opened. {saved.message}
          </p>
        )}

        <nav className="start-links" aria-label="More">
          <button type="button" className="block way-online" onClick={onOnline}>
            <LinkIcon name="online" />
            <span>
              Play online
              <small>Friends, by room code</small>
            </span>
          </button>
          <button type="button" className="block way-learn" onClick={() => replaceWith(onLearn)}>
            <LinkIcon name="learn" />
            <span>
              Learn to play
              <small>A guided first game</small>
            </span>
          </button>
          <button type="button" className="block" onClick={onRules}>
            <LinkIcon name="rules" />
            How to play
          </button>
          <button type="button" className="block" onClick={onSettings}>
            <LinkIcon name="settings" />
            Settings
          </button>
          <button type="button" className="block" onClick={() => file.current!.click()}>
            <LinkIcon name="replay" />
            Import a replay
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="import-file"
            onChange={(event) => {
              setImportError(null);
              void importFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </nav>
        {importError && (
          <p className="notice" role="alert">
            {importError}
          </p>
        )}

        <header className="solo-head">
          <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d={LINK_ICONS.solo} fill="currentColor" />
          </svg>
          <div>
            <h2>Play solo</h2>
            <p>You against the computer. No internet needed.</p>
          </div>
        </header>
        <div className="setup-group">
          <Choice
            className="opponent-count"
            legend="Opponents"
            value={config.playerCount}
            options={[
              { value: 3, label: '2' },
              { value: 4, label: '3' },
            ]}
            onChange={(playerCount) => setConfig({ ...config, playerCount })}
          />
          <ul className="rivals">
            {levels.slice(0, opponentCount).map((level, i) => (
              <li key={i}>
                <Emblem player={i + 1} size={44} />
                <p>
                  <b>{nameOf(i + 1)}</b>
                  <span>{LEVEL_TEXT[level]}</span>
                </p>
                <Choice
                  legend={`Level for ${nameOf(i + 1)}`}
                  hideLegend
                  value={level}
                  options={LEVEL_OPTIONS}
                  onChange={(next) =>
                    setLevels(levels.map((old, seat) => (seat === i ? next : old)))
                  }
                />
              </li>
            ))}
          </ul>
        </div>

        <div className="setup-group">
          <fieldset className="board-types">
            <legend>Board</legend>
            {BOARD_TYPES.map((boardType) => (
              <label key={boardType}>
                <input
                  ref={boardType === 'custom' ? customChoice : undefined}
                  type="radio"
                  name="board-type"
                  checked={config.boardType === boardType}
                  aria-describedby="board-detail"
                  onChange={() => chooseBoard(boardType)}
                  onClick={(event) => {
                    // Arrow keys also "click" while moving through the choices, with a detail of 0.
                    // Those only choose; the button below opens the editor.
                    if (boardType === 'custom' && event.detail > 0) openEditor();
                  }}
                />
                <span className="block block-choice">
                  <BoardArt type={boardType} />
                  {BOARD_TYPE_TEXT[boardType].name}
                </span>
              </label>
            ))}
          </fieldset>
          <p id="board-detail" className="setup-note">
            {BOARD_TYPE_TEXT[config.boardType].detail}
          </p>
          {config.boardType === 'custom' && (
            <button type="button" className="block" onClick={openEditor}>
              Edit the board
            </button>
          )}
          {usesSeed && (
            <div className="field">
              <label htmlFor="seed">Seed</label>
              <input
                id="seed"
                value={seed}
                maxLength={60}
                spellCheck={false}
                autoComplete="off"
                aria-describedby={usedSeed ? 'seed-note' : 'seed-error'}
                aria-invalid={!usedSeed}
                onChange={(event) => setSeed(event.target.value)}
              />
              <button type="button" className="block" onClick={() => setSeed(randomSeed())}>
                Reroll
              </button>
            </div>
          )}
          {usesSeed && (
            <p
              id={usedSeed ? 'seed-note' : 'seed-error'}
              className={usedSeed ? 'setup-note' : 'field-error'}
            >
              {usedSeed
                ? 'The same seed always makes the same island. Dice and cards still change.'
                : 'Type a seed or choose Reroll.'}
            </p>
          )}
        </div>

        <div className="setup-group field">
          <span>
            Points to win
            <small>{lengthText(config.targetPoints)}</small>
          </span>
          <Stepper
            label="points to win"
            value={config.targetPoints}
            min={8}
            max={12}
            onChange={(targetPoints) => setConfig({ ...config, targetPoints })}
          />
        </div>

        <fieldset className="house-rules">
          <legend>House rules</legend>
          {(Object.keys(HOUSE_RULE_TEXT) as (keyof HouseRules)[]).map((rule) => (
            <Toggle
              key={rule}
              label={HOUSE_RULE_TEXT[rule].name}
              detail={HOUSE_RULE_TEXT[rule].detail}
              checked={config.houseRules[rule]}
              onChange={(on) =>
                setConfig({ ...config, houseRules: { ...config.houseRules, [rule]: on } })
              }
            />
          ))}
        </fieldset>

        <div className="setup-foot">
          <button
            type="submit"
            className={unfinished ? 'block block-start' : 'block block-start block-primary'}
          >
            Start game
          </button>
        </div>
      </form>
      {replacing && unfinished && (
        <ReplaceGame
          view={getPlayerView(unfinished.state, HUMAN)}
          onReplace={replacing}
          onKeep={() => setReplacing(null)}
        />
      )}
    </main>
  );
};
