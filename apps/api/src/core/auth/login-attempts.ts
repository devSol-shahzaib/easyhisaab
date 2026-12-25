import { Injectable } from '@nestjs/common';
import { minutes } from '@nestjs/throttler';
import { TooManyLoginsException } from './auth.errors.js';

const MAX_ATTEMPTS = 10;
const WINDOW_MS = minutes(15);

/**
 * Limits failed logins per email, whatever IP address they come from.
 * shortcut: counts live in memory, move them to Redis together with the rate limits.
 */
@Injectable()
export class LoginAttempts {
  // Every entry lasts equally long, so the Map's insertion order is also the order they expire in.
  private readonly attempts = new Map<
    string,
    { count: number; expiresAt: number }
  >();

  /** Call before checking the password, so guesses sent at the same time are all counted. */
  start(email: string) {
    const now = Date.now();
    for (const [key, { expiresAt }] of this.attempts) {
      if (expiresAt > now) break;
      this.attempts.delete(key);
    }

    const entry = this.attempts.get(email);
    if (!entry) {
      this.attempts.set(email, { count: 1, expiresAt: now + WINDOW_MS });
    } else if (entry.count < MAX_ATTEMPTS) {
      entry.count++;
    } else {
      throw new TooManyLoginsException(
        Math.ceil((entry.expiresAt - now) / 1000),
      );
    }
  }

  /** The password was right, so earlier failures no longer count. */
  succeed(email: string) {
    this.attempts.delete(email);
  }
}
