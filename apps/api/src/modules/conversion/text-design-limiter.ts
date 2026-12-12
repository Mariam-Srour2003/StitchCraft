import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const HOUR_MS = 60 * 60 * 1000;

/**
 * How many AI designs one person may ask for per hour. Each one is a paid
 * model call, so a stuck button or a script can't run up the bill.
 * TEXT_DESIGNS_PER_HOUR (default 20). Kept in memory per API instance.
 */
@Injectable()
export class TextDesignLimiter {
  private readonly perHour: number;
  private readonly calls = new Map<string, number[]>();

  constructor(config: ConfigService) {
    const configured = Number(config.get<string>('TEXT_DESIGNS_PER_HOUR'));
    this.perHour = Number.isInteger(configured) && configured > 0 ? configured : 20;
  }

  /** Records a call and says whether it is allowed. */
  tryTake(userId: string): boolean {
    const now = this.clock();
    const recent = (this.calls.get(userId) ?? []).filter((t) => now - t < HOUR_MS);
    if (recent.length >= this.perHour) {
      this.calls.set(userId, recent);
      return false;
    }
    recent.push(now);
    this.calls.set(userId, recent);
    return true;
  }

  /** Current time; tests override it. */
  protected clock(): number {
    return Date.now();
  }
}
