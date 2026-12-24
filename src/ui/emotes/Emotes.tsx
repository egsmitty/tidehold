import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { PlayerId } from '../../engine/types.ts';
import { HUMAN, type GameTable } from '../game/controller.ts';
import type { Sound, SoundName } from '../sound/index.ts';
import { nameOf } from '../text/describe.ts';
import {
  EMOTE_GAP_MS,
  FACES,
  PHRASES,
  isFace,
  type EmoteId,
  type FaceId,
  type PhraseId,
} from './emotes.ts';
import { FaceArt } from './FaceArt.tsx';

const SHOWN_MS = 2800;
const SOUNDS: Partial<Record<EmoteId, SoundName>> = {
  laugh: 'giggle',
  robber: 'chuckle',
  cry: 'sheep',
  wow: 'gasp',
};

interface Bubble {
  id: number;
  player: PlayerId;
  emote: EmoteId;
  /** Beside the player's panel. */
  x: number;
  y: number;
}

let nextId = 1;

interface EmotesProps {
  controller: GameTable;
  sound: Sound;
  /** Whether you want to see the others' faces. Your own always show. */
  shown: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
}

/** The button with all faces and phrases, and the bubbles that appear beside the players. */
export const Emotes = ({ controller, sound, shown, open, onOpen }: EmotesProps) => {
  const [bubbles, setBubbles] = useState<readonly Bubble[]>([]);
  const [resting, setResting] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();
    const stop = controller.onEmote((player, emote) => {
      if (!shown && player !== HUMAN) return;
      const box = document
        .querySelector(`[data-anchor="player-${player}"]`)
        ?.getBoundingClientRect();
      const beside =
        box !== undefined && box.right < innerWidth * 0.6 && box.height < innerHeight / 2;
      const id = nextId++;
      const bubble: Bubble = {
        id,
        player,
        emote,
        x: box ? (beside ? box.right + 6 : box.left + box.width / 2) : 20,
        y: box ? (beside ? box.top + box.height / 2 : box.bottom + 80) : 120,
      };
      // Someone's next face takes the place of their last.
      setBubbles((all) => [...all.filter((old) => old.player !== player), bubble]);
      sound.play(SOUNDS[emote] ?? 'pop');
      const timer = setTimeout(() => {
        timers.delete(timer);
        setBubbles((all) => all.filter((old) => old.id !== id));
      }, SHOWN_MS);
      timers.add(timer);
    });
    return () => {
      stop();
      timers.forEach(clearTimeout);
    };
  }, [controller, sound, shown]);

  useEffect(() => {
    if (!resting) return;
    const timer = setTimeout(() => setResting(false), EMOTE_GAP_MS);
    return () => clearTimeout(timer);
  }, [resting]);

  const send = (emote: EmoteId) => {
    onOpen(false);
    button.current?.focus();
    if (resting) return;
    setResting(true);
    controller.emote(emote);
  };

  return (
    <>
      <div className="emotes">
        {open && (
          <div className="emote-tray" role="group" aria-label="Emotes">
            <div className="emote-faces">
              {(Object.keys(FACES) as FaceId[]).map((face) => (
                <button
                  key={face}
                  type="button"
                  aria-label={FACES[face]}
                  title={FACES[face]}
                  onClick={() => send(face)}
                >
                  <FaceArt face={face} size={68} />
                </button>
              ))}
            </div>
            <div className="emote-phrases">
              {(Object.keys(PHRASES) as PhraseId[]).map((phrase) => (
                <button key={phrase} type="button" onClick={() => send(phrase)}>
                  {PHRASES[phrase]}
                </button>
              ))}
            </div>
          </div>
        )}
        <button
          ref={button}
          type="button"
          className="emote-button"
          aria-label="Emotes"
          title="Emotes (Q)"
          aria-expanded={open}
          onClick={() => onOpen(!open)}
        >
          <FaceArt face="laugh" size={44} />
        </button>
      </div>
      {bubbles.map(({ id, player, emote, x, y }) => (
        <div
          key={id}
          className={isFace(emote) ? 'emote-bubble' : 'emote-bubble is-text'}
          role="status"
          style={{ left: x, top: y } as CSSProperties}
        >
          <span className="sr-only">{nameOf(player)}: </span>
          {isFace(emote) ? (
            <>
              <FaceArt face={emote} size={118} />
              <span className="sr-only">{FACES[emote]}</span>
            </>
          ) : (
            PHRASES[emote]
          )}
        </div>
      ))}
    </>
  );
};
