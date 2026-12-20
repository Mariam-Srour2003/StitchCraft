import 'reflect-metadata';

import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { JournalController } from './journal.controller';
import { JournalService } from './journal.service';

class HeaderUserGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const id = req.headers['x-user'];
    if (!id) return false;
    req.user = { id, email: `${id}@example.com` };
    return true;
  }
}

describe('/projects/:id/journal over HTTP', () => {
  let app: INestApplication;
  let service: { list: jest.Mock; create: jest.Mock; remove: jest.Mock };

  beforeEach(async () => {
    service = {
      list: jest.fn().mockResolvedValue({ entries: [], totalMinutes: 0 }),
      create: jest.fn().mockResolvedValue({ id: 'e1' }),
      remove: jest.fn().mockResolvedValue(undefined),
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [JournalController],
      providers: [{ provide: JournalService, useValue: service }],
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

  it('reads multipart fields: minutes as a number, the note trimmed, the photo passed on', async () => {
    await request(app.getHttpServer())
      .post('/projects/proj-1/journal')
      .set('x-user', 'alice')
      .field('note', '  Halfway  ')
      .field('minutes', '40')
      .field('workedOn', '2026-12-20')
      .attach('photo', Buffer.from('fake'), { filename: 'p.jpg', contentType: 'image/jpeg' })
      .expect(201);
    const [user, projectId, dto, photo] = service.create.mock.calls[0];
    expect([user, projectId]).toEqual(['alice', 'proj-1']);
    expect(dto).toEqual(
      expect.objectContaining({ note: 'Halfway', minutes: 40, workedOn: '2026-12-20' }),
    );
    expect(photo.mimetype).toBe('image/jpeg');
  });

  it.each([
    ['minutes over a day', { minutes: '1441' }],
    ['minutes that are not a number', { minutes: 'lots' }],
    ['a note over 2,000 characters', { note: 'x'.repeat(2001) }],
    ['a day that is not a date', { workedOn: 'yesterday' }],
  ])('rejects %s', async (_case, fields) => {
    let req = request(app.getHttpServer()).post('/projects/proj-1/journal').set('x-user', 'alice');
    for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
    await req.expect(400);
    expect(service.create).not.toHaveBeenCalled();
  });

  it('lists and deletes for the signed-in user only', async () => {
    await request(app.getHttpServer()).get('/projects/proj-1/journal').expect(403);
    await request(app.getHttpServer())
      .get('/projects/proj-1/journal')
      .set('x-user', 'alice')
      .expect(200);
    await request(app.getHttpServer())
      .delete('/projects/proj-1/journal/e1')
      .set('x-user', 'alice')
      .expect(204);
    expect(service.remove).toHaveBeenCalledWith('alice', 'proj-1', 'e1');
  });
});
