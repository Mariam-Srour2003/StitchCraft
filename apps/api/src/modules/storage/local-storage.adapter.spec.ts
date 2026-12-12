import { promises as fs } from 'fs';
import * as path from 'path';

import { allKeys, putAll, tempStorage } from '../../../test/fake-stored-records';
import type { LocalStorageAdapter } from './local-storage.adapter';

describe('LocalStorageAdapter (deleting and listing)', () => {
  let storage: LocalStorageAdapter;
  let rootDir: string;
  let cleanup: () => Promise<void>;

  beforeEach(async () => {
    ({ storage, rootDir, cleanup } = await tempStorage());
  });

  afterEach(() => cleanup());

  async function existsOnDisk(p: string): Promise<boolean> {
    return fs
      .lstat(p)
      .then(() => true)
      .catch(() => false);
  }

  describe('delete', () => {
    it('deletes one file and leaves its neighbours', async () => {
      await putAll(storage, ['exports/p1/chart.pdf', 'exports/p1/chart.svg']);

      await storage.delete('exports/p1/chart.pdf');

      expect(await allKeys(storage)).toEqual(['exports/p1/chart.svg']);
    });

    it('removes folders left empty, but never the storage root', async () => {
      await putAll(storage, ['uploads/user-1/a.png']);

      await storage.delete('uploads/user-1/a.png');

      expect(await existsOnDisk(path.join(rootDir, 'uploads'))).toBe(false);
      expect(await existsOnDisk(rootDir)).toBe(true);
    });

    it('treats a missing file (or folder) as already deleted', async () => {
      await expect(storage.delete('exports/nope/chart.pdf')).resolves.toBeUndefined();
      await putAll(storage, ['exports/p1/chart.pdf']);
      await expect(storage.delete('exports/p1/other.pdf')).resolves.toBeUndefined();
      expect(await allKeys(storage)).toEqual(['exports/p1/chart.pdf']);
    });

    it('does not delete a folder when given its key', async () => {
      await putAll(storage, ['exports/p1/chart.pdf']);
      await storage.delete('exports/p1');
      expect(await allKeys(storage)).toEqual(['exports/p1/chart.pdf']);
    });

    it.each(['../outside.txt', 'exports/../../outside.txt', '/etc/passwd', 'a\\..\\b', '', 'a//b'])(
      'rejects the unsafe key %j and deletes nothing outside the root',
      async (key) => {
        const outside = path.join(path.dirname(rootDir), 'outside.txt');
        await fs.writeFile(outside, 'keep me');

        await expect(storage.delete(key)).rejects.toThrow(/Invalid storage key/);
        expect(await fs.readFile(outside, 'utf8')).toBe('keep me');
      },
    );

    it('does not follow a symlinked folder out of the storage root', async () => {
      const outsideDir = path.join(path.dirname(rootDir), 'elsewhere');
      await fs.mkdir(outsideDir);
      await fs.writeFile(path.join(outsideDir, 'secret.txt'), 'keep me');
      await fs.symlink(outsideDir, path.join(rootDir, 'linked'));

      await storage.delete('linked/secret.txt');

      expect(await fs.readFile(path.join(outsideDir, 'secret.txt'), 'utf8')).toBe('keep me');
    });
  });

  describe('deleteFolder', () => {
    it("deletes everything under the folder, at any depth, and nothing else (not 'p10')", async () => {
      await putAll(storage, [
        'exports/p1/chart.pdf',
        'exports/p1/old/chart-v1.pdf',
        'exports/p10/chart.pdf',
        'uploads/user-1/a.png',
      ]);

      await storage.deleteFolder('exports/p1');

      expect(await allKeys(storage)).toEqual(['exports/p10/chart.pdf', 'uploads/user-1/a.png']);
    });

    it('is fine with a folder that does not exist', async () => {
      await expect(storage.deleteFolder('exports/never-exported')).resolves.toBeUndefined();
    });

    it.each(['', '..', '../root', 'exports/..', '/tmp', 'exports/'])(
      'rejects the unsafe folder %j (it would mean the root or outside it)',
      async (folder) => {
        await putAll(storage, ['exports/p1/chart.pdf']);
        await expect(storage.deleteFolder(folder)).rejects.toThrow(/Invalid storage key/);
        expect(await allKeys(storage)).toEqual(['exports/p1/chart.pdf']);
      },
    );

    it('removes a symlink inside the folder without touching what it points at', async () => {
      const outsideDir = path.join(path.dirname(rootDir), 'elsewhere');
      await fs.mkdir(outsideDir);
      await fs.writeFile(path.join(outsideDir, 'secret.txt'), 'keep me');
      await putAll(storage, ['exports/p1/chart.pdf']);
      await fs.symlink(outsideDir, path.join(rootDir, 'exports/p1/link'));

      await storage.deleteFolder('exports/p1');

      expect(await existsOnDisk(path.join(rootDir, 'exports/p1'))).toBe(false);
      expect(await fs.readFile(path.join(outsideDir, 'secret.txt'), 'utf8')).toBe('keep me');
    });
  });

  describe('list', () => {
    it('lists files under a folder with their modification time, skipping symlinks', async () => {
      await putAll(storage, ['exports/p1/chart.pdf', 'exports/p1/sub/x.csv', 'uploads/u/a.png']);
      await fs.symlink('/etc/hostname', path.join(rootDir, 'exports/p1/link'));

      const listed = await storage.list('exports');

      expect(listed.map((file) => file.key)).toEqual([
        'exports/p1/chart.pdf',
        'exports/p1/sub/x.csv',
      ]);
      expect(listed[0].lastModified.getTime()).toBeGreaterThan(0); // a Date (from another realm under jest)
    });

    it('returns nothing for a missing folder and rejects unsafe ones', async () => {
      await expect(storage.list('exports')).resolves.toEqual([]);
      await expect(storage.list('../')).rejects.toThrow(/Invalid storage key/);
    });
  });
});
