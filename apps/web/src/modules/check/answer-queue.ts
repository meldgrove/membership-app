import type { Answer } from "@membership/shared/scoring";
import { ApiError } from "@membership/client/api";

export type Answers = Record<string, Answer>;

// Number reads when they start. A response can arrive after a save even though
// the server read the old answer. The order only matters within this tab.
let lastRead = 0;
export const beginAnswerRead = () => ++lastRead;

export type QueueState = {
  /** What was chosen here, saved or not. */
  chosen: Answers;
  /** Answers the server has not confirmed yet. */
  unsaved: number;
  /** Set while saving does not work but is tried again. */
  retrying: boolean;
  /** The server refused for good, e.g. because the round is over. Null otherwise. */
  refused: unknown;
};

const RETRY_DELAYS = [1_000, 3_000, 10_000, 30_000];

/** Trying again helps when the network or the server had a problem, not when the server said no. */
const isTemporary = (error: unknown) =>
  !(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429;

/**
 * Saves every answer at once and keeps it until the server confirmed it.
 * Each statement has one request at a time, so the last choice always wins.
 */
export class AnswerQueue {
  private pending = new Map<string, Answer>();
  private confirmedThrough = new Map<string, number>();
  private sending = new Set<string>();
  private failures = 0;
  private paused = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private listeners = new Set<() => void>();
  private state: QueueState = { chosen: {}, unsaved: 0, retrying: false, refused: null };

  constructor(private readonly save: (statementId: string, value: Answer) => Promise<unknown>) {}

  getState = () => this.state;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  /** A later read includes our save or a newer choice from another lead. */
  answersFor({ answers, read }: { answers: Answers; read: number }): Answers {
    const visible = { ...answers };
    for (const [id, value] of Object.entries(this.state.chosen)) {
      if (this.pending.has(id) || this.confirmedThrough.get(id)! >= read) visible[id] = value;
    }
    return visible;
  }

  choose(statementId: string, value: Answer) {
    this.pending.set(statementId, value);
    this.publish({ chosen: { ...this.state.chosen, [statementId]: value }, refused: null });
    this.sendAll();
  }

  /** Sends everything that is waiting, now. */
  sendAll = () => {
    this.paused = false;
    clearTimeout(this.timer);
    for (const statementId of this.pending.keys()) void this.send(statementId);
  };

  /** Stops trying again until the next `sendAll` or `choose`. */
  pause = () => {
    this.paused = true;
    clearTimeout(this.timer);
  };

  /** True once nothing is waiting; false when that takes longer than `milliseconds`. */
  settled(milliseconds: number): Promise<boolean> {
    if (this.pending.size === 0) return Promise.resolve(true);
    return new Promise((resolve) => {
      const finish = (result: boolean) => {
        clearTimeout(timeout);
        unsubscribe();
        resolve(result);
      };
      const timeout = setTimeout(() => finish(false), milliseconds);
      const unsubscribe = this.subscribe(() => {
        if (this.pending.size === 0) finish(true);
        else if (this.state.refused) finish(false);
      });
    });
  }

  private async send(statementId: string): Promise<void> {
    if (this.sending.has(statementId)) return;
    const value = this.pending.get(statementId)!;
    this.sending.add(statementId);
    try {
      await this.save(statementId, value);
    } catch (error) {
      this.sending.delete(statementId);
      if (!this.paused) this.fail(error);
      return;
    }
    this.sending.delete(statementId);
    const recovered = this.failures > 0;
    this.failures = 0;
    // Chosen again in the meantime: send that too.
    if (this.pending.get(statementId) === value) {
      this.pending.delete(statementId);
      this.confirmedThrough.set(statementId, lastRead);
    }
    this.publish({ retrying: false });
    // A reply after leaving must not send old choices over a later visit's edits.
    if (this.paused) return;
    if (recovered) this.sendAll();
    else if (this.pending.has(statementId)) void this.send(statementId);
  }

  private fail(error: unknown) {
    clearTimeout(this.timer);
    if (!isTemporary(error)) return this.publish({ retrying: false, refused: error });
    this.timer = setTimeout(this.sendAll, RETRY_DELAYS[Math.min(this.failures, RETRY_DELAYS.length - 1)]);
    this.failures += 1;
    this.publish({ retrying: true });
  }

  private publish(change: Partial<QueueState>) {
    this.state = { ...this.state, ...change, unsaved: this.pending.size };
    for (const listener of [...this.listeners]) listener();
  }
}
