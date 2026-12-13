import { API_CACHE_NAME } from './sw/sw-core';

/**
 * Deletes the patterns and projects the service worker kept for offline
 * reading. Called on sign-out, so the next person on a shared device can't
 * read the previous person's charts from the cache.
 */
export async function clearOfflineCopies(): Promise<void> {
  try {
    await globalThis.caches?.delete(API_CACHE_NAME);
  } catch {
    // Cache Storage unavailable (old browser, blocked site data): nothing was kept.
  }
}
