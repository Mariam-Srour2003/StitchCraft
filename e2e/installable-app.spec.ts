import { expect, test } from '@playwright/test';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import type { Pattern, User } from '@hobbygrid/types';

/**
 * The installable app, end to end, against a real production build: the
 * service worker only exists there (`nx run web:build` writes sw.js), so
 * this suite serves dist/ itself instead of using `ng serve`, with a small
 * in-process mock API. page.route() can't be used: requests made by the
 * service worker bypass it.
 *
 *   npx nx run web:build
 *   E2E_BASE_URL=http://localhost:4521 npx playwright test e2e/installable-app.spec.ts
 *
 * Runs in Playwright's bundled Chromium (full browser, new headless mode;
 * `npx playwright install chromium`), which has service workers and the
 * same installability checks (read here through the DevTools protocol) as
 * Google Chrome. To run it in an installed Google Chrome instead:
 *
 *   E2E_BROWSER_CHANNEL=chrome npx playwright test e2e/installable-app.spec.ts
 */

const PORT = 4521;
const ORIGIN = `http://localhost:${PORT}`;
const DIST = path.resolve(__dirname, '../dist/apps/web/browser');

const USER: User = { id: 'user-1', email: 'e2e@hobbygrid.dev', name: 'E2E Tester', createdAt: '' };

const PATTERN: Pattern = {
  id: 'pattern-offline',
  projectId: 'proj-1',
  name: 'Offline Roses',
  type: 'cross_stitch',
  width: 4,
  height: 4,
  palette: [{ index: 0, symbol: 'A', color: { hex: '#A8433A', rgb: { r: 168, g: 67, b: 58 } } }],
  grid: Array.from({ length: 4 }, () => [[0, 4]]),
  meta: { createdFrom: 'blank', fabricCount: 14 },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
};

let pattern: Pattern;
const patches: unknown[] = [];

function json(res: ServerResponse, body: unknown, status = 200): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

function mockApi(req: IncomingMessage, res: ServerResponse): void {
  const { pathname } = new URL(req.url ?? '/', ORIGIN);
  if (pathname === '/api/users/me') return json(res, USER);
  if (pathname === '/api/projects') return json(res, []);
  if (pathname === `/api/patterns/${PATTERN.id}`) {
    if (req.method === 'PATCH') {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        const update = JSON.parse(body);
        patches.push(update);
        pattern = { ...pattern, ...update, meta: { ...pattern.meta, ...update.meta } };
        json(res, pattern);
      });
      return;
    }
    return json(res, pattern);
  }
  return json(res, { message: 'Not found' }, 404);
}

let server: Server;

test.use({
  // 'chromium' is Playwright's bundled full Chromium in new headless mode. The
  // default headless shell doesn't report network emulation to the page
  // (navigator.onLine stays true, no 'offline' event), so the offline test fails there.
  channel: process.env.E2E_BROWSER_CHANNEL || 'chromium',
  baseURL: ORIGIN,
  serviceWorkers: 'allow',
});
test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  const built = existsSync(path.join(DIST, 'sw.js'));
  // CI's offline-app job builds first and sets this, so a missing build fails there instead of skipping.
  if (!built && process.env.E2E_REQUIRE_PWA_BUILD) {
    throw new Error(
      `No production build at ${DIST} (sw.js missing). Run \`npx nx run web:build\` first.`,
    );
  }
  test.skip(!built, 'Run `npx nx run web:build` first.');
  // The static server shared with `nx run web:serve-static` is an ES module;
  // a real dynamic import keeps Playwright's CommonJS transform away from it.
  const importEsm = new Function('url', 'return import(url)') as (url: string) => Promise<{
    createStaticServer(options: {
      root: string;
      api: (req: IncomingMessage, res: ServerResponse) => void;
    }): Server;
  }>;
  const serveStatic = path.resolve(__dirname, '../tools/pwa/serve-static.mjs');
  const { createStaticServer } = await importEsm(pathToFileURL(serveStatic).href);
  server = createStaticServer({ root: DIST, api: mockApi });
  await new Promise<void>((resolve) => server.listen(PORT, resolve));
});

test.afterAll(async () => {
  // Nothing to close when beforeAll skipped (no build). server?.close(resolve)
  // would then never call resolve and the hook would time out.
  if (!server) return;
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

test.beforeEach(async ({ context }) => {
  pattern = structuredClone(PATTERN);
  patches.length = 0;
  // A signed-in session, as left by the sign-in form.
  await context.addInitScript(() => {
    if (!localStorage.getItem('hobbygrid.accessToken')) {
      localStorage.setItem('hobbygrid.accessToken', 'fake-access-token');
      localStorage.setItem('hobbygrid.refreshToken', 'fake-refresh-token');
    }
  });
});

/** PNG width/height from the IHDR chunk. */
function pngSize(buffer: Buffer): { width: number; height: number } {
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

test('is installable: valid manifest, icons, and a service worker controlling the page', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Hobbygrid' })).toBeVisible();

  // The worker installs, activates and claims this very page.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 15_000,
  });

  // Manifest is linked and has what install needs.
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/manifest.webmanifest');
  const manifestResponse = await page.request.get(href!);
  expect(manifestResponse.headers()['content-type']).toContain('application/manifest+json');
  const manifest = await manifestResponse.json();
  expect(manifest).toMatchObject({
    name: 'Hobbygrid',
    short_name: 'Hobbygrid',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    theme_color: '#a8433a',
    background_color: '#faf9f7',
  });
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#a8433a');
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);

  // Every PNG icon exists at the size it claims; there is a maskable one.
  for (const icon of manifest.icons.filter((i: { type: string }) => i.type === 'image/png')) {
    const response = await page.request.get(icon.src);
    expect(response.ok()).toBe(true);
    const [w, h] = icon.sizes.split('x').map(Number);
    expect(pngSize(await response.body())).toEqual({ width: w, height: h });
  }
  expect(manifest.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true);

  // Chrome's own verdict.
  const cdp = await context.newCDPSession(page);
  const parsed = await cdp.send('Page.getAppManifest');
  expect(parsed.errors).toEqual([]);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Playwright contexts are incognito-like; that alone doesn't make the app uninstallable.
  const blocking = installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
  expect(blocking).toEqual([]);
});

