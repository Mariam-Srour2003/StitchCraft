import type { PrintPaper } from '@hobbygrid/types';

/** Page geometry in PDF points (1/72 inch). */
export interface PaperSpec {
  /** pdfkit's size name. */
  pdfkitSize: 'A4' | 'LETTER';
  width: number;
  height: number;
  /** Margin on every side: 12 mm on A4, half an inch on Letter. */
  margin: number;
  label: string;
}

const MM = 72 / 25.4;

export const PAPER_SPECS: Record<PrintPaper, PaperSpec> = {
  a4: { pdfkitSize: 'A4', width: 595.28, height: 841.89, margin: 12 * MM, label: 'A4' },
  letter: { pdfkitSize: 'LETTER', width: 612, height: 792, margin: 36, label: 'US Letter' },
};

/**
 * One page's slice of an axis (columns or rows), as 0-based half-open cell
 * ranges. `[start, end)` is everything drawn on the page; `[ownStart, end)`
 * is what is new on it. The cells in `[start, ownStart)` repeat the end of
 * the previous page (drawn in grey) so a stitcher can line the pages up.
 */
export interface AxisSpan {
  start: number;
  ownStart: number;
  end: number;
}

/**
 * Splits `length` cells into pages of at most `capacity` cells, every page
 * after the first repeating the last `overlap` cells of the one before.
 */
export function splitAxis(length: number, capacity: number, overlap: number): AxisSpan[] {
  if (capacity < 1) throw new Error('capacity must be at least 1');
  const repeat = Math.max(0, Math.min(overlap, capacity - 1));
  if (length <= capacity) return [{ start: 0, ownStart: 0, end: Math.max(0, length) }];

  const step = capacity - repeat;
  const spans: AxisSpan[] = [];
  for (let start = 0, previousEnd = 0; previousEnd < length; start += step) {
    const end = Math.min(length, start + capacity);
    spans.push({ start, ownStart: spans.length === 0 ? 0 : previousEnd, end });
    previousEnd = end;
  }
  return spans;
}

export interface ChartPage {
  /** 0-based position in the page map. */
  column: number;
  row: number;
  columns: AxisSpan;
  rows: AxisSpan;
}

export interface ChartPagePlan {
  pages: ChartPage[];
  /** Pages across and down, for the page map. */
  across: number;
  down: number;
}

/** Pages in reading order (left to right, then top to bottom). */
export function planChartPages(
  width: number,
  height: number,
  cellsAcross: number,
  cellsDown: number,
  overlap: number,
): ChartPagePlan {
  const columnSpans = splitAxis(width, cellsAcross, overlap);
  const rowSpans = splitAxis(height, cellsDown, overlap);
  const pages: ChartPage[] = [];
  rowSpans.forEach((rows, row) =>
    columnSpans.forEach((columns, column) => pages.push({ column, row, columns, rows })),
  );
  return { pages, across: columnSpans.length, down: rowSpans.length };
}

/** "Columns 51–100, rows 1–60" (1-based, inclusive, new cells only). */
export function pageRangeLabel(page: ChartPage): string {
  const range = (span: AxisSpan, one: string, many: string) =>
    span.end - span.ownStart <= 1
      ? `${one} ${span.ownStart + 1}`
      : `${many} ${span.ownStart + 1}–${span.end}`;
  return `${range(page.columns, 'Column', 'Columns')}, ${range(page.rows, 'row', 'rows')}`;
}
