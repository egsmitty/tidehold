import { useEffect, useRef, useState } from 'react';
import {
  boardProblem,
  createBoard,
  HARBOR_EDGES,
  NUMBER_TOKENS,
  TERRAIN_COUNTS,
  TERRAIN_RESOURCE,
} from '../../engine/index.ts';
import {
  RESOURCES,
  type Board,
  type EdgeId,
  type GameConfig,
  type Harbor,
  type Resource,
  type Terrain,
} from '../../engine/types.ts';
import { RESOURCE_NAMES, TERRAIN_NAMES } from '../../shared/strings.ts';
import { ResourceIcon, TerrainSwatch } from '../art/index.ts';
import { BoardView } from '../board/BoardView.tsx';
import type { BoardTargets } from '../board/types.ts';
import { Ask } from '../components/Ask.tsx';
import { ActionButton } from '../components/ActionButton.tsx';
import { Choice } from '../components/controls.tsx';
import { downloadJson } from '../game/download.ts';
import { boardFile, loadCustomBoard, readBoard } from '../game/saves.ts';
import { randomSeed } from '../game/seeds.ts';
import { joinWords } from '../text/describe.ts';

type Layer = 'tiles' | 'numbers' | 'harbors';
/** Besides a kind of harbor: take one away, or carry one to another spot. */
type HarborBrush = Harbor['kind'] | 'none' | 'move';

const TERRAINS = Object.keys(TERRAIN_NAMES) as Terrain[];
const NUMBERS = [...new Set(NUMBER_TOKENS)].sort((a, b) => a - b);
const HARBOR_BRUSHES: HarborBrush[] = ['any', ...RESOURCES, 'none', 'move'];
const HARBOR_TEXT = { any: 'any', none: 'remove', move: 'move' } as const;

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
      return count === normal ? [] : [`${count} ${name(item)} (usually ${normal})`];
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
      (n) => `with a ${n}`,
    ),
    ...compare<HarborBrush>(
      board.harbors.map((h) => h.kind),
      ['any', 'any', 'any', 'any', ...RESOURCES],
      (kind) => (kind === 'any' ? '3:1 harbors' : `${kind} harbors`),
    ),
  ];
};

/** Resources that no tile gives. The game can be played, but only the supply trades them. */
const missingResources = (board: Board): Resource[] =>
  RESOURCES.filter((r) => !board.hexes.some((hex) => TERRAIN_RESOURCE[hex.terrain] === r));

const MOST_UNDO = 100;

