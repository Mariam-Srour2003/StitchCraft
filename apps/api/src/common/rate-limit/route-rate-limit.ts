import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { HttpException, HttpStatus, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';

import { FixedWindowLimiter } from './rate-limit.guard';

/** How many requests one client may make to a route in a window. */
export interface RouteRateLimit {
  limit: number;
  windowMs: number;
}

export const RATE_LIMIT_KEY = 'hobbygrid:rate-limit';

/**
 * Caps how often one client (by IP address) may call a route. Stricter than
 * the default for routes that are expensive (photo conversion, PDF export) or
 * worth guessing at (login, sign-up).
 */
export const RateLimit = (limit: number, windowMs = 60_000) =>
  SetMetadata(RATE_LIMIT_KEY, { limit, windowMs } satisfies RouteRateLimit);

/**
 * The backstop every route gets: 300 requests a minute per IP, well above
 * what the editor's saves and the gallery's paging need.
 */
export const DEFAULT_RATE_LIMIT: RouteRateLimit = { limit: 300, windowMs: 60_000 };

/** Login and sign-up: enough for typos, too few to guess passwords. */
export const AUTH_RATE_LIMIT = 10;
/** Photo conversions, AI advice and exports: heavy work on the server. */
export const HEAVY_RATE_LIMIT = 30;

/**
 * Global guard: one in-memory fixed window per route and client IP, using
 * the route's `@RateLimit` or the default. Per API instance, like the
 * existing public-lookup limiter. Answers 429 with Retry-After.
 *
 * Behind a reverse proxy, set TRUST_PROXY so `request.ip` is the client's
 * address and not the proxy's (main.ts).
 */
@Injectable()
export class RouteRateLimitGuard implements CanActivate {
  private readonly limiters = new Map<string, FixedWindowLimiter>();

  constructor(private readonly reflector: Reflector) {}

  /** Current time; tests override it. */
  protected now(): number {
    return Date.now();
  }

  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const rule =
      this.reflector.getAllAndOverride<RouteRateLimit | undefined>(RATE_LIMIT_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? DEFAULT_RATE_LIMIT;
    const route = `${context.getClass().name}.${context.getHandler().name}`;
    let limiter = this.limiters.get(route);
    if (!limiter) {
      limiter = new FixedWindowLimiter(rule.limit, rule.windowMs, () => this.now());
      this.limiters.set(route, limiter);
    }
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const key = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
    if (limiter.hit(key)) return true;
    http.getResponse<Response>().setHeader('Retry-After', String(Math.ceil(rule.windowMs / 1000)));
    throw new HttpException('Too many requests, try again shortly', HttpStatus.TOO_MANY_REQUESTS);
  }
}
