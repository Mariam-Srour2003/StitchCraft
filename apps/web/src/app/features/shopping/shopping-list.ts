import {
  backstitchSkeinFraction,
  beadPacksNeeded,
  canvasMesh,
  craftProfile,
  drillBagsNeeded,
  LATCH_HOOK_PIECES_PER_PACK,
  latchHookPacksNeeded,
  needlepointYarnYardsFraction,
  seedBeadGrams,
  skeinFraction,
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
  /**
   * The count split by what is counted, for lists that mix crafts (yarn:
   * knit stitches, C2C tiles, filet filled blocks), largest first.
   */
  amounts: { label: string; count: number }[];
  /** Skeins, bags, packs or (needlepoint) yards needed. */
  needed: number;
  owned: number;
  toBuy: number;
  /** Which selected patterns use it. */
  patterns: string[];
  /** Fuse beads: the bead line (BeadCatalogue id) the bead comes from; null otherwise. */
  beadCatalogueId: string | null;
}

export interface ShoppingList {
  threads: ShoppingLine[];
  drills: ShoppingLine[];
  /** Fuse beads, per bead line (a Hama Midi and a Hama Mini white are different beads). */
  beads: ShoppingLine[];
  /**
   * Seed beads for bead weaving, in grams (`needed`), by closest DMC colour:
   * the stitcher matches each to a seed bead they can buy.
   */
  seedBeads: ShoppingLine[];
  /** Paint-by-number patterns: listed, but paint isn't counted by the cell. */
  paints: ShoppingLine[];
  /**
   * Knitting and crochet: yarn (and filet thread) colours with their stitch,
   * tile or block counts. DMC colours are only a colour reference, and how
   * much yarn a stitch takes depends on the yarn, hook or needles and gauge,
   * so there is no quantity estimate.
   */
  yarns: ShoppingLine[];
  /** Needlepoint yarn, in yards (counts are tent stitches). */
  canvasYarn: ShoppingLine[];
  /** Latch-hook yarn, in packs of pre-cut pieces (counts are knots). */
  rugYarn: ShoppingLine[];
}

