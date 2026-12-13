import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { promises as fs } from 'fs';
import * as os from 'os';
import * as path from 'path';
import request from 'supertest';

import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { LocalStorageAdapter } from './local-storage.adapter';
import { StorageController } from './storage.controller';
import { unixNow } from './storage-url-signer';

describe('StorageController (signed downloads)', () => {
  let app: INestApplication;
  let storage: LocalStorageAdapter;
  let rootDir: string;
  let outsideFile: string;

  beforeAll(async () => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'hobbygrid-storage-'));
    rootDir = path.join(tmp, 'root');
    outsideFile = path.join(tmp, 'outside.txt');
    await fs.writeFile(outsideFile, 'not yours');

    const values: Record<string, string> = {
      STORAGE_LOCAL_DIR: rootDir,
      STORAGE_PUBLIC_BASE_URL: 'http://localhost:3000/api/storage',
      STORAGE_URL_SECRET: 'test-storage-secret',
    };
    const moduleRef = await Test.createTestingModule({
      controllers: [StorageController],
      providers: [
        LocalStorageAdapter,
        { provide: ConfigService, useValue: { get: (key: string) => values[key] } },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();

    storage = moduleRef.get(LocalStorageAdapter);
    await storage.put('exports/pattern-1/chart.pdf', Buffer.from('%PDF-1.4 fake'));
    await storage.put('exports/pattern-1/chart.svg', Buffer.from('<svg/>'));
    await storage.put('uploads/user-1/abc-evil.html', Buffer.from('<script>alert(1)</script>'));
  });

  afterAll(async () => {
    await app.close();
    await fs.rm(path.dirname(rootDir), { recursive: true, force: true });
  });

  /** Path + query of a signed URL, as supertest wants it. */
  function signedPath(key: string, ttlSeconds?: number): string {
    const url = new URL(storage.signUrl(key, ttlSeconds).url);
    return `${url.pathname}${url.search}`;
  }

  it('serves a file for a valid signed link, with safe headers', async () => {
    const res = await request(app.getHttpServer())
      .get(signedPath('exports/pattern-1/chart.pdf', 600))
      .expect(200);

    expect(res.body.toString()).toBe('%PDF-1.4 fake');
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toMatch(/^inline; filename="chart.pdf"/);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    const maxAge = Number(/^private, max-age=(\d+)$/.exec(res.headers['cache-control'])?.[1]);
    expect(maxAge).toBeGreaterThan(590);
    expect(maxAge).toBeLessThanOrEqual(600);
  });

  it('sends SVG as a download, never inline', async () => {
    const res = await request(app.getHttpServer())
      .get(signedPath('exports/pattern-1/chart.svg'))
      .expect(200);
    expect(res.headers['content-disposition']).toMatch(/^attachment; filename="chart.svg"/);
  });

  it('never serves an unknown extension as HTML', async () => {
    const res = await request(app.getHttpServer())
      .get(signedPath('uploads/user-1/abc-evil.html'))
      .expect(200);
    expect(res.headers['content-type']).toBe('application/octet-stream');
    expect(res.headers['content-disposition']).toMatch(/^attachment;/);
  });

  it('returns 403 without a signature', async () => {
    await request(app.getHttpServer()).get('/api/storage/exports/pattern-1/chart.pdf').expect(403);
  });

  it('returns 403 for a signature with a missing expiry', async () => {
    const url = new URL(storage.signUrl('exports/pattern-1/chart.pdf').url);
    const sig = url.searchParams.get('sig');
    await request(app.getHttpServer())
      .get(`/api/storage/exports/pattern-1/chart.pdf?sig=${sig}`)
      .expect(403);
  });

  it('returns 403 for an expired link', async () => {
    const res = await request(app.getHttpServer())
      .get(signedPath('exports/pattern-1/chart.pdf', -1))
      .expect(403);
    expect(res.headers['content-type']).toMatch(/json/);
  });

  it('returns 403 when the signed link is reused for another key', async () => {
    const url = new URL(storage.signUrl('exports/pattern-1/chart.pdf').url);
    await request(app.getHttpServer())
      .get(`/api/storage/exports/pattern-1/chart.svg${url.search}`)
      .expect(403);
  });

  it('returns 403 when the expiry is pushed back', async () => {
    const url = new URL(storage.signUrl('exports/pattern-1/chart.pdf').url);
    url.searchParams.set('expires', String(unixNow() + 86_400));
    await request(app.getHttpServer()).get(`${url.pathname}${url.search}`).expect(403);
  });

  it('returns 403, not 404, for a file that does not exist without a valid link', async () => {
    await request(app.getHttpServer())
      .get('/api/storage/exports/nope/chart.pdf?expires=9999999999&sig=' + '0'.repeat(64))
      .expect(403);
  });

  it('returns 404 only to a valid link whose file is gone', async () => {
    await request(app.getHttpServer()).get(signedPath('exports/deleted/chart.pdf')).expect(404);
  });

  it('returns 403 for path traversal, even with a signature for that key', async () => {
    const expires = unixNow() + 600;
    // The signer is private; a correctly signed traversal key must still fail.
    const signer = (storage as unknown as { signer: { sign(k: string, e: number): string } })
      .signer;
    for (const key of ['../outside.txt', 'exports/../../outside.txt']) {
      const encoded = encodeURIComponent(key);
      await request(app.getHttpServer())
        .get(`/api/storage/${encoded}?expires=${expires}&sig=${signer.sign(key, expires)}`)
        .expect(403);
    }
    await request(app.getHttpServer())
      .get(`/api/storage/..%2Foutside.txt?expires=${expires}&sig=${'0'.repeat(64)}`)
      .expect(403);
  });

  it('will not sign a key outside the storage root', () => {
    expect(() => storage.signUrl('../outside.txt')).toThrow(/Invalid storage key/);
    expect(() => storage.signUrl(outsideFile)).toThrow(/Invalid storage key/);
  });
});

