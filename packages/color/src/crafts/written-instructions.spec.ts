import { writtenInstructions } from './written-instructions';

const _ = -1;
const chart = [
  [0, 1, 1, 1], // row 2
  [0, 0, 0, 1], // row 1
];

describe('writtenInstructions', () => {
  it('knitting: rows, flat or in the round, unchanged wording', () => {
    expect(writtenInstructions('knit_colorwork', chart)?.lines.map((l) => l.text)).toEqual([
      'Row 1 (RS): 1 B, 3 A',
      'Row 2 (WS): 1 A, 3 B',
    ]);
    const round = writtenInstructions('knit_colorwork', chart, 'round');
    expect(round?.lines.map((l) => l.text)).toEqual(['Round 1: 1 B, 3 A', 'Round 2: 3 B, 1 A']);
    expect(round?.notes[0]).toContain('Every round is read right to left');
  });

  it('tapestry crochet: single crochet rows, alternating when flat, all one way in the round', () => {
    const flat = writtenInstructions('crochet_tapestry', chart, 'flat');
    expect(flat?.lines.map((l) => l.text)).toEqual([
      'Row 1 (RS): 1 sc in B, 3 sc in A',
      'Row 2 (WS): 1 sc in A, 3 sc in B',
    ]);
    expect(flat?.notes.join(' ')).toContain('single crochet (sc)');
    expect(flat?.notes.join(' ')).toContain('chain of 5');
    const round = writtenInstructions('crochet_tapestry', chart, 'round');
    expect(round?.lines.map((l) => l.text)).toEqual([
      'Round 1: 1 sc in B, 3 sc in A',
      'Round 2: 3 sc in B, 1 sc in A',
    ]);
    expect(round?.method).toBe('round');
  });

  it('C2C: diagonals from the bottom-right, always flat', () => {
    const c2c = writtenInstructions('crochet_c2c', chart, 'round');
    expect(c2c?.method).toBe('flat');
    expect(c2c?.heading).toBe('Diagonal by diagonal');
    expect(c2c?.lines).toHaveLength(5);
    expect(c2c?.lines[0].text).toBe('Row 1 (↗, increase): 1 B');
  });

  it('filet: open and filled, no colour key', () => {
    const filet = writtenInstructions('crochet_filet', [
      [0, _],
      [_, 0],
    ]);
    expect(filet?.colorKey).toBe(false);
    expect(filet?.lines.map((l) => l.text)).toEqual([
      'Row 1 (RS): 1 filled, 1 open',
      'Row 2 (WS): 1 filled, 1 open',
    ]);
  });

  it('nothing for crafts without written instructions', () => {
    expect(writtenInstructions('cross_stitch', chart)).toBeNull();
    expect(writtenInstructions('fuse_bead', chart)).toBeNull();
  });
});
