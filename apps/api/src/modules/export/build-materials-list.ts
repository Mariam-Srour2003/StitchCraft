import {
  craftProfile,
  cuttingInstruction,
  estimateMaterial,
  formatMaterialQuantity,
  formatInches,
  materialColumnLabel,
  mosaicSettings,
  quiltCutting,
  quiltSquareFor,
  MOSAIC_MATERIALS,
  mosaicPiecesWithSpare,
} from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import {
  backstitchLengthByIndex,
  isDmcColor,
  partialCountByIndex,
  partialThreadByIndex,
  toCsv,
} from '@hobbygrid/types';

import { countPaletteUsage } from './count-palette-usage';

/**
 * A CSV shopping list: symbol, DMC code, name, hex, and stitch/drill count
 * per color, sorted by count descending (buy the most-needed thread first).
 * Cross-stitch, diamond, fuse-bead, needlepoint and latch-hook patterns get
 * a final "Skeins" / "Drill bags" / "Bead packs" / "Yarn (yards)" /
 * "Yarn packs" column (knitting and paint by number have no count-based
 * estimate, so none)
 * from the shared `estimateMaterial` model in `@hobbygrid/color`.
 * Mosaics add the tiles to buy with 10% spare before their "Tile sheets";
 * pixel quilts list yards (a number for spreadsheets, then the same in
 * eighths, "⅜ yd") and how to cut each colour from strips.
 */
export function buildMaterialsListCsv(pattern: Pattern): string {
  const counts = countPaletteUsage(pattern);
  const lineLengths = backstitchLengthByIndex(pattern.meta.backstitches, pattern.palette.length);
  const hasBackstitch = lineLengths.some((length) => length > 0);
  const partialCounts = partialCountByIndex(pattern.meta.partialStitches, pattern.palette.length);
  const partialThread = partialThreadByIndex(pattern.meta.partialStitches, pattern.palette.length);
  const hasPartials = partialCounts.some((count) => count > 0);
  const fabricCount = pattern.meta.fabricCount ?? 14;

  const buyHeader = materialColumnLabel(pattern.type, pattern.meta);
  const unit = craftProfile(pattern.type).shopping.unit;
  // Needlepoint yarn is in yards too (#36); only quilts (#40) get a cutting column.
  const quilt = craftProfile(pattern.type).sizing === 'quilt-square';
  const mosaic = mosaicSettings(pattern.meta);
  const { tileSizeMm } = mosaic;
  // Only tiles come in sheets; for loose pieces and pads the buy column says it all.
  const tileSheets = unit === 'sheet' && MOSAIC_MATERIALS[mosaic.material].buy.unit === 'sheet';
  const quiltSquareIn = quiltSquareFor(pattern.meta);

  const rows = pattern.palette
    .map((entry, i) => ({
      entry,
      count: counts[i],
      lineLength: lineLengths[i],
      partials: partialCounts[i],
      partialThread: partialThread[i],
    }))
    .sort((a, b) => b.count - a.count || b.lineLength - a.lineLength || b.partials - a.partials)
    .map(({ entry, count, lineLength, partials, partialThread }) => {
      const { color } = entry;
      const code = isDmcColor(color) ? color.code : '';
      const name = isDmcColor(color) ? color.name : (color.label ?? '');
      const fields: string[] = [entry.symbol, code, name, color.hex, String(count)];
      if (hasPartials) fields.push(String(partials));
      if (hasBackstitch) fields.push(String(Math.round((lineLength * 2.54) / fabricCount)));
      const estimate = estimateMaterial(pattern.type, count, {
        fabricCount: pattern.meta.fabricCount,
        meshCount: pattern.meta.meshCount,
        backstitchLength: lineLength,
        partialStitches: partialThread,
        tileSizeMm,
        mosaicMaterial: pattern.meta.mosaicMaterial,
        quiltSquareIn,
      });
      if (tileSheets) fields.push(String(mosaicPiecesWithSpare(count, mosaic)));
      if (estimate) fields.push(String(estimate.quantity));
      if (quilt) {
        // The numeric "Yards" column stays for spreadsheets; this one reads as a shop would cut it.
        fields.push(estimate ? formatMaterialQuantity(estimate) : '');
        fields.push(cuttingInstruction(entry.symbol, quiltCutting(count, quiltSquareIn)));
      }
      return fields;
    });

  // "DMC Code" for thread and drills, "Hama Code" etc. for a bead pattern.
  const brand =
    pattern.palette
      .map((e) => e.color)
      .filter(isDmcColor)
      .find((c) => c.brand)?.brand ?? 'DMC';
  // Knitting: DMC colours only stand in for whatever yarn the knitter picks.
  const codeHeader = craftProfile(pattern.type).paletteNote
    ? `${brand} colour reference`
    : `${brand} Code`;
  const headerFields: string[] = ['Symbol', codeHeader, 'Name', 'Hex', 'Count'];
  if (hasPartials) headerFields.push('Partial stitches');
  if (hasBackstitch) headerFields.push('Backstitch (cm)');
  if (tileSheets) headerFields.push('Tiles with 10% spare');
  if (buyHeader) headerFields.push(buyHeader);
  if (quilt) headerFields.push('Fabric to buy');
  if (quilt) headerFields.push(`Cutting (${formatInches(quiltSquareIn)}" finished squares)`);
  return toCsv([headerFields, ...rows]);
}
