import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Fixed-window counter per key. In memory and per API instance: it caps how
 * fast one client can probe share tokens or hammer public endpoints, but it
 * is not shared across replicas (a Redis-backed limiter would be).
 */
export class FixedWindowLimiter {
  private readonly windows = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: () => number = Date.now,
  ) {}

  /** Records a hit; false once `key` has used up this window. */
  hit(key: string): boolean {
    const now = this.now();
    if (this.windows.size > 10_000) this.prune(now);
    const window = this.windows.get(key);
    if (!window || window.resetAt <= now) {
      this.windows.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    window.count++;
    return window.count <= this.limit;
  }

  private prune(now: number): void {
    for (const [key, window] of this.windows) {
      if (window.resetAt <= now) this.windows.delete(key);
    }
  }
}

/** Public share/gallery lookups: 60 requests per minute per client IP. */
export const PUBLIC_LOOKUP_LIMIT = 60;

@Injectable()
export class PublicLookupRateLimitGuard implements CanActivate {
  private readonly limiter = new FixedWindowLimiter(PUBLIC_LOOKUP_LIMIT, 60_000);

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const key = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    if (!this.limiter.hit(key)) {
      throw new HttpException(
        'Too many requests, try again in a minute',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    return true;
  }
}
