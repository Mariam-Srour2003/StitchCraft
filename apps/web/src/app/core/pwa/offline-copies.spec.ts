import { clearOfflineCopies } from './offline-copies';
import { API_CACHE_NAME } from './sw/sw-core';

describe('clearOfflineCopies', () => {
  const original = (globalThis as { caches?: unknown }).caches;
  afterEach(() => {
    (globalThis as { caches?: unknown }).caches = original;
  });

  it('deletes the cache of patterns kept for offline reading', async () => {
    const remove = jest.fn().mockResolvedValue(true);
    (globalThis as { caches?: unknown }).caches = { delete: remove };
    await clearOfflineCopies();
    expect(remove).toHaveBeenCalledWith(API_CACHE_NAME);
  });

  it('is harmless without Cache Storage or when it fails', async () => {
    (globalThis as { caches?: unknown }).caches = undefined;
    await expect(clearOfflineCopies()).resolves.toBeUndefined();
    (globalThis as { caches?: unknown }).caches = {
      delete: jest.fn().mockRejectedValue(new Error()),
    };
    await expect(clearOfflineCopies()).resolves.toBeUndefined();
  });
});
