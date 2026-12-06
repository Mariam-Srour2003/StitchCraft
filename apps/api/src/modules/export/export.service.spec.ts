import { ForbiddenException, Logger, NotFoundException } from '@nestjs/common';

import type { ConfigService } from '@nestjs/config';
import * as os from 'os';

import { allKeys, putAll, tempStorage } from '../../../test/fake-stored-records';
import type { PrismaService } from '../../prisma/prisma.service';
import { LocalStorageAdapter } from '../storage/local-storage.adapter';
import type { StorageAdapter } from '../storage/storage-adapter';
import { ExportService } from './export.service';

jest.mock('sharp', () =>
  jest.fn(() => ({
    png: () => ({ toBuffer: () => Promise.resolve(Buffer.from('fake-png-bytes')) }),
  })),
);

describe('ExportService', () => {
  let service: ExportService;
  let prisma: { pattern: { findUnique: jest.Mock } };
  let storage: {
    put: jest.Mock;
    exists: jest.Mock;
    signUrl: jest.Mock;
    list: jest.Mock;
    delete: jest.Mock;
  };
  // Real signing (no files are written): responses must carry genuinely signed links.
  const realStorage = new LocalStorageAdapter({
    get: (key: string) =>
      ({
        STORAGE_URL_SECRET: 'test-secret',
        STORAGE_LOCAL_DIR: os.tmpdir(),
        STORAGE_PUBLIC_BASE_URL: 'https://storage.local',
      })[key],
  } as unknown as ConfigService);

  /** True if `url` is a currently valid signed link for exactly `key`. */
  function isSignedLinkFor(url: string, key: string): boolean {
    const parsed = new URL(url);
    if (`${parsed.origin}${parsed.pathname}` !== `https://storage.local/${key}`) return false;
    return (
      realStorage.signedFilePath(
        key,
        parsed.searchParams.get('expires') ?? undefined,
        parsed.searchParams.get('sig') ?? undefined,
      ) !== null
    );
  }

  const ownedPattern = {
    id: 'pattern-1',
    projectId: 'proj-1',
    name: 'Test',
    type: 'cross_stitch',
    width: 2,
    height: 2,
    palette: [{ index: 0, symbol: 'A', color: { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 } } }],
    grid: [
      [
        [0, 1],
        [null, 1],
      ],
      [[null, 2]],
    ],
    meta: { createdFrom: 'blank' },
    project: { userId: 'user-1' },
    createdAt: new Date('2026-01-01'),
    updatedAt: new Date('2026-01-01'),
  };

  beforeEach(() => {
    prisma = { pattern: { findUnique: jest.fn() } };
    storage = {
      put: jest.fn((key: string) => Promise.resolve(key)),
      exists: jest.fn(() => Promise.resolve(true)),
      signUrl: jest.fn((key: string, ttl?: number) => realStorage.signUrl(key, ttl)),
      list: jest.fn(() => Promise.resolve([])),
      delete: jest.fn(() => Promise.resolve()),
    };
    service = new ExportService(
      prisma as unknown as PrismaService,
      storage as unknown as StorageAdapter,
    );
  });

  it('throws NotFoundException for a missing pattern', async () => {
    prisma.pattern.findUnique.mockResolvedValueOnce(null);
    await expect(service.generate('user-1', 'missing')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('throws ForbiddenException for a pattern owned by another user', async () => {
    prisma.pattern.findUnique.mockResolvedValueOnce({
      ...ownedPattern,
      project: { userId: 'someone-else' },
    });
    await expect(service.generate('user-1', 'pattern-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('stores all five export artifacts under a per-pattern prefix and returns signed links', async () => {
    prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);

    const result = await service.generate('user-1', 'pattern-1');

    const putKeys = storage.put.mock.calls.map((call) => call[0]);
    expect(putKeys).toEqual([
      'exports/pattern-1/chart.svg',
      'exports/pattern-1/chart.png',
      'exports/pattern-1/chart.pdf',
      'exports/pattern-1/paint-by-number.pdf',
      'exports/pattern-1/materials.csv',
    ]);
    expect(isSignedLinkFor(result.svgUrl, 'exports/pattern-1/chart.svg')).toBe(true);
    expect(isSignedLinkFor(result.pngUrl, 'exports/pattern-1/chart.png')).toBe(true);
    expect(isSignedLinkFor(result.pdfUrl, 'exports/pattern-1/chart.pdf')).toBe(true);
    expect(
      isSignedLinkFor(result.paintByNumberPdfUrl, 'exports/pattern-1/paint-by-number.pdf'),
    ).toBe(true);
    expect(isSignedLinkFor(result.materialsListUrl, 'exports/pattern-1/materials.csv')).toBe(true);
    // A link for one file does not open another.
    expect(isSignedLinkFor(result.pdfUrl, 'exports/pattern-1/chart.svg')).toBe(false);
  });

  it('reports when the links expire (15 minutes by default)', async () => {
    prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);
    const before = Date.now();
    const result = await service.generate('user-1', 'pattern-1');

    const expiresInMs = Date.parse(result.expiresAt) - before;
    expect(expiresInMs).toBeGreaterThan(14 * 60_000);
    expect(expiresInMs).toBeLessThanOrEqual(15 * 60_000 + 1000);
    expect(Number(new URL(result.pdfUrl).searchParams.get('expires')) * 1000).toBe(
      Date.parse(result.expiresAt),
    );
  });

  it('stores the SVG/PNG/PDF/CSV with correct MIME types', async () => {
    prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);
    await service.generate('user-1', 'pattern-1');

    const mimeTypes = storage.put.mock.calls.map((call) => call[2]);
    expect(mimeTypes).toEqual([
      'image/svg+xml',
      'image/png',
      'application/pdf',
      'application/pdf',
      'text/csv',
    ]);
  });

  describe('links (re-signing an existing export)', () => {
    it('returns freshly signed links without regenerating anything', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);

      const result = await service.links('user-1', 'pattern-1');

      expect(storage.put).not.toHaveBeenCalled();
      expect(storage.exists).toHaveBeenCalledWith('exports/pattern-1/chart.pdf');
      expect(isSignedLinkFor(result.pdfUrl, 'exports/pattern-1/chart.pdf')).toBe(true);
      expect(isSignedLinkFor(result.materialsListUrl, 'exports/pattern-1/materials.csv')).toBe(
        true,
      );
    });

    it('404s for a pattern that has never been exported', async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);
      storage.exists.mockResolvedValue(false);
      await expect(service.links('user-1', 'pattern-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it("refuses another user's pattern before signing anything", async () => {
      prisma.pattern.findUnique.mockResolvedValueOnce({
        ...ownedPattern,
        project: { userId: 'someone-else' },
      });
      await expect(service.links('user-1', 'pattern-1')).rejects.toBeInstanceOf(ForbiddenException);
      expect(storage.signUrl).not.toHaveBeenCalled();
    });
  });

  describe('regenerating (only the latest export is kept)', () => {
    let files: Awaited<ReturnType<typeof tempStorage>>;

    beforeEach(async () => {
      files = await tempStorage();
      service = new ExportService(prisma as unknown as PrismaService, files.storage);
    });

    afterEach(async () => {
      jest.restoreAllMocks();
      await files.cleanup();
    });

    it('overwrites the previous export and deletes files it no longer writes', async () => {
      await putAll(files.storage, [
        'exports/pattern-1/chart.pdf',
        'exports/pattern-1/chart-2025.pdf', // left by an older export
        'exports/pattern-1/old/legend.png',
        'exports/pattern-2/chart.pdf', // another pattern's export: untouched
      ]);
      prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);

      await service.generate('user-1', 'pattern-1');

      expect(await allKeys(files.storage)).toEqual([
        'exports/pattern-1/chart.pdf',
        'exports/pattern-1/chart.png',
        'exports/pattern-1/chart.svg',
        'exports/pattern-1/materials.csv',
        'exports/pattern-1/paint-by-number.pdf',
        'exports/pattern-2/chart.pdf',
      ]);
      expect((await files.storage.get('exports/pattern-1/chart.pdf')).toString()).not.toBe(
        'exports/pattern-1/chart.pdf',
      );
    });

    it('still returns the new export if removing old files fails', async () => {
      jest.spyOn(files.storage, 'list').mockRejectedValueOnce(new Error('EIO'));
      const errors = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      prisma.pattern.findUnique.mockResolvedValueOnce(ownedPattern);

      const result = await service.generate('user-1', 'pattern-1');

      expect(result.pdfUrl).toContain('exports/pattern-1/chart.pdf');
      expect(errors).toHaveBeenCalledWith(expect.stringContaining('EIO'));
    });
  });
});
