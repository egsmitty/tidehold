import type { GameEvent, PlayerId } from '../../engine/types.ts';
import type { EmoteId } from './emotes.ts';

/** `after` is in milliseconds. */
export interface Face {
  player: PlayerId;
  emote: EmoteId;
  after: number;
}

const YOU = 0;
/** Seldom enough to stay funny. */
const CHANCE = 0.4;

const pick = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)]!;
const botsAt = (count: number): PlayerId[] => Array.from({ length: count - 1 }, (_, i) => i + 1);

const ANSWERS: Record<EmoteId, readonly EmoteId[]> = {
  laugh: ['laugh', 'angry', 'cool'],
  love: ['love', 'thanks', 'laugh'],
  cool: ['cool', 'sleepy', 'laugh'],
  wow: ['wow', 'cool', 'thanks'],
  cry: ['laugh', 'cry', 'oops'],
  angry: ['oops', 'laugh', 'robber'],
  sleepy: ['sleepy', 'angry', 'hurry'],
  robber: ['robber', 'angry', 'wow'],
  goodGame: ['goodGame', 'love'],
  goodLuck: ['goodLuck', 'thanks'],
  niceMove: ['thanks', 'cool'],
  thanks: ['love', 'cool'],
  oops: ['laugh', 'wow'],
  hurry: ['angry', 'oops', 'sleepy'],
};

/** Sometimes one of the computer players answers your face with another. */
export const answersTo = (emote: EmoteId, players: number): Face[] =>
  Math.random() < 0.6
    ? [
        {
          player: pick(botsAt(players)),
          emote: pick(ANSWERS[emote]),
          after: 900 + Math.random() * 900,
        },
      ]
    : [];

/** What the computer players make of a move. It must follow from things everyone has seen. */
export const reactionsTo = (
  events: readonly GameEvent[],
  players: number,
  scene: number,
): Face[] => {
  const won = events.find((event) => event.type === 'gameWon');
  if (won)
    return botsAt(players).map((player, i) => ({
      player,
      emote: player === won.winner ? 'cool' : pick(['goodGame', 'cry', 'wow']),
      after: scene * 0.4 + i * 350,
    }));
  if (Math.random() > CHANCE) return [];
  for (const event of events) {
    const face = (player: PlayerId, emotes: readonly EmoteId[]): Face[] =>
      player === YOU ? [] : [{ player, emote: pick(emotes), after: scene + 150 }];
    switch (event.type) {
      case 'stole':
        // The one who was robbed has more to say than the robber.
        return event.victim === YOU
          ? face(event.player, ['robber', 'laugh', 'thanks'])
          : face(event.victim, ['angry', 'cry', 'wow']);
      case 'monopolized': {
        const loser = event.taken.findIndex((count, id) => count > 1 && id !== YOU);
        return loser > 0 ? face(loser, ['angry', 'cry']) : [];
      }
      case 'longestRoadChanged':
      case 'largestArmyChanged':
        return event.holder === null ? [] : face(event.holder, ['cool', 'love']);
      case 'traded':
        return face(event.partner === YOU ? event.player : event.partner, ['thanks', 'love']);
      case 'discarded':
        return face(event.player, ['cry', 'oops', 'angry']);
      default:
        break;
    }
  }
  return [];
};
