import {
  backstitchSkeinFraction,
  beadPacksNeeded,
  craftProfile,
  cuttingText,
  drillBagsNeeded,
  formatInches,
  formatYards,
  mosaicSettings,
  quiltCutting,
  quiltSquareFor,
  skeinFraction,
  tileSheetsNeeded,
  tilesPerSheet,
  tilesWithSpare,
} from '@hobbygrid/color';
import type { DmcColor, Pattern } from '@hobbygrid/types';
import { backstitchLengthByIndex, isDmcColor, partialThreadByIndex } from '@hobbygrid/types';

import { beadCatalogueFor, usesBeads } from '@app/domain/pattern/pattern-rules';
import { patternStats } from '@app/domain/pattern/pattern-stats';

export interface ShoppingLine {
  /** DMC code, bead line + code for beads, or the hex for a custom color. */
  key: string;
  dmc: DmcColor | null;
  hex: string;
  label: string;
  /** Stitches, drills or beads across all selected patterns. */
  count: number;
  /** Skeins, bags, packs or tile sheets needed; yards (in 1/8s) of fabric. */
  needed: number;
  /** Mosaics: tiles with spare and sheet size; quilts: how to cut the squares. */
  detail?: string;
  /** Mosaics and quilts: the tile or finished square size, e.g. "20 mm" or 2". */
  sizeLabel?: string;
  owned: number;
  toBuy: number;
  /** Which selected patterns use it. */
  patterns: string[];
}

export interface ShoppingList {
  threads: ShoppingLine[];
  drills: ShoppingLine[];
  /** Fuse beads, per bead line (a Hama Midi and a Hama Mini white are different beads). */
  beads: ShoppingLine[];
  /** Paint-by-number patterns: listed, but paint isn't counted by the cell. */
  paints: ShoppingLine[];
  /** Mosaic tiles, per tile size (a 10 mm and a 20 mm red are different tiles). */
  tiles: ShoppingLine[];
  /** Pixel-quilt fabric, per finished square size (they're cut into different strips). */
  fabric: ShoppingLine[];
}

interface Accumulator {
  dmc: DmcColor | null;
  hex: string;
  label: string;
  count: number;
  skeins: number;
  /** Tile size (mm) for tiles, finished square (in) for fabric. */
  size: number;
  patterns: Set<string>;
}

/**
 * Totals what the selected patterns need, color by color, and subtracts
 * what's in the stash. Skeins (cross stitch plus backstitch) are summed
 * unrounded across patterns (which may be on different fabrics) and rounded
 * up once, so two patterns that each need half a skein of black need one
 * skein, not two.
 *
 * The stash only tracks floss, so drills, beads and paints aren't subtracted.
 */
