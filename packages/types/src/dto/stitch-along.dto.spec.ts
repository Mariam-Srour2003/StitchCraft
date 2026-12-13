import { findScheduleProblem, SAL_MAX_PARTS, splitRowBands } from './stitch-along.dto';

describe('splitRowBands', () => {
  it('splits evenly when the rows divide', () => {
    expect(splitRowBands(30, 3)).toEqual([
      { rowStart: 0, rowEnd: 10 },
      { rowStart: 10, rowEnd: 20 },
      { rowStart: 20, rowEnd: 30 },
    ]);
  });

  it('gives the extra rows to the first bands, so sizes differ by at most one', () => {
    const bands = splitRowBands(11, 4)!;
    expect(bands.map((b) => b.rowEnd - b.rowStart)).toEqual([3, 3, 3, 2]);
    expect(bands[0].rowStart).toBe(0);
    expect(bands[3].rowEnd).toBe(11);
    for (let i = 1; i < bands.length; i++) expect(bands[i].rowStart).toBe(bands[i - 1].rowEnd);
  });

  it('allows one row per part', () => {
    expect(splitRowBands(2, 2)).toEqual([
      { rowStart: 0, rowEnd: 1 },
      { rowStart: 1, rowEnd: 2 },
    ]);
  });

  it.each([
    [5, 0],
    [5, 6],
    [100, SAL_MAX_PARTS + 1],
    [10, 2.5],
  ])('refuses height %p in %p parts', (height, parts) => {
    expect(splitRowBands(height, parts)).toBeNull();
  });
});

describe('findScheduleProblem', () => {
  it('accepts non-decreasing dates, one per part', () => {
    expect(
      findScheduleProblem(
        ['2026-12-01T00:00:00Z', '2026-12-01T00:00:00Z', '2026-12-08T00:00:00Z'],
        3,
      ),
    ).toBeNull();
  });

  it('refuses a wrong count, bad dates and dates going backwards', () => {
    expect(findScheduleProblem(['2026-12-01T00:00:00Z'], 2)).toMatch(/each of the 2/);
    expect(findScheduleProblem(['nope'], 1)).toMatch(/valid date/);
    expect(findScheduleProblem(['2026-12-08T00:00:00Z', '2026-12-01T00:00:00Z'], 2)).toMatch(
      /Part 2 cannot unlock before part 1/,
    );
  });
});
