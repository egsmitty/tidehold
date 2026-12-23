import type { BotDecision, BotInput, BotLevel } from '../bots/index.ts';

/** What the interface knows when it asks for a move. The worker adds the generator and budget. */
export type DecideInput = Omit<BotInput, 'rng' | 'budget'>;

export interface DecideRequest {
  id: number;
  level: BotLevel;
  input: DecideInput;
  seed: string;
  /** The bot should stop searching by itself after this long. */
  thinkingMs: number;
}

export type WorkerReply =
  /** Sent once, when the worker's code has loaded. */
  | { type: 'ready' }
  | { type: 'decided'; id: number; decision: BotDecision }
  | { type: 'failed'; id: number; message: string };
