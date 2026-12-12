import type {
  Bead3dSpec,
  Bead3dTemplateId,
  BoxParams,
  HouseParams,
  OrnamentParams,
} from '@hobbygrid/types';

/**
 * 3D fuse-bead templates: boxes, houses and standing ornaments made of flat
 * fused pieces glued or slotted together.
 *
 * ## Units and the thickness assumption
 *
 * Everything is measured in beads (pegboard pitch). A fused piece is modelled
 * as exactly one bead pitch thick: an unironed bead is about as tall as it is
 * wide, and ironing both sides squashes it only a little, so a piece is
 * slightly *less* than one pitch thick. That makes every joint below a
 * fraction of a millimetre loose rather than too tight, which glue fills -
 * and it is why a 1-bead slot takes a fused piece. The constant is named so
 * the assumption is visible wherever it is used.
 *
 * ## Joints
 *
 * Butt joints, glued: one piece's edge sits against another's face. For a
 * box that means two opposite walls ("A") run the full outside width, and
 * the other two ("B") fit *between* them, so they are 2 x thickness = 2
 * beads narrower. The base sits under every wall and the lid on top of
 * them, so walls are 1 bead (open box) or 2 beads (lidded) shorter than the
 * outside height. Together the pieces tile the box's shell exactly once:
 * a W x D x H lidded box uses W*D*H - (W-2)(D-2)(H-2) beads (plus the lid's
 * lip), which the tests check.
 *
 * The house uses the same rule for its walls (gable ends full width, side
 * walls between them). Its 45-degree roof panels meet at the ridge with a
 * butt joint too: panel A runs past the apex by one thickness to cover the
 * end of panel B, so A is one bead longer than B.
 *
 * Slot-together ornaments: each panel has a slot one bead wide (one
 * thickness) on its centre column. The front panel's slot runs up from the
 * bottom, the cross panel's down from the top; together they are exactly
 * the full height ("half the height" each - for an odd height the top slot
 * takes the extra bead), so the panels slide together with tops and bottoms
 * flush.
 */

/** Thickness of a fused piece, in beads. See the module comment for why 1 is a safe model. */
export const FUSED_PIECE_THICKNESS_BEADS = 1;

/** How far the house roof overhangs the walls at the eaves and at each gable, in beads. */
export const ROOF_OVERHANG_BEADS = 1;

/** Width of a slot in a slot-together piece: one piece's thickness. */
export const SLOT_WIDTH_BEADS = FUSED_PIECE_THICKNESS_BEADS;

/** Largest dimension a template accepts, in beads. */
export const MAX_3D_DIMENSION = 100;

export interface PieceSlot {
  /** Column (0-based, from the left of the chart) the slot is cut in. */
  column: number;
  /** Edge the slot opens on. */
  from: 'top' | 'bottom';
  /** Rows deep. */
  depth: number;
}

export interface FlatPiece {
  /** Stable id within the template, e.g. 'wall-a'. */
  id: string;
  /** Name without the quantity, e.g. 'Wall A'. */
  name: string;
  quantity: number;
  width: number;
  height: number;
  /** One row per line of height: true where a bead goes. Doors, slots and gable steps are false. */
  mask: boolean[][];
  slots: PieceSlot[];
  /** Colour the template suggests, matched to the nearest bead in the chosen line. */
  suggestedHex: string;
  /** One line on where the piece goes. */
  role: string;
}

/** "Wall A (×2)": the name a piece's pattern gets. */
export function pieceLabel(piece: Pick<FlatPiece, 'name' | 'quantity'>): string {
  return `${piece.name} (×${piece.quantity})`;
}

export interface TemplateParamField {
  key: string;
  label: string;
  kind: 'number' | 'boolean' | 'shape';
  min?: number;
  max?: number;
}

export interface Bead3dTemplateInfo {
  id: Bead3dTemplateId;
  label: string;
  description: string;
  fields: readonly TemplateParamField[];
  defaults: Bead3dSpec;
}

