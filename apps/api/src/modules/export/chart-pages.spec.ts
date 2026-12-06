import { PAPER_SPECS, pageRangeLabel, planChartPages, splitAxis } from './chart-pages';

describe('PAPER_SPECS', () => {
  it('uses the standard page sizes in points', () => {
    expect(PAPER_SPECS.a4).toMatchObject({ width: 595.28, height: 841.89 });
    expect(PAPER_SPECS.letter).toMatchObject({ width: 612, height: 792 });
  });

  it('uses a 12 mm margin on A4 and half an inch on Letter', () => {
    expect(PAPER_SPECS.a4.margin).toBeCloseTo(34.02, 2);
    expect(PAPER_SPECS.letter.margin).toBe(36);
  });
});

describe('splitAxis', () => {
  it('keeps a short axis on one page with nothing repeated', () => {
    expect(splitAxis(30, 42, 2)).toEqual([{ start: 0, ownStart: 0, end: 30 }]);
    expect(splitAxis(42, 42, 2)).toEqual([{ start: 0, ownStart: 0, end: 42 }]);
  });

  it('repeats the last two cells of the previous page on the next one', () => {
    expect(splitAxis(120, 42, 2)).toEqual([
      { start: 0, ownStart: 0, end: 42 },
      { start: 40, ownStart: 42, end: 82 },
      { start: 80, ownStart: 82, end: 120 },
    ]);
  });

  it('covers every cell exactly once as "own" and never exceeds the capacity', () => {
    for (const length of [1, 43, 50, 99, 100, 101, 250]) {
      const spans = splitAxis(length, 50, 2);
      let next = 0;
      for (const [index, span] of spans.entries()) {
        expect(span.ownStart).toBe(next);
        expect(span.end - span.start).toBeLessThanOrEqual(50);
        expect(span.ownStart - span.start).toBe(index === 0 ? 0 : 2);
        expect(span.end).toBeGreaterThan(span.ownStart);
        next = span.end;
      }
      expect(next).toBe(length);
    }
  });

  it('adds a page only when one more cell does not fit', () => {
    expect(splitAxis(50, 50, 2)).toHaveLength(1);
    expect(splitAxis(51, 50, 2)).toHaveLength(2);
    expect(splitAxis(98, 50, 2)).toHaveLength(2);
    expect(splitAxis(99, 50, 2)).toHaveLength(3);
  });

  it('handles an empty axis, no overlap and a tiny capacity', () => {
    expect(splitAxis(0, 10, 2)).toEqual([{ start: 0, ownStart: 0, end: 0 }]);
    expect(splitAxis(20, 10, 0)).toEqual([
      { start: 0, ownStart: 0, end: 10 },
      { start: 10, ownStart: 10, end: 20 },
    ]);
    // The overlap is capped below the capacity so every page still adds a cell.
    expect(splitAxis(3, 2, 5).map((span) => span.ownStart)).toEqual([0, 2]);
    expect(() => splitAxis(3, 0, 0)).toThrow();
  });
});

describe('planChartPages', () => {
  it('lays pages out left to right, then top to bottom', () => {
    const plan = planChartPages(120, 90, 42, 59, 2);
    expect(plan.across).toBe(3);
    expect(plan.down).toBe(2);
    expect(plan.pages.map((page) => [page.column, page.row])).toEqual([
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 1],
      [1, 1],
      [2, 1],
    ]);
    expect(plan.pages[4].rows).toEqual({ start: 57, ownStart: 59, end: 90 });
  });
});

describe('pageRangeLabel', () => {
  it('names the new columns and rows on the page, 1-based', () => {
    const plan = planChartPages(150, 60, 52, 60, 2);
    expect(pageRangeLabel(plan.pages[0])).toBe('Columns 1–52, rows 1–60');
    expect(pageRangeLabel(plan.pages[1])).toBe('Columns 53–102, rows 1–60');
  });

  it('uses the singular for a single column or row', () => {
    const plan = planChartPages(53, 1, 52, 60, 2);
    expect(pageRangeLabel(plan.pages[1])).toBe('Column 53, row 1');
  });
});
