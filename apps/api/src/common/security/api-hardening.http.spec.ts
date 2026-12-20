import 'reflect-metadata';

import type { INestApplication } from '@nestjs/common';
import { Controller, Get, Module, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AllExceptionsFilter } from '../filters/all-exceptions.filter';
import {
  AUTH_RATE_LIMIT,
  DEFAULT_RATE_LIMIT,
  RateLimit,
  RouteRateLimitGuard,
} from '../rate-limit/route-rate-limit';
import { securityHeaders, trustProxySetting } from './security-headers';

let clock = 0;
class TestRateLimitGuard extends RouteRateLimitGuard {
  protected override now(): number {
    return clock;
  }
}

@Controller()
class TestController {
  @Post('login')
  @RateLimit(AUTH_RATE_LIMIT)
  login() {
    return { ok: true };
  }

  @Get('open')
  open() {
    return { ok: true };
  }

  @Get('storage/file.pdf')
  file() {
    return 'pdf';
  }
}

@Module({
  controllers: [TestController],
  providers: [{ provide: APP_GUARD, useClass: TestRateLimitGuard }],
})
class TestModule {}

describe('API hardening over HTTP', () => {
  let app: INestApplication;

  beforeEach(async () => {
    clock = 0;
    const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
    const nest = moduleRef.createNestApplication<NestExpressApplication>();
    nest.disable('x-powered-by');
    nest.use(securityHeaders);
    nest.setGlobalPrefix('api');
    nest.useGlobalFilters(new AllExceptionsFilter());
    await nest.init();
    app = nest;
  });

  afterEach(() => app.close());

  it('lets 10 logins a minute through from one address, then answers 429 with Retry-After', async () => {
    for (let i = 0; i < AUTH_RATE_LIMIT; i++) {
      await request(app.getHttpServer()).post('/api/login').expect(201);
    }
    const blocked = await request(app.getHttpServer()).post('/api/login').expect(429);
    expect(blocked.headers['retry-after']).toBe('60');

    // Other routes have their own, looser budget.
    await request(app.getHttpServer()).get('/api/open').expect(200);

    // A minute later the window resets.
    clock = 60_000;
    await request(app.getHttpServer()).post('/api/login').expect(201);
  });

  it('gives every other route the default budget', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < DEFAULT_RATE_LIMIT.limit; i++) {
      await request(server).get('/api/open').expect(200);
    }
    await request(server).get('/api/open').expect(429);
  });

  it('sends security headers, and no CSP on stored files', async () => {
    const json = await request(app.getHttpServer()).get('/api/open').expect(200);
    expect(json.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    });
    expect(json.headers['x-powered-by']).toBeUndefined();
    // Plain HTTP: no HSTS.
    expect(json.headers['strict-transport-security']).toBeUndefined();

    const file = await request(app.getHttpServer()).get('/api/storage/file.pdf').expect(200);
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.headers['content-security-policy']).toBeUndefined();
  });
});

describe('trustProxySetting', () => {
  it('trusts no proxy unless TRUST_PROXY says so', () => {
    expect(trustProxySetting(undefined)).toBeNull();
    expect(trustProxySetting('')).toBeNull();
    expect(trustProxySetting('false')).toBeNull();
  });

  it('reads a hop count, true, or a list of addresses', () => {
    expect(trustProxySetting('1')).toBe(1);
    expect(trustProxySetting('true')).toBe(true);
    expect(trustProxySetting('10.0.0.1, 10.0.0.2')).toEqual(['10.0.0.1', '10.0.0.2']);
  });
});