describe('LocalStorageAdapter.signUrl', () => {
  function adapter(values: Record<string, string>): LocalStorageAdapter {
    return new LocalStorageAdapter({
      get: (key: string) => values[key],
    } as unknown as ConfigService);
  }

  it('builds <base>/<encoded key>?expires=<unix>&sig=<64 hex> valid for the default 15 minutes', () => {
    const storage = adapter({
      STORAGE_URL_SECRET: 'x',
      STORAGE_LOCAL_DIR: os.tmpdir(),
      STORAGE_PUBLIC_BASE_URL: 'https://api.example.com/api/storage/',
    });
    const before = unixNow();
    const { url, expiresAt } = storage.signUrl('uploads/u1/my photo.png');

    expect(url).toMatch(
      /^https:\/\/api\.example\.com\/api\/storage\/uploads\/u1\/my%20photo\.png\?expires=\d+&sig=[0-9a-f]{64}$/,
    );
    const expires = Number(new URL(url).searchParams.get('expires'));
    expect(expires - before).toBeGreaterThanOrEqual(900);
    expect(expires - before).toBeLessThanOrEqual(901);
    expect(expiresAt.getTime()).toBe(expires * 1000);
  });

  it('honours STORAGE_URL_TTL_SECONDS and an explicit lifetime', () => {
    const storage = adapter({
      STORAGE_URL_SECRET: 'x',
      STORAGE_LOCAL_DIR: os.tmpdir(),
      STORAGE_URL_TTL_SECONDS: '120',
    });
    expect(storage.defaultUrlTtlSeconds).toBe(120);
    const now = unixNow();
    const short = Number(new URL(storage.signUrl('a.png').url).searchParams.get('expires'));
    const long = Number(new URL(storage.signUrl('a.png', 3600).url).searchParams.get('expires'));
    expect(short - now).toBeLessThanOrEqual(121);
    expect(long - now).toBeGreaterThanOrEqual(3600);
  });
});