/** Signs for the two brushes that are not a kind of harbor. */
const BRUSH_MARKS = {
  none: 'M9 9 31 31M31 9 9 31',
  move: 'M5 20H35M13 11 4 20l9 9M27 11l9 9-9 9',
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
  /** The harbor picked up with the move brush. */
  const [carried, setCarried] = useState<EdgeId | null>(null);
  const [past, setPast] = useState<Board[]>([]);
  const [leaving, setLeaving] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);

  const change = (next: Board) => {
    setCarried(null);
    setMessage('');
    // Painting something with what it already is should not cost an extra Undo.
    if (JSON.stringify(next) === JSON.stringify(board)) return;
    setPast([...past, board].slice(-MOST_UNDO));
    onChange(next);
  };
  const undo = () => {
    const last = past.at(-1);
    if (!last) return;
    setPast(past.slice(0, -1));
    setCarried(null);
    setMessage('');
    onChange(last);
  };

  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = readBoard(await chosen.text());
    if (result.ok) change(result.board);
    setMessage(result.ok ? 'Board imported.' : result.message);
  };

  const setHex = (id: number, paint: Partial<Board['hexes'][number]>) =>
    change({
      ...board,
      hexes: board.hexes.map((hex, i) => (i === id ? { ...hex, ...paint } : hex)),
    });

  /** Two clicks: the harbor, then where it goes. A harbor already there comes back in return. */
  const moveHarbor = (id: EdgeId) => {
    if (carried === null) {
      const here = board.harbors.some((h) => h.edge === id);
      setCarried(here ? id : null);
      setMessage(here ? 'Now click where this harbor goes.' : 'There is no harbor there to move.');
    } else if (carried === id) {
      setCarried(null);
      setMessage('');
    } else {
      const swap = new Map([
        [carried, id],
        [id, carried],
      ]);
      change({
        ...board,
        harbors: board.harbors.map((h) => ({ ...h, edge: swap.get(h.edge) ?? h.edge })),
      });
    }
  };

  const paint = (id: number) => {
    if (layer === 'tiles')
      setHex(id, terrain === 'desert' ? { terrain, number: null } : { terrain });
    else if (layer === 'numbers') {
      if (board.hexes[id]!.terrain !== 'desert') setHex(id, { number });
      else setMessage('A desert has no number. Paint land there first.');
    } else if (harbor === 'move') moveHarbor(id);
    else {
      const others = board.harbors.filter((h) => h.edge !== id);
      const same = board.harbors.some((h) => h.edge === id && h.kind === harbor);
      if (same) return;
      change({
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
      houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
    };
    change(createBoard(config, randomSeed()));
  };

  const targets: BoardTargets =
    layer === 'harbors'
      ? { kind: 'edge', ids: [...HARBOR_EDGES], ghost: 'none', player: 0 }
      : { kind: 'hex', ids: board.hexes.map((_, id) => id), ghost: 'none', player: 0 };
  const unnumbered = board.hexes.filter((h) => h.terrain !== 'desert' && h.number === null).length;
  const missing = missingResources(board);
  const problem =
    unnumbered > 0
      ? `${unnumbered} ${unnumbered === 1 ? 'tile needs' : 'tiles need'} a number.`
      : boardProblem(board);

  const unusual = differences(board);

  return (
    <main className="new-game editor">
      <section className="preview" aria-label="Your board">
        <h1 ref={title} tabIndex={-1}>
          Your island
        </h1>
        <div className="preview-board">
          <BoardView
            board={board}
            robber={null}
            buildings={[]}
            roads={[]}
            targets={targets}
            selected={layer === 'harbors' ? carried : null}
            onSelect={paint}
            reducedMotion={reducedMotion}
          />
        </div>
      </section>

      <section className="setup" aria-label="Brushes">
        <h2>Create your own board</h2>
        <p>Pick a brush, then click the island to paint with it.</p>
        <Choice
          className="layers"
          legend="Paint"
          hideLegend
          value={layer}
          options={LAYERS}
          onChange={(next) => {
            setLayer(next);
            setCarried(null);
            setMessage('');
          }}
        />

        {layer === 'tiles' && (
          <div className="brushes" role="group" aria-label="Land brush">
            {TERRAINS.map((option) => (
              <button
                key={option}
                type="button"
                className="block brush"
                aria-pressed={terrain === option}
                onClick={() => setTerrain(option)}
              >
                <TerrainSwatch terrain={option} size={58} />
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
                className="block brush"
                aria-pressed={harbor === option}
                onClick={() => {
                  setHarbor(option);
                  setCarried(null);
                  setMessage(option === 'move' ? 'Click the harbor you want to move.' : '');
                }}
              >
                {option === 'any' || option === 'none' || option === 'move' ? (
                  <>
                    {option === 'any' ? (
                      <b>3:1</b>
                    ) : (
                      <svg className="brush-mark" viewBox="0 0 40 40" aria-hidden="true">
                        <path d={BRUSH_MARKS[option]} />
                      </svg>
                    )}
                    <span>{HARBOR_TEXT[option]}</span>
                  </>
                ) : (
                  <>
                    <ResourceIcon resource={option} size={38} />
                    <span>{RESOURCE_NAMES[option]}</span>
                  </>
                )}
              </button>
            ))}
          </div>
        )}

        <p className="editor-message" role="status">
          {message}
        </p>

        <div className="editor-starts" role="group" aria-label="Start over from">
          <ActionButton
            className="block"
            reason={past.length === 0 ? 'Nothing to undo yet.' : null}
            onClick={undo}
          >
            Undo
          </ActionButton>
          <span aria-hidden="true">Start from</span>
          <button type="button" className="block" onClick={() => startFrom('classic')}>
            Classic
          </button>
          <button type="button" className="block" onClick={() => startFrom('randomAll')}>
            Random
          </button>
          {lastSaved && (
            <button type="button" className="block" onClick={() => change(lastSaved)}>
              Last saved
            </button>
          )}
        </div>

        <div className="editor-notes">
          {missing.length > 0 && !problem && (
            <p>
              No land gives {joinWords(missing.map((r) => RESOURCE_NAMES[r]))}, so{' '}
              {missing.length === 1 ? 'it' : 'they'} can only come from the supply, by trading or
              with Harvest.
            </p>
          )}
          {missing.length >= 3 && !problem && (
            <p className="notice">
              With so little variety, the supply can run dry and a game here may never end.
            </p>
          )}
          {!problem && unusual.length > 0 && (
            <details className="unusual">
              <summary>
                Differs from the base game in {unusual.length}{' '}
                {unusual.length === 1 ? 'way' : 'ways'}. That is fine.
              </summary>
              <ul>
                {unusual.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <div className="setup-foot">
          <p role="status" className={problem ? 'editor-status is-problem' : 'editor-status'}>
            <b>{problem ? 'Not ready yet.' : 'Ready to play.'}</b> {problem}
          </p>
          <div className="editor-finish">
            <ActionButton
              className="block block-start block-primary"
              reason={problem}
              onClick={onDone}
            >
              Use this board
            </ActionButton>
            <button
              type="button"
              className="block block-start"
              onClick={past.length > 0 ? () => setLeaving(true) : onCancel}
            >
              Cancel
            </button>
          </div>
          <nav className="setup-links" aria-label="Board files">
            <ActionButton
              className="block block-small"
              reason={problem}
              onClick={() =>
                setMessage(`Saved ${downloadJson('tidehold-board', boardFile(board))}.`)
              }
            >
              Export board
            </ActionButton>
            <button
              type="button"
              className="block block-small"
              onClick={() => file.current!.click()}
            >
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
        </div>
      </section>
      {leaving && (
        <Ask
          title="Leave without your changes?"
          no="Keep editing"
          yes="Leave"
          onNo={() => setLeaving(false)}
          onYes={onCancel}
        >
          What you painted here is lost. To keep it, choose Use this board or Export board.
        </Ask>
      )}
    </main>
  );
};
