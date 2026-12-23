import { useRef, useState } from 'react';
import {
  boardProblem,
  createBoard,
  HARBOR_EDGES,
  NUMBER_TOKENS,
  TERRAIN_COUNTS,
} from '../../engine/index.ts';
import {
  RESOURCES,
  type Board,
  type GameConfig,
  type Harbor,
  type Terrain,
} from '../../engine/types.ts';
import { TERRAIN_NAMES } from '../../shared/strings.ts';
import { ResourceIcon, TerrainSwatch } from '../art/index.ts';
import { BoardView } from '../board/BoardView.tsx';
import type { BoardTargets } from '../board/types.ts';
import { ActionButton } from '../components/ActionButton.tsx';
import { Choice } from '../components/controls.tsx';
import { downloadJson } from '../game/download.ts';
import { boardFile, loadCustomBoard, readBoard } from '../game/saves.ts';
import { randomSeed } from '../game/seeds.ts';

type Layer = 'tiles' | 'numbers' | 'harbors';
type HarborBrush = Harbor['kind'] | 'none';

const TERRAINS = Object.keys(TERRAIN_NAMES) as Terrain[];
const NUMBERS = [...new Set(NUMBER_TOKENS)].sort((a, b) => a - b);
const HARBOR_BRUSHES: HarborBrush[] = ['any', ...RESOURCES, 'none'];

const LAYERS: { value: Layer; label: string }[] = [
  { value: 'tiles', label: 'Land' },
  { value: 'numbers', label: 'Numbers' },
  { value: 'harbors', label: 'Harbors' },
];

interface BoardEditorProps {
  board: Board;
  reducedMotion: boolean;
  onChange: (board: Board) => void;
  onDone: () => void;
  onCancel: () => void;
}

/** Where a board has more or fewer of something than the base game. Allowed, but worth knowing. */
const differences = (board: Board): string[] => {
  const compare = <T,>(items: readonly T[], usual: readonly T[], name: (item: T) => string) =>
    [...new Set([...usual, ...items])].flatMap((item) => {
      const count = items.filter((other) => other === item).length;
      const normal = usual.filter((other) => other === item).length;
      return count === normal ? [] : [`${name(item)} ${count} (usually ${normal})`];
    });
  return [
    ...compare(
      board.hexes.map((hex) => hex.terrain),
      TERRAINS.flatMap((t) => Array<Terrain>(TERRAIN_COUNTS[t]).fill(t)),
      (t) => TERRAIN_NAMES[t],
    ),
    ...compare(
      board.hexes.flatMap((hex) => (hex.number === null ? [] : [hex.number])),
      NUMBER_TOKENS,
      (n) => `number ${n}:`,
    ),
    ...compare<HarborBrush>(
      board.harbors.map((h) => h.kind),
      ['any', 'any', 'any', 'any', ...RESOURCES],
      (kind) => (kind === 'any' ? '3:1 harbors' : `${kind} harbors`),
    ),
  ];
};

