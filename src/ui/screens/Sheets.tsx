import { useId, useRef, useState, type KeyboardEvent } from 'react';
import type { GameConfig } from '../../engine/types.ts';
import { SHORTCUTS, SPEED_NAMES, TURN_LIMIT_NAMES } from '../../shared/strings.ts';
import { Choice, Toggle } from '../components/controls.tsx';
import { Modal } from '../components/Modal.tsx';
import type { GameTable } from '../game/controller.ts';
import { downloadJson } from '../game/download.ts';
import { readReplay, type RestoredGame } from '../game/saves.ts';
import { SPEEDS, type Guide, type Settings } from '../game/settings.ts';
import { Rules } from './HowToPlay.tsx';
import type { TurnLimit } from '../online/clock.ts';
import { TurnLimitChoice } from '../online/TurnLimitChoice.tsx';
import { LeaveRoom, QuitGame, ReplaceGame } from './ReplaceGame.tsx';

const GUIDES: { value: Guide; label: string }[] = [
  { value: 'off', label: 'Off' },
  { value: 'tutorial', label: 'Tutorial' },
  { value: 'coach', label: 'Coach' },
];
const GUIDE_TEXT: Record<Guide, string> = {
  off: 'You play without help.',
  tutorial: 'For new players. Explains what things mean and why, the first time each one matters.',
  coach: 'For players who know the rules. Suggests every move and explains the strategy behind it.',
};

interface SettingsProps {
  settings: Settings;
  onChange: (settings: Settings) => void;
  /** Among people there are no learning aids, and the speed is the host's. */
  online?: 'host' | 'guest' | null;
  timer?: Timer | null;
}

/** The room's turn limit. Only the host can change it. */
interface Timer {
  limit: TurnLimit;
  onChange: (limit: TurnLimit) => void;
}

const SettingsForm = ({ settings, onChange, online = null, timer = null }: SettingsProps) => {
  const set = (change: Partial<Settings>) => onChange({ ...settings, ...change });
  return (
    <div className="settings">
      {online === 'guest' ? (
        <p className="note">
          Game speed: <b>{SPEED_NAMES[settings.speed]}</b>. The host sets it for everyone.
        </p>
      ) : (
        <Choice
          className="speeds"
          legend={online ? 'Game speed for everyone' : 'Game speed'}
          value={settings.speed}
          options={SPEEDS}
          onChange={(speed) => set({ speed })}
        />
      )}
      {timer && online === 'host' && (
        <TurnLimitChoice value={timer.limit} onChange={timer.onChange} />
      )}
      {timer && online === 'guest' && (
        <p className="note">
          Turn timer: <b>{TURN_LIMIT_NAMES[timer.limit]}</b>
        </p>
      )}
      <div className="toggles">
        <Toggle
          label="Sound"
          detail="Dice, building, trades, cards, the robber and the winner."
          checked={settings.sound}
          onChange={(sound) => set({ sound })}
        />
        <Toggle
          label="No trades"
          detail="Opponents' offers are declined for you. You can still make offers and trade with the supply."
          checked={settings.noTrades}
          onChange={(noTrades) => set({ noTrades })}
        />
        <Toggle
          label="Big moments"
          detail="Thefts, knights, awards and more take over the screen for a second. Click to skip one."
          checked={settings.drama}
          onChange={(drama) => set({ drama })}
        />
        <Toggle
          label="Emotes"
          detail="Shows the faces that other players make. Off: you see none of them."
          checked={settings.emotes}
          onChange={(emotes) => set({ emotes })}
        />
        <Toggle
          label="Reduced motion"
          detail="Stops tumbling dice, travelling cards and moving water. Your system setting also does this."
          checked={settings.reducedMotion}
          onChange={(reducedMotion) => set({ reducedMotion })}
        />
      </div>
      {online ? (
        <p className="note">
          The coach, the tutorial and the other learning aids are off in online games.
        </p>
      ) : (
        <>
          <h3>Learning aids</h3>
          <Choice
            legend="Help at the table"
            value={settings.guide}
            options={GUIDES}
            onChange={(guide) => set({ guide })}
          />
          <p className="note">{GUIDE_TEXT[settings.guide]}</p>
          <div className="toggles">
            <Toggle
              label="Show how good each corner is"
              detail="While you place a settlement, each spot shows its pips. More pips means more cards."
              checked={settings.showPips}
              onChange={(showPips) => set({ showPips })}
            />
            <Toggle
              label="Study mode"
              detail="Spoiler: shows the scores behind each opponent's last move, which can give away their cards."
              checked={settings.studyMode}
              onChange={(studyMode) => set({ studyMode })}
            />
          </div>
        </>
      )}
    </div>
  );
};

