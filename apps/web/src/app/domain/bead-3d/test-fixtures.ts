import {
  buildBead3dPieces,
  findBeadCatalogue,
  pieceLabel,
  piecePatternContent,
  suggestedBeadColor,
} from '@hobbygrid/color';
import type { Bead3dSpec, Pattern, Project } from '@hobbygrid/types';

/** A 3D project and its piece patterns as the API returns them, for tests. */
export function bead3dFixture(
  spec: Bead3dSpec,
  id = 'proj-3d',
): { project: Project; patterns: Pattern[] } {
  const perler = findBeadCatalogue('perler');
  if (!perler) throw new Error('perler missing');
  const patterns: Pattern[] = buildBead3dPieces(spec).map((piece, order) => ({
    id: `${id}-${piece.id}`,
    projectId: id,
    name: pieceLabel(piece),
    type: 'fuse_bead',
    width: piece.width,
    height: piece.height,
    ...piecePatternContent(piece, suggestedBeadColor(piece, perler)),
    meta: {
      createdFrom: 'blank',
      beadCatalogueId: 'perler',
      boardPegs: 29,
      piece3d: { spec, pieceId: piece.id, quantity: piece.quantity, order },
    },
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }));
  return {
    project: {
      id,
      userId: 'user-1',
      name: 'Gift box',
      patternIds: patterns.map((p) => p.id),
      bead3d: spec,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
    patterns,
  };
}

export const BOX_10: Bead3dSpec = {
  templateId: 'box',
  params: { width: 10, depth: 10, height: 10, lid: true },
};