interface Accumulator {
  dmc: DmcColor | null;
  hex: string;
  label: string;
  count: number;
  byLabel: Map<string, number>;
  skeins: number;
  /** Needlepoint: unrounded yards, summed across patterns on different meshes. */
  yards: number;
  /** Sold by weight: pieces per gram and spare share, from the craft profile. */
  perUnit?: number;
  spareFraction?: number;
  patterns: Set<string>;
  beadCatalogueId: string | null;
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
    seedBeads: new Map<string, Accumulator>(),
    paints: new Map<string, Accumulator>(),
    yarns: new Map<string, Accumulator>(),
    'canvas-yarn': new Map<string, Accumulator>(),
    'rug-yarn': new Map<string, Accumulator>(),
  };

  for (const pattern of patterns) {
    const stats = patternStats(pattern);
    const shopping = craftProfile(pattern.type).shopping;
    const group = groups[shopping.group];
    const beadCatalogue = usesBeads(pattern.type) ? beadCatalogueFor(pattern.meta) : null;
    const beadLine = beadCatalogue?.line ?? null;
    const fabricCount = pattern.meta.fabricCount ?? options.defaultFabricCount ?? 14;
    const mesh = canvasMesh(pattern.type, pattern.meta.meshCount);
    const lineLengths = backstitchLengthByIndex(pattern.meta.backstitches, pattern.palette.length);
    const partials = partialThreadByIndex(pattern.meta.partialStitches, pattern.palette.length);

    pattern.palette.forEach((entry, i) => {
      const count = stats.perColor[i] ?? 0;
      const lineLength = lineLengths[i] ?? 0;
      const partial = partials[i] ?? 0;
      if (count === 0 && lineLength === 0 && partial === 0) return;
      const color = entry.color;
      const dmc = isDmcColor(color) ? color : null;
      // A colour from the user's own set is never the DMC thread or bead with the same code.
      const key = dmc?.colorSet
        ? `set:${dmc.colorSet.id} ${dmc.code || `${dmc.name} ${dmc.hex.toLowerCase()}`}`
        : dmc
          ? beadLine
            ? `${beadLine} ${dmc.code}`
            : dmc.code
          : entry.color.hex.toLowerCase();
      const acc =
        group.get(key) ??
        ({
          dmc,
          hex: entry.color.hex,
          label: isDmcColor(color) ? color.name : (color.label ?? 'Custom color'),
          count: 0,
          byLabel: new Map<string, number>(),
          skeins: 0,
          yards: 0,
          perUnit: shopping.perUnit,
          spareFraction: shopping.spareFraction,
          patterns: new Set<string>(),
          beadCatalogueId: beadCatalogue?.id ?? null,
        } satisfies Accumulator);
      acc.count += count;
      if (count > 0) {
        acc.byLabel.set(shopping.countLabel, (acc.byLabel.get(shopping.countLabel) ?? 0) + count);
      }
      acc.skeins +=
        skeinFraction(count + partial, fabricCount, options.strands) +
        backstitchSkeinFraction(lineLength, fabricCount);
      if (mesh) acc.yards += needlepointYarnYardsFraction(count, mesh);
      acc.patterns.add(pattern.name);
      group.set(key, acc);
    });
  }

  const toLines = (
    map: Map<string, Accumulator>,
    kind: 'thread' | 'drill' | 'bead' | 'seed-bead' | 'paint' | 'yarn' | 'canvas-yarn' | 'rug-yarn',
  ) =>
    [...map.entries()]
      .map(([key, acc]) => {
        const needed =
          kind === 'thread'
            ? Math.ceil(acc.skeins)
            : kind === 'drill'
              ? drillBagsNeeded(acc.count)
              : kind === 'bead'
                ? beadPacksNeeded(acc.count)
                : kind === 'seed-bead'
                  ? seedBeadGrams(acc.count, acc.perUnit ?? 1, acc.spareFraction)
                  : kind === 'canvas-yarn'
                    ? Math.ceil(acc.yards - 1e-9)
                    : kind === 'rug-yarn'
                      ? latchHookPacksNeeded(acc.count)
                      : 0;
        const have = kind === 'thread' && acc.dmc && !acc.dmc.colorSet ? owned(acc.dmc.code) : 0;
        return {
          key,
          dmc: acc.dmc,
          hex: acc.hex,
          label: acc.label,
          count: acc.count,
          amounts: [...acc.byLabel.entries()]
            .map(([label, n]) => ({ label, count: n }))
            .sort((a, b) => b.count - a.count),
          needed,
          owned: have,
          toBuy: Math.max(0, Math.ceil(needed - have)),
          patterns: [...acc.patterns],
          beadCatalogueId: acc.beadCatalogueId,
        };
      })
      .sort((a, b) => b.count - a.count);

  return {
    threads: toLines(groups.threads, 'thread'),
    drills: toLines(groups.drills, 'drill'),
    beads: toLines(groups.beads, 'bead'),
    seedBeads: toLines(groups.seedBeads, 'seed-bead'),
    paints: toLines(groups.paints, 'paint'),
    yarns: toLines(groups.yarns, 'yarn'),
    canvasYarn: toLines(groups['canvas-yarn'], 'canvas-yarn'),
    rugYarn: toLines(groups['rug-yarn'], 'rug-yarn'),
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
  if (list.yarns.length) {
    lines.push('Yarn colours (DMC as a colour reference, choose any yarn):');
    for (const l of list.yarns)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label}, ${amountsText(l)}`);
  }
  if (list.canvasYarn.length) {
    lines.push('Needlepoint yarn (yards, closest stranded-cotton reference):');
    for (const l of list.canvasYarn)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.needed} yd`);
  }
  if (list.rugYarn.length) {
    lines.push(
      `Latch-hook yarn (packs of ${LATCH_HOOK_PIECES_PER_PACK}, closest stranded-cotton reference):`,
    );
    for (const l of list.rugYarn)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.needed}`);
  }
  if (list.seedBeads.length) {
    lines.push('Seed beads, closest colours (grams, 5% spare included):');
    for (const l of list.seedBeads)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label}: ${l.count} beads, ${l.needed} g`);
  }
  return lines.length ? lines.join('\n') + '\n' : 'Nothing to buy.\n';
}

/** "120 stitches, 40 tiles": a line's counts by what is counted. */
export function amountsText(line: Pick<ShoppingLine, 'amounts' | 'count'>): string {
  if (line.amounts.length === 0) return `${line.count}`;
  return line.amounts
    .map((a) => `${a.count} ${a.count === 1 ? singular(a.label) : a.label}`)
    .join(', ');
}

/** "stitches" -> "stitch", "filled blocks" -> "filled block". */
function singular(label: string): string {
  if (label.endsWith('ches')) return label.slice(0, -2);
  return label.endsWith('s') ? label.slice(0, -1) : label;
}
