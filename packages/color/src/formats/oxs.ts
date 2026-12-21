import type { Backstitch, LocalizedText, PaletteEntry } from '@hobbygrid/types';
import { isDmcColor } from '@hobbygrid/types';

import { fillLocalized, say } from '../text/localized-text';

/**
 * Open Cross Stitch (.oxs), the XML chart format WinStitch/MacStitch,
 * KXStitch, Pattern Keeper and many others read and write
 * (https://www.ursasoftware.com/OXSFormat/).
 *
 * - `<palette>` item 0 is the cloth; threads follow from 1, and stitches
 *   refer to them by `palindex`.
 * - Full stitches are cells: x and y from 0 at the top-left. Some writers
 *   count from 1; a file whose stitches never touch 0 and reach the chart's
 *   width or height is read as 1-based.
 * - Backstitches run between cell corners, in cell units.
 *
 * Hobbygrid keeps full stitches, backstitches between whole corners and the
 * palette. Part stitches, ornaments (knots, beads) and fractional
 * backstitches are counted and reported as skipped.
 */

export interface OxsChart {
  title: string;
  width: number;
  height: number;
  /** Fabric count from the file (stitches per inch), when given. */
  stitchesPerInch?: number;
  /** Threads, in palette order; `grid` values and backstitch colours index into it. */
  colors: OxsColor[];
  /** Rows of thread indexes, null for bare fabric. */
  grid: (number | null)[][];
  backstitches: Backstitch[];
  skipped: { partStitches: number; ornaments: number; backstitches: number };
}

export interface OxsColor {
  /** As written in the file, e.g. "DMC 310". */
  number: string;
  name: string;
  /** "#RRGGBB". */
  hex: string;
}

export interface OxsWriteInput {
  title: string;
  width: number;
  height: number;
  palette: readonly PaletteEntry[];
  /** Rows of palette indexes, null (or negative) for empty cells; typed arrays work too. */
  grid: readonly ArrayLike<number | null>[];
  backstitches?: readonly Backstitch[];
  fabricCount?: number;
  software?: string;
}

/** Why a file can't be read; `text` is the message as a template, for translation. */
export class OxsError extends Error {
  constructor(readonly text: LocalizedText) {
    super(fillLocalized(text));
  }
}

/** The largest chart read: the editor's own limit. */
const MAX_SIDE = 500;

/** Writes a chart as OXS 1.0. */
export function writeOxs(input: OxsWriteInput): string {
  const count = input.fabricCount ?? 14;
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<chart>',
    '<format comments01="Open Cross Stitch format, see https://www.ursasoftware.com/OXSFormat/" />',
    `<properties oxsversion="1.0" software="${esc(input.software ?? 'Hobbygrid')}" software_version="1" ` +
      `chartheight="${input.height}" chartwidth="${input.width}" charttitle="${esc(input.title)}" ` +
      `author="" copyright="" instructions="" stitchesperinch="${count}" stitchesperinch_y="${count}" ` +
      `palettecount="${input.palette.length}" />`,
    '<palette>',
    '<palette_item index="0" number="cloth" name="cloth" color="FFFFFF" printcolor="FFFFFF" blendcolor="nil" comments="" strands="2" symbol="" dashpattern="" bsstrands="1" bscolor="FFFFFF" />',
  ];
  input.palette.forEach((entry, i) => {
    const color = entry.color;
    const hex = color.hex.replace('#', '').toUpperCase();
    const number = isDmcColor(color)
      ? `${color.brand ?? 'DMC'} ${color.code}`
      : (color.label ?? `#${hex}`);
    const name = isDmcColor(color) ? color.name : (color.label ?? `#${hex}`);
    lines.push(
      `<palette_item index="${i + 1}" number="${esc(number)}" name="${esc(name)}" color="${hex}" ` +
        `printcolor="${hex}" blendcolor="nil" comments="" strands="2" symbol="${esc(entry.symbol)}" ` +
        `dashpattern="" bsstrands="1" bscolor="${hex}" />`,
    );
  });
  lines.push('</palette>', '<fullstitches>');
  input.grid.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const value = row[x];
      if (value === null || value < 0 || value >= input.palette.length) continue;
      lines.push(`<stitch x="${x}" y="${y}" palindex="${value + 1}" />`);
    }
  });
  lines.push('</fullstitches>', '<partstitches>', '</partstitches>', '<backstitches>');
  (input.backstitches ?? []).forEach((line, i) => {
    if (line.paletteIndex < 0 || line.paletteIndex >= input.palette.length) return;
    lines.push(
      `<backstitch x1="${line.x1}" y1="${line.y1}" x2="${line.x2}" y2="${line.y2}" ` +
        `palindex="${line.paletteIndex + 1}" objecttype="backstitch" sequence="${i}" />`,
    );
  });
  lines.push(
    '</backstitches>',
    '<ornaments_inc_knots_and_beads>',
    '</ornaments_inc_knots_and_beads>',
    '<commentboxes>',
    '</commentboxes>',
    '</chart>',
    '',
  );
  return lines.join('\n');
}

