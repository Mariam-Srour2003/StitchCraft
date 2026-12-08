import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'fs';
import * as path from 'path';

import { SignedUrl, StorageAdapter } from './storage-adapter';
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
    await fs.rm(this.resolve(key), { force: true });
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
