import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import * as path from 'path';

/** Download links for photos and exports last 15 minutes unless configured otherwise. */
export const DEFAULT_STORAGE_URL_TTL_SECONDS = 15 * 60;

/** Where LocalStorageAdapter keeps files. */
export function storageRootDir(config: ConfigService): string {
  return path.resolve(
    config.get<string>('STORAGE_LOCAL_DIR') ?? path.join(process.cwd(), 'storage', 'local'),
  );
}

export function storagePublicBaseUrl(config: ConfigService): string {
  return (
    config.get<string>('STORAGE_PUBLIC_BASE_URL') ?? 'http://localhost:3000/api/storage'
  ).replace(/\/+$/, '');
}

/**
 * The HMAC key for signed download links (`STORAGE_URL_SECRET`).
 *
 * Production must set it, like the JWT secrets: the API refuses to start
 * without it. In development a random per-process secret is used instead,
 * with a warning - links then stop working whenever the API restarts, which
 * is harmless locally because the app asks for fresh links when it needs them.
 */
export function storageUrlSecret(
  config: ConfigService,
  logger: Pick<Logger, 'warn'> = new Logger('StorageConfig'),
): string {
  const secret = config.get<string>('STORAGE_URL_SECRET');
  if (secret) return secret;

  if (config.get<string>('NODE_ENV') === 'production') {
    throw new Error(
      'STORAGE_URL_SECRET must be set in production (generate one with: openssl rand -hex 32)',
    );
  }
  logger.warn(
    'STORAGE_URL_SECRET is not set: using a random secret for this process. ' +
      'Download links will stop working when the API restarts. Set it in .env to avoid this.',
  );
  return randomBytes(32).toString('hex');
}

/** Lifetime of a signed link (`STORAGE_URL_TTL_SECONDS`, default 15 minutes). */
export function storageUrlTtlSeconds(config: ConfigService): number {
  const raw = config.get<string | number>('STORAGE_URL_TTL_SECONDS');
  if (raw === undefined || raw === '') return DEFAULT_STORAGE_URL_TTL_SECONDS;
  const ttl = Number(raw);
  if (!Number.isInteger(ttl) || ttl <= 0) {
    throw new Error(`STORAGE_URL_TTL_SECONDS must be a positive whole number, got "${raw}"`);
  }
  return ttl;
}
