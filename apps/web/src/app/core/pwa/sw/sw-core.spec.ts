import type { CacheLike, ResponseLike } from './sw-core';
import {
  API_CACHE_NAME,
  buildPrecacheManifest,
  cacheFirst,
  classifyRequest,
  isPrecacheable,
  isSignedUrl,
  isStorable,
  isWorkerMessage,
  networkFirst,
  shellCacheName,
  staleCaches,
} from './sw-core';

const ORIGIN = 'https://hobbygrid.app';
const PRECACHED = new Set(['/index.html', '/main-ABC.js', '/icons/icon-192.png']);

const route = (url: string, method = 'GET', mode?: string) =>
  classifyRequest(
    { url: url.startsWith('http') ? url : ORIGIN + url, method, mode },
    ORIGIN,
    PRECACHED,
  );

interface FakeResponse extends ResponseLike {
  body: string;
}

function response(body: string, init: Partial<FakeResponse> = {}): FakeResponse {
  const res: FakeResponse = {
    body,
    ok: (init.status ?? 200) < 400,
    status: init.status ?? 200,
    type: init.type ?? 'basic',
    headers: init.headers ?? { get: () => null },
    clone: () => res,
  };
  return res;
}

function fakeCache(initial: Record<string, FakeResponse> = {}) {
  const entries = new Map(Object.entries(initial));
  const cache: CacheLike<string, FakeResponse> & { entries: Map<string, FakeResponse> } = {
    entries,
    match: jest.fn(async (req: string) => entries.get(req)),
    put: jest.fn(async (req: string, res: FakeResponse) => {
      entries.set(req, res);
    }),
  };
  return cache;
}

describe('cache names', () => {
  it('names the shell cache after the release', () => {
    expect(shellCacheName('abc123')).toBe('hobbygrid-shell-abc123');
  });

  it('marks older releases and old API cache formats stale, and leaves other caches alone', () => {
    const names = [
      'hobbygrid-shell-old',
      'hobbygrid-shell-new',
      API_CACHE_NAME,
      'hobbygrid-api-v0',
      'someone-elses-cache',
    ];
    expect(staleCaches(names, 'new')).toEqual(['hobbygrid-shell-old', 'hobbygrid-api-v0']);
  });
});

describe('classifyRequest', () => {
  it('serves page loads of app routes from the cached index.html', () => {
    expect(route('/', 'GET', 'navigate')).toEqual({ kind: 'navigation' });
    expect(route('/patterns/abc', 'GET', 'navigate')).toEqual({ kind: 'navigation' });
    expect(route('/index.html', 'GET', 'navigate')).toEqual({ kind: 'navigation' });
  });

  it('does not treat a navigation to a file as an app route', () => {
    expect(route('/report.pdf', 'GET', 'navigate')).toEqual({
      kind: 'passthrough',
      reason: 'not-in-build',
    });
  });

  it('serves files of the build cache-first', () => {
    expect(route('/main-ABC.js')).toEqual({ kind: 'shell' });
    expect(route('/icons/icon-192.png')).toEqual({ kind: 'shell' });
    expect(route('/main-OLD.js')).toEqual({ kind: 'passthrough', reason: 'not-in-build' });
  });

  it('keeps patterns and projects network-first for offline reading', () => {
    expect(route('/api/patterns/p1')).toEqual({ kind: 'api-cache' });
    expect(route('/api/patterns?projectId=x')).toEqual({ kind: 'api-cache' });
    expect(route('/api/projects')).toEqual({ kind: 'api-cache' });
    expect(route('/api/projects/x')).toEqual({ kind: 'api-cache' });
  });

  it('never caches writes', () => {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect(route('/api/patterns/p1', method)).toEqual({ kind: 'passthrough', reason: 'not-get' });
    }
  });

  it('never caches auth or the signed-in user', () => {
    expect(route('/api/auth/login')).toEqual({ kind: 'passthrough', reason: 'auth' });
    expect(route('/api/auth/refresh')).toEqual({ kind: 'passthrough', reason: 'auth' });
    expect(route('/api/users/me')).toEqual({ kind: 'passthrough', reason: 'auth' });
  });

  it('never caches downloads or signed links', () => {
    expect(route('/api/storage/exports/p1/chart.pdf')).toEqual({
      kind: 'passthrough',
      reason: 'download',
    });
    expect(route('/api/exports/p1')).toEqual({ kind: 'passthrough', reason: 'download' });
    expect(route('/api/patterns/p1?X-Amz-Signature=abc&X-Amz-Expires=60')).toEqual({
      kind: 'passthrough',
      reason: 'signed-url',
    });
    expect(route('/main-ABC.js?token=t')).toEqual({ kind: 'passthrough', reason: 'signed-url' });
  });

  it('leaves other origins and other API endpoints to the browser', () => {
    expect(route('https://bucket.s3.amazonaws.com/chart.pdf')).toEqual({
      kind: 'passthrough',
      reason: 'cross-origin',
    });
    expect(route('/api/conversions/job-1')).toEqual({
      kind: 'passthrough',
      reason: 'uncached-api',
    });
    expect(route('/api/patterns/p1/duplicate')).toEqual({
      kind: 'passthrough',
      reason: 'uncached-api',
    });
  });

  it('recognises signed URLs case-insensitively', () => {
    expect(isSignedUrl(new URL('https://x/a?x-goog-signature=1'))).toBe(true);
    expect(isSignedUrl(new URL('https://x/a?Signature=1'))).toBe(true);
    expect(isSignedUrl(new URL('https://x/a?projectId=1'))).toBe(false);
  });
});

