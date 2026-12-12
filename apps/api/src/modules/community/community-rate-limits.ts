import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { FixedWindowLimiter } from '../../common/rate-limit/rate-limit.guard';

/** Comments posted or edited per user per minute. */
export const COMMENT_RATE_LIMIT = 5;
export const COMMENT_RATE_WINDOW_MS = 60_000;

/** Like / unlike requests per user per pattern per second. */
export const LIKE_TOGGLE_LIMIT = 1;
export const LIKE_TOGGLE_WINDOW_MS = 1_000;

/**
 * Basic abuse limits for likes and comments, keyed by user (and pattern for
 * likes). In memory and per API instance, like the public lookup limiter.
 */
@Injectable()
export class CommunityRateLimits {
  private comments!: FixedWindowLimiter;
  private likes!: FixedWindowLimiter;

  constructor() {
    this.useClock(Date.now);
  }

  /** For tests: limits measured against a fake clock. */
  static withClock(now: () => number): CommunityRateLimits {
    const limits = new CommunityRateLimits();
    limits.useClock(now);
    return limits;
  }

  /** Throws 429 once `userId` has posted or edited too many comments this minute. */
  comment(userId: string): void {
    if (!this.comments.hit(userId)) {
      throw new HttpException(
        'You are commenting too fast. Wait a minute and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Throws 429 on a second like/unlike of the same pattern within a second. */
  likeToggle(userId: string, patternId: string): void {
    if (!this.likes.hit(`${userId}:${patternId}`)) {
      throw new HttpException('Too many like changes, slow down', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private useClock(now: () => number): void {
    this.comments = new FixedWindowLimiter(COMMENT_RATE_LIMIT, COMMENT_RATE_WINDOW_MS, now);
    this.likes = new FixedWindowLimiter(LIKE_TOGGLE_LIMIT, LIKE_TOGGLE_WINDOW_MS, now);
  }
}
