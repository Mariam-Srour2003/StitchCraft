#!/usr/bin/env node
/**
 * Draws Hobbygrid's app icon - a cross-stitched heart on a stitching grid -
 * and renders the PNGs the web app manifest and iOS need.
 *
 *   node tools/pwa/generate-icons.mjs
 *
 * Writes into apps/web/public/icons/. The outputs are committed; re-run this
 * only when the mark or the brand colours change. Uses the `sharp` that
 * apps/api already depends on (it is not a web dependency).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.join(repoRoot, 'apps/web/public/icons');
const sharp = createRequire(path.join(repoRoot, 'apps/api/package.json'))('sharp');

// From apps/web/src/app/shared/tokens/_tokens.scss
const PRIMARY = '#a8433a'; // --sc-color-primary
const CREAM = '#faf9f7'; // --sc-color-bg

/** 5x5 chart: 1 = a cross stitch. */
const HEART = ['01010', '11111', '11111', '01110', '00100'];

/**
 * The mark: grid lines plus an X in each stitched cell.
 * `scale` is the grid's share of the 512 canvas.
 */
function mark(scale) {
  const n = HEART.length;
  const size = 512 * scale;
  const cell = size / n;
  const origin = (512 - size) / 2;
  const lines = [];
  for (let i = 0; i <= n; i++) {
    const p = (origin + i * cell).toFixed(2);
    lines.push(`M${p} ${origin.toFixed(2)}V${(origin + size).toFixed(2)}`);
    lines.push(`M${origin.toFixed(2)} ${p}H${(origin + size).toFixed(2)}`);
  }
  const inset = cell * 0.2;
  const stitches = [];
  HEART.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== '1') return;
      const x0 = (origin + x * cell + inset).toFixed(2);
      const y0 = (origin + y * cell + inset).toFixed(2);
      const x1 = (origin + (x + 1) * cell - inset).toFixed(2);
      const y1 = (origin + (y + 1) * cell - inset).toFixed(2);
      stitches.push(`M${x0} ${y0}L${x1} ${y1}M${x1} ${y0}L${x0} ${y1}`);
    }),
  );
  const gridWidth = (cell * 0.05).toFixed(2);
  const stitchWidth = (cell * 0.16).toFixed(2);
  return [
    `<path d="${lines.join('')}" stroke="${CREAM}" stroke-opacity="0.4" stroke-width="${gridWidth}" fill="none"/>`,
    `<path d="${stitches.join('')}" stroke="${CREAM}" stroke-width="${stitchWidth}" stroke-linecap="round" fill="none"/>`,
  ].join('');
}

const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${body}</svg>\n`;

// "any" purpose: a rounded tile, the mark filling most of it.
const iconSvg = svg(`<rect width="512" height="512" rx="112" fill="${PRIMARY}"/>${mark(0.6)}`);
// "maskable": full-bleed background, the mark inside the central safe circle (40% radius).
const maskableSvg = svg(`<rect width="512" height="512" fill="${PRIMARY}"/>${mark(0.48)}`);

const outputs = [
  { file: 'icon-192.png', svg: iconSvg, size: 192 },
  { file: 'icon-512.png', svg: iconSvg, size: 512 },
  { file: 'icon-maskable-512.png', svg: maskableSvg, size: 512 },
  // iOS draws its own rounded corners, so it gets the full-bleed version.
  { file: 'apple-touch-icon.png', svg: maskableSvg, size: 180 },
  { file: 'favicon-32.png', svg: iconSvg, size: 32 },
];

await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, 'icon.svg'), iconSvg);
await writeFile(path.join(outDir, 'icon-maskable.svg'), maskableSvg);
for (const { file, svg: source, size } of outputs) {
  await sharp(Buffer.from(source), { density: 72 * (size / 512) * 4 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(path.join(outDir, file));
  console.log(`apps/web/public/icons/${file}`);
}
