import type { PlayerId } from '../../engine/types.ts';

/** Seconds a player has for their turn; 0 for as long as they like. */
export const TURN_LIMITS = [0, 60, 90, 120] as const;
export type TurnLimit = (typeof TURN_LIMITS)[number];
export const isTurnLimit = (value: unknown): value is TurnLimit =>
  TURN_LIMITS.includes(value as TurnLimit);

/** For what others are asked in between: which cards to give up, or whether they want a trade. */
export const ANSWER_MS = 30_000;
/** After this many turns that ran out, someone is probably not there, and the wait gets short. */
const ASLEEP_AFTER = 2;
const ASLEEP_MS = 15_000;

/** Whom the game waits for, and since what. */
export interface Wait {
  limit: TurnLimit;
  /** Changes whenever a turn begins. */
  turn: string;
  active: PlayerId;
  /** Changes with each question to the table; null while it is the active player's own time. */
  question: string | null;
  /** People who have to do something. Bots and people without a connection are not timed. */
  people: readonly PlayerId[];
}

export interface Running {
  players: PlayerId[];
  /** Milliseconds left. */
  left: number;
}

/** The host's stopwatch. A turn's time stands still while the others are asked something. */
export class TurnClock {
  private turn = '';
  private left = 0;
  private question: string | null = null;
  private questionEnds = 0;
  private since: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private lateTurn: PlayerId | null = null;
  private readonly lateAnswers = new Set<PlayerId>();
  /** How many turns in a row ran out, for each player. */
  private readonly slept = new Map<PlayerId, number>();
  private ends: { players: PlayerId[]; at: number } | null = null;
  private readonly onLate: () => void;

  constructor(onLate: () => void) {
    this.onLate = onLate;
  }

  /** Their time is up, so the game goes on without them until the next turn or question. */
  isLate(player: PlayerId): boolean {
    return this.lateTurn === player || this.lateAnswers.has(player);
  }

  /** They are there after all. */
  awake(player: PlayerId): void {
    this.slept.delete(player);
  }

  running(): Running | null {
    if (!this.ends) return null;
    const { players, at } = this.ends;
    return { players, left: Math.max(0, at - performance.now()) };
  }

  /** Forgets everything, for the next game. */
  reset(): void {
    this.wait(null);
    this.slept.clear();
  }

  /** Looks again at whom the game waits for. `extra` is for dice that everyone watches first. */
  wait(wait: Wait | null, extra = 0): void {
    const now = performance.now();
    clearTimeout(this.timer);
    if (this.since !== null) this.left -= now - this.since;
    this.since = null;
    this.ends = null;
    if (!wait || wait.limit === 0) {
      this.turn = '';
      this.question = null;
      this.lateTurn = null;
      this.lateAnswers.clear();
      return;
    }
    const turn = `${wait.limit}/${wait.turn}`;
    if (turn !== this.turn) {
      this.turn = turn;
      this.lateTurn = null;
      const asleep = (this.slept.get(wait.active) ?? 0) >= ASLEEP_AFTER;
      this.left = asleep ? ASLEEP_MS : wait.limit * 1000;
    }
    this.left += extra;
    if (wait.question !== this.question) {
      this.question = wait.question;
      this.questionEnds = now + ANSWER_MS + extra;
      this.lateAnswers.clear();
    }
    const players = wait.people.filter((player) => !this.isLate(player));
    if (players.length === 0) return;
    const asked = wait.question !== null;
    const left = Math.max(0, asked ? this.questionEnds - now : this.left);
    if (!asked) this.since = now;
    this.ends = { players, at: now + left };
    this.timer = setTimeout(() => {
      this.since = null;
      this.ends = null;
      if (asked) players.forEach((player) => this.lateAnswers.add(player));
      else {
        this.left = 0;
        this.lateTurn = wait.active;
        this.slept.set(wait.active, (this.slept.get(wait.active) ?? 0) + 1);
      }
      this.onLate();
    }, left);
  }
}
