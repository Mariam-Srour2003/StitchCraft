import { SUBJECT_WEIGHTING, type SubjectWeighting, subjectWeights } from './subject-weights';

const HARD: SubjectWeighting = { weight: 5, margin: { top: 0, bottom: 0, side: 0 }, falloff: 0 };
const at = (weights: Float32Array, width: number, x: number, y: number) => weights[y * width + x];

describe('subjectWeights', () => {
  it('is all ones without a subject', () => {
    const weights = subjectWeights(8, 6, []);
    expect(weights).toHaveLength(48);
    expect([...weights].every((w) => w === 1)).toBe(true);
  });

  it('weights the pixels inside the box and nothing else with a hard edge', () => {
    // Box covers columns 2-5 and rows 2-3 of a 10x10 image.
    const weights = subjectWeights(10, 10, [{ x: 0.2, y: 0.2, width: 0.4, height: 0.2 }], HARD);
    expect(at(weights, 10, 2, 2)).toBe(5);
    expect(at(weights, 10, 5, 3)).toBe(5);
    expect(at(weights, 10, 1, 2)).toBe(1);
    expect(at(weights, 10, 6, 3)).toBe(1);
    expect(at(weights, 10, 3, 4)).toBe(1);
    expect([...weights].filter((w) => w === 5)).toHaveLength(8);
  });

  it('grows the box for hair, neck and ears', () => {
    const box = { x: 0.4, y: 0.4, width: 0.2, height: 0.2 }; // 20x20 px of 100x100
    const grown = subjectWeights(100, 100, [box], {
      ...HARD,
      margin: { top: 0.5, bottom: 0.25, side: 0.1 },
    });
    expect(at(grown, 100, 50, 31)).toBe(5); // 10 px above the box (hair)
    expect(at(grown, 100, 50, 29)).toBe(1);
    expect(at(grown, 100, 50, 64)).toBe(5); // 5 px below (neck)
    expect(at(grown, 100, 50, 66)).toBe(1);
    expect(at(grown, 100, 38, 50)).toBe(5); // 2 px to the side
    expect(at(grown, 100, 37, 50)).toBe(1);
  });

  it('eases smoothly from the full weight back to 1 outside the box', () => {
    const width = 100;
    const weights = subjectWeights(width, 100, [{ x: 0.4, y: 0.4, width: 0.2, height: 0.2 }], {
      ...HARD,
      falloff: 1, // over one face-height: 20 px
    });
    const row = Array.from({ length: 30 }, (_, i) => at(weights, width, 60 + i, 50));
    expect(row[0]).toBeLessThan(5);
    expect(row[0]).toBeGreaterThan(4.9);
    for (let i = 1; i < row.length; i++) expect(row[i]).toBeLessThanOrEqual(row[i - 1]);
    expect(row[10]).toBeCloseTo(3, 0); // halfway: about halfway between 5 and 1
    expect(row[20]).toBe(1);
    expect(row[29]).toBe(1);
  });

  it('takes the larger weight where subjects overlap, never the sum', () => {
    const box = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };
    const weights = subjectWeights(10, 10, [box, box], HARD);
    expect(Math.max(...weights)).toBe(5);
  });

  it('clips boxes that run off the image', () => {
    const weights = subjectWeights(10, 10, [{ x: -0.2, y: 0.9, width: 0.5, height: 0.5 }], HARD);
    expect(at(weights, 10, 0, 9)).toBe(5);
    expect(at(weights, 10, 9, 0)).toBe(1);
  });

  it('does nothing when the weight is 1 or the box is empty', () => {
    const box = { x: 0.2, y: 0.2, width: 0.4, height: 0.4 };
    expect([...subjectWeights(10, 10, [box], { ...HARD, weight: 1 })].every((w) => w === 1)).toBe(
      true,
    );
    expect([...subjectWeights(10, 10, [{ ...box, width: 0 }], HARD)].every((w) => w === 1)).toBe(
      true,
    );
  });

  it('defaults to the benchmarked setting', () => {
    const weights = subjectWeights(100, 100, [{ x: 0.4, y: 0.4, width: 0.2, height: 0.2 }]);
    expect(at(weights, 100, 50, 50)).toBe(SUBJECT_WEIGHTING.weight);
    expect(at(weights, 100, 0, 0)).toBe(1);
  });
});
