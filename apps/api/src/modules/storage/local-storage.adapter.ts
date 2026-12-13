import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Dirent } from 'fs';
import { promises as fs } from 'fs';
import * as path from 'path';

import { SignedUrl, StorageAdapter, StoredObject } from './storage-adapter';
import {
  storagePublicBaseUrl,
  storageRootDir,
  storageUrlSecret,
  storageUrlTtlSeconds,
} from './storage-config';
import { isSafeStorageKey, StorageUrlSigner, unixNow } from './storage-url-signer';

@Injectable()
export class LocalStorageAdapter implements StorageAdapter {
  readonly defaultUrlTtlSeconds: number;
  private readonly rootDir: string;
  private readonly publicBaseUrl: string;
  private readonly signer: StorageUrlSigner;

  constructor(config: ConfigService) {
    this.rootDir = storageRootDir(config);
    this.publicBaseUrl = storagePublicBaseUrl(config);
    this.signer = new StorageUrlSigner(storageUrlSecret(config));
    this.defaultUrlTtlSeconds = storageUrlTtlSeconds(config);
  }

  async put(key: string, data: Buffer): Promise<string> {
    const filePath = this.resolve(key);
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, data);
    return key;
  }

  async get(key: string): Promise<Buffer> {
    return fs.readFile(this.resolve(key));
  }

  async exists(key: string): Promise<boolean> {
    const filePath = this.tryResolve(key);
    if (!filePath) return false;
    try {
      return (await fs.stat(filePath)).isFile();
    } catch {
      return false;
    }
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolve(key);
    if (!(await this.parentStaysInsideRoot(filePath))) return;
    try {
      if (!(await fs.lstat(filePath)).isFile()) return; // a folder is not an object
    } catch (err) {
      if (isNotFound(err)) return;
      throw err;
    }
    await fs.rm(filePath, { force: true });
    await this.removeEmptyParents(filePath);
  }

  async deleteFolder(folder: string): Promise<void> {
    const dirPath = this.resolve(folder);
    if (!(await this.parentStaysInsideRoot(dirPath))) return;
    // Never follows symlinks: a link inside the folder is removed, not its target.
    await fs.rm(dirPath, { recursive: true, force: true });
    await this.removeEmptyParents(dirPath);
  }

  async list(folder: string): Promise<StoredObject[]> {
    const dirPath = this.resolve(folder);
    if (!(await this.parentStaysInsideRoot(dirPath))) return [];
    const isRealFolder = await fs
      .lstat(dirPath)
      .then((stat) => stat.isDirectory())
      .catch(() => false);
    if (!isRealFolder) return []; // missing, a file, or a symlink: nothing listed
    const found: StoredObject[] = [];
    const walk = async (dir: string, keyPrefix: string): Promise<void> => {
      let entries: Dirent[];
      try {
        entries = await fs.readdir(dir, { withFileTypes: true });
      } catch (err) {
        if (isNotFound(err) || isNotDirectory(err)) return;
        throw err;
      }
      for (const entry of entries) {
        const key = `${keyPrefix}/${entry.name}`;
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          await walk(full, key);
        } else if (entry.isFile()) {
          const stat = await fs.stat(full);
          found.push({ key, lastModified: stat.mtime });
        }
        // Symlinks and other special files are never storage objects: skipped.
      }
    };
    await walk(dirPath, folder);
    return found.sort((a, b) => a.key.localeCompare(b.key));
  }

  signUrl(key: string, ttlSeconds = this.defaultUrlTtlSeconds): SignedUrl {
    this.resolve(key); // never sign a key that could not be served
    const expires = unixNow() + ttlSeconds;
    const sig = this.signer.sign(key, expires);
    const encodedKey = key.split('/').map(encodeURIComponent).join('/');
    return {
      url: `${this.publicBaseUrl}/${encodedKey}?expires=${expires}&sig=${sig}`,
      expiresAt: new Date(expires * 1000),
    };
  }

  /**
   * The file a signed download link points at, or null if the link is
   * missing, wrong, expired, or names a key outside the storage root.
   * Used by StorageController, which serves this adapter's files.
   */
  signedFilePath(
    key: string,
    expires: unknown,
    sig: unknown,
    nowSeconds = unixNow(),
  ): string | null {
    if (!this.signer.verify(key, expires, sig, nowSeconds)) return null;
    return this.tryResolve(key);
  }

  /**
   * False if a symlinked folder on the way to `target` leads outside the
   * storage root (or the folder does not exist, so there is nothing to do).
   * Keys are checked lexically by `resolve`; this also covers links on disk,
   * so a delete can never reach files outside the root.
   */
  private async parentStaysInsideRoot(target: string): Promise<boolean> {
    try {
      const [root, parent] = await Promise.all([
        fs.realpath(this.rootDir),
        fs.realpath(path.dirname(target)),
      ]);
      return parent === root || parent.startsWith(root + path.sep);
    } catch {
      return false;
    }
  }

  /** Removes now-empty folders above `filePath`, stopping at the storage root. */
  private async removeEmptyParents(filePath: string): Promise<void> {
    let dir = path.dirname(filePath);
    while (dir.startsWith(this.rootDir + path.sep)) {
      try {
        await fs.rmdir(dir); // fails unless empty
      } catch {
        return;
      }
      dir = path.dirname(dir);
    }
  }

  private resolve(key: string): string {
    const filePath = this.tryResolve(key);
    if (!filePath) throw new Error(`Invalid storage key: ${JSON.stringify(key)}`);
    return filePath;
  }

  /** Absolute path for `key`, or null if the key is malformed or escapes the storage root. */
  private tryResolve(key: string): string | null {
    if (!isSafeStorageKey(key)) return null;
    const filePath = path.resolve(this.rootDir, key);
    return filePath.startsWith(this.rootDir + path.sep) ? filePath : null;
  }
}

function isNotFound(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === 'ENOENT';
}

function isNotDirectory(err: unknown): boolean {
  return (err as NodeJS.ErrnoException)?.code === 'ENOTDIR';
}
