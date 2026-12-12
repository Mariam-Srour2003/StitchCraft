import type { HttpException } from '@nestjs/common';

import {
  COMMENT_RATE_LIMIT,
  COMMENT_RATE_WINDOW_MS,
  CommunityRateLimits,
  LIKE_TOGGLE_WINDOW_MS,
} from './community-rate-limits';

const statusOf = (fn: () => void): number | null => {
  try {
    fn();
    return null;
  } catch (error) {
    return (error as HttpException).getStatus();
  }
};

describe('CommunityRateLimits', () => {
  it('limits comments per user per minute', () => {
    let now = 0;
    const limits = CommunityRateLimits.withClock(() => now);
    for (let i = 0; i < COMMENT_RATE_LIMIT; i++)
      expect(statusOf(() => limits.comment('u1'))).toBeNull();
    expect(statusOf(() => limits.comment('u1'))).toBe(429);
    expect(statusOf(() => limits.comment('u2'))).toBeNull();
    now = COMMENT_RATE_WINDOW_MS;
    expect(statusOf(() => limits.comment('u1'))).toBeNull();
  });

  it('allows one like toggle per second per user and pattern', () => {
    let now = 0;
    const limits = CommunityRateLimits.withClock(() => now);
    expect(statusOf(() => limits.likeToggle('u1', 'p1'))).toBeNull();
    expect(statusOf(() => limits.likeToggle('u1', 'p1'))).toBe(429);
    expect(statusOf(() => limits.likeToggle('u1', 'p2'))).toBeNull();
    expect(statusOf(() => limits.likeToggle('u2', 'p1'))).toBeNull();
    now = LIKE_TOGGLE_WINDOW_MS;
    expect(statusOf(() => limits.likeToggle('u1', 'p1'))).toBeNull();
  });
});
