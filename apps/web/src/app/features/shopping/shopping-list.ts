import {
  backstitchSkeinFraction,
  beadPacksNeeded,
  canvasMesh,
  craftProfile,
  cuttingText,
  drillBagsNeeded,
  LATCH_HOOK_PIECES_PER_PACK,
  latchHookPacksNeeded,
  needlepointYarnYardsFraction,
  seedBeadGrams,
  formatInches,
  formatYards,
  MOSAIC_MATERIALS,
  mosaicPiecesWithSpare,
  mosaicSettings,
  type MosaicSettings,
  mosaicUnitsToBuy,
  quiltCutting,
  quiltSquareFor,
  MATERIAL_BRAND_LABELS,
  materialBrandForBeads,
  type CraftProfile,
  type MaterialBrand,
  type ShopItem,
  skeinFraction,
  tileSheetsNeeded,
  tilesPerSheet,
  tilesWithSpare,
} from '@hobbygrid/color';
import type {
  BeadCatalogue,
  DmcColor,
  DrillShape,
  Pattern,
  StashEntry,
  StashKind,
} from '@hobbygrid/types';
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
  /**
   * Skeins, bags, packs, grams, tile sheets or needlepoint yards needed;
   * yards (in 1/8s) of quilt fabric.
   */
  needed: number;
  /** Mosaics: tiles with spare and sheet size; quilts: how to cut the squares. */
  detail?: string;
  /** Mosaics and quilts: the tile or finished square size, e.g. "20 mm" or 2". */
  sizeLabel?: string;
  /** Mosaics: what `needed` counts, singular and plural: sheet(s), plate(s), pad(s) (#59). */
  neededUnit?: [string, string];
  owned: number;
  toBuy: number;
  /**
   * Where this line is kept in the stash (#62): null for yarn and paint,
   * which the list gives no quantity for.
   */
  stashKind: StashKind | null;
  /** Which selected patterns use it. */
  patterns: string[];
  /** Fuse beads: the bead line (BeadCatalogue id) the bead comes from; null otherwise. */
  beadCatalogueId: string | null;
  /** Diamond drills: square or round, which are bought separately. */
  drillShape?: DrillShape;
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
  byLabel: Map<string, number>;
  skeins: number;
  /** Needlepoint: unrounded yards, summed across patterns on different meshes. */
  yards: number;
  /** Sold by weight: pieces per gram and spare share, from the craft profile. */
  perUnit?: number;
  spareFraction?: number;
  /** Tile size (mm) for tiles, finished square (in) for fabric. */
  size: number;
  /** Mosaics: material, size and section of the pieces (#59). */
  mosaic?: MosaicSettings;
  patterns: Set<string>;
  beadCatalogueId: string | null;
  drillShape?: DrillShape;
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
 * What's owned is looked up by the line's key and stash kind (#62), so
 * floss, drills, beads, seed beads, needlepoint and rug yarn, mosaic pieces
 * and quilt fabric are all subtracted. Yarn and paint have no quantity, so
 * nothing is subtracted for them.
 */
export function buildShoppingList(
  patterns: readonly Pattern[],
  owned: (key: string, kind: StashKind) => number,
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
    tiles: new Map<string, Accumulator>(),
    fabric: new Map<string, Accumulator>(),
  };

  for (const pattern of patterns) {
    const stats = patternStats(pattern);
    const profile = craftProfile(pattern.type);
    const shopping = profile.shopping;
    const group = groups[shopping.group];
    const beadCatalogue = usesBeads(pattern.type) ? beadCatalogueFor(pattern.meta) : null;
    const beadLine = beadCatalogue?.line ?? null;
    // Tiles and fabric squares of different sizes are bought (or cut) separately.
    const size =
      profile.sizing === 'tile-size'
        ? mosaicSettings(pattern.meta).tileSizeMm
        : profile.sizing === 'quilt-square'
          ? quiltSquareFor(pattern.meta)
          : 0;
    const mosaic = profile.sizing === 'tile-size' ? mosaicSettings(pattern.meta) : undefined;
    // A red tile, a red brick and a red sticky note are different things to buy.
    // Square and round drills are different products; square keeps the plain key.
    const drillShape =
      profile.sizing === 'drill-size' ? (pattern.meta.drillShape ?? 'square') : undefined;
    const sizePrefix =
      drillShape === 'round'
        ? 'round '
        : profile.sizing === 'tile-size'
          ? `${size} mm ${mosaic && mosaic.material !== 'tile' ? `${mosaic.material} ` : ''}`
          : profile.sizing === 'quilt-square'
            ? `${formatInches(size)}" `
            : '';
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
      const key =
        sizePrefix +
        (dmc?.colorSet
          ? `set:${dmc.colorSet.id} ${dmc.code || `${dmc.name} ${dmc.hex.toLowerCase()}`}`
          : dmc
            ? beadLine
              ? `${beadLine} ${dmc.code}`
              : dmc.code
            : entry.color.hex.toLowerCase());
      // Colours from the user's own sets have no shop code to search for.
      const shop = shopItemFor(shopping.buyAs, dmc?.colorSet ? null : dmc, beadCatalogue);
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
          byLabel: new Map<string, number>(),
          skeins: 0,
          yards: 0,
          perUnit: shopping.perUnit,
          spareFraction: shopping.spareFraction,
          size,
          mosaic,
          patterns: new Set<string>(),
          beadCatalogueId: beadCatalogue?.id ?? null,
          ...(drillShape ? { drillShape } : {}),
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

  type Kind =
    | 'thread'
    | 'drill'
    | 'bead'
    | 'seed-bead'
    | 'paint'
    | 'yarn'
    | 'canvas-yarn'
    | 'rug-yarn'
    | 'tile'
    | 'fabric';
  const neededFor = (kind: Kind, acc: Accumulator): number => {
    switch (kind) {
      case 'thread':
        return Math.ceil(acc.skeins);
      case 'drill':
        return drillBagsNeeded(acc.count);
      case 'bead':
        return beadPacksNeeded(acc.count);
      case 'seed-bead':
        return seedBeadGrams(acc.count, acc.perUnit ?? 1, acc.spareFraction);
      case 'canvas-yarn':
        return Math.ceil(acc.yards - 1e-9);
      case 'rug-yarn':
        return latchHookPacksNeeded(acc.count);
      case 'tile':
        return acc.mosaic
          ? mosaicUnitsToBuy(acc.count, acc.mosaic)
          : tileSheetsNeeded(acc.count, acc.size);
      case 'fabric':
        return quiltCutting(acc.count, acc.size).yards;
      default:
        return 0;
    }
  };
  const detailFor = (kind: Kind, acc: Accumulator): string | undefined => {
    if (kind === 'tile') return mosaicDetail(acc);
    if (kind === 'fabric') return cuttingText(quiltCutting(acc.count, acc.size));
    return undefined;
  };
  /** The stash kind each list keeps; yarn and paint have no quantity to own. */
  const STASH_KIND_BY_LINE: Record<Kind, StashKind | null> = {
    thread: 'thread',
    drill: 'drill',
    bead: 'bead',
    'seed-bead': 'seed-bead',
    paint: null,
    yarn: null,
    'canvas-yarn': 'canvas-yarn',
    'rug-yarn': 'rug-yarn',
    tile: 'tile',
    fabric: 'fabric',
  };
  const toLines = (map: Map<string, Accumulator>, kind: Kind) =>
    [...map.entries()]
      .map(([key, acc]) => {
        const needed = neededFor(kind, acc);
        const detail = detailFor(kind, acc);
        const stashKind = STASH_KIND_BY_LINE[kind];
        const have = stashKind && needed > 0 ? owned(key, stashKind) : 0;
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
          // Fabric is bought by the eighth of a yard.
          toBuy:
            kind === 'fabric'
              ? Math.max(0, Math.ceil((needed - have) * 8 - 1e-9) / 8)
              : Math.max(0, Math.ceil(needed - have - 1e-9)),
          stashKind,
          patterns: [...acc.patterns],
          beadCatalogueId: acc.beadCatalogueId,
          ...(acc.drillShape ? { drillShape: acc.drillShape } : {}),
          ...(detail ? { detail } : {}),
          ...(kind === 'tile'
            ? { sizeLabel: mosaicSizeLabel(acc), neededUnit: mosaicBuyUnit(acc) }
            : {}),
          ...(kind === 'fabric' ? { sizeLabel: `${formatInches(acc.size)}"` } : {}),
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
    seedBeads: toLines(groups.seedBeads, 'seed-bead'),
    paints: toLines(groups.paints, 'paint'),
    yarns: toLines(groups.yarns, 'yarn'),
    canvasYarn: toLines(groups['canvas-yarn'], 'canvas-yarn'),
    rugYarn: toLines(groups['rug-yarn'], 'rug-yarn'),
    tiles: toLines(groups.tiles, 'tile'),
    fabric: toLines(groups.fabric, 'fabric'),
  };
}

/** Plain-text list of what's left to buy (#62: after the stash), for notes or a shop. */
export function shoppingListText(list: ShoppingList): string {
  const lines: string[] = [];
  const buy = list.threads.filter((l) => l.toBuy > 0);
  if (buy.length) {
    lines.push('Floss to buy:');
    for (const l of buy) lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.toBuy}`);
  }
  const drillsToBuy = list.drills.filter((l) => l.toBuy > 0);
  if (drillsToBuy.length) {
    lines.push('Drills (bags of 200):');
    for (const l of drillsToBuy) {
      const code = l.dmc ? `DMC ${l.dmc.code || l.key}` : l.hex;
      const shape = l.drillShape === 'round' ? ' (round)' : '';
      lines.push(`- ${code}${shape} ${l.label} × ${l.toBuy}`);
    }
  }
  const beadsToBuy = list.beads.filter((l) => l.toBuy > 0);
  if (beadsToBuy.length) {
    lines.push('Fuse beads (packs of 1,000):');
    for (const l of beadsToBuy) lines.push(`- ${l.key} ${l.label} × ${l.toBuy}`);
  }
  if (list.yarns.length) {
    lines.push('Yarn colours (DMC as a colour reference, choose any yarn):');
    for (const l of list.yarns)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label}, ${amountsText(l)}`);
  }
  const canvasYarnToBuy = list.canvasYarn.filter((l) => l.toBuy > 0);
  if (canvasYarnToBuy.length) {
    lines.push('Needlepoint yarn (yards, closest stranded-cotton reference):');
    for (const l of canvasYarnToBuy)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.toBuy} yd`);
  }
  const rugYarnToBuy = list.rugYarn.filter((l) => l.toBuy > 0);
  if (rugYarnToBuy.length) {
    lines.push(
      `Latch-hook yarn (packs of ${LATCH_HOOK_PIECES_PER_PACK}, closest stranded-cotton reference):`,
    );
    for (const l of rugYarnToBuy)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label} × ${l.toBuy}`);
  }
  const seedBeadsToBuy = list.seedBeads.filter((l) => l.toBuy > 0);
  if (seedBeadsToBuy.length) {
    lines.push('Seed beads, closest colours (grams, 5% spare included):');
    for (const l of seedBeadsToBuy)
      lines.push(`- ${l.dmc ? `DMC ${l.key}` : l.hex} ${l.label}: ${l.count} beads, ${l.toBuy} g`);
  }

  const tilesToBuy = list.tiles.filter((l) => l.toBuy > 0);
  if (tilesToBuy.length) {
    lines.push('Mosaic pieces (spare included where the material needs it):');
    for (const l of tilesToBuy) {
      const [one, many] = l.neededUnit ?? ['sheet', 'sheets'];
      lines.push(
        `- ${l.sizeLabel} ${colourCode(l)} ${l.label} × ${l.toBuy} ${l.toBuy === 1 ? one : many}`,
      );
    }
  }
  const fabricToBuy = list.fabric.filter((l) => l.toBuy > 0);
  if (fabricToBuy.length) {
    lines.push('Quilt fabric (DMC colours as a reference):');
    for (const l of fabricToBuy)
      lines.push(
        `- ${colourCode(l)} ${l.label}, ${l.sizeLabel} squares: ${formatYards(l.toBuy)} - ${l.detail}`,
      );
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

/** "DMC 310", or the hex for a custom colour. */
export function colourCode(line: Pick<ShoppingLine, 'dmc' | 'hex'>): string {
  return line.dmc ? `DMC ${line.dmc.code}` : line.hex;
}

const UNIT_NAMES: Record<NonNullable<ShoppingLine['unit']>, [string, string]> = {
  skein: ['skein', 'skeins'],
  bag: ['bag', 'bags'],
  pack: ['pack', 'packs'],
  yard: ['yard', 'yards'],
  gram: ['gram', 'grams'],
  sheet: ['sheet', 'sheets'],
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
    const shape = line.drillShape === 'round' ? ' (round drills)' : '';
    lines.push(
      `${line.brandLabel} ${line.shopItem.code} ${line.shopItem.name}${shape}, ${quantity} ${quantity === 1 ? one : many}`,
    );
  }
  return lines.length ? lines.join('\n') + '\n' : '';
}

