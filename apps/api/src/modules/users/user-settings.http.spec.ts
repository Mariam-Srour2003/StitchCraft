import 'reflect-metadata';

import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import type { SyncedSettings } from '@hobbygrid/types';

import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { UserSettingsService } from './user-settings.service';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/** Signs the request in as whoever the x-user header names. */
class HeaderUserGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const id = req.headers['x-user'];
    if (!id) return false;
    req.user = { id, email: `${id}@example.com` };
    return true;
  }
}

const settings: SyncedSettings = {
  fabricCount: 16,
  drillSizeMm: 2.5,
  strands: 2,
  stitchesPerHour: 120,
  shopRegion: 'UK',
};

describe('/users/me/settings over HTTP', () => {
  let app: INestApplication;
  let service: { get: jest.Mock; save: jest.Mock };

  beforeEach(async () => {
    service = {
      get: jest.fn().mockResolvedValue(null),
      save: jest
        .fn()
        .mockImplementation(async (_user, dto) => ({ settings: dto, updatedAt: 'now' })),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [UsersController],
      providers: [
        { provide: UserSettingsService, useValue: service },
        { provide: UsersService, useValue: { findById: jest.fn() } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderUserGuard)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterEach(() => app.close());

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/users/me/settings').expect(403);
    await request(app.getHttpServer()).put('/users/me/settings').send(settings).expect(403);
  });

  it("reads and saves the signed-in user's settings", async () => {
    await request(app.getHttpServer()).get('/users/me/settings').set('x-user', 'alice').expect(200);
    expect(service.get).toHaveBeenCalledWith('alice');
    await request(app.getHttpServer())
      .put('/users/me/settings')
      .set('x-user', 'alice')
      .send(settings)
      .expect(200);
    expect(service.save).toHaveBeenCalledWith('alice', expect.objectContaining(settings));
  });

  it.each([
    ['a fabric count out of range', { fabricCount: 50 }],
    ['a fractional fabric count', { fabricCount: 14.5 }],
    ['an unknown strand count', { strands: 4 }],
    ['a pace of zero', { stitchesPerHour: 0 }],
    ['an unknown shop region', { shopRegion: 'Mars' }],
    ['an unknown field', { theme: 'dark' }],
  ])('refuses %s', async (_name, patch) => {
    await request(app.getHttpServer())
      .put('/users/me/settings')
      .set('x-user', 'alice')
      .send({ ...settings, ...patch })
      .expect(400);
    expect(service.save).not.toHaveBeenCalled();
  });
});
