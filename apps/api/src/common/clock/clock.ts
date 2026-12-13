import { Injectable } from '@nestjs/common';

/**
 * The API's notion of "now". Anything that decides by date on the server
 * (whether a challenge is open, whether a stitch-along part has unlocked)
 * asks this instead of calling Date.now(), so tests can pin the time with
 * FixedClock. All times are UTC milliseconds; screens convert for display.
 */
@Injectable()
export class Clock {
  now(): number {
    return Date.now();
  }

  date(): Date {
    return new Date(this.now());
  }
}

/** A clock that only moves when told to. For tests. */
export class FixedClock extends Clock {
  constructor(private current: number) {
    super();
  }

  override now(): number {
    return this.current;
  }

  set(at: number | string): void {
    this.current = typeof at === 'string' ? Date.parse(at) : at;
  }

  advance(ms: number): void {
    this.current += ms;
  }
}
