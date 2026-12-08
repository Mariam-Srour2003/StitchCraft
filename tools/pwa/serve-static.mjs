#!/usr/bin/env node
/**
 * Serves a production build of apps/web the way nginx does in the Docker
 * image, so the service worker and the install prompt can be tried locally
 * (they don't run under `ng serve`).
 *
 *   node tools/pwa/serve-static.mjs [dir] [--port 4521] [--api http://localhost:3000]
 *   npx nx run web:serve-static        # builds first
 *
 * - SPA fallback: unknown paths without a file extension get index.html.
 * - sw.js, index.html and the manifest are sent with `Cache-Control: no-cache`.
 * - /api/* is proxied to --api (default http://localhost:3000) when no
 *   handler is given; the e2e suite passes its own mock handler instead.
 *
 * localhost counts as a secure context, so the worker registers over plain HTTP.
 */
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
};

const NO_CACHE = new Set(['/sw.js', '/index.html', '/manifest.webmanifest']);

function proxyTo(target) {
  return (req, res) => {
    const upstream = new URL(req.url, target);
    const proxied = http.request(
      upstream,
      { method: req.method, headers: { ...req.headers, host: upstream.host } },
      (upstreamRes) => {
        res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
        upstreamRes.pipe(res);
      },
    );
    proxied.on('error', () => {
      res.writeHead(502, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message: `API not reachable at ${target}` }));
    });
    req.pipe(proxied);
  };
}

async function fileFor(root, pathname) {
  const resolved = path.resolve(root, `.${decodeURIComponent(pathname)}`);
  if (!resolved.startsWith(path.resolve(root))) return null; // no ../ escapes
  try {
    const info = await stat(resolved);
    return info.isFile() ? resolved : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ root: string, api?: (req: http.IncomingMessage, res: http.ServerResponse) => void, apiTarget?: string }} options
 */
export function createStaticServer({ root, api, apiTarget = 'http://localhost:3000' }) {
  const handleApi = api ?? proxyTo(apiTarget);
  return http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (pathname === '/api' || pathname.startsWith('/api/')) return handleApi(req, res);

    let file = await fileFor(root, pathname);
    let servedPath = pathname;
    if (!file && !path.extname(pathname)) {
      file = path.join(root, 'index.html');
      servedPath = '/index.html';
    }
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      return res.end('Not found');
    }
    res.writeHead(200, {
      'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': NO_CACHE.has(servedPath) ? 'no-cache' : 'public, max-age=31536000',
    });
    createReadStream(file).pipe(res);
  });
}

function parseArgs(argv) {
  const args = { dir: 'dist/apps/web/browser', port: 4521, api: 'http://localhost:3000' };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--port') args.port = Number(argv[++i]);
    else if (argv[i] === '--api') args.api = argv[++i];
    else args.dir = argv[i];
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { dir, port, api } = parseArgs(process.argv.slice(2));
  const root = path.resolve(dir);
  createStaticServer({ root, apiTarget: api }).listen(port, () => {
    console.log(`Serving ${root} at http://localhost:${port} (API -> ${api})`);
  });
}
