import { HttpException, HttpStatus, Injectable } from '@nestjs/common';

import { FixedWindowLimiter } from '../../common/rate-limit/rate-limit.guard';
import { Clock } from '../../common/clock/clock';

/** Stitch-alongs one user may create per hour. */
export const SAL_CREATE_LIMIT = 5;
export const SAL_CREATE_WINDOW_MS = 60 * 60_000;

/** Join / leave / progress / name changes per user per minute. */
export const SAL_ACTION_LIMIT = 60;
export const SAL_ACTION_WINDOW_MS = 60_000;

/** In memory and per API instance, like the other community limiters. */
@Injectable()
export class SalRateLimits {
  private readonly creates: FixedWindowLimiter;
  private readonly actions: FixedWindowLimiter;

  constructor(clock: Clock) {
    const now = () => clock.now();
    this.creates = new FixedWindowLimiter(SAL_CREATE_LIMIT, SAL_CREATE_WINDOW_MS, now);
    this.actions = new FixedWindowLimiter(SAL_ACTION_LIMIT, SAL_ACTION_WINDOW_MS, now);
  }

  create(userId: string): void {
    if (!this.creates.hit(userId)) {
      throw new HttpException(
        'You have started several stitch-alongs recently. Try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  action(userId: string): void {
    if (!this.actions.hit(userId)) {
      throw new HttpException('Too many changes, slow down', HttpStatus.TOO_MANY_REQUESTS);
    }
  }
}
