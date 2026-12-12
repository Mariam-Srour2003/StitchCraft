import {
  cutSquareIn,
  cuttingInstruction,
  cuttingText,
  formatInches,
  formatYards,
  maxSquaresPerRectangle,
  piecingOrder,
  piecingRowText,
  QUILT_SQUARE_SIZES_IN,
  quiltCutting,
  quiltFinishedSizeIn,
  quiltSquareFor,
  quiltYardsNeeded,
  roundUpToEighthYard,
  runRectangleLengthIn,
  squaresPerStrip,
  stripPiecingSavings,
} from './pixel-quilt';

describe('pixel quilt', () => {
  it('offers 1, 1.5, 2 and 2.5 inch finished squares', () => {
    expect(QUILT_SQUARE_SIZES_IN).toEqual([1, 1.5, 2, 2.5]);
  });

  it('defaults a quilt pattern to 2" finished squares', () => {
    expect(quiltSquareFor({})).toBe(2);
    expect(quiltSquareFor({ quiltSquareIn: 1.5 })).toBe(1.5);
  });

  it('cuts squares ½" bigger than finished (¼" seam each side)', () => {
    expect(cutSquareIn(1)).toBe(1.5);
    expect(cutSquareIn(2)).toBe(2.5);
    expect(cutSquareIn(2.5)).toBe(3);
  });

  it('sizes the finished top by the finished square, not the cut one', () => {
    expect(quiltFinishedSizeIn(40, 30, 2)).toEqual({ width: 80, height: 60 });
    expect(quiltFinishedSizeIn(10, 10, 1.5)).toEqual({ width: 15, height: 15 });
  });

  it('gets floor(42" / cut size) squares from a width-of-fabric strip', () => {
    expect(squaresPerStrip(1)).toBe(28); // 42 / 1.5
    expect(squaresPerStrip(1.5)).toBe(21); // 42 / 2
    expect(squaresPerStrip(2)).toBe(16); // 42 / 2.5 = 16.8
    expect(squaresPerStrip(2.5)).toBe(14); // 42 / 3
  });

  it('rounds yardage up to the next 1/8 yard', () => {
    expect(roundUpToEighthYard(0)).toBe(0);
    expect(roundUpToEighthYard(0.01)).toBe(0.125);
    expect(roundUpToEighthYard(0.125)).toBe(0.125);
    expect(roundUpToEighthYard(0.2083)).toBe(0.25);
    expect(roundUpToEighthYard(1.25)).toBe(1.25);
  });

  it('works out strips and yardage by hand-checked cases', () => {
    // 46 squares at 2" finished: 2½" strips, 16 a strip -> 3 strips = 7½" = 0.208 yd -> ¼ yd.
    expect(quiltCutting(46, 2)).toEqual({
      squares: 46,
      stripWidthIn: 2.5,
      strips: 3,
      squaresPerStrip: 16,
      yards: 0.25,
    });
    // 100 squares at 1": 28 a strip -> 4 strips of 1½" = 6" -> 1/4 yd (0.167 rounds up).
    expect(quiltCutting(100, 1)).toMatchObject({ strips: 4, yards: 0.25 });
    // 200 squares at 2½": 14 a strip -> 15 strips of 3" = 45" = 1¼ yd exactly.
    expect(quiltCutting(200, 2.5)).toMatchObject({ strips: 15, yards: 1.25 });
    // 21 squares at 1½" fill one 2" strip exactly; 22 need a second.
    expect(quiltCutting(21, 1.5)).toMatchObject({ strips: 1, yards: 0.125 });
    expect(quiltCutting(22, 1.5)).toMatchObject({ strips: 2, yards: 0.125 });
    expect(quiltYardsNeeded(0, 2)).toBe(0);
  });

  it('writes a cutting list line', () => {
    expect(cuttingInstruction('Colour A', quiltCutting(46, 2))).toBe(
      'Colour A: cut 3 strips 2½" × WOF, subcut 46 squares',
    );
    expect(cuttingText(quiltCutting(30, 2.5))).toBe('cut 3 strips 3" × WOF, subcut 30 squares');
    expect(cuttingInstruction('#2', quiltCutting(1, 1))).toBe(
      '#2: cut 1 strip 1½" × WOF, subcut 1 square',
    );
  });

  it('formats inches and yards the way quilters write them', () => {
    expect(formatInches(3)).toBe('3');
    expect(formatInches(2.5)).toBe('2½');
    expect(formatInches(0.25)).toBe('¼');
    expect(formatInches(1.75)).toBe('1¾');
    expect(formatYards(0)).toBe('0 yd');
    expect(formatYards(0.125)).toBe('⅛ yd');
    expect(formatYards(0.375)).toBe('⅜ yd');
    expect(formatYards(0.5)).toBe('½ yd');
    expect(formatYards(0.875)).toBe('⅞ yd');
    expect(formatYards(1)).toBe('1 yd');
    expect(formatYards(1.25)).toBe('1¼ yd');
    expect(formatYards(2.625)).toBe('2⅝ yd');
  });

  it('spells yards out in ASCII for fonts without eighths (the PDF)', () => {
    expect(formatYards(0.125, { ascii: true })).toBe('1/8 yd');
    expect(formatYards(0.375, { ascii: true })).toBe('3/8 yd');
    expect(formatYards(0.5, { ascii: true })).toBe('1/2 yd');
    expect(formatYards(1, { ascii: true })).toBe('1 yd');
    expect(formatYards(1.25, { ascii: true })).toBe('1 1/4 yd');
  });

  describe('piecing order', () => {
    const grid = [
      [0, 0, 1, 0, 0, 0],
      [-1, 1, 1, 2, 2, 2],
    ];

    it('lists each row left to right, merging same-colour neighbours', () => {
      expect(piecingOrder(grid, 6)).toEqual([
        [
          { paletteIndex: 0, length: 2 },
          { paletteIndex: 1, length: 1 },
          { paletteIndex: 0, length: 3 },
        ],
        [
          { paletteIndex: -1, length: 1 },
          { paletteIndex: 1, length: 2 },
          { paletteIndex: 2, length: 3 },
        ],
      ]);
    });

    it('reads as text with the caller’s colour labels', () => {
      const rows = piecingOrder(grid, 6);
      const label = (i: number) => 'ABC'[i];
      expect(piecingRowText(1, rows[0], label)).toBe('Row 1: A ×2, B, A ×3');
      expect(piecingRowText(2, rows[1], label)).toBe('Row 2: (empty), B ×2, C ×3');
    });

    it('works from Int16Array rows like the decoded grid', () => {
      const rows = piecingOrder([Int16Array.from([3, 3, 3])], 3);
      expect(rows).toEqual([[{ paletteIndex: 3, length: 3 }]]);
    });

    it('counts the seams strip piecing saves', () => {
      // Runs of 2+: 2, 3, 2, 3 -> 4 rectangles saving 1 + 2 + 1 + 2 seams.
      expect(stripPiecingSavings(piecingOrder(grid, 6), 2)).toEqual({ runs: 4, seamsSaved: 6 });
      // Three 2" squares become one 6½" rectangle.
      expect(runRectangleLengthIn(3, 2)).toBe(6.5);
    });

    it('splits runs too long for one width of fabric', () => {
      // 2" squares: a rectangle fits 20 across 42" (20 x 2 + ½ = 40½").
      expect(maxSquaresPerRectangle(2)).toBe(20);
      expect(maxSquaresPerRectangle(1)).toBe(41);
      // 30 in a row: rectangles of 20 and 10, saving 28 seams (not 29).
      expect(stripPiecingSavings([[{ paletteIndex: 0, length: 30 }]], 2)).toEqual({
        runs: 2,
        seamsSaved: 28,
      });
      // 21 in a row: one rectangle of 20 plus a single square.
      expect(stripPiecingSavings([[{ paletteIndex: 0, length: 21 }]], 2)).toEqual({
        runs: 1,
        seamsSaved: 19,
      });
    });
  });
});
