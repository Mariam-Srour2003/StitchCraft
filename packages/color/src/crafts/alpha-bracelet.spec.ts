import { ALPHA_TIE_CM, alphaInstructions, alphaStrings } from './alpha-bracelet';
import { craftProfile } from './craft-profiles';
import { writtenInstructions } from './written-instructions';

const E = -1;

describe('alphaInstructions', () => {
  it('knots row 1 left to right in forward knots, row 2 back in backward knots', () => {
    const lines = alphaInstructions([
      [0, 0, 1],
      [1, 0, 0],
    ]);
    expect(lines.map((l) => l.text)).toEqual([
      'Row 1 (L→R): 2 f in A, 1 f in B',
      'Row 2 (R→L): 2 b in A, 1 b in B',
    ]);
    expect(lines.map((l) => l.knot)).toEqual(['forward', 'backward']);
  });

  it('reads from the top of the chart down', () => {
    const lines = alphaInstructions([[2], [0]]);
    expect(lines[0].runs).toEqual([{ color: 2, count: 1 }]);
    expect(lines[1].runs).toEqual([{ color: 0, count: 1 }]);
  });

  it('marks empty squares as skips', () => {
    expect(alphaInstructions([[0, E, 0]])[0].text).toBe('Row 1 (L→R): 1 f in A, 1 skip, 1 f in A');
  });
});

describe('alphaStrings', () => {
  it('cuts a base string per knot across and a leading string per colour', () => {
    expect(alphaStrings(12, 4, 16.2)).toEqual({
      baseStrings: 12,
      leadingStrings: 4,
      baseLengthCm: Math.ceil(16.2 + 2 * ALPHA_TIE_CM),
    });
  });
});

describe('friendship bracelet profile', () => {
  it('is sized by gauge and written out knot by knot', () => {
    const profile = craftProfile('friendship_bracelet');
    expect(profile.sizing).toBe('gauge');
    expect(profile.instructions?.layout).toBe('knots');
    const written = writtenInstructions('friendship_bracelet', [Int16Array.from([0, 1])]);
    expect(written?.title).toBe('Alpha bracelet, row by row');
    expect(written?.notes[0]).toContain('2 base strings');
    expect(written?.lines[0].text).toBe('Row 1 (L→R): 1 f in A, 1 f in B');
  });
});
