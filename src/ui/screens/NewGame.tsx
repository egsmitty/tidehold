import { useMemo, useRef, useState } from 'react';
import { createBoard } from '../../engine/index.ts';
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
import { randomSeed } from '../game/seeds.ts';
import { nameOf } from '../text/describe.ts';
import { BoardEditor } from './BoardEditor.tsx';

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
  const openEditor = () => {
    setBeforeEditing(config);
    setEditing(true);
  };
  const opponentCount = config.playerCount - 1;

  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = readReplay(await chosen.text());
    if (result.ok) onResume(result.game);
    else setImportError(result.message);
  };

  const chooseBoard = (boardType: GameConfig['boardType']) => {
    if (boardType !== 'custom') return setConfig({ ...config, boardType });
    // The editor opens on your last board, or else on the one now showing.
    const customBoard = config.customBoard ?? loadCustomBoard() ?? preview;
    setConfig({ ...config, boardType, customBoard });
    openEditor();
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
            onStart({ config, seed: started, opponents: levels.slice(0, opponentCount) });
        }}
      >
        {saved?.ok && (
          <div className="resume">
            <p>
              <b>Game in progress</b>
              <span>
                {saved.game.state.turn === 0
                  ? 'Still placing settlements'
                  : `Turn ${saved.game.state.turn}`}
                , {saved.game.saved.seed}
              </span>
            </p>
            <button
              type="button"
              className="button button-primary"
              onClick={() => onResume(saved.game)}
            >
              Resume
            </button>
          </div>
        )}
        {saved && !saved.ok && (
          <p className="notice" role="alert">
            The last saved game could not be opened. {saved.message}
          </p>
        )}

        <h2>New game</h2>
        <div className="setup-group">
          <Choice
            legend="Opponents"
            value={config.playerCount}
            options={[
              { value: 3, label: '2' },
              { value: 4, label: '3' },
            ]}
            onChange={(playerCount) => setConfig({ ...config, playerCount })}
          />
          <ul className="seats">
            {levels.slice(0, opponentCount).map((level, i) => (
              <li key={i}>
                <Emblem player={i + 1} size={32} />
                <span className="seat-name">{nameOf(i + 1)}</span>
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
                  type="radio"
                  name="board-type"
                  checked={config.boardType === boardType}
                  aria-describedby="board-detail"
                  onChange={() => chooseBoard(boardType)}
                />
                <span>{BOARD_TYPE_TEXT[boardType].name}</span>
              </label>
            ))}
          </fieldset>
          <p id="board-detail" className="setup-note">
            {BOARD_TYPE_TEXT[config.boardType].detail}
          </p>
          {config.boardType === 'custom' && (
            <button type="button" className="button" onClick={openEditor}>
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
                aria-describedby={usedSeed ? undefined : 'seed-error'}
                aria-invalid={!usedSeed}
                onChange={(event) => setSeed(event.target.value)}
              />
              <button type="button" className="button" onClick={() => setSeed(randomSeed())}>
                Reroll
              </button>
            </div>
          )}
          {usesSeed && !usedSeed && (
            <p id="seed-error" className="field-error">
              Type a seed or choose Reroll.
            </p>
          )}
          <div className="field">
            <span>Points to win</span>
            <Stepper
              label="points to win"
              value={config.targetPoints}
              min={8}
              max={12}
              onChange={(targetPoints) => setConfig({ ...config, targetPoints })}
            />
          </div>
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
            className={`button button-wide button-big${saved?.ok ? '' : ' button-primary'}`}
          >
            Start game
          </button>
          {importError && (
            <p className="notice" role="alert">
              {importError}
            </p>
          )}
          <nav className="setup-links" aria-label="More">
            <button type="button" className="link" onClick={onRules}>
              How to play
            </button>
            <button type="button" className="link" onClick={onSettings}>
              Settings
            </button>
            <button type="button" className="link" onClick={() => file.current!.click()}>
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
    </main>
  );
};
