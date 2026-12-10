import {
  backstitchSkeinFraction,
  beadPacksNeeded,
  craftProfile,
  drillBagsNeeded,
  MATERIAL_BRAND_LABELS,
  materialBrandForBeads,
  type CraftProfile,
  type MaterialBrand,
  type ShopItem,
  skeinFraction,
} from '@hobbygrid/color';
import type { BeadCatalogue, DmcColor, Pattern } from '@hobbygrid/types';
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
  /** Skeins, bags or packs needed. */
  needed: number;
  owned: number;
  toBuy: number;
  /** Which selected patterns use it. */
  patterns: string[];
  /** Unit it's bought in (from the craft profile); null when not bought by count. */
  unit: CraftProfile['shopping']['unit'];
  /** What shops list it as, for "where to buy" links; null for custom colors and paints. */
  shopItem: ShopItem | null;
  /** Brand and line as written on the order list, e.g. "DMC", "Hama Midi". */
  brandLabel: string | null;
}

export interface ShoppingList {
  threads: ShoppingLine[];
  drills: ShoppingLine[];
  /** Fuse beads, per bead line (a Hama Midi and a Hama Mini white are different beads). */
  beads: ShoppingLine[];
  /** Paint-by-number patterns: listed, but paint isn't counted by the cell. */
  paints: ShoppingLine[];
}

interface Accumulator {
  dmc: DmcColor | null;
  hex: string;
  label: string;
  count: number;
  skeins: number;
  patterns: Set<string>;
  unit: CraftProfile['shopping']['unit'];
  shopItem: ShopItem | null;
  brandLabel: string | null;
}

/** The shop-facing brand of one palette color, as the craft profile says it's bought. */
function shopItemFor(
  buyAs: CraftProfile['shopping']['buyAs'],
  dmc: DmcColor | null,
  catalogue: BeadCatalogue | null,
): { shopItem: ShopItem; brandLabel: string } | null {
  if (!dmc || !buyAs) return null;
  let brand: MaterialBrand | null;
  if (buyAs === 'bead-line') brand = catalogue ? materialBrandForBeads(catalogue.brand) : null;
  else brand = buyAs;
  if (!brand) return null;
  return {
    shopItem: {
      brand,
      code: dmc.code,
      name: dmc.name,
      ...(catalogue ? { catalogueId: catalogue.id } : {}),
    },
    brandLabel: catalogue ? catalogue.line : MATERIAL_BRAND_LABELS[brand],
  };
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
  };

  for (const pattern of patterns) {
    const stats = patternStats(pattern);
    const shopping = craftProfile(pattern.type).shopping;
    const group = groups[shopping.group];
    const catalogue = usesBeads(pattern.type) ? beadCatalogueFor(pattern.meta) : null;
    const beadLine = catalogue?.line ?? null;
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
      const key = dmc
        ? beadLine
          ? `${beadLine} ${dmc.code}`
          : dmc.code
        : entry.color.hex.toLowerCase();
      const shop = shopItemFor(shopping.buyAs, dmc, catalogue);
      const acc =
        group.get(key) ??
        ({
          dmc,
          unit: shopping.unit,
          shopItem: shop?.shopItem ?? null,
          brandLabel: shop?.brandLabel ?? null,
          hex: entry.color.hex,
          label: isDmcColor(color) ? color.name : (color.label ?? 'Custom color'),
          count: 0,
          skeins: 0,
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

  const toLines = (map: Map<string, Accumulator>, kind: 'thread' | 'drill' | 'bead' | 'paint') =>
    [...map.entries()]
      .map(([key, acc]) => {
        const needed =
          kind === 'thread'
            ? Math.ceil(acc.skeins)
            : kind === 'drill'
              ? drillBagsNeeded(acc.count)
              : kind === 'bead'
                ? beadPacksNeeded(acc.count)
                : 0;
        const have = kind === 'thread' && acc.dmc ? owned(acc.dmc.code) : 0;
        return {
          key,
          dmc: acc.dmc,
          hex: acc.hex,
          label: acc.label,
          count: acc.count,
          needed,
          owned: have,
          toBuy: Math.max(0, Math.ceil(needed - have)),
          patterns: [...acc.patterns],
          unit: acc.unit,
          shopItem: acc.shopItem,
          brandLabel: acc.brandLabel,
        };
      })
      .sort((a, b) => b.count - a.count);

  return {
    threads: toLines(groups.threads, 'thread'),
    drills: toLines(groups.drills, 'drill'),
    beads: toLines(groups.beads, 'bead'),
    paints: toLines(groups.paints, 'paint'),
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
  return lines.length ? lines.join('\n') + '\n' : 'Nothing to buy.\n';
}

const UNIT_NAMES: Record<NonNullable<ShoppingLine['unit']>, [string, string]> = {
  skein: ['skein', 'skeins'],
  bag: ['bag', 'bags'],
  pack: ['pack', 'packs'],
};

/** True when the stash already covers everything this line needs. */
export function coveredByStash(line: ShoppingLine): boolean {
  return line.owned > 0 && line.toBuy === 0;
}

/**
 * One line per item to order - brand, code, name, quantity in the craft's
 * unit - for pasting into a shop's quick-order box:
 *
 *   DMC 310 Black, 2 skeins
 *   DMC diamond drill 321 Red, 3 bags
 *   Hama Midi H18 Black, 1 pack
 *
 * Items the stash already covers are left out unless `includeCovered`, and
 * then the full amount needed is listed. Custom colors and paints have no
 * code to order by and are skipped.
 */
export function orderListText(
  list: ShoppingList,
  options: { includeCovered?: boolean } = {},
): string {
  const lines: string[] = [];
  for (const line of [...list.threads, ...list.drills, ...list.beads]) {
    if (!line.shopItem || !line.brandLabel || !line.unit) continue;
    const quantity = options.includeCovered ? line.needed : line.toBuy;
    if (quantity <= 0) continue;
    const [one, many] = UNIT_NAMES[line.unit];
    lines.push(
      `${line.brandLabel} ${line.shopItem.code} ${line.shopItem.name}, ${quantity} ${quantity === 1 ? one : many}`,
    );
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}
