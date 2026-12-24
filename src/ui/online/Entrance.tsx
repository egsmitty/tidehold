import { useState, type FormEvent, type ReactNode } from 'react';
import { GAME_TITLE } from '../../shared/strings.ts';
import { Emblem } from '../art/index.ts';
import { BackButton } from './BackButton.tsx';
import { Connecting } from './Connecting.tsx';
import { nameProblem, typedName } from './names.ts';
import { CODE_LENGTH, LONGEST_NAME, cleanCode, cleanName } from './protocol.ts';
import { loadLastCode, loadPlayer, loadRoom, savePlayer } from './store.ts';
import type { Online } from './useOnline.ts';

type Way = 'create' | 'join';

const ICONS = {
  solo: 'M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10ZM2.5 22c0-5 3.800-8 9.500-8s9.500 3 9.500 8Z',
  create: 'M12 2 1.500 11H4v10h16V11h2.500Zm-1.500 8h3v2.500H16v3h-2.500V18h-3v-2.500H8v-3h2.500Z',
  join: 'M12 2h9v20h-9v-3h6V5h-6Zm-2 4 7 6-7 6v-4H2v-4h8Z',
} as const;
const Icon = ({ name }: { name: keyof typeof ICONS }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    <path d={ICONS[name]} fill="currentColor" fillRule="evenodd" />
  </svg>
);

const NameField = ({
  value,
  problem,
  onChange,
}: {
  value: string;
  problem: string | null;
  onChange: (name: string) => void;
}) => (
  <div className="entry">
    <label htmlFor="player-name">Your name</label>
    <div className="entry-box">
      <input
        id="player-name"
        value={value}
        autoComplete="off"
        spellCheck={false}
        placeholder="What the others see"
        aria-describedby="name-note"
        aria-invalid={value !== '' && problem !== null}
        onChange={(event) => onChange(typedName(event.target.value))}
      />
      <span className="entry-count" aria-hidden="true">
        {value.length}/{LONGEST_NAME}
      </span>
    </div>
    <p id="name-note" className={value !== '' && problem ? 'entry-problem' : undefined}>
      {(value !== '' && problem) || `Letters and numbers, up to ${LONGEST_NAME}.`}
    </p>
  </div>
);

/** One box for each letter. The real field lies over them, unseen. */
const CodeField = ({ value, onChange }: { value: string; onChange: (code: string) => void }) => (
  <div className="entry">
    <label htmlFor="room-code">Room code</label>
    <div className="code-boxes">
      <input
        id="room-code"
        value={value}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        aria-describedby="code-note"
        onChange={(event) => onChange(cleanCode(event.target.value))}
      />
      {Array.from({ length: CODE_LENGTH }, (_, i) => (
        <span key={i} aria-hidden="true" data-next={i === Math.min(value.length, CODE_LENGTH - 1)}>
          {value[i]}
        </span>
      ))}
    </div>
    <p id="code-note">The {CODE_LENGTH} letters your friend sees in their room.</p>
  </div>
);

/** First the choice between a room of your own and somebody else's, then a screen for each. */
export const Entrance = ({ online, onBack }: { online: Online; onBack: () => void }) => {
  const [way, setWay] = useState<Way | null>(null);
  const [player, setPlayer] = useState(loadPlayer);
  const [code, setCode] = useState(loadLastCode);
  const [unfinished] = useState(loadRoom);
  const problem = nameProblem(player.name);
  const ready = problem === null && (way !== 'join' || code.length === CODE_LENGTH);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const named = { ...player, name: cleanName(player.name) };
    savePlayer(named);
    if (way === 'join') online.join(code, named);
    else void online.create(named);
  };
  const error = online.error && (
    <p className="notice" role="alert">
      {online.error}
    </p>
  );
  const screen = (content: ReactNode, back: () => void) => (
    <div className="entrance" data-way={way ?? undefined}>
      <BackButton onClick={back} />
      {content}
      {error}
    </div>
  );

  if (online.opening) return <Connecting title="Opening your room…" />;
  if (way === null)
    return screen(
      <>
        <h2>Play online</h2>
        <p>Everyone needs their own copy of {GAME_TITLE}.</p>
        {unfinished && (
          <section className="resume" aria-labelledby="room-title">
            <Emblem player={0} size={52} />
            <div>
              <h3 id="room-title">Room {unfinished.saved.code}</h3>
              <p>
                A game with{' '}
                {unfinished.saved.members
                  .slice(1)
                  .map((m) => m.name)
                  .join(', ') || 'bots'}{' '}
                is not finished.
              </p>
            </div>
            <button
              type="button"
              className="block block-primary"
              onClick={() => {
                const name = problem ? unfinished.saved.members[0]!.name : cleanName(player.name);
                void online.create({ ...player, name }, true);
              }}
            >
              Reopen
            </button>
          </section>
        )}
        <div className="ways">
          <button type="button" className="block way-create" onClick={() => setWay('create')}>
            <Icon name="create" />
            <b>Create a room</b>
            <span>You host. Get a code and share it with your friends.</span>
          </button>
          <button type="button" className="block way-join" onClick={() => setWay('join')}>
            <Icon name="join" />
            <b>Join a room</b>
            <span>A friend hosts. Type in the code they gave you.</span>
          </button>
        </div>
        <button type="button" className="block way-solo" onClick={onBack}>
          <Icon name="solo" />
          <span>
            <b>Play solo</b> against the computer instead
          </span>
        </button>
      </>,
      onBack,
    );

  return screen(
    <form onSubmit={submit}>
      <header>
        <Icon name={way} />
        <div>
          <h2>{way === 'create' ? 'Create a room' : 'Join a room'}</h2>
          <p>{way === 'create' ? 'You are the host.' : 'Your friend is the host.'}</p>
        </div>
      </header>
      <NameField
        value={player.name}
        problem={problem}
        onChange={(name) => setPlayer({ ...player, name })}
      />
      {way === 'join' && <CodeField value={code} onChange={setCode} />}
      <button type="submit" className="block entrance-go" aria-disabled={!ready || undefined}>
        {way === 'join' ? 'Join' : 'Create'}
      </button>
      {way === 'create' && (
        <p className="entrance-note">
          The game runs on your computer, so keep it open while you play. If it closes, you can
          reopen the room and go on.
        </p>
      )}
    </form>,
    () => setWay(null),
  );
};
