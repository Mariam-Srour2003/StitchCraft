import type { ExecutionContext, HttpException } from '@nestjs/common';

import {
  FixedWindowLimiter,
  PUBLIC_LOOKUP_LIMIT,
  PublicLookupRateLimitGuard,
} from './rate-limit.guard';

describe('FixedWindowLimiter', () => {
  it('allows `limit` hits per window per key, then resets', () => {
    let now = 0;
    const limiter = new FixedWindowLimiter(2, 1000, () => now);
    expect(limiter.hit('a')).toBe(true);
    expect(limiter.hit('a')).toBe(true);
    expect(limiter.hit('a')).toBe(false);
    expect(limiter.hit('b')).toBe(true);
    now = 1000;
    expect(limiter.hit('a')).toBe(true);
  });
});

describe('PublicLookupRateLimitGuard', () => {
  it('answers 429 once one IP exceeds the limit', () => {
    const guard = new PublicLookupRateLimitGuard();
    const ctx = {
      switchToHttp: () => ({ getRequest: () => ({ ip: '1.2.3.4' }) }),
    } as unknown as ExecutionContext;
    for (let i = 0; i < PUBLIC_LOOKUP_LIMIT; i++) expect(guard.canActivate(ctx)).toBe(true);
    try {
      guard.canActivate(ctx);
      throw new Error('expected 429');
    } catch (error) {
      expect((error as HttpException).getStatus()).toBe(429);
    }
  });
});
