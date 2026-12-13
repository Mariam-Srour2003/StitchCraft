/// <reference lib="webworker" />
/**
 * Hobbygrid's service worker. Bundled after `ng build` by
 * tools/pwa/build-service-worker.mjs, which replaces the two constants
 * below with the release's precache list and version and writes `sw.js`
 * next to index.html. All decisions live in ./sw-core (unit-tested).
 */
import {
  API_CACHE_NAME,
  cacheFirst,
  classifyRequest,
  isWorkerMessage,
  networkFirst,
  shellCacheName,
  staleCaches,
} from './sw-core';

declare const self: ServiceWorkerGlobalScope;
declare const __HOBBYGRID_PRECACHE__: string[];
declare const __HOBBYGRID_VERSION__: string;

const VERSION = __HOBBYGRID_VERSION__;
const PRECACHE = __HOBBYGRID_PRECACHE__;
const SHELL_CACHE = shellCacheName(VERSION);
const PRECACHED = new Set(PRECACHE);
/** On a connection this slow, show the copy we have rather than a spinner. */
const API_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((cache) =>
      // 'reload' skips the HTTP cache, so the shell is the files of this release.
      cache.addAll(PRECACHE.map((url) => new Request(url, { cache: 'reload' }))),
    ),
  );
  // No skipWaiting() here: a new release waits until the page agrees to
  // reload (the "Update available" toast), so a stitcher mid-row isn't
  // switched to new code under their feet.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(staleCaches(names, VERSION).map((name) => caches.delete(name)));
      // Control the page that installed us, so it works offline from the first visit.
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  const data: unknown = event.data;
  if (!isWorkerMessage(data)) return;
  if (data.type === 'SKIP_WAITING') {
    void self.skipWaiting();
  } else {
    event.waitUntil(caches.delete(API_CACHE_NAME).then(() => undefined));
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const route = classifyRequest(request, self.location.origin, PRECACHED);

  switch (route.kind) {
    case 'navigation':
      event.respondWith(
        caches
          .open(SHELL_CACHE)
          .then((cache) =>
            cacheFirst<Request, Response>('/index.html', cache, (url) => fetch(url)),
          ),
      );
      return;
    case 'shell':
      event.respondWith(
        caches
          .open(SHELL_CACHE)
          .then((cache) => cacheFirst<Request, Response>(request, cache, (req) => fetch(req))),
      );
      return;
    case 'api-cache':
      event.respondWith(
        caches.open(API_CACHE_NAME).then((cache) =>
          networkFirst<Request, Response>(request, cache, (req) => fetch(req), {
            timeoutMs: API_TIMEOUT_MS,
          }),
        ),
      );
      return;
    default:
      // Auth, writes, downloads and signed links go straight to the network.
      return;
  }
});
