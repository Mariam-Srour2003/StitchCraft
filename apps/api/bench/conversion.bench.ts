/**
 * Conversion quality benchmark: runs the real conversion pipeline
 * (stitchPixels + buildGridFromPixels) over a fixed image set and scores
 * every result, so a change to the engine can show before/after numbers.
 *
 *   pnpm nx run api:bench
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

import { decodeGrid, EMPTY_CELL } from '@hobbygrid/types';

import {
  buildGridFromPixels,
  type BuildGridOptions,
  conversionCatalogue,
} from '../src/modules/imaging/build-grid-from-pixels';
import { findFaces } from '../src/modules/imaging/faces/find-faces';
import { stitchPixels } from '../src/modules/imaging/stitch-pixels';
import { measurePattern, type PatternMetrics } from './metrics';
import { loadSampleImages } from './sample-images';

interface Variant {
  name: string;
  options: BuildGridOptions;
  /** Pass the detected faces to the converter (subject weighting). */
  focusFaces?: boolean;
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
}

jest.setTimeout(30 * 60 * 1000);

test('conversion benchmark', async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rows: Row[] = [];

  for (const image of loadSampleImages()) {
    const meta = await sharp(image.buffer).metadata();
    const height = Math.max(1, Math.round((WIDTH * (meta.height ?? 1)) / (meta.width ?? 1)));
    const pixels = await stitchPixels(image.buffer, WIDTH, height);
    const faces = await findFaces(image.buffer);

    for (const variant of VARIANTS) {
      const options = variant.focusFaces
        ? { ...variant.options, subjects: faces }
        : variant.options;
      const started = performance.now();
      const result = buildGridFromPixels(pixels, WIDTH, height, COLORS, options);
      const ms = performance.now() - started;
      rows.push({
        image: image.name,
        kind: image.kind,
        variant: variant.name,
        requested: COLORS,
        faces: faces.length,
        ms,
        ...measurePattern(pixels, WIDTH, height, result.palette, result.grid, faces),
      });
      if (PREVIEW) {
        await writePreview(
          result,
          WIDTH,
          height,
          path.join(OUT_DIR, `${image.name}-${variant.name}.png`),
        );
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
        `| ${variant.name} | ${avg('colours').toFixed(1)} of ${COLORS} | ${avg('meanDE').toFixed(2)} | ${avg(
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