describe('buildPrecacheManifest', () => {
  const hash = (text: string) => `h${text.length.toString(16).padStart(16, '0')}`;

  it('lists every built file except the worker, source maps and licences, sorted', () => {
    const manifest = buildPrecacheManifest(
      [
        { path: 'main-ABC.js', hash: '1' },
        { path: 'index.html', hash: '2' },
        { path: 'sw.js', hash: '3' },
        { path: 'main-ABC.js.map', hash: '4' },
        { path: '3rdpartylicenses.txt', hash: '5' },
        { path: 'icons\\icon-192.png', hash: '6' },
        { path: 'assets/.gitkeep', hash: '7' },
      ],
      hash,
    );
    expect(manifest.urls).toEqual(['/icons/icon-192.png', '/index.html', '/main-ABC.js']);
    expect(manifest.version).toHaveLength(12);
  });

  it('changes the version when any file or the worker changes, regardless of order', () => {
    const sha = (text: string) => {
      let h = 0;
      for (const c of text) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      return h.toString(16).padStart(12, '0');
    };
    const a = [
      { path: 'index.html', hash: '1' },
      { path: 'main.js', hash: '2' },
    ];
    const base = buildPrecacheManifest(a, sha).version;
    expect(buildPrecacheManifest([...a].reverse(), sha).version).toBe(base);
    expect(buildPrecacheManifest([a[0], { path: 'main.js', hash: '3' }], sha).version).not.toBe(
      base,
    );
    expect(buildPrecacheManifest(a, sha, 'new worker code').version).not.toBe(base);
  });

  it('skips dotfiles and licence files', () => {
    expect(isPrecacheable('.DS_Store')).toBe(false);
    expect(isPrecacheable('chunk.js.LICENSE.txt')).toBe(false);
    expect(isPrecacheable('manifest.webmanifest')).toBe(true);
  });
});

describe('isStorable', () => {
  it('stores only complete same-origin 200s that allow storing', () => {
    expect(isStorable(response('ok'))).toBe(true);
    expect(isStorable(response('nope', { status: 404 }))).toBe(false);
    expect(isStorable(response('opaque', { type: 'opaque', status: 0 }))).toBe(false);
    expect(isStorable(response('partial', { status: 206 }))).toBe(false);
    const noStore = response('private', {
      headers: { get: (n: string) => (n === 'cache-control' ? 'private, no-store' : null) },
    });
    expect(isStorable(noStore)).toBe(false);
  });
});

