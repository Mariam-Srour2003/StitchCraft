import {
  cellSizeForFabricCount,
  craftProfile,
  planCrossStitches,
  stitchedLength,
  writeDst,
  writeExp,
} from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';
import { catalogueLabel } from '@hobbygrid/types';

export interface EmbroideryFiles {
  dst: Buffer;
  exp: Buffer;
  threadList: string;
}

/** The fabric count the chart was made for, or 14 when it has none. */
function fabricCountOf(pattern: Pattern): number {
  const count = pattern.meta.fabricCount;
  return typeof count === 'number' && count > 0 ? count : 14;
}

/**
 * Machine embroidery files for crafts whose profile allows them, or null.
 * The design is sized from the pattern's fabric count, so a 14-count chart
 * sews at 1.8 mm per cross. Half, quarter and backstitches are left out.
 */
export function buildEmbroideryFiles(pattern: Pattern): EmbroideryFiles | null {
  if (!craftProfile(pattern.type).machineEmbroidery) return null;
  const plan = planCrossStitches(pattern, cellSizeForFabricCount(fabricCountOf(pattern)));
  if (plan.blocks.length === 0) return null;

  const lengths = stitchedLength(plan);
  const byIndex = new Map(pattern.palette.map((entry) => [entry.index, entry]));
  const mm = (tenths: number) => (tenths / 10).toFixed(1);
  const lines = [
    `${pattern.name}: machine embroidery thread order`,
    '',
    `Design size: ${mm(plan.width)} x ${mm(plan.height)} mm (${pattern.width} x ${pattern.height} crosses, ${mm(plan.cellSize)} mm each).`,
    'DST and EXP files do not store colours: thread the machine in this order.',
    'Only full crosses are included; half, quarter and backstitches are not.',
    '',
    ...plan.blocks.map((block, i) => {
      const entry = byIndex.get(block.paletteIndex);
      const label = entry ? catalogueLabel(entry.color) : `Colour ${block.paletteIndex + 1}`;
      const hex = entry ? ` ${entry.color.hex}` : '';
      return `${i + 1}. ${label}${hex}: ${block.cells} crosses, about ${(lengths[i] / 10000).toFixed(1)} m of stitching`;
    }),
    '',
  ];

  return {
    dst: Buffer.from(writeDst(plan, pattern.name)),
    exp: Buffer.from(writeExp(plan)),
    threadList: lines.join('\n'),
  };
}