export const BEAD_3D_TEMPLATES: readonly Bead3dTemplateInfo[] = [
  {
    id: 'box',
    label: 'Box / cube',
    description: 'A base, four butt-jointed walls and an optional lift-off lid.',
    fields: [
      { key: 'width', label: 'Width', kind: 'number', min: 4, max: MAX_3D_DIMENSION },
      { key: 'depth', label: 'Depth', kind: 'number', min: 4, max: MAX_3D_DIMENSION },
      { key: 'height', label: 'Height', kind: 'number', min: 4, max: MAX_3D_DIMENSION },
      { key: 'lid', label: 'Lid', kind: 'boolean' },
    ],
    defaults: { templateId: 'box', params: { width: 15, depth: 15, height: 15, lid: true } },
  },
  {
    id: 'house',
    label: 'House',
    description: 'Four walls with a door, two roof panels and an optional chimney.',
    fields: [
      { key: 'width', label: 'Front width', kind: 'number', min: 8, max: MAX_3D_DIMENSION },
      { key: 'depth', label: 'Side depth', kind: 'number', min: 5, max: MAX_3D_DIMENSION },
      { key: 'wallHeight', label: 'Wall height', kind: 'number', min: 4, max: MAX_3D_DIMENSION },
      { key: 'chimney', label: 'Chimney', kind: 'boolean' },
    ],
    defaults: {
      templateId: 'house',
      params: { width: 15, depth: 13, wallHeight: 10, chimney: true },
    },
  },
  {
    id: 'ornament',
    label: 'Standing ornament',
    description: 'A front panel and a cross panel that slot together, so it stands up.',
    fields: [
      { key: 'width', label: 'Front width', kind: 'number', min: 3, max: MAX_3D_DIMENSION },
      { key: 'depth', label: 'Cross width', kind: 'number', min: 3, max: MAX_3D_DIMENSION },
      { key: 'height', label: 'Height', kind: 'number', min: 4, max: MAX_3D_DIMENSION },
      { key: 'shape', label: 'Shape', kind: 'shape' },
    ],
    defaults: {
      templateId: 'ornament',
      params: { width: 15, depth: 15, height: 19, shape: 'tree' },
    },
  },
];

export function bead3dTemplate(id: Bead3dTemplateId): Bead3dTemplateInfo {
  const info = BEAD_3D_TEMPLATES.find((t) => t.id === id);
  if (!info) throw new Error(`Unknown 3D template: ${id}`);
  return info;
}

/** Smallest tree ornament height (canopy needs a few rows above the trunk). */
const MIN_TREE_HEIGHT = 6;

/**
 * Checks a spec from outside (the API, a stored pattern) and returns a
 * human-readable problem, or null when it can be built.
 */
export function findBead3dSpecProblem(spec: unknown): string | null {
  if (!spec || typeof spec !== 'object') return 'spec must be an object';
  const { templateId, params } = spec as { templateId?: unknown; params?: unknown };
  const info = BEAD_3D_TEMPLATES.find((t) => t.id === templateId);
  if (!info) return `unknown template ${String(templateId)}`;
  if (!params || typeof params !== 'object') return 'params must be an object';
  const values = params as Record<string, unknown>;
  for (const field of info.fields) {
    const value = values[field.key];
    if (field.kind === 'number') {
      if (!Number.isInteger(value)) return `${field.key} must be a whole number of beads`;
      const n = value as number;
      if (n < (field.min ?? 1) || n > (field.max ?? MAX_3D_DIMENSION)) {
        return `${field.key} must be between ${field.min} and ${field.max} beads`;
      }
    } else if (field.kind === 'boolean') {
      if (typeof value !== 'boolean') return `${field.key} must be true or false`;
    } else if (value !== 'rectangle' && value !== 'tree') {
      return `${field.key} must be rectangle or tree`;
    }
  }
  if (templateId === 'ornament') {
    const p = params as OrnamentParams;
    if (p.shape === 'tree' && p.height < MIN_TREE_HEIGHT) {
      return `a tree ornament must be at least ${MIN_TREE_HEIGHT} beads tall`;
    }
  }
  return null;
}

/** The flat pieces a template is built from, in assembly order. Throws on an invalid spec. */
export function buildBead3dPieces(spec: Bead3dSpec): FlatPiece[] {
  const problem = findBead3dSpecProblem(spec);
  if (problem) throw new Error(`Invalid 3D template: ${problem}`);
  switch (spec.templateId) {
    case 'box':
      return boxPieces(spec.params);
    case 'house':
      return housePieces(spec.params);
    case 'ornament':
      return ornamentPieces(spec.params);
  }
}

/** Beads in one copy of a piece. */
export function pieceBeadCount(piece: Pick<FlatPiece, 'mask'>): number {
  let count = 0;
  for (const row of piece.mask) for (const cell of row) if (cell) count++;
  return count;
}

/** Beads in the whole build: every piece times its quantity. */
export function totalBeadCount(pieces: readonly FlatPiece[]): number {
  return pieces.reduce((sum, p) => sum + pieceBeadCount(p) * p.quantity, 0);
}

// ---------------------------------------------------------------------------
// Box

const T = FUSED_PIECE_THICKNESS_BEADS;

/** Height of a box's walls: the base (and lid) take one thickness each off the outside height. */
export function boxWallHeight(p: BoxParams): number {
  return p.height - T - (p.lid ? T : 0);
}

