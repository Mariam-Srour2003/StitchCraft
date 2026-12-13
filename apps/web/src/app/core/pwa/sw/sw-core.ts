/**
 * The service worker's decisions, as pure functions: which requests it
 * handles and how, what its caches are called, which caches are stale, and
 * the two fetch strategies. `service-worker.ts` only wires these to the
 * worker's events, so everything here runs in Jest without a real worker.
 *
 * Kept free of DOM/WebWorker-only types: this file is compiled both into
 * the worker (webworker lib) and into the specs (dom lib).
 */

export const CACHE_PREFIX = 'hobbygrid-';

/** Bump when the API cache's format changes, so old entries are dropped on activate. */
export const API_CACHE_NAME = `${CACHE_PREFIX}api-v1`;

/** The app shell: the built files of one release. A new release gets a new cache. */
export function shellCacheName(version: string): string {
  return `${CACHE_PREFIX}shell-${version}`;
}

/** Our caches that the given release no longer uses. Other apps' caches on the origin are left alone. */
export function staleCaches(cacheNames: readonly string[], version: string): string[] {
  const keep = new Set([shellCacheName(version), API_CACHE_NAME]);
  return cacheNames.filter((name) => name.startsWith(CACHE_PREFIX) && !keep.has(name));
}

/** What the worker does with a request. */
export type RequestRoute =
  /** A page load inside the app: answer with the cached index.html (cache-first). */
  | { kind: 'navigation' }
  /** A file of the build: cache-first from the release's shell cache. */
  | { kind: 'shell' }
  /** A pattern/project read: network-first, falling back to the last copy we saw. */
  | { kind: 'api-cache' }
  /** Not ours to handle: the browser fetches it normally and nothing is stored. */
  | { kind: 'passthrough'; reason: PassthroughReason };

export type PassthroughReason =
  'not-get' | 'cross-origin' | 'signed-url' | 'auth' | 'download' | 'uncached-api' | 'not-in-build';

export interface RequestInfoLike {
  method: string;
  url: string;
  /** `Request.mode`: 'navigate' for page loads. */
  mode?: string;
}

/**
 * Query parameters that make a URL a capability: a signed or tokenised link
 * (S3/GCS/Azure presigned URLs, our own download tokens). Never stored -
 * they expire, and a cached copy would outlive the permission it encoded.
 */
const SIGNED_URL_PARAMS = [
  'x-amz-signature',
  'x-amz-credential',
  'x-goog-signature',
  'signature',
  'sig',
  'se', // Azure SAS expiry
  'token',
  'expires',
];

export function isSignedUrl(url: URL): boolean {
  let signed = false;
  url.searchParams.forEach((_value, key) => {
    if (SIGNED_URL_PARAMS.includes(key.toLowerCase())) signed = true;
  });
  return signed;
}

/** API paths whose GET responses may be kept for offline reading. */
const CACHEABLE_API_PATHS: readonly RegExp[] = [
  /^\/api\/patterns\/[^/]+$/, // one pattern: what the viewer and the editor open
  /^\/api\/patterns$/, // a project's pattern list (?projectId=...)
  /^\/api\/projects$/, // the projects page
  /^\/api\/projects\/[^/]+$/,
];

/** API paths that are never stored, whatever the method. */
const NEVER_CACHED_API_PREFIXES = ['/api/auth/', '/api/users/'];

/** Where exported files live; the links to them are handed out per request. */
const DOWNLOAD_PREFIXES = ['/api/storage/', '/api/exports/'];

/**
 * Decides how the worker treats one request.
 * `precached` holds the paths of the release's files (e.g. `/main-ABC.js`).
 */
export function classifyRequest(
  request: RequestInfoLike,
  origin: string,
  precached: ReadonlySet<string>,
): RequestRoute {
  if (request.method.toUpperCase() !== 'GET') return { kind: 'passthrough', reason: 'not-get' };

  const url = new URL(request.url);
  if (url.origin !== origin) return { kind: 'passthrough', reason: 'cross-origin' };
  if (isSignedUrl(url)) return { kind: 'passthrough', reason: 'signed-url' };

  const path = url.pathname;
  if (path === '/api' || path.startsWith('/api/')) {
    if (NEVER_CACHED_API_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      return { kind: 'passthrough', reason: 'auth' };
    }
    if (DOWNLOAD_PREFIXES.some((prefix) => path.startsWith(prefix))) {
      return { kind: 'passthrough', reason: 'download' };
    }
    if (CACHEABLE_API_PATHS.some((re) => re.test(path))) return { kind: 'api-cache' };
    return { kind: 'passthrough', reason: 'uncached-api' };
  }

  if (request.mode === 'navigate') {
    // A deep link like /patterns/abc is an app route; /something.pdf is a file.
    const lastSegment = path.slice(path.lastIndexOf('/') + 1);
    if (!lastSegment.includes('.') || path === '/index.html') return { kind: 'navigation' };
  }

  if (precached.has(path)) return { kind: 'shell' };
  return { kind: 'passthrough', reason: 'not-in-build' };
}

