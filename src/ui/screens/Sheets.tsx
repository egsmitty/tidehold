import { useState } from 'react';
import { SHORTCUTS, SPEED_NAMES } from '../../shared/strings.ts';
import { Choice, Toggle } from '../components/controls.tsx';
import { Modal } from '../components/Modal.tsx';
import type { GameController } from '../game/controller.ts';
import { downloadJson } from '../game/download.ts';
import type { Settings, Speed } from '../game/settings.ts';

const SPEEDS = (Object.keys(SPEED_NAMES) as Speed[]).map((value) => ({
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
        legend="Speed of opponents' turns"
        value={settings.speed}
        options={SPEEDS}
        onChange={(speed) => set({ speed })}
      />
      <div className="toggles">
        <Toggle label="Sound" checked={settings.sound} onChange={(sound) => set({ sound })} />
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
          detail="Adds a button that asks the Hard player what it would do with your cards."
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

export const MenuSheet = ({
  controller,
  onSettings,
  onLeave,
  onClose,
}: {
  controller: GameController;
  onSettings: () => void;
  onLeave: () => void;
  onClose: () => void;
}) => {
  const [message, setMessage] = useState('');
  const [reportText, setReportText] = useState<string | null>(null);
  const {
    seed,
    config: { boardType },
  } = controller.setup;

  const download = () => {
    const file = downloadJson(`tidehold-${seed}`, controller.exportReplay());
    setMessage(`Saved ${file} to your downloads.`);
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
    <Modal title="Menu" className="menu" closeLabel="Back to the game" onClose={onClose}>
      {(boardType === 'randomTiles' || boardType === 'randomAll') && (
        <p>
          Board seed <span className="seed">{seed}</span>
        </p>
      )}
      <div className="menu-list">
        <button type="button" className="button" onClick={onSettings}>
          Settings
        </button>
        <button type="button" className="button" onClick={download}>
          Export replay
        </button>
        <button type="button" className="button" onClick={() => void copyReport()}>
          Copy bug report
        </button>
        <button type="button" className="button" onClick={onLeave}>
          Leave this game
        </button>
      </div>
      <p className="note">
        Your game is saved after every move. You can resume it from the start screen.
      </p>
      <p role="status">{message}</p>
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
  );
};