test('works offline: app shell, a pattern opened before, and progress marked offline syncs later', async ({
  page,
  context,
}) => {
  // Online: open the app and the pattern once, so the worker has them.
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 15_000,
  });
  await page.goto(`/patterns/${PATTERN.id}`);
  await expect(page.getByRole('heading', { name: 'Offline Roses' })).toBeVisible();
  await page.goto(`/editor/${PATTERN.id}`);
  await expect(page.getByRole('radiogroup', { name: 'Work mode' })).toBeVisible();

  // Offline.
  await context.setOffline(true);
  console.log('DIAG before goto onLine=', await page.evaluate(() => navigator.onLine), 'ua=', await page.evaluate(() => navigator.userAgent));

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Hobbygrid' })).toBeVisible();
  console.log('DIAG after goto onLine=', await page.evaluate(() => navigator.onLine), 'controller=', await page.evaluate(() => !!navigator.serviceWorker.controller));
  await page.waitForTimeout(1000);
  console.log('DIAG after 1s onLine=', await page.evaluate(() => navigator.onLine), 'banner html=', await page.locator('sc-offline-banner').innerHTML());
  try { console.log('DIAG fetch=', await page.evaluate(() => fetch('/api/projects?x=' + Date.now()).then(r => 'status ' + r.status, e => 'error ' + e))); } catch (e) { console.log('DIAG fetch eval err', e); }
  await expect(page.getByText("You're offline — open patterns still work.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole('link', { name: 'Hobbygrid' })).toBeVisible();

  // The pattern opened earlier still loads (from the API cache), signed in.
  await page.goto(`/patterns/${PATTERN.id}`);
  await expect(page.getByRole('heading', { name: 'Offline Roses' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/patterns/${PATTERN.id}$`));

  // Mark a stitch in the editor and save, still offline.
  await page.goto(`/editor/${PATTERN.id}`);
  await page.getByRole('radio', { name: 'Stitch', exact: true }).click();
  const canvas = page.locator('sc-grid-canvas canvas').first();
  await expect(canvas).toBeVisible();
  await canvas.click({ position: { x: 5, y: 5 } }); // cell (0,0)
  await expect(page.getByText('1 of 16 done')).toBeVisible();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('button', { name: 'Saved on this device' })).toBeVisible();
  expect(patches).toHaveLength(0);

  // Reopened offline, the mark is still there (cached pattern + the save kept on the device).
  await page.reload();
  await page.getByRole('radio', { name: 'Stitch', exact: true }).click();
  await expect(page.getByText('1 of 16 done')).toBeVisible();

  // Back online: the save is sent without the user doing anything.
  await context.setOffline(false);
  await expect.poll(() => patches.length, { timeout: 10_000 }).toBe(1);
  expect((patches[0] as { meta: { progress: unknown } }).meta.progress).toEqual([
    [
      [1, 1],
      [null, 3],
    ],
    [[null, 4]],
    [[null, 4]],
    [[null, 4]],
  ]);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<number>((resolve) => {
            const open = indexedDB.open('hobbygrid-offline');
            open.onsuccess = () => {
              const req = open.result
                .transaction('pattern-saves', 'readonly')
                .objectStore('pattern-saves')
                .count();
              req.onsuccess = () => resolve(req.result);
            };
          }),
      ),
    )
    .toBe(0);
});

test('never caches auth, writes or downloads', async ({ page }) => {
  await page.goto(`/patterns/${PATTERN.id}`);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
    timeout: 15_000,
  });
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Offline Roses' })).toBeVisible();

  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const urls: string[] = [];
    for (const name of names) {
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
    }
    return { names, urls };
  });
  expect(cached.names.some((n) => n.startsWith('hobbygrid-shell-'))).toBe(true);
  expect(cached.urls).toContain(`${ORIGIN}/api/patterns/${PATTERN.id}`);
  expect(cached.urls).toContain(`${ORIGIN}/index.html`);
  expect(cached.urls.filter((u) => u.includes('/api/users/') || u.includes('/api/auth/'))).toEqual(
    [],
  );
  expect(JSON.parse(readFileSync(path.join(DIST, 'manifest.webmanifest'), 'utf8')).name).toBe(
    'Hobbygrid',
  );
});