export function buildShoppingList(
  patterns: readonly Pattern[],
  owned: (code: string) => number,
  options: { strands?: number; defaultFabricCount?: number } = {},
): ShoppingList {
  const groups = {
    threads: new Map<string, Accumulator>(),
    drills: new Map<string, Accumulator>(),
    beads: new Map<string, Accumulator>(),
    paints: new Map<string, Accumulator>(),
    tiles: new Map<string, Accumulator>(),
    fabric: new Map<string, Accumulator>(),
  };

  for (const pattern of patterns) {
    const stats = patternStats(pattern);
    const profile = craftProfile(pattern.type);
    const group = groups[profile.shopping.group];
    const beadLine = usesBeads(pattern.type) ? beadCatalogueFor(pattern.meta).line : null;
    // Tiles and fabric squares of different sizes are bought (or cut) separately.
    const size =
      profile.sizing === 'tile-size'
        ? mosaicSettings(pattern.meta).tileSizeMm
        : profile.sizing === 'quilt-square'
          ? quiltSquareFor(pattern.meta)
          : 0;
    const sizePrefix =
      profile.sizing === 'tile-size'
        ? `${size} mm `
        : profile.sizing === 'quilt-square'
          ? `${formatInches(size)}" `
          : '';
    const fabricCount = pattern.meta.fabricCount ?? options.defaultFabricCount ?? 14;
    const lineLengths = backstitchLengthByIndex(pattern.meta.backstitches, pattern.palette.length);
    const partials = partialThreadByIndex(pattern.meta.partialStitches, pattern.palette.length);

    pattern.palette.forEach((entry, i) => {
      const count = stats.perColor[i] ?? 0;
      const lineLength = lineLengths[i] ?? 0;
      const partial = partials[i] ?? 0;
      if (count === 0 && lineLength === 0 && partial === 0) return;
      const color = entry.color;
      const dmc = isDmcColor(color) ? color : null;
      const key =
        sizePrefix +
        (dmc ? (beadLine ? `${beadLine} ${dmc.code}` : dmc.code) : entry.color.hex.toLowerCase());
      const acc =
        group.get(key) ??
        ({
          dmc,
          hex: entry.color.hex,
          label: isDmcColor(color) ? color.name : (color.label ?? 'Custom color'),
          count: 0,
          skeins: 0,
          size,
          patterns: new Set<string>(),
        } satisfies Accumulator);
      acc.count += count;
      acc.skeins +=
        skeinFraction(count + partial, fabricCount, options.strands) +
        backstitchSkeinFraction(lineLength, fabricCount);
      acc.patterns.add(pattern.name);
      group.set(key, acc);
    });
  }

  type Kind = 'thread' | 'drill' | 'bead' | 'paint' | 'tile' | 'fabric';
  const neededFor = (kind: Kind, acc: Accumulator): number => {
    switch (kind) {
      case 'thread':
        return Math.ceil(acc.skeins);
      case 'drill':
        return drillBagsNeeded(acc.count);
      case 'bead':
        return beadPacksNeeded(acc.count);
      case 'tile':
        return tileSheetsNeeded(acc.count, acc.size);
      case 'fabric':
        return quiltCutting(acc.count, acc.size).yards;
      default:
        return 0;
    }
  };
  const detailFor = (kind: Kind, acc: Accumulator): string | undefined => {
    if (kind === 'tile')
      return `${tilesWithSpare(acc.count)} tiles with 10% spare; sheets of ${tilesPerSheet(acc.size)}`;
    if (kind === 'fabric') return cuttingText(quiltCutting(acc.count, acc.size));
    return undefined;
  };
  const toLines = (map: Map<string, Accumulator>, kind: Kind) =>
    [...map.entries()]
      .map(([key, acc]) => {
        const needed = neededFor(kind, acc);
        const detail = detailFor(kind, acc);
        const have = kind === 'thread' && acc.dmc ? owned(acc.dmc.code) : 0;
        return {
          key,
          dmc: acc.dmc,
          hex: acc.hex,
          label: acc.label,
          count: acc.count,
          needed,
          owned: have,
          toBuy: kind === 'fabric' ? needed : Math.max(0, Math.ceil(needed - have)),
          patterns: [...acc.patterns],
          ...(detail ? { detail } : {}),
          ...(kind === 'tile' ? { sizeLabel: `${acc.size} mm` } : {}),
          ...(kind === 'fabric' ? { sizeLabel: `${formatInches(acc.size)}"` } : {}),
        };
      })
      .sort((a, b) => b.count - a.count);

  return {
    threads: toLines(groups.threads, 'thread'),
    drills: toLines(groups.drills, 'drill'),
    beads: toLines(groups.beads, 'bead'),
    paints: toLines(groups.paints, 'paint'),
    tiles: toLines(groups.tiles, 'tile'),
    fabric: toLines(groups.fabric, 'fabric'),
  };
}

/** Plain-text list for pasting into notes or a message to a shop. */
export function shoppingListText(list: ShoppingList): string {
  const lines: string[] = [];
  const buy = list.threads.filter((l) => l.toBuy > 0);
  if (buy.length) {
    lines.push('Floss to buy:');
    for (const l of buy) lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.toBuy}`);
  }
  if (list.drills.length) {
    lines.push('Drills (bags of 200):');
    for (const l of list.drills)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.needed}`);
  }
  if (list.beads.length) {
    lines.push('Fuse beads (packs of 1,000):');
    for (const l of list.beads) lines.push(`- ${l.key} ${l.label} × ${l.needed}`);
  }
  if (list.tiles.length) {
    lines.push('Mosaic tiles (DMC colours as a reference; 10% spare included):');
    for (const l of list.tiles)
      lines.push(
        `- ${l.sizeLabel} ${colourCode(l)} ${l.label} × ${l.needed} ${l.needed === 1 ? 'sheet' : 'sheets'}`,
      );
  }
  if (list.fabric.length) {
    lines.push('Quilt fabric (DMC colours as a reference):');
    for (const l of list.fabric)
      lines.push(
        `- ${colourCode(l)} ${l.label}, ${l.sizeLabel} squares: ${formatYards(l.needed)} - ${l.detail}`,
      );
  }
  return lines.length ? lines.join('\n') + '\n' : 'Nothing to buy.\n';
}

/** "DMC 310", or the hex for a custom colour. */
export function colourCode(line: Pick<ShoppingLine, 'dmc' | 'hex'>): string {
  return line.dmc ? `DMC ${line.dmc.code}` : line.hex;
}