describe('cacheFirst', () => {
  it('answers from the cache without touching the network', async () => {
    const cache = fakeCache({ '/main.js': response('cached') });
    const fetchFn = jest.fn();
    const res = await cacheFirst('/main.js', cache, fetchFn);
    expect(res.body).toBe('cached');
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fetches and keeps a missing file', async () => {
    const cache = fakeCache();
    const res = await cacheFirst('/main.js', cache, async () => response('fresh'));
    expect(res.body).toBe('fresh');
    expect(cache.entries.get('/main.js')?.body).toBe('fresh');
  });

  it('does not keep error responses', async () => {
    const cache = fakeCache();
    await cacheFirst('/missing.js', cache, async () => response('404', { status: 404 }));
    expect(cache.put).not.toHaveBeenCalled();
  });
});

describe('networkFirst', () => {
  it('prefers the network and refreshes the saved copy', async () => {
    const cache = fakeCache({ '/api/patterns/p1': response('old') });
    const res = await networkFirst('/api/patterns/p1', cache, async () => response('new'));
    expect(res.body).toBe('new');
    expect(cache.entries.get('/api/patterns/p1')?.body).toBe('new');
  });

  it('falls back to the saved copy when offline', async () => {
    const cache = fakeCache({ '/api/patterns/p1': response('old') });
    const res = await networkFirst('/api/patterns/p1', cache, async () => {
      throw new TypeError('Failed to fetch');
    });
    expect(res.body).toBe('old');
  });

  it('passes the network error on when nothing was saved', async () => {
    const cache = fakeCache();
    await expect(
      networkFirst('/api/patterns/p1', cache, async () => {
        throw new TypeError('Failed to fetch');
      }),
    ).rejects.toThrow('Failed to fetch');
  });

  it('does not overwrite the saved copy with an error response', async () => {
    const cache = fakeCache({ '/api/patterns/p1': response('old') });
    const res = await networkFirst('/api/patterns/p1', cache, async () =>
      response('down', { status: 503 }),
    );
    expect(res.status).toBe(503);
    expect(cache.entries.get('/api/patterns/p1')?.body).toBe('old');
  });

  it('uses the saved copy when the network is slower than the timeout', async () => {
    const cache = fakeCache({ '/api/patterns/p1': response('old') });
    let finish: (r: FakeResponse) => void = () => undefined;
    const slow = new Promise<FakeResponse>((resolve) => (finish = resolve));
    const res = await networkFirst('/api/patterns/p1', cache, () => slow, {
      timeoutMs: 10,
      wait: () => Promise.resolve(),
    });
    expect(res.body).toBe('old');
    // The late answer still refreshes the copy for next time.
    finish(response('late'));
    await slow;
    await Promise.resolve();
    expect(cache.entries.get('/api/patterns/p1')?.body).toBe('late');
  });

  it('waits for a slow network when there is no saved copy', async () => {
    const cache = fakeCache();
    const res = await networkFirst('/api/patterns/p1', cache, async () => response('slow'), {
      timeoutMs: 10,
      wait: () => Promise.resolve(),
    });
    expect(res.body).toBe('slow');
  });

  it('uses the network answer when it beats the timeout', async () => {
    const cache = fakeCache({ '/api/patterns/p1': response('old') });
    const res = await networkFirst('/api/patterns/p1', cache, async () => response('new'), {
      timeoutMs: 10,
      wait: () => new Promise(() => undefined),
    });
    expect(res.body).toBe('new');
  });
});

describe('isWorkerMessage', () => {
  it('accepts only the messages the worker understands', () => {
    expect(isWorkerMessage({ type: 'SKIP_WAITING' })).toBe(true);
    expect(isWorkerMessage({ type: 'CLEAR_API_CACHE' })).toBe(true);
    expect(isWorkerMessage({ type: 'DELETE_EVERYTHING' })).toBe(false);
    expect(isWorkerMessage('SKIP_WAITING')).toBe(false);
    expect(isWorkerMessage(null)).toBe(false);
  });
});