/** Pick a brush, then paint it onto the island. */
export const BoardEditor = ({
  board,
  reducedMotion,
  onChange,
  onDone,
  onCancel,
}: BoardEditorProps) => {
  const [layer, setLayer] = useState<Layer>('tiles');
  const [terrain, setTerrain] = useState<Terrain>('forest');
  const [number, setNumber] = useState(6);
  const [harbor, setHarbor] = useState<HarborBrush>('any');

  const [lastSaved] = useState(loadCustomBoard);
  const [message, setMessage] = useState('');
  const file = useRef<HTMLInputElement>(null);

  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = readBoard(await chosen.text());
    if (result.ok) onChange(result.board);
    setMessage(result.ok ? 'Board imported.' : result.message);
  };

  const setHex = (id: number, change: Partial<Board['hexes'][number]>) =>
    onChange({
      ...board,
      hexes: board.hexes.map((hex, i) => (i === id ? { ...hex, ...change } : hex)),
    });

  const paint = (id: number) => {
    if (layer === 'tiles')
      setHex(id, terrain === 'desert' ? { terrain, number: null } : { terrain });
    else if (layer === 'numbers') {
      if (board.hexes[id]!.terrain !== 'desert') setHex(id, { number });
    } else {
      const others = board.harbors.filter((h) => h.edge !== id);
      onChange({
        ...board,
        harbors: harbor === 'none' ? others : [...others, { edge: id, kind: harbor }],
      });
    }
  };
  const startFrom = (boardType: 'classic' | 'randomAll') => {
    const config: GameConfig = {
      playerCount: 4,
      boardType,
      targetPoints: 10,
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false },
    };
    onChange(createBoard(config, randomSeed()));
  };

  const targets: BoardTargets =
    layer === 'harbors'
      ? { kind: 'edge', ids: [...HARBOR_EDGES], ghost: 'none', player: 0 }
      : { kind: 'hex', ids: board.hexes.map((_, id) => id), ghost: 'none', player: 0 };
  const unnumbered = board.hexes.filter((h) => h.terrain !== 'desert' && h.number === null).length;
  const problem =
    unnumbered > 0
      ? `${unnumbered} ${unnumbered === 1 ? 'tile needs' : 'tiles need'} a number.`
      : boardProblem(board);

  const unusual = differences(board);

  return (
    <main className="new-game editor">
      <section className="preview" aria-label="Your board">
        <h1>Your island</h1>
        <div className="preview-board">
          <BoardView
            board={board}
            robber={null}
            buildings={[]}
            roads={[]}
            targets={targets}
            onSelect={paint}
            reducedMotion={reducedMotion}
          />
        </div>
      </section>

      <section className="setup" aria-label="Brushes">
        <h2>Create your own board</h2>
        <p>Pick a brush, then click the island to paint with it.</p>
        <Choice legend="Paint" hideLegend value={layer} options={LAYERS} onChange={setLayer} />

        {layer === 'tiles' && (
          <div className="brushes" role="group" aria-label="Land brush">
            {TERRAINS.map((option) => (
              <button
                key={option}
                type="button"
                className="pick"
                aria-pressed={terrain === option}
                onClick={() => setTerrain(option)}
              >
                <TerrainSwatch terrain={option} size={56} />
                <span>{TERRAIN_NAMES[option]}</span>
              </button>
            ))}
          </div>
        )}
        {layer === 'numbers' && (
          <div className="brushes brushes-numbers" role="group" aria-label="Number brush">
            {NUMBERS.map((option) => (
              <button
                key={option}
                type="button"
                className={option === 6 || option === 8 ? 'chip is-hot' : 'chip'}
                aria-pressed={number === option}
                onClick={() => setNumber(option)}
              >
                {option}
              </button>
            ))}
          </div>
        )}
        {layer === 'harbors' && (
          <div className="brushes" role="group" aria-label="Harbor brush">
            {HARBOR_BRUSHES.map((option) => (
              <button
                key={option}
                type="button"
                className="pick"
                aria-pressed={harbor === option}
                onClick={() => setHarbor(option)}
              >
                {option === 'any' || option === 'none' ? (
                  <b>{option === 'any' ? '3:1' : 'None'}</b>
                ) : (
                  <ResourceIcon resource={option} size={36} />
                )}
                <span>{option === 'any' ? 'any' : option === 'none' ? 'remove' : option}</span>
              </button>
            ))}
          </div>
        )}

        <div className="editor-starts">
          <p>Start over from</p>
          <button type="button" className="button" onClick={() => startFrom('classic')}>
            Classic
          </button>
          <button type="button" className="button" onClick={() => startFrom('randomAll')}>
            Random
          </button>
          {lastSaved && (
            <button type="button" className="button" onClick={() => onChange(lastSaved)}>
              Last saved
            </button>
          )}
        </div>
        <p className={problem ? 'editor-status is-problem' : 'editor-status'} role="status">
          {problem ?? 'This board is ready to play.'}
        </p>
        {!problem && unusual.length > 0 && (
          <details className="unusual">
            <summary>Differs from the base game in {unusual.length} ways. That is fine.</summary>
            <ul>
              {unusual.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </details>
        )}
        <div className="editor-finish">
          <ActionButton
            className="button button-primary button-big"
            reason={problem}
            onClick={onDone}
          >
            Use this board
          </ActionButton>
          <button type="button" className="button button-big" onClick={onCancel}>
            Cancel
          </button>
        </div>
        <nav className="setup-links" aria-label="Board files">
          <ActionButton
            className="link"
            reason={problem}
            onClick={() => setMessage(`Saved ${downloadJson('tidehold-board', boardFile(board))}.`)}
          >
            Export board
          </ActionButton>
          <button type="button" className="link" onClick={() => file.current!.click()}>
            Import board
          </button>
          <input
            ref={file}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="import-board"
            onChange={(event) => {
              void importFile(event.target.files?.[0]);
              event.target.value = '';
            }}
          />
        </nav>
        <p role="status">{message}</p>
      </section>
    </main>
  );
};
