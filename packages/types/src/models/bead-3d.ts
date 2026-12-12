/**
 * 3D fuse-bead projects: boxes, houses and standing ornaments built from
 * several flat fused pieces. The geometry lives in `@hobbygrid/color`
 * (bead-3d); these are the shapes stored on patterns and sent to the API.
 *
 * A 3D project is an ordinary project whose patterns each carry a
 * `piece3d` entry in their meta, so no schema change is needed: the
 * template and its parameters are repeated on every piece.
 */

export type Bead3dTemplateId = 'box' | 'house' | 'ornament';

export const BEAD_3D_TEMPLATE_IDS: readonly Bead3dTemplateId[] = ['box', 'house', 'ornament'];

/** A box with butt-jointed walls. All sizes are outside dimensions, in beads. */
export interface BoxParams {
  width: number;
  depth: number;
  height: number;
  /** A lift-off lid (with a lip underneath that stops it sliding). */
  lid: boolean;
}

/** A gable-roofed house. Width is the gable (front) side; wallHeight is up to the eaves. */
export interface HouseParams {
  width: number;
  depth: number;
  wallHeight: number;
  chimney: boolean;
}

export type OrnamentShape = 'rectangle' | 'tree';

/** Two panels that slot together at right angles, so the figure stands on its own. */
export interface OrnamentParams {
  /** Width of the front panel. */
  width: number;
  /** Width of the cross (side) panel. */
  depth: number;
  height: number;
  shape: OrnamentShape;
}

export type Bead3dSpec =
  | { templateId: 'box'; params: BoxParams }
  | { templateId: 'house'; params: HouseParams }
  | { templateId: 'ornament'; params: OrnamentParams };

/** Stored in a piece pattern's meta: which project template it belongs to and which piece it is. */
export interface Bead3dPieceMeta {
  spec: Bead3dSpec;
  /** The piece's id within the template, e.g. 'wall-a'. */
  pieceId: string;
  /** How many copies of this piece to make (the pattern is made this many times). */
  quantity: number;
  /** Position in the template's piece list, for ordering. */
  order: number;
}

export interface CreateBead3dProjectDto {
  name: string;
  spec: Bead3dSpec;
  /** Bead line for every piece (a BeadCatalogue id). Defaults to Perler. */
  beadCatalogueId?: string;
  boardPegs?: number;
  /** Bead colour code to fill each piece with, by piece id. Missing pieces get the template's suggestion. */
  fills?: Record<string, string>;
}
