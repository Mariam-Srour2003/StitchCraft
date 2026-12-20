import type { Pattern } from '@hobbygrid/types';

import { currentStep, followSteps, stepDone } from './follow-steps';

const E = -1;
const grid = (rows: number[][]) => rows.map((r) => Int16Array.from(r));
const pattern = (type: Pattern['type'], width: number, height: number, meta = {}) =>
  ({ type, width, height, meta: { createdFrom: 'blank', ...meta } }) as Pattern;

describe('followSteps', () => {
  it('cross stitch: the chart row by row from the top, empty rows skipped', () => {
    const plan = followSteps(
      pattern('cross_stitch', 3, 3),
      grid([
        [0, 0, 1],
        [E, E, E],
        [1, E, 0],
      ]),
    );
    expect(plan.unit).toBe('Row');
    expect(plan.steps.map((s) => [s.title, s.text])).toEqual([
      ['Row 1', '2 A, 1 B'],
      ['Row 3', '1 B, 1 blank, 1 A'],
    ]);
    expect(plan.steps[1].cells).toEqual([
      [0, 2],
      [2, 2],
    ]);
  });

  it('knitting: rows from the bottom, with the side kept in the title', () => {
    const plan = followSteps(
      pattern('knit_colorwork', 2, 2),
      grid([
        [0, 0],
        [1, 0],
      ]),
    );
    expect(plan.steps[0].title).toMatch(/^Row 1/);
    expect(plan.steps[0].text).not.toMatch(/^Row/);
    // Row 1 is the bottom row of the chart.
    expect(plan.steps[0].cells).toEqual([
      [0, 1],
      [1, 1],
    ]);
    expect(plan.notes[0]).toContain('bottom');
  });

  it('corner to corner: row 1 is the bottom-right tile, then the diagonals', () => {
    const plan = followSteps(
      pattern('crochet_c2c', 2, 2),
      grid([
        [0, 1],
        [1, 0],
      ]),
    );
    expect(plan.steps.map((s) => s.cells)).toEqual([
      [[1, 1]],
      [
        [1, 0],
        [0, 1],
      ],
      [[0, 0]],
    ]);
  });

  it('alpha bracelets: rows from the top with forward and backward knots', () => {
    const plan = followSteps(
      pattern('friendship_bracelet', 2, 2),
      grid([
        [0, 1],
        [1, 1],
      ]),
    );
    expect(plan.steps[0]).toMatchObject({ title: 'Row 1 (L→R)', text: '1 f in A, 1 f in B' });
    expect(plan.steps[0].cells).toEqual([
      [0, 0],
      [1, 0],
    ]);
  });

  it('loom rows are tied to their cells; peyote lines are only counted', () => {
    const g = grid([
      [0, 1],
      [1, 0],
    ]);
    const loom = followSteps(pattern('bead_weaving', 2, 2, { beadStitch: 'loom' }), g);
    expect(loom.steps[1]).toMatchObject({ title: 'Row 2 (L→R)', text: '1 B, 1 A' });
    expect(loom.steps[1].cells).toEqual([
      [0, 1],
      [1, 1],
    ]);
    const peyote = followSteps(pattern('bead_weaving', 2, 2, { beadStitch: 'peyote' }), g);
    expect(peyote.steps.every((s) => s.cells === null)).toBe(true);
  });
});

describe('currentStep', () => {
  const plan = followSteps(
    pattern('cross_stitch', 2, 2),
    grid([
      [0, 0],
      [1, 1],
    ]),
  );

  it('is the first row not fully marked done', () => {
    expect(
      currentStep(
        plan.steps,
        grid([
          [0, 0],
          [0, 0],
        ]),
        0,
      ),
    ).toBe(0);
    expect(
      currentStep(
        plan.steps,
        grid([
          [1, 1],
          [1, 0],
        ]),
        0,
      ),
    ).toBe(1);
    expect(
      stepDone(
        plan.steps[0],
        grid([
          [1, 1],
          [0, 0],
        ]),
      ),
    ).toBe(true);
    expect(
      currentStep(
        plan.steps,
        grid([
          [1, 1],
          [1, 1],
        ]),
        0,
      ),
    ).toBe(2);
  });

  it('uses its own count for steps without cells', () => {
    const peyote = followSteps(
      pattern('bead_weaving', 2, 2, { beadStitch: 'peyote' }),
      grid([
        [0, 1],
        [1, 0],
      ]),
    );
    const none = grid([
      [0, 0],
      [0, 0],
    ]);
    expect(currentStep(peyote.steps, none, 0)).toBe(0);
    expect(currentStep(peyote.steps, none, 1)).toBe(1);
  });
});
