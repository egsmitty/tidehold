import { useEffect, useMemo, useRef, useState } from 'react';
import { createBoard, getPlayerView } from '../../engine/index.ts';
import {
  BOARD_TYPES,
  type Board,
  type BoardType,
  type GameConfig,
  type HouseRules,
  type Terrain,
} from '../../engine/types.ts';
import { BOARD_TYPE_TEXT, GAME_TITLE, HOUSE_RULE_TEXT, LEVEL_NAMES } from '../../shared/strings.ts';
import { Emblem, TerrainSwatch } from '../art/index.ts';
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
import { BoardEditor } from './BoardEditor.tsx';
import { ReplaceGame, turnText } from './ReplaceGame.tsx';

interface NewGameProps {
  saved: LoadResult;
  /** Last game's choices, so that a new game starts from them. */
  previous: GameSetup | null;
  reducedMotion: boolean;
  onStart: (setup: GameSetup) => void;
  onResume: (game: RestoredGame) => void;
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

/** Three tiles, marked with what changes from game to game. */
const BOARD_ART: Record<BoardType, { tiles: [Terrain, Terrain, Terrain]; marks: string[] }> = {
  classic: { tiles: ['forest', 'fields', 'mountains'], marks: ['11', '4', '8'] },
  randomTiles: { tiles: ['pasture', 'hills', 'forest'], marks: ['?', '', ''] },
  randomAll: { tiles: ['mountains', 'pasture', 'hills'], marks: ['?', '?', '?'] },
  custom: { tiles: ['fields', 'forest', 'desert'], marks: ['', '', '+'] },
};

const BoardArt = ({ type }: { type: BoardType }) => (
  <span className="board-art-mini" aria-hidden="true">
    {BOARD_ART[type].tiles.map((terrain, i) => (
      <span key={i}>
        <TerrainSwatch terrain={terrain} size={38} />
        {BOARD_ART[type].marks[i] && <b>{BOARD_ART[type].marks[i]}</b>}
      </span>
    ))}
  </span>
);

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

export const NewGame = ({
  saved,
  previous,
  reducedMotion,
  onStart,
  onResume,
  onRules,
  onSettings,
}: NewGameProps) => {
  const [config, setConfig] = useState<GameConfig>(
    previous?.config ?? {
      playerCount: 4,
      boardType: 'classic',
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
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

        <h2>New game</h2>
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
          {importError && (
            <p className="notice" role="alert">
              {importError}
            </p>
          )}
          <nav className="setup-links" aria-label="More">
            <button type="button" className="block block-small" onClick={onRules}>
              How to play
            </button>
            <button type="button" className="block block-small" onClick={onSettings}>
              Settings
            </button>
            <button
              type="button"
              className="block block-small"
              onClick={() => file.current!.click()}
            >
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
