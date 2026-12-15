import { TooManyLoginAttempts } from '../domain/errors.js';

export interface ThrottleSettings {
  maxFailures: number;
  windowMs: number;
  lockMs: number;
  /** Bounds memory when someone tries many different usernames. */
  maxTracked: number;
}

const DEFAULTS: ThrottleSettings = {
  maxFailures: 5,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000,
  maxTracked: 10_000,
};

interface Entry {
  failures: number;
  firstFailureAt: number;
  lockedUntil: number;
}

/**
 * Stops password guessing: after too many failures a username is locked for a while, even for
 * the right password. Unknown usernames are counted the same way, so the answer reveals nothing.
 * Kept in memory: a restart clears it, which is acceptable for a single server.
 */
export class LoginThrottle {
  private readonly entries = new Map<string, Entry>();
  private readonly settings: ThrottleSettings;

  constructor(
    settings: Partial<ThrottleSettings> = {},
    private readonly now: () => number = Date.now,
  ) {
    this.settings = { ...DEFAULTS, ...settings };
  }

  /** Throws TooManyLoginAttempts while the username is locked. */
  check(username: string): void {
    const entry = this.current(username);
    if (entry && entry.lockedUntil > this.now()) {
      const minutes = Math.ceil((entry.lockedUntil - this.now()) / 60_000);
      throw new TooManyLoginAttempts(
        `Too many failed sign-in attempts. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
      );
    }
  }

  get lockMinutes(): number {
    return Math.ceil(this.settings.lockMs / 60_000);
  }

  /** Counts a failure. attemptsLeft is 0 once the username is locked. */
  recordFailure(username: string): { failures: number; attemptsLeft: number } {
    const key = username.toLowerCase();
    const now = this.now();
    let entry = this.current(username);
    if (!entry) {
      if (this.entries.size >= this.settings.maxTracked) {
        // A Map keeps insertion order, so the first key is the oldest.
        this.entries.delete(this.entries.keys().next().value!);
      }
      entry = { failures: 0, firstFailureAt: now, lockedUntil: 0 };
      this.entries.set(key, entry);
    }
    entry.failures += 1;
    if (entry.failures >= this.settings.maxFailures) entry.lockedUntil = now + this.settings.lockMs;
    return {
      failures: entry.failures,
      attemptsLeft: Math.max(0, this.settings.maxFailures - entry.failures),
    };
  }

  recordSuccess(username: string): void {
    this.entries.delete(username.toLowerCase());
  }

  /** The entry, or undefined once both its counting window and its lock have passed. */
  private current(username: string): Entry | undefined {
    const key = username.toLowerCase();
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    const now = this.now();
    const windowOver = now - entry.firstFailureAt > this.settings.windowMs;
    if (windowOver && entry.lockedUntil <= now) {
      this.entries.delete(key);
      return undefined;
    }
    return entry;
  }
}
