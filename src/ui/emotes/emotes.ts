/** What players can say to each other: a face, or a few words. */
export const FACES = {
  laugh: 'Laugh',
  love: 'Love it',
  cool: 'Cool',
  wow: 'Wow',
  cry: 'Cry',
  angry: 'Angry',
  sleepy: 'Yawn',
  robber: 'Hehehe',
} as const;
export const PHRASES = {
  goodGame: 'Good game!',
  goodLuck: 'Good luck!',
  niceMove: 'Nice move!',
  thanks: 'Thanks!',
  oops: 'Oops!',
  hurry: 'Any day now…',
} as const;

export type FaceId = keyof typeof FACES;
export type PhraseId = keyof typeof PHRASES;
export type EmoteId = FaceId | PhraseId;

export const isFace = (emote: EmoteId): emote is FaceId => Object.hasOwn(FACES, emote);
export const isEmote = (emote: unknown): emote is EmoteId =>
  typeof emote === 'string' && (Object.hasOwn(FACES, emote) || Object.hasOwn(PHRASES, emote));

/** One at a time, so that nobody can flood the table. */
export const EMOTE_GAP_MS = 1200;