/** "20 mm" for tiles; "8 mm building bricks" etc. for the other mosaic materials (#59). */
function mosaicSizeLabel(acc: Accumulator): string {
  const material = acc.mosaic?.material ?? 'tile';
  return material === 'tile'
    ? `${acc.size} mm`
    : `${acc.size} mm ${MOSAIC_MATERIALS[material].label.toLowerCase()}`;
}

/** How a mosaic colour is bought: sheets with spare for tiles, loose pieces or pads otherwise. */
function mosaicDetail(acc: Accumulator): string {
  const settings = acc.mosaic;
  if (!settings || settings.material === 'tile') {
    return `${tilesWithSpare(acc.count)} tiles with 10% spare; sheets of ${tilesPerSheet(acc.size)}`;
  }
  const material = MOSAIC_MATERIALS[settings.material];
  if (material.buy.unit === 'pad' || material.buy.unit === 'pack') {
    const withSpare = mosaicPiecesWithSpare(acc.count, settings);
    const spare =
      material.spareFraction > 0 ? ` with ${Math.round(material.spareFraction * 100)}% spare` : '';
    return `${withSpare} ${material.piece.many}${spare}; ${material.buy.label.toLowerCase()}`;
  }
  return material.spareFraction > 0
    ? `${mosaicPiecesWithSpare(acc.count, settings)} ${material.piece.many} with ${Math.round(material.spareFraction * 100)}% spare`
    : `${acc.count} ${material.piece.many}`;
}

