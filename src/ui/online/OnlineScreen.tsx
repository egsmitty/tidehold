import { useState, useSyncExternalStore } from 'react';
import { createBoard } from '../../engine/index.ts';
import { BOARD_TYPES, type HouseRules } from '../../engine/types.ts';
import {
  BOARD_TYPE_TEXT,
  GAME_TITLE,
  HOUSE_RULE_TEXT,
  LEVEL_NAMES,
  SPEED_NAMES,
  TURN_LIMIT_NAMES,
} from '../../shared/strings.ts';
import { COLORS, EMBLEMS } from '../../shared/playerStyle.ts';
import type { Look } from '../../shared/seating.ts';
import { Emblem, Token } from '../art/index.ts';
import { Ask } from '../components/Ask.tsx';
import { BoardView } from '../board/BoardView.tsx';
import { Choice, Stepper, Toggle } from '../components/controls.tsx';
import { loadCustomBoard, type OpponentLevel } from '../game/saves.ts';
import { SPEEDS } from '../game/settings.ts';
import { BoardArt } from '../screens/BoardArt.tsx';
import type { RoomClient } from './client.ts';
import type { RoomHost } from './host.ts';
import { TurnLimitChoice } from './TurnLimitChoice.tsx';
import { Connecting } from './Connecting.tsx';
import { Entrance } from './Entrance.tsx';
import type { RoomInfo } from './protocol.ts';
import { loadLastCode, loadPlayer, savePlayer } from './store.ts';
import type { Online, Session } from './useOnline.ts';

const LEVEL_OPTIONS = (Object.keys(LEVEL_NAMES) as OpponentLevel[]).map((value) => ({
  value,
  label: LEVEL_NAMES[value],
}));

const PREVIEW = createBoard(
  {
    playerCount: 4,
    boardType: 'classic',
    targetPoints: 10,
    houseRules: { friendlyRobber: false, eventDeck: false, marketDay: false, tradeFirst: false },
  },
  'online',
);

