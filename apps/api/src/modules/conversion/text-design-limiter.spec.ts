import type { ConfigService } from '@nestjs/config';

import { TextDesignLimiter } from './text-design-limiter';

class TestLimiter extends TextDesignLimiter {
  time = 0;
  protected override clock(): number {
    return this.time;
  }
}

const config = (value?: string) => ({ get: () => value }) as unknown as ConfigService;

describe('TextDesignLimiter', () => {
  it('allows the configured number per hour per person, then frees up as calls age', () => {
    const limiter = new TestLimiter(config('2'));
    expect(limiter.tryTake('u1')).toBe(true);
    limiter.time = 10 * 60 * 1000;
    expect(limiter.tryTake('u1')).toBe(true);
    expect(limiter.tryTake('u1')).toBe(false);
    expect(limiter.tryTake('u2')).toBe(true);
    limiter.time = 60 * 60 * 1000 + 1;
    expect(limiter.tryTake('u1')).toBe(true);
  });

  it('defaults to 20 an hour', () => {
    const limiter = new TestLimiter(config(undefined));
    for (let i = 0; i < 20; i++) expect(limiter.tryTake('u')).toBe(true);
    expect(limiter.tryTake('u')).toBe(false);
  });
});