// ---- precache list --------------------------------------------------------

export interface BuiltFile {
  /** Path relative to the build output, with forward slashes (e.g. `chunk-AB12.js`). */
  path: string;
  /** Content hash of the file. */
  hash: string;
}

/** Files in the build output that are never precached. */
export function isPrecacheable(path: string): boolean {
  const name = path.slice(path.lastIndexOf('/') + 1);
  if (name === 'sw.js' || name.startsWith('.')) return false;
  if (name.endsWith('.map')) return false;
  if (name === '3rdpartylicenses.txt' || name.endsWith('.LICENSE.txt')) return false;
  return true;
}

export interface PrecacheManifest {
  /** Short content hash of the whole release: names the shell cache. */
  version: string;
  /** Root-relative URLs of every file to precache, sorted. */
  urls: string[];
}

/**
 * The release's precache list and version. `hashText` is injected so this
 * stays pure (the build script passes a SHA-256; specs pass something simple).
 * `extra` is folded into the version, e.g. the worker's own source, so a
 * change to the caching rules alone still starts a fresh shell cache.
 */
export function buildPrecacheManifest(
  files: readonly BuiltFile[],
  hashText: (text: string) => string,
  extra = '',
): PrecacheManifest {
  const kept = files
    .map((file) => ({ ...file, path: file.path.replace(/\\/g, '/').replace(/^\/+/, '') }))
    .filter((file) => isPrecacheable(file.path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const fingerprint = kept.map((file) => `${file.path}:${file.hash}`).join('\n') + `\n${extra}`;
  return {
    version: hashText(fingerprint).slice(0, 12),
    urls: kept.map((file) => `/${file.path}`),
  };
}

// ---- strategies -----------------------------------------------------------

export interface ResponseLike {
  ok: boolean;
  status: number;
  /** 'basic' for same-origin responses; opaque/cors responses are never stored. */
  type: string;
  headers: { get(name: string): string | null };
  clone(): ResponseLike;
}

export interface CacheLike<Req, Res extends ResponseLike> {
  match(request: Req | string): Promise<Res | undefined>;
  put(request: Req | string, response: Res): Promise<void>;
}

/** Whether a network response may be written to the API cache. */
export function isStorable(response: ResponseLike): boolean {
  if (!response.ok || response.status !== 200 || response.type !== 'basic') return false;
  const cacheControl = response.headers.get('cache-control') ?? '';
  return !/\bno-store\b/i.test(cacheControl);
}

/** App shell: the cached copy if there is one, otherwise the network (and keep it). */
export async function cacheFirst<Req, Res extends ResponseLike>(
  request: Req | string,
  cache: CacheLike<Req, Res>,
  fetchFn: (request: Req | string) => Promise<Res>,
): Promise<Res> {
  const cached = await cache.match(request);
  if (cached) return cached;
  const response = await fetchFn(request);
  if (response.ok && response.type === 'basic') await cache.put(request, response.clone() as Res);
  return response;
}

/**
 * Pattern reads: always try the network so an online user sees their latest
 * save; keep a copy; when the network fails (offline) or is too slow (`timeoutMs`,
 * a café's captive Wi-Fi) answer with the last copy instead. With no copy
 * the network gets as long as it needs, and its error is passed on.
 */
export async function networkFirst<Req, Res extends ResponseLike>(
  request: Req,
  cache: CacheLike<Req, Res>,
  fetchFn: (request: Req) => Promise<Res>,
  options: { timeoutMs?: number; wait?: (ms: number) => Promise<void> } = {},
): Promise<Res> {
  const network = fetchFn(request).then(async (response) => {
    if (isStorable(response)) await cache.put(request, response.clone() as Res);
    return response;
  });

  const fromCache = async (): Promise<Res> => {
    const cached = await cache.match(request);
    if (cached) return cached;
    return network; // nothing saved: the network's answer (or error) is all there is
  };

  const timeoutMs = options.timeoutMs;
  if (timeoutMs === undefined) return network.catch(fromCache);

  const wait = options.wait ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const timedOut = Symbol('timeout');
  const first = await Promise.race([
    network.catch(() => timedOut), // a network error is handled like a timeout
    wait(timeoutMs).then(() => timedOut),
  ]);
  if (first !== timedOut) return first as Res;
  // Keep a slow response from being reported as unhandled while we use the cache.
  network.catch(() => undefined);
  return fromCache();
}

// ---- page <-> worker messages ------------------------------------------------

export type WorkerMessage = { type: 'SKIP_WAITING' } | { type: 'CLEAR_API_CACHE' };

export function isWorkerMessage(data: unknown): data is WorkerMessage {
  if (typeof data !== 'object' || data === null) return false;
  const type = (data as { type?: unknown }).type;
  return type === 'SKIP_WAITING' || type === 'CLEAR_API_CACHE';
}
