import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { FixedWindowLimiter } from '../../common/rate-limit/rate-limit.guard';
import { Clock } from '../../common/clock/clock';

/** Entries submitted or withdrawn per user per minute. */
export const CHALLENGE_ENTRY_RATE_LIMIT = 10;
export const CHALLENGE_ENTRY_RATE_WINDOW_MS = 60_000;

/** In memory and per API instance, like the other community limiters. */
@Injectable()
export class ChallengeRateLimits {
  private readonly entries: FixedWindowLimiter;

  constructor(clock: Clock) {
    this.entries = new FixedWindowLimiter(
      CHALLENGE_ENTRY_RATE_LIMIT,
      CHALLENGE_ENTRY_RATE_WINDOW_MS,
      () => clock.now(),
    );
  }

  /** Throws 429 once `userId` has changed too many entries this minute. */
  entry(userId: string): void {
    if (!this.entries.hit(userId)) {
      throw new HttpException(
        'Too many entry changes. Wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