function boxPieces(p: BoxParams): FlatPiece[] {
  const wallHeight = boxWallHeight(p);
  const pieces: FlatPiece[] = [
    rectPiece('base', 'Base', 1, p.width, p.depth, '#f2efe6', 'Bottom; every wall stands on it.'),
    rectPiece(
      'wall-a',
      'Wall A',
      2,
      p.width,
      wallHeight,
      '#4a90c2',
      `Front and back: the full ${p.width}-bead width.`,
    ),
    rectPiece(
      'wall-b',
      'Wall B',
      2,
      p.depth - 2 * T,
      wallHeight,
      '#7fb7dc',
      'Left and right: fit between the A walls.',
    ),
  ];
  if (p.lid) {
    pieces.push(
      rectPiece('lid', 'Lid', 1, p.width, p.depth, '#f2efe6', 'Rests on top of the walls.'),
      rectPiece(
        'lid-lip',
        'Lid lip',
        1,
        p.width - 2 * T,
        p.depth - 2 * T,
        '#7fb7dc',
        'Glued centred under the lid; drops inside the walls so the lid cannot slide.',
      ),
    );
  }
  return pieces;
}

// ---------------------------------------------------------------------------
// House

/** Rows of 45-degree gable steps above the eaves: each row is 2 beads narrower than the one below. */
export function gableRise(width: number): number {
  return Math.floor((width - 1) / 2);
}

export interface DoorPlacement {
  /** Left column of the doorway. */
  x: number;
  width: number;
  height: number;
}

/** Doorway centred at the bottom of the front wall (same parity as the wall so it centres exactly). */
export function houseDoor(p: HouseParams): DoorPlacement {
  const width = (p.width >= 15 ? 4 : 2) + (p.width % 2);
  const height = Math.min(p.wallHeight - 1, Math.max(2, Math.round(p.wallHeight * 0.6)));
  return { x: (p.width - width) / 2, width, height };
}

/**
 * Roof panel lengths down the slope. The roof rests on the gable steps'
 * corners, which lie on a 45-degree line from the eave to the apex, so the
 * slope from eave to apex is (width / 2) * sqrt(2). Panel B covers that plus
 * the eave overhang; panel A also runs one thickness past the apex to cover
 * B's end.
 */
export function roofSlopeLengths(width: number): { a: number; b: number; exact: number } {
  const exact = (width / 2) * Math.SQRT2;
  const b = Math.round(exact) + ROOF_OVERHANG_BEADS;
  return { a: b + T, b, exact };
}

/** Outside width of the chimney's square tube. */
export function chimneySize(width: number): number {
  return width >= 12 ? 4 : 3;
}

/**
 * Where the chimney stands: its uphill wall's left edge, in beads from the
 * house's left wall. It sits on the right-hand (B) roof panel, clear of the
 * ridge, and must fit before the eave.
 */
export function chimneyColumn(width: number): number {
  return Math.ceil(width / 2) + 1;
}

function housePieces(p: HouseParams): FlatPiece[] {
  const rise = gableRise(p.width);
  const gableEnd = (door: boolean): boolean[][] => {
    const mask: boolean[][] = [];
    for (let r = 0; r < rise; r++) {
      const step = rise - r; // the top row is the narrowest step
      mask.push(Array.from({ length: p.width }, (_, x) => x >= step && x < p.width - step));
    }
    for (let r = 0; r < p.wallHeight; r++) mask.push(new Array(p.width).fill(true));
    if (door) {
      const d = houseDoor(p);
      for (let r = 0; r < d.height; r++) {
        const row = mask[mask.length - 1 - r];
        for (let x = d.x; x < d.x + d.width; x++) row[x] = false;
      }
    }
    return mask;
  };
  const roof = roofSlopeLengths(p.width);
  const roofLength = p.depth + 2 * ROOF_OVERHANG_BEADS;
  const pieces: FlatPiece[] = [
    {
      id: 'front',
      name: 'Front wall',
      quantity: 1,
      width: p.width,
      height: p.wallHeight + rise,
      mask: gableEnd(true),
      slots: [],
      suggestedHex: '#f3e3c3',
      role: 'Gable end with the doorway; full width.',
    },
    {
      id: 'back',
      name: 'Back wall',
      quantity: 1,
      width: p.width,
      height: p.wallHeight + rise,
      mask: gableEnd(false),
      slots: [],
      suggestedHex: '#f3e3c3',
      role: 'Gable end opposite the door; full width.',
    },
    rectPiece(
      'side',
      'Side wall',
      2,
      p.depth - 2 * T,
      p.wallHeight,
      '#f3e3c3',
      'Fits between the front and back walls.',
    ),
    rectPiece(
      'roof-a',
      'Roof A',
      1,
      roofLength,
      roof.a,
      '#b2412f',
      'Left roof panel; its top edge runs past the ridge to cover the end of Roof B.',
    ),
    rectPiece(
      'roof-b',
      'Roof B',
      1,
      roofLength,
      roof.b,
      '#b2412f',
      'Right roof panel; its top edge butts under Roof A.',
    ),
  ];
  if (p.chimney) {
    const c = chimneySize(p.width);
    // Stepped bottom: each column one bead taller going downhill, so it sits on the 45-degree roof.
    const tall = 2 * c - 1;
    const sideMask = Array.from({ length: tall }, (_, r) =>
      Array.from({ length: c }, (_, j) => r < c + j),
    );
    pieces.push(
      {
        id: 'chimney-side',
        name: 'Chimney side',
        quantity: 2,
        width: c,
        height: tall,
        mask: sideMask,
        slots: [],
        suggestedHex: '#8a5a44',
        role: 'Faces the gables; stepped bottom follows the roof slope (tall end downhill).',
      },
      rectPiece(
        'chimney-uphill',
        'Chimney uphill wall',
        1,
        c - 2 * T,
        c,
        '#8a5a44',
        'Ridge side of the chimney, between the chimney sides.',
      ),
      rectPiece(
        'chimney-downhill',
        'Chimney downhill wall',
        1,
        c - 2 * T,
        tall,
        '#8a5a44',
        'Eave side of the chimney, between the chimney sides.',
      ),
    );
  }
  return pieces;
}