/** What a mosaic line's "needed" counts. */
function mosaicBuyUnit(acc: Accumulator): [string, string] {
  const material = MOSAIC_MATERIALS[acc.mosaic?.material ?? 'tile'];
  if (material.buy.unit === 'sheet') return ['sheet', 'sheets'];
  if (material.buy.unit === 'pad') return ['pad', 'pads'];
  if (material.buy.unit === 'pack') return ['gross', 'gross'];
  return [material.piece.one, material.piece.many];
}

/**
 * The stash entry a shopping line is kept as (#62), with this quantity in
 * the line's buy unit; null for yarn and paint, which have no quantity.
 */
export function stashEntryForLine(line: ShoppingLine, quantity: number): StashEntry | null {
  if (!line.stashKind) return null;
  const code = line.dmc?.code ?? '';
  // Threads and drills are keyed by DMC code; beads, tiles and fabric by line and size.
  const label =
    line.key === code
      ? `${code} ${line.label}`
      : line.key.endsWith(code) && code
        ? `${line.key} ${line.label}`
        : line.label;
  return {
    kind: line.stashKind,
    key: line.key,
    label: [line.sizeLabel && !label.includes(line.sizeLabel) ? line.sizeLabel : '', label]
      .filter(Boolean)
      .join(' ')
      .slice(0, 120),
    hex: line.hex.toUpperCase(),
    quantity,
    unit: line.neededUnit ? line.neededUnit[1] : null,
  };
}
