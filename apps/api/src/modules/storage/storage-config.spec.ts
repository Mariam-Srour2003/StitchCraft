import type { ConfigService } from '@nestjs/config';

import {
  DEFAULT_STORAGE_URL_TTL_SECONDS,
  storageUrlSecret,
  storageUrlTtlSeconds,
} from './storage-config';

function configWith(values: Record<string, string | undefined>): ConfigService {
  return { get: (key: string) => values[key] } as unknown as ConfigService;
}

describe('storageUrlSecret', () => {
  it('uses STORAGE_URL_SECRET when set', () => {
    const logger = { warn: jest.fn() };
    const config = configWith({ STORAGE_URL_SECRET: 's3cret', NODE_ENV: 'production' });
    expect(storageUrlSecret(config, logger)).toBe('s3cret');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  it('refuses to start in production without it', () => {
    const logger = { warn: jest.fn() };
    expect(() => storageUrlSecret(configWith({ NODE_ENV: 'production' }), logger)).toThrow(
      /STORAGE_URL_SECRET must be set in production/,
    );
  });

  it('falls back to a random per-process secret with a warning in development', () => {
    const logger = { warn: jest.fn() };
    const config = configWith({ NODE_ENV: 'development' });
    const first = storageUrlSecret(config, logger);
    const second = storageUrlSecret(config, logger);
    expect(first).toMatch(/^[0-9a-f]{64}$/);
    expect(second).not.toBe(first);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('STORAGE_URL_SECRET'));
  });
});

describe('storageUrlTtlSeconds', () => {
  it('defaults to 15 minutes', () => {
    expect(storageUrlTtlSeconds(configWith({}))).toBe(DEFAULT_STORAGE_URL_TTL_SECONDS);
    expect(DEFAULT_STORAGE_URL_TTL_SECONDS).toBe(900);
  });

  it('reads STORAGE_URL_TTL_SECONDS', () => {
    expect(storageUrlTtlSeconds(configWith({ STORAGE_URL_TTL_SECONDS: '60' }))).toBe(60);
  });

  it.each(['0', '-5', '1.5', 'soon'])('rejects %s', (value) => {
    expect(() => storageUrlTtlSeconds(configWith({ STORAGE_URL_TTL_SECONDS: value }))).toThrow();
  });
});
