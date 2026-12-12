/**
 * Conversion quality benchmark: runs the real conversion pipeline
 * (stitchPixels + buildGridFromPixels) over a fixed image set and scores
 * every result, so a change to the engine can show before/after numbers.
 *
 *   pnpm nx run api:bench
 *
 * Pixel-art variants run only on the pixel-art samples, at the sprite's own
 * size (one cell per sprite pixel, found with findSpriteSize) and with the
 * crisp nearest-neighbour resize, as the converter's pixel-art mode does.
 *
 * Settings (environment variables): BENCH_WIDTH (stitches wide, default 100),
 * BENCH_COLORS (default 30), BENCH_PREVIEW=1 to also write a PNG of every
 * result to apps/api/bench/out/. Results always go to out/results.json.
 *
 * Faces are found with the converter's own detector; images with a face also
 * get the colour error inside the face box, and the "subject weighting"
 * variants pass those faces to the converter (on faceless images they are
 * the same as their unweighted twin).
 *
 * Runs under Jest only because Jest is the TypeScript runner the API already
 * has; this is not a test and never fails on quality.
 */
import * as fs from 'fs';
import * as path from 'path';
import sharp from 'sharp';

import {
  buildGridFromPixels,
  type BuildGridOptions,
  cleanupMinRegionSize,
  conversionCatalogue,
  defaultColorCount,
} from '@hobbygrid/color';
import { decodeGrid, EMPTY_CELL } from '@hobbygrid/types';

import { findSpriteSize } from '../src/modules/imaging/analyze-image';
import { findFaces } from '../src/modules/imaging/faces/find-faces';
import { stitchPixels } from '../src/modules/imaging/stitch-pixels';
import { measurePattern, type PatternMetrics } from './metrics';
import { loadSampleImages } from './sample-images';

interface Variant {
  name: string;
  options: BuildGridOptions;
  /** Pixel-art mode at the sprite's own size; pixel-art samples only. */
  pixelArt?: boolean;
  /** Pass the detected faces to the converter (subject weighting). */
  focusFaces?: boolean;
  /** Colours to ask for, when the craft asks for its own number instead of BENCH_COLORS. */
  colors?: number;
}

const HAMA_MIDI = conversionCatalogue('fuse_bead', 'hama-midi');

/** Every option combination worth comparing. Add new engine settings here. */
const VARIANTS: Variant[] = [
  { name: 'default', options: {} },
  { name: 'cleanup', options: { cleanup: true } },
  { name: 'blend light', options: { dither: 'light' } },
  { name: 'blend full', options: { dither: 'full' } },
  { name: 'blend light + cleanup', options: { dither: 'light', cleanup: true } },
  { name: 'Hama Midi beads', options: { catalogue: HAMA_MIDI } },
  { name: 'Hama Midi beads, blend light', options: { catalogue: HAMA_MIDI, dither: 'light' } },
  { name: 'subject weighting', options: {}, focusFaces: true },
  { name: 'subject weighting + cleanup', options: { cleanup: true }, focusFaces: true },
  { name: 'subject weighting, blend light', options: { dither: 'light' }, focusFaces: true },
  {
    name: 'subject weighting, Hama Midi beads',
    options: { catalogue: HAMA_MIDI },
    focusFaces: true,
  },
  // Blending and cleanup are always off in pixel-art mode.
  { name: 'pixel art, sprite size', options: {}, pixelArt: true },
  {
    name: 'pixel art, sprite size, Hama Midi beads',
    options: { catalogue: HAMA_MIDI },
    pixelArt: true,
  },
  {
    // Latch hook's converter defaults: its own colour count, cleanup on, specks cleared.
    name: 'Latch hook',
    colors: defaultColorCount('latch_hook'),
    options: { cleanup: true, minRegionSize: cleanupMinRegionSize('latch_hook', 0) },
  },
];

const WIDTH = Number(process.env['BENCH_WIDTH'] ?? 100);
const COLORS = Number(process.env['BENCH_COLORS'] ?? 30);
const PREVIEW = process.env['BENCH_PREVIEW'] === '1';
const OUT_DIR = path.join(__dirname, 'out');

interface Row extends PatternMetrics {
  image: string;
  kind: string;
  variant: string;
  requested: number;
  /** Faces the detector found in the image. */
  faces: number;
  ms: number;
  /** Pixel-art variants only (the others are BENCH_WIDTH wide). */
  size?: string;
}

jest.setTimeout(30 * 60 * 1000);

