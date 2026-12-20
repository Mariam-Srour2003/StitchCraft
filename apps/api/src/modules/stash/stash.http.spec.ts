import 'reflect-metadata';

import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import type { StashEntry } from '@hobbygrid/types';

import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { StashController } from './stash.controller';
import { StashService } from './stash.service';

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

describe('/stash over HTTP', () => {
  let app: INestApplication;
  let service: Record<keyof StashService, jest.Mock>;

  beforeEach(async () => {
    service = {
      list: jest.fn().mockResolvedValue([]),
      upsert: jest.fn().mockImplementation(async (_user, dto) => dto),
      merge: jest.fn().mockResolvedValue([]),
      remove: jest.fn().mockResolvedValue(undefined),
      clear: jest.fn().mockResolvedValue(undefined),
    } as unknown as Record<keyof StashService, jest.Mock>;
    const moduleRef = await Test.createTestingModule({
      controllers: [StashController],
      providers: [{ provide: StashService, useValue: service }],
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

  const entry: StashEntry = {
    kind: 'bead',
    key: 'Hama Midi H18',
    label: 'Hama Midi H18 Black',
    hex: '#000000',
    quantity: 2,
  };

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/stash').expect(403);
  });

  it('sets an entry for the signed-in user', async () => {
    await request(app.getHttpServer())
      .put('/stash/entries')
      .set('x-user', 'alice')
      .send(entry)
      .expect(200);
    expect(service.upsert).toHaveBeenCalledWith('alice', expect.objectContaining(entry));
  });

  it.each([
    ['an unknown kind', { kind: 'glitter' }],
    ['a bad colour', { hex: 'black' }],
    ['a negative quantity', { quantity: -1 }],
    ['an empty key', { key: '' }],
    ['an extra field', { userId: 'bob' }],
  ])('rejects %s', async (_case, change) => {
    await request(app.getHttpServer())
      .put('/stash/entries')
      .set('x-user', 'alice')
      .send({ ...entry, ...change })
      .expect(400);
    expect(service.upsert).not.toHaveBeenCalled();
  });

  it('merges a list of entries', async () => {
    await request(app.getHttpServer())
      .post('/stash/merge')
      .set('x-user', 'alice')
      .send({ entries: [entry, { ...entry, kind: 'thread', key: '310' }] })
      .expect(200);
    expect(service.merge).toHaveBeenCalledWith('alice', {
      entries: [expect.objectContaining(entry), expect.objectContaining({ key: '310' })],
    });
  });

  it('removes one entry by kind and key, any characters allowed in the key', async () => {
    await request(app.getHttpServer())
      .delete('/stash/entries')
      .query({ kind: 'tile', key: '3.9 mm rhinestone R05/x' })
      .set('x-user', 'alice')
      .expect(204);
    expect(service.remove).toHaveBeenCalledWith('alice', {
      kind: 'tile',
      key: '3.9 mm rhinestone R05/x',
    });
  });

  it('clears the stash', async () => {
    await request(app.getHttpServer()).delete('/stash').set('x-user', 'alice').expect(204);
    expect(service.clear).toHaveBeenCalledWith('alice');
  });
});