// ---------------------------------------------------------------------------
// Ornament

/** The column a slot is cut in: the centre (left of centre for an even width). */
export function slotColumn(width: number): number {
  return Math.floor((width - 1) / 2);
}

/** Slot depths: the front panel's (from the bottom) and the cross panel's (from the top). Sum to the height. */
export function slotDepths(height: number): { bottom: number; top: number } {
  const bottom = Math.floor(height / 2);
  return { bottom, top: height - bottom };
}

/** A stepped triangle (canopy) on a short trunk, symmetric about the slot column. */
export function treeMask(width: number, height: number): boolean[][] {
  const trunkRows = Math.max(1, Math.round(height / 6));
  const canopyRows = height - trunkRows;
  const odd = width % 2 === 1;
  const minSpan = odd ? 1 : 2;
  const trunkWidth = Math.min(width, odd ? (width >= 7 ? 3 : 1) : 2);
  const mask: boolean[][] = [];
  for (let r = 0; r < canopyRows; r++) {
    const t = canopyRows === 1 ? 1 : r / (canopyRows - 1);
    const span = minSpan + 2 * Math.round(((width - minSpan) / 2) * t);
    const start = (width - span) / 2;
    mask.push(Array.from({ length: width }, (_, x) => x >= start && x < start + span));
  }
  const trunkStart = (width - trunkWidth) / 2;
  for (let r = 0; r < trunkRows; r++) {
    mask.push(
      Array.from({ length: width }, (_, x) => x >= trunkStart && x < trunkStart + trunkWidth),
    );
  }
  return mask;
}

function ornamentPieces(p: OrnamentParams): FlatPiece[] {
  const depths = slotDepths(p.height);
  const panel = (
    id: string,
    name: string,
    width: number,
    slot: PieceSlot,
    hex: string,
    role: string,
  ): FlatPiece => {
    const mask =
      p.shape === 'tree'
        ? treeMask(width, p.height)
        : Array.from({ length: p.height }, () => new Array<boolean>(width).fill(true));
    for (let i = 0; i < slot.depth; i++) {
      const row = slot.from === 'top' ? i : p.height - 1 - i;
      for (let dx = 0; dx < SLOT_WIDTH_BEADS; dx++) mask[row][slot.column + dx] = false;
    }
    return {
      id,
      name,
      quantity: 1,
      width,
      height: p.height,
      mask,
      slots: [slot],
      suggestedHex: hex,
      role,
    };
  };
  const hex = p.shape === 'tree' ? '#2f8f4e' : '#e2b13c';
  return [
    panel(
      'front-panel',
      'Front panel',
      p.width,
      { column: slotColumn(p.width), from: 'bottom', depth: depths.bottom },
      hex,
      'Seen from the front and back; slot runs up from the bottom.',
    ),
    panel(
      'cross-panel',
      'Cross panel',
      p.depth,
      { column: slotColumn(p.depth), from: 'top', depth: depths.top },
      hex,
      'Seen from the sides; slot runs down from the top and slides over the front panel.',
    ),
  ];
}

function rectPiece(
  id: string,
  name: string,
  quantity: number,
  width: number,
  height: number,
  suggestedHex: string,
  role: string,
): FlatPiece {
  return {
    id,
    name,
    quantity,
    width,
    height,
    mask: Array.from({ length: height }, () => new Array<boolean>(width).fill(true)),
    slots: [],
    suggestedHex,
    role,
  };
}