test('conversion benchmark', async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rows: Row[] = [];

  for (const image of loadSampleImages()) {
    const meta = await sharp(image.buffer).metadata();
    const height = Math.max(1, Math.round((WIDTH * (meta.height ?? 1)) / (meta.width ?? 1)));
    const photoPixels = await stitchPixels(image.buffer, WIDTH, height);
    const sprite = image.kind === 'pixel-art' ? await findSpriteSize(image.buffer) : null;
    const faces = await findFaces(image.buffer);

    for (const variant of VARIANTS) {
      if (variant.pixelArt && !sprite) continue;
      const w = variant.pixelArt && sprite ? sprite.width : WIDTH;
      const h = variant.pixelArt && sprite ? sprite.height : height;
      const { pixels, transparent } = variant.pixelArt
        ? await stitchPixels(image.buffer, w, h, { pixelArt: true })
        : photoPixels;
      const options = variant.focusFaces
        ? { ...variant.options, subjects: faces }
        : variant.options;
      const started = performance.now();
      const requested = variant.colors ?? COLORS;
      const result = buildGridFromPixels(pixels, w, h, requested, { ...options, transparent });
      const ms = performance.now() - started;
      rows.push({
        image: image.name,
        kind: image.kind,
        variant: variant.name,
        requested,
        faces: faces.length,
        ms,
        ...(variant.pixelArt ? { size: `${w}x${h}` } : {}),
        ...measurePattern(pixels, w, h, result.palette, result.grid, faces),
      });
      if (PREVIEW) {
        await writePreview(result, w, h, path.join(OUT_DIR, `${image.name}-${variant.name}.png`));
      }
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, 'results.json'), JSON.stringify(rows, null, 2));
  process.stdout.write(`\n${report(rows)}\n`);
});

function report(rows: Row[]): string {
  const header = `Conversion benchmark: ${WIDTH} stitches wide, ${COLORS} colours requested, ${
    new Set(rows.map((r) => r.image)).size
  } images\n`;
  const table = (title: string, subset: Row[]) => {
    const lines = [
      `\n${title}\n`,
      '| Variant | Colours (of requested) | Mean ΔE | View ΔE | Confetti % | Runs | ms |',
      '| --- | --- | --- | --- | --- | --- | --- |',
    ];
    for (const variant of VARIANTS) {
      const r = subset.filter((row) => row.variant === variant.name);
      if (!r.length) continue;
      const avg = (k: keyof Row) => r.reduce((s, row) => s + (row[k] as number), 0) / r.length;
      lines.push(
        `| ${variant.name} | ${avg('colours').toFixed(1)} of ${variant.colors ?? COLORS} | ${avg('meanDE').toFixed(2)} | ${avg(
          'viewDE',
        ).toFixed(
          2,
        )} | ${avg('confettiPct').toFixed(1)} | ${Math.round(avg('runs'))} | ${Math.round(avg('ms'))} |`,
      );
    }
    return lines.join('\n');
  };
  const photos = rows.filter((r) => r.kind === 'photo');
  const drawn = rows.filter((r) => r.kind !== 'photo');
  return (
    header +
    table('Photos (average)', photos) +
    '\n' +
    table('Gradients, flat colours and pixel art (average)', drawn) +
    '\n' +
    faceTable(rows.filter((r) => r.faces > 0))
  );
}

/** Whole-picture and face-only colour error for every image with a face. */
function faceTable(rows: Row[]): string {
  if (!rows.length) return '\nNo faces found in the images.';
  const lines = [
    '\nImages with a face: whole picture vs inside the face box\n',
    '| Image | Variant | Colours | Mean ΔE | View ΔE | Face mean ΔE | Face view ΔE |',
    '| --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const r of rows) {
    lines.push(
      `| ${r.image} | ${r.variant} | ${r.colours} | ${r.meanDE.toFixed(2)} | ${r.viewDE.toFixed(2)} | ${(
        r.faceMeanDE ?? 0
      ).toFixed(2)} | ${(r.faceViewDE ?? 0).toFixed(2)} |`,
    );
  }
  return lines.join('\n');
}

async function writePreview(
  result: ReturnType<typeof buildGridFromPixels>,
  width: number,
  height: number,
  file: string,
): Promise<void> {
  const rows = decodeGrid(result.grid, width);
  const raw = Buffer.alloc(width * height * 3, 255);
  rows.forEach((row, y) =>
    row.forEach((v, x) => {
      if (v === EMPTY_CELL) return;
      const { r, g, b } = result.palette[v].color.rgb;
      raw.set([r, g, b], (y * width + x) * 3);
    }),
  );
  await sharp(raw, { raw: { width, height, channels: 3 } })
    .resize(width * 5, height * 5, { kernel: 'nearest' })
    .png()
    .toFile(file);
}
