import 'reflect-metadata';

import type { CanActivate, ExecutionContext, INestApplication } from '@nestjs/common';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { PrismaService } from '../../prisma/prisma.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ConversionController } from '../conversion/conversion.controller';
import { ConversionsService } from '../conversion/conversion.service';
import { TextDesignLimiter } from '../conversion/text-design-limiter';
import { ImagingService } from '../imaging/imaging.service';
import { ColorSetsController } from './color-sets.controller';
import { ColorSetsService } from './color-sets.service';
import { fakeColorSetsPrisma } from './fake-color-sets-prisma.spec-helper';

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

// A 1x1 PNG, enough for the upload checks (the imaging service is mocked).
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

describe('/color-sets over HTTP', () => {
  let app: INestApplication;
  let prisma: ReturnType<typeof fakeColorSetsPrisma>;
  let imaging: { analyze: jest.Mock };

  beforeEach(async () => {
    prisma = fakeColorSetsPrisma([
      {
        id: 'pat-1',
        name: 'Fox',
        type: 'cross_stitch',
        palette: [{ index: 0, symbol: 'A', color: { hex: '#123456', rgb: { r: 0, g: 0, b: 0 } } }],
        project: { userId: 'alice' },
      },
    ]);
    imaging = { analyze: jest.fn().mockResolvedValue({ ok: true }) };
    const moduleRef = await Test.createTestingModule({
      controllers: [ColorSetsController, ConversionController],
      providers: [
        ColorSetsService,
        { provide: PrismaService, useValue: prisma },
        { provide: ImagingService, useValue: imaging },
        { provide: ConversionsService, useValue: {} },
        // The converter's controller also serves AI designs (#58); unused here.
        { provide: TextDesignLimiter, useValue: { tryTake: () => true } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useClass(HeaderUserGuard)
      .compile();
    app = moduleRef.createNestApplication();
    // As in main.ts.
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterEach(() => app.close());

  const as = (user: string) => ({
    get: (url: string) => request(app.getHttpServer()).get(url).set('x-user', user),
    post: (url: string) => request(app.getHttpServer()).post(url).set('x-user', user),
    patch: (url: string) => request(app.getHttpServer()).patch(url).set('x-user', user),
    delete: (url: string) => request(app.getHttpServer()).delete(url).set('x-user', user),
  });

  const newSet = {
    name: ' Shelf yarn ',
    colors: [
      { code: 'Y1', name: 'Poppy', hex: '#d02020' },
      { name: 'Cream', hex: '#F4EEDC' },
    ],
  };

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/color-sets').expect(403);
  });

  it('create, list, read, update, delete', async () => {
    const created = await as('alice').post('/color-sets').send(newSet).expect(201);
    expect(created.body).toMatchObject({
      name: 'Shelf yarn',
      colors: [
        { code: 'Y1', name: 'Poppy', hex: '#D02020' },
        { name: 'Cream', hex: '#F4EEDC' },
      ],
    });
    const id = created.body.id;

    const list = await as('alice').get('/color-sets').expect(200);
    expect(list.body.map((s: { id: string }) => s.id)).toEqual([id]);
    expect((await as('bob').get('/color-sets').expect(200)).body).toEqual([]);

    await as('alice').get(`/color-sets/${id}`).expect(200);
    const renamed = await as('alice')
      .patch(`/color-sets/${id}`)
      .send({ name: 'Yarn', colors: [{ name: 'Moss', hex: '#4A5D23' }] })
      .expect(200);
    expect(renamed.body).toMatchObject({ name: 'Yarn', colors: [{ name: 'Moss' }] });

    await as('alice').delete(`/color-sets/${id}`).expect(200);
    await as('alice').get(`/color-sets/${id}`).expect(404);
  });

  it('is owner-only: 403 for anyone else', async () => {
    const { body } = await as('alice').post('/color-sets').send(newSet).expect(201);
    await as('bob').get(`/color-sets/${body.id}`).expect(403);
    await as('bob').patch(`/color-sets/${body.id}`).send({ name: 'Mine now' }).expect(403);
    await as('bob').delete(`/color-sets/${body.id}`).expect(403);
    await as('bob').get(`/color-sets/${body.id}/export`).expect(403);
    expect(prisma.rows.get(body.id)?.name).toBe('Shelf yarn');
  });

  it.each([
    ['no colours', { name: 'x', colors: [] }],
    ['a bad hex', { name: 'x', colors: [{ name: 'a', hex: 'red' }] }],
    ['a blank name', { name: '  ', colors: [{ name: 'a', hex: '#000000' }] }],
    [
      'a repeated code',
      {
        name: 'x',
        colors: [
          { code: '1', name: 'a', hex: '#000000' },
          { code: '1', name: 'b', hex: '#111111' },
        ],
      },
    ],
    ['an unknown field', { ...newSet, userId: 'bob' }],
  ])('400 for %s', async (_label, body) => {
    const res = await as('alice').post('/color-sets').send(body).expect(400);
    expect(res.body.statusCode).toBe(400);
    expect(prisma.colorSet.create).not.toHaveBeenCalled();
  });

  it('imports pasted text, and reports bad lines with numbers', async () => {
    const ok = await as('alice')
      .post('/color-sets/import')
      .send({ name: 'Beads', text: 'White,#FFFFFF\n#000000' })
      .expect(201);
    expect(ok.body.colorSet.colors).toHaveLength(2);
    expect(ok.body.skipped).toEqual([]);

    const bad = await as('alice')
      .post('/color-sets/import')
      .send({ name: 'Beads', text: 'White,#FFFFFF\nnot a colour' })
      .expect(400);
    expect(bad.body.errors).toEqual([expect.objectContaining({ line: 2, text: 'not a colour' })]);
  });

  it('imports an uploaded CSV file', async () => {
    const res = await as('alice')
      .post('/color-sets/import')
      .field('name', 'From CSV')
      .field('craftHint', 'diamond')
      .attach('file', Buffer.from('code,name,hex\r\n1,Red,#FF0000\r\n'), {
        filename: 'set.csv',
        contentType: 'text/csv',
      })
      .expect(201);
    expect(res.body.colorSet).toMatchObject({
      name: 'From CSV',
      craftHint: 'diamond',
      colors: [{ code: '1', name: 'Red', hex: '#FF0000' }],
    });
  });

  it('exports CSV as a download', async () => {
    const { body } = await as('alice').post('/color-sets').send(newSet).expect(201);
    const res = await as('alice').get(`/color-sets/${body.id}/export`).expect(200);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.headers['content-disposition']).toBe('attachment; filename="Shelf yarn.csv"');
    expect(res.text).toBe('code,name,hex\r\nY1,Poppy,#D02020\r\n,Cream,#F4EEDC\r\n');
  });

  it('makes a set from a pattern the user owns', async () => {
    const res = await as('alice')
      .post('/color-sets/from-pattern')
      .send({ patternId: 'pat-1' })
      .expect(201);
    expect(res.body.colors).toEqual([{ name: '#123456', hex: '#123456' }]);
    await as('bob').post('/color-sets/from-pattern').send({ patternId: 'pat-1' }).expect(403);
  });

  describe('the advisor with a colour set', () => {
    const analyze = (user: string, colorSetId: string) =>
      as(user)
        .post('/conversions/analyze')
        .field('targetType', 'cross_stitch')
        .field('width', '20')
        .field('height', '20')
        .field('colorCount', '8')
        .field('colorSetId', colorSetId)
        .attach('file', PNG, { filename: 'p.png', contentType: 'image/png' });

    it('matches against the owner’s set', async () => {
      const { body } = await as('alice').post('/color-sets').send(newSet).expect(201);
      await analyze('alice', body.id).expect(201);
      const [, params, colors] = imaging.analyze.mock.calls[0];
      expect(params.colorSetId).toBe(body.id);
      expect(colors.map((c: { name: string }) => c.name)).toEqual(['Poppy', 'Cream']);
    });

    it('refuses another user’s set (403) and a missing one (404)', async () => {
      const { body } = await as('alice').post('/color-sets').send(newSet).expect(201);
      await analyze('bob', body.id).expect(403);
      await analyze('bob', '3f2b8c1e-2d4a-4c7e-9b1a-1c2d3e4f5a6b').expect(404);
      expect(imaging.analyze).not.toHaveBeenCalled();
    });
  });
});