const RoomCode = ({ code }: { code: string }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="room-code">
      <div>
        <span>Room code</span>
        <b aria-label={[...code].join(' ')}>{code}</b>
      </div>
      <button
        type="button"
        className="block"
        onClick={() =>
          void navigator.clipboard.writeText(code).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
};

/** Everyone who is here, and the seats that bots will take. */
const SeatList = ({ room, host }: { room: RoomInfo; host: RoomHost | null }) => {
  const [removing, setRemoving] = useState<number | null>(null);
  return (
    <>
      <ul className="rivals room-seats" aria-label="Players">
        {/* From the host on, so that every screen shows the same list. */}
        {room.seats.map((_, i) => {
          const id = (room.host + i) % room.seats.length;
          const seat = room.seats[id]!;
          return (
            <li key={id}>
              <Emblem player={id} size={44} />
              <p>
                <b>
                  {seat.name}
                  {id === 0 && ' (you)'}
                </b>
                <span>
                  {seat.kind === 'bot'
                    ? `Bot, ${LEVEL_NAMES[seat.level].toLowerCase()}. Makes room for a player`
                    : id === room.host
                      ? 'Host'
                      : 'Ready to play'}
                </span>
              </p>
              {host && seat.kind === 'person' && id !== room.host && (
                <button type="button" className="block block-small" onClick={() => setRemoving(i)}>
                  Remove
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {host && removing !== null && room.seats[removing]?.kind === 'person' && (
        <Ask
          title={`Remove ${room.seats[removing].name}?`}
          no="Let them stay"
          yes="Remove"
          onNo={() => setRemoving(null)}
          onYes={() => {
            setRemoving(null);
            host.kick(removing);
          }}
        >
          They are sent out of the room.
        </Ask>
      )}
    </>
  );
};

/** Your color and your emblem. What someone else at the table has can't be chosen. */
const LookPicker = ({ room, client }: { room: RoomInfo; client: RoomClient }) => {
  const mine = room.looks[0]!;
  const choose = (change: Partial<Look>) => {
    const look = { ...mine, ...change };
    client.choose(look);
    savePlayer({ ...loadPlayer(), look });
  };
  /** Bots make way, so only people count. */
  const ownerOf = (part: keyof Look, value: number) => {
    const id = room.looks.findIndex(
      (look, i) => i > 0 && look[part] === value && room.seats[i]!.kind === 'person',
    );
    return id < 0 ? null : room.seats[id]!.name;
  };
  const row = (part: keyof Look, legend: string, names: readonly string[]) => (
    <fieldset className="looks">
      <legend>{legend}</legend>
      <div>
        {names.map((name, value) => {
          const owner = ownerOf(part, value);
          const label = owner ? `${name}, taken by ${owner}` : name;
          return (
            <label key={name} title={label} className={owner ? 'is-taken' : undefined}>
              <input
                type="radio"
                name={`look-${part}`}
                aria-label={label}
                checked={mine[part] === value}
                disabled={owner !== null}
                onChange={() => choose({ [part]: value })}
              />
              <span>
                <Token look={{ ...mine, [part]: value }} size={46} />
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
  return (
    <div className="setup-group">
      {row('color', 'Your color', COLORS)}
      {row('emblem', 'Your logo', EMBLEMS)}
    </div>
  );
};

const HostOptions = ({ room, host }: { room: RoomInfo; host: RoomHost }) => {
  const { config } = room;
  const change = (part: Partial<typeof config>) => host.change({ config: { ...config, ...part } });
  const people = room.seats.filter(({ kind }) => kind === 'person').length;
  const [custom] = useState(loadCustomBoard);
  const boards = BOARD_TYPES.filter((type) => type !== 'custom' || custom);
  return (
    <>
      <div className="setup-group">
        {people < 4 && (
          <Choice
            legend="Players at the table"
            value={config.playerCount}
            options={[
              { value: 3, label: '3' },
              { value: 4, label: '4' },
            ]}
            onChange={(playerCount) => change({ playerCount })}
          />
        )}
        {people < config.playerCount && (
          <Choice
            legend="Bots in empty seats"
            value={room.botLevel}
            options={LEVEL_OPTIONS}
            onChange={(botLevel) => host.change({ botLevel })}
          />
        )}
      </div>
      <div className="setup-group">
        <Choice
          className="speeds"
          legend="Game speed for everyone"
          value={room.speed}
          options={SPEEDS}
          onChange={(speed) => host.setSpeed(speed)}
        />
        <TurnLimitChoice value={room.turnLimit} onChange={(limit) => host.setTurnLimit(limit)} />
      </div>
      <div className="setup-group">
        <fieldset className="board-types">
          <legend>Board</legend>
          {boards.map((boardType) => (
            <label key={boardType}>
              <input
                type="radio"
                name="room-board"
                checked={config.boardType === boardType}
                onChange={() =>
                  change({ boardType, ...(boardType === 'custom' && { customBoard: custom! }) })
                }
              />
              <span className="block block-choice">
                <BoardArt type={boardType} />
                {boardType === 'custom' ? 'Your own board' : BOARD_TYPE_TEXT[boardType].name}
              </span>
            </label>
          ))}
        </fieldset>
      </div>
      <div className="setup-group field">
        <span>Points to win</span>
        <Stepper
          label="points to win"
          value={config.targetPoints}
          min={8}
          max={12}
          onChange={(targetPoints) => change({ targetPoints })}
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
            onChange={(on) => change({ houseRules: { ...config.houseRules, [rule]: on } })}
          />
        ))}
      </fieldset>
    </>
  );
};

const optionsText = ({ config, speed, turnLimit }: RoomInfo): string => {
  const rules = (Object.keys(HOUSE_RULE_TEXT) as (keyof HouseRules)[])
    .filter((rule) => config.houseRules[rule])
    .map((rule) => HOUSE_RULE_TEXT[rule].name.toLowerCase());
  const board =
    config.boardType === 'custom' ? "The host's own board" : BOARD_TYPE_TEXT[config.boardType].name;
  return `${board}, first to ${config.targetPoints} points. ${
    rules.length > 0 ? `House rules: ${rules.join(', ')}.` : 'No house rules.'
  } Speed: ${SPEED_NAMES[speed].toLowerCase()}. Turn timer: ${TURN_LIMIT_NAMES[turnLimit].toLowerCase()}.`;
};

const Lobby = ({
  session: { client, host },
  onLeave,
}: {
  session: Session;
  onLeave: () => void;
}) => {
  const { status, message, room } = useSyncExternalStore(client.subscribe, client.getSnapshot);
  const [closing, setClosing] = useState(false);
  if (!room || status === 'refused' || status === 'closed')
    return (
      <Connecting
        title={host ? 'Opening your room…' : `Joining room ${loadLastCode()}…`}
        problem={message}
        onBack={onLeave}
      />
    );
  const hostName = room.seats[room.host]!.name;
  const others = room.seats.filter(({ kind }) => kind === 'person').length > 1;
  return (
    <>
      <h2>{host ? 'Your room' : `${hostName}’s room`}</h2>
      <RoomCode code={room.code} />
      <div className="setup-group">
        <SeatList room={room} host={host} />
      </div>
      <LookPicker room={room} client={client} />
      {host ? (
        <HostOptions room={room} host={host} />
      ) : (
        <p className="setup-note">{optionsText(room)}</p>
      )}
      {status === 'lost' && (
        <p className="notice" role="alert">
          The connection dropped. Trying again…
        </p>
      )}
      <div className="setup-foot">
        {host ? (
          <button
            type="button"
            className="block block-start block-primary"
            onClick={() => host.start()}
          >
            Start game
          </button>
        ) : (
          <p role="status">Waiting for {hostName} to start the game.</p>
        )}
        <button
          type="button"
          className="block"
          onClick={host && others ? () => setClosing(true) : onLeave}
        >
          {host ? 'Close the room' : 'Leave'}
        </button>
      </div>
      {closing && (
        <Ask
          title="Close the room?"
          no="Stay"
          yes="Close it"
          onNo={() => setClosing(false)}
          onYes={onLeave}
        >
          Everyone who joined is sent out of the room.
        </Ask>
      )}
    </>
  );
};

/** Everything online that comes before a game. */
export const OnlineScreen = ({
  online,
  reducedMotion,
  onBack,
  onLeave,
}: {
  online: Online;
  reducedMotion: boolean;
  onBack: () => void;
  onLeave: () => void;
}) => {
  return (
    <main className="new-game online">
      <section className="preview" aria-hidden="true">
        <h1>{GAME_TITLE}</h1>
        <div className="preview-board" inert>
          <BoardView
            board={PREVIEW}
            robber={null}
            buildings={[]}
            roads={[]}
            reducedMotion={reducedMotion}
          />
        </div>
      </section>
      <div className="setup">
        {online.session ? (
          <Lobby session={online.session} onLeave={onLeave} />
        ) : (
          <Entrance online={online} onBack={onBack} />
        )}
      </div>
    </main>
  );
};
