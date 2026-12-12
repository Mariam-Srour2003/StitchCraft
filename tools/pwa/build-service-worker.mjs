#!/usr/bin/env node
/**
 * Post-build step for apps/web: writes `sw.js` into the build output.
 *
 *   node tools/pwa/build-service-worker.mjs [outputDir]
 *
 * 1. Lists every file `ng build` wrote (default: dist/apps/web/browser) and
 *    hashes it.
 * 2. Turns that into the precache list and a release version with
 *    buildPrecacheManifest() from apps/web/src/app/core/pwa/sw/sw-core.ts - the same
 *    unit-tested code the worker uses.
 * 3. Bundles apps/web/src/app/core/pwa/sw/service-worker.ts with esbuild (the one
 *    @angular/build already ships), inlining the list and version.
 *
 * Wired into `nx run web:build` and the web package's `build` script, so
 * every production build ships a worker that matches its files.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const webRoot = path.join(repoRoot, 'apps/web');
const swDir = path.join(webRoot, 'src/app/core/pwa/sw');
const outDir = path.resolve(process.argv[2] ?? path.join(repoRoot, 'dist/apps/web/browser'));

// esbuild is not a direct dependency: borrow the copy @angular/build uses.
const requireFromWeb = createRequire(path.join(webRoot, 'package.json'));
const requireFromBuild = createRequire(requireFromWeb.resolve('@angular/build/package.json'));
const esbuild = requireFromBuild('esbuild');

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

async function listFiles(dir, prefix = '') {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...(await listFiles(path.join(dir, entry.name), rel)));
    else if (entry.isFile()) files.push(rel);
  }
  return files;
}

async function loadSwCore() {
  const result = await esbuild.build({
    entryPoints: [path.join(swDir, 'sw-core.ts')],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    write: false,
    logLevel: 'silent',
  });
  const code = result.outputFiles[0].text;
  return import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`);
}

async function main() {
  const { buildPrecacheManifest } = await loadSwCore();

  const paths = await listFiles(outDir);
  if (!paths.includes('index.html')) {
    throw new Error(`No index.html in ${outDir} - run "ng build" first.`);
  }
  const files = await Promise.all(
    paths.map(async (p) => {
      const data = await readFile(path.join(outDir, p));
      return { path: p, hash: sha256(data), size: data.length };
    }),
  );

  const workerSource = await Promise.all(
    ['sw-core.ts', 'service-worker.ts'].map((f) => readFile(path.join(swDir, f), 'utf8')),
  );
  const manifest = buildPrecacheManifest(files, sha256, workerSource.join('\n'));

  await esbuild.build({
    entryPoints: [path.join(swDir, 'service-worker.ts')],
    outfile: path.join(outDir, 'sw.js'),
    bundle: true,
    format: 'iife',
    target: 'es2020',
    minify: true,
    legalComments: 'none',
    logLevel: 'warning',
    define: {
      __HOBBYGRID_PRECACHE__: JSON.stringify(manifest.urls),
      __HOBBYGRID_VERSION__: JSON.stringify(manifest.version),
    },
  });

  const precached = new Set(manifest.urls);
  const kb =
    files.filter((f) => precached.has(`/${f.path}`)).reduce((sum, f) => sum + f.size, 0) / 1024;
  console.log(
    `sw.js: release ${manifest.version}, ${manifest.urls.length} files (${kb.toFixed(0)} kB) ` +
      `precached -> ${path.relative(repoRoot, outDir)}/sw.js`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
