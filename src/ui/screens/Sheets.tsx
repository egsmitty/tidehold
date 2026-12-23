import { useRef, useState } from 'react';
import { SHORTCUTS, SPEED_NAMES } from '../../shared/strings.ts';
import { Choice, Toggle } from '../components/controls.tsx';
import { Modal } from '../components/Modal.tsx';
import type { GameController } from '../game/controller.ts';
import { downloadJson } from '../game/download.ts';
import { readReplay, type RestoredGame } from '../game/saves.ts';
import type { Settings, Speed } from '../game/settings.ts';
import { ReplaceGame } from './ReplaceGame.tsx';

export const SPEEDS = (Object.keys(SPEED_NAMES) as Speed[]).map((value) => ({
  value,
  label: SPEED_NAMES[value],
}));

export const SettingsSheet = ({
  settings,
  onChange,
  onClose,
}: {
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}) => {
  const set = (change: Partial<Settings>) => onChange({ ...settings, ...change });
  return (
    <Modal title="Settings" className="settings" onClose={onClose}>
      <Choice
        legend="Game speed"
        value={settings.speed}
        options={SPEEDS}
        onChange={(speed) => set({ speed })}
      />
      <div className="toggles">
        <Toggle
          label="Sound"
          detail="Dice, building, trades, cards, the robber and the winner."
          checked={settings.sound}
          onChange={(sound) => set({ sound })}
        />
        <Toggle
          label="Reduced motion"
          detail="Stops tumbling dice, travelling cards and moving water. Your system setting also does this."
          checked={settings.reducedMotion}
          onChange={(reducedMotion) => set({ reducedMotion })}
        />
      </div>
      <h3>Learning aids</h3>
      <div className="toggles">
        <Toggle
          label="Show how good each corner is"
          detail="While you place a settlement, each spot shows its pips. More pips means more cards."
          checked={settings.showPips}
          onChange={(showPips) => set({ showPips })}
        />
        <Toggle
          label="Suggest a move"
          detail="Adds a button that asks the strongest player what it would do with your cards."
          checked={settings.suggestMoves}
          onChange={(suggestMoves) => set({ suggestMoves })}
        />
        <Toggle
          label="Study mode"
          detail="Spoiler: shows the scores behind each opponent's last move, which can give away their cards."
          checked={settings.studyMode}
          onChange={(studyMode) => set({ studyMode })}
        />
      </div>
    </Modal>
  );
};

export const ShortcutSheet = ({ onClose }: { onClose: () => void }) => (
  <Modal title="Keyboard shortcuts" className="shortcuts" onClose={onClose}>
    <div className="shortcut-groups">
      {SHORTCUTS.map(({ title, keys }) => (
        <section key={title}>
          <h3>{title}</h3>
          <dl>
            {keys.map(([key, does]) => (
              <div key={key}>
                <dt>
                  <kbd>{key}</kbd>
                </dt>
                <dd>{does}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  </Modal>
);

const SAVE_TROUBLE = {
  failed: 'This browser is not letting the game save.',
  elsewhere: 'A game was opened in another tab, so this one is no longer saved.',
};

const MenuItem = ({
  name,
  detail,
  onClick,
}: {
  name: string;
  detail: string;
  onClick: () => void;
}) => (
  <li>
    <button type="button" className="block" onClick={onClick}>
      <span>
        {name}
        <small>{detail}</small>
      </span>
    </button>
  </li>
);

export const MenuSheet = ({
  controller,
  onSettings,
  onImport,
  onLeave,
  onClose,
}: {
  controller: GameController;
  onSettings: () => void;
  onImport?: (game: RestoredGame) => void;
  onLeave: () => void;
  onClose: () => void;
}) => {
  const [message, setMessage] = useState('');
  const [reportText, setReportText] = useState<string | null>(null);
  /** Read from a file, and waiting for the player to agree to lose this game. */
  const [replacement, setReplacement] = useState<RestoredGame | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { view, saveStatus } = controller.getSnapshot();
  const over = view.phase.kind === 'gameOver';
  const {
    seed,
    config: { boardType },
  } = controller.setup;

  const download = () => {
    const file = downloadJson(`tidehold-${seed}`, controller.exportReplay());
    setMessage(`Saved ${file} to your downloads.`);
  };
  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = readReplay(await chosen.text());
    if (!result.ok) setMessage(result.message);
    else if (over) onImport?.(result.game);
    else setReplacement(result.game);
  };
  const copyReport = async () => {
    const report = controller.bugReport();
    try {
      await navigator.clipboard.writeText(report);
      setMessage('Bug report copied. It holds the seed and every move.');
    } catch {
      // Clipboards can be blocked, so offer the text itself.
      setReportText(report);
      setMessage('The clipboard is blocked. Copy the text below instead.');
    }
  };

  return (
    <>
      <Modal title="Menu" className="menu" closeLabel="Back to the game" onClose={onClose}>
        {(boardType === 'randomTiles' || boardType === 'randomAll') && (
          <p>
            Board seed <span className="seed">{seed}</span>
          </p>
        )}
        <ul className="menu-list">
          <MenuItem name="Settings" detail="Speed, sound and learning aids" onClick={onSettings} />
          <MenuItem name="Export replay" detail="Save this game to a file" onClick={download} />
          {onImport && (
            <MenuItem
              name="Import a replay"
              detail="Open a saved file instead of this game"
              onClick={() => file.current!.click()}
            />
          )}
          <MenuItem
            name="Copy bug report"
            detail="The board and every move, to paste"
            onClick={() => void copyReport()}
          />
          <MenuItem
            name="Leave this game"
            detail={
              saveStatus !== 'saved'
                ? 'This game will be lost'
                : over
                  ? 'You can see the result again later'
                  : 'You can resume it later'
            }
            onClick={onLeave}
          />
        </ul>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          data-testid="menu-import"
          onChange={(event) => {
            void importFile(event.target.files?.[0]);
            event.target.value = '';
          }}
        />
        {saveStatus !== 'saved' ? (
          <p className="notice">{SAVE_TROUBLE[saveStatus]} Export the replay to keep it.</p>
        ) : (
          !over && <p className="note">Your game is saved after every move.</p>
        )}
        <p className="menu-message" role="status">
          {message}
        </p>
        {reportText && (
          <textarea
            readOnly
            rows={5}
            aria-label="Bug report"
            value={reportText}
            onFocus={(event) => event.target.select()}
          />
        )}
      </Modal>
      {replacement && (
        <ReplaceGame
          view={view}
          onReplace={() => onImport?.(replacement)}
          onKeep={() => setReplacement(null)}
        />
      )}
    </>
  );
};