/** Reads an OXS chart. Throws `OxsError` when the text isn't a usable chart. */
export function readOxs(xml: string): OxsChart {
  if (!/<chart[\s>]/i.test(xml)) throw new OxsError(say('This is not an Open Cross Stitch chart.'));
  const properties = elements(xml, 'properties')[0] ?? {};
  const stitches = elements(xml, 'stitch').map((a) => ({
    x: num(a['x']),
    y: num(a['y']),
    pal: num(a['palindex']),
  }));

  // Palette: index 0 is the cloth; keep threads and remember where each went.
  const colors: OxsColor[] = [];
  const byIndex = new Map<number, number>();
  for (const item of elements(xml, 'palette_item')) {
    const index = num(item['index']);
    if (!Number.isInteger(index) || index <= 0) continue;
    const hex = /^#?[0-9a-f]{6}$/i.test(item['color'] ?? '')
      ? `#${item['color']!.replace('#', '').toUpperCase()}`
      : '#000000';
    byIndex.set(index, colors.length);
    colors.push({
      number: (item['number'] ?? '').replace(/\s+/g, ' ').trim(),
      name: (item['name'] ?? '').trim(),
      hex,
    });
  }

  let width = Math.round(num(properties['chartwidth']));
  let height = Math.round(num(properties['chartheight']));
  // Loops, not Math.max(...): a full 500 × 500 chart has 250,000 stitches.
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (const s of stitches) {
    if (Number.isFinite(s.x)) {
      minX = Math.min(minX, s.x);
      maxX = Math.max(maxX, s.x);
    }
    if (Number.isFinite(s.y)) {
      minY = Math.min(minY, s.y);
      maxY = Math.max(maxY, s.y);
    }
  }
  if (!(width > 0)) width = maxX + 1;
  if (!(height > 0)) height = maxY + 1;
  if (!(width > 0 && height > 0)) throw new OxsError(say('The chart has no size and no stitches.'));
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new OxsError(
      say('The chart is {w} × {h}; the largest Hobbygrid opens is {max} × {max}.', {
        w: width,
        h: height,
        max: MAX_SIDE,
      }),
    );
  }
  // 1-based writers: nothing at 0, and something at the far edge.
  const offset =
    stitches.length > 0 && minX >= 1 && minY >= 1 && (maxX >= width || maxY >= height) ? 1 : 0;

  const grid: (number | null)[][] = Array.from({ length: height }, () =>
    new Array<number | null>(width).fill(null),
  );
  for (const s of stitches) {
    const x = s.x - offset;
    const y = s.y - offset;
    const color = byIndex.get(s.pal);
    if (color === undefined || !Number.isInteger(x) || !Number.isInteger(y)) continue;
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    grid[y][x] = color;
  }

  const backstitches: Backstitch[] = [];
  let skippedBackstitches = 0;
  for (const a of elements(xml, 'backstitch')) {
    const type = (a['objecttype'] ?? 'backstitch').toLowerCase();
    const line = {
      x1: num(a['x1']) - offset,
      y1: num(a['y1']) - offset,
      x2: num(a['x2']) - offset,
      y2: num(a['y2']) - offset,
    };
    const color = byIndex.get(num(a['palindex']));
    const whole = Object.values(line).every(Number.isInteger);
    const inside =
      whole &&
      Math.min(line.x1, line.x2) >= 0 &&
      Math.min(line.y1, line.y2) >= 0 &&
      Math.max(line.x1, line.x2) <= width &&
      Math.max(line.y1, line.y2) <= height &&
      (line.x1 !== line.x2 || line.y1 !== line.y2);
    if (type !== 'backstitch' || color === undefined || !inside) {
      // Empty placeholders (<backstitch />) aren't stitches at all.
      if (a['x1'] !== undefined) skippedBackstitches++;
      continue;
    }
    backstitches.push({ ...line, paletteIndex: color });
  }

  const realParts = elements(xml, 'partstitch').filter((a) => a['x'] !== undefined).length;
  const realObjects = elements(xml, 'object').filter((a) => a['x1'] !== undefined).length;
  const count = num(properties['stitchesperinch']);
  return {
    title: (properties['charttitle'] ?? '').trim(),
    width,
    height,
    ...(count > 0 ? { stitchesPerInch: count } : {}),
    colors,
    grid,
    backstitches,
    skipped: { partStitches: realParts, ornaments: realObjects, backstitches: skippedBackstitches },
  };
}

/** The DMC code in a palette number like "DMC 310", "DMC      B5200" or "310"; null otherwise. */
export function dmcCodeOf(number: string): string | null {
  const match = /^(?:dmc\s*)?([a-z]?\d+[a-z]?|ecru|white|blanc)$/i.exec(number.trim());
  if (!match) return null;
  if (!/^dmc/i.test(number.trim()) && !/^\d+$/.test(match[1])) return null;
  return match[1];
}

/** Every `<name .../>` or `<name ...>` element's attributes, in order. */
function elements(xml: string, name: string): Record<string, string>[] {
  const out: Record<string, string>[] = [];
  const tag = new RegExp(`<${name}\\b([^>]*?)/?>`, 'gi');
  for (const match of xml.matchAll(tag)) out.push(attributes(match[1]));
  return out;
}

function attributes(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(/([\w:-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    out[m[1].toLowerCase()] = unesc(m[3] ?? m[4] ?? '');
  }
  return out;
}

function num(value: string | undefined): number {
  return value === undefined || value.trim() === '' ? NaN : Number(value);
}

function esc(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function unesc(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}