/** The settings on their own, for the start screen. */
export const SettingsSheet = ({ onClose, ...rest }: SettingsProps & { onClose: () => void }) => (
  <Modal title="Settings" className="settings-sheet" onClose={onClose}>
    <SettingsForm {...rest} />
  </Modal>
);

/** Turns the coach on, so it does nothing online. */
const COACH_KEY = 'S';

const Shortcuts = ({ online }: { online: boolean }) => (
  <div className="shortcut-groups">
    {SHORTCUTS.map(({ title, keys }) => (
      <section key={title}>
        <h3>{title}</h3>
        <dl>
          {keys
            .filter(([key]) => !(online && key === COACH_KEY))
            .map(([key, does]) => (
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

const TABS = {
  settings: 'Settings',
  rules: 'Rules',
  keys: 'Shortcuts',
  game: 'This game',
};
export type MenuTab = keyof typeof TABS;
const TAB_ORDER = Object.keys(TABS) as MenuTab[];

const HOUSE_RULES: [keyof GameConfig['houseRules'], string][] = [
  ['friendlyRobber', 'Friendly robber'],
  ['eventDeck', 'Event deck'],
  ['marketDay', 'Market day'],
  ['tradeFirst', 'Trade first'],
];

/** Everything about a running game in one window: what can be changed, looked up or left. */
export const GameMenu = ({
  controller,
  tab,
  onTab,
  settings,
  onSettings,
  onImport,
  onLeave,
  onQuit,
  online = null,
  timer = null,
  onClose,
}: {
  controller: GameTable;
  tab: MenuTab;
  onTab: (tab: MenuTab) => void;
  settings: Settings;
  onSettings: (settings: Settings) => void;
  onImport: (game: RestoredGame) => void;
  /** Leaves the game, which stays saved. */
  onLeave: () => void;
  /** Gives the game up. */
  onQuit: () => void;
  /** In an online room: whether this copy runs it. */
  online?: 'host' | 'guest' | null;
  timer?: Timer | null;
  onClose: () => void;
}) => {
  const [message, setMessage] = useState('');
  const [reportText, setReportText] = useState<string | null>(null);
  /** Read from a file, and waiting for the player to agree to lose this game. */
  const [replacement, setReplacement] = useState<RestoredGame | null>(null);
  const [quitting, setQuitting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const id = useId();
  const { view, saveStatus } = controller.getSnapshot();
  const over = view.phase.kind === 'gameOver';
  const { seed, config } = controller.setup;
  const usesSeed = config.boardType === 'randomTiles' || config.boardType === 'randomAll';

  const download = () => {
    const file = downloadJson(`tidehold-${seed}`, controller.exportReplay());
    setMessage(`Saved ${file} to your downloads.`);
  };
  const importFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    const result = readReplay(await chosen.text());
    if (!result.ok) setMessage(result.message);
    else if (over) onImport(result.game);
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
  const open = (next: MenuTab) => {
    setMessage('');
    page.current!.scrollTop = 0;
    onTab(next);
  };
  const onTabKey = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const count = TAB_ORDER.length;
    const next = TAB_ORDER[(TAB_ORDER.indexOf(tab) + step + count) % count]!;
    open(next);
    document.getElementById(`${id}-${next}`)?.focus();
  };

  return (
    <>
      <Modal
        title="Menu"
        className="menu"
        note={over ? undefined : online ? 'The others play on' : 'Game paused'}
        closeLabel="Back to the game"
        onClose={onClose}
      >
        <div className="menu-columns">
          <div className="menu-rail">
            <div role="tablist" aria-label="Menu" aria-orientation="vertical" onKeyDown={onTabKey}>
              {TAB_ORDER.map((name) => (
                <button
                  key={name}
                  id={`${id}-${name}`}
                  type="button"
                  role="tab"
                  aria-selected={name === tab}
                  aria-controls={`${id}-page`}
                  tabIndex={name === tab ? 0 : -1}
                  data-first={name === tab || undefined}
                  onClick={() => open(name)}
                >
                  {TABS[name]}
                </button>
              ))}
            </div>
            <div className="menu-exits">
              {saveStatus === 'saved' && online !== 'guest' && !(online && over) && (
                <button type="button" className="menu-save" onClick={onLeave}>
                  Save For Later
                </button>
              )}
              <button type="button" className="menu-quit" onClick={() => setQuitting(true)}>
                {online === 'guest' ? 'LEAVE' : 'QUIT'}
              </button>
            </div>
          </div>
          <div
            ref={page}
            id={`${id}-page`}
            className="menu-page"
            role="tabpanel"
            aria-labelledby={`${id}-${tab}`}
            tabIndex={-1}
          >
            {saveStatus !== 'saved' && (
              <p className="notice">{SAVE_TROUBLE[saveStatus]} Export the replay to keep it.</p>
            )}
            {tab === 'settings' && (
              <SettingsForm
                settings={settings}
                onChange={onSettings}
                online={online}
                timer={timer}
              />
            )}
            {tab === 'rules' && <Rules />}
            {tab === 'keys' && <Shortcuts online={online !== null} />}
            {tab === 'game' && (
              <>
                <dl className="game-facts">
                  <div>
                    <dt>Points to win</dt>
                    <dd>{config.targetPoints}</dd>
                  </div>
                  {HOUSE_RULES.map(([rule, name]) => (
                    <div key={rule}>
                      <dt>{name}</dt>
                      <dd>{config.houseRules[rule] ? 'On' : 'Off'}</dd>
                    </div>
                  ))}
                  {online && (
                    <div>
                      <dt>Room code</dt>
                      <dd className="seed">{controller.getSnapshot().online?.code}</dd>
                    </div>
                  )}
                  {!online && usesSeed && (
                    <div>
                      <dt>Board seed</dt>
                      <dd className="seed">{seed}</dd>
                    </div>
                  )}
                </dl>
                <p className="note">
                  These stay the same until the game ends. Choose others for your next game on the
                  start screen.
                </p>
                <ul className="menu-list">
                  {!online && (
                    <>
                      <MenuItem
                        name="Export replay"
                        detail="Save this game to a file"
                        onClick={download}
                      />
                      <MenuItem
                        name="Import a replay"
                        detail="Open a saved file instead of this game"
                        onClick={() => file.current!.click()}
                      />
                    </>
                  )}
                  <MenuItem
                    name="Copy bug report"
                    detail="The board and every move, to paste"
                    onClick={() => void copyReport()}
                  />
                </ul>
                {saveStatus === 'saved' && !over && online !== 'guest' && (
                  <p className="note">Your game is saved after every move.</p>
                )}
              </>
            )}
            <p className="menu-message" role="status">
              {message}
            </p>
            {tab === 'game' && reportText && (
              <textarea
                readOnly
                rows={5}
                aria-label="Bug report"
                value={reportText}
                onFocus={(event) => event.target.select()}
              />
            )}
          </div>
        </div>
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
      </Modal>
      {quitting && online !== 'guest' && (
        <QuitGame
          over={over}
          online={online === 'host'}
          onQuit={onQuit}
          onKeep={() => setQuitting(false)}
        />
      )}
      {quitting && online === 'guest' && (
        <LeaveRoom onLeave={onLeave} onKeep={() => setQuitting(false)} />
      )}
      {replacement && (
        <ReplaceGame
          view={view}
          onReplace={() => onImport(replacement)}
          onKeep={() => setReplacement(null)}
        />
      )}
    </>
  );
};
