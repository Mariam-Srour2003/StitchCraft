import { bead3dPlacements } from '@hobbygrid/color';
import type { Pattern } from '@hobbygrid/types';

import {
  piecePatternsOf,
  previewFaces,
  previewPieceFromPattern,
  previewPieceFromTemplate,
  projectMaterials,
} from './bead-3d-project';
import { BOX_10, bead3dFixture } from './test-fixtures';

describe('3D project helpers', () => {
  const { patterns } = bead3dFixture(BOX_10);

  it('keeps piece patterns in template order and skips other patterns', () => {
    const other: Pattern = {
      ...patterns[0],
      id: 'extra',
      name: 'Sketch',
      meta: { createdFrom: 'blank' },
    };
    const pieces = piecePatternsOf([...patterns].reverse().concat(other));
    expect(pieces.map((p) => p.pattern.name)).toEqual([
      'Base (×1)',
      'Wall A (×2)',
      'Wall B (×2)',
      'Lid (×1)',
      'Lid lip (×1)',
    ]);
  });

  it('totals the build counting each piece as many times as it is made', () => {
    const materials = projectMaterials(piecePatternsOf(patterns));
    // 100 + 2*80 + 2*64 + 100 + 64
    expect(materials.totalBeads).toBe(552);
    const wallA = materials.lines.find((l) => l.pieces.includes('Wall A (×2)'));
    expect(wallA?.count).toBeGreaterThanOrEqual(160);
  });

  it('draws every placed copy as a slab: two faces and four edges', () => {
    const pieces = piecePatternsOf(patterns).map(previewPieceFromPattern);
    const faces = previewFaces(BOX_10, pieces, 10);
    expect(faces).toHaveLength(bead3dPlacements(BOX_10).length * 6);
    const front = faces.find((f) => f.key === 'wall-a#0:outer');
    expect(front).toMatchObject({ width: 100, height: 80, cols: 10, rows: 8 });
    // Front wall: x across, y down, facing the viewer; top-left at (0, -9, 10) beads from the
    // box's top-left-back corner, i.e. (-5, -4, 5) about its centre.
    expect(front?.transform).toBe('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,-50,-40,50,1)');
    const leftEdge = faces.find((f) => f.key === 'wall-a#0:left');
    expect(leftEdge).toMatchObject({ width: 10, height: 80, cols: 1, rows: 8 });
  });

  it('leaves out pieces that have no pattern', () => {
    const pieces = piecePatternsOf(patterns)
      .filter((p) => p.piece.pieceId !== 'lid')
      .map(previewPieceFromPattern);
    const keys = previewFaces(BOX_10, pieces, 4).map((f) => f.key);
    expect(keys.some((k) => k.startsWith('lid#'))).toBe(false);
    expect(keys.some((k) => k.startsWith('lid-lip#'))).toBe(true);
  });

  it('previews template pieces in one colour with holes left empty', () => {
    const piece = {
      id: 'p',
      name: 'P',
      quantity: 1,
      width: 2,
      height: 1,
      mask: [[true, false]],
      slots: [],
      suggestedHex: '#000',
      role: '',
    };
    expect(previewPieceFromTemplate(piece, '#ff0000').colors).toEqual([['#ff0000', null]]);
  });
});
